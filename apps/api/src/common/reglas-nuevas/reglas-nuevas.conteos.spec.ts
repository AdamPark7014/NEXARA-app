import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import {
  CLAVE_REGLAS_CONTEOS,
  ESPERA_MAX_REINTENTO_MS,
  PLAZO_CONSULTA_MS,
  PLAZO_LECTURA_MS,
  PLAZO_VOLCADO_FINAL_MS,
  TOPE_CANDADO_BASE_MS,
  TOPE_CELDAS_PENDIENTES,
  TOPE_SENTENCIA_BASE_MS,
  VOLCADO_BASE_MS,
  esTablaInexistente,
  esTopeDeBase,
} from './conteos-persistentes';
import { ReglasNuevasService } from './reglas-nuevas.service';

/**
 * Conteos persistentes de las reglas en aprendizaje (interruptor `piloto.reglas_conteos`), contra una base de
 * mentira que se porta como la tabla `regla_nueva_conteos`: suma al chocar con el índice único. La prueba contra
 * Postgres de verdad (el SQL, la concurrencia) está en `reglas-nuevas.conteos.base.spec.ts`.
 */

const T0 = Date.parse('2026-12-01T18:00:00Z'); // 12:00 en México, martes 1-dic
const MIN = 60_000;
type Conteo = { evaluadas: number; choques: number; aplicadas: number };
const CERO: Conteo = { evaluadas: 0, choques: 0, aplicadas: 0 };

/** Lo que el servicio de hoy enseña con el interruptor apagado: ni una llave de más. */
const LLAVES_RESUMEN = ['generadoAt', 'lecturaOk', 'nota', 'reglas', 'todasApagadas'];
const LLAVES_REGLA = ['clave', 'descripcion', 'desde', 'dias', 'listoParaDecidir', 'modo', 'porDia', 'total'];

/** La tabla que comparten los «procesos» de una prueba: `empresa|clave|dia` → conteo. */
type Tabla = Map<string, Conteo>;

function armarBase(settings: Record<string, string> = {}, tabla: Tabla = new Map()) {
  const ajustes = new Map(Object.entries(settings));
  /** Lo que se fue armando para el lote de una transacción, en el orden en que se armó (el orden del arreglo que corre Prisma). */
  const eventos: string[] = [];
  const executeRawUnsafe = jest.fn(async (sql: string) => {
    eventos.push(sql);
    return 0;
  });
  // Un lote de Prisma: las operaciones ya vienen armadas, y la transacción falla si alguna falla.
  const transaction = jest.fn(async (operaciones: Array<Promise<unknown>>) => Promise.all(operaciones));
  const executeRaw = jest.fn(async (_s: TemplateStringsArray, empresas: number[], claves: string[], dias: string[], ev: number[], ch: number[], ap: number[]) => {
    eventos.push('insert');
    empresas.forEach((empresa, i) => {
      const k = `${empresa}|${claves[i]}|${dias[i]}`;
      const previo = tabla.get(k) ?? { ...CERO };
      tabla.set(k, { evaluadas: previo.evaluadas + ev[i]!, choques: previo.choques + ch[i]!, aplicadas: previo.aplicadas + ap[i]! });
    });
    return empresas.length;
  });
  const queryRaw = jest.fn(async (strings: TemplateStringsArray, ...valores: unknown[]) => {
    const porDia = /GROUP BY clave,\s*dia/.test(strings.join('?'));
    const desdeDia = porDia ? String(valores[0]) : '';
    const grupos = new Map<string, { clave: string; dia?: string; c: Conteo; min: string }>();
    for (const [k, c] of tabla) {
      const [, clave, dia] = k.split('|') as [string, string, string];
      if (porDia && dia < desdeDia) continue;
      const g = porDia ? `${clave}|${dia}` : clave;
      const f = grupos.get(g) ?? { clave, dia: porDia ? dia : undefined, c: { ...CERO }, min: dia };
      f.c.evaluadas += c.evaluadas;
      f.c.choques += c.choques;
      f.c.aplicadas += c.aplicadas;
      if (dia < f.min) f.min = dia;
      grupos.set(g, f);
    }
    return [...grupos.values()].map((f) => ({
      clave: f.clave,
      ...(porDia ? { dia: f.dia } : { desde: f.min }),
      evaluadas: BigInt(f.c.evaluadas),
      choques: BigInt(f.c.choques),
      aplicadas: BigInt(f.c.aplicadas),
    }));
  });
  const prisma = {
    systemSetting: {
      findMany: jest.fn(async (args: { where: { key: { startsWith: string } } }) =>
        [...ajustes].filter(([key]) => key.startsWith(args.where.key.startsWith)).map(([key, value]) => ({ key, value })),
      ),
      findFirst: jest.fn(async (args: { where: { key: string } }) => (ajustes.has(args.where.key) ? { value: ajustes.get(args.where.key)! } : null)),
    },
    $executeRaw: executeRaw,
    $executeRawUnsafe: executeRawUnsafe,
    $transaction: transaction,
    $queryRaw: queryRaw,
  };
  return { prisma, ajustes, tabla, executeRaw, executeRawUnsafe, transaction, eventos, queryRaw, servicio: () => new ReglasNuevasService(prisma as never) };
}

const ACTIVO = { [CLAVE_REGLAS_CONTEOS]: 'activo' };
const pendientes = (s: ReglasNuevasService): number => (s as any).persistentes.celdasPendientes;
const fila = (tabla: Tabla, empresa: number, clave: string, dia: string): Conteo | undefined => tabla.get(`${empresa}|${clave}|${dia}`);
// `unref`: si la carrera se gana antes, el reloj que sobra no debe retener al proceso de la prueba.
const esperar = (ms: number) =>
  new Promise((r) => {
    setTimeout(r, ms).unref?.();
  });

let avisos: jest.SpyInstance;
let infos: jest.SpyInstance;
beforeEach(() => {
  reiniciarCachePiloto();
  avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  infos = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('interruptor apagado (de fábrica) u observar: la tabla nueva ni se toca', () => {
  /** Un Prisma donde cualquier cosa que no sea `system_settings` LANZA si alguien la toca. */
  const tocados: string[] = [];
  beforeEach(() => {
    tocados.length = 0;
  });
  // El servicio se traga los errores de la tabla a propósito: por eso cada toque se anota además de lanzar.
  const lanza = (que: string) => () => {
    tocados.push(que);
    throw new Error(`se tocó ${que}`);
  };
  const prismaQueLanza = (valor: string | null) => ({
    systemSetting: {
      findMany: async () => [],
      findFirst: async (args: { where: { key: string } }) => (args.where.key === CLAVE_REGLAS_CONTEOS && valor !== null ? { value: valor } : null),
    },
    get reglaNuevaConteo(): never {
      tocados.push('reglaNuevaConteo');
      throw new Error('se tocó reglaNuevaConteo');
    },
    $executeRaw: lanza('$executeRaw'),
    $queryRaw: lanza('$queryRaw'),
    $executeRawUnsafe: lanza('$executeRawUnsafe'),
    $queryRawUnsafe: lanza('$queryRawUnsafe'),
    $transaction: lanza('$transaction'),
  });

  it.each([
    ['sin fila', null],
    ['apagado', 'apagado'],
    ['una fila ilegible (apaga)', 'quizá'],
    ['observar', 'observar'],
  ])('%s: decidir, volcar, resumen y apagar funcionan como hoy y no tocan la tabla', async (_nombre, valor) => {
    const svc = new ReglasNuevasService(prismaQueLanza(valor) as never);
    expect(await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'aprendizaje' });
    await svc.decidir('idempotencia_evidencia', { companyId: null, chocaria: false }, T0 + 1000);
    expect(pendientes(svc)).toBe(2);

    const volcado = await svc.volcarABase(T0 + 2000);
    expect(volcado).toMatchObject({ modo: valor === 'observar' ? 'observar' : 'apagado', guardadas: 0, fallo: false });

    const r = await svc.resumen(T0 + 3000);
    expect(Object.keys(r).sort()).toEqual(LLAVES_RESUMEN);
    expect(r.nota).toBe('Los conteos son de este proceso y se reinician en cada despliegue.');
    for (const regla of r.reglas) expect(Object.keys(regla).sort()).toEqual(LLAVES_REGLA);
    expect(r.reglas.find((x) => x.clave === 'idempotencia_evidencia')!.total).toEqual({ evaluadas: 2, choques: 1, aplicadas: 0 });

    await expect(svc.onModuleDestroy()).resolves.toBeUndefined();
    expect(tocados).toEqual([]);
  });

  it('apagado suelta lo pendiente (no crece ni se guarda por sorpresa al prender)', async () => {
    const base = armarBase();
    const svc = base.servicio();
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);
    expect(pendientes(svc)).toBe(1);
    await svc.volcarABase(T0 + MIN);
    expect(pendientes(svc)).toBe(0);
    // Se prende después: solo cuenta lo que pase desde entonces.
    base.ajustes.set(CLAVE_REGLAS_CONTEOS, 'activo');
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0 + 2 * MIN);
    await svc.volcarABase(T0 + 3 * MIN);
    expect(fila(base.tabla, 1, 'idempotencia_comida', '2026-12-01')).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
    expect(base.executeRaw).toHaveBeenCalledTimes(1);
  });

  it('observar deja UNA línea en el log (como mucho cada 10 min) y no escribe nada', async () => {
    const base = armarBase({ [CLAVE_REGLAS_CONTEOS]: 'observar' });
    const svc = base.servicio();
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, T0);
    await svc.decidir('idempotencia_checada', { companyId: 2, chocaria: false }, T0);
    await svc.volcarABase(T0 + MIN);
    expect(infos).toHaveBeenCalledWith(expect.stringContaining('observar: guardaría 2 celdas (2 evaluaciones)'));
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, T0 + 2 * MIN);
    await svc.volcarABase(T0 + 3 * MIN);
    expect(infos.mock.calls.filter(([m]) => String(m).startsWith('observar:'))).toHaveLength(1);
    expect(base.executeRaw).not.toHaveBeenCalled();
    expect(base.executeRawUnsafe).not.toHaveBeenCalled();
    expect(base.transaction).not.toHaveBeenCalled();
    expect(base.queryRaw).not.toHaveBeenCalled();
  });
});

describe('interruptor activo: suma en la tabla', () => {
  it('dos volcados sumaron lo contado, sin repetir lo que ya llegó', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0);
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: false }, T0 + 1000);
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: false }, T0 + 2000);
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ modo: 'activo', celdas: 1, guardadas: 1, pendientes: 0, fallo: false });
    expect(fila(base.tabla, 1, 'idempotencia_evidencia', '2026-12-01')).toEqual({ evaluadas: 3, choques: 1, aplicadas: 0 });

    // Sin movimiento no hay sentencia ni se consulta el interruptor.
    expect(await svc.volcarABase(T0 + 2 * MIN)).toMatchObject({ modo: null, celdas: 0 });
    expect(base.executeRaw).toHaveBeenCalledTimes(1);

    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0 + 3 * MIN);
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0 + 3 * MIN + 1);
    await svc.volcarABase(T0 + 4 * MIN);
    // Lo que se mandó la segunda vez fue el DELTA (2), no el acumulado (5).
    const [, , , , ev2, ch2] = base.executeRaw.mock.calls[1]!;
    expect({ ev: ev2, ch: ch2 }).toEqual({ ev: [2], ch: [2] });
    expect(fila(base.tabla, 1, 'idempotencia_evidencia', '2026-12-01')).toEqual({ evaluadas: 5, choques: 3, aplicadas: 0 });
  });

  it('cada sentencia va en una transacción que antes fija lock_timeout y statement_timeout de la base, menores que el plazo del cliente', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0);
    await svc.volcarABase(T0 + MIN);
    // Un lote de Prisma de tres operaciones, en este orden: los topes de la base primero, la suma al final.
    expect(base.transaction).toHaveBeenCalledTimes(1);
    expect(base.transaction.mock.calls[0]![0]).toHaveLength(3);
    expect(base.eventos).toEqual([`SET LOCAL lock_timeout = ${TOPE_CANDADO_BASE_MS}`, `SET LOCAL statement_timeout = ${TOPE_SENTENCIA_BASE_MS}`, 'insert']);
    // Primero se rinde la base (candado, luego toda la sentencia) y solo después el cliente: «falló» quiere decir «no se aplicó».
    expect(TOPE_CANDADO_BASE_MS).toBeLessThan(TOPE_SENTENCIA_BASE_MS);
    // Hasta 10 s de espera de conexión del pool de Prisma (su valor por omisión) más la sentencia más un margen.
    expect(PLAZO_CONSULTA_MS).toBeGreaterThanOrEqual(10_000 + TOPE_SENTENCIA_BASE_MS + 1_000);
    // La lectura del resumen no escribe, así que conserva su plazo de siempre.
    expect(PLAZO_LECTURA_MS).toBe(15_000);
  });

  it('una regla activa cuenta lo que aplicó; una apagada no cuenta nada', async () => {
    const base = armarBase({ ...ACTIVO, 'reglas.idempotencia_comida.modo': 'activa', 'reglas.idempotencia_checada.modo': 'apagada' });
    const svc = base.servicio();
    await svc.decidir('idempotencia_comida', { companyId: 3, chocaria: true }, T0);
    await svc.decidir('idempotencia_comida', { companyId: 3, chocaria: false }, T0);
    await svc.decidir('idempotencia_checada', { companyId: 3, chocaria: true }, T0);
    await svc.volcarABase(T0 + MIN);
    expect(fila(base.tabla, 3, 'idempotencia_comida', '2026-12-01')).toEqual({ evaluadas: 2, choques: 1, aplicadas: 1 });
    expect(fila(base.tabla, 3, 'idempotencia_checada', '2026-12-01')).toBeUndefined();
  });

  it('companyId = 0 es «el intento no traía empresa»: nulo, ausente o ilegible se guardan con 0', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    await svc.decidir('idempotencia_comida', { companyId: null, chocaria: true }, T0);
    await svc.decidir('idempotencia_comida', { chocaria: true }, T0);
    await svc.decidir('idempotencia_comida', { companyId: Number.NaN, chocaria: true }, T0);
    await svc.decidir('idempotencia_comida', { companyId: -4, chocaria: true }, T0);
    await svc.decidir('idempotencia_comida', { companyId: 9, chocaria: true }, T0);
    await svc.volcarABase(T0 + MIN);
    expect(fila(base.tabla, 0, 'idempotencia_comida', '2026-12-01')).toEqual({ evaluadas: 4, choques: 4, aplicadas: 0 });
    expect(fila(base.tabla, 9, 'idempotencia_comida', '2026-12-01')).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
    expect([...base.tabla.keys()].sort()).toEqual(['0|idempotencia_comida|2026-12-01', '9|idempotencia_comida|2026-12-01']);
  });

  it('dos «procesos» (el viejo y el de relevo) a la vez suman sin pisarse ni contar doble', async () => {
    const tabla: Tabla = new Map();
    const a = armarBase(ACTIVO, tabla).servicio();
    const b = armarBase(ACTIVO, tabla).servicio();
    for (let i = 0; i < 30; i++) {
      await a.decidir('idempotencia_checada', { companyId: 1, chocaria: i % 3 === 0 }, T0 + i);
      if (i % 2 === 0) await b.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, T0 + i);
      if (i % 5 === 4) await Promise.all([a.volcarABase(T0 + i), b.volcarABase(T0 + i)]);
    }
    // Repetir un volcado ya hecho no suma nada.
    await Promise.all([a.volcarABase(T0 + MIN), b.volcarABase(T0 + MIN), a.volcarABase(T0 + MIN)]);
    expect(fila(tabla, 1, 'idempotencia_checada', '2026-12-01')).toEqual({ evaluadas: 30 + 15, choques: 10 + 15, aplicadas: 0 });
  });

  it('el día de México cambia a la medianoche de México (06:00 UTC), no a la de UTC', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    const ultimoDeNoviembre = Date.parse('2026-12-01T05:59:59Z'); // 23:59:59 del 30-nov en México
    const primeroDeDiciembre = Date.parse('2026-12-01T06:00:00Z'); // 00:00:00 del 1-dic
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, ultimoDeNoviembre);
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: false }, primeroDeDiciembre);
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, primeroDeDiciembre + 5000);
    await svc.volcarABase(primeroDeDiciembre + MIN);
    expect(fila(base.tabla, 1, 'idempotencia_checada', '2026-11-30')).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
    expect(fila(base.tabla, 1, 'idempotencia_checada', '2026-12-01')).toEqual({ evaluadas: 2, choques: 1, aplicadas: 0 });

    const r = await svc.resumen(primeroDeDiciembre + 2 * MIN);
    const regla = r.reglas.find((x) => x.clave === 'idempotencia_checada') as any;
    expect(regla.hoy).toEqual({ evaluadas: 2, choques: 1, aplicadas: 0 });
    expect(regla.ultimos7Dias).toEqual({ evaluadas: 3, choques: 2, aplicadas: 0 });
    expect(regla.datosDesde).toBe('2026-11-30');
  });

  it('el volcado de celdas a la medianoche entre dos volcados no mezcla los días', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, Date.parse('2026-12-01T05:59:00Z'));
    await svc.volcarABase(Date.parse('2026-12-01T05:59:30Z'));
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, Date.parse('2026-12-01T06:00:10Z'));
    await svc.volcarABase(Date.parse('2026-12-01T06:00:30Z'));
    expect(fila(base.tabla, 1, 'idempotencia_checada', '2026-11-30')).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
    expect(fila(base.tabla, 1, 'idempotencia_checada', '2026-12-01')).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
  });

  it('al apagarse el proceso se vuelca lo pendiente', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, Date.now());
    await svc.onModuleDestroy();
    const dia = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
    expect(fila(base.tabla, 1, 'idempotencia_comida', dia)).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
  });
});

describe('«decidir» nunca espera a la base ni falla por ella', () => {
  it('con la tabla colgada, decidir responde enseguida y el volcado cuenta como falla al pasar el plazo', async () => {
    jest.useFakeTimers({ now: T0 });
    const base = armarBase(ACTIVO);
    base.executeRaw.mockImplementation(() => new Promise<number>(() => undefined));
    const svc = base.servicio();
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);
    const volcado = svc.volcarABase(T0 + MIN);
    await jest.advanceTimersByTimeAsync(10);
    // Con el volcado colgado, decidir sigue respondiendo y anotando.
    expect(await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0 + 1000)).toEqual({ aplicar: false, modo: 'aprendizaje' });
    await jest.advanceTimersByTimeAsync(PLAZO_CONSULTA_MS + 1);
    expect(await volcado).toMatchObject({ fallo: true, guardadas: 0, pendientes: 1 });
    expect(avisos).toHaveBeenCalledTimes(1);
  });

  it('apagar el proceso con la tabla colgada no se queda esperando más de PLAZO_VOLCADO_FINAL_MS', async () => {
    jest.useFakeTimers({ now: T0 });
    const base = armarBase(ACTIVO);
    base.executeRaw.mockImplementation(() => new Promise<number>(() => undefined));
    const svc = base.servicio();
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);
    let termino = false;
    const apagado = svc.onModuleDestroy().then(() => {
      termino = true;
    });
    await jest.advanceTimersByTimeAsync(PLAZO_VOLCADO_FINAL_MS - 100);
    expect(termino).toBe(false);
    await jest.advanceTimersByTimeAsync(200);
    await apagado;
    expect(termino).toBe(true);
  });

  it('con un volcado en curso decidir sigue respondiendo (tiempo real)', async () => {
    const base = armarBase(ACTIVO);
    base.executeRaw.mockImplementation(() => new Promise<number>(() => undefined));
    const svc = base.servicio();
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);
    void svc.volcarABase(T0 + MIN);
    const r = await Promise.race([svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0 + 1), esperar(1000).then(() => 'colgado')]);
    expect(r).toEqual({ aplicar: false, modo: 'aprendizaje' });
  });
});

describe('volcado que falla y se recupera', () => {
  it('conserva el delta, espera cada vez más, avisa UNA vez y avisa al volver', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    const error = new Error('base caída');
    base.executeRaw.mockRejectedValueOnce(error).mockRejectedValueOnce(error);

    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0);
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: false }, T0);
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ fallo: true, guardadas: 0, pendientes: 1 });
    expect(base.tabla.size).toBe(0);
    expect(avisos).toHaveBeenCalledTimes(1);
    expect(avisos.mock.calls[0]![0]).toContain('se conservan 1 celdas');

    // Lo que se cuenta mientras la base está mal se suma a lo pendiente.
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0 + 2 * MIN);
    // Dentro de la espera (2 min tras el primer fallo) no se insiste.
    expect(await svc.volcarABase(T0 + 2 * MIN)).toMatchObject({ esperando: true, fallo: false, pendientes: 1 });
    expect(base.executeRaw).toHaveBeenCalledTimes(1);

    // Pasada la espera vuelve a fallar: sigue un solo aviso y la espera crece (4 min).
    expect(await svc.volcarABase(T0 + 3 * MIN + 1)).toMatchObject({ fallo: true, pendientes: 1 });
    expect(avisos).toHaveBeenCalledTimes(1);
    expect(await svc.volcarABase(T0 + 6 * MIN)).toMatchObject({ esperando: true });
    expect(base.executeRaw).toHaveBeenCalledTimes(2);

    // Ya con la base buena: llega TODO lo acumulado, una sola vez.
    expect(await svc.volcarABase(T0 + 8 * MIN)).toMatchObject({ fallo: false, guardadas: 1, pendientes: 0 });
    expect(fila(base.tabla, 1, 'idempotencia_evidencia', '2026-12-01')).toEqual({ evaluadas: 3, choques: 2, aplicadas: 0 });
    expect(infos).toHaveBeenCalledWith('los conteos volvieron a guardarse en la base');
    expect(avisos).toHaveBeenCalledTimes(1);

    // Y vuelve a avisar si falla otra vez más adelante (otro episodio).
    base.executeRaw.mockRejectedValueOnce(error);
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0 + 9 * MIN);
    await svc.volcarABase(T0 + 10 * MIN);
    expect(avisos).toHaveBeenCalledTimes(2);
  });

  it('la espera entre reintentos tiene techo', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    base.executeRaw.mockRejectedValue(new Error('base caída'));
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);
    let reloj = T0;
    for (let i = 0; i < 12; i++) {
      await svc.volcarABase(reloj);
      reloj += ESPERA_MAX_REINTENTO_MS + 1;
    }
    // 12 intentos con la espera máxima: nunca más espera que el techo.
    expect(base.executeRaw).toHaveBeenCalledTimes(12);
  });

  it('tabla inexistente (el código llegó antes que la migración): se avisa una vez, se conserva y se sigue', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    const sinTabla = Object.assign(new Error('Raw query failed. Code: `42P01`'), { code: 'P2010', meta: { code: '42P01', message: 'relation "regla_nueva_conteos" does not exist' } });
    expect(esTablaInexistente(sinTabla)).toBe(true);
    expect(esTablaInexistente({ code: 'P2021' })).toBe(true);
    expect(esTablaInexistente(new Error('base caída'))).toBe(false);
    base.executeRaw.mockRejectedValue(sinTabla);
    base.queryRaw.mockRejectedValue(sinTabla);

    // La decisión de la regla no se entera.
    expect(await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'aprendizaje' });
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ fallo: true, pendientes: 1 });
    expect(avisos).toHaveBeenCalledTimes(1);
    expect(avisos.mock.calls[0]![0]).toContain('no existe todavía');

    // El resumen cae al camino de hoy (solo memoria) y lo dice.
    const r: any = await svc.resumen(T0 + 2 * MIN);
    expect(r.persistido).toBeUndefined();
    expect(r.nota).toContain('Los conteos son de este proceso');
    expect(r.nota).toContain('no se pudieron leer los conteos guardados');
    expect(r.reglas.find((x: any) => x.clave === 'idempotencia_comida').total).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
    // El aviso de lectura sale una sola vez.
    await svc.resumen(T0 + 3 * MIN);
    expect(avisos.mock.calls.filter(([m]) => String(m).startsWith('no se pudieron leer'))).toHaveLength(1);
  });

  it('la base aborta la sentencia por un tope propio (candado o lentitud): se dice con palabras claras, se conserva el delta y el reenvío cuenta una sola vez', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    const topeDeCandado = Object.assign(new Error('Raw query failed. Code: `55P03`'), { code: 'P2010', meta: { code: '55P03', message: 'canceling statement due to lock timeout' } });
    const topeDeSentencia = Object.assign(new Error('Raw query failed. Code: `57014`'), { code: 'P2010', meta: { code: '57014', message: 'canceling statement due to statement timeout' } });
    expect(esTopeDeBase(topeDeCandado)).toBe(true);
    expect(esTopeDeBase(topeDeSentencia)).toBe(true);
    expect(esTopeDeBase({ code: '57014' })).toBe(true);
    expect(esTopeDeBase(new Error('base caída'))).toBe(false);
    expect(esTopeDeBase(null)).toBe(false);
    // Una tabla inexistente no es un tope de la base.
    expect(esTopeDeBase({ code: 'P2021' })).toBe(false);

    base.executeRaw.mockRejectedValueOnce(topeDeCandado).mockRejectedValueOnce(topeDeSentencia);
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ fallo: true, guardadas: 0, pendientes: 1 });
    expect(avisos).toHaveBeenCalledTimes(1);
    expect(avisos.mock.calls[0]![0]).toContain('la base tardó demasiado');
    expect(avisos.mock.calls[0]![0]).toContain('no aplicó nada');
    expect(base.tabla.size).toBe(0);

    // Otro tope en el siguiente intento: sigue un solo aviso.
    expect(await svc.volcarABase(T0 + 4 * MIN)).toMatchObject({ fallo: true, pendientes: 1 });
    expect(avisos).toHaveBeenCalledTimes(1);

    // Ya sin tope: llega lo acumulado UNA vez (los dos intentos fallidos no aplicaron nada).
    expect(await svc.volcarABase(T0 + 20 * MIN)).toMatchObject({ fallo: false, guardadas: 1, pendientes: 0 });
    expect(fila(base.tabla, 1, 'idempotencia_comida', '2026-12-01')).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
  });

  it('al apagarse el proceso se intenta aunque haya espera pendiente', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    base.executeRaw.mockRejectedValueOnce(new Error('base caída'));
    const ahora = Date.now();
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, ahora);
    await svc.volcarABase(ahora);
    expect(pendientes(svc)).toBe(1);
    await svc.onModuleDestroy();
    expect(pendientes(svc)).toBe(0);
    expect(base.tabla.size).toBe(1);
  });

  it('con la base caída la memoria tiene tope: no crece sin fin y se avisa una vez', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    base.executeRaw.mockRejectedValue(new Error('base caída'));
    for (let empresa = 1; empresa <= TOPE_CELDAS_PENDIENTES + 100; empresa++) {
      await svc.decidir('idempotencia_comida', { companyId: empresa, chocaria: true }, T0);
    }
    expect(pendientes(svc)).toBe(TOPE_CELDAS_PENDIENTES);
    await svc.volcarABase(T0 + MIN);
    expect(avisos.mock.calls.filter(([m]) => String(m).includes('hay 1000 celdas esperando'))).toHaveLength(1);
    // Una celda que ya estaba sigue sumando aunque el tope esté lleno.
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0 + 1);
    expect(pendientes(svc)).toBe(TOPE_CELDAS_PENDIENTES);
    // Al volver la base llega lo que cupo; lo descartado se dice.
    base.executeRaw.mockReset();
    base.executeRaw.mockImplementation(async (_s, empresas: number[]) => empresas.length);
    const r = await svc.volcarABase(T0 + 60 * MIN);
    expect(r).toMatchObject({ fallo: false, guardadas: TOPE_CELDAS_PENDIENTES, pendientes: 0 });
    expect(avisos.mock.calls.some(([m]) => String(m).includes('se descartaron 100 movimientos'))).toBe(true);
    // Las sentencias salen en trozos de 200 filas.
    expect(base.executeRaw).toHaveBeenCalledTimes(Math.ceil(TOPE_CELDAS_PENDIENTES / 200));
  });

  it('si el interruptor se apaga con cosas pendientes, se sueltan sin tocar la tabla', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    base.executeRaw.mockRejectedValueOnce(new Error('base caída'));
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);
    await svc.volcarABase(T0 + MIN);
    expect(pendientes(svc)).toBe(1);
    base.ajustes.set(CLAVE_REGLAS_CONTEOS, 'apagado');
    expect(await svc.volcarABase(T0 + 2 * MIN)).toMatchObject({ modo: 'apagado' });
    expect(pendientes(svc)).toBe(0);
    expect(base.executeRaw).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/reglas-nuevas/resumen con el interruptor activo', () => {
  const sembrar = (tabla: Tabla) => {
    // idempotencia_checada: del 24-nov al 1-dic (8 días). Dos empresas el 1-dic.
    for (let d = 24; d <= 30; d++) tabla.set(`1|idempotencia_checada|2026-11-${d}`, { evaluadas: 10, choques: 2, aplicadas: 0 });
    tabla.set('1|idempotencia_checada|2026-12-01', { evaluadas: 4, choques: 1, aplicadas: 0 });
    tabla.set('2|idempotencia_checada|2026-12-01', { evaluadas: 6, choques: 0, aplicadas: 0 });
    // Una regla que ya no existe en el catálogo no estorba.
    tabla.set('1|regla_vieja|2026-11-24', { evaluadas: 99, choques: 99, aplicadas: 99 });
  };

  it('responde lo guardado (hoy, últimos 7 días, total y desde cuándo hay datos) más lo que aún está en memoria', async () => {
    const tabla: Tabla = new Map();
    sembrar(tabla);
    const base = armarBase({ ...ACTIVO, 'reglas.idempotencia_checada.desde': '2026-11-24' }, tabla);
    const svc = base.servicio();
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, T0);
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: false }, T0 + 1);

    const r: any = await svc.resumen(T0 + 5000);
    expect(r).toMatchObject({ persistido: true, sinGuardar: 1, lecturaOk: true, todasApagadas: false });
    expect(r.nota).toContain('sobreviven a los despliegues');
    expect(r.nota).not.toContain('se reinician en cada despliegue');
    const c = r.reglas.find((x: any) => x.clave === 'idempotencia_checada');
    expect(c.hoy).toEqual({ evaluadas: 12, choques: 2, aplicadas: 0 }); // 4 + 6 guardadas + 2 en memoria
    expect(c.ultimos7Dias).toEqual({ evaluadas: 6 * 10 + 12, choques: 6 * 2 + 2, aplicadas: 0 }); // 25-nov a 1-dic
    expect(c.total).toEqual({ evaluadas: 7 * 10 + 12, choques: 7 * 2 + 2, aplicadas: 0 });
    expect(c.datosDesde).toBe('2026-11-24');
    expect(c.porDia).toHaveLength(8);
    expect(c.porDia[0]).toEqual({ dia: '2026-12-01', evaluadas: 12, choques: 2, aplicadas: 0 });
    expect(c.porDia.at(-1).dia).toBe('2026-11-24');
    expect(c).toMatchObject({ clave: 'idempotencia_checada', modo: 'aprendizaje', dias: 7, desde: '2026-11-24', listoParaDecidir: true });
    // Las demás reglas están en ceros y sin datos.
    const otra = r.reglas.find((x: any) => x.clave === 'idempotencia_comida');
    expect(otra).toMatchObject({ total: CERO, hoy: CERO, ultimos7Dias: CERO, datosDesde: null, porDia: [], listoParaDecidir: false });
  });

  it('lo guardado y lo pendiente no se cuentan dos veces: tras volcar, el resumen da lo mismo', async () => {
    const base = armarBase(ACTIVO);
    const svc = base.servicio();
    for (let i = 0; i < 5; i++) await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: i < 2 }, T0 + i);
    const antes: any = await svc.resumen(T0 + 1000);
    await svc.volcarABase(T0 + MIN);
    const despues: any = await svc.resumen(T0 + MIN + 1000);
    const pick = (r: any) => r.reglas.find((x: any) => x.clave === 'idempotencia_comida');
    expect(pick(antes).total).toEqual({ evaluadas: 5, choques: 2, aplicadas: 0 });
    expect(pick(despues).total).toEqual(pick(antes).total);
    expect(despues.sinGuardar).toBe(0);
  });

  it('«listo para decidir» exige que los DATOS cubran los días: dos días contados no valen siete', async () => {
    const tabla: Tabla = new Map([
      ['1|idempotencia_checada|2026-11-30', { evaluadas: 10, choques: 1, aplicadas: 0 }],
      ['1|idempotencia_checada|2026-12-01', { evaluadas: 10, choques: 1, aplicadas: 0 }],
    ]);
    // Adam declaró que empezó el 24-nov (hace 7 días), pero la tabla solo guarda desde el 30-nov.
    const base = armarBase({ ...ACTIVO, 'reglas.idempotencia_checada.desde': '2026-11-24' }, tabla);
    const c: any = (await base.servicio().resumen(T0)).reglas.find((x) => x.clave === 'idempotencia_checada');
    expect(c).toMatchObject({ datosDesde: '2026-11-30', listoParaDecidir: false });
    // Con los datos de hace 7 días, sí.
    tabla.set('1|idempotencia_checada|2026-11-24', { evaluadas: 1, choques: 0, aplicadas: 0 });
    reiniciarCachePiloto();
    const listo: any = (await armarBase({ ...ACTIVO, 'reglas.idempotencia_checada.desde': '2026-11-24' }, tabla).servicio().resumen(T0)).reglas.find((x) => x.clave === 'idempotencia_checada');
    expect(listo).toMatchObject({ datosDesde: '2026-11-24', listoParaDecidir: true });
  });

  it('una regla en activa no se da por «lista para decidir»', async () => {
    const tabla: Tabla = new Map([['1|idempotencia_checada|2026-11-20', { evaluadas: 10, choques: 1, aplicadas: 0 }]]);
    const base = armarBase({ ...ACTIVO, 'reglas.idempotencia_checada.desde': '2026-11-20', 'reglas.idempotencia_checada.modo': 'activa' }, tabla);
    const c: any = (await base.servicio().resumen(T0)).reglas.find((x) => x.clave === 'idempotencia_checada');
    expect(c).toMatchObject({ modo: 'activa', listoParaDecidir: false });
  });

  it('con el interruptor en observar el resumen es el de hoy (solo memoria)', async () => {
    const tabla: Tabla = new Map();
    sembrar(tabla);
    const base = armarBase({ [CLAVE_REGLAS_CONTEOS]: 'observar' }, tabla);
    const r: any = await base.servicio().resumen(T0);
    expect(r.persistido).toBeUndefined();
    expect(base.queryRaw).not.toHaveBeenCalled();
    expect(r.reglas.find((x: any) => x.clave === 'idempotencia_checada').total).toEqual(CERO);
  });
});

describe('las constantes que otros leerán', () => {
  it('el volcado a la base es de un minuto o menos frecuente', () => {
    expect(VOLCADO_BASE_MS).toBeGreaterThanOrEqual(60_000);
    expect(CLAVE_REGLAS_CONTEOS).toBe('piloto.reglas_conteos');
  });
});
