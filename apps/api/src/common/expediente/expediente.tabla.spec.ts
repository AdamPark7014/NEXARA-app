import { Logger } from '@nestjs/common';
import { PERMISSIONS } from '../permissions';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import {
  CLAVE_ENVIO_EN_CAMPOS,
  DESPLAZAMIENTO_ID_TABLA,
  idDeTablaDesdeVisible,
  idVisibleDeTabla,
  leerFilaHistorial,
} from './expediente';
import { ExpedienteService } from './expediente.service';
import { CLAVE_HISTORIAL_TABLA, datosParaTabla, FallaDeTablaHistorial } from './historial-tabla';

/**
 * `piloto.historial_tabla`: el historial en su tabla propia (`historial_registros`), con Prisma de mentira.
 *
 *   apagado : igual que hoy; el modelo nuevo LANZA si alguien lo toca.
 *   observar: se escribe en los dos lados con la misma hora y se lee de `audit_logs`.
 *   activo  : se escribe y se lee de la tabla; si la tabla cae, todo sigue por `audit_logs` sin lanzar.
 */

type Fila = Record<string, any>;

const AHORA = new Date('2026-11-29T18:00:00.000Z');
const MAS = (ms: number) => new Date(AHORA.getTime() + ms);
const CLAVE = 'a3f1c2d4-5b6e-4f70-8a91-0b2c3d4e5f60';
const OTRA_CLAVE = 'b7e2d3c4-6a5f-4e81-9b02-1c3d4e5f6a71';

const marco = { id: 5, permissions: [PERMISSIONS.ACTIVITIES_VIEW] };
const luis = { id: 8, permissions: [PERMISSIONS.ACTIVITIES_VIEW] };

type Modo = 'apagado' | 'observar' | 'activo' | null;

type Opciones = {
  /** Valor de `piloto.historial_tabla` (`null` = sin fila). */
  tabla?: Modo | string;
  /** Valor de `piloto.expediente` (`null` = sin fila = activo). */
  expediente?: string | null;
  /** Con `true`, tocar `historialRegistro` lanza al instante (la prueba del modo apagado). */
  prohibida?: boolean;
};

/** Personas de la base de mentira: `empresas` es de qué empresas son miembros. */
const PERSONAS: Array<{ id: number; nombre: string; empresas: number[] }> = [
  { id: 5, nombre: 'Marco Antonio Rosales', empresas: [1] },
  { id: 8, nombre: 'Luis García', empresas: [1] },
  { id: 9, nombre: 'Ex empleada Paty', empresas: [] },
  { id: 3, nombre: 'Ana', empresas: [1] },
];

function armarBase(opciones: Opciones = {}) {
  const ajustes: Record<string, string | null> = {
    [CLAVE_HISTORIAL_TABLA]: opciones.tabla === undefined ? null : (opciones.tabla as string | null),
    'piloto.expediente': opciones.expediente ?? null,
  };
  const lecturasDeAjustes: string[] = [];
  const reloj = { ahora: AHORA };
  let secuencia = 1000;
  let secuenciaTabla = 0;
  const ceder = () => new Promise<void>((r) => setImmediate(r));
  const persona = (id: number | null) => {
    const p = PERSONAS.find((x) => x.id === id);
    return p ? { id: p.id, nombre: p.nombre } : null;
  };

  const auditoria: Fila[] = [];
  const tabla: Fila[] = [];
  /** Mientras sea `true`, la tabla nueva falla como si no existiera (Prisma P2021), desde la operación número `tras + 1`. */
  const caida = { valor: false, tras: 0 };
  /** Cuántas veces se tocó el modelo nuevo (aunque no lance). */
  const toques = { n: 0 };

  const cumple = (f: Fila, where: Fila): boolean => {
    for (const [k, v] of Object.entries(where)) {
      if (k === 'changes' || k === 'campos') {
        const [camino] = (v as Fila)['path'] as string[];
        if ((f[k] as Fila | null)?.[camino!] !== (v as Fila)['equals']) return false;
        continue;
      }
      if (k === 'createdAt') {
        if (!(f['createdAt'] >= (v as Fila)['gte'])) return false;
        continue;
      }
      if (f[k] !== v) return false;
    }
    return true;
  };
  const ordenar = (filas: Fila[], orderBy: Fila[] | undefined) => {
    const primero = orderBy?.[0] as Fila | undefined;
    if (primero && primero['id'] === 'asc') return [...filas].sort((a, b) => a['id'] - b['id']);
    return [...filas].sort((a, b) => b['createdAt'].getTime() - a['createdAt'].getTime() || b['id'] - a['id']);
  };

  const auditLog = {
    create: jest.fn(async ({ data }: Fila) => {
      await ceder();
      const fila = { id: ++secuencia, createdAt: reloj.ahora, ...data };
      auditoria.push(fila);
      return { ...fila, user: persona(fila['userId']) };
    }),
    findFirst: jest.fn(async ({ where, orderBy }: Fila) => {
      await ceder();
      const f = ordenar(auditoria.filter((r) => cumple(r, where)), orderBy)[0];
      return f ? { ...f, user: persona(f['userId']) } : null;
    }),
    findMany: jest.fn(async ({ where, orderBy, take }: Fila) => {
      await ceder();
      return ordenar(auditoria.filter((r) => cumple(r, where)), orderBy)
        .slice(0, take)
        .map((f) => ({ ...f, user: persona(f['userId']) }));
    }),
  };

  const operaciones = { n: 0 };
  const comprobar = () => {
    operaciones.n += 1;
    if (caida.valor && operaciones.n > caida.tras) throw Object.assign(new Error('The table `public.historial_registros` does not exist in the current database.'), { code: 'P2021' });
  };
  const historialRegistro = {
    create: jest.fn(async ({ data }: Fila) => {
      comprobar();
      await ceder();
      const fila = { id: ++secuenciaTabla, revierteId: null, campos: null, nota: null, motor: null, autorId: null, ...data, createdAt: data['createdAt'] ?? reloj.ahora };
      tabla.push(fila);
      return { ...fila };
    }),
    findFirst: jest.fn(async ({ where, orderBy }: Fila) => {
      comprobar();
      await ceder();
      return ordenar(tabla.filter((r) => cumple(r, where)), orderBy)[0] ?? null;
    }),
    findMany: jest.fn(async ({ where, orderBy, take }: Fila) => {
      comprobar();
      await ceder();
      return ordenar(tabla.filter((r) => cumple(r, where)), orderBy).slice(0, take);
    }),
  };

  const principal: Fila = {
    systemSetting: {
      findFirst: jest.fn(async ({ where }: Fila) => {
        lecturasDeAjustes.push(where.key);
        const valor = ajustes[where.key];
        return valor == null ? null : { value: valor };
      }),
    },
    auditLog,
    activity: {
      findFirst: jest.fn(async ({ where }: Fila) => ([5, 7].includes(where.id) && where.companyId === 1 ? { id: where.id, companyId: 1 } : null)),
    },
    user: {
      findMany: jest.fn(async ({ where }: Fila) =>
        PERSONAS.filter((p) => where.id.in.includes(p.id) && (!where.companyMemberships || p.empresas.includes(where.companyMemberships.some.companyId))).map((p) => ({
          id: p.id,
          nombre: p.nombre,
        })),
      ),
    },
  };
  // El modelo nuevo vive en un getter NO enumerable: una transacción que copia `principal` por prototipo lo hereda y, si
  // alguien lo toca en modo apagado, lanza; y ningún `{ ...principal }` lo evalúa sin querer.
  Object.defineProperty(principal, 'historialRegistro', {
    enumerable: false,
    get() {
      toques.n += 1;
      if (opciones.prohibida) throw new Error('SE TOCÓ historialRegistro EN MODO APAGADO');
      return historialRegistro;
    },
  });

  const colas = new Map<string, Promise<void>>();
  const candadosPedidos: string[] = [];
  const transacciones = { total: 0, abiertas: 0, maxSimultaneas: 0, deshechas: 0 };
  const prisma: Fila = Object.create(principal);
  prisma['$transaction'] = jest.fn(async (fn: (tx: Fila) => Promise<unknown>) => {
    transacciones.total += 1;
    transacciones.abiertas += 1;
    transacciones.maxSimultaneas = Math.max(transacciones.maxSimultaneas, transacciones.abiertas);
    const sueltas: Array<() => void> = [];
    // Lo que se escribe dentro de la transacción solo se queda si termina bien (como en Postgres).
    const auditoriaAntes = auditoria.length;
    const tablaAntes = tabla.length;
    const tx: Fila = Object.create(principal);
    tx['$executeRaw'] = async (_texto: TemplateStringsArray, clave: string) => {
      candadosPedidos.push(clave);
      const previo = colas.get(clave) ?? Promise.resolve();
      let soltar!: () => void;
      const mio = new Promise<void>((r) => (soltar = r));
      colas.set(clave, previo.then(() => mio));
      await previo;
      sueltas.push(soltar);
      return 1;
    };
    try {
      return await fn(tx);
    } catch (e) {
      transacciones.deshechas += 1;
      auditoria.splice(auditoriaAntes);
      tabla.splice(tablaAntes);
      throw e;
    } finally {
      sueltas.forEach((s) => s());
      transacciones.abiertas -= 1;
    }
  });

  const servicio = new ExpedienteService(prisma as never, undefined);
  return { prisma, servicio, auditoria, tabla, caida, toques, ajustes, reloj, candadosPedidos, transacciones, lecturasDeAjustes, auditLog, historialRegistro };
}

/** Lo que dice el log sobre la tabla nueva. */
function avisosDeTabla(espia: jest.SpyInstance): string[] {
  return espia.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('historial_registros'));
}

const CAMBIO = { tipo: 'actividades', registroId: 5, companyId: 1, autorId: 5, origen: 'web' as const, antes: { estatus: 'Pendiente' }, despues: { estatus: 'En Proceso' } };

let aviso: jest.SpyInstance;
beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
  aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('piezas puras de la tabla', () => {
  it('el id que se muestra lleva un desplazamiento que no choca con la bitácora, y se puede devolver', () => {
    expect(idVisibleDeTabla(1)).toBe(DESPLAZAMIENTO_ID_TABLA + 1);
    expect(idVisibleDeTabla(1)).toBeGreaterThan(9_630_240 * 100); // la secuencia de audit_logs en producción el 29-11 iba en 9.6 millones
    expect(idVisibleDeTabla(1_000_000)).toBeLessThan(2 ** 31 - 1); // cabe en el Int de 32 bits
    expect(idDeTablaDesdeVisible(idVisibleDeTabla(77))).toBe(77);
    expect(idDeTablaDesdeVisible(9_630_240)).toBeNull(); // es de la bitácora
    expect(idDeTablaDesdeVisible(DESPLAZAMIENTO_ID_TABLA)).toBeNull();
  });

  it('leerFilaHistorial: misma forma que la entrada de la bitácora, y la huella del envío no sale', () => {
    const fila = {
      id: 12,
      createdAt: new Date('2026-11-28T18:00:00Z'),
      tipo: 'Activity',
      registroId: 407,
      clase: 'cambio',
      origen: 'app',
      autorId: 3,
      campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' }, [CLAVE_ENVIO_EN_CAMPOS]: 'abc123', suelto: 'x' },
      nota: null,
      motor: null,
    };
    expect(leerFilaHistorial(fila, { id: 3, nombre: 'Ana' })).toEqual({
      id: idVisibleDeTabla(12),
      at: '2026-11-28T18:00:00.000Z',
      tipo: 'Activity',
      registroId: 407,
      clase: 'cambio',
      origen: 'app',
      autor: { id: 3, nombre: 'Ana' },
      campos: [{ campo: 'estatus', antes: 'Pendiente', despues: 'En Proceso' }],
      nota: null,
      motor: null,
    });
    expect(JSON.stringify(leerFilaHistorial({ ...fila, clase: 'comentario', campos: { [CLAVE_ENVIO_EN_CAMPOS]: 'abc123' }, nota: 'Hola' }, null))).not.toContain('abc123');
  });

  it('leerFilaHistorial tolera basura: tipo o clase desconocidos dan null, un origen raro es «sistema»', () => {
    const base = { id: 1, createdAt: new Date(), tipo: 'Activity', registroId: 1, clase: 'cambio', origen: 'web', autorId: null, campos: null, nota: null, motor: null };
    expect(leerFilaHistorial({ ...base, tipo: 'inventado' }, null)).toBeNull();
    expect(leerFilaHistorial({ ...base, clase: 'raro' }, null)).toBeNull();
    expect(leerFilaHistorial({ ...base, origen: 'raro' }, null)?.origen).toBe('sistema');
    expect(leerFilaHistorial({ ...base, campos: [1, 2] }, null)?.campos).toEqual([]);
    expect(leerFilaHistorial({ ...base, nota: '', motor: '' }, null)).toMatchObject({ nota: null, motor: null, autor: null });
  });

  it('datosParaTabla: sin empresa no hay fila; la huella solo viaja en una nota; el motor se recorta', () => {
    const base = { tipo: 'Activity', registroId: 5, clase: 'cambio' as const, origen: 'web' as const, createdAt: AHORA };
    expect(datosParaTabla({ ...base, companyId: null })).toBeNull();
    expect(datosParaTabla({ ...base, companyId: undefined })).toBeNull();
    expect(datosParaTabla({ ...base, companyId: 0 })).toBeNull();
    expect(datosParaTabla({ ...base, companyId: 1, clase: 'comentario', nota: 'Hola', claveEnvio: 'huella' })).toMatchObject({ campos: { [CLAVE_ENVIO_EN_CAMPOS]: 'huella' }, nota: 'Hola' });
    expect(datosParaTabla({ ...base, companyId: 1, claveEnvio: 'huella', campos: { estatus: { antes: 'a', despues: 'b' } } })?.campos).toEqual({ estatus: { antes: 'a', despues: 'b' } });
    const sinCampos = datosParaTabla({ ...base, companyId: 1, clase: 'sistema', motor: 'R'.repeat(200) })!;
    expect('campos' in sinCampos).toBe(false);
    expect(sinCampos.motor).toHaveLength(80);
    expect(sinCampos).toMatchObject({ autorId: null, nota: null, createdAt: AHORA });
  });
});

describe('APAGADO: igual que hoy y el modelo nuevo ni se toca', () => {
  const cuando: Array<[string, Modo | string]> = [
    ['sin fila', null],
    ['fila «apagado»', 'apagado'],
    ['fila ilegible (un error de dedo apaga)', 'quizás'],
  ];

  it.each(cuando)('%s: guarda en audit_logs como siempre (sin hora puesta por el servicio) y no toca la tabla', async (_titulo, valor) => {
    const { servicio, auditoria, auditLog, toques } = armarBase({ tabla: valor, prohibida: true });
    expect(await servicio.registrar(CAMBIO)).toBe(1);
    expect((auditLog.create.mock.calls[0] as any)[0].data).toEqual({
      entityType: 'Activity',
      entityId: 5,
      action: 'EXP',
      source: 'expediente',
      companyId: 1,
      userId: 5,
      changes: { v: 1, clase: 'cambio', origen: 'web', campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' } } },
    });
    expect(auditoria).toHaveLength(1);
    expect(toques.n).toBe(0);
  });

  it('notas, nota repetida, nota con clave, historial y consulta: todo por audit_logs, y la tabla jamás se toca', async () => {
    const { servicio, auditoria, toques, transacciones, candadosPedidos } = armarBase({ prohibida: true });
    const primera = await servicio.comentar('Activity', 5, 'Llegan el lunes.', 1, marco, AHORA);
    const repetida = await servicio.comentar('Activity', 5, 'Llegan el lunes.', 1, marco, MAS(10_000));
    expect(repetida).toEqual(primera);
    const conClave = await servicio.comentar('Activity', 5, 'Con clave.', 1, marco, MAS(120_000), CLAVE);
    expect(await servicio.comentar('Activity', 5, 'Con clave.', 1, marco, MAS(3_600_000), CLAVE)).toEqual(conClave);
    expect(auditoria).toHaveLength(2);
    expect(auditoria[1]!['changes'].claveEnvio).toMatch(/^[0-9a-f]{32}$/);
    expect(transacciones.total).toBe(1);
    expect(candadosPedidos).toHaveLength(1);

    const hist = await servicio.historial('Activity', 5, 1);
    expect(hist.entradas.map((e) => e.id)).toEqual(auditoria.map((f) => f['id']).reverse());
    const contrato = await servicio.consultar('Activity', 5, 1, marco, 100, AHORA);
    expect(contrato.entradas.map((e) => e.id)).toEqual(hist.entradas.map((e) => e.id));
    expect(toques.n).toBe(0);
  });

  it('con el expediente apagado no guarda nada (503 en la nota), y tampoco toca la tabla ni lee su interruptor de más', async () => {
    const { servicio, toques, lecturasDeAjustes, auditoria } = armarBase({ expediente: 'apagado', prohibida: true });
    expect(await servicio.registrar(CAMBIO)).toBe(0);
    // `registrar` ni miró el interruptor de la tabla: con el expediente apagado se detiene antes.
    expect(lecturasDeAjustes.filter((k) => k === CLAVE_HISTORIAL_TABLA)).toHaveLength(0);
    await expect(servicio.comentar('Activity', 5, 'Nada.', 1, marco, AHORA)).rejects.toMatchObject({ status: 503 });
    expect(auditoria).toHaveLength(0);
    expect(toques.n).toBe(0);
  });
});

describe('OBSERVAR: dos escrituras con la misma hora, y se sigue leyendo de audit_logs', () => {
  it('registrar escribe en los dos lados con la MISMA createdAt', async () => {
    const { servicio, auditoria, tabla } = armarBase({ tabla: 'observar' });
    expect(await servicio.registrar(CAMBIO)).toBe(1);
    expect(auditoria).toHaveLength(1);
    expect(tabla).toHaveLength(1);
    expect(auditoria[0]!['createdAt']).toBeInstanceOf(Date);
    expect(tabla[0]!['createdAt'].getTime()).toBe(auditoria[0]!['createdAt'].getTime());
    expect(tabla[0]).toMatchObject({
      companyId: 1,
      tipo: 'Activity',
      registroId: 5,
      clase: 'cambio',
      origen: 'web',
      autorId: 5,
      campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' } },
      nota: null,
      motor: null,
    });
    // La bitácora quedó como siempre, con su sobre.
    expect(auditoria[0]!['changes']).toEqual({ v: 1, clase: 'cambio', origen: 'web', campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' } } });
  });

  it('el motor y el origen automático viajan a los dos lados', async () => {
    const { servicio, auditoria, tabla } = armarBase({ tabla: 'observar' });
    await servicio.registrar({ tipo: 'Activity', registroId: 5, companyId: 1, clase: 'sistema', nota: 'La regla R7 la reasignó', origen: 'regla', motor: 'R7' });
    expect(auditoria[0]!['changes']).toMatchObject({ clase: 'sistema', origen: 'regla', motor: 'R7', nota: 'La regla R7 la reasignó' });
    expect(tabla[0]).toMatchObject({ clase: 'sistema', origen: 'regla', motor: 'R7', nota: 'La regla R7 la reasignó', autorId: null });
  });

  it('se lee de audit_logs: lo que solo está en la tabla no sale, y los ids son los de la bitácora', async () => {
    const { servicio, tabla, auditoria } = armarBase({ tabla: 'observar' });
    await servicio.registrar(CAMBIO);
    tabla.push({ id: 99, companyId: 1, tipo: 'Activity', registroId: 5, clase: 'alta', origen: 'web', autorId: 5, campos: null, nota: null, motor: null, createdAt: MAS(1000) });
    const { entradas } = await servicio.historial('Activity', 5, 1);
    expect(entradas).toHaveLength(1);
    expect(entradas[0]!.id).toBe(auditoria[0]!['id']);
  });

  it('si la tabla falla, la fila de audit_logs SÍ queda, nada lanza y el aviso sale una sola vez', async () => {
    const { servicio, auditoria, tabla, caida } = armarBase({ tabla: 'observar' });
    caida.valor = true;
    expect(await servicio.registrar(CAMBIO)).toBe(1);
    expect(await servicio.registrar({ ...CAMBIO, registroId: 7 })).toBe(1);
    const nota = await servicio.comentar('Activity', 5, 'Sigue guardándose.', 1, marco, AHORA);
    expect(nota).toMatchObject({ clase: 'comentario', nota: 'Sigue guardándose.' });
    expect(auditoria).toHaveLength(3);
    expect(tabla).toHaveLength(0);
    expect(avisosDeTabla(aviso)).toHaveLength(1);
    expect(avisosDeTabla(aviso)[0]).toContain('P2021');
  });

  it('la nota sin clave: misma hora en los dos lados; repetirla en 30 s contesta la de la bitácora y no escribe otra', async () => {
    const { servicio, auditoria, tabla } = armarBase({ tabla: 'observar' });
    const a = await servicio.comentar('Activity', 5, 'Doble toque.', 1, marco, AHORA);
    const b = await servicio.comentar('Activity', 5, 'Doble toque.', 1, marco, MAS(5_000));
    expect(b).toEqual(a);
    expect(auditoria).toHaveLength(1);
    expect(tabla).toHaveLength(1);
    expect(auditoria[0]!['createdAt']).toEqual(AHORA);
    expect(tabla[0]!['createdAt']).toEqual(AHORA);
    expect(tabla[0]).toMatchObject({ clase: 'comentario', nota: 'Doble toque.', autorId: 5, campos: null });
  });

  it('la nota con Idempotency-Key: la huella queda en changes.claveEnvio y en campos._claveEnvio; el espejo se escribe tras la transacción', async () => {
    const { servicio, auditoria, tabla, transacciones } = armarBase({ tabla: 'observar' });
    const a = await servicio.comentar('Activity', 5, 'Con clave.', 1, marco, AHORA, CLAVE);
    const b = await servicio.comentar('Activity', 5, 'Con clave.', 1, marco, MAS(3_600_000), CLAVE);
    expect(b).toEqual(a);
    expect(auditoria).toHaveLength(1);
    expect(tabla).toHaveLength(1);
    const huella = auditoria[0]!['changes'].claveEnvio as string;
    expect(huella).toMatch(/^[0-9a-f]{32}$/);
    expect(tabla[0]!['campos']).toEqual({ [CLAVE_ENVIO_EN_CAMPOS]: huella });
    expect(tabla[0]!['createdAt'].getTime()).toBe(auditoria[0]!['createdAt'].getTime());
    expect(transacciones.total).toBe(1);
    expect(transacciones.deshechas).toBe(0);
    expect(JSON.stringify([a, b])).not.toContain(huella);
    expect(JSON.stringify([a, b])).not.toContain(CLAVE);
  });

  it('la nota con clave y la tabla caída: la nota se guarda en audit_logs (la transacción NO se deshace) y responde igual', async () => {
    // La respuesta de siempre (sin tabla), para comparar. El interruptor se guarda por proceso: se reinicia entre bases.
    const normal = await armarBase({ tabla: null }).servicio.comentar('Activity', 5, 'Con clave.', 1, marco, AHORA, CLAVE);
    reiniciarCachePiloto();
    const { servicio, auditoria, tabla, caida, transacciones } = armarBase({ tabla: 'observar' });
    caida.valor = true;
    const nota = await servicio.comentar('Activity', 5, 'Con clave.', 1, marco, AHORA, CLAVE);
    expect(auditoria).toHaveLength(1);
    expect(tabla).toHaveLength(0);
    expect(transacciones.deshechas).toBe(0);
    expect(Object.keys(nota)).toEqual(Object.keys(normal));
    expect(nota).toMatchObject({ clase: 'comentario', nota: 'Con clave.', autor: { id: 5 } });
    expect(avisosDeTabla(aviso)).toHaveLength(1);
  });

  it('sin empresa: audit_logs lo guarda como hoy (con empresa nula) y la tabla no', async () => {
    const { servicio, auditoria, tabla } = armarBase({ tabla: 'observar' });
    expect(await servicio.registrar({ ...CAMBIO, companyId: null })).toBe(1);
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]!['companyId']).toBeNull();
    expect(tabla).toHaveLength(0);
  });
});

describe('ACTIVO: se escribe y se lee de la tabla', () => {
  it('registrar escribe SOLO en la tabla, con todas las columnas, y audit_logs queda intacta', async () => {
    const { servicio, auditoria, tabla, auditLog } = armarBase({ tabla: 'activo' });
    expect(await servicio.registrar({ ...CAMBIO, origen: 'app' })).toBe(1);
    expect(auditLog.create).not.toHaveBeenCalled();
    expect(auditoria).toHaveLength(0);
    expect(tabla).toHaveLength(1);
    expect(tabla[0]).toMatchObject({
      companyId: 1,
      tipo: 'Activity',
      registroId: 5,
      clase: 'cambio',
      origen: 'app',
      autorId: 5,
      campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' } },
      nota: null,
      motor: null,
    });
    expect(tabla[0]!['createdAt']).toBeInstanceOf(Date);
  });

  it('el contrato de GET es el mismo que por la bitácora: mismas llaves, mismo orden, mismos textos (solo cambia el id)', async () => {
    const secuencia = async (s: ExpedienteService, reloj: { ahora: Date }) => {
      await s.registrar({ ...CAMBIO, antes: { estatus: 'Pendiente' }, despues: { estatus: 'En Proceso' } });
      await s.registrar({ tipo: 'Activity', registroId: 5, companyId: 1, autorId: 8, origen: 'app', antes: { estatus: 'En Proceso' }, despues: { estatus: 'Por Validar' } });
      await s.comentar('Activity', 5, 'Llegan el lunes.', 1, marco, AHORA);
      await s.registrar({ tipo: 'Activity', registroId: 5, companyId: 1, clase: 'sistema', nota: 'La regla R7 la reasignó', origen: 'regla', motor: 'R7' });
      void reloj;
    };
    const a = armarBase({ tabla: null });
    const b = armarBase({ tabla: 'activo' });
    // La bitácora de mentira y la tabla de mentira usan relojes distintos: las dos horas salen de `new Date()` y se
    // igualan para poder comparar el resultado completo.
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'], now: AHORA });
    try {
      await secuencia(a.servicio, a.reloj);
      jest.setSystemTime(AHORA);
      reiniciarCachePiloto();
      await secuencia(b.servicio, b.reloj);
    } finally {
      jest.useRealTimers();
    }
    const porBitacora = await a.servicio.consultar('Activity', 5, 1, marco, 100, MAS(60_000));
    reiniciarCachePiloto();
    const porTabla = await b.servicio.consultar('Activity', 5, 1, marco, 100, MAS(60_000));
    expect(porTabla.entradas).toHaveLength(4);
    const sinId = (c: typeof porTabla) => ({ ...c, entradas: c.entradas.map(({ id: _id, ...resto }) => resto) });
    expect(sinId(porTabla)).toEqual(sinId(porBitacora));
    expect(Object.keys(porTabla)).toEqual(Object.keys(porBitacora));
    expect(Object.keys(porTabla.entradas[0]!)).toEqual(Object.keys(porBitacora.entradas[0]!));
    // Los ids de la tabla van desplazados y no coinciden con ningún id de la bitácora ya visto.
    expect(porTabla.entradas.every((e) => e.id > DESPLAZAMIENTO_ID_TABLA)).toBe(true);
    expect(porTabla.entradas.map((e) => e.id)).toEqual([...porTabla.entradas.map((e) => e.id)].sort((x, y) => y - x));
    const idsBitacora = new Set(a.auditoria.map((f) => f['id']));
    expect(porTabla.entradas.some((e) => idsBitacora.has(e.id))).toBe(false);
  });

  it('el autor sale con su nombre (la tabla no tiene relación con User) y sin autor es «Nexara» (null)', async () => {
    const { servicio, tabla } = armarBase({ tabla: 'activo' });
    await servicio.registrar(CAMBIO);
    await servicio.registrar({ tipo: 'Activity', registroId: 5, companyId: 1, clase: 'sistema', nota: 'Aviso', origen: 'sistema' });
    expect(tabla).toHaveLength(2);
    const { entradas } = await servicio.historial('Activity', 5, 1);
    expect(entradas.find((e) => e.clase === 'cambio')!.autor).toEqual({ id: 5, nombre: 'Marco Antonio Rosales' });
    expect(entradas.find((e) => e.clase === 'sistema')!.autor).toBeNull();
  });

  it('los nombres de los autores se buscan aparte, acotados a la empresa; quien ya no es de la empresa conserva su nombre; el desconocido sale como #id', async () => {
    const { servicio, prisma } = armarBase({ tabla: 'activo' });
    for (const autorId of [5, 9, 404, 5]) await servicio.registrar({ ...CAMBIO, autorId, despues: { estatus: `Estado ${autorId}-${Math.random()}` } });
    const { entradas } = await servicio.historial('Activity', 5, 1);
    const nombres = entradas.map((e) => e.autor?.nombre).sort();
    expect(nombres).toEqual(['#404', 'Ex empleada Paty', 'Marco Antonio Rosales', 'Marco Antonio Rosales']);
    const consultas = (prisma['user'].findMany as jest.Mock).mock.calls.map((c) => (c[0] as Fila).where);
    // Una sola búsqueda por miembros de ESTA empresa, y la segunda solo por los ids que no aparecieron.
    expect(consultas).toHaveLength(2);
    const ordenados = (w: Fila) => ({ ...w, id: { in: [...w['id'].in].sort((x: number, y: number) => x - y) } });
    expect(ordenados(consultas[0])).toEqual({ id: { in: [5, 9, 404] }, companyMemberships: { some: { companyId: 1 } } });
    expect(ordenados(consultas[1])).toEqual({ id: { in: [9, 404] } });
  });

  it('una empresa no ve las filas de otra', async () => {
    const { servicio, tabla } = armarBase({ tabla: 'activo' });
    await servicio.registrar(CAMBIO);
    tabla.push({ ...tabla[0]!, id: 50, companyId: 2 });
    const uno = await servicio.historial('Activity', 5, 1);
    const dos = await servicio.historial('Activity', 5, 2);
    expect(uno.entradas).toHaveLength(1);
    expect(dos.entradas).toHaveLength(1);
    expect(uno.entradas[0]!.id).not.toBe(dos.entradas[0]!.id);
    expect((await servicio.historial('Activity', 5, 3)).entradas).toHaveLength(0);
  });

  it('la lista respeta el límite (1 a 500) y el orden de lo más nuevo a lo más viejo', async () => {
    const { servicio, historialRegistro } = armarBase({ tabla: 'activo' });
    for (let i = 0; i < 4; i += 1) await servicio.registrar({ ...CAMBIO, despues: { estatus: `E${i}` } });
    expect((await servicio.historial('Activity', 5, 1, 2)).entradas).toHaveLength(2);
    expect((await servicio.historial('Activity', 5, 1, 0)).entradas).toHaveLength(4);
    await servicio.historial('Activity', 5, 1, 9999);
    expect((historialRegistro.findMany.mock.calls.at(-1) as any)[0]).toMatchObject({
      where: { companyId: 1, tipo: 'Activity', registroId: 5 },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 500,
    });
  });

  it('la nota: se guarda en la tabla con la hora dada, con su autor, y se contesta con la forma de siempre', async () => {
    const { servicio, tabla, auditoria } = armarBase({ tabla: 'activo' });
    const nota = await servicio.comentar('Activity', 5, 'Llegan el lunes.', 1, marco, AHORA);
    expect(auditoria).toHaveLength(0);
    expect(tabla).toHaveLength(1);
    expect(tabla[0]).toMatchObject({ clase: 'comentario', nota: 'Llegan el lunes.', autorId: 5, createdAt: AHORA, campos: null });
    expect(nota).toEqual({
      id: idVisibleDeTabla(tabla[0]!['id']),
      at: AHORA.toISOString(),
      clase: 'comentario',
      origen: 'web',
      autor: { id: 5, nombre: 'Marco Antonio Rosales' },
      titulo: 'comentó',
      campos: [],
      nota: 'Llegan el lunes.',
      motor: null,
    });
  });

  it('la nota de quien NO es miembro de la empresa (cuenta de plataforma) contesta con su nombre real, igual que en apagado y que el GET; el que no existe sale #id en los dos', async () => {
    // Id 9 existe pero no es miembro de la empresa 1; el 404 no existe.
    const plataforma = { id: 9, permissions: [PERMISSIONS.ACTIVITIES_VIEW] };
    const fantasma = { id: 404, permissions: [PERMISSIONS.ACTIVITIES_VIEW] };
    const respuestas: Record<string, unknown> = {};
    for (const modo of ['apagado', 'observar', 'activo'] as const) {
      reiniciarCachePiloto();
      const { servicio } = armarBase({ tabla: modo });
      const nota = await servicio.comentar('Activity', 5, `Desde plataforma ${modo}.`, 1, plataforma, AHORA);
      const sin = await servicio.comentar('Activity', 5, `De nadie ${modo}.`, 1, fantasma, AHORA);
      respuestas[modo] = { plataforma: nota.autor, fantasma: sin.autor };
      const { entradas } = await servicio.historial('Activity', 5, 1);
      // El GET siguiente dice lo mismo que contestó el POST (el «fantasma» solo se compara en el POST: en una base real
      // `audit_logs.userId` no puede apuntar a un usuario que no existe).
      expect(entradas.find((e) => e.nota === `Desde plataforma ${modo}.`)!.autor).toEqual(nota.autor);
    }
    const esperado = { plataforma: { id: 9, nombre: 'Ex empleada Paty' }, fantasma: { id: 404, nombre: '#404' } };
    expect(respuestas).toEqual({ apagado: esperado, observar: esperado, activo: esperado });
  });

  it('la nota en activo con la consulta de nombres caída no se pierde: el autor sale como #id', async () => {
    const { servicio, prisma, tabla } = armarBase({ tabla: 'activo' });
    (prisma['user'].findMany as jest.Mock).mockRejectedValue(new Error('base caída'));
    const nota = await servicio.comentar('Activity', 5, 'Sin nombres.', 1, marco, AHORA);
    expect(tabla).toHaveLength(1);
    expect(nota.autor).toEqual({ id: 5, nombre: '#5' });
  });

  it('la misma nota de la misma persona en 30 s cuenta una sola vez; pasados los 30 s o de otra persona, son dos', async () => {
    const { servicio, tabla } = armarBase({ tabla: 'activo' });
    const a = await servicio.comentar('Activity', 5, 'Hola.', 1, marco, AHORA);
    expect((await servicio.comentar('Activity', 5, 'Hola.', 1, marco, MAS(10_000))).id).toBe(a.id);
    expect(tabla).toHaveLength(1);
    const tarde = await servicio.comentar('Activity', 5, 'Hola.', 1, marco, MAS(60_000));
    expect(tarde.id).not.toBe(a.id);
    const deLuis = await servicio.comentar('Activity', 5, 'Hola.', 1, luis, MAS(60_000));
    expect(deLuis.id).not.toBe(tarde.id);
    expect(deLuis.autor).toEqual({ id: 8, nombre: 'Luis García' });
    expect(tabla).toHaveLength(3);
  });

  it('la nota con Idempotency-Key: la huella vive en campos._claveEnvio, el reenvío contesta lo mismo y la clave jamás sale', async () => {
    const { servicio, tabla, transacciones, candadosPedidos, auditoria } = armarBase({ tabla: 'activo' });
    const a = await servicio.comentar('Activity', 5, 'Con clave.', 1, marco, AHORA, CLAVE);
    const b = await servicio.comentar('Activity', 5, 'Con clave.', 1, marco, MAS(365 * 24 * 3_600_000), CLAVE);
    const c = await servicio.comentar('Activity', 5, 'Texto cambiado.', 1, marco, MAS(365 * 24 * 3_600_000), CLAVE);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(tabla).toHaveLength(1);
    expect(auditoria).toHaveLength(0);
    const huella = (tabla[0]!['campos'] as Fila)[CLAVE_ENVIO_EN_CAMPOS] as string;
    expect(huella).toMatch(/^[0-9a-f]{32}$/);
    expect(transacciones.total).toBe(1);
    expect(candadosPedidos).toHaveLength(1);

    // Lo que ve la gente: ni por la nota, ni por el historial, ni por la consulta del contrato.
    const hist = await servicio.historial('Activity', 5, 1);
    const contrato = await servicio.consultar('Activity', 5, 1, marco, 100, AHORA);
    for (const salida of [a, hist, contrato]) {
      const texto = JSON.stringify(salida);
      expect(texto).not.toContain(huella);
      expect(texto).not.toContain(CLAVE);
      expect(texto).not.toContain('claveEnvio');
    }
    expect(contrato.entradas[0]!.campos).toEqual([]);
    // Ni en la nota ni en el motor de la fila: solo dentro de `campos`.
    expect(JSON.stringify({ ...tabla[0], campos: null })).not.toContain(huella);
  });

  it('otra persona o otro registro con la misma clave guardan su propia nota; otra clave con la misma nota (más de 30 s después) también', async () => {
    const { servicio, tabla } = armarBase({ tabla: 'activo' });
    const a = await servicio.comentar('Activity', 5, 'Hola', 1, marco, AHORA, CLAVE);
    const deLuis = await servicio.comentar('Activity', 5, 'Hola', 1, luis, AHORA, CLAVE);
    const otroRegistro = await servicio.comentar('Activity', 7, 'Hola', 1, marco, AHORA, CLAVE);
    const otraClave = await servicio.comentar('Activity', 5, 'Hola', 1, marco, MAS(120_000), OTRA_CLAVE);
    expect(new Set([a.id, deLuis.id, otroRegistro.id, otraClave.id]).size).toBe(4);
    expect(tabla).toHaveLength(4);
  });

  it('diez envíos SIMULTÁNEOS con la misma clave: una sola nota en la tabla y todos contestan la misma', async () => {
    const { servicio, tabla, transacciones } = armarBase({ tabla: 'activo' });
    const salidas = await Promise.all(Array.from({ length: 10 }, () => servicio.comentar('Activity', 5, 'Doble toque.', 1, marco, AHORA, CLAVE)));
    expect(new Set(salidas.map((s) => s.id)).size).toBe(1);
    expect(tabla.filter((f) => f['clase'] === 'comentario')).toHaveLength(1);
    expect(transacciones.maxSimultaneas).toBeGreaterThanOrEqual(1);
  });

  it('sin empresa no se guarda en ningún lado (la columna es NOT NULL y nadie la vería) y se avisa una vez', async () => {
    const { servicio, auditoria, tabla } = armarBase({ tabla: 'activo' });
    expect(await servicio.registrar({ ...CAMBIO, companyId: null })).toBe(0);
    expect(await servicio.registrar({ ...CAMBIO, companyId: undefined })).toBe(0);
    expect(auditoria).toHaveLength(0);
    expect(tabla).toHaveLength(0);
    expect(aviso.mock.calls.filter((c) => String(c[0]).includes('sin empresa'))).toHaveLength(1);
  });

  it('con el expediente en observar o apagado no se guarda nada y la nota da 503, igual que hoy', async () => {
    for (const expediente of ['observar', 'apagado']) {
      reiniciarCachePiloto();
      const { servicio, tabla, auditoria } = armarBase({ tabla: 'activo', expediente });
      expect(await servicio.registrar(CAMBIO)).toBe(0);
      await expect(servicio.comentar('Activity', 5, 'Nada.', 1, marco, AHORA)).rejects.toMatchObject({ status: 503 });
      expect(tabla).toHaveLength(0);
      expect(auditoria).toHaveLength(0);
    }
  });

  it('EXPEDIENTE=0 apaga todo, también la tabla', async () => {
    process.env['EXPEDIENTE'] = '0';
    const { servicio, tabla, toques } = armarBase({ tabla: 'activo' });
    expect(await servicio.registrar(CAMBIO)).toBe(0);
    expect(tabla).toHaveLength(0);
    expect(toques.n).toBe(0);
  });
});

describe('ACTIVO con la tabla caída (no existe, o falla): sigue por audit_logs, avisa una vez y nunca lanza', () => {
  it('registrar: el cambio queda en audit_logs y devuelve lo mismo que si la tabla viviera', async () => {
    const { servicio, auditoria, tabla, caida } = armarBase({ tabla: 'activo' });
    caida.valor = true;
    expect(await servicio.registrar(CAMBIO)).toBe(1);
    expect(await servicio.registrar({ ...CAMBIO, registroId: 7 })).toBe(1);
    expect(auditoria).toHaveLength(2);
    expect(tabla).toHaveLength(0);
    expect(auditoria[0]!['changes']).toEqual({ v: 1, clase: 'cambio', origen: 'web', campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' } } });
    expect(avisosDeTabla(aviso)).toHaveLength(1);
    expect(avisosDeTabla(aviso)[0]).toContain('P2021');
    expect(avisosDeTabla(aviso)[0]).toContain('audit_logs');
  });

  it('la nota sin clave: se guarda en audit_logs y se contesta bien', async () => {
    const { servicio, auditoria, caida } = armarBase({ tabla: 'activo' });
    caida.valor = true;
    const nota = await servicio.comentar('Activity', 5, 'Sigue funcionando.', 1, marco, AHORA);
    expect(nota).toMatchObject({ clase: 'comentario', nota: 'Sigue funcionando.', autor: { id: 5, nombre: 'Marco Antonio Rosales' } });
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]!['id']).toBe(nota.id);
  });

  it('la nota con clave: la transacción con la tabla caída se deshace y se repite entera por audit_logs; el reenvío se encuentra allí', async () => {
    const { servicio, auditoria, tabla, caida, transacciones } = armarBase({ tabla: 'activo' });
    // La primera búsqueda (fuera de la transacción) responde y la tabla cae justo después: ya dentro del candado.
    caida.valor = true;
    caida.tras = 1;
    const a = await servicio.comentar('Activity', 5, 'Con clave.', 1, marco, AHORA, CLAVE);
    expect(transacciones.deshechas).toBe(1);
    expect(transacciones.total).toBe(2);
    expect(auditoria).toHaveLength(1);
    expect(tabla).toHaveLength(0);
    expect(auditoria[0]!['changes'].claveEnvio).toMatch(/^[0-9a-f]{32}$/);
    const b = await servicio.comentar('Activity', 5, 'Con clave.', 1, marco, MAS(3_600_000), CLAVE);
    expect(b).toEqual(a);
    expect(auditoria).toHaveLength(1);
  });

  it('la lectura: cae a audit_logs, con el nombre de siempre, y el contrato sale igual', async () => {
    const { servicio, auditoria, caida } = armarBase({ tabla: 'activo' });
    caida.valor = true;
    await servicio.registrar(CAMBIO);
    const contrato = await servicio.consultar('Activity', 5, 1, marco, 100, AHORA);
    expect(contrato.entradas).toHaveLength(1);
    expect(contrato.entradas[0]).toMatchObject({ id: auditoria[0]!['id'], autor: { id: 5, nombre: 'Marco Antonio Rosales' }, titulo: 'la empezó' });
    expect(avisosDeTabla(aviso).length).toBeGreaterThanOrEqual(1);
  });

  it('el aviso se rearma cuando la tabla vuelve a responder y vuelve a fallar', async () => {
    const { servicio, caida } = armarBase({ tabla: 'activo' });
    caida.valor = true;
    await servicio.registrar(CAMBIO);
    await servicio.registrar(CAMBIO);
    expect(avisosDeTabla(aviso)).toHaveLength(1);
    caida.valor = false;
    await servicio.registrar(CAMBIO);
    expect(avisosDeTabla(aviso)).toHaveLength(1);
    caida.valor = true;
    await servicio.registrar(CAMBIO);
    expect(avisosDeTabla(aviso)).toHaveLength(2);
  });

  it('un error que NO es de la tabla (la bitácora también cae) sí llega a registrar, que lo calla, sin tumbar nada', async () => {
    const { servicio, auditLog, caida } = armarBase({ tabla: 'activo' });
    caida.valor = true;
    auditLog.create.mockRejectedValueOnce(new Error('base caída'));
    await expect(servicio.registrar(CAMBIO)).resolves.toBe(0);
  });

  it('el aviso no lleva texto de la base, solo la operación y el código', async () => {
    const { servicio, caida } = armarBase({ tabla: 'activo' });
    caida.valor = true;
    await servicio.registrar(CAMBIO);
    const texto = avisosDeTabla(aviso)[0]!;
    expect(texto).not.toContain('does not exist');
    expect(texto).toMatch(/escribir/);
  });

  it('FallaDeTablaHistorial guarda la causa y un código legible (P2021, 42P01 o el nombre del error)', () => {
    expect(new FallaDeTablaHistorial('leer', Object.assign(new Error('x'), { code: 'P2021' })).codigo).toBe('P2021');
    expect(new FallaDeTablaHistorial('leer', Object.assign(new Error('x'), { meta: { code: '42P01' } })).codigo).toBe('42P01');
    expect(new FallaDeTablaHistorial('leer', new TypeError('x')).codigo).toBe('TypeError');
    expect(new FallaDeTablaHistorial('leer', null).codigo).toBe('error');
  });
});

describe('cambiar de modo en caliente', () => {
  it('apagado → observar → activo: lo escrito en cada modo se ve donde se lee, y lo de observar espera su copia a la tabla', async () => {
    const { servicio, ajustes, auditoria, tabla } = armarBase({ tabla: 'apagado' });
    await servicio.registrar({ ...CAMBIO, despues: { estatus: 'A' } });
    ajustes[CLAVE_HISTORIAL_TABLA] = 'observar';
    reiniciarCachePiloto();
    await servicio.registrar({ ...CAMBIO, despues: { estatus: 'B' } });
    expect(auditoria).toHaveLength(2);
    expect(tabla).toHaveLength(1);
    expect((await servicio.historial('Activity', 5, 1)).entradas).toHaveLength(2);
    ajustes[CLAVE_HISTORIAL_TABLA] = 'activo';
    reiniciarCachePiloto();
    // En activo solo se lee la tabla: la fila de `apagado` NO está hasta que se corra la copia de ida (copiar-historial.ts).
    expect((await servicio.historial('Activity', 5, 1)).entradas).toHaveLength(1);
    await servicio.registrar({ ...CAMBIO, despues: { estatus: 'C' } });
    expect((await servicio.historial('Activity', 5, 1)).entradas).toHaveLength(2);
    expect(auditoria).toHaveLength(2);
  });

  it('la lectura del interruptor se guarda 30 s: dos registros seguidos leen el ajuste una sola vez', async () => {
    const { servicio, lecturasDeAjustes } = armarBase({ tabla: 'activo' });
    await servicio.registrar(CAMBIO);
    await servicio.registrar(CAMBIO);
    expect(lecturasDeAjustes.filter((k) => k === CLAVE_HISTORIAL_TABLA)).toHaveLength(1);
  });
});
