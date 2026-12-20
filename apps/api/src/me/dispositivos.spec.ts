import { BadRequestException, NotFoundException } from '@nestjs/common';
import { MOBILE_SESSION_IDLE_MS } from '../auth/sesion-inactividad.js';
import { aDispositivos, ipEnmascarada, sesionVigente, type SesionGuardada } from './dispositivos.js';
import { DispositivosService, MOTIVO_CIERRE_REMOTO } from './dispositivos.service.js';

const AHORA = new Date('2026-12-20T15:00:00Z');
const horas = (h: number) => new Date(AHORA.getTime() + h * 3_600_000);
const dias = (d: number) => horas(d * 24);

const UA_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const UA_APP_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) NexaraApp/1.4';

function sesion(over: Partial<SesionGuardada> = {}): SesionGuardada {
  return {
    id: 1,
    jti: 'jti-1',
    device: 'Chrome · Windows',
    ipAddress: '189.203.14.77',
    userAgent: UA_CHROME,
    createdAt: dias(-2),
    lastSeenAt: horas(-1),
    expiresAt: horas(3),
    revokedAt: null,
    ...over,
  };
}

describe('dispositivos · ipEnmascarada', () => {
  it('oculta el último tramo: sirve para reconocer la red, no para rastrear', () => {
    expect(ipEnmascarada('189.203.14.77')).toBe('189.203.14.*');
    expect(ipEnmascarada('::ffff:189.203.14.77')).toBe('189.203.14.*');
    expect(ipEnmascarada('2806:2f0:5060:1234:abcd::1')).toBe('2806:2f0:*');
    expect(ipEnmascarada('::1')).toBe('*');
  });
  it('sin IP o con basura, nada', () => {
    expect(ipEnmascarada(null)).toBeNull();
    expect(ipEnmascarada('')).toBeNull();
    expect(ipEnmascarada('no-es-ip')).toBeNull();
  });
});

describe('dispositivos · sesionVigente (la misma regla que el servidor)', () => {
  it('navegador: vigente mientras su token no venza', () => {
    expect(sesionVigente(sesion({ expiresAt: horas(1) }), AHORA)).toBe(true);
    expect(sesionVigente(sesion({ expiresAt: horas(-1) }), AHORA)).toBe(false);
  });

  it('app: se renueva sola; vive hasta 30 días sin usarse aunque su token ya haya vencido', () => {
    const app = { userAgent: UA_APP_IOS, device: 'NexaraApp · iOS', expiresAt: dias(-3), createdAt: dias(-40) };
    expect(sesionVigente(sesion({ ...app, lastSeenAt: dias(-29) }), AHORA)).toBe(true);
    expect(sesionVigente(sesion({ ...app, lastSeenAt: new Date(AHORA.getTime() - MOBILE_SESSION_IDLE_MS - 1000) }), AHORA)).toBe(false);
  });

  it('una sesión cerrada nunca cuenta, sea cual sea el motivo', () => {
    expect(sesionVigente(sesion({ revokedAt: horas(-1) }), AHORA)).toBe(false);
    expect(sesionVigente(sesion({ userAgent: UA_APP_IOS, revokedAt: horas(-1) }), AHORA)).toBe(false);
  });
});

describe('dispositivos · aDispositivos', () => {
  it('describe cada sesión con lo que se guardó, marca la actual y la pone primero', () => {
    const lista = aDispositivos(
      [
        sesion({ id: 1, jti: 'otra', lastSeenAt: horas(-5) }),
        sesion({ id: 2, jti: 'esta', device: 'NexaraApp · iOS', userAgent: UA_APP_IOS, expiresAt: dias(-1), lastSeenAt: horas(-30), ipAddress: '2806:2f0:5060:1234::1' }),
        sesion({ id: 3, jti: 'reciente', lastSeenAt: horas(-1) }),
      ],
      'esta',
      AHORA,
    );
    expect(lista.map((d) => d.id)).toEqual([2, 3, 1]);
    expect(lista[0]).toMatchObject({
      id: 2,
      nombre: 'NexaraApp · iOS',
      tipo: 'Móvil',
      plataforma: 'iOS',
      esApp: true,
      actual: true,
      ip: '2806:2f0:*',
    });
    expect(lista[1]).toMatchObject({ nombre: 'Chrome · Windows', tipo: 'Escritorio', plataforma: 'Windows', esApp: false, actual: false, ip: '189.203.14.*' });
    expect(lista.filter((d) => d.actual)).toHaveLength(1);
  });

  it('no enseña las vencidas ni las cerradas', () => {
    const lista = aDispositivos(
      [sesion({ id: 1 }), sesion({ id: 2, jti: 'b', expiresAt: horas(-2) }), sesion({ id: 3, jti: 'c', revokedAt: horas(-1) })],
      null,
      AHORA,
    );
    expect(lista.map((d) => d.id)).toEqual([1]);
    expect(lista[0].actual).toBe(false);
  });

  it('no inventa: sin nombre guardado usa lo que se deduce del agente de usuario, y sin eso lo dice', () => {
    const [a] = aDispositivos([sesion({ device: null })], null, AHORA);
    expect(a.nombre).toBe('Chrome · Windows');
    const [b] = aDispositivos([sesion({ device: '  ', userAgent: null })], null, AHORA);
    expect(b.nombre.length).toBeGreaterThan(0);
    expect(b.plataforma).toBe('');
  });

  it('el último uso nunca es anterior al inicio', () => {
    const [d] = aDispositivos([sesion({ createdAt: horas(-3), lastSeenAt: horas(-4) })], null, AHORA);
    expect(d.ultimoUso).toBe(horas(-3).toISOString());
    expect(d.inicio).toBe(horas(-3).toISOString());
  });
});

function armar(filas: Array<Partial<SesionGuardada> & { userId?: number }> = []) {
  const prisma: any = {
    userSession: {
      findMany: jest.fn().mockResolvedValue(filas.map((f) => sesion(f))),
      findFirst: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    userPushEndpoint: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  return { prisma, service: new DispositivosService(prisma) };
}

describe('DispositivosService.listar', () => {
  it('solo pide las sesiones de la persona, sin cerrar y sin vencer, y no más de 50', async () => {
    const { prisma, service } = armar([{ id: 1, jti: 'esta' }]);
    const r = await service.listar(9, 'esta', AHORA);
    const consulta = prisma.userSession.findMany.mock.calls[0][0];
    expect(consulta.where).toMatchObject({ userId: 9, revokedAt: null });
    expect(consulta.where.OR).toEqual([{ expiresAt: { gt: AHORA } }, { lastSeenAt: { gt: new Date(AHORA.getTime() - MOBILE_SESSION_IDLE_MS) } }]);
    expect(consulta.take).toBe(50);
    // Nunca se piden ni el jti de otros ni tokens: el listado no los enseña.
    expect(JSON.stringify(r)).not.toContain('jti');
    expect(r.dispositivos).toHaveLength(1);
    expect(r.dispositivos[0].actual).toBe(true);
  });
});

describe('DispositivosService.cerrar', () => {
  it('cierra la sesión de otro equipo y deja constancia', async () => {
    const { prisma, service } = armar();
    prisma.userSession.findFirst.mockResolvedValue({ id: 5, jti: 'otro', revokedAt: null, device: 'Chrome · Windows' });
    const r = await service.cerrar(9, 'esta', 5, { ip: '189.203.14.77', userAgent: 'ua' });
    expect(r).toEqual({ ok: true, yaCerrada: false, avisosQuitados: 2 });
    expect(prisma.userSession.findFirst.mock.calls[0][0].where).toEqual({ id: 5, userId: 9 });
    const upd = prisma.userSession.updateMany.mock.calls[0][0];
    expect(upd.where).toEqual({ id: 5, userId: 9, revokedAt: null });
    expect(upd.data).toMatchObject({ revokeReason: MOTIVO_CIERRE_REMOTO });
    expect(upd.data.revokedAt).toBeInstanceOf(Date);
    const auditoria = prisma.auditLog.create.mock.calls[0][0].data;
    expect(auditoria).toMatchObject({ entityType: 'Auth', entityId: 9, action: 'SESSION_CLOSED_BY_USER', userId: 9 });
    expect(JSON.stringify(auditoria)).not.toContain('otro'); // el jti no se copia
  });

  it('al cerrar la sesión de un equipo se borran los avisos (push) dados de alta con ESA sesión, solo de esta persona', async () => {
    const { prisma, service } = armar();
    prisma.userSession.findFirst.mockResolvedValue({ id: 5, jti: 'jti-del-otro-equipo', revokedAt: null, device: null });
    await service.cerrar(9, 'esta', 5);
    expect(prisma.userPushEndpoint.deleteMany).toHaveBeenCalledTimes(1);
    // Solo ese jti: los tokens sin jti (altas viejas) y los de otras sesiones no entran en el filtro.
    expect(prisma.userPushEndpoint.deleteMany).toHaveBeenCalledWith({ where: { userId: 9, sessionJti: 'jti-del-otro-equipo' } });
  });

  it('el aviso de un equipo se quita aunque el cierre ya se hubiera hecho antes (reintento tras un fallo)', async () => {
    const { prisma, service } = armar();
    prisma.userSession.findFirst.mockResolvedValue({ id: 5, jti: 'otro', revokedAt: horas(-1), device: null });
    const r = await service.cerrar(9, 'esta', 5);
    expect(r).toEqual({ ok: true, yaCerrada: true, avisosQuitados: 2 });
    expect(prisma.userPushEndpoint.deleteMany).toHaveBeenCalledWith({ where: { userId: 9, sessionJti: 'otro' } });
  });

  it('si no se pudieron quitar los avisos la sesión ya quedó cerrada: responde avisosQuitados null, no un ok engañoso', async () => {
    const { prisma, service } = armar();
    prisma.userSession.findFirst.mockResolvedValue({ id: 5, jti: 'otro', revokedAt: null, device: null });
    prisma.userPushEndpoint.deleteMany.mockRejectedValue(new Error('caída'));
    const r = await service.cerrar(9, 'esta', 5);
    expect(r).toEqual({ ok: true, yaCerrada: false, avisosQuitados: null });
    expect(prisma.userSession.updateMany).toHaveBeenCalledTimes(1);
  });

  it('la sesión en uso (400) o ajena (404) no llega a tocar los avisos', async () => {
    const { prisma, service } = armar();
    prisma.userSession.findFirst.mockResolvedValue({ id: 5, jti: 'esta', revokedAt: null, device: null });
    await expect(service.cerrar(9, 'esta', 5)).rejects.toBeInstanceOf(BadRequestException);
    prisma.userSession.findFirst.mockResolvedValue(null);
    await expect(service.cerrar(9, 'esta', 6)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.userPushEndpoint.deleteMany).not.toHaveBeenCalled();
  });

  it('la sesión de otra persona o inexistente es 404, y no se toca nada', async () => {
    const { prisma, service } = armar();
    prisma.userSession.findFirst.mockResolvedValue(null);
    await expect(service.cerrar(9, 'esta', 77)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
  });

  it('la sesión que se está usando no se cierra por aquí (eso es «Cerrar sesión»)', async () => {
    const { prisma, service } = armar();
    prisma.userSession.findFirst.mockResolvedValue({ id: 5, jti: 'esta', revokedAt: null, device: null });
    await expect(service.cerrar(9, 'esta', 5)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
  });

  it('repetir (doble toque) sobre una sesión ya cerrada responde bien y no vuelve a escribir', async () => {
    const { prisma, service } = armar();
    prisma.userSession.findFirst.mockResolvedValue({ id: 5, jti: 'otro', revokedAt: horas(-1), device: null });
    expect(await service.cerrar(9, 'esta', 5)).toEqual({ ok: true, yaCerrada: true, avisosQuitados: 2 });
    expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('si otro cierre ganó la carrera (count 0) también es «ya cerrada», sin auditoría doble', async () => {
    const { prisma, service } = armar();
    prisma.userSession.findFirst.mockResolvedValue({ id: 5, jti: 'otro', revokedAt: null, device: null });
    prisma.userSession.updateMany.mockResolvedValue({ count: 0 });
    expect(await service.cerrar(9, 'esta', 5)).toEqual({ ok: true, yaCerrada: true, avisosQuitados: 2 });
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('un id inválido es 400; si la auditoría falla, el cierre sigue valiendo', async () => {
    const { prisma, service } = armar();
    await expect(service.cerrar(9, 'esta', 0)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.cerrar(9, 'esta', 1.5)).rejects.toBeInstanceOf(BadRequestException);
    prisma.userSession.findFirst.mockResolvedValue({ id: 5, jti: 'otro', revokedAt: null, device: null });
    prisma.auditLog.create.mockRejectedValue(new Error('sin bitácora'));
    expect(await service.cerrar(9, 'esta', 5)).toEqual({ ok: true, yaCerrada: false, avisosQuitados: 2 });
  });
});
