import { ForbiddenException } from '@nestjs/common';
import { ChatChannelKind, ChatMessageKind } from '@prisma/client';
import { ChatService } from './chat.service.js';
import { AUTOR_ASISTENTE } from './asistente-autor.js';

/** Respuestas del Asistente NEXARA publicadas en un canal (16-12-2026). */
describe('ChatService · mensajes del Asistente', () => {
  const fila = {
    id: 90,
    channelId: 10,
    authorId: 5,
    parentId: null,
    kind: ChatMessageKind.TEXT,
    body: 'Se checa desde la app.',
    attachmentUrl: null,
    attachmentName: null,
    pinnedAt: null,
    editedAt: null,
    createdAt: new Date('2026-12-16T15:00:00Z'),
    author: { id: 5, nombre: 'Oscar Muñoz', email: 'oscar@x.com', avatarUrl: 'https://x/o.png' },
    reactions: [],
    _count: { replies: 0 },
    asistente: true,
    companyId: 1,
  };

  function armar() {
    const prisma = {
      chatChannel: {
        findFirst: jest.fn().mockResolvedValue({ id: 10, name: 'obras', kind: ChatChannelKind.PRIVATE, companyId: 1, isArchived: false, members: [{ userId: 5 }] }),
        update: jest.fn().mockResolvedValue({}),
      },
      chatMessage: {
        create: jest.fn().mockResolvedValue(fila),
        findFirst: jest.fn().mockResolvedValue({ ...fila, createdAt: new Date() }),
        update: jest.fn(),
      },
      chatChannelMember: {
        // Como la consulta real: el aviso al teléfono pide a todos menos a quien firma (`userId: { not }`).
        findMany: jest.fn().mockImplementation(async (q: any) =>
          [{ userId: 5 }, { userId: 6 }, { userId: 7 }].filter((m) => m.userId !== q?.where?.userId?.not),
        ),
      },
    } as any;
    const realtime = { emitToRoom: jest.fn(), emitToUser: jest.fn() } as any;
    const notifications = { pushOnly: jest.fn().mockResolvedValue(undefined), createNotification: jest.fn() } as any;
    return { svc: new ChatService(prisma, realtime, notifications), prisma, realtime, notifications };
  }

  it('se entrega con autor «Asistente NEXARA» y dice quién lo pidió', () => {
    const { svc } = armar();
    const m = (svc as any).serializeMessage(fila);
    expect(m).toMatchObject({ authorId: 0, asistente: true, author: AUTOR_ASISTENTE, pedidoPor: { id: 5, nombre: 'Oscar Muñoz' } });
    expect(JSON.stringify(m.author)).not.toContain('oscar@x.com');
  });

  it('un mensaje normal no cambia: su autor y `asistente: false`', () => {
    const { svc } = armar();
    const m = (svc as any).serializeMessage({ ...fila, asistente: false });
    expect(m).toMatchObject({ authorId: 5, asistente: false, pedidoPor: null, author: { id: 5, nombre: 'Oscar Muñoz' } });
  });

  it('publicarComoAsistente guarda la marca, avisa al canal y manda el aviso al teléfono de los demás', async () => {
    const { svc, prisma, realtime, notifications } = armar();
    const r = await svc.publicarComoAsistente(10, 5, '  Se checa desde la app.  ', 1);
    expect(prisma.chatMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ channelId: 10, authorId: 5, asistente: true, body: 'Se checa desde la app.', companyId: 1 }),
      }),
    );
    expect(r).toMatchObject({ authorId: 0, asistente: true, receipt: null });
    expect(realtime.emitToRoom).toHaveBeenCalledWith('chat:10', 'chat:message', expect.objectContaining({ authorId: 0, asistente: true }));
    expect(realtime.emitToUser).toHaveBeenCalledWith(6, 'chat:channel-activity', expect.objectContaining({ channelId: 10, authorId: 0 }));
    await new Promise((ok) => setImmediate(ok));
    const avisados = notifications.pushOnly.mock.calls.map((c: unknown[]) => c[0]);
    expect(avisados.sort()).toEqual([6, 7]);
    expect(notifications.pushOnly.mock.calls[0][1]).toMatchObject({ title: 'Asistente NEXARA en #obras', senderName: 'Asistente NEXARA' });
  });

  it('quien no puede escribir en el canal no publica como asistente', async () => {
    const { svc, prisma } = armar();
    prisma.chatChannel.findFirst.mockResolvedValue({ id: 10, name: 'obras', kind: ChatChannelKind.PRIVATE, companyId: 1, isArchived: false, members: [] });
    jest.spyOn(svc, 'resolveChatScope').mockResolvedValue({ isOmniscient: false, reportIds: [] } as any);
    await expect(svc.publicarComoAsistente(10, 99, 'hola', 1)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.chatMessage.create).not.toHaveBeenCalled();
  });

  it('nadie edita una respuesta del asistente, tampoco quien la pidió', async () => {
    const { svc, prisma } = armar();
    await expect(svc.editMessage(90, 5, 'otra cosa', 1)).rejects.toThrow(/asistente/i);
    expect(prisma.chatMessage.update).not.toHaveBeenCalled();
  });
});
