import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { PERMISSIONS } from '../permissions';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { normalizarTipo } from '../registros/tipos-registro';
import { getTenantStore, runWithTenantAsync } from '../tenant/tenant-context';
import { REGLAS_VIGILANTE, esConsultaSegura } from './reglas-vigilante';
import {
  MARGEN_ESPERA_MS,
  MUESTRA_VIGILANTE,
  TOPE_REGLA_MS,
  VigilanteReglasController,
  VigilanteReglasService,
} from './vigilante-reglas.service';

describe('reglas del vigilante · catálogo', () => {
  it('cada regla tiene número único, texto y una consulta de solo lectura con columna id', () => {
    const ids = REGLAS_VIGILANTE.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of REGLAS_VIGILANTE) {
      expect(r.id).toMatch(/^R\d{1,2}[a-c]?$/);
      expect(r.debe.length).toBeGreaterThan(15);
      expect(`${r.id}: ${esConsultaSegura(r.sql)}`).toBe(`${r.id}: true`);
      expect(`${r.id}: ${/\bid\b/.test(r.sql)}`).toBe(`${r.id}: true`);
      if (r.tipo) expect(normalizarTipo(r.tipo)).toBe(r.tipo);
    }
  });

  it('una consulta que escribe, encadena o trae su propio LIMIT no pasa', () => {
    for (const mala of [
      'UPDATE "User" SET "isActive" = true',
      'SELECT id FROM "User"; DROP TABLE "User"',
      'SELECT id FROM "User" -- comentario',
      'SELECT id INTO copia FROM "User"',
      'SELECT id FROM "User" LIMIT 5',
      'DELETE FROM "User"',
      'WITH x AS (DELETE FROM "User" RETURNING id) SELECT id FROM x',
    ]) {
      expect(`${mala} → ${esConsultaSegura(mala)}`).toBe(`${mala} → false`);
    }
  });

  const sqlDe = (id: string) => REGLAS_VIGILANTE.find((r) => r.id === id)!.sql;

  it('R24 compara días de calendario (el último día de vigencia aún vale), no el instante', () => {
    expect(sqlDe('R24')).toContain(`"validUntil"::date < (now() AT TIME ZONE 'America/Mexico_City')::date`);
    expect(sqlDe('R24')).not.toMatch(/"validUntil"\s*<\s*now\(\)/);
  });

  it('R11 solo marca jornadas abiertas de antes de ayer: la de ayer puede ser un turno de noche en curso', () => {
    expect(sqlDe('R11')).toContain(`date < ((now() AT TIME ZONE 'America/Mexico_City')::date - 1)`);
    expect(REGLAS_VIGILANTE.find((r) => r.id === 'R11')!.debe).toMatch(/antes de ayer/);
  });
});

describe('VigilanteReglasService', () => {
  const regla = (id: string, extra = {}) => ({ id, area: 'actividades' as const, debe: 'Algo que debe ser cierto siempre.', tipo: 'Activity' as const, sql: `SELECT id FROM "Activity" WHERE 1 = ${id.slice(1)}`, importante: true, arregloSeguro: false, ...extra });
  /** Una consulta que nunca responde (la base bloqueada). */
  const COLGADA = Symbol('colgada');
  /**
   * Prisma de mentira, perezoso como el de verdad: `$queryRawUnsafe`, `$executeRawUnsafe` y `$transaction` solo corren
   * cuando alguien las espera. `eventos` anota, en el orden en que correrían, lo que le llega a Postgres; `contextos`
   * anota si el filtro de empresa estaba quitado (`bypass`) en el momento de esperarlas.
   */
  const armar = (modo: string | null, respuestas: Record<string, unknown>) => {
    const eventos: string[] = [];
    const contextos: Array<boolean | undefined> = [];
    const perezosa = <T>(evento: string, trabajo: () => Promise<T>) =>
      ({
        then(resolver: (v: T) => unknown, rechazo?: (e: unknown) => unknown) {
          eventos.push(evento);
          contextos.push(getTenantStore()?.bypass);
          return trabajo().then(resolver, rechazo);
        },
      }) as unknown as Promise<T>;
    const consulta = jest.fn((sql: string) =>
      perezosa(`consulta: ${sql}`, async () => {
        const r = respuestas[Object.keys(respuestas).find((k) => sql.includes(k)) ?? ''];
        if (r instanceof Error) throw r;
        if (r === COLGADA) return new Promise<unknown[]>(() => undefined);
        return (r as unknown[]) ?? [];
      }),
    );
    const ajuste = jest.fn((sql: string) => perezosa(`ajuste: ${sql}`, async () => 0));
    const transaccion = jest.fn((operaciones: PromiseLike<unknown>[]) =>
      perezosa('transaccion', async () => {
        const salida: unknown[] = [];
        for (const operacion of operaciones) salida.push(await operacion);
        return salida;
      }),
    );
    const prisma = {
      systemSetting: { findFirst: jest.fn(async () => (modo === null ? null : { value: modo })) },
      $queryRawUnsafe: consulta,
      $executeRawUnsafe: ajuste,
      $transaction: transaccion,
      user: { findMany: jest.fn(async () => (respuestas.personas as unknown[]) ?? []) },
    };
    return { svc: new VigilanteReglasService(prisma as never), consulta, ajuste, transaccion, eventos, contextos };
  };
  beforeEach(() => reiniciarCachePiloto());

  it('cuenta lo roto con muestra y ruta, marca lo que cumple y no enseña el texto de un error', async () => {
    const muchos = Array.from({ length: MUESTRA_VIGILANTE + 1 }, (_, i) => ({ id: i + 1 }));
    const { svc, consulta } = armar(null, { '1 = 1': [{ id: 407 }, { id: 'x' }], '1 = 3': muchos, '1 = 4': new Error('columna secreta@correo.com no existe') });
    const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2', { importante: false }), regla('R3'), regla('R4')]);
    expect(r).toMatchObject({ modo: 'observar', rotas: 2, importantesRotas: 2, sinDato: 1 });
    expect(r.reglas[0]).toMatchObject({ estado: 'rota', rotos: 1, hayMas: false, muestra: [{ id: 407, ruta: '/erp/actividades/407' }] });
    expect(r.reglas[1]).toMatchObject({ estado: 'cumple', rotos: 0 });
    expect(r.reglas[2]).toMatchObject({ estado: 'rota', rotos: MUESTRA_VIGILANTE, hayMas: true });
    expect(r.reglas[2]!.muestra).toHaveLength(10);
    expect(r.reglas[3]).toMatchObject({ estado: 'sin_dato' });
    expect(JSON.stringify(r)).not.toContain('secreta');
    expect(consulta.mock.calls[0]![0]).toMatch(new RegExp(`LIMIT ${MUESTRA_VIGILANTE + 1}$`));
  });

  it('una persona sale con su nombre; sin nombre queda solo su número', async () => {
    const { svc } = armar(null, { '1 = 1': [{ id: 16 }, { id: 13 }], personas: [{ id: 16, nombre: ' Ana Prueba ' }] });
    const r = await svc.resumen(1_000, true, [regla('R1', { tipo: 'User' })]);
    expect(r.reglas[0]!.muestra).toEqual([{ id: 16, ruta: '/erp/hr/16', nombre: 'Ana Prueba' }, { id: 13, ruta: '/erp/hr/13' }]);
  });

  it('no repite las consultas dentro de 10 minutos; apagado no consulta nada', async () => {
    const { svc, consulta } = armar(null, {});
    await svc.resumen(1_000, false, [regla('R1')]);
    await svc.resumen(60_000, false, [regla('R1')]);
    expect(consulta).toHaveBeenCalledTimes(1);
    await svc.resumen(11 * 60_000, false, [regla('R1')]);
    expect(consulta).toHaveBeenCalledTimes(2);

    reiniciarCachePiloto();
    const apagado = armar('apagado', {});
    expect(await apagado.svc.resumen(1_000, true, [regla('R1')])).toMatchObject({ modo: 'apagado', reglas: [] });
    expect(apagado.consulta).not.toHaveBeenCalled();
  });

  it('una consulta insegura no se corre: sale sin dato', async () => {
    const { svc, consulta } = armar(null, {});
    const r = await svc.resumen(1_000, true, [regla('R1', { sql: 'DELETE FROM "Activity"' })]);
    expect(r.reglas[0]!.estado).toBe('sin_dato');
    expect(consulta).not.toHaveBeenCalled();
  });

  it('cada regla corre en una transacción que ANTES fija el tope de tiempo en la base', async () => {
    const { svc, transaccion, eventos } = armar(null, { '1 = 1': [{ id: 3 }], '1 = 2': [] });
    const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2')]);
    expect(r.reglas.map((x) => x.estado)).toEqual(['rota', 'cumple']);
    expect(transaccion).toHaveBeenCalledTimes(2);
    for (const [operaciones] of transaccion.mock.calls) expect(operaciones).toHaveLength(2);
    expect(TOPE_REGLA_MS).toBe(8_000);
    const fijar = `ajuste: SET LOCAL statement_timeout = ${TOPE_REGLA_MS}`;
    // Lo que le llega a Postgres, en orden: el tope primero y luego la consulta, regla por regla.
    expect(eventos.filter((e) => e !== 'transaccion')).toEqual([
      fijar,
      `consulta: SELECT id FROM "Activity" WHERE 1 = 1 LIMIT ${MUESTRA_VIGILANTE + 1}`,
      fijar,
      `consulta: SELECT id FROM "Activity" WHERE 1 = 2 LIMIT ${MUESTRA_VIGILANTE + 1}`,
    ]);
  });

  it('una regla que tarda más que el tope sale «sin dato», no deja timers vivos y las demás siguen', async () => {
    jest.useFakeTimers();
    try {
      const { svc } = armar(null, { '1 = 1': COLGADA, '1 = 2': [{ id: 8 }] });
      const revision = svc.resumen(Date.now(), true, [regla('R1'), regla('R2')]);
      await jest.advanceTimersByTimeAsync(0);
      // Aún dentro del tope (la base y la espera local): sigue esperando.
      await jest.advanceTimersByTimeAsync(TOPE_REGLA_MS + MARGEN_ESPERA_MS - 1);
      let terminada = false;
      void revision.then(() => (terminada = true));
      await jest.advanceTimersByTimeAsync(0);
      expect(terminada).toBe(false);
      await jest.advanceTimersByTimeAsync(2);
      const r = await revision;
      expect(r.reglas.map((x) => x.estado)).toEqual(['sin_dato', 'rota']);
      expect(r).toMatchObject({ rotas: 1, sinDato: 1 });
      expect(r.reglas[0]).toMatchObject({ rotos: 0, hayMas: false, muestra: [] });
      expect(r.reglas[0]!.ms).toBeGreaterThanOrEqual(TOPE_REGLA_MS);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('si la base misma cancela la consulta por pasar el tope, también sale «sin dato» sin enseñar el error', async () => {
    const { svc } = armar(null, { '1 = 1': new Error('canceling statement due to statement timeout: tabla "Activity" de otra@empresa.com') });
    const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2')]);
    expect(r.reglas.map((x) => x.estado)).toEqual(['sin_dato', 'cumple']);
    expect(JSON.stringify(r)).not.toMatch(/canceling|otra@empresa/);
  });

  it('dos revisiones a la vez comparten una sola: una consulta por regla; terminada, la siguiente forzada sí vuelve a consultar', async () => {
    const { svc, consulta, transaccion } = armar(null, { '1 = 1': [{ id: 9 }] });
    const [a, b] = await Promise.all([
      svc.resumen(1_000, true, [regla('R1'), regla('R2')]),
      svc.resumen(1_000, true, [regla('R1'), regla('R2')]),
    ]);
    expect(consulta).toHaveBeenCalledTimes(2);
    expect(transaccion).toHaveBeenCalledTimes(2);
    expect(b.reglas).toEqual(a.reglas);
    await svc.resumen(2_000, true, [regla('R1'), regla('R2')]);
    expect(consulta).toHaveBeenCalledTimes(4);
  });

  it('las consultas corren con el filtro de empresa quitado aunque la petición venga de otra empresa', async () => {
    const { svc, contextos } = armar(null, { '1 = 1': [{ id: 4 }] });
    const r = await runWithTenantAsync({ companyId: 2, bypass: false }, () => svc.resumen(1_000, true, [regla('R1')]));
    expect(r.reglas[0]!.estado).toBe('rota');
    // La transacción, el tope y la consulta se esperan, las tres, dentro del bypass.
    expect(contextos).toHaveLength(3);
    expect(contextos).toEqual([true, true, true]);
  });
});

describe('GET /api/vigilante/reglas · solo la plataforma', () => {
  const armarControlador = () => {
    const prisma = { systemSetting: { findFirst: jest.fn(async () => ({ value: 'apagado' })) } };
    return new VigilanteReglasController(new VigilanteReglasService(prisma as never));
  };
  const ceoDeEmpresa = { id: 5, role: 'ADMIN', roleKey: 'ceo', isSuperAdmin: false, permissions: [PERMISSIONS.CONSOLE_ADMIN], companyId: 2 };
  beforeEach(() => reiniciarCachePiloto());

  it('mantiene el permiso de consola y además exige ser de la plataforma', () => {
    expect(Reflect.getMetadata('rbac', VigilanteReglasController.prototype.reglas)).toEqual({ permissions: [PERMISSIONS.CONSOLE_ADMIN] });
  });

  it('el CEO o el administrador de una empresa (con console.admin) recibe 403 y no ve ningún id', () => {
    const c = armarControlador();
    expect(() => c.reglas(ceoDeEmpresa)).toThrow(ForbiddenException);
    expect(() => c.reglas(ceoDeEmpresa)).toThrow(/Solo la plataforma/);
    expect(() => c.reglas(undefined)).toThrow(ForbiddenException);
    expect(() => c.reglas({ isSuperAdmin: false, superadmin: false })).toThrow(ForbiddenException);
  });

  it('el superadmin de la plataforma sí lo ve', async () => {
    const c = armarControlador();
    for (const user of [{ ...ceoDeEmpresa, isSuperAdmin: true }, { superadmin: true }, { role: 'super_admin' }, { roleKey: 'super_admin' }]) {
      expect(await c.reglas(user)).toMatchObject({ modo: 'apagado', reglas: [] });
    }
  });
});
