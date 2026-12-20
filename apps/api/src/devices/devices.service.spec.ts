import { DevicesService, sesionDelAlta } from './devices.service.js';

function armar() {
  const prisma: any = {
    userPushEndpoint: {
      upsert: jest.fn().mockResolvedValue({ id: 7 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  return { prisma, service: new DevicesService(prisma) };
}

describe('sesionDelAlta · con qué sesión se da de alta un token de aviso', () => {
  it('el jti de la sesión; sin jti (token viejo de la app) queda vacío', () => {
    expect(sesionDelAlta('abc-123')).toEqual({ sessionJti: 'abc-123' });
    expect(sesionDelAlta('  abc-123  ')).toEqual({ sessionJti: 'abc-123' });
    for (const raro of [undefined, null, '', '   ', 42 as any]) {
      expect(sesionDelAlta(raro)).toEqual({ sessionJti: null });
    }
  });

  it('no pasa de 64 caracteres (el largo de la columna)', () => {
    expect(sesionDelAlta('x'.repeat(100)).sessionJti).toHaveLength(64);
  });
});

describe('DevicesService · el alta del token guarda la sesión con la que se hizo', () => {
  it('FCM: crea y actualiza con el jti', async () => {
    const { prisma, service } = armar();
    await expect(service.registerFcmToken(9, { token: ' tok-1 ' } as any, 'jti-9')).resolves.toEqual({ ok: true, id: 7 });
    expect(prisma.userPushEndpoint.upsert).toHaveBeenCalledWith({
      where: { fcmToken: 'tok-1' },
      create: { userId: 9, fcmToken: 'tok-1', sessionJti: 'jti-9' },
      update: { userId: 9, sessionJti: 'jti-9' },
    });
  });

  it('VoIP: crea y actualiza con el jti', async () => {
    const { prisma, service } = armar();
    await service.registerVoipToken(9, { token: 'ABCDEF', sandbox: true } as any, 'jti-9');
    expect(prisma.userPushEndpoint.upsert).toHaveBeenCalledWith({
      where: { voipToken: 'abcdef' },
      create: { userId: 9, voipToken: 'abcdef', voipSandbox: true, sessionJti: 'jti-9' },
      update: { userId: 9, voipSandbox: true, sessionJti: 'jti-9' },
    });
  });

  it('Web Push: crea y actualiza con el jti', async () => {
    const { prisma, service } = armar();
    const keys = { p256dh: 'a', auth: 'b' };
    await service.registerWebPush(9, { subscription: { endpoint: ' https://push.example/1 ', keys } } as any, 'jti-9');
    expect(prisma.userPushEndpoint.upsert).toHaveBeenCalledWith({
      where: { webPushEndpoint: 'https://push.example/1' },
      create: { userId: 9, webPushEndpoint: 'https://push.example/1', webPushKeys: keys, sessionJti: 'jti-9' },
      update: { userId: 9, webPushKeys: keys, sessionJti: 'jti-9' },
    });
  });

  it('sin jti el token queda sin sesión (nada lo cierra ni lo borra), también al reasignarlo a otra sesión sin jti', async () => {
    const { prisma, service } = armar();
    await service.registerFcmToken(9, { token: 'tok-1' } as any);
    expect(prisma.userPushEndpoint.upsert).toHaveBeenCalledWith({
      where: { fcmToken: 'tok-1' },
      create: { userId: 9, fcmToken: 'tok-1', sessionJti: null },
      update: { userId: 9, sessionJti: null },
    });
  });

  it('un token vacío no escribe nada', async () => {
    const { prisma, service } = armar();
    await expect(service.registerFcmToken(9, { token: '   ' } as any, 'jti-9')).resolves.toEqual({ ok: false, reason: 'empty_token' });
    await expect(service.registerWebPush(9, { subscription: { endpoint: '  ', keys: {} } } as any, 'jti-9')).resolves.toEqual({
      ok: false,
      reason: 'empty_endpoint',
    });
    expect(prisma.userPushEndpoint.upsert).not.toHaveBeenCalled();
  });

  it('las bajas siguen igual: solo de la propia persona', async () => {
    const { prisma, service } = armar();
    await service.removeFcmToken(9, 'tok-1');
    await service.removeVoipToken(9);
    expect(prisma.userPushEndpoint.deleteMany).toHaveBeenNthCalledWith(1, { where: { userId: 9, fcmToken: 'tok-1' } });
    expect(prisma.userPushEndpoint.deleteMany).toHaveBeenNthCalledWith(2, { where: { userId: 9, voipToken: { not: null } } });
  });
});
