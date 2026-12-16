import { BadRequestException } from '@nestjs/common';
import { ChatChannelKind } from '@prisma/client';
import { ChatService } from '../../chat/chat.service.js';
import { SIN_HILO_EN_MESA, SLUG_MESA, exigeHilo } from './mesa-clientes.js';

/**
 * En «Prospectos» cada prospecto es un hilo que solo ven gerencia y quien lo atiende. Una app que todavía no trae la
 * vista por prospecto abre el canal como cualquier otro: si ahí se pudiera escribir un mensaje suelto, lo leerían
 * todos los que atienden a otros prospectos. La regla vive en el servidor para que valga con cualquier versión.
 */
describe('Mesa de clientes · nada se escribe fuera del hilo de un prospecto', () => {
  const AHORA = new Date('2026-12-16T10:00:00Z');

  function armar(slug: string | null) {
    const prisma: any = {
      chatMessage: {
        findFirst: jest.fn(),
        create: jest.fn(async ({ data }: any) => ({
          id: 91,
          createdAt: AHORA,
          updatedAt: AHORA,
          editedAt: null,
          pinnedAt: null,
          pinnedById: null,
          deletedAt: null,
          deletedById: null,
          author: { id: 5, nombre: 'Mariana', email: 'mariana@x.com' },
          reactions: [],
          _count: { replies: 0 },
          parent: null,
          ...data,
        })),
      },
      chatChannel: { update: jest.fn() },
      chatChannelMember: { updateMany: jest.fn(), findMany: jest.fn(async () => [{ userId: 5 }, { userId: 6 }]) },
    };
    const realtime = { emitToRoom: jest.fn(), emitToUser: jest.fn() };
    const service = new ChatService(prisma, realtime as any, { createNotification: jest.fn(), pushOnly: jest.fn() } as any);
    jest.spyOn(service as any, 'assertChannelAccess').mockResolvedValue({
      channel: { id: 3, companyId: 7, name: 'Prospectos', kind: ChatChannelKind.PRIVATE, slug },
    });
    jest.spyOn(service as any, 'audienciaDe').mockImplementation(async (id: unknown) =>
      id == null ? null : { id, channelId: 3, nombre: 'Prospecto 6', externa: false, miembros: [5] },
    );
    jest.spyOn(service as any, 'notifyUserMentions').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'pushNewMessage').mockResolvedValue(undefined);
    return { service, prisma };
  }

  it('solo el canal de la mesa exige hilo', () => {
    expect(exigeHilo(SLUG_MESA)).toBe(true);
    for (const otro of ['general', 'servicio-4', 'mesa-clientes-2', '', null, undefined]) expect(exigeHilo(otro)).toBe(false);
  });

  it('un mensaje suelto en Prospectos se rechaza, con el porqué, y no se guarda nada', async () => {
    const { service, prisma } = armar(SLUG_MESA);
    const intento = service.postMessage(3, 5, { body: 'Le marco a las 5' }, 7);
    await expect(intento).rejects.toBeInstanceOf(BadRequestException);
    await expect(intento).rejects.toThrow(SIN_HILO_EN_MESA);
    expect(prisma.chatMessage.create).not.toHaveBeenCalled();
  });

  it('un adjunto suelto tampoco entra', async () => {
    const { service, prisma } = armar(SLUG_MESA);
    await expect(
      service.postMessage(3, 5, { body: '', attachmentUrl: '/uploads/chat/1-ab-foto.jpg', attachmentName: 'foto.jpg' }, 7),
    ).rejects.toThrow(SIN_HILO_EN_MESA);
    expect(prisma.chatMessage.create).not.toHaveBeenCalled();
  });

  it('dentro del hilo del prospecto se guarda como siempre', async () => {
    const { service, prisma } = armar(SLUG_MESA);
    await service.postMessage(3, 5, { body: 'Le marco a las 5', audienciaId: 40 }, 7);
    expect(prisma.chatMessage.create.mock.calls[0][0].data).toMatchObject({ body: 'Le marco a las 5', audienciaId: 40 });
  });

  it('contestar el mensaje de un prospecto hereda su hilo (así contesta una app sin la vista por prospecto)', async () => {
    const { service, prisma } = armar(SLUG_MESA);
    prisma.chatMessage.findFirst.mockResolvedValue({ audienciaId: 40 });
    await service.postMessage(3, 5, { body: 'Ya le escribí por WhatsApp', parentId: 12 }, 7);
    expect(prisma.chatMessage.create.mock.calls[0][0].data).toMatchObject({ parentId: 12, audienciaId: 40 });
  });

  it('en cualquier otro canal un mensaje suelto sale igual que siempre', async () => {
    // La sala del cliente (servicio-<id>) tiene su propia regla: `carrilPorOmision` en servicios/sala-reglas.ts.
    for (const slug of ['general', null]) {
      const { service, prisma } = armar(slug);
      await service.postMessage(3, 5, { body: 'hola' }, 7);
      expect(prisma.chatMessage.create.mock.calls[0][0].data).toMatchObject({ body: 'hola', audienciaId: null });
    }
  });
});
