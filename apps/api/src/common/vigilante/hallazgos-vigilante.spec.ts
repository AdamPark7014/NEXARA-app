import 'reflect-metadata';
import { ConflictException, ForbiddenException, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { PERMISSIONS } from '../permissions';
import { RbacGuard } from '../rbac.guard';
import { ValidacionEnEspanolPipe } from '../validacion-es';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { getTenantStore, runWithTenantAsync } from '../tenant/tenant-context';
import { VigilanteHallazgosController } from './hallazgos-vigilante.controller';
import { DescartarHallazgoDto, ListarHallazgosDto } from './hallazgos-vigilante.dto';
import {
  MARGEN_GUARDAR_MS,
  SQL_ABIERTOS_POR_REGLA,
  SQL_ABRIR_O_SUMAR,
  SQL_CANDADO,
  SQL_REABRIR,
  SQL_RESOLVER,
  TOPE_GUARDAR_MS,
  HallazgosVigilanteService,
} from './hallazgos-vigilante.service';
import { codigoDeError, esTablaFaltante, lecturaDeFilas, planearGuardado, type LecturaRegla } from './hallazgos-vigilante';
import { REGLAS_VIGILANTE } from './reglas-vigilante';
import { MUESTRA_VIGILANTE, VigilanteReglasController, VigilanteReglasService } from './vigilante-reglas.service';

const CLAVE_REGLAS = 'piloto.vigilante_reglas';
const CLAVE_HALLAZGOS = 'piloto.vigilante_hallazgos';
const COLGADA = Symbol('colgada');
const LLAVES_DE_SIEMPRE = ['id', 'area', 'debe', 'importante', 'arregloSeguro', 'estado', 'rotos', 'hayMas', 'muestra', 'ms'];
/** Una regla rota dice además qué pasa, en palabras. */
const llavesDe = (r: { estado: string }) => (r.estado === 'rota' ? [...LLAVES_DE_SIEMPRE, 'pasa'] : LLAVES_DE_SIEMPRE);

const regla = (id: string, extra = {}) => ({ id, area: 'actividades' as const, debe: 'Algo que debe ser cierto siempre.', tipo: 'Activity' as const, sql: `SELECT id FROM "Activity" WHERE 1 = ${id.slice(1)}`, importante: true, arregloSeguro: false, ...extra });
const filasDe = (n: number, desde = 1) => Array.from({ length: n }, (_, i) => ({ id: desde + i }));
/** El error que Prisma lanza cuando una consulta cruda toca una tabla que no existe. */
const errorTablaFaltante = () => Object.assign(new Error('Raw query failed. Code: `42P01`. Message: `relation "piloto_hallazgos" de otra@empresa.com does not exist`'), { code: 'P2010', meta: { code: '42P01', message: 'relation "piloto_hallazgos" de otra@empresa.com does not exist' } });

type Guardado = { reabrir?: unknown[]; abrir?: unknown[]; resolver?: unknown[]; contar?: unknown[] };
type Config = {
  reglas?: string | null;
  hallazgos?: string | null;
  /** Lo que devuelve la consulta de cada regla, por un texto de su SQL (`'1 = 1'`). */
  filas?: Record<string, unknown>;
  /** Lo que contestan las sentencias de `piloto_hallazgos`; un `Error` hace fallar la primera, `COLGADA` no contesta nunca. */
  guardado?: Guardado | Error | typeof COLGADA;
  /** Las respuestas del modelo de Prisma (para `listar` y `descartar`). */
  tabla?: Record<string, (...args: any[]) => unknown>;
};

/**
 * Prisma de mentira, perezoso como el de verdad (las consultas corren al esperarlas) y que anota, en orden, lo que le
 * llega a Postgres con el contexto de empresa que había en ese momento. El modelo `pilotoHallazgo` y `$executeRaw` /
 * `$queryRaw` (los que NO usa el vigilante para las reglas) lanzan si alguien los toca sin haberlos configurado.
 */
const armar = (cfg: Config = {}) => {
  const eventos: Array<{ sql: string; params: unknown[]; bypass: boolean | undefined }> = [];
  const perezosa = <T>(sql: string, params: unknown[], trabajo: () => Promise<T>) =>
    ({
      then(resolver: (v: T) => unknown, rechazo?: (e: unknown) => unknown) {
        eventos.push({ sql, params, bypass: getTenantStore()?.bypass });
        return trabajo().then(resolver, rechazo);
      },
    }) as unknown as Promise<T>;
  const guardado = cfg.guardado ?? {};
  const responderGuardado = async (sql: string): Promise<unknown[]> => {
    if (guardado instanceof Error) throw guardado;
    if (guardado === COLGADA) return new Promise<unknown[]>(() => undefined);
    if (sql === SQL_REABRIR) return guardado.reabrir ?? [];
    if (sql === SQL_ABRIR_O_SUMAR) return guardado.abrir ?? [];
    if (sql === SQL_RESOLVER) return guardado.resolver ?? [];
    if (sql === SQL_ABIERTOS_POR_REGLA) return guardado.contar ?? [];
    throw new Error(`SQL de hallazgos que no conozco: ${sql}`);
  };
  const consulta = jest.fn((sql: string, ...params: unknown[]) =>
    perezosa(sql, params, async () => {
      if (sql.includes('piloto_hallazgos')) return responderGuardado(sql);
      const filas = cfg.filas ?? {};
      const r = filas[Object.keys(filas).find((k) => sql.includes(k)) ?? ''];
      if (r instanceof Error) throw r;
      return (r as unknown[]) ?? [];
    }),
  );
  const ajuste = jest.fn((sql: string) => perezosa(sql, [], async () => 0));
  const transaccion = jest.fn((operaciones: PromiseLike<unknown>[]) =>
    perezosa('transaccion', [], async () => {
      const salida: unknown[] = [];
      for (const operacion of operaciones) salida.push(await operacion);
      return salida;
    }),
  );
  const ajustesLeidos: string[] = [];
  const tocado = (nombre: string) => () => {
    throw new Error(`${nombre} tocado`);
  };
  const modeloCaido = new Proxy({}, { get: (_t, p) => cfg.tabla?.[String(p)] ?? tocado(`pilotoHallazgo.${String(p)}`) });
  const prisma = {
    systemSetting: {
      findFirst: jest.fn(async ({ where }: { where: { key: string } }) => {
        ajustesLeidos.push(where.key);
        const valor = where.key === CLAVE_REGLAS ? cfg.reglas : where.key === CLAVE_HALLAZGOS ? cfg.hallazgos : null;
        return valor == null ? null : { value: valor };
      }),
    },
    pilotoHallazgo: cfg.tabla ? modeloCaido : new Proxy({}, { get: (_t, p) => tocado(`pilotoHallazgo.${String(p)}`) }),
    $queryRawUnsafe: consulta,
    $executeRawUnsafe: ajuste,
    $transaction: transaccion,
    $executeRaw: tocado('$executeRaw'),
    $queryRaw: tocado('$queryRaw'),
  };
  const svc = new VigilanteReglasService(prisma as never);
  /** Solo lo que le llegó a Postgres de la tabla de hallazgos (y el tope de tiempo que la acompaña). */
  const delGuardado = () => eventos.filter((e) => e.sql.includes('piloto_hallazgos') || e.sql === `SET LOCAL statement_timeout = ${TOPE_GUARDAR_MS}`);
  return { svc, prisma, consulta, ajuste, transaccion, eventos, ajustesLeidos, delGuardado };
};

let avisos: jest.SpyInstance;
let informes: jest.SpyInstance;
beforeEach(() => {
  reiniciarCachePiloto();
  avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  informes = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const avisosDeHallazgos = () => avisos.mock.calls.map((c) => String(c[0])).filter((t) => t.startsWith('hallazgos:'));
const informesDeHallazgos = () => informes.mock.calls.map((c) => String(c[0])).filter((t) => t.startsWith('hallazgos'));

describe('hallazgos del vigilante · lo que se lee de cada regla', () => {
  it('toma los ids buenos sin repetir, la empresa si la consulta la trae, y lee COMPLETA una consulta que no llegó al tope', () => {
    const r = lecturaDeFilas([{ id: 7 }, { id: '8', companyId: 2 }, { id: 7, companyId: 5 }, { id: BigInt(9) as unknown as number }], MUESTRA_VIGILANTE);
    expect(r.vistos).toEqual([{ id: 7, companyId: 5 }, { id: 8, companyId: 2 }, { id: 9, companyId: null }]);
    expect(r.completa).toBe(true);
    expect(lecturaDeFilas([], MUESTRA_VIGILANTE)).toEqual({ vistos: [], completa: true });
  });

  it('50 filas es lectura completa; 51 (el tope más uno) es cortada: lo que no vino no está resuelto', () => {
    expect(lecturaDeFilas(filasDe(MUESTRA_VIGILANTE), MUESTRA_VIGILANTE).completa).toBe(true);
    const corta = lecturaDeFilas(filasDe(MUESTRA_VIGILANTE + 1), MUESTRA_VIGILANTE);
    expect(corta.completa).toBe(false);
    expect(corta.vistos).toHaveLength(MUESTRA_VIGILANTE + 1);
  });

  it('una fila sin id entendible (o con un id que no cabe en el entero de la columna) deja la lectura incompleta', () => {
    expect(lecturaDeFilas([{ id: 3 }, { id: 'x' }], MUESTRA_VIGILANTE)).toEqual({ vistos: [{ id: 3, companyId: null }], completa: false });
    expect(lecturaDeFilas([{ id: 3_000_000_000 }], MUESTRA_VIGILANTE)).toEqual({ vistos: [], completa: false });
    expect(lecturaDeFilas([{ id: null }, { id: 0 }, { id: -4 }, { id: 2.5 }], MUESTRA_VIGILANTE).completa).toBe(false);
  });
});

describe('hallazgos del vigilante · qué se guarda y qué se cierra', () => {
  const lectura = (reglaId: string, estado: LecturaRegla['estado'], ids: number[], completa = true, tipo: string | null = 'Activity'): LecturaRegla => ({
    reglaId,
    tipo,
    estado,
    vistos: ids.map((id) => ({ id, companyId: null })),
    completa,
  });

  it('una regla rota y completa guarda lo visto y cierra el resto; una que cumple solo cierra', () => {
    const p = planearGuardado([lectura('R3', 'rota', [5, 2], true), lectura('R5', 'cumple', [])]);
    expect(p.filas).toEqual([
      { r: 'R3', i: 2, t: 'Activity', c: null },
      { r: 'R3', i: 5, t: 'Activity', c: null },
    ]);
    expect(p.completas).toEqual(['R3', 'R5']);
    expect(p.rotas).toEqual(['R3']);
  });

  it('una regla cortada por su tope guarda lo que vio pero NO cierra nada', () => {
    const p = planearGuardado([lectura('R8', 'rota', filasDe(MUESTRA_VIGILANTE + 1).map((f) => f.id), false)]);
    expect(p.filas).toHaveLength(MUESTRA_VIGILANTE + 1);
    expect(p.completas).toEqual([]);
    expect(p.incompletas).toEqual(['R8']);
  });

  it('una regla sin dato (falló, tardó de más o no se corrió) ni guarda ni cierra', () => {
    const p = planearGuardado([lectura('R12', 'sin_dato', [], false)]);
    expect(p).toMatchObject({ filas: [], completas: [], sinDato: ['R12'] });
  });

  it('ordena por regla y registro (dos procesos toman los candados en el mismo orden), no repite reglas y omite un id de regla que no cabe', () => {
    const p = planearGuardado([lectura('R9', 'rota', [3]), lectura('R10', 'rota', [9, 1]), lectura('R9', 'rota', [4]), lectura('R1234567890123', 'rota', [1])]);
    expect(p.filas.map((f) => `${f.r}:${f.i}`)).toEqual(['R10:1', 'R10:9', 'R9:3']);
    expect(p.completas).toEqual(['R9', 'R10']);
  });

  it('el tipo es nulo cuando la regla no habla de un tipo del catálogo', () => {
    expect(planearGuardado([lectura('R13', 'rota', [4], true, null)]).filas).toEqual([{ r: 'R13', i: 4, t: null, c: null }]);
  });

  it('una regla de ventana móvil guarda lo que ve pero NO cierra por ausencia, aunque se haya leído completa', () => {
    const conVentana = (estado: LecturaRegla['estado'], ids: number[], completa = true): LecturaRegla => ({ ...lectura('R13', estado, ids, completa, null), ventanaMovil: true });
    // Rota y completa: guarda lo visto, pero no entra a las reglas de las que se cierra lo que ya no sale.
    expect(planearGuardado([conVentana('rota', [4])])).toMatchObject({ filas: [{ r: 'R13', i: 4, t: null, c: null }], completas: [], conVentana: ['R13'], incompletas: [] });
    // Cumple y completa (0 filas): tampoco cierra nada, que es justo el caso de un registro que envejeció fuera de la ventana.
    expect(planearGuardado([conVentana('cumple', [])])).toMatchObject({ filas: [], completas: [], conVentana: ['R13'] });
    // Cortada por su tope: sigue siendo «incompleta» (una sola lista por regla).
    expect(planearGuardado([conVentana('rota', filasDe(MUESTRA_VIGILANTE + 1).map((f) => f.id), false)])).toMatchObject({ completas: [], conVentana: [], incompletas: ['R13'] });
    // Sin dato: ni guarda ni cierra ni cuenta como ventana.
    expect(planearGuardado([conVentana('sin_dato', [], false)])).toMatchObject({ filas: [], completas: [], conVentana: [], sinDato: ['R13'] });
    // Una regla común de la misma revisión sí cierra, y `ventanaMovil: false` o ausente es lo de siempre.
    expect(planearGuardado([conVentana('cumple', []), { ...lectura('R3', 'cumple', []), ventanaMovil: false }, lectura('R5', 'cumple', [])])).toMatchObject({ completas: ['R3', 'R5'], conVentana: ['R13'] });
  });

  it('en el catálogo de verdad solo R13 es de ventana móvil, y cualquier regla que mire «los últimos N días» tiene que declararlo', () => {
    expect(REGLAS_VIGILANTE.filter((r) => r.ventanaMovil).map((r) => r.id)).toEqual(['R13']);
    // «Algo > now() - interval …» es mirar hacia atrás. (Los márgenes de gracia, `< now() - interval '10 minutes'`, no lo son.)
    const miraHaciaAtras = /[>]=?\s*\(?\s*(now\(\)|current_(date|timestamp))[^,]*?-\s*interval/i;
    const sinDeclarar = REGLAS_VIGILANTE.filter((r) => miraHaciaAtras.test(r.sql) && !r.ventanaMovil).map((r) => r.id);
    expect(sinDeclarar).toEqual([]);
    // El detector reconoce a R13 y no se calla solo.
    expect(miraHaciaAtras.test(REGLAS_VIGILANTE.find((r) => r.id === 'R13')!.sql)).toBe(true);
  });
});

describe('hallazgos del vigilante · errores de la tabla', () => {
  it('reconoce «la tabla no existe» venga como P2021, como 42P01 o como P2010 con 42P01, y no confunde otros errores', () => {
    expect(esTablaFaltante(Object.assign(new Error('x'), { code: 'P2021' }))).toBe(true);
    expect(esTablaFaltante(errorTablaFaltante())).toBe(true);
    expect(esTablaFaltante(new Error('relation "piloto_hallazgos" does not exist'))).toBe(true);
    expect(esTablaFaltante(Object.assign(new Error('x'), { code: 'P2002' }))).toBe(false);
    expect(esTablaFaltante(new Error('canceling statement due to statement timeout'))).toBe(false);
    expect(esTablaFaltante(null)).toBe(false);
  });

  it('el código que sale al log no lleva el texto del error (puede traer datos)', () => {
    expect(codigoDeError(errorTablaFaltante())).toBe('P2010/42P01');
    expect(codigoDeError(new Error('columna secreta@correo.com no existe'))).toBe('Error');
    expect(codigoDeError(Object.assign(new Error('x'), { code: 'no es un código ni de lejos' }))).toBe('Error');
    expect(codigoDeError(undefined)).toBe('error');
  });
});

describe('piloto.vigilante_hallazgos APAGADO · idéntico a hoy', () => {
  it('sin fila (de fábrica) y con fila «apagado»: el modelo nuevo y el SQL de la tabla LANZAN si alguien los toca y no se tocan', async () => {
    for (const hallazgos of [null, 'apagado', 'basura que no se entiende']) {
      reiniciarCachePiloto();
      const { svc, eventos, ajustesLeidos } = armar({ hallazgos, filas: { '1 = 1': [{ id: 407 }], '1 = 3': filasDe(MUESTRA_VIGILANTE + 1) } });
      const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2'), regla('R3'), regla('R4', { sql: 'DELETE FROM "Activity"' })]);
      expect(r.reglas.map((x) => x.estado)).toEqual(['rota', 'cumple', 'rota', 'sin_dato']);
      expect(eventos.filter((e) => e.sql.includes('piloto_hallazgos'))).toEqual([]);
      // Lo único nuevo que se hace con el interruptor apagado es leerlo (una vez: la caché es de 30 s).
      expect(ajustesLeidos.filter((k) => k === CLAVE_HALLAZGOS)).toHaveLength(1);
      expect(avisosDeHallazgos()).toEqual([]);
      expect(informesDeHallazgos()).toEqual([]);
    }
  });

  it('la respuesta tiene exactamente las llaves de siempre: nada de `abiertos` ni `desde`', async () => {
    const { svc } = armar({ filas: { '1 = 1': [{ id: 407 }] } });
    const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2')]);
    for (const x of r.reglas) expect(Object.keys(x)).toEqual(llavesDe(x));
    expect(Object.keys(r)).toEqual(['modo', 'revisadoAt', 'reglas', 'rotas', 'importantesRotas', 'sinDato']);
  });

  it('a Postgres solo le llegan las consultas de las reglas, cada una con su tope de tiempo y como antes', async () => {
    const { svc, eventos } = armar({ filas: { '1 = 1': [{ id: 3 }] } });
    await svc.resumen(1_000, true, [regla('R1'), regla('R2')]);
    expect(eventos.filter((e) => e.sql !== 'transaccion').map((e) => e.sql)).toEqual([
      'SET LOCAL statement_timeout = 8000',
      `SELECT id FROM "Activity" WHERE 1 = 1 LIMIT ${MUESTRA_VIGILANTE + 1}`,
      'SET LOCAL statement_timeout = 8000',
      `SELECT id FROM "Activity" WHERE 1 = 2 LIMIT ${MUESTRA_VIGILANTE + 1}`,
    ]);
  });

  it('con el vigilante de reglas apagado ni siquiera lee el interruptor de hallazgos', async () => {
    const { svc, ajustesLeidos, eventos } = armar({ reglas: 'apagado', hallazgos: 'activo' });
    expect(await svc.resumen(1_000, true, [regla('R1')])).toMatchObject({ modo: 'apagado', reglas: [] });
    expect(ajustesLeidos).toEqual([CLAVE_REGLAS]);
    expect(eventos).toEqual([]);
  });

  it('GET /api/vigilante/hallazgos apagado responde vacío sin tocar la tabla', async () => {
    const { svc } = armar({ hallazgos: null });
    expect(await svc.hallazgos.listar({})).toEqual({
      modo: 'apagado',
      tablaDisponible: null,
      total: 0,
      pagina: 1,
      limite: 50,
      conteo: { abierto: 0, resuelto: 0, descartado: 0 },
      hallazgos: [],
    });
  });
});

describe('piloto.vigilante_hallazgos OBSERVAR · cuenta, no escribe', () => {
  it('deja en el log cuántos guardaría y no le manda nada a la tabla', async () => {
    const { svc, eventos } = armar({ hallazgos: 'observar', filas: { '1 = 1': [{ id: 407 }, { id: 408 }], '1 = 3': filasDe(MUESTRA_VIGILANTE + 1), '1 = 4': new Error('columna secreta@correo.com') } });
    const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2'), regla('R3'), regla('R4')]);
    expect(eventos.filter((e) => e.sql.includes('piloto_hallazgos'))).toEqual([]);
    expect(eventos.some((e) => e.sql === `SET LOCAL statement_timeout = ${TOPE_GUARDAR_MS}`)).toBe(false);
    for (const x of r.reglas) expect(Object.keys(x)).toEqual(llavesDe(x));
    const [linea] = informesDeHallazgos();
    expect(linea).toContain('observar, no escribe');
    expect(linea).toContain(`guardaría ${2 + MUESTRA_VIGILANTE + 1} en 2 reglas rotas (R1, R3)`);
    expect(linea).toContain('reglas leídas completas: 2 (de ellas');
    expect(linea).toContain('no cerrarían nada: 1 (R3)');
    expect(linea).toContain('sin dato, no cierran nada: 1 (R4)');
    expect(linea).not.toContain('secreta');
  });

  it('una regla de ventana móvil se avisa aparte en el log: lee completa, pero no cerraría nada por ausencia', async () => {
    const { svc } = armar({ hallazgos: 'observar', filas: { '1 = 1': [{ id: 407 }] } });
    await svc.resumen(1_000, true, [regla('R1'), regla('R2', { ventanaMovil: true })]);
    const [linea] = informesDeHallazgos();
    expect(linea).toContain('reglas leídas completas: 1 (');
    expect(linea).toContain('con ventana de tiempo, no cierran por ausencia: 1 (R2)');
  });

  it('GET /api/vigilante/hallazgos en observar lee (no escribe) y dice si la tabla existe', async () => {
    const hallazgo = { id: 1, reglaId: 'R3', registroId: 407, tipo: 'Activity', companyId: null, estado: 'abierto', primeraVezAt: new Date('2026-11-17T10:00:00Z'), ultimaVezAt: new Date('2026-11-29T13:00:00Z'), veces: 12, resueltoAt: null, reaperturas: 0, descartadoPorId: null, descartadoAt: null, nota: null };
    const { svc } = armar({
      hallazgos: 'observar',
      tabla: {
        findMany: jest.fn(async () => [hallazgo]),
        count: jest.fn(async () => 1),
        groupBy: jest.fn(async () => [{ estado: 'abierto', _count: { _all: 1 } }]),
      },
    });
    const lista = await svc.hallazgos.listar({});
    expect(lista).toMatchObject({ modo: 'observar', tablaDisponible: true, total: 1, conteo: { abierto: 1, resuelto: 0, descartado: 0 } });
    expect(lista.hallazgos[0]).toMatchObject({ reglaId: 'R3', registroId: 407, ruta: '/erp/actividades/407', primeraVezAt: '2026-11-17T10:00:00.000Z', veces: 12, importante: false });
    expect(lista.hallazgos[0]!.debe).toMatch(/Finalizada/);
  });
});

describe('piloto.vigilante_hallazgos ACTIVO · guarda', () => {
  const activo = (cfg: Config = {}) => armar({ hallazgos: 'activo', ...cfg });

  it('una transacción con el tope de tiempo primero y luego reabrir, abrir o sumar, cerrar y contar; con el filtro de empresa quitado', async () => {
    const { svc, delGuardado, transaccion } = activo({
      filas: { '1 = 1': [{ id: 407 }, { id: 408, companyId: 3 }], '1 = 2': [], '1 = 4': filasDe(MUESTRA_VIGILANTE + 1, 100), '1 = 5': new Error('canceling statement due to statement timeout') },
      guardado: {
        abrir: [{ nuevo: true }, { nuevo: false }, ...filasDe(MUESTRA_VIGILANTE + 1).map(() => ({ nuevo: false }))],
        reabrir: [{ id: 9 }],
        resolver: [{ id: 1 }, { id: 2 }, { id: 3 }],
        contar: [{ reglaId: 'R1', abiertos: 4, desde: new Date('2026-11-17T10:00:00Z') }],
      },
    });
    // La petición viene de otra empresa: el guardado igual corre con el filtro quitado.
    const r = await runWithTenantAsync({ companyId: 2, bypass: false }, () => svc.resumen(1_000, true, [regla('R1'), regla('R2'), regla('R4'), regla('R5')]));

    const eventos = delGuardado();
    expect(eventos.map((e) => e.sql)).toEqual([`SET LOCAL statement_timeout = ${TOPE_GUARDAR_MS}`, SQL_CANDADO, SQL_REABRIR, SQL_ABRIR_O_SUMAR, SQL_RESOLVER, SQL_ABIERTOS_POR_REGLA]);
    expect(eventos.every((e) => e.bypass === true)).toBe(true);
    // El guardado es UNA transacción más, aparte de la de cada regla.
    expect(transaccion).toHaveBeenCalledTimes(4 + 1);

    const filas = JSON.parse(String(eventos[3]!.params[0])) as Array<{ r: string; i: number; t: string | null; c: number | null }>;
    expect(filas.filter((f) => f.r === 'R1')).toEqual([
      { r: 'R1', i: 407, t: 'Activity', c: null },
      { r: 'R1', i: 408, t: 'Activity', c: 3 },
    ]);
    expect(filas.filter((f) => f.r === 'R4')).toHaveLength(MUESTRA_VIGILANTE + 1);
    expect(filas.filter((f) => f.r === 'R2' || f.r === 'R5')).toEqual([]);
    // Las tres sentencias que reciben las filas reciben las mismas.
    expect(eventos[2]!.params).toEqual([eventos[3]!.params[0]]);
    // Cierra solo lo de reglas leídas COMPLETAS: R1 y R2. R4 llegó a su tope y R5 falló.
    expect(eventos[4]!.params).toEqual([eventos[3]!.params[0], JSON.stringify(['R1', 'R2'])]);

    expect(r.reglas.map((x) => x.estado)).toEqual(['rota', 'cumple', 'rota', 'sin_dato']);
    expect(r.reglas[0]).toMatchObject({ abiertos: 4, desde: '2026-11-17T10:00:00.000Z' });
    for (const x of r.reglas.slice(1)) expect(x).toMatchObject({ abiertos: 0, desde: null });
    // Todo lo que daba antes sigue ahí.
    expect(r.reglas[0]).toMatchObject({ id: 'R1', rotos: 2, hayMas: false, muestra: [{ id: 407, ruta: '/erp/actividades/407' }, { id: 408, ruta: '/erp/actividades/408' }] });
    expect(r.reglas[2]).toMatchObject({ rotos: MUESTRA_VIGILANTE, hayMas: true });
    expect(r).toMatchObject({ modo: 'observar', rotas: 2, sinDato: 1 });

    const [linea] = informesDeHallazgos();
    expect(linea).toContain('hallazgos (activo): vistos');
    expect(linea).toContain('nuevos 1, reabiertos 1, resueltos 3');
    expect(linea).toContain('cortadas por su tope: 1; sin dato: 1');
  });

  it('el id de una regla que no vino no se cierra: ninguna sentencia de cierre menciona a una regla cortada o sin dato', async () => {
    const { svc, delGuardado } = activo({ filas: { '1 = 1': filasDe(MUESTRA_VIGILANTE + 1), '1 = 2': new Error('tope') } });
    await svc.resumen(1_000, true, [regla('R1'), regla('R2')]);
    // Ninguna regla se leyó completa: ni siquiera se manda la sentencia de cierre.
    expect(delGuardado().map((e) => e.sql)).toEqual([`SET LOCAL statement_timeout = ${TOPE_GUARDAR_MS}`, SQL_CANDADO, SQL_REABRIR, SQL_ABRIR_O_SUMAR, SQL_ABIERTOS_POR_REGLA]);
  });

  it('todo cumple: no abre nada, solo cierra lo que ya no sale y cuenta', async () => {
    const { svc, delGuardado } = activo();
    const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2')]);
    const eventos = delGuardado();
    expect(eventos.map((e) => e.sql)).toEqual([`SET LOCAL statement_timeout = ${TOPE_GUARDAR_MS}`, SQL_CANDADO, SQL_RESOLVER, SQL_ABIERTOS_POR_REGLA]);
    expect(eventos[2]!.params).toEqual(['[]', JSON.stringify(['R1', 'R2'])]);
    expect(r.reglas.every((x) => x.abiertos === 0 && x.desde === null)).toBe(true);
  });

  it('todas sin dato: no se cierra ni se abre nada; solo se cuenta lo abierto', async () => {
    const { svc, delGuardado } = activo({ filas: { '1 = 1': new Error('x'), '1 = 2': new Error('y') } });
    const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2')]);
    expect(delGuardado().map((e) => e.sql)).toEqual([`SET LOCAL statement_timeout = ${TOPE_GUARDAR_MS}`, SQL_CANDADO, SQL_ABIERTOS_POR_REGLA]);
    expect(r.reglas.map((x) => x.estado)).toEqual(['sin_dato', 'sin_dato']);
  });

  it('una regla de ventana móvil leída completa NO entra al cierre: ni siquiera se manda esa sentencia si es la única; guarda lo que ve', async () => {
    const sola = activo({ filas: { '1 = 1': [{ id: 407 }] } });
    await sola.svc.resumen(1_000, true, [regla('R1', { ventanaMovil: true })]);
    expect(sola.delGuardado().map((e) => e.sql)).toEqual([`SET LOCAL statement_timeout = ${TOPE_GUARDAR_MS}`, SQL_CANDADO, SQL_REABRIR, SQL_ABRIR_O_SUMAR, SQL_ABIERTOS_POR_REGLA]);
    expect(informesDeHallazgos()[0]).toContain('con ventana de tiempo (no cierran): 1');

    // Con otra regla común en la misma revisión, el cierre sí corre, pero solo con la común.
    reiniciarCachePiloto();
    const mezcla = activo({ filas: { '1 = 1': [{ id: 407 }] } });
    await mezcla.svc.resumen(1_000, true, [regla('R1', { ventanaMovil: true }), regla('R2')]);
    const cierre = mezcla.delGuardado().find((e) => e.sql === SQL_RESOLVER)!;
    expect(cierre.params[1]).toBe(JSON.stringify(['R2']));

    // La misma regla SIN la bandera sí cierra: la bandera es lo único que cambia.
    reiniciarCachePiloto();
    const comun = activo({ filas: { '1 = 1': [{ id: 407 }] } });
    await comun.svc.resumen(1_000, true, [regla('R1')]);
    expect(comun.delGuardado().find((e) => e.sql === SQL_RESOLVER)!.params[1]).toBe(JSON.stringify(['R1']));
  });

  it('si todos los hallazgos de una regla se descartaron deja de contar como rota, salvo que la consulta venga cortada', async () => {
    const { svc } = activo({ filas: { '1 = 1': [{ id: 7 }], '1 = 2': filasDe(MUESTRA_VIGILANTE + 1), '1 = 3': [{ id: 9 }] }, guardado: { contar: [{ reglaId: 'R3', abiertos: 1, desde: new Date('2026-11-17T10:00:00Z') }] } });
    const r = await svc.resumen(1_000, true, [regla('R1'), regla('R2'), regla('R3')]);
    expect(r.reglas.map((x) => x.estado)).toEqual(['cumple', 'rota', 'rota']);
    expect(r).toMatchObject({ rotas: 2, importantesRotas: 2 });
    expect(r.reglas[0]!.pasa).toBeUndefined();
  });

  it('descartar entre dos revisiones se nota sin volver a correr las consultas', async () => {
    const guardado: Guardado = { contar: [{ reglaId: 'R1', abiertos: 1, desde: new Date('2026-11-17T10:00:00Z') }] };
    const { svc, consulta } = activo({ filas: { '1 = 1': [{ id: 7 }] }, guardado });
    expect((await svc.resumen(1_000, false, [regla('R1')])).rotas).toBe(1);
    const corridas = () => consulta.mock.calls.filter(([sql]) => sql.includes('1 = 1')).length;
    const antes = corridas();
    guardado.contar = [];
    expect((await svc.resumen(2_000, false, [regla('R1')])).rotas).toBe(0);
    expect(corridas()).toBe(antes);
  });

  it('una regla que tarda más que su tope sale sin dato y no cierra lo que tenía abierto', async () => {
    jest.useFakeTimers();
    try {
      const { svc, delGuardado } = activo({ filas: { '1 = 1': [{ id: 8 }] }, guardado: { contar: [{ reglaId: 'R1', abiertos: 1, desde: new Date('2026-11-17T10:00:00Z') }] } });
      // Esta regla jamás contesta: la segunda red del servicio la rinde.
      const colgada = regla('R2', { sql: 'SELECT id FROM "Activity" WHERE 1 = 2' });
      const original = (svc as any).prisma.$queryRawUnsafe;
      (svc as any).prisma.$queryRawUnsafe = jest.fn((sql: string, ...p: unknown[]) => (sql.includes('1 = 2') ? ({ then: () => new Promise(() => undefined) } as any) : original(sql, ...p)));
      const revision = svc.resumen(Date.now(), true, [regla('R1'), colgada]);
      await jest.advanceTimersByTimeAsync(11_000);
      const r = await revision;
      expect(r.reglas.map((x) => x.estado)).toEqual(['rota', 'sin_dato']);
      const cierre = delGuardado().find((e) => e.sql === SQL_RESOLVER)!;
      expect(cierre.params[1]).toBe(JSON.stringify(['R1']));
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('dos revisiones a la vez cuentan UNA revisión: el guardado corre una sola vez', async () => {
    const { svc, delGuardado } = activo({ filas: { '1 = 1': [{ id: 9 }] } });
    const [a, b] = await Promise.all([svc.resumen(1_000, true, [regla('R1')]), svc.resumen(1_000, true, [regla('R1')])]);
    expect(delGuardado().filter((e) => e.sql === SQL_ABRIR_O_SUMAR)).toHaveLength(1);
    expect(b.reglas).toEqual(a.reglas);
  });

  it('dentro de los 10 minutos no se repite la revisión ni el guardado, y la respuesta guardada conserva abiertos y desde', async () => {
    const { svc, delGuardado } = activo({ filas: { '1 = 1': [{ id: 9 }] }, guardado: { contar: [{ reglaId: 'R1', abiertos: 1, desde: new Date('2026-11-29T10:00:00Z') }] } });
    await svc.resumen(1_000, false, [regla('R1')]);
    const segunda = await svc.resumen(60_000, false, [regla('R1')]);
    expect(delGuardado().filter((e) => e.sql === SQL_ABRIR_O_SUMAR)).toHaveLength(1);
    expect(segunda.reglas[0]).toMatchObject({ abiertos: 1, desde: '2026-11-29T10:00:00.000Z' });
  });

  it('la tabla no existe: la revisión sale como si estuviera apagado, el aviso es UNO por racha (sin el texto del error) y vuelve a avisar si se cae otra vez', async () => {
    const guardado = { actual: errorTablaFaltante() as Error | null };
    const { svc, prisma } = activo({ filas: { '1 = 1': [{ id: 407 }] } });
    // La tabla se «arregla» y se «rompe» a voluntad.
    const original = prisma.$queryRawUnsafe;
    prisma.$queryRawUnsafe = jest.fn((sql: string, ...p: unknown[]) =>
      sql.includes('piloto_hallazgos') && guardado.actual ? ({ then: (_: unknown, rechazo: (e: unknown) => unknown) => rechazo(guardado.actual) } as any) : original(sql, ...p),
    ) as any;

    const una = await svc.resumen(1_000, true, [regla('R1')]);
    expect(una.reglas[0]).toMatchObject({ estado: 'rota', rotos: 1 });
    expect(Object.keys(una.reglas[0]!)).toEqual(llavesDe({ estado: 'rota' }));
    await svc.resumen(20 * 60_000, true, [regla('R1')]);
    expect(avisosDeHallazgos()).toHaveLength(1);
    expect(avisosDeHallazgos()[0]).toContain('P2010/42P01');
    expect(avisosDeHallazgos()[0]).toContain('falta la tabla piloto_hallazgos');
    expect(avisosDeHallazgos()[0]).not.toContain('otra@empresa.com');

    guardado.actual = null; // vuelve la tabla
    const buena = await svc.resumen(40 * 60_000, true, [regla('R1')]);
    expect(buena.reglas[0]).toMatchObject({ abiertos: 0, desde: null });
    expect(avisosDeHallazgos()).toHaveLength(1);

    guardado.actual = Object.assign(new Error('canceling statement due to statement timeout'), { code: 'P2010', meta: { code: '57014' } });
    await svc.resumen(60 * 60_000, true, [regla('R1')]);
    expect(avisosDeHallazgos()).toHaveLength(2);
    expect(avisosDeHallazgos()[1]).toContain('P2010/57014');
    expect(avisosDeHallazgos()[1]).not.toContain('falta la tabla');
  });

  it('si el guardado no contesta, la revisión sigue al pasar su tope de tiempo y no deja relojes vivos', async () => {
    jest.useFakeTimers();
    try {
      const { svc } = activo({ filas: { '1 = 1': [{ id: 8 }] }, guardado: COLGADA });
      const revision = svc.resumen(Date.now(), true, [regla('R1')]);
      await jest.advanceTimersByTimeAsync(0);
      let terminada = false;
      void revision.then(() => (terminada = true));
      await jest.advanceTimersByTimeAsync(TOPE_GUARDAR_MS + MARGEN_GUARDAR_MS - 1);
      expect(terminada).toBe(false);
      await jest.advanceTimersByTimeAsync(2);
      const r = await revision;
      expect(r.reglas[0]).toMatchObject({ estado: 'rota' });
      expect(Object.keys(r.reglas[0]!)).toEqual(llavesDe({ estado: 'rota' }));
      expect(avisosDeHallazgos()).toHaveLength(1);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('el filtro de empresa quitado también al leer y al descartar (la promesa de Prisma es perezosa)', async () => {
    const contextos: Array<boolean | undefined> = [];
    const anota = (valor: unknown) => jest.fn(async () => {
      contextos.push(getTenantStore()?.bypass);
      return valor;
    });
    const { svc } = armar({ hallazgos: 'activo', tabla: { findMany: anota([]), count: anota(0), groupBy: anota([]), updateMany: anota({ count: 0 }), findUnique: anota(null) } });
    await runWithTenantAsync({ companyId: 2, bypass: false }, () => svc.hallazgos.listar({}));
    await runWithTenantAsync({ companyId: 2, bypass: false }, () => svc.hallazgos.descartar(1, 5, 'x').catch(() => undefined));
    expect(contextos).toEqual([true, true, true, true, true]);
  });
});

describe('POST /api/vigilante/hallazgos/:id/descartar', () => {
  const hallazgo = (extra = {}) => ({ id: 4, reglaId: 'R2', registroId: 99, tipo: 'Activity', companyId: 1, estado: 'abierto', primeraVezAt: new Date('2026-11-17T10:00:00Z'), ultimaVezAt: new Date('2026-11-29T13:00:00Z'), veces: 3, resueltoAt: null, reaperturas: 0, descartadoPorId: null, descartadoAt: null, nota: null, ...extra });

  it('solo con el interruptor en activo: apagado y observar responden 409 y no tocan la tabla', async () => {
    for (const modo of [null, 'apagado', 'observar']) {
      reiniciarCachePiloto();
      const { svc } = armar({ hallazgos: modo });
      await expect(svc.hallazgos.descartar(4, 5, 'falso positivo')).rejects.toThrow(ConflictException);
    }
  });

  it('descarta lo abierto o resuelto con quién y por qué; no toca lo ya descartado', async () => {
    const updateMany = jest.fn(async () => ({ count: 1 }));
    const findUnique = jest.fn(async () => hallazgo({ estado: 'descartado', descartadoPorId: 5, descartadoAt: new Date('2026-11-29T14:00:00Z'), nota: 'excepción aceptada' }));
    const { svc } = armar({ hallazgos: 'activo', tabla: { updateMany, findUnique } });
    const r = await svc.hallazgos.descartar(4, 5, 'excepción aceptada');
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 4, estado: { in: ['abierto', 'resuelto'] } },
      data: { estado: 'descartado', descartadoPorId: 5, descartadoAt: expect.any(Date), nota: 'excepción aceptada' },
    });
    expect(r).toMatchObject({ yaDescartado: false, hallazgo: { id: 4, estado: 'descartado', descartadoPorId: 5, nota: 'excepción aceptada' } });
  });

  it('descartar otra vez no cambia nada y lo dice; uno que no existe es 404', async () => {
    const ya = armar({ hallazgos: 'activo', tabla: { updateMany: jest.fn(async () => ({ count: 0 })), findUnique: jest.fn(async () => hallazgo({ estado: 'descartado', nota: 'la primera nota' })) } });
    expect(await ya.svc.hallazgos.descartar(4, 8, 'otra nota')).toMatchObject({ yaDescartado: true, hallazgo: { nota: 'la primera nota' } });
    reiniciarCachePiloto();
    const noHay = armar({ hallazgos: 'activo', tabla: { updateMany: jest.fn(async () => ({ count: 0 })), findUnique: jest.fn(async () => null) } });
    await expect(noHay.svc.hallazgos.descartar(404, 8, 'x')).rejects.toThrow(NotFoundException);
  });

  it('uno descartado por error se recupera: vuelve a estar abierto, sin la nota ni quién lo descartó', async () => {
    const updateMany = jest.fn(async () => ({ count: 1 }));
    const { svc } = armar({ hallazgos: 'activo', tabla: { updateMany, findUnique: jest.fn(async () => hallazgo()) } });
    expect(await svc.hallazgos.recuperar(4)).toMatchObject({ hallazgo: { id: 4, estado: 'abierto', primeraVezAt: '2026-11-17T10:00:00.000Z' } });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 4, estado: 'descartado' },
      data: { estado: 'abierto', descartadoPorId: null, descartadoAt: null, nota: null },
    });
    reiniciarCachePiloto();
    await expect(armar({ hallazgos: 'observar' }).svc.hallazgos.recuperar(4)).rejects.toThrow(ConflictException);
    reiniciarCachePiloto();
    const noHay = armar({ hallazgos: 'activo', tabla: { updateMany: jest.fn(async () => ({ count: 0 })), findUnique: jest.fn(async () => null) } });
    await expect(noHay.svc.hallazgos.recuperar(404)).rejects.toThrow(NotFoundException);
  });

  it('un id que no cabe en la columna (entero de 32 bits), cero, negativo o raro es 404 SIN tocar la tabla ni avisar «tabla caída»', async () => {
    const updateMany = jest.fn(async () => {
      throw errorTablaFaltante();
    });
    const findUnique = jest.fn();
    const { svc } = armar({ hallazgos: 'activo', tabla: { updateMany, findUnique } });
    for (const id of [2_147_483_648, 99_999_999_999, 1e23, Number.POSITIVE_INFINITY, 0, -1, 1.5, Number.NaN]) {
      await expect(svc.hallazgos.descartar(id, 5, 'x')).rejects.toThrow(NotFoundException);
    }
    expect(updateMany).not.toHaveBeenCalled();
    expect(findUnique).not.toHaveBeenCalled();
    expect(avisosDeHallazgos()).toEqual([]);

    // El hueco de «avisar una vez» no se gastó: una caída real de la tabla después sí avisa (y responde 503).
    const error = await svc.hallazgos.descartar(4, 5, 'x').catch((e) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(avisosDeHallazgos()).toHaveLength(1);
    expect(avisosDeHallazgos()[0]).toContain('falta la tabla piloto_hallazgos');
  });

  it('el id más grande que cabe (2,147,483,647) sí llega a la tabla; y con el interruptor apagado el 409 va antes que el 404', async () => {
    const updateMany = jest.fn(async () => ({ count: 0 }));
    const findUnique = jest.fn(async () => null);
    const { svc } = armar({ hallazgos: 'activo', tabla: { updateMany, findUnique } });
    await expect(svc.hallazgos.descartar(2_147_483_647, 5, 'x')).rejects.toThrow(NotFoundException);
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 2_147_483_647, estado: { in: ['abierto', 'resuelto'] } } }));

    reiniciarCachePiloto();
    const apagado = armar({ hallazgos: 'apagado' });
    await expect(apagado.svc.hallazgos.descartar(99_999_999_999, 5, 'x')).rejects.toThrow(ConflictException);
  });

  it('si la tabla falla responde 503 sin el texto del error', async () => {
    const { svc } = armar({ hallazgos: 'activo', tabla: { updateMany: jest.fn(async () => { throw errorTablaFaltante(); }), findUnique: jest.fn() } });
    const error = await svc.hallazgos.descartar(4, 8, 'x').catch((e) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(JSON.stringify(error.getResponse())).not.toContain('otra@empresa.com');
  });
});

describe('GET /api/vigilante/hallazgos · listar', () => {
  it('filtra por regla y estado, pagina y cuenta; una tabla que falla responde vacía con tablaDisponible: false y avisa una vez', async () => {
    const findMany = jest.fn(async () => []);
    const bien = armar({ hallazgos: 'activo', tabla: { findMany, count: jest.fn(async () => 7), groupBy: jest.fn(async () => [{ estado: 'abierto', _count: { _all: 5 } }, { estado: 'descartado', _count: { _all: 2 } }]) } });
    const lista = await bien.svc.hallazgos.listar({ regla: 'R2', estado: 'abierto', limite: 20, pagina: 3 });
    expect(findMany).toHaveBeenCalledWith({ where: { reglaId: 'R2', estado: 'abierto' }, orderBy: [{ ultimaVezAt: 'desc' }, { id: 'desc' }], take: 20, skip: 40 });
    expect(lista).toMatchObject({ modo: 'activo', tablaDisponible: true, total: 7, pagina: 3, limite: 20, conteo: { abierto: 5, resuelto: 0, descartado: 2 } });

    reiniciarCachePiloto();
    const mal = armar({ hallazgos: 'activo', tabla: { findMany: jest.fn(async () => { throw errorTablaFaltante(); }), count: jest.fn(), groupBy: jest.fn() } });
    for (let i = 0; i < 3; i++) expect(await mal.svc.hallazgos.listar({})).toMatchObject({ tablaDisponible: false, total: 0, hallazgos: [] });
    expect(avisosDeHallazgos()).toHaveLength(1);
  });

  it('acota el límite (1 a 200) y la página aunque llegue algo raro', async () => {
    const findMany = jest.fn(async () => []);
    const { svc } = armar({ hallazgos: 'activo', tabla: { findMany, count: jest.fn(async () => 0), groupBy: jest.fn(async () => []) } });
    await svc.hallazgos.listar({ limite: 99_999, pagina: -4 });
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ take: 200, skip: 0 }));
    await svc.hallazgos.listar({ limite: 0, pagina: 2 });
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ take: 1, skip: 1 }));
  });
});

describe('rutas de hallazgos · solo la plataforma', () => {
  const armarControlador = (modo: string | null = 'activo') => {
    const { svc } = armar({
      hallazgos: modo,
      tabla: { findMany: jest.fn(async () => []), count: jest.fn(async () => 0), groupBy: jest.fn(async () => []), updateMany: jest.fn(async () => ({ count: 1 })), findUnique: jest.fn(async () => ({ id: 4, reglaId: 'R2', registroId: 1, tipo: null, companyId: null, estado: 'descartado', primeraVezAt: new Date(), ultimaVezAt: new Date(), veces: 1, resueltoAt: null, reaperturas: 0, descartadoPorId: 5, descartadoAt: new Date(), nota: 'x' })) },
    });
    return new VigilanteHallazgosController(svc.hallazgos);
  };
  const ceoDeEmpresa = { id: 5, role: 'ADMIN', roleKey: 'ceo', isSuperAdmin: false, permissions: [PERMISSIONS.CONSOLE_ADMIN], companyId: 2 };

  it('recuperar también es solo de la plataforma', async () => {
    const c = armarControlador();
    expect(Reflect.getMetadata('rbac', VigilanteHallazgosController.prototype.recuperar)).toEqual({ permissions: [PERMISSIONS.CONSOLE_ADMIN] });
    expect(() => c.recuperar(ceoDeEmpresa, 4)).toThrow(ForbiddenException);
    expect(await c.recuperar({ id: 6, superadmin: true }, 4)).toMatchObject({ hallazgo: { id: 4 } });
  });

  it('las dos rutas piden el permiso de consola y además ser de la plataforma', () => {
    expect(Reflect.getMetadata('rbac', VigilanteHallazgosController.prototype.listar)).toEqual({ permissions: [PERMISSIONS.CONSOLE_ADMIN] });
    expect(Reflect.getMetadata('rbac', VigilanteHallazgosController.prototype.descartar)).toEqual({ permissions: [PERMISSIONS.CONSOLE_ADMIN] });
    expect(Reflect.getMetadata('path', VigilanteHallazgosController.prototype.listar)).toBe('hallazgos');
    expect(Reflect.getMetadata('path', VigilanteHallazgosController.prototype.descartar)).toBe('hallazgos/:id/descartar');
  });

  it('el CEO o el administrador de una empresa (con console.admin) recibe 403 en las dos, y no se toca la tabla', () => {
    const c = armarControlador();
    for (const user of [ceoDeEmpresa, undefined, { isSuperAdmin: false, superadmin: false }]) {
      expect(() => c.listar(user, {})).toThrow(ForbiddenException);
      expect(() => c.descartar(user, 4, { nota: 'x' })).toThrow(ForbiddenException);
    }
  });

  it('el superadmin de la plataforma lista y descarta, y queda anotado quién', async () => {
    const c = armarControlador();
    for (const user of [{ ...ceoDeEmpresa, isSuperAdmin: true }, { id: 6, superadmin: true }, { id: 6, role: 'super_admin' }]) {
      expect(await c.listar(user, { regla: 'R2' })).toMatchObject({ modo: 'activo', tablaDisponible: true });
    }
    expect(await c.descartar({ id: 6, superadmin: true }, 4, { nota: 'falso positivo' })).toMatchObject({ hallazgo: { id: 4 } });
  });
});

describe('filtros y cuerpo de las rutas de hallazgos', () => {
  const revisar = async <T extends object>(clase: new () => T, datos: Record<string, unknown>) =>
    validate(plainToInstance(clase, datos, { enableImplicitConversion: true }), { whitelist: true, forbidNonWhitelisted: true });

  it('acepta una regla como R3 o R26a, un estado conocido y números dentro de rango', async () => {
    expect(await revisar(ListarHallazgosDto, {})).toEqual([]);
    expect(await revisar(ListarHallazgosDto, { regla: 'R26a', estado: 'resuelto', limite: '200', pagina: '2' })).toEqual([]);
    expect(await revisar(ListarHallazgosDto, { regla: 'R3', estado: 'abierto' })).toEqual([]);
  });

  it('rechaza una regla que no es del catálogo, un estado inventado, números fuera de rango y parámetros de más', async () => {
    for (const mal of [{ regla: 'x' }, { regla: 'R3; DROP' }, { regla: 'R123' }, { estado: 'roto' }, { limite: '0' }, { limite: '201' }, { pagina: '0' }, { limite: 'diez' }, { otra: 1 }]) {
      expect(`${JSON.stringify(mal)} → ${(await revisar(ListarHallazgosDto, mal)).length > 0}`).toBe(`${JSON.stringify(mal)} → true`);
    }
  });

  it('la nota del descarte es obligatoria, se recorta y llega a 300 caracteres', async () => {
    expect(await revisar(DescartarHallazgoDto, { nota: 'falso positivo: excepción aceptada' })).toEqual([]);
    expect(await revisar(DescartarHallazgoDto, { nota: 'a'.repeat(300) })).toEqual([]);
    // (Un número sí pasa: la conversión implícita del pipe global lo vuelve texto, igual que en producción.)
    for (const mal of [{}, { nota: '' }, { nota: '   ' }, { nota: 'a'.repeat(301) }, { nota: ['a'] }, { nota: 'ok', otra: 1 }]) {
      expect(`${JSON.stringify(mal).slice(0, 40)} → ${(await revisar(DescartarHallazgoDto, mal)).length > 0}`).toMatch(/→ true$/);
    }
    expect(plainToInstance(DescartarHallazgoDto, { nota: '  hola  ' }).nota).toBe('hola');
  });
});

describe('el módulo del vigilante arma sus piezas', () => {
  it('Nest inyecta el mismo servicio de hallazgos en el vigilante y en la ruta, y registra las dos rutas nuevas', async () => {
    const prisma = { systemSetting: { findFirst: jest.fn(async () => null) } };
    const modulo = await Test.createTestingModule({
      controllers: [VigilanteReglasController, VigilanteHallazgosController],
      providers: [VigilanteReglasService, HallazgosVigilanteService, { provide: PrismaService, useValue: prisma }],
    })
      .overrideGuard(RbacGuard)
      .useValue({ canActivate: () => true })
      .compile();
    expect(modulo.get(VigilanteReglasService).hallazgos).toBe(modulo.get(HallazgosVigilanteService));
    expect(modulo.get(VigilanteHallazgosController)).toBeInstanceOf(VigilanteHallazgosController);
    // Sin el servicio de hallazgos entre los proveedores (como en las pruebas viejas) el vigilante arma el suyo.
    expect(new VigilanteReglasService(prisma as never).hallazgos).toBeInstanceOf(HallazgosVigilanteService);
  });
});

describe('las dos rutas de hallazgos por HTTP de verdad', () => {
  /** La misma validación global que `main.ts`, y un usuario que llega en la cabecera `x-usuario`. */
  const levantar = async () => {
    const { svc } = armar({
      hallazgos: 'activo',
      tabla: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
        groupBy: jest.fn(async () => []),
        updateMany: jest.fn(async () => ({ count: 1 })),
        findUnique: jest.fn(async () => ({ id: 4, reglaId: 'R2', registroId: 1, tipo: null, companyId: null, estado: 'descartado', primeraVezAt: new Date(), ultimaVezAt: new Date(), veces: 1, resueltoAt: null, reaperturas: 0, descartadoPorId: 6, descartadoAt: new Date(), nota: 'falso positivo' })),
      },
    });
    const modulo = await Test.createTestingModule({
      controllers: [VigilanteHallazgosController],
      providers: [{ provide: HallazgosVigilanteService, useValue: svc.hallazgos }],
    })
      .overrideGuard(RbacGuard)
      .useValue({ canActivate: () => true })
      .compile();
    const app = modulo.createNestApplication();
    app.use((req: any, _res: unknown, next: () => void) => {
      const cabecera = req.headers['x-usuario'];
      req.user = cabecera ? JSON.parse(String(cabecera)) : undefined;
      next();
    });
    app.useGlobalPipes(new ValidacionEnEspanolPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true }, stopAtFirstError: true }));
    await app.listen(0, '127.0.0.1');
    const direccion = app.getHttpServer().address() as { port: number };
    const pedir = async (metodo: string, ruta: string, usuario: object | null, cuerpo?: object) => {
      const r = await fetch(`http://127.0.0.1:${direccion.port}${ruta}`, {
        method: metodo,
        headers: { 'content-type': 'application/json', ...(usuario ? { 'x-usuario': JSON.stringify(usuario) } : {}) },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      });
      return { status: r.status, cuerpo: (await r.json().catch(() => null)) as any };
    };
    return { app, pedir };
  };
  const plataforma = { id: 6, isSuperAdmin: true };
  const ceo = { id: 5, roleKey: 'ceo', isSuperAdmin: false };

  it('lista con filtros, descarta con nota, y rechaza lo mal escrito y a quien no es de la plataforma', async () => {
    const { app, pedir } = await levantar();
    try {
      expect(await pedir('GET', '/vigilante/hallazgos?regla=R3&estado=abierto&limite=10&pagina=2', plataforma)).toMatchObject({ status: 200, cuerpo: { modo: 'activo', tablaDisponible: true, pagina: 2, limite: 10, hallazgos: [] } });
      expect(await pedir('GET', '/vigilante/hallazgos', plataforma)).toMatchObject({ status: 200, cuerpo: { limite: 50, pagina: 1 } });
      for (const mala of ['?regla=x', '?estado=roto', '?limite=0', '?limite=201', '?pagina=cero', '?otra=1']) {
        expect(`${mala} → ${(await pedir('GET', `/vigilante/hallazgos${mala}`, plataforma)).status}`).toBe(`${mala} → 400`);
      }
      expect((await pedir('GET', '/vigilante/hallazgos', ceo)).status).toBe(403);
      expect((await pedir('GET', '/vigilante/hallazgos', null)).status).toBe(403);

      const hecho = await pedir('POST', '/vigilante/hallazgos/4/descartar', plataforma, { nota: '  falso positivo  ' });
      expect(hecho).toMatchObject({ status: 200, cuerpo: { yaDescartado: false, hallazgo: { id: 4, estado: 'descartado', descartadoPorId: 6, nota: 'falso positivo' } } });
      expect((await pedir('POST', '/vigilante/hallazgos/4/descartar', plataforma, { nota: '   ' })).status).toBe(400);
      expect((await pedir('POST', '/vigilante/hallazgos/4/descartar', plataforma, {})).status).toBe(400);
      expect((await pedir('POST', '/vigilante/hallazgos/4/descartar', plataforma, { nota: 'ok', quien: 3 })).status).toBe(400);
      expect((await pedir('POST', '/vigilante/hallazgos/abc/descartar', plataforma, { nota: 'ok' })).status).toBe(400);
      // Un id que no cabe en un entero de 32 bits (o cero, o negativo) no existe: 404, no 503. En rango, el falso devuelve el hallazgo.
      for (const id of ['2147483648', '99999999999', '99999999999999999999', '0', '-5']) {
        expect(`${id} → ${(await pedir('POST', `/vigilante/hallazgos/${id}/descartar`, plataforma, { nota: 'ok' })).status}`).toBe(`${id} → 404`);
      }
      // Desde 1e21 el número ya se escribe con exponente y el pipe de Nest lo rechaza antes (400): tampoco llega a la tabla.
      expect((await pedir('POST', '/vigilante/hallazgos/9999999999999999999999/descartar', plataforma, { nota: 'ok' })).status).toBe(400);
      expect((await pedir('POST', '/vigilante/hallazgos/2147483647/descartar', plataforma, { nota: 'ok' })).status).toBe(200);
      expect((await pedir('POST', '/vigilante/hallazgos/4/descartar', ceo, { nota: 'ok' })).status).toBe(403);
    } finally {
      await app.close();
    }
  });
});
