import { DevicesController } from './devices.controller.js';

function armar() {
  const devices: any = {
    registerFcmToken: jest.fn().mockResolvedValue({ ok: true, id: 1 }),
    registerVoipToken: jest.fn().mockResolvedValue({ ok: true, id: 2 }),
    registerWebPush: jest.fn().mockResolvedValue({ ok: true, id: 3 }),
  };
  return { devices, controller: new DevicesController(devices) };
}

describe('DevicesController · el alta de avisos lleva la sesión (jti) de quien la hace', () => {
  const usuario = { id: 9, jti: 'jti-9' };

  it('push-token, voip-token y web-push pasan el jti de la sesión actual', async () => {
    const { devices, controller } = armar();
    await controller.registerPushToken(usuario, { token: 't' } as any);
    await controller.registerVoipToken(usuario, { token: 'v' } as any);
    await controller.registerWebPush(usuario, { subscription: { endpoint: 'e', keys: {} } } as any);
    expect(devices.registerFcmToken).toHaveBeenCalledWith(9, { token: 't' }, 'jti-9');
    expect(devices.registerVoipToken).toHaveBeenCalledWith(9, { token: 'v' }, 'jti-9');
    expect(devices.registerWebPush).toHaveBeenCalledWith(9, { subscription: { endpoint: 'e', keys: {} } }, 'jti-9');
  });

  it('un token de sesión viejo, sin jti, da de alta igual (sin sesión asociada)', async () => {
    const { devices, controller } = armar();
    await controller.registerPushToken({ id: 9 }, { token: 't' } as any);
    expect(devices.registerFcmToken).toHaveBeenCalledWith(9, { token: 't' }, undefined);
  });

  it('clientes y usuarios de sucursal siguen sin poder registrar avisos', async () => {
    const { devices, controller } = armar();
    for (const u of [{ id: 9, isClient: true }, { id: 9, isBranchUser: true }, {}]) {
      await expect(controller.registerPushToken(u, { token: 't' } as any)).resolves.toEqual({ ok: false, reason: 'forbidden' });
    }
    expect(devices.registerFcmToken).not.toHaveBeenCalled();
  });
});
