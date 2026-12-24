/**
 * Sala del proyecto de punta a punta contra una base Postgres desechable (nunca producción). Corre solo con
 * SERVICIOS_DB_URL y necesita a las personas 1 (CEO), 7 (Luis) y 9 (técnico) activas en la empresa 1.
 */
import { PrismaClient } from '@prisma/client';
import { ChatService } from '../chat/chat.service.js';
import { SalaProyectoService } from './sala-proyecto.service.js';

const URL_DB = process.env.SERVICIOS_DB_URL;
const d = URL_DB ? describe : describe.skip;

d('Sala del proyecto de punta a punta (base desechable)', () => {
  let prisma: PrismaClient;
  let chat: ChatService;
  let sala: SalaProyectoService;
  const EMP = 1;
  const sufijo = String(Date.now()).slice(-6);
  let clienteId = 0;
  let proyectoId = 0;
  let canal = 0;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: URL_DB } } });
    const realtime = { emitToRoom: () => undefined, emitToUser: () => undefined, emitToCompany: () => undefined };
    const notificaciones = { pushOnly: async () => undefined, createNotification: async () => undefined };
    chat = new ChatService(prisma as any, realtime as any, notificaciones as any);
    sala = new SalaProyectoService(prisma as any, chat);
    clienteId = (await prisma.serviceClient.create({ data: { companyId: EMP, name: `Cliente sala ${sufijo}`, portalEmail: `sala${sufijo}@cliente.test`, portalPasswordHash: 'hash-de-prueba' } as any })).id;
    proyectoId = (
      await prisma.operationalProject.create({
        data: { companyId: EMP, title: `Proyecto sala ${sufijo}`, clientId: clienteId, vendorId: 7, responsableId: 7 } as any,
      })
    ).id;
    await prisma.projectMember.create({ data: { projectId: proyectoId, userId: 9, role: 'INSTALADOR' } });
  });

  afterAll(async () => {
    if (canal) {
      await prisma.chatMessage.deleteMany({ where: { channelId: canal } });
      await prisma.chatChannel.delete({ where: { id: canal } });
    }
    if (proyectoId) await prisma.operationalProject.delete({ where: { id: proyectoId } });
    if (clienteId) await prisma.serviceClient.delete({ where: { id: clienteId } });
    await prisma?.$disconnect();
  });

  it('crea la sala; el instalador solo está en Campo; quien no trabaja en el proyecto no la abre', async () => {
    canal = (await sala.abrir(7, EMP, proyectoId)).channelId;
    const carriles = await prisma.chatAudiencia.findMany({ where: { channelId: canal }, include: { miembros: true } });
    expect(carriles.map((c) => c.clave).sort()).toEqual(['administracion', 'campo', 'cliente']);
    for (const c of carriles) expect(c.miembros.some((m) => m.userId === 9)).toBe(c.clave === 'campo');
    expect(carriles.find((c) => c.clave === 'cliente')!.externa).toBe(true);
    expect((await sala.abrir(9, EMP, proyectoId)).channelId).toBe(canal);
    await expect(sala.abrir(8, EMP, proyectoId)).rejects.toThrow('quienes trabajan en él');
  });

  it('el instalador no lee Administración; un mensaje sin carril del instalador cae en Campo', async () => {
    const adm = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: 'administracion' } });
    const campo = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: 'campo' } });
    await chat.postMessage(canal, 7, { body: 'Margen 32 %', audienciaId: adm!.id }, EMP);
    const m = await chat.postMessage(canal, 9, { body: 'Falta cable' }, EMP);
    expect(m.audienciaId).toBe(campo!.id);
    const vistos = await chat.listMessages(canal, 9, {}, EMP);
    const textos = ((vistos as any).messages ?? vistos).map((x: any) => x.body);
    expect(textos).toContain('Falta cable');
    expect(textos).not.toContain('Margen 32 %');
  });

  it('el cliente escribe y lee solo su carril; otro cliente no encuentra el proyecto', async () => {
    const adm = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: 'administracion' } });
    const cli = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: 'cliente' } });
    await sala.escribirPortal(clienteId, proyectoId, 'Hola, ¿cuándo llegan?');
    await expect(chat.postMessage(canal, 7, { body: 'Son $4,500 más IVA', audienciaId: cli!.id }, EMP)).rejects.toThrow('Esto lo ve el cliente');
    await chat.postMessage(canal, 7, { body: 'Mañana a las 9', audienciaId: cli!.id }, EMP);
    const v = await sala.verPortal(clienteId, proyectoId);
    expect(v.carriles.map((c) => c.clave)).toEqual(['cliente']);
    expect(v.mensajes.map((m) => [m.deNexara, m.cuerpo])).toEqual([[false, 'Hola, ¿cuándo llegan?'], [true, 'Mañana a las 9']]);
    expect(v.mensajes.some((m) => m.carrilId === adm!.id)).toBe(false);
    await expect(sala.verPortal(clienteId + 99999, proyectoId)).rejects.toThrow('Proyecto no encontrado');
    // El instalador tampoco lee lo del cliente.
    const vistos = await chat.listMessages(canal, 9, {}, EMP);
    expect(((vistos as any).messages ?? vistos).some((x: any) => x.body.includes('cuándo llegan'))).toBe(false);
  });

  it('sin acceso al portal no hay carril del cliente', async () => {
    const c2 = await prisma.serviceClient.create({ data: { companyId: EMP, name: `Sin portal ${sufijo}` } as any });
    const p2 = await prisma.operationalProject.create({ data: { companyId: EMP, title: `Sin portal ${sufijo}`, clientId: c2.id, vendorId: 7, responsableId: 7 } as any });
    const s2 = await sala.asegurarSala(EMP, p2.id, null);
    expect(s2.carriles.map((c) => c.clave)).toEqual(['campo', 'administracion']);
    await expect(sala.escribirPortal(c2.id, p2.id, 'hola')).rejects.toThrow('todavía no están abiertos');
    await prisma.chatChannel.delete({ where: { id: s2.channelId } });
    await prisma.operationalProject.delete({ where: { id: p2.id } });
    await prisma.serviceClient.delete({ where: { id: c2.id } });
  });

  it('quien sale del proyecto sale de su carril', async () => {
    await prisma.projectMember.deleteMany({ where: { projectId: proyectoId, userId: 9 } });
    await sala.asegurarSala(EMP, proyectoId, null);
    const campo = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: 'campo' }, include: { miembros: true } });
    expect(campo!.miembros.some((m) => m.userId === 9)).toBe(false);
  });
});
