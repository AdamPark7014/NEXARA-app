import { NotificationsService } from './notifications.service.js';
import { olvidarPreferenciasAvisos } from './avisos-preferencias.js';

/**
 * Perfil › Avisos (20-12-2026): una categoría apagada o el horario de No molestar detienen el aviso en el TELÉFONO,
 * pero la fila de la campana se crea igual. Quien lo decide es `PushDispatchService.permiteAviso`.
 */

function armar(permite: boolean | 'sin-metodo' | 'falla') {
  const create = jest.fn(async ({ data }: any) => ({ id: 1, ...data, triggerUser: null }));
  const prisma: any = {
    notification: { create, findFirst: jest.fn(async () => null) },
    userPreference: { findUnique: jest.fn(async () => null) },
  };
  const pushDispatch: any = {
    sendToUser: jest.fn(async () => undefined),
    buildPushData: jest.fn(() => ({ title: 't' })),
  };
  if (permite === 'falla') pushDispatch.permiteAviso = jest.fn(async () => { throw new Error('caída'); });
  else if (permite !== 'sin-metodo') pushDispatch.permiteAviso = jest.fn(async () => permite);
  const gateway = { notifyUser: jest.fn() };
  const servicio = new NotificationsService(prisma, pushDispatch, gateway);
  return { servicio, create, pushDispatch, gateway };
}

const aviso = { userId: 5, type: 'ACTIVITY_ASSIGNED', category: 'activity', title: 'Nueva actividad', message: 'Te asignaron', priority: 'normal' as const };

describe('NotificationsService · preferencias de avisos', () => {
  beforeEach(() => olvidarPreferenciasAvisos());

  it('si el aviso está permitido: campana, socket del teléfono y push, como siempre', async () => {
    const { servicio, create, gateway, pushDispatch } = armar(true);
    await servicio.createNotification(aviso);
    expect(create).toHaveBeenCalledTimes(1);
    expect(gateway.notifyUser.mock.calls.map((c: any[]) => c[1].event)).toEqual(['notification:new', 'push:show']);
    expect(pushDispatch.sendToUser).toHaveBeenCalledTimes(1);
    expect(pushDispatch.permiteAviso).toHaveBeenCalledWith(5, expect.objectContaining({ event: 'ACTIVITY_ASSIGNED', kind: 'event' }));
  });

  it('si la persona lo apagó: la fila y la campana se quedan, no se pinta como aviso del sistema', async () => {
    const { servicio, create, gateway, pushDispatch } = armar(false);
    const fila = await servicio.createNotification(aviso);
    expect(fila).toMatchObject({ id: 1, userId: 5 });
    expect(create).toHaveBeenCalledTimes(1);
    // La campana en vivo sí; el `push:show` (notificación del sistema) no.
    expect(gateway.notifyUser.mock.calls.map((c: any[]) => c[1].event)).toEqual(['notification:new']);
    // El envío al teléfono se le pide igual al despachador, que vuelve a consultar y lo detiene.
    expect(pushDispatch.sendToUser).toHaveBeenCalledTimes(1);
  });

  it('un despachador sin `permiteAviso` (o que falla) no esconde nada', async () => {
    for (const modo of ['sin-metodo', 'falla'] as const) {
      const { servicio, gateway } = armar(modo);
      await servicio.createNotification(aviso);
      expect(gateway.notifyUser.mock.calls.map((c: any[]) => c[1].event)).toEqual(['notification:new', 'push:show']);
    }
  });

  it('pushOnly (mensajes de chat): apagado, ni socket de sistema; permitido, sale como siempre', async () => {
    const apagado = armar(false);
    await apagado.servicio.pushOnly(5, { title: 'Ana', body: 'Hola', kind: 'chat', event: 'CHAT_MESSAGE' });
    expect(apagado.gateway.notifyUser).not.toHaveBeenCalled();
    expect(apagado.pushDispatch.sendToUser).toHaveBeenCalledTimes(1);

    const permitido = armar(true);
    await permitido.servicio.pushOnly(5, { title: 'Ana', body: 'Hola', kind: 'chat', event: 'CHAT_MESSAGE' });
    expect(permitido.gateway.notifyUser.mock.calls.map((c: any[]) => c[1].event)).toEqual(['push:show']);
  });
});
