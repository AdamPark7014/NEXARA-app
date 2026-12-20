// `jest.mock` no se eleva aquí (isolatedModules): va antes de los imports.
jest.mock('firebase-admin', () => {
  const send = jest.fn().mockResolvedValue('mensaje-1');
  return {
    apps: [],
    initializeApp: jest.fn(),
    credential: { cert: jest.fn((c: unknown) => c) },
    messaging: () => ({ send }),
    __send: send,
  };
});
jest.mock('web-push', () => ({ setVapidDetails: jest.fn(), sendNotification: jest.fn() }));

import * as admin from 'firebase-admin';
import { CATEGORIA_APNS_CHAT, categoriaApns, PushDispatchService } from './push-dispatch.service.js';

const enviar = (admin as unknown as { __send: jest.Mock }).__send;

function armar() {
  const prisma = {
    userPushEndpoint: {
      findMany: jest.fn().mockResolvedValue([{ id: 1, userId: 9, fcmToken: 'token-de-prueba-1234', webPushEndpoint: null, webPushKeys: null }]),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };
  return { prisma, svc: new PushDispatchService(prisma as never) };
}

describe('PushDispatchService.sendToUser: categoría de iOS (`aps.category`)', () => {
  const claveAnterior = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  beforeAll(() => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'prueba', client_email: 'a@b.c', private_key: 'x' });
  });
  afterAll(() => {
    if (claveAnterior === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = claveAnterior;
  });
  beforeEach(() => enviar.mockClear());

  it('el aviso de chat lleva `aps.category = CHAT_MESSAGE` y conserva el resto del `aps`', async () => {
    const { svc } = armar();
    await svc.sendToUser(9, { title: 'Ana', body: 'Hola', kind: 'chat', threadId: 'canal-3', messageId: 55 });

    expect(enviar).toHaveBeenCalledTimes(1);
    const mensaje = enviar.mock.calls[0]![0];
    expect(mensaje.apns.payload.aps).toEqual({
      alert: { title: 'Ana', body: 'Hola' },
      sound: 'default',
      'mutable-content': 1,
      category: CATEGORIA_APNS_CHAT,
    });
    expect(CATEGORIA_APNS_CHAT).toBe('CHAT_MESSAGE');
    // Lo demás del mensaje no cambia: `data` (con su `kind` y `thread_id`), la prioridad y las cabeceras de APNs.
    expect(mensaje.apns.payload.data.kind).toBe('chat');
    expect(mensaje.apns.payload.data.thread_id).toBe('canal-3');
    expect(mensaje.apns.headers).toEqual({ 'apns-priority': '10', 'apns-push-type': 'alert' });
    expect(mensaje.android).toEqual({ priority: 'high' });
  });

  it('un aviso que no es de chat queda exactamente como estaba, sin categoría', async () => {
    const { svc } = armar();
    await svc.sendToUser(9, { title: 'Aprobación', body: 'Te toca', kind: 'event', tag: 'nexara-77' });

    const mensaje = enviar.mock.calls[0]![0];
    expect(mensaje.apns.payload.aps).toEqual({
      alert: { title: 'Aprobación', body: 'Te toca' },
      sound: 'default',
      'mutable-content': 1,
    });
    expect('category' in mensaje.apns.payload.aps).toBe(false);
  });

  it('sin `kind` se trata como evento: sin categoría', async () => {
    const { svc } = armar();
    await svc.sendToUser(9, { title: 'x', body: 'y' });
    expect('category' in enviar.mock.calls[0]![0].apns.payload.aps).toBe(false);
  });

  it('categoriaApns: solo el chat tiene categoría', () => {
    expect(categoriaApns('chat')).toBe('CHAT_MESSAGE');
    expect(categoriaApns('event')).toBeUndefined();
    expect(categoriaApns('gps')).toBeUndefined();
  });
});
