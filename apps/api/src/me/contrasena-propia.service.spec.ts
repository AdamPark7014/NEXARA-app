import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import {
  AVISO_AVISOS_NO_QUITADOS,
  AVISO_SESIONES_NO_CERRADAS,
  ContrasenaPropiaService,
  INTENTOS_ANTES_DE_BLOQUEO,
  MINUTOS_DE_BLOQUEO,
} from './contrasena-propia.service.js';

const ACTUAL = 'ViejaClave123';
const NUEVA = 'NuevaClave456';
const AHORA = new Date('2026-12-20T15:00:00Z');

let hashActual: string;
beforeAll(async () => {
  hashActual = await bcrypt.hash(ACTUAL, 4);
});

/**
 * Una «base» mínima con estado: el contador y el bloqueo viven en `estado` y `user.update` / `user.updateMany` los
 * mueven como lo haría Postgres (el incremento es sobre el valor que hay en ese momento, no sobre lo que leyó cada
 * petición). Así las pruebas de varias peticiones a la vez prueban el conteo de verdad.
 */
function armar(usuario: Record<string, unknown> | null | undefined = {}, conBoveda = true) {
  const fila =
    usuario === null
      ? null
      : { id: 9, email: 'ana@nexara.com.mx', isActive: true, passwordHash: hashActual, failedLoginCount: 0, lockedUntil: null, ...usuario };
  const estado = { failedLoginCount: Number(fila?.failedLoginCount ?? 0), lockedUntil: (fila?.lockedUntil ?? null) as Date | null };
  const prisma: any = {
    user: {
      findUnique: jest.fn().mockResolvedValue(fila),
      update: jest.fn().mockImplementation(async ({ data }: any) => {
        const n = data.failedLoginCount;
        if (n && typeof n === 'object' && typeof n.increment === 'number') estado.failedLoginCount += n.increment;
        else if (typeof n === 'number') estado.failedLoginCount = n;
        if ('lockedUntil' in data) estado.lockedUntil = data.lockedUntil;
        return { failedLoginCount: estado.failedLoginCount };
      }),
      updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
        const tope: Date | undefined = where?.lockedUntil?.lte;
        if (tope && estado.lockedUntil && estado.lockedUntil.getTime() <= tope.getTime()) {
          estado.failedLoginCount = data.failedLoginCount;
          estado.lockedUntil = data.lockedUntil;
          return { count: 1 };
        }
        return { count: 0 };
      }),
    },
    userSession: { updateMany: jest.fn().mockResolvedValue({ count: 3 }) },
    userPushEndpoint: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const vault = { olvidar: jest.fn().mockResolvedValue(undefined) };
  return { prisma, vault, estado, service: new ContrasenaPropiaService(prisma, conBoveda ? (vault as any) : undefined) };
}

async function rechazo(p: Promise<unknown>): Promise<HttpException> {
  try {
    await p;
  } catch (e) {
    return e as HttpException;
  }
  throw new Error('Debía rechazarse');
}

/** Las llamadas a `user.update` que escriben la contraseña nueva. */
const escriturasDeHash = (prisma: any) => prisma.user.update.mock.calls.filter(([a]: any[]) => a.data.passwordHash);

describe('ContrasenaPropiaService · cambio correcto', () => {
  it('guarda el hash nuevo, anota la fecha, limpia los fallos y cierra las OTRAS sesiones', async () => {
    const { service, prisma, estado } = armar({ failedLoginCount: 2 });
    const r = await service.cambiar(9, 'jti-de-este-equipo', { actual: ACTUAL, nueva: NUEVA }, { ip: '1.2.3.4', userAgent: 'app' }, AHORA);
    // Sin fallos del cierre, la respuesta no trae `avisoSesiones`.
    expect(r).toEqual({ ok: true, sesionesCerradas: 3 });

    const [escritura] = escriturasDeHash(prisma);
    expect(escritura[0].where).toEqual({ id: 9 });
    const datos = escritura[0].data;
    expect(await bcrypt.compare(NUEVA, datos.passwordHash)).toBe(true);
    expect(await bcrypt.compare(ACTUAL, datos.passwordHash)).toBe(false);
    expect(datos).toMatchObject({ passwordChangedAt: AHORA, failedLoginCount: 0, lockedUntil: null });
    expect(estado).toEqual({ failedLoginCount: 0, lockedUntil: null });

    expect(prisma.userSession.updateMany).toHaveBeenCalledWith({
      where: { userId: 9, revokedAt: null, jti: { not: 'jti-de-este-equipo' } },
      data: { revokedAt: AHORA, revokeReason: 'cambio_contrasena_propia' },
    });
  });

  it('olvida lo que la bóveda del dueño tenía guardado (la contraseña la eligió la persona) y funciona sin bóveda', async () => {
    const a = armar();
    await a.service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA);
    expect(a.vault.olvidar).toHaveBeenCalledWith(9);
    const b = armar({}, false);
    await expect(b.service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA)).resolves.toMatchObject({ ok: true });
  });

  it('la bitácora dice que cambió y cuántas sesiones y avisos cerró, nunca la contraseña', async () => {
    const { service, prisma } = armar();
    await service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, { ip: '1.2.3.4', userAgent: 'app' }, AHORA);
    const fila = prisma.auditLog.create.mock.calls[0][0].data;
    expect(fila).toMatchObject({ entityType: 'Auth', entityId: 9, action: 'PASSWORD_CHANGED_SELF', userId: 9, ipAddress: '1.2.3.4' });
    expect(fila.changes).toEqual({ sesionesCerradas: 3, avisosQuitados: 2, cierreIncompleto: false });
    const todo = JSON.stringify(prisma.auditLog.create.mock.calls) + JSON.stringify(prisma.userSession.updateMany.mock.calls);
    expect(todo).not.toContain(ACTUAL);
    expect(todo).not.toContain(NUEVA);
  });

  it('un token sin jti (viejo) no distingue «esta» sesión: se cierran todas las registradas', async () => {
    const { service, prisma } = armar();
    await service.cambiar(9, null, { actual: ACTUAL, nueva: NUEVA }, {}, AHORA);
    expect(prisma.userSession.updateMany.mock.calls[0][0].where).toEqual({ userId: 9, revokedAt: null });
    expect(prisma.userPushEndpoint.deleteMany.mock.calls[0][0].where).toEqual({ userId: 9, sessionJti: { not: null } });
  });

  it('con la contraseña cambiada se borran los avisos (push) de las otras sesiones, no el de este equipo ni los sin jti', async () => {
    const { service, prisma } = armar();
    await service.cambiar(9, 'jti-de-este-equipo', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA);
    expect(prisma.userPushEndpoint.deleteMany).toHaveBeenCalledTimes(1);
    // `not: null` deja fuera las filas sin jti (altas viejas); `notIn` deja fuera este equipo; el userId, a los demás.
    expect(prisma.userPushEndpoint.deleteMany).toHaveBeenCalledWith({
      where: { userId: 9, sessionJti: { not: null, notIn: ['jti-de-este-equipo'] } },
    });
  });
});

describe('ContrasenaPropiaService · si el cierre de sesiones falla no se responde un ok engañoso', () => {
  it('no pudo cerrar las otras sesiones: la contraseña cambió, `sesionesCerradas` es null (no 0) y viene el aviso', async () => {
    const { service, prisma } = armar();
    prisma.userSession.updateMany.mockRejectedValue(new Error('caída'));
    const r = await service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA);
    expect(r).toEqual({ ok: true, sesionesCerradas: null, avisoSesiones: AVISO_SESIONES_NO_CERRADAS });
    expect(r.avisoSesiones).toContain('Dispositivos con sesión');
    // El cambio de contraseña sí quedó guardado…
    expect(escriturasDeHash(prisma)).toHaveLength(1);
    // …y como esas sesiones siguen abiertas, sus avisos legítimos no se borran.
    expect(prisma.userPushEndpoint.deleteMany).not.toHaveBeenCalled();
    // La bitácora lo dice igual: cierre incompleto, sin inventar un 0.
    expect(prisma.auditLog.create.mock.calls[0][0].data.changes).toEqual({ sesionesCerradas: null, avisosQuitados: null, cierreIncompleto: true });
  });

  it('cerró las sesiones pero no pudo quitar los avisos de esos equipos: lo dice, con el número real de sesiones', async () => {
    const { service, prisma } = armar();
    prisma.userPushEndpoint.deleteMany.mockRejectedValue(new Error('caída'));
    const r = await service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA);
    expect(r).toEqual({ ok: true, sesionesCerradas: 3, avisoSesiones: AVISO_AVISOS_NO_QUITADOS });
    expect(prisma.auditLog.create.mock.calls[0][0].data.changes).toEqual({ sesionesCerradas: 3, avisosQuitados: null, cierreIncompleto: true });
  });

  it('si falla la auditoría o la bóveda, el cambio sigue valiendo', async () => {
    const { service, prisma, vault } = armar();
    prisma.auditLog.create.mockRejectedValue(new Error('sin bitácora'));
    vault.olvidar.mockRejectedValue(new Error('bóveda'));
    await expect(service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA)).resolves.toMatchObject({ ok: true });
  });
});

describe('ContrasenaPropiaService · contraseña actual incorrecta', () => {
  it('es 400 (no 401: las apps cierran la sesión con un 401), con su código y los intentos que quedan', async () => {
    const { service, prisma } = armar({ failedLoginCount: 1 });
    const e = await rechazo(service.cambiar(9, 'j', { actual: 'otra', nueva: NUEVA }, {}, AHORA));
    expect(e).toBeInstanceOf(BadRequestException);
    expect(e.getStatus()).toBe(400);
    expect(e.getResponse()).toMatchObject({ code: 'CONTRASENA_ACTUAL_INCORRECTA', intentosRestantes: INTENTOS_ANTES_DE_BLOQUEO - 2 });
    expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
    expect(prisma.userPushEndpoint.deleteMany).not.toHaveBeenCalled();
  });

  it('el contador sube con un incremento atómico en la base, no con «lo que leí + 1»', async () => {
    const { service, prisma } = armar({ failedLoginCount: 1 });
    await rechazo(service.cambiar(9, 'j', { actual: 'otra', nueva: NUEVA }, {}, AHORA));
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect(prisma.user.update.mock.calls[0][0]).toEqual({
      where: { id: 9 },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
  });

  it('el quinto fallo seguido bloquea la cuenta 15 minutos (como el inicio de sesión) y responde 429', async () => {
    const { service, prisma, estado } = armar({ failedLoginCount: INTENTOS_ANTES_DE_BLOQUEO - 1 });
    const e = await rechazo(service.cambiar(9, 'j', { actual: 'otra', nueva: NUEVA }, {}, AHORA));
    expect(e.getStatus()).toBe(429);
    expect(e.getResponse()).toMatchObject({ code: 'CUENTA_BLOQUEADA', minutos: MINUTOS_DE_BLOQUEO });
    expect(estado.failedLoginCount).toBe(INTENTOS_ANTES_DE_BLOQUEO);
    expect(estado.lockedUntil).toEqual(new Date(AHORA.getTime() + 15 * 60_000));
    expect(prisma.user.update.mock.calls[1][0].data).toEqual({ lockedUntil: new Date(AHORA.getTime() + 15 * 60_000) });
  });

  it('el bloqueo sale del valor que devuelve la base, no de lo que se leyó antes (otra petición se adelantó)', async () => {
    const { service, estado, prisma } = armar({ failedLoginCount: 0 });
    // Entre la lectura (0 fallos) y el incremento, otras peticiones ya habían gastado cuatro intentos.
    prisma.user.update.mockResolvedValueOnce({ failedLoginCount: 5 });
    const e = await rechazo(service.cambiar(9, 'j', { actual: 'otra', nueva: NUEVA }, {}, AHORA));
    expect(e.getStatus()).toBe(429);
    expect(e.getResponse()).toMatchObject({ code: 'CUENTA_BLOQUEADA' });
    expect(estado.lockedUntil).toEqual(new Date(AHORA.getTime() + 15 * 60_000));
  });

  it('con la cuenta bloqueada responde 429 sin siquiera comparar ni contar, aunque la contraseña sea la buena', async () => {
    const { service, prisma } = armar({ failedLoginCount: 5, lockedUntil: new Date(AHORA.getTime() + 10 * 60_000) });
    const e = await rechazo(service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA));
    expect(e.getStatus()).toBe(429);
    expect(e.getResponse()).toMatchObject({ code: 'CUENTA_BLOQUEADA', minutos: 10 });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('un bloqueo ya vencido empieza de cero: el primer error no vuelve a bloquear', async () => {
    const { service, prisma, estado } = armar({ failedLoginCount: 5, lockedUntil: new Date(AHORA.getTime() - 60_000) });
    const e = await rechazo(service.cambiar(9, 'j', { actual: 'otra', nueva: NUEVA }, {}, AHORA));
    expect(e.getStatus()).toBe(400);
    expect(e.getResponse()).toMatchObject({ intentosRestantes: INTENTOS_ANTES_DE_BLOQUEO - 1 });
    // El reinicio va condicionado a que el bloqueo siga vencido.
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 9, lockedUntil: { lte: AHORA } },
      data: { failedLoginCount: 0, lockedUntil: null },
    });
    expect(estado).toEqual({ failedLoginCount: 1, lockedUntil: null });
  });

  it('el sexto intento que llega antes de que se escriba el bloqueo ni se compara, aunque traiga la contraseña buena', async () => {
    const { service, prisma } = armar({ failedLoginCount: 0 });
    prisma.user.update.mockResolvedValueOnce({ failedLoginCount: INTENTOS_ANTES_DE_BLOQUEO + 1 });
    const e = await rechazo(service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA));
    expect(e.getStatus()).toBe(429);
    expect(escriturasDeHash(prisma)).toHaveLength(0);
    expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
  });

  it('varias peticiones a la vez no pueden probar más de 5 contraseñas: la buena que llega después del quinto intento no entra', async () => {
    const { service, prisma, estado } = armar({ failedLoginCount: 0 });
    const intentos = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', ACTUAL, 'm8'].map((actual) =>
      rechazo(service.cambiar(9, 'j', { actual, nueva: NUEVA }, {}, AHORA)),
    );
    const errores = await Promise.all(intentos);
    expect(errores.map((e) => e.getStatus())).toEqual([400, 400, 400, 400, 429, 429, 429, 429]);
    expect(errores.slice(0, 4).map((e) => (e.getResponse() as any).intentosRestantes)).toEqual([4, 3, 2, 1]);
    // Todos reservaron su intento (8 incrementos, ninguno perdido) y la contraseña no cambió.
    expect(estado.failedLoginCount).toBe(8);
    expect(estado.lockedUntil).toEqual(new Date(AHORA.getTime() + 15 * 60_000));
    expect(escriturasDeHash(prisma)).toHaveLength(0);
    expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
  });

  it('una contraseña buena dentro de los 5 intentos sí entra y deja el contador en cero', async () => {
    const { service, estado } = armar({ failedLoginCount: INTENTOS_ANTES_DE_BLOQUEO - 1 });
    await expect(service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA)).resolves.toMatchObject({ ok: true });
    expect(estado).toEqual({ failedLoginCount: 0, lockedUntil: null });
  });
});

describe('ContrasenaPropiaService · reglas de la contraseña nueva', () => {
  it('cumple la regla de las altas: 8 a 72 caracteres, con letras y números; se rechaza antes de leer la base', async () => {
    const { service, prisma } = armar();
    const malas = ['corta1', 'sololetrasaquiii', '1234567890', 'a1'.repeat(37), `${'ñ'.repeat(40)}a1`];
    for (const nueva of malas) {
      const e = await rechazo(service.cambiar(9, 'j', { actual: ACTUAL, nueva }, {}, AHORA));
      expect(e).toBeInstanceOf(BadRequestException);
      expect(e.getResponse()).toMatchObject({ code: 'CONTRASENA_NUEVA_DEBIL', message: 'La contraseña debe tener al menos 8 caracteres, con letras y números.' });
    }
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('debe ser distinta de la actual; la actual era la buena, así que no cuenta como intento fallido', async () => {
    const { service, prisma, estado } = armar({ failedLoginCount: 2 });
    const e = await rechazo(service.cambiar(9, 'j', { actual: ACTUAL, nueva: ACTUAL }, {}, AHORA));
    expect(e.getResponse()).toMatchObject({ code: 'CONTRASENA_IGUAL' });
    expect(escriturasDeHash(prisma)).toHaveLength(0);
    expect(estado.failedLoginCount).toBe(0);
    expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
  });

  it('una contraseña mal escrita no llega a «igual a la nueva»: primero se verifica la actual', async () => {
    const { service } = armar();
    const e = await rechazo(service.cambiar(9, 'j', { actual: 'MalaClave999', nueva: 'MalaClave999' }, {}, AHORA));
    expect(e.getResponse()).toMatchObject({ code: 'CONTRASENA_ACTUAL_INCORRECTA' });
  });

  it('faltan campos o no son texto: 400 con su código', async () => {
    const { service } = armar();
    for (const [cuerpo, codigo] of [
      [undefined, 'FALTA_CONTRASENA_ACTUAL'],
      [{}, 'FALTA_CONTRASENA_ACTUAL'],
      [{ actual: ACTUAL }, 'FALTA_CONTRASENA_NUEVA'],
      [{ actual: 123, nueva: NUEVA }, 'FALTA_CONTRASENA_ACTUAL'],
      [{ actual: ACTUAL, nueva: ['x'] }, 'FALTA_CONTRASENA_NUEVA'],
    ] as const) {
      const e = await rechazo(service.cambiar(9, 'j', cuerpo as any, {}, AHORA));
      expect(e.getResponse()).toMatchObject({ code: codigo });
    }
  });

  it('una cuenta que no existe o está inactiva no puede cambiarla', async () => {
    for (const usuario of [null, { isActive: false }]) {
      const { service } = armar(usuario);
      await expect(service.cambiar(9, 'j', { actual: ACTUAL, nueva: NUEVA }, {}, AHORA)).rejects.toBeInstanceOf(NotFoundException);
    }
  });

  it('nada de lo que responde o lanza contiene las contraseñas', async () => {
    const { service } = armar();
    const e = await rechazo(service.cambiar(9, 'j', { actual: 'MalaClave999', nueva: NUEVA }, {}, AHORA));
    expect(JSON.stringify(e.getResponse())).not.toContain('MalaClave999');
    expect(JSON.stringify(e.getResponse())).not.toContain(NUEVA);
  });
});
