/**
 * Entrar, agregar y quitar a la vez contra un Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`): el candado del
 * canal (`conGenteApartada`) no deja que alguien quede dentro y retirado al mismo tiempo, ni dos avisos del mismo alta.
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:55971/nexara_molde npx jest --runInBand src/chat/miembros-canal.pg
 */
import { conBaseDesechable } from '../common/piloto/base-desechable';
import { ChatService } from './chat.service';

const EMPRESA = 7;
const DUENO = 9001;
const LUIS = 9002;
const CANAL = 9001;
const VUELTAS = 25;

conBaseDesechable('gente del canal contra Postgres real', (base) => {
  async function armar(tipo: 'PUBLIC' | 'PRIVATE' = 'PUBLIC') {
    await base.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL session_replication_role = replica');
      await tx.$executeRawUnsafe(`insert into company_profile (id, "legalName", rfc, "updatedAt") values (${EMPRESA}, 'Prueba SA', 'XAXX010101000', now())`);
      await tx.$executeRawUnsafe(`insert into "Role" (id, nombre) values (9001, 'Prueba')`);
      await tx.$executeRawUnsafe(
        `insert into "User" (id, nombre, email, "passwordHash", "roleId", "departmentId") values
         (${DUENO}, 'Ana Ruiz', 'ana@prueba.test', 'x', 9001, 1), (${LUIS}, 'Luis Mora', 'luis@prueba.test', 'x', 9001, 1)`,
      );
      await tx.userCompany.createMany({ data: [DUENO, LUIS].map((userId) => ({ userId, companyId: EMPRESA })) });
      await tx.$executeRawUnsafe(`insert into chat_channels (id, kind, name, "companyId", "createdById", "updatedAt") values (${CANAL}, '${tipo}', 'obras', ${EMPRESA}, ${DUENO}, now())`);
      await tx.chatChannelMember.create({ data: { channelId: CANAL, userId: DUENO, role: 'owner' } });
    });
    const tiempoReal = { emitToRoom: jest.fn(), emitToUser: jest.fn(), sacarDeSala: jest.fn() };
    const chat = new ChatService(base.prisma as never, tiempoReal as never, { createNotification: jest.fn() } as never);
    jest.spyOn(chat as never, 'veTodoElChat' as never).mockImplementation((async (id: number) => id === DUENO) as never);
    jest.spyOn(chat, 'getChannel').mockResolvedValue({} as never);
    return chat;
  }
  const estado = async () => ({
    dentro: await base.prisma.chatChannelMember.count({ where: { channelId: CANAL, userId: LUIS } }),
    retirado: await base.prisma.chatMiembroRetirado.count({ where: { channelId: CANAL, userId: LUIS } }),
  });
  const abrir = (chat: ChatService) => (chat as any).assertChannelAccess(CANAL, LUIS, undefined, EMPRESA);

  it('quitar mientras la persona abre el canal: nunca queda dentro', async () => {
    const chat = await armar();
    for (let i = 0; i < VUELTAS; i++) {
      await chat.addMember(CANAL, DUENO, LUIS, EMPRESA);
      await Promise.allSettled([abrir(chat), chat.quitarMiembro(CANAL, DUENO, LUIS, EMPRESA), abrir(chat), abrir(chat)]);
      expect(await estado()).toEqual({ dentro: 0, retirado: 1 });
      await expect(abrir(chat)).rejects.toThrow(/Ya no estás en este canal/);
    }
  });

  it('agregar y quitar a la vez: queda dentro o retirado, nunca las dos ni ninguna', async () => {
    const chat = await armar();
    await chat.addMember(CANAL, DUENO, LUIS, EMPRESA);
    for (let i = 0; i < VUELTAS; i++) {
      const r = await Promise.allSettled([
        chat.quitarMiembro(CANAL, DUENO, LUIS, EMPRESA),
        chat.addMember(CANAL, DUENO, LUIS, EMPRESA),
        abrir(chat),
      ]);
      // Agregar y quitar no se estorban entre sí: ningún interbloqueo.
      expect(r.slice(0, 2).map((x) => x.status)).toEqual(['fulfilled', 'fulfilled']);
      const { dentro, retirado } = await estado();
      expect(dentro + retirado).toBe(1);
    }
  });

  it('doble toque al agregar y al quitar: un solo aviso de cada uno', async () => {
    const chat = await armar('PRIVATE');
    await Promise.all([1, 2, 3].map(() => chat.addMember(CANAL, DUENO, LUIS, EMPRESA)));
    await Promise.all([1, 2, 3].map(() => chat.quitarMiembro(CANAL, DUENO, LUIS, EMPRESA)));
    const avisos = await base.prisma.chatMessage.findMany({ where: { channelId: CANAL }, orderBy: { id: 'asc' }, select: { kind: true, body: true } });
    expect(avisos).toHaveLength(2);
    expect(avisos.map((a) => a.kind)).toEqual(['SYSTEM', 'SYSTEM']);
    expect(await estado()).toEqual({ dentro: 0, retirado: 1 });
  });
});
