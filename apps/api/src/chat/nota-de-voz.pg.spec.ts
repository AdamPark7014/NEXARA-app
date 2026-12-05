/**
 * La duración de la nota de voz contra un Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`): que la migración
 * deje la columna `chat_messages.duracionMs`, que `postMessage` la escriba y que los mensajes viejos (sin ella) se lean
 * como `null`.
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:55971/nexara_molde npx jest --runInBand src/chat/nota-de-voz.pg
 *
 * Mismas reglas que `common/piloto/base-desechable.ts`: molde ya migrado y copia por prueba.
 */
import { ChatChannelKind } from '@prisma/client';
import { conBaseDesechable } from '../common/piloto/base-desechable';
import { ChatService } from './chat.service';

const EMPRESA = 7;
const AUTOR = 9001;
const CANAL = 9001;

conBaseDesechable('nota de voz del chat contra Postgres real', (base) => {
  async function armar() {
    await base.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL session_replication_role = replica');
      await tx.$executeRawUnsafe(`insert into company_profile (id, "legalName", rfc, "updatedAt") values (${EMPRESA}, 'Prueba SA', 'XAXX010101000', now())`);
      await tx.$executeRawUnsafe(`insert into "Role" (id, nombre) values (9001, 'Prueba')`);
      await tx.$executeRawUnsafe(`insert into "User" (id, nombre, email, "passwordHash", "roleId", "departmentId") values (${AUTOR}, 'Luis', 'luis@prueba.test', 'x', 9001, 1)`);
      await tx.$executeRawUnsafe(`insert into chat_channels (id, name, "companyId", "updatedAt") values (${CANAL}, 'obras', ${EMPRESA}, now())`);
    });
    const servicio = new ChatService(base.prisma as never, { emitToRoom: jest.fn(), emitToUser: jest.fn() } as never, { createNotification: jest.fn() } as never);
    jest.spyOn(servicio as never, 'assertChannelAccess' as never).mockResolvedValue({
      channel: { id: CANAL, companyId: EMPRESA, name: 'obras', kind: ChatChannelKind.PUBLIC },
    } as never);
    jest.spyOn(servicio as never, 'notifyUserMentions' as never).mockResolvedValue(undefined as never);
    jest.spyOn(servicio as never, 'pushNewMessage' as never).mockResolvedValue(undefined as never);
    return servicio;
  }
  const nota = { body: '', attachmentUrl: '/uploads/chat/1-ab-nota-de-voz-1-7s.m4a', attachmentName: 'nota-de-voz-1-7s.m4a' };

  it('escribe la duración de la nota de voz y la entrega al leer el canal', async () => {
    const chat = await armar();
    const creado: any = await chat.postMessage(CANAL, AUTOR, { ...nota, duracionMs: 7300 }, EMPRESA);
    expect(creado.duracionMs).toBe(7300);
    const [fila] = await base.prisma.chatMessage.findMany({ where: { id: creado.id } });
    expect(fila.duracionMs).toBe(7300);

    const { messages } = (await chat.listMessages(CANAL, AUTOR, {}, EMPRESA)) as any;
    expect(messages.find((m: any) => m.id === creado.id)).toMatchObject({ attachmentName: 'nota-de-voz-1-7s.m4a', duracionMs: 7300 });
  });

  it('sin duración queda null, y un mensaje de texto también', async () => {
    const chat = await armar();
    const a: any = await chat.postMessage(CANAL, AUTOR, nota, EMPRESA);
    const b: any = await chat.postMessage(CANAL, AUTOR, { body: 'hola', duracionMs: 5000 }, EMPRESA);
    expect(a.duracionMs).toBeNull();
    expect(b.duracionMs).toBeNull();
    const filas = await base.prisma.chatMessage.findMany({ where: { id: { in: [a.id, b.id] } }, orderBy: { id: 'asc' } });
    expect(filas.map((f) => f.duracionMs)).toEqual([null, null]);
  });

  it('un mensaje anterior a la migración (sin la columna escrita) se lee como null', async () => {
    const chat = await armar();
    await base.prisma.$executeRawUnsafe(
      `insert into chat_messages ("channelId", "authorId", kind, body, "attachmentUrl", "attachmentName", "companyId", "updatedAt")
       values (${CANAL}, ${AUTOR}, 'TEXT', 'Archivo: nota-de-voz-1-9s.m4a', '/uploads/chat/viejo.m4a', 'nota-de-voz-1-9s.m4a', ${EMPRESA}, now())`,
    );
    const { messages } = (await chat.listMessages(CANAL, AUTOR, {}, EMPRESA)) as any;
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ attachmentName: 'nota-de-voz-1-9s.m4a', duracionMs: null });
  });
});
