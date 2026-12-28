import { ForbiddenException } from '@nestjs/common';
import { ChatChannelKind, ChatMessageKind } from '@prisma/client';
import { ChatService } from './chat.service.js';

/** Base mínima en memoria: canal 10 de la empresa 7 con Ana (1, lo creó), Luis (2) y Eva (3). */
function armar(opts: { kind?: ChatChannelKind; slug?: string | null; direccion?: number[] } = {}) {
  const nombres: Record<number, string> = { 1: 'Ana Pérez', 2: 'Luis Gómez', 3: 'Eva Ruiz', 4: 'Raúl Soto' };
  const miembros = new Map<number, string>([[1, 'owner'], [2, 'member'], [3, 'member']]);
  const retirados = new Set<number>();
  const avisos: any[] = [];
  const canal = { id: 10, companyId: 7, kind: opts.kind ?? ChatChannelKind.PRIVATE, slug: opts.slug === undefined ? 'obra' : opts.slug, isArchived: false };
  const prisma: any = {
    user: { findMany: async ({ where }: any) => where.id.in.filter((id: number) => !where.chatMemberships || miembros.has(id)).map((id: number) => ({ id })), findUnique: async ({ where }: any) => ({ nombre: nombres[where.id] }), findFirst: async ({ where }: any) => ({ id: where.id, nombre: nombres[where.id] }) },
    chatChannel: {
      findFirst: async ({ include }: any) => {
        if (!include) return canal; // salir: solo pregunta por el canal
        const u = include.members.where.userId;
        return { ...canal, members: miembros.has(u) ? [{ userId: u, role: miembros.get(u) }] : [], retirados: retirados.has(u) ? [{ id: 1 }] : [] };
      },
      update: async () => ({}),
    },
    chatChannelMember: {
      findFirst: async ({ where }: any) => (miembros.has(where.userId) ? { role: miembros.get(where.userId), user: { nombre: nombres[where.userId] } } : null),
      deleteMany: async ({ where }: any) => ({ count: miembros.delete(where.userId) ? 1 : 0 }),
      createMany: async ({ data }: any) => {
        const nuevo = !miembros.has(data[0].userId);
        miembros.set(data[0].userId, miembros.get(data[0].userId) ?? 'member');
        return { count: nuevo ? 1 : 0 };
      },
      create: async ({ data }: any) => (miembros.set(data.userId, 'member'), data),
    },
    chatMiembroRetirado: {
      findFirst: async ({ where }: any) => (retirados.has(where.userId) ? { id: 1 } : null),
      findMany: async () => [...retirados].map((userId) => ({ userId })),
      createMany: async ({ data }: any) => (retirados.add(data[0].userId), { count: 1 }),
      deleteMany: async ({ where }: any) => ({ count: retirados.delete(where.userId) ? 1 : 0 }),
    },
    chatMessage: {
      create: async ({ data }: any) => {
        avisos.push(data);
        return { id: 90 + avisos.length, createdAt: new Date(), ...data, author: { id: data.authorId, nombre: nombres[data.authorId], email: 'x' }, reactions: [], _count: { replies: 0 } };
      },
    },
    $queryRaw: async () => [],
    $transaction: async (hacer: (tx: unknown) => Promise<unknown>) => hacer(prisma),
  };
  prisma.chatChannel.findUnique = prisma.chatChannel.findFirst;
  const realtime = { emitToRoom: jest.fn(), emitToUser: jest.fn(), sacarDeSala: jest.fn() };
  const notificaciones = { createNotification: jest.fn(async () => ({})) };
  const svc = new ChatService(prisma, realtime as any, notificaciones as any) as any;
  svc.resolveChatScope = async (userId: number) => ({ isOmniscient: (opts.direccion ?? []).includes(userId), reportIds: [], supervisedUserIds: [] });
  svc.getChannel = async () => ({ id: 10 });
  return { svc: svc as ChatService, miembros, retirados, avisos, realtime, notificaciones, canal };
}

describe('agregar y quitar gente de un grupo', () => {
  it('agregar deja el aviso en la conversación; agregar dos veces, uno solo', async () => {
    const x = armar();
    await x.svc.addMember(10, 2, 4, 7);
    await x.svc.addMember(10, 2, 4, 7);
    expect(x.miembros.has(4)).toBe(true);
    expect(x.avisos).toHaveLength(1);
    expect(x.avisos[0]).toMatchObject({ kind: ChatMessageKind.SYSTEM, channelId: 10, companyId: 7 });
    expect(x.avisos[0].body).toMatch(/^Luis.* agregó a Raúl/);
    expect(x.realtime.emitToRoom).toHaveBeenCalledWith(expect.any(String), 'chat:message', expect.objectContaining({ kind: ChatMessageKind.SYSTEM }));
  });

  it('quien lo creó quita a alguien: sale, se corta su conexión y queda el aviso', async () => {
    const x = armar();
    await x.svc.quitarMiembro(10, 1, 2, 7);
    expect(x.miembros.has(2)).toBe(false);
    expect(x.retirados.has(2)).toBe(true);
    expect(x.realtime.sacarDeSala).toHaveBeenCalledWith(2, expect.any(String));
    expect(x.realtime.emitToUser).toHaveBeenCalledWith(2, 'chat:members-changed', { channelId: 10, retirado: true });
    expect(x.avisos[0].body).toMatch(/^Ana.* quitó a Luis/);
  });

  it('quien no lo creó no puede, y no cambia nada', async () => {
    const x = armar();
    await expect(x.svc.quitarMiembro(10, 3, 2, 7)).rejects.toBeInstanceOf(ForbiddenException);
    expect(x.miembros.has(2)).toBe(true);
    expect(x.avisos).toHaveLength(0);
  });

  it('a quien quitaron de un canal abierto ya no se mete solo; si lo agregan otra vez, vuelve', async () => {
    const x = armar({ kind: ChatChannelKind.PUBLIC });
    await x.svc.quitarMiembro(10, 1, 2, 7);
    await expect(x.svc.assertChannelAccess(10, 2, undefined, 7)).rejects.toBeInstanceOf(ForbiddenException);
    expect(x.miembros.has(2)).toBe(false);
    await x.svc.addMember(10, 1, 2, 7);
    expect(x.retirados.has(2)).toBe(false);
    await expect(x.svc.assertChannelAccess(10, 2, undefined, 7)).resolves.toBeTruthy();
  });

  it('quitar dos veces no falla ni deja dos avisos', async () => {
    const x = armar();
    await x.svc.quitarMiembro(10, 1, 2, 7);
    await expect(x.svc.quitarMiembro(10, 1, 2, 7)).resolves.toBeTruthy();
    expect(x.avisos).toHaveLength(1);
  });

  it('a la sala de un cliente no se mete gente desde el chat', async () => {
    const x = armar({ kind: ChatChannelKind.PRIVATE, slug: 'servicio-12' });
    await expect(x.svc.addMember(10, 2, 4, 7)).rejects.toBeInstanceOf(ForbiddenException);
    expect(x.miembros.has(4)).toBe(false);
  });

  it('arrobar a quien quitaron, o a quien nunca estuvo en un grupo cerrado, no le manda el texto', async () => {
    const arrobar = (x: ReturnType<typeof armar>, abierto: boolean) =>
      (x.svc as any).notifyUserMentions({ body: '[@Luis](user:2) [@Raúl](user:4)', channelId: 10, companyId: 7, abierto, channelName: 'obra', messageId: 1, authorId: 1, authorName: 'Ana Pérez' });
    const aQuien = (x: ReturnType<typeof armar>) => x.notificaciones.createNotification.mock.calls.map((c: any[]) => c[0].userId);
    const canal = armar({ kind: ChatChannelKind.PUBLIC });
    await canal.svc.quitarMiembro(10, 1, 2, 7);
    await arrobar(canal, true);
    expect(aQuien(canal)).toEqual([4]);
    const grupo = armar();
    await arrobar(grupo, false);
    expect(aQuien(grupo)).toEqual([2]);
  });

  it('un jefe retirado de un canal abierto no lo recupera por tener ahí a su gente', () => {
    const [abierto, , deSuGente] = (armar().svc as any).conversacionesDe(1, [2]);
    expect(abierto.retirados).toEqual({ none: { userId: 1 } });
    expect(deSuGente.kind).toEqual({ not: ChatChannelKind.PUBLIC });
  });

  it('salir deja «salió del grupo»', async () => {
    const x = armar();
    await x.svc.leaveChannel(10, 3, 7);
    expect(x.avisos[0].body).toMatch(/^Eva.* salió del grupo$/);
  });
});
