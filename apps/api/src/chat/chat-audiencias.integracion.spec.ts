/**
 * Audiencias del chat de punta a punta contra una base Postgres desechable (nunca producción).
 * Corre solo con AUDIENCIAS_DB_URL (base con las migraciones y las personas de la semilla: 1 CEO, 7 y 8
 * coordinadores, 9 ingeniero de campo).
 */
import { PrismaClient } from '@prisma/client';
import { ChatService } from './chat.service.js';

const URL_DB = process.env.AUDIENCIAS_DB_URL;
const d = URL_DB ? describe : describe.skip;

d('Audiencias del chat (base desechable)', () => {
  let prisma: PrismaClient;
  let chat: ChatService;
  const emitidos: Array<{ a: string; evento: string; payload: any }> = [];
  const avisos: number[] = [];
  const EMP = 1;
  let canal = 0;
  let admin = 0;
  let padre = 0;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: URL_DB } } });
    const realtime = {
      emitToRoom: (sala: string, evento: string, payload: unknown) => emitidos.push({ a: sala, evento, payload }),
      emitToUser: (uid: number, evento: string, payload: unknown) => emitidos.push({ a: `u:${uid}`, evento, payload }),
      emitToCompany: () => undefined,
    };
    const notificaciones = {
      pushOnly: async (uid: number) => void avisos.push(uid),
      createNotification: async (n: { userId: number }) => void avisos.push(n.userId),
    };
    chat = new ChatService(prisma as any, realtime as any, notificaciones as any);
    const c = await prisma.chatChannel.create({
      data: {
        kind: 'PRIVATE',
        name: `Sala prueba ${Date.now()}`,
        companyId: EMP,
        members: { create: [{ userId: 7 }, { userId: 8 }, { userId: 9 }] },
      },
    });
    canal = c.id;
    // Antes de crear el carril, el chat ya leyó la empresa «sin carriles»: crearlo debe cerrar el filtro al momento.
    await chat.listMessages(canal, 9, {}, EMP);
    admin = (
      await chat.crearAudiencia({ channelId: canal, companyId: EMP, tipo: 'carril', clave: 'administracion', nombre: 'Administración', miembros: [7, 8], creadoPorId: 7 })
    ).id;
  });

  afterAll(async () => {
    if (canal) {
      await prisma.chatMessage.deleteMany({ where: { channelId: canal } });
      await prisma.chatChannel.delete({ where: { id: canal } });
    }
    await prisma?.$disconnect();
  });

  it('un mensaje del carril solo llega en vivo y al teléfono a quien está en el carril', async () => {
    emitidos.length = 0;
    avisos.length = 0;
    const m = await chat.postMessage(canal, 7, { body: 'Iván pidió la clave del NVR de 214', audienciaId: admin }, EMP);
    padre = m.id;
    expect(m.audienciaId).toBe(admin);
    const delMensaje = emitidos.filter((e) => e.evento === 'chat:message');
    expect(delMensaje.map((e) => e.a).sort()).toEqual(['u:7', 'u:8']);
    expect(emitidos.filter((e) => e.evento === 'chat:channel-activity').map((e) => e.a).sort()).toEqual(['u:7', 'u:8']);
    await new Promise((r) => setTimeout(r, 300));
    expect(avisos).toEqual([8]);
    const c = await prisma.chatChannel.findUnique({ where: { id: canal } });
    expect(c!.lastMessagePreview).toBe('Mensaje en «Administración»');
  });

  it('quien no está en el carril no lo ve en la lista, ni en no leídos, ni en búsqueda, ni lo toca por id', async () => {
    const deIvan = await chat.listMessages(canal, 9, {}, EMP);
    expect(deIvan.messages.map((x) => x.id)).not.toContain(padre);
    const deDavid = await chat.listMessages(canal, 8, {}, EMP);
    expect(deDavid.messages.map((x) => x.id)).toContain(padre);
    expect((await chat.unreadCount(9, EMP)).total).toBe(0);
    expect((await chat.searchMessages(9, 'clave del NVR', canal, EMP)).messages).toEqual([]);
    await expect(chat.toggleReaction(padre, 9, '👍', EMP)).rejects.toThrow(/no encontrado/i);
    await expect(chat.togglePin(padre, 9, EMP)).rejects.toThrow(/no encontrado/i);
    await expect(chat.postMessage(canal, 9, { body: 'me meto', parentId: padre }, EMP)).rejects.toThrow(/padre no válido/);
    await expect(chat.postMessage(canal, 9, { body: 'me meto', audienciaId: admin }, EMP)).rejects.toThrow(/No estás en ese carril/);
  });

  it('dirección lo ve aunque no esté en el canal', async () => {
    const delCeo = await chat.listMessages(canal, 1, {}, EMP);
    expect(delCeo.messages.map((x) => x.id)).toContain(padre);
  });

  it('la respuesta hereda el carril y no se puede sacar a todo el canal', async () => {
    const r = await chat.postMessage(canal, 8, { body: 'Te la paso yo', parentId: padre }, EMP);
    expect(r.audienciaId).toBe(admin);
    const hilo = await chat.listMessages(canal, 9, { parentId: padre }, EMP);
    expect(hilo.messages).toEqual([]);
  });

  it('el asistente contesta dentro del carril', async () => {
    emitidos.length = 0;
    const a = await chat.publicarComoAsistente(canal, 7, 'La tiene la caja fuerte del cliente.', EMP, admin);
    expect(a.audienciaId).toBe(admin);
    expect(emitidos.filter((e) => e.evento === 'chat:message').map((e) => e.a).sort()).toEqual(['u:7', 'u:8']);
    expect((await chat.listMessages(canal, 9, {}, EMP)).messages.map((x) => x.id)).not.toContain(a.id);
  });

  it('lo de todo el canal sigue igual para todos', async () => {
    emitidos.length = 0;
    const m = await chat.postMessage(canal, 9, { body: 'Ya llegué a la sucursal' }, EMP);
    expect(m.audienciaId).toBeNull();
    expect(emitidos.some((e) => e.evento === 'chat:message' && e.a.startsWith('chat'))).toBe(true);
    expect((await chat.listMessages(canal, 8, {}, EMP)).messages.map((x) => x.id)).toContain(m.id);
  });
});
