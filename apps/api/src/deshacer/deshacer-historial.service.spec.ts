import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ActivitiesService } from '../activities/activities.service';
import { ProyectosProfesionalService } from '../projects/proyectos-profesional.service';
import { VehiclesService } from '../vehicles/vehicles.service';
import { PERMISSIONS } from '../common/permissions';
import { reiniciarCachePiloto } from '../common/piloto/interruptor-piloto';
import { DESPLAZAMIENTO_ID_TABLA } from '../common/expediente/expediente';
import { ExpedienteService } from '../common/expediente/expediente.service';
import { DeshacerHistorialService, type PeticionDeshacerEntrada } from './deshacer-historial.service';

/**
 * «Deshacer desde el historial» con una base de mentira y el `ExpedienteService` REAL (así se prueba de verdad que el
 * contexto llega al `registrar` que dispara el servicio de cada tipo, con el Historial en `audit_logs` y en su tabla).
 * Los servicios de actividad, proyecto y vehículo son dobles que hacen lo mismo que los reales en lo que importa aquí:
 * cambiar la fila y anotar su cambio en el expediente (la actividad y el vehículo sin esperar; el proyecto, DESPUÉS de
 * contestar, como el real). Contra Postgres y con los servicios reales: `deshacer-historial.pg.spec.ts`.
 *
 * La hora es la de `jest.setSystemTime`: solo se finge `Date`; los temporizadores y `setImmediate` son los de verdad.
 */

type Fila = Record<string, any>;

const T0 = new Date('2026-11-29T18:00:00.000Z');
const segundo = (n: number) => new Date(T0.getTime() + n * 1000);
const alSegundo = (n: number) => jest.setSystemTime(segundo(n));

/** Quién es quién: Christian es la dirección, Luis lleva a Ana y a Marco (compañeros). */
const PERSONAS: Array<{ id: number; nombre: string; managerId: number | null; empresas: number[] }> = [
  { id: 1, nombre: 'Christian Dirección', managerId: null, empresas: [1] },
  { id: 2, nombre: 'Luis García', managerId: 1, empresas: [1] },
  { id: 3, nombre: 'Ana Pérez', managerId: 2, empresas: [1] },
  { id: 4, nombre: 'Marco Rosales', managerId: 2, empresas: [1] },
];

const sesion = (id: number, permisos: string[] = [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE]) => ({
  id,
  nombre: PERSONAS.find((p) => p.id === id)?.nombre ?? 'Alguien',
  email: null,
  permissions: permisos,
});
const ana = sesion(3);
const luis = sesion(2);
const marco = sesion(4);
const christian = sesion(1);
const plataforma = { id: 99, nombre: 'Plataforma', email: null, isSuperAdmin: true, permissions: [] as string[] };

const FECHAS = new Set(['fechaMaxima', 'fechaEntregaEsperada', 'periodoInicio', 'periodoFin', 'startDate', 'endDate', 'actualEndDate']);

type Opciones = {
  /** `piloto.historial_deshacer`: sin decir = `activo`; `null` = sin fila. */
  deshacer?: string | null;
  /** `piloto.historial_tabla`: sin decir o `null` = sin fila (apagado). */
  tabla?: string | null;
  /** `piloto.expediente`: sin decir o `null` = sin fila (activo). */
  expediente?: string | null;
};

function armarMundo(opciones: Opciones = {}) {
  const ajustes: Record<string, string | null> = {
    'piloto.historial_deshacer': opciones.deshacer === undefined ? 'activo' : opciones.deshacer,
    'piloto.historial_tabla': opciones.tabla ?? null,
    'piloto.expediente': opciones.expediente ?? null,
  };
  const registros: Record<'activity' | 'operationalProject' | 'vehicleAsset', Fila[]> = {
    activity: [
      { id: 5, companyId: 1, titulo: 'Instalar cámaras', prioridad: 'MEDIA', fechaInicio: new Date('2026-11-30T15:00:00.000Z'), fechaMaxima: new Date('2026-11-30T23:00:00.000Z'), fechaEntregaEsperada: new Date('2026-11-30T23:00:00.000Z'), periodoInicio: null, periodoFin: null, projectId: null, clientId: 20, estatus: 'Pendiente', responsableId: 3, creadoPorId: 3, assignees: [], deletedAt: null },
      { id: 6, companyId: 2, titulo: 'De otra empresa', prioridad: 'MEDIA', fechaMaxima: null, fechaEntregaEsperada: null, periodoInicio: null, periodoFin: null, projectId: null, clientId: null, estatus: 'Pendiente', responsableId: 3, creadoPorId: 3, assignees: [], deletedAt: null },
      { id: 7, companyId: 1, titulo: 'Otra actividad', prioridad: 'BAJA', fechaMaxima: null, fechaEntregaEsperada: null, periodoInicio: null, periodoFin: null, projectId: null, clientId: null, estatus: 'Pendiente', responsableId: 3, creadoPorId: 3, assignees: [], deletedAt: null },
    ],
    operationalProject: [
      { id: 40, companyId: 1, title: 'Bodega norte', startDate: new Date('2026-12-01T00:00:00.000Z'), endDate: new Date('2026-12-15T00:00:00.000Z'), actualEndDate: null, responsableId: 3, siteCount: 2, updatedAt: T0, deletedAt: null },
    ],
    vehicleAsset: [{ id: 50, companyId: 1, nombre: 'Hilux', placas: 'ABC-123', activo: true, assignedToId: null, updatedAt: T0 }],
  };

  let secuencia = 1000;
  let secuenciaTabla = 0;
  const ceder = () => new Promise<void>((r) => setImmediate(r));
  const persona = (id: number | null) => {
    const p = PERSONAS.find((x) => x.id === id);
    return p ? { id: p.id, nombre: p.nombre } : null;
  };
  const auditoria: Fila[] = [];
  const tabla: Fila[] = [];
  const toques = { tabla: 0 };

  const cumple = (f: Fila, where: Fila): boolean => {
    for (const [k, v] of Object.entries(where)) if (f[k] !== v) return false;
    return true;
  };
  const recientesPrimero = (filas: Fila[]) => [...filas].sort((a, b) => b['createdAt'].getTime() - a['createdAt'].getTime() || b['id'] - a['id']);

  const auditLog = {
    create: jest.fn(async ({ data }: Fila) => {
      await ceder();
      const fila = { id: ++secuencia, ...data, createdAt: data['createdAt'] ?? new Date() };
      auditoria.push(fila);
      return { ...fila, user: persona(fila['userId']) };
    }),
    findMany: jest.fn(async ({ where, take }: Fila) => {
      await ceder();
      return recientesPrimero(auditoria.filter((r) => cumple(r, where)))
        .slice(0, take)
        .map((f) => ({ ...f, user: persona(f['userId']) }));
    }),
    findFirst: jest.fn(async () => null),
  };
  const historialRegistro = {
    create: jest.fn(async ({ data }: Fila) => {
      await ceder();
      const fila = { id: ++secuenciaTabla, revierteId: null, campos: null, nota: null, motor: null, autorId: null, ...data, createdAt: data['createdAt'] ?? new Date() };
      tabla.push(fila);
      return { ...fila };
    }),
    findMany: jest.fn(async ({ where, take }: Fila) => {
      await ceder();
      return recientesPrimero(tabla.filter((r) => cumple(r, where))).slice(0, take);
    }),
    findFirst: jest.fn(async () => null),
  };

  /** Un delegado de Prisma sobre una lista de registros: entiende id, empresa y `deletedAt: null`; ignora `select`. */
  const delegado = (nombre: keyof typeof registros) => ({
    findFirst: jest.fn(async ({ where }: Fila) => {
      await ceder();
      const f = registros[nombre].find((r) => r['id'] === where['id'] && (where['companyId'] === undefined || r['companyId'] === where['companyId']) && (where['deletedAt'] !== null || !r['deletedAt']));
      return f ? { ...f } : null;
    }),
  });

  const principal: Fila = {
    systemSetting: {
      findFirst: jest.fn(async ({ where }: Fila) => {
        const valor = ajustes[where.key];
        return valor == null ? null : { value: valor };
      }),
    },
    auditLog,
    activity: delegado('activity'),
    operationalProject: {
      ...delegado('operationalProject'),
      findUnique: jest.fn(async ({ where }: Fila) => registros.operationalProject.find((r) => r['id'] === where['id']) ?? null),
    },
    vehicleAsset: delegado('vehicleAsset'),
    user: {
      findMany: jest.fn(async ({ where }: Fila = {}) => {
        if (!where) return PERSONAS.map((p) => ({ id: p.id, managerId: p.managerId }));
        return PERSONAS.filter((p) => where.id.in.includes(p.id) && (!where.companyMemberships || p.empresas.includes(where.companyMemberships.some.companyId))).map((p) => ({ id: p.id, nombre: p.nombre }));
      }),
    },
  };
  Object.defineProperty(principal, 'historialRegistro', {
    enumerable: false,
    get() {
      toques.tabla += 1;
      return historialRegistro;
    },
  });

  // Un candado de la base por clave: quien lo pide espera a que el anterior termine su transacción.
  const colas = new Map<string, Promise<void>>();
  const transacciones = { total: 0 };
  const candados: string[] = [];
  const prisma: Fila = Object.create(principal);
  prisma['$transaction'] = jest.fn(async (fn: (tx: Fila) => Promise<unknown>) => {
    transacciones.total += 1;
    const sueltas: Array<() => void> = [];
    const tx: Fila = Object.create(principal);
    tx['$executeRaw'] = async (_t: TemplateStringsArray, clave: string) => {
      candados.push(clave);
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
    } finally {
      sueltas.forEach((s) => s());
    }
  });

  const servicio = new ExpedienteService(prisma as never, undefined);

  const aplicar = (fila: Fila, valores: Fila) => {
    for (const [k, v] of Object.entries(valores)) {
      if (k === 'versionEsperada') continue;
      fila[k] = FECHAS.has(k) && v != null ? new Date(v as string) : v;
    }
  };
  const buscar = (nombre: keyof typeof registros, id: number, companyId: number) => registros[nombre].find((r) => r['id'] === id && r['companyId'] === companyId)!;

  // Los servicios de cada tipo: cambian la fila y anotan su cambio en el expediente, cada uno como el real.
  const actividades = {
    update: jest.fn(async (id: number, dto: Fila, actor: Fila | undefined, companyId: number) => {
      const fila = buscar('activity', id, companyId);
      const antes = { ...fila };
      aplicar(fila, dto);
      void servicio.registrar({ tipo: 'Activity', registroId: id, companyId, autorId: actor?.['id'] ?? null, antes, despues: { ...fila } });
      return fila;
    }),
  };
  const proyectos = {
    actualizar: jest.fn(async (id: number, dto: Fila, actor: Fila, companyId: number) => {
      const fila = buscar('operationalProject', id, companyId);
      const antes = { ...fila };
      aplicar(fila, dto);
      fila['updatedAt'] = new Date();
      // Como el real: contesta primero y anota después, sin esperar.
      void Promise.resolve()
        .then(() => ceder())
        .then(() => servicio.registrar({ tipo: 'OperationalProject', registroId: id, companyId, autorId: actor['id'], antes, despues: { ...fila } }));
      return fila;
    }),
  };
  const vehiculos = {
    updateAsset: jest.fn(async (id: number, data: Fila, companyId: number, actorId: number | null) => {
      const fila = buscar('vehicleAsset', id, companyId);
      const antes = { ...fila };
      aplicar(fila, data);
      fila['updatedAt'] = new Date();
      void servicio.registrar({ tipo: 'VehicleAsset', registroId: id, companyId, autorId: actorId, antes, despues: { ...fila } });
      return fila;
    }),
  };
  const modulos = {
    get: jest.fn((clase: unknown) => (clase === ActivitiesService ? actividades : clase === ProyectosProfesionalService ? proyectos : clase === VehiclesService ? vehiculos : null)),
  };

  const deshacer = new DeshacerHistorialService(prisma as never, servicio, modulos as never);

  /** Cambia un campo del registro y lo anota en el expediente, como una edición normal. */
  async function cambiar(tipo: string, registroId: number, campo: string, antes: unknown, despues: unknown, autor: number | null, extra: Fila = {}) {
    const lista = registros[({ Activity: 'activity', OperationalProject: 'operationalProject', VehicleAsset: 'vehicleAsset' } as const)[tipo as 'Activity']];
    const fila = lista.find((r) => r['id'] === registroId)!;
    const antesTodo = { ...fila, [campo]: antes };
    fila[campo] = despues;
    await servicio.registrar({ tipo, registroId, companyId: fila['companyId'], autorId: autor, antes: antesTodo, despues: { ...fila }, ...extra });
  }
  const historial = async (tipo = 'Activity', id = 5) => (await servicio.historial(tipo, id, 1, 100)).entradas;
  const contrato = async (user: Fila, tipo = 'Activity', id = 5) => (await servicio.consultar(tipo, id, 1, user as never, 100, new Date())).entradas as any[];
  const pedir = (p: Partial<PeticionDeshacerEntrada> & { entradaId: number; user: Fila }) =>
    deshacer.deshacer({ tipo: 'Activity', registroId: 5, companyId: 1, ...p, user: p.user as never });
  const filasExp = () => auditoria.filter((r) => r['action'] === 'EXP');

  return { ajustes, registros, auditoria, tabla, toques, auditLog, historialRegistro, principal, prisma, transacciones, candados, servicio, deshacer, actividades, proyectos, vehiculos, modulos, cambiar, historial, contrato, pedir, filasExp };
}

type Mundo = ReturnType<typeof armarMundo>;

/** Una edición de Ana al título (de `A` a `B`), a las T0, lista para deshacer. Devuelve el id visible de esa entrada. */
async function conCambioDeAna(m: Mundo): Promise<number> {
  alSegundo(0);
  await m.cambiar('Activity', 5, 'titulo', 'Instalar cámaras', 'Instalar cámaras nuevas', 3);
  return (await m.historial())[0]!.id;
}

const noEscribio = (m: Mundo) => {
  expect(m.actividades.update).not.toHaveBeenCalled();
  expect(m.proyectos.actualizar).not.toHaveBeenCalled();
  expect(m.vehiculos.updateAsset).not.toHaveBeenCalled();
};

beforeEach(() => {
  jest.useFakeTimers({
    now: T0,
    doNotFake: ['setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'nextTick', 'queueMicrotask', 'hrtime', 'performance'],
  });
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('el interruptor piloto.historial_deshacer', () => {
  it.each([[null], ['apagado'], ['un valor que no se entiende']])('apagado (fila: %p): 404 y NADA se toca: ni el historial, ni la tabla, ni un servicio', async (valor) => {
    const m = armarMundo({ deshacer: valor });
    const id = await conCambioDeAna(m);
    m.auditLog.findMany.mockClear();
    m.auditLog.create.mockClear();
    const filasAntes = m.auditoria.length;

    await expect(m.pedir({ entradaId: id, user: ana })).rejects.toBeInstanceOf(NotFoundException);

    noEscribio(m);
    expect(m.auditLog.findMany).not.toHaveBeenCalled();
    expect(m.auditLog.create).not.toHaveBeenCalled();
    expect(m.prisma['$transaction']).not.toHaveBeenCalled();
    expect(m.principal['user'].findMany).not.toHaveBeenCalled();
    expect(m.toques.tabla).toBe(0);
    expect(m.registros.activity[0]!['titulo']).toBe('Instalar cámaras nuevas');
    expect(m.auditoria).toHaveLength(filasAntes);
  });

  it('observar: revisa todo, contesta 409 claro y no escribe ni un renglón', async () => {
    const m = armarMundo({ deshacer: 'observar' });
    const id = await conCambioDeAna(m);
    alSegundo(10);
    const filasAntes = m.auditoria.length;

    const error = await m.pedir({ entradaId: id, user: ana }).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ code: 'DESHACER_EN_OBSERVAR', message: expect.stringContaining('en prueba') });
    noEscribio(m);
    expect(m.auditoria).toHaveLength(filasAntes);
    expect(m.transacciones.total).toBe(0);
    expect(m.registros.activity[0]!['titulo']).toBe('Instalar cámaras nuevas');
  });

  it('observar también aplica las reglas: un cambio que no se puede deshacer da su error de siempre, no el de observar', async () => {
    const m = armarMundo({ deshacer: 'observar' });
    await m.cambiar('Activity', 5, 'estatus', 'Pendiente', 'En Proceso', 3);
    const id = (await m.historial())[0]!.id;
    await expect(m.pedir({ entradaId: id, user: ana })).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('sin el interruptor todo es igual que hoy', () => {
  it('el expediente anota igual que siempre: ninguna llave nueva en la fila ni en el contrato', async () => {
    const m = armarMundo({ deshacer: null });
    await conCambioDeAna(m);

    expect(m.filasExp()).toHaveLength(1);
    expect(m.filasExp()[0]!['changes']).toEqual({ v: 1, clase: 'cambio', origen: 'web', campos: { titulo: { antes: 'Instalar cámaras', despues: 'Instalar cámaras nuevas' } } });
    expect(m.filasExp()[0]!['changes']).not.toHaveProperty('revierteId');

    const entradas = await m.contrato(ana);
    expect(entradas).toHaveLength(1);
    expect(Object.keys(entradas[0]).sort()).toEqual(['at', 'autor', 'campos', 'clase', 'id', 'motor', 'nota', 'origen', 'titulo']);
    expect(entradas[0].titulo).toBe('cambió el título');
  });

  it('en la tabla tampoco: la fila nueva no lleva revierteId', async () => {
    const m = armarMundo({ deshacer: null, tabla: 'activo' });
    await conCambioDeAna(m);
    expect(m.historialRegistro.create).toHaveBeenCalledTimes(1);
    expect(m.historialRegistro.create.mock.calls[0]![0].data).not.toHaveProperty('revierteId');
    const entradas = await m.contrato(ana);
    expect(Object.keys(entradas[0]).sort()).toEqual(['at', 'autor', 'campos', 'clase', 'id', 'motor', 'nota', 'origen', 'titulo']);
  });

  it('una edición normal dentro de otro «deshacer» (otro registro) tampoco recibe el vínculo', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    // Mientras se deshace la actividad 5, ese mismo camino de edición anota también un cambio de la actividad 7.
    m.actividades.update.mockImplementationOnce(async (idAct: number, dto: Fila, actor: Fila | undefined, companyId: number) => {
      const fila = m.registros.activity.find((r) => r['id'] === idAct)!;
      const antes = { ...fila };
      Object.assign(fila, dto);
      const otra = m.registros.activity.find((r) => r['id'] === 7)!;
      const antesOtra = { ...otra };
      otra['prioridad'] = 'ALTA';
      void m.servicio.registrar({ tipo: 'Activity', registroId: 7, companyId, autorId: 3, antes: antesOtra, despues: { ...otra } });
      void m.servicio.registrar({ tipo: 'Activity', registroId: idAct, companyId, autorId: actor?.['id'], antes, despues: { ...fila } });
      return fila;
    });
    alSegundo(10);
    await m.pedir({ entradaId: id, user: ana });

    const deLa7 = (await m.historial('Activity', 7))[0]!;
    expect(deLa7).not.toHaveProperty('revierteId');
    const deLa5 = (await m.historial())[0]!;
    expect(deLa5).toMatchObject({ revierteId: id });
  });
});

describe('deshacer con el Historial en audit_logs (piloto.historial_tabla apagado)', () => {
  it('Ana deshace su cambio dentro del plazo: el servicio de la actividad lo hace, y queda una entrada que lo dice', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(10);

    const r = await m.pedir({ entradaId: id, user: ana, motivo: 'Me equivoqué' });

    expect(r).toMatchObject({ ok: true, entradaId: id, yaDeshecha: false, campos: ['titulo'], como: 'a_tiempo' });
    expect(typeof r.deshechaPorId).toBe('number');
    // Por el camino de la pantalla: el servicio de la actividad, con el dto de un solo campo y quien lo hace.
    expect(m.actividades.update).toHaveBeenCalledTimes(1);
    expect(m.actividades.update).toHaveBeenCalledWith(5, { titulo: 'Instalar cámaras' }, expect.objectContaining({ id: 3 }), 1);
    expect(m.registros.activity[0]!['titulo']).toBe('Instalar cámaras');

    // UNA entrada nueva (la del servicio de la actividad), con el vínculo y el motivo.
    expect(m.filasExp()).toHaveLength(2);
    const nueva = m.filasExp()[1]!;
    expect(nueva['id']).toBe(r.deshechaPorId);
    expect(nueva['userId']).toBe(3);
    expect(nueva['changes']).toEqual({
      v: 1,
      clase: 'cambio',
      origen: 'web',
      campos: { titulo: { antes: 'Instalar cámaras nuevas', despues: 'Instalar cámaras' } },
      nota: 'Me equivoqué',
      revierteId: id,
    });

    const entradas = await m.contrato(ana);
    expect(entradas[0]).toMatchObject({ id: r.deshechaPorId, deshaceId: id, titulo: 'deshizo un cambio', nota: 'Me equivoqué' });
    expect(entradas[0]).not.toHaveProperty('deshechaPorId');
    expect(entradas[1]).toMatchObject({ id, deshechaPorId: r.deshechaPorId, titulo: 'cambió el título' });
    expect(entradas[1]).not.toHaveProperty('deshaceId');
  });

  it('sin motivo la entrada no lleva nota', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(10);
    await m.pedir({ entradaId: id, user: ana });
    expect(m.filasExp()[1]!['changes']).not.toHaveProperty('nota');
  });

  it('el id que llega es el de la bitácora: uno del otro lado (más de mil millones) no existe aquí', async () => {
    const m = armarMundo();
    await conCambioDeAna(m);
    alSegundo(10);
    await expect(m.pedir({ entradaId: DESPLAZAMIENTO_ID_TABLA + 1, user: ana })).rejects.toBeInstanceOf(NotFoundException);
    noEscribio(m);
  });
});

describe('deshacer con el Historial en su tabla', () => {
  it('ACTIVO: lee y escribe la tabla; el vínculo va en la columna revierteId (sin desplazamiento) y el contrato lo muestra con ids visibles', async () => {
    const m = armarMundo({ tabla: 'activo' });
    const id = await conCambioDeAna(m);
    expect(id).toBe(DESPLAZAMIENTO_ID_TABLA + 1);
    alSegundo(10);

    const r = await m.pedir({ entradaId: id, user: ana, motivo: 'Fue sin querer' });

    expect(r).toMatchObject({ ok: true, yaDeshecha: false, como: 'a_tiempo', deshechaPorId: DESPLAZAMIENTO_ID_TABLA + 2 });
    expect(m.auditoria).toHaveLength(0);
    expect(m.tabla).toHaveLength(2);
    expect(m.tabla[1]).toMatchObject({ id: 2, revierteId: 1, autorId: 3, clase: 'cambio', nota: 'Fue sin querer', campos: { titulo: { antes: 'Instalar cámaras nuevas', despues: 'Instalar cámaras' } } });
    const entradas = await m.contrato(ana);
    expect(entradas[0]).toMatchObject({ id: DESPLAZAMIENTO_ID_TABLA + 2, deshaceId: DESPLAZAMIENTO_ID_TABLA + 1, titulo: 'deshizo un cambio' });
    expect(entradas[1]).toMatchObject({ id: DESPLAZAMIENTO_ID_TABLA + 1, deshechaPorId: DESPLAZAMIENTO_ID_TABLA + 2 });
  });

  it('ACTIVO: un id de la bitácora (el de antes del cambio de lado) ya no es de este lado: 404 sin tocar nada', async () => {
    const m = armarMundo({ tabla: 'activo' });
    await conCambioDeAna(m);
    alSegundo(10);
    await expect(m.pedir({ entradaId: 1001, user: ana })).rejects.toBeInstanceOf(NotFoundException);
    noEscribio(m);
  });

  it('ACTIVO: lo ya deshecho se reconoce también aquí (idempotente) y la tabla no recibe otra fila', async () => {
    const m = armarMundo({ tabla: 'activo' });
    const id = await conCambioDeAna(m);
    alSegundo(10);
    const primera = await m.pedir({ entradaId: id, user: ana });
    const segunda = await m.pedir({ entradaId: id, user: ana });
    expect(segunda).toMatchObject({ yaDeshecha: true, deshechaPorId: primera.deshechaPorId, como: null });
    expect(m.actividades.update).toHaveBeenCalledTimes(1);
    expect(m.tabla).toHaveLength(2);
  });

  it('OBSERVAR: se lee de audit_logs; el vínculo queda en la bitácora y el espejo de la tabla no lo lleva (solo sirve para comparar)', async () => {
    const m = armarMundo({ tabla: 'observar' });
    const id = await conCambioDeAna(m);
    alSegundo(10);

    const r = await m.pedir({ entradaId: id, user: ana });

    expect(r.deshechaPorId).toBe(m.filasExp()[1]!['id']);
    expect(m.filasExp()[1]!['changes']).toMatchObject({ revierteId: id });
    expect(m.tabla).toHaveLength(2);
    expect(m.tabla[1]!['revierteId']).toBeNull();
    const entradas = await m.contrato(ana);
    expect(entradas[0]).toMatchObject({ deshaceId: id });
  });

  it('si la tabla no responde en ACTIVO, se deshace por audit_logs sin que la persona note nada', async () => {
    const m = armarMundo({ tabla: 'activo' });
    m.historialRegistro.findMany.mockRejectedValue(Object.assign(new Error('no existe'), { code: 'P2021' }));
    m.historialRegistro.create.mockRejectedValue(Object.assign(new Error('no existe'), { code: 'P2021' }));
    // La entrada vive en la bitácora (la tabla no existe todavía): el historial cae a `audit_logs` y el id es el de allá.
    alSegundo(0);
    await m.cambiar('Activity', 5, 'titulo', 'Instalar cámaras', 'Instalar cámaras nuevas', 3);
    const id = (await m.historial())[0]!.id;
    expect(id).toBeLessThan(DESPLAZAMIENTO_ID_TABLA);
    alSegundo(10);

    const r = await m.pedir({ entradaId: id, user: ana });
    expect(r.ok).toBe(true);
    expect(m.registros.activity[0]!['titulo']).toBe('Instalar cámaras');
    expect(m.filasExp()[1]!['changes']).toMatchObject({ revierteId: id });
  });
});

describe('(a) solo tipos y campos de la lista blanca', () => {
  it.each(['Cotizacion', 'ServiceClient', 'Viatico', 'Expense', 'EmployeePayment', 'User'])('el tipo %s no se puede deshacer (422) y ni se lee su historial', async (tipo) => {
    const m = armarMundo();
    const lecturas = m.auditLog.findMany.mock.calls.length;
    await expect(m.pedir({ tipo, registroId: 5, entradaId: 1001, user: plataforma })).rejects.toBeInstanceOf(UnprocessableEntityException);
    noEscribio(m);
    expect(m.auditLog.findMany.mock.calls.length).toBe(lecturas);
  });

  it('un tipo que no existe es un 400, como en el Historial', async () => {
    const m = armarMundo();
    await expect(m.pedir({ tipo: 'cosas', entradaId: 1, user: ana })).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    ['estatus', 'Pendiente', 'En Proceso'],
    ['responsableId', 3, 4],
    ['tiempoEstimadoMin', 60, 90],
    ['complejidad', 'BASICA', 'COMPLEJA'],
  ])('de la actividad, «%s» no se devuelve desde aquí', async (campo, antes, despues) => {
    const m = armarMundo();
    await m.cambiar('Activity', 5, campo, antes, despues, 3);
    const id = (await m.historial())[0]!.id;
    alSegundo(1);
    const error = await m.pedir({ entradaId: id, user: ana }).catch((e) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error.getResponse()).toMatchObject({ code: 'CAMPO_NO_DESHACIBLE' });
    noEscribio(m);
  });

  it('una entrada que cambió un campo permitido y uno prohibido no se deshace a medias', async () => {
    const m = armarMundo();
    const fila = m.registros.activity[0]!;
    const antes = { ...fila };
    fila['titulo'] = 'Otro título';
    fila['estatus'] = 'En Proceso';
    await m.servicio.registrar({ tipo: 'Activity', registroId: 5, companyId: 1, autorId: 3, antes, despues: { ...fila } });
    const id = (await m.historial())[0]!.id;
    expect((await m.historial())[0]!.campos).toHaveLength(2);
    alSegundo(1);
    await expect(m.pedir({ entradaId: id, user: ana })).rejects.toBeInstanceOf(UnprocessableEntityException);
    noEscribio(m);
    expect(fila['titulo']).toBe('Otro título');
  });
});

describe('(b) solo si el valor de hoy sigue siendo el «después»', () => {
  it('si Luis lo cambió después: 409 con su nombre y no se escribe', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(5);
    await m.cambiar('Activity', 5, 'titulo', 'Instalar cámaras nuevas', 'Instalar cámaras y cableado', 2);
    alSegundo(10);

    const error = await m.pedir({ entradaId: id, user: ana }).catch((e) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toEqual({
      message: 'Ya cambió después: no se puede deshacer este cambio sin pisar el de Luis García.',
      code: 'YA_CAMBIO_DESPUES',
    });
    noEscribio(m);
    expect(m.registros.activity[0]!['titulo']).toBe('Instalar cámaras y cableado');
  });

  it('si cambió por un camino que el Historial no vio: «otra persona»', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    m.registros.activity[0]!['titulo'] = 'Cambiado por otro lado';
    alSegundo(10);
    const error = await m.pedir({ entradaId: id, user: ana }).catch((e) => e);
    expect(error.getResponse()).toMatchObject({ message: 'Ya cambió después: no se puede deshacer este cambio sin pisar el de otra persona.' });
  });

  it('si lo cambió una regla sin autor: «Nexara»', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(5);
    await m.cambiar('Activity', 5, 'titulo', 'Instalar cámaras nuevas', 'Instalar cámaras (regla)', null, { origen: 'regla', motor: 'R7' });
    alSegundo(10);
    const error = await m.pedir({ entradaId: id, user: ana }).catch((e) => e);
    expect(error.getResponse()).toMatchObject({ message: 'Ya cambió después: no se puede deshacer este cambio sin pisar el de Nexara.' });
  });

  it('el registro desapareció (borrado): 404', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(10);
    m.registros.activity[0]!['deletedAt'] = new Date();
    await expect(m.pedir({ entradaId: id, user: ana })).rejects.toBeInstanceOf(NotFoundException);
    noEscribio(m);
  });
});

describe('(c) quién puede', () => {
  it('el propio autor, pasado su plazo: 410 como el «Deshacer» de 5 s', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(60);
    await expect(m.pedir({ entradaId: id, user: ana })).rejects.toBeInstanceOf(GoneException);
    noEscribio(m);
  });

  it('un compañero que no es su superior: 403', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(5);
    await expect(m.pedir({ entradaId: id, user: marco })).rejects.toBeInstanceOf(ForbiddenException);
    noEscribio(m);
  });

  it.each([
    ['su jefe directo, aunque haya pasado el plazo', luis],
    ['el jefe de su jefe', christian],
    ['la plataforma (autoridad máxima)', plataforma],
  ])('%s: puede', async (_quien, user) => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(3600);
    const r = await m.pedir({ entradaId: id, user });
    expect(r).toMatchObject({ ok: true, como: 'superior' });
    expect(m.actividades.update).toHaveBeenCalledWith(5, { titulo: 'Instalar cámaras' }, expect.objectContaining({ id: user.id }), 1);
  });

  it('el superior también cuenta dentro del plazo del autor: «superior», no «a tiempo»', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(3);
    expect(await m.pedir({ entradaId: id, user: luis })).toMatchObject({ como: 'superior' });
  });

  it('quien no podría editar la actividad hoy (sin su permiso de gestionar) no deshace aunque sea el autor: 403 sin leer el historial', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    m.auditLog.findMany.mockClear();
    alSegundo(5);
    await expect(m.pedir({ entradaId: id, user: sesion(3, [PERMISSIONS.ACTIVITIES_VIEW]) })).rejects.toBeInstanceOf(ForbiddenException);
    noEscribio(m);
    expect(m.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('un cambio de una regla o de la IA (sin autor) solo lo deshace la dirección', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('Activity', 5, 'prioridad', 'MEDIA', 'ALTA', null, { origen: 'regla', motor: 'R7' });
    const id = (await m.historial())[0]!.id;
    alSegundo(5);
    await expect(m.pedir({ entradaId: id, user: luis })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(m.pedir({ entradaId: id, user: christian })).rejects.toBeInstanceOf(ForbiddenException);
    noEscribio(m);
    expect(await m.pedir({ entradaId: id, user: plataforma })).toMatchObject({ ok: true, campos: ['prioridad'], como: 'superior' });
  });
});

describe('otra empresa y registros que no son de quien pregunta', () => {
  it('un registro de otra empresa: 404, sin leer su historial ni escribir', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('Activity', 6, 'titulo', 'De otra empresa', 'Cambiada', 3);
    const idOtra = (await m.servicio.historial('Activity', 6, 2, 10)).entradas[0]!.id;
    m.auditLog.findMany.mockClear();
    alSegundo(5);

    await expect(m.pedir({ registroId: 6, entradaId: idOtra, user: ana })).rejects.toBeInstanceOf(NotFoundException);
    await expect(m.pedir({ registroId: 6, entradaId: idOtra, user: plataforma })).rejects.toBeInstanceOf(NotFoundException);

    noEscribio(m);
    expect(m.auditLog.findMany).not.toHaveBeenCalled();
    expect(m.registros.activity[1]!['titulo']).toBe('Cambiada');
  });

  it('un registro que no existe: 404', async () => {
    const m = armarMundo();
    await expect(m.pedir({ registroId: 999, entradaId: 1001, user: plataforma })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('una entrada que es de OTRO registro de la misma empresa: 404 (cada historial es de su registro)', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('Activity', 7, 'prioridad', 'BAJA', 'ALTA', 3);
    const idDeLa7 = (await m.historial('Activity', 7))[0]!.id;
    alSegundo(5);
    await expect(m.pedir({ registroId: 5, entradaId: idDeLa7, user: ana })).rejects.toBeInstanceOf(NotFoundException);
    noEscribio(m);
  });

  it('una entrada que no existe: 404', async () => {
    const m = armarMundo();
    await conCambioDeAna(m);
    await expect(m.pedir({ entradaId: 424242, user: ana })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('(d) una entrada ya deshecha no se deshace dos veces', () => {
  it('el segundo intento contesta lo mismo y no escribe (ni siquiera pasado el plazo)', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(10);
    const primera = await m.pedir({ entradaId: id, user: ana });
    const filas = m.auditoria.length;

    alSegundo(120);
    const segunda = await m.pedir({ entradaId: id, user: ana });

    expect(segunda).toEqual({ ok: true, entradaId: id, yaDeshecha: true, deshechaPorId: primera.deshechaPorId, campos: ['titulo'], como: null });
    expect(m.actividades.update).toHaveBeenCalledTimes(1);
    expect(m.auditoria).toHaveLength(filas);
  });

  it('dos toques a la vez: se turnan con un candado por registro y solo uno escribe', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    alSegundo(10);

    const [a, b] = await Promise.all([m.pedir({ entradaId: id, user: ana }), m.pedir({ entradaId: id, user: ana })]);

    expect([a.yaDeshecha, b.yaDeshecha].sort()).toEqual([false, true]);
    expect(a.deshechaPorId).toBe(b.deshechaPorId);
    expect(m.actividades.update).toHaveBeenCalledTimes(1);
    expect(m.filasExp()).toHaveLength(2);
    expect(m.candados).toEqual(['exp-deshacer:1:Activity:5', 'exp-deshacer:1:Activity:5']);
  });

  it('el candado es por registro: dos registros distintos no se esperan', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('Activity', 5, 'titulo', 'Instalar cámaras', 'Instalar cámaras nuevas', 3);
    await m.cambiar('Activity', 7, 'prioridad', 'BAJA', 'ALTA', 3);
    const id5 = (await m.historial('Activity', 5))[0]!.id;
    const id7 = (await m.historial('Activity', 7))[0]!.id;
    alSegundo(10);
    await Promise.all([m.pedir({ registroId: 5, entradaId: id5, user: ana }), m.pedir({ registroId: 7, entradaId: id7, user: ana })]);
    expect(new Set(m.candados)).toEqual(new Set(['exp-deshacer:1:Activity:5', 'exp-deshacer:1:Activity:7']));
    expect(m.actividades.update).toHaveBeenCalledTimes(2);
  });
});

describe('(e) deshacer un «deshacer»', () => {
  it('se puede: es otro cambio. La entrada original vuelve a estar en pie y se puede deshacer otra vez', async () => {
    const m = armarMundo();
    const n = await conCambioDeAna(m);

    alSegundo(10);
    const primera = await m.pedir({ entradaId: n, user: ana });
    expect(m.registros.activity[0]!['titulo']).toBe('Instalar cámaras');

    // Luis (su jefe) deshace el «deshacer» de Ana: el título vuelve a ser el de la entrada original.
    alSegundo(100);
    const segunda = await m.pedir({ entradaId: primera.deshechaPorId!, user: luis });
    expect(segunda).toMatchObject({ ok: true, yaDeshecha: false, como: 'superior' });
    expect(m.registros.activity[0]!['titulo']).toBe('Instalar cámaras nuevas');
    expect(m.filasExp()[2]!['changes']).toMatchObject({ revierteId: primera.deshechaPorId });

    let entradas = await m.contrato(luis);
    expect(entradas[0]).toMatchObject({ deshaceId: primera.deshechaPorId });
    expect(entradas[1]).toMatchObject({ id: primera.deshechaPorId, deshaceId: n, deshechaPorId: segunda.deshechaPorId });
    // La original ya no figura como deshecha: lo que la deshizo fue deshecho.
    expect(entradas[2]).toMatchObject({ id: n });
    expect(entradas[2]).not.toHaveProperty('deshechaPorId');

    // Y se puede deshacer otra vez.
    alSegundo(200);
    const tercera = await m.pedir({ entradaId: n, user: luis });
    expect(tercera).toMatchObject({ ok: true, yaDeshecha: false });
    expect(m.registros.activity[0]!['titulo']).toBe('Instalar cámaras');
    entradas = await m.contrato(luis);
    expect(entradas.find((e) => e.id === n)).toMatchObject({ deshechaPorId: tercera.deshechaPorId });
  });

  it('mientras la original sigue deshecha, intentar deshacerla otra vez es idempotente', async () => {
    const m = armarMundo();
    const n = await conCambioDeAna(m);
    alSegundo(10);
    const primera = await m.pedir({ entradaId: n, user: ana });
    expect(await m.pedir({ entradaId: n, user: luis })).toMatchObject({ yaDeshecha: true, deshechaPorId: primera.deshechaPorId });
    expect(m.actividades.update).toHaveBeenCalledTimes(1);
  });
});

describe('(f) lo que no se deshace', () => {
  it.each([
    ['una nota', { clase: 'comentario' as const, nota: 'Llegan el lunes.' }],
    ['un alta', { clase: 'alta' as const }],
    ['un aviso del sistema', { clase: 'sistema' as const, nota: 'La regla R7 la reasignó', origen: 'regla' as const }],
  ])('%s: 422', async (_cual, extra) => {
    const m = armarMundo();
    alSegundo(0);
    await m.servicio.registrar({ tipo: 'Activity', registroId: 5, companyId: 1, autorId: 3, ...extra });
    const id = (await m.historial())[0]!.id;
    alSegundo(5);
    await expect(m.pedir({ entradaId: id, user: plataforma })).rejects.toBeInstanceOf(UnprocessableEntityException);
    noEscribio(m);
  });
});

describe('el Historial tiene que estar guardando', () => {
  it.each([['apagado'], ['observar']])('con piloto.expediente en %s: 409, porque el cambio deshecho no dejaría rastro', async (modo) => {
    const m = armarMundo({ expediente: modo });
    alSegundo(0);
    await m.servicio.registrar({ tipo: 'Activity', registroId: 5, companyId: 1, autorId: 3, antes: { titulo: 'A' }, despues: { titulo: 'B' } });
    const error = await m.pedir({ entradaId: 1001, user: plataforma }).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ code: 'HISTORIAL_APAGADO' });
    noEscribio(m);
  });

  it('con EXPEDIENTE=0 tampoco', async () => {
    const m = armarMundo();
    process.env['EXPEDIENTE'] = '0';
    const error = await m.pedir({ entradaId: 1001, user: plataforma }).catch((e) => e);
    expect(error.getResponse()).toMatchObject({ code: 'HISTORIAL_APAGADO' });
    noEscribio(m);
  });
});

describe('que el registro quede como estaba', () => {
  it('si el servicio ignora un campo (la fecha de entrega la manda el periodo), 409 y se dice cuál', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('Activity', 5, 'fechaMaxima', new Date('2026-11-30T23:00:00.000Z'), new Date('2026-12-05T23:00:00.000Z'), 3);
    const id = (await m.historial())[0]!.id;
    m.actividades.update.mockImplementationOnce(async () => m.registros.activity[0]!); // no hace nada ni anota nada
    m.deshacer.esperaAnotacionMs = 30;
    alSegundo(5);
    const error = await m.pedir({ entradaId: id, user: luis }).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ code: 'DESHACER_INCOMPLETO', message: expect.stringContaining('Entrega') });
  });

  it('las fechas de la actividad se devuelven como las guarda el Historial', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('Activity', 5, 'fechaEntregaEsperada', new Date('2026-11-30T23:00:00.000Z'), new Date('2026-12-05T23:00:00.000Z'), 3);
    const id = (await m.historial())[0]!.id;
    alSegundo(5);
    await m.pedir({ entradaId: id, user: luis });
    expect(m.actividades.update).toHaveBeenCalledWith(5, { fechaEntregaEsperada: '2026-11-30T23:00:00.000Z' }, expect.anything(), 1);
    expect(m.registros.activity[0]!['fechaEntregaEsperada']).toEqual(new Date('2026-11-30T23:00:00.000Z'));
  });

  it('si el servicio no anota nada a tiempo, igual se devuelve y se avisa: deshechaPorId es null', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    m.deshacer.esperaAnotacionMs = 30;
    m.actividades.update.mockImplementationOnce(async (_i: number, dto: Fila) => {
      Object.assign(m.registros.activity[0]!, dto); // sin anotar en el expediente
      return m.registros.activity[0]!;
    });
    alSegundo(10);
    const r = await m.pedir({ entradaId: id, user: ana });
    expect(r).toMatchObject({ ok: true, deshechaPorId: null });
    expect(m.registros.activity[0]!['titulo']).toBe('Instalar cámaras');
  });

  it('un error del servicio de edición sale tal cual y no deja nada anotado', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    m.actividades.update.mockRejectedValueOnce(new ForbiddenException('Solo un superior de quien la ejecuta puede cambiar el tiempo, la complejidad o la entrega.'));
    alSegundo(10);
    await expect(m.pedir({ entradaId: id, user: ana })).rejects.toThrow('Solo un superior');
    expect(m.filasExp()).toHaveLength(1);
  });

  it('si el servicio de ese tipo no está en el contenedor: 503 y no se escribe', async () => {
    const m = armarMundo();
    const id = await conCambioDeAna(m);
    m.modulos.get.mockReturnValue(null as never);
    alSegundo(10);
    await expect(m.pedir({ entradaId: id, user: ana })).rejects.toMatchObject({ status: 503 });
    expect(m.filasExp()).toHaveLength(1);
  });
});

describe('las fechas de la actividad y la regla de «un solo día»', () => {
  const D2_INICIO = new Date('2026-12-09T15:00:00.000Z');
  const D2_ENTREGA = new Date('2026-12-09T23:00:00.000Z');
  const D1_ENTREGA = new Date('2026-11-30T23:00:00.000Z');
  const PERIODO_VIEJO = new Date('2026-11-30T00:00:00.000Z');
  const PERIODO_NUEVO = new Date('2026-12-09T00:00:00.000Z');

  /** Luis movió la entrega a otro día: la edición real movió también el inicio (que el Historial no guarda). */
  async function movidaDeDia(m: Mundo) {
    const fila = m.registros.activity[0]!;
    fila['fechaInicio'] = D2_INICIO;
    alSegundo(0);
    await m.cambiar('Activity', 5, 'fechaMaxima', D1_ENTREGA, D2_ENTREGA, 2);
    fila['fechaEntregaEsperada'] = D2_ENTREGA;
    return (await m.historial())[0]!.id;
  }

  /** Luis movió el PERIODO de la actividad del 30-nov al 9-dic: el Historial lo guarda con la entrega, no con el inicio. */
  async function movidaDePeriodo(m: Mundo, entregaDeAntes: Date) {
    const fila = m.registros.activity[0]!;
    Object.assign(fila, { periodoInicio: PERIODO_NUEVO, periodoFin: PERIODO_NUEVO, fechaInicio: D2_INICIO, fechaMaxima: D2_ENTREGA, fechaEntregaEsperada: D2_ENTREGA });
    alSegundo(0);
    await m.servicio.registrar({
      tipo: 'Activity',
      registroId: 5,
      companyId: 1,
      autorId: 2,
      antes: { ...fila, periodoInicio: PERIODO_VIEJO, periodoFin: PERIODO_VIEJO, fechaMaxima: entregaDeAntes, fechaEntregaEsperada: entregaDeAntes },
      despues: { ...fila },
    });
    return (await m.historial())[0]!;
  }

  it('un cambio de DÍA sin periodo se rechaza ANTES de escribir, con un mensaje claro (422), y no se llama a la edición', async () => {
    const m = armarMundo();
    const id = await movidaDeDia(m);
    const filasAntes = m.filasExp().length;
    alSegundo(5);

    const error = await m.pedir({ entradaId: id, user: luis }).catch((e) => e);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error.getResponse()).toEqual({
      message: 'Ese cambio movió la actividad a otro día y el historial no guarda la hora de inicio de antes, así que no se puede devolver desde aquí. Cámbialo a mano.',
      code: 'DESHACER_CAMBIO_DE_DIA',
    });
    noEscribio(m);
    expect(m.filasExp()).toHaveLength(filasAntes);
    expect(m.registros.activity[0]!['fechaMaxima']).toEqual(D2_ENTREGA);
  });

  it('en OBSERVAR también: observar no promete lo que activo rechazaría (422, no el 409 de observar)', async () => {
    const m = armarMundo({ deshacer: 'observar' });
    const id = await movidaDeDia(m);
    alSegundo(5);
    const error = await m.pedir({ entradaId: id, user: luis }).catch((e) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error.getResponse()).toMatchObject({ code: 'DESHACER_CAMBIO_DE_DIA' });
  });

  it('«ya cambió después» sigue ganando: si la entrega cambió otra vez, 409 y no el mensaje del día', async () => {
    const m = armarMundo();
    const id = await movidaDeDia(m);
    m.registros.activity[0]!['fechaMaxima'] = new Date('2026-12-10T23:00:00.000Z');
    alSegundo(5);
    await expect(m.pedir({ entradaId: id, user: luis })).rejects.toMatchObject({ status: 409 });
  });

  it('un cambio de HORA dentro del mismo día sí se devuelve (el inicio de hoy cae en el día de antes)', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('Activity', 5, 'fechaMaxima', D1_ENTREGA, new Date('2026-11-30T21:00:00.000Z'), 2);
    const id = (await m.historial())[0]!.id;
    alSegundo(5);

    const r = await m.pedir({ entradaId: id, user: luis });

    expect(r).toMatchObject({ ok: true, campos: ['fechaMaxima'] });
    expect(m.actividades.update).toHaveBeenCalledWith(5, { fechaMaxima: '2026-11-30T23:00:00.000Z' }, expect.anything(), 1);
    expect(m.registros.activity[0]!['fechaMaxima']).toEqual(D1_ENTREGA);
  });

  it('un cambio de PERIODO se devuelve mandando SOLO el periodo; el servicio acomoda la entrega y el inicio', async () => {
    const m = armarMundo();
    const fila = m.registros.activity[0]!;
    const entrada = await movidaDePeriodo(m, D1_ENTREGA);
    expect(entrada.campos.map((c) => c.campo).sort()).toEqual(['fechaEntregaEsperada', 'fechaMaxima', 'periodoFin', 'periodoInicio']);
    // El servicio real recalcula la entrega y el inicio desde el periodo que recibe.
    m.actividades.update.mockImplementationOnce(async (id: number, dto: Fila, actor: Fila | undefined, companyId: number) => {
      expect(Object.keys(dto).sort()).toEqual(['periodoFin', 'periodoInicio']);
      const antes = { ...fila };
      Object.assign(fila, {
        periodoInicio: new Date(dto['periodoInicio']),
        periodoFin: new Date(dto['periodoFin']),
        fechaInicio: new Date('2026-11-30T15:00:00.000Z'),
        fechaMaxima: D1_ENTREGA,
        fechaEntregaEsperada: D1_ENTREGA,
      });
      // Como el servicio real, anota su cambio en el expediente.
      void m.servicio.registrar({ tipo: 'Activity', registroId: id, companyId, autorId: actor?.['id'] ?? null, antes, despues: { ...fila } });
      return fila;
    });
    alSegundo(5);

    const r = await m.pedir({ entradaId: entrada.id, user: luis });

    expect(r).toMatchObject({ ok: true });
    expect(r.campos.sort()).toEqual(['fechaEntregaEsperada', 'fechaMaxima', 'periodoFin', 'periodoInicio']);
    expect(fila['fechaMaxima']).toEqual(D1_ENTREGA);
    expect(fila['periodoInicio']).toEqual(PERIODO_VIEJO);
  });

  it('si el periodo se devuelve pero el servicio no deja la entrega como estaba, se dice cuál (409, no se da por buena)', async () => {
    const m = armarMundo();
    const fila = m.registros.activity[0]!;
    const entrada = await movidaDePeriodo(m, new Date('2026-11-30T22:00:00.000Z'));
    // El servicio acomoda la entrega al fin del día (23:00Z), no a las 22:00Z que tenía antes.
    m.actividades.update.mockImplementationOnce(async () => {
      Object.assign(fila, { periodoInicio: PERIODO_VIEJO, periodoFin: PERIODO_VIEJO, fechaMaxima: D1_ENTREGA, fechaEntregaEsperada: D1_ENTREGA });
      return fila;
    });
    m.deshacer.esperaAnotacionMs = 30;
    alSegundo(5);
    const error = await m.pedir({ entradaId: entrada.id, user: luis }).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ code: 'DESHACER_INCOMPLETO' });
  });

  it('si la edición real rechaza «días distintos» aunque la revisión previa pasó (cambió entre una cosa y otra), sale el mismo mensaje claro', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('Activity', 5, 'fechaMaxima', D1_ENTREGA, new Date('2026-11-30T21:00:00.000Z'), 2);
    const id = (await m.historial())[0]!.id;
    m.actividades.update.mockRejectedValueOnce(
      new UnprocessableEntityException({ message: 'El inicio y la hora de entrega caen en días distintos. Pon los dos en el mismo día.', code: 'ACTIVIDAD_DIAS_DISTINTOS' }),
    );
    alSegundo(5);
    const error = await m.pedir({ entradaId: id, user: luis }).catch((e) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error.getResponse()).toMatchObject({ code: 'DESHACER_CAMBIO_DE_DIA', message: expect.stringContaining('no se puede devolver desde aquí') });
    expect(error.getResponse().message).not.toMatch(/mismo día/);
  });

  it('cualquier otro rechazo de la edición sale tal cual (por ejemplo, el periodo de varios días)', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('Activity', 5, 'fechaMaxima', D1_ENTREGA, new Date('2026-11-30T21:00:00.000Z'), 2);
    const id = (await m.historial())[0]!.id;
    const original = new UnprocessableEntityException({ message: 'Esta actividad abarca varios días y cada actividad es de un solo día. Crea una actividad por cada día.', code: 'ACTIVIDAD_VARIOS_DIAS' });
    m.actividades.update.mockRejectedValueOnce(original);
    alSegundo(5);
    await expect(m.pedir({ entradaId: id, user: luis })).rejects.toBe(original);
  });

  it('el proyecto no pasa por esta revisión: sus fechas se devuelven como siempre', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('OperationalProject', 40, 'endDate', new Date('2026-12-15T00:00:00.000Z'), new Date('2026-12-30T00:00:00.000Z'), 3);
    const id = (await m.historial('OperationalProject', 40))[0]!.id;
    alSegundo(5);
    const r = await m.pedir({ tipo: 'OperationalProject', registroId: 40, entradaId: id, user: sesion(3, [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ACCESS]) });
    expect(r.ok).toBe(true);
  });
});

describe('proyecto y vehículo, por su propio camino de edición', () => {
  const permisosProyecto = [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ACCESS];
  const permisosVehiculo = [PERMISSIONS.VEHICLES_VIEW, PERMISSIONS.VEHICLES_INVENTORY];

  it('proyecto: el servicio anota DESPUÉS de contestar y aun así la entrada nueva lleva el vínculo y se espera', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('OperationalProject', 40, 'title', 'Bodega norte', 'Bodega norte (nueva)', 3);
    const id = (await m.historial('OperationalProject', 40))[0]!.id;
    alSegundo(5);

    const r = await m.pedir({ tipo: 'OperationalProject', registroId: 40, entradaId: id, user: sesion(3, permisosProyecto), motivo: 'Nombre equivocado' });

    expect(r).toMatchObject({ ok: true, campos: ['title'], como: 'a_tiempo' });
    expect(typeof r.deshechaPorId).toBe('number');
    // Con la versión que se leyó (edición simultánea) y el actor que arma el controlador.
    expect(m.proyectos.actualizar).toHaveBeenCalledWith(
      40,
      { title: 'Bodega norte', versionEsperada: T0.toISOString() },
      expect.objectContaining({ id: 3, isSuperAdmin: false, permissions: permisosProyecto }),
      1,
    );
    expect(m.registros.operationalProject[0]!['title']).toBe('Bodega norte');
    const nueva = (await m.historial('OperationalProject', 40))[0]!;
    expect(nueva).toMatchObject({ id: r.deshechaPorId, revierteId: id, nota: 'Nombre equivocado' });
  });

  it('proyecto: el presupuesto (dinero) no se devuelve desde aquí', async () => {
    const m = armarMundo();
    await m.cambiar('OperationalProject', 40, 'budgetAmount', 1000, 2000, 3);
    const id = (await m.historial('OperationalProject', 40))[0]!.id;
    alSegundo(5);
    await expect(m.pedir({ tipo: 'OperationalProject', registroId: 40, entradaId: id, user: plataforma })).rejects.toBeInstanceOf(UnprocessableEntityException);
    noEscribio(m);
  });

  it('proyecto: quien lo lleva deshace su cambio aunque no administre actividades', async () => {
    const m = armarMundo();
    await m.cambiar('OperationalProject', 40, 'title', 'Bodega norte', 'Bodega norte (nueva)', 3);
    const id = (await m.historial('OperationalProject', 40))[0]!.id;
    alSegundo(5);
    await m.pedir({ tipo: 'OperationalProject', registroId: 40, entradaId: id, user: sesion(3, [PERMISSIONS.CONSOLE_ACCESS]) });
    expect(m.registros.operationalProject[0]!['title']).toBe('Bodega norte');
  });

  it('proyecto: sin llevarlo ni administrar actividades, 403', async () => {
    const m = armarMundo();
    m.registros.operationalProject[0]!['responsableId'] = 4;
    await m.cambiar('OperationalProject', 40, 'title', 'Bodega norte', 'Bodega norte (nueva)', 3);
    const id = (await m.historial('OperationalProject', 40))[0]!.id;
    alSegundo(5);
    await expect(m.pedir({ tipo: 'OperationalProject', registroId: 40, entradaId: id, user: sesion(3, [PERMISSIONS.CONSOLE_ACCESS]) })).rejects.toBeInstanceOf(ForbiddenException);
    noEscribio(m);
  });

  it('vehículo: updateAsset con solo el campo de la entrada, la versión y quién lo hace', async () => {
    const m = armarMundo();
    alSegundo(0);
    await m.cambiar('VehicleAsset', 50, 'placas', 'ABC-123', 'XYZ-999', 3);
    const id = (await m.historial('VehicleAsset', 50))[0]!.id;
    alSegundo(5);

    const r = await m.pedir({ tipo: 'VehicleAsset', registroId: 50, entradaId: id, user: sesion(3, permisosVehiculo) });

    expect(r).toMatchObject({ ok: true, campos: ['placas'] });
    expect(m.vehiculos.updateAsset).toHaveBeenCalledWith(50, { placas: 'ABC-123', versionEsperada: T0.toISOString() }, 1, 3);
    expect(m.registros.vehicleAsset[0]!['placas']).toBe('ABC-123');
    expect((await m.historial('VehicleAsset', 50))[0]).toMatchObject({ id: r.deshechaPorId, revierteId: id });
  });

  it('vehículo: el estado de la unidad (lo mueven la salida y la devolución) no se devuelve desde aquí', async () => {
    const m = armarMundo();
    await m.cambiar('VehicleAsset', 50, 'estatus', 'Disponible', 'En uso', 3);
    const id = (await m.historial('VehicleAsset', 50))[0]!.id;
    alSegundo(5);
    await expect(m.pedir({ tipo: 'VehicleAsset', registroId: 50, entradaId: id, user: plataforma })).rejects.toBeInstanceOf(UnprocessableEntityException);
    noEscribio(m);
  });

  it('vehículo: con el Historial en su tabla también', async () => {
    const m = armarMundo({ tabla: 'activo' });
    await m.cambiar('VehicleAsset', 50, 'activo', true, false, 3);
    const id = (await m.historial('VehicleAsset', 50))[0]!.id;
    alSegundo(5);
    const r = await m.pedir({ tipo: 'VehicleAsset', registroId: 50, entradaId: id, user: sesion(3, permisosVehiculo) });
    expect(r.ok).toBe(true);
    expect(m.registros.vehicleAsset[0]!['activo']).toBe(true);
    expect(m.tabla.at(-1)).toMatchObject({ tipo: 'VehicleAsset', registroId: 50, revierteId: 1 });
  });
});
