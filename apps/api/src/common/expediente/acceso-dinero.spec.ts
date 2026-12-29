import 'reflect-metadata';
import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { ExpensesController } from '../../expenses/expenses.controller';
import { ServiceClientsController } from '../../service-clients/service-clients.controller';
import { ViaticosController } from '../../viaticos/viaticos.controller';
import { PERMISSIONS } from '../permissions';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { checkUrlAccess } from '../rbac/url-matrix';
import { TIPOS_REGISTRO } from '../registros/tipos-registro';
import { fijarCompartimentada } from '../visibilidad/visibilidad';
import {
  CLAVE_ACCESO_DETALLE_DINERO,
  REGLAS_DE_DETALLE,
  REGLAS_DE_DETALLE_DINERO,
  decidirAcceso,
  puedeAbrirElDetalle,
  puedeVerDetalleViatico,
} from './acceso-registro';
import { ExpedienteService } from './expediente.service';

type Fila = Record<string, any>;

/**
 * Los tres tipos que el historial ensancha: cliente (ya tenía regla de detalle), viático y gasto (rojos: hasta hoy,
 * solo administradores). Esta prueba fija quién ve el historial de cada uno, con el interruptor del acceso por detalle
 * en cada posición, y demuestra que sin la regla activa todo responde igual que antes.
 */

const EMPRESA = 1;
const OTRA_EMPRESA = 2;

/** Una base de mentira con lo justo: registros de dos empresas, el interruptor y `audit_logs`. */
function armarBase(opciones: { modo?: string | null } = {}) {
  const registros: Record<string, Fila[]> = {
    serviceClient: [{ id: 5, companyId: EMPRESA }, { id: 6, companyId: OTRA_EMPRESA }],
    viatico: [
      // Del técnico 30 (departamento 4, sin acceso a consola).
      { id: 5, companyId: EMPRESA, usuarioId: 30, User: { departmentId: 4, role: { accesoConsoleAdmin: false } } },
      // De una jefa de otro departamento que sí es administradora de consola.
      { id: 6, companyId: EMPRESA, usuarioId: 31, User: { departmentId: 4, role: { accesoConsoleAdmin: true } } },
      // De un técnico del departamento 9.
      { id: 7, companyId: EMPRESA, usuarioId: 32, User: { departmentId: 9, role: { accesoConsoleAdmin: false } } },
      // De otra empresa.
      { id: 8, companyId: OTRA_EMPRESA, usuarioId: 33, User: { departmentId: 4, role: { accesoConsoleAdmin: false } } },
      // Borrado.
      { id: 9, companyId: EMPRESA, usuarioId: 30, deletedAt: new Date('2026-11-01T00:00:00Z'), User: { departmentId: 4, role: { accesoConsoleAdmin: false } } },
    ],
    expense: [{ id: 5, companyId: EMPRESA, usuarioId: 30 }, { id: 8, companyId: OTRA_EMPRESA, usuarioId: 33 }],
    employeePayment: [{ id: 5, companyId: EMPRESA }],
    user: [
      { id: 3, nombre: 'Rubén Ortega', companyIds: [EMPRESA] },
      { id: 8, nombre: 'Luis García', companyIds: [EMPRESA] },
    ],
  };
  const coincide = (f: Fila, where: Fila): boolean =>
    (where['id'] === undefined || (typeof where['id'] === 'object' ? where['id'].in.includes(f['id']) : f['id'] === where['id'])) &&
    (where['companyId'] === undefined || f['companyId'] === where['companyId']) &&
    (where['companyMemberships'] === undefined || (f['companyIds'] ?? []).includes(where['companyMemberships'].some.companyId)) &&
    (where['deletedAt'] !== null || !f['deletedAt']);
  const delegado = (nombre: string) => ({
    findFirst: jest.fn(async ({ where }: Fila) => registros[nombre]!.find((f) => coincide(f, where)) ?? null),
    findMany: jest.fn(async ({ where }: Fila) => registros[nombre]!.filter((f) => coincide(f, where))),
  });

  const auditoria: Fila[] = [];
  let secuencia = 1000;
  const persona = (id: number | null) => {
    const p = registros['user']!.find((u) => u['id'] === id);
    return p ? { id: p['id'], nombre: p['nombre'] } : null;
  };
  const sembrar = (id: number, at: string, entityType: string, entityId: number, changes: Fila) =>
    auditoria.push({ id, createdAt: new Date(at), entityType, entityId, action: 'EXP', source: 'expediente', companyId: EMPRESA, userId: 8, changes });
  const AHORA = new Date('2026-11-29T23:00:00.000Z');
  const auditLog = {
    create: jest.fn(async ({ data }: Fila) => {
      const fila = { id: ++secuencia, createdAt: AHORA, ...data };
      auditoria.push(fila);
      return { ...fila, user: persona(fila['userId']) };
    }),
    findMany: jest.fn(async ({ where, take }: Fila) =>
      auditoria
        .filter((f) => ['entityType', 'entityId', 'action', 'companyId'].every((k) => f[k] === where[k]))
        .sort((a, b) => b['createdAt'].getTime() - a['createdAt'].getTime() || b['id'] - a['id'])
        .slice(0, take)
        .map((f) => ({ ...f, user: persona(f['userId']) })),
    ),
  };
  const prisma = {
    systemSetting: { findFirst: jest.fn(async () => (opciones.modo == null ? null : { value: opciones.modo })) },
    auditLog,
    serviceClient: delegado('serviceClient'),
    viatico: delegado('viatico'),
    expense: delegado('expense'),
    employeePayment: delegado('employeePayment'),
    user: delegado('user'),
    salesClient: delegado('user'),
    operationalProject: delegado('user'),
    department: delegado('user'),
  };

  sembrar(701, '2026-11-27T15:00:00.000Z', 'Viatico', 5, { v: 1, clase: 'cambio', origen: 'web', campos: { montoSolicitado: { antes: 800, despues: 1200 } } });
  sembrar(702, '2026-11-28T15:00:00.000Z', 'Viatico', 5, { v: 1, clase: 'cambio', origen: 'web', campos: { estatus: { antes: 'Pendiente', despues: 'Aprobado' }, montoAprobado: { antes: null, despues: 1200 } } });
  sembrar(703, '2026-11-28T16:00:00.000Z', 'Viatico', 5, { v: 1, clase: 'cambio', origen: 'app', campos: { montoComprobado: { antes: null, despues: 950 } } });
  sembrar(711, '2026-11-28T17:00:00.000Z', 'Expense', 5, { v: 1, clase: 'cambio', origen: 'web', campos: { estatusPago: { antes: 'Pendiente', despues: 'Pagado' } } });
  sembrar(721, '2026-11-28T18:00:00.000Z', 'ServiceClient', 5, { v: 1, clase: 'cambio', origen: 'web', campos: { contactPhone: { antes: '222 111 0000', despues: '222 999 8888' } } });

  const servicio = new ExpedienteService(prisma as never, undefined);
  return { prisma, servicio, auditoria, AHORA };
}

const conPermisos = (id: number, permisos: string[], extra: Fila = {}) => ({ id, permissions: permisos, ...extra });
const admin = conPermisos(1, [PERMISSIONS.CONSOLE_ADMIN]);
const superadmin = { id: 2, isSuperAdmin: true, permissions: [] as string[] };
const duenoDelViatico = conPermisos(30, [PERMISSIONS.VIATICS_VIEW]);
const auditor = conPermisos(7, [PERMISSIONS.AUDIT_VIEW, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.VIATICS_VIEW, PERMISSIONS.CONTABILIDAD_VIEW]);
const contadora = conPermisos(21, [PERMISSIONS.CONTABILIDAD_VIEW]);
const jefeDelDepto4 = conPermisos(40, [PERMISSIONS.VIATICS_MANAGE], { departmentId: 4, roleKey: 'coord_admin' });

beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
  // El log de Nest no ensucia la salida; las pruebas que lo miran lo vuelven a espiar.
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  fijarCompartimentada(false);
  jest.restoreAllMocks();
});

describe('las reglas de detalle de dinero son las de los controladores', () => {
  const rbac = (clase: Function, metodo: string) => Reflect.getMetadata('rbac', (clase.prototype as Fila)[metodo]) as { permissions?: string[]; anyPermissions?: string[] };
  const ruta = (clase: Function, metodo: string, id: number) => {
    const base = Reflect.getMetadata('path', clase) as string;
    const propia = Reflect.getMetadata('path', (clase.prototype as Fila)[metodo]) as string;
    return `/api/${base}/${propia}`.replace(':id', String(id));
  };

  it('viático: mismos permisos y misma ruta que GET /viatics/:id', () => {
    const regla = REGLAS_DE_DETALLE_DINERO.Viatico!;
    const real = rbac(ViaticosController, 'findOne');
    expect(regla.permissions).toEqual(real.permissions);
    expect(regla.anyPermissions).toEqual(real.anyPermissions);
    expect(regla.ruta(5)).toBe(ruta(ViaticosController, 'findOne', 5));
  });

  it('gasto: mismos permisos y misma ruta que GET /expenses/:id', () => {
    const regla = REGLAS_DE_DETALLE_DINERO.Expense!;
    const real = rbac(ExpensesController, 'findOne');
    expect(regla.permissions).toEqual(real.permissions);
    expect(regla.anyPermissions).toEqual(real.anyPermissions);
    expect(regla.ruta(5)).toBe(ruta(ExpensesController, 'findOne', 5));
  });

  it('cliente: mismos permisos y misma ruta que GET /service-clients/:id (ya lo cubría la regla vigente)', () => {
    const regla = REGLAS_DE_DETALLE.ServiceClient!;
    const real = rbac(ServiceClientsController, 'findOne');
    expect(regla.anyPermissions).toEqual(real.anyPermissions);
    expect(regla.ruta(5)).toBe(ruta(ServiceClientsController, 'findOne', 5));
  });

  it('nómina y personas no tienen regla de detalle: siguen siendo solo para administradores', () => {
    expect(Object.keys(REGLAS_DE_DETALLE_DINERO).sort()).toEqual(['Expense', 'Viatico']);
    for (const tipo of ['EmployeePayment', 'User'] as const) {
      expect(REGLAS_DE_DETALLE_DINERO[tipo]).toBeUndefined();
      expect(REGLAS_DE_DETALLE[tipo]).toBeUndefined();
    }
  });

  it('viáticos y gastos siguen en la lista roja del catálogo: ninguna regla ni IA los escribe', () => {
    expect(TIPOS_REGISTRO.Viatico.rojo).toBe(true);
    expect(TIPOS_REGISTRO.Expense.rojo).toBe(true);
    expect(TIPOS_REGISTRO.EmployeePayment.rojo).toBe(true);
  });
});

describe('puedeVerDetalleViatico · lo mismo que filtra ViaticosService.buildListWhere', () => {
  const fila = { usuarioId: 30, User: { departmentId: 4, role: { accesoConsoleAdmin: false } } };

  it('quien no administra abre solo los suyos', () => {
    expect(puedeVerDetalleViatico(conPermisos(30, [PERMISSIONS.VIATICS_VIEW]), fila)).toBe(true);
    expect(puedeVerDetalleViatico(conPermisos(31, [PERMISSIONS.VIATICS_VIEW]), fila)).toBe(false);
    expect(puedeVerDetalleViatico({ permissions: [PERMISSIONS.VIATICS_VIEW] }, fila)).toBe(false);
  });

  it('el arquitecto, los suyos y los de los proyectos que lleva; los demás de su departamento no', () => {
    const arq = conPermisos(40, [PERMISSIONS.VIATICS_MANAGE], { departmentId: 4, roleKey: 'arquitecto' });
    expect(puedeVerDetalleViatico(arq, fila)).toBe(false);
    expect(puedeVerDetalleViatico(arq, { ...fila, usuarioId: 40 })).toBe(true);
    expect(puedeVerDetalleViatico(arq, { ...fila, proyecto: { responsableId: 40 } })).toBe(true);
    expect(puedeVerDetalleViatico(arq, { ...fila, destino: null, Activity: { project: { responsableId: 40 } } })).toBe(true);
    expect(puedeVerDetalleViatico(arq, { ...fila, destino: 'GENERAL', Activity: { project: { responsableId: 40 } } })).toBe(false);
  });

  it('quien administra viáticos y no tiene departamento ve todos', () => {
    expect(puedeVerDetalleViatico(conPermisos(40, [PERMISSIONS.VIATICS_MANAGE]), fila)).toBe(true);
    expect(puedeVerDetalleViatico(conPermisos(40, ['CONSOLE_ADMIN']), fila)).toBe(true);
  });

  it('con departamento, solo los de su departamento y sin acceso a consola; dirección, administración y contabilidad ven todos', () => {
    const jefe = (extra: Fila) => conPermisos(40, [PERMISSIONS.VIATICS_MANAGE], extra);
    expect(puedeVerDetalleViatico(jefe({ departmentId: 4, roleKey: 'coord_admin' }), fila)).toBe(true);
    expect(puedeVerDetalleViatico(jefe({ departmentId: 9, roleKey: 'coord_admin' }), fila)).toBe(false);
    expect(puedeVerDetalleViatico(jefe({ departmentId: 4, roleKey: 'coord_admin' }), { ...fila, User: { departmentId: 4, role: { accesoConsoleAdmin: true } } })).toBe(false);
    expect(puedeVerDetalleViatico(jefe({ departmentId: 4, roleKey: 'coord_admin' }), { ...fila, User: { departmentId: 4, role: null } })).toBe(false);
    expect(puedeVerDetalleViatico(jefe({ departmentId: 4, roleKey: 'coord_admin' }), { ...fila, User: null })).toBe(false);
    for (const roleKey of ['ceo', 'dir_admin', 'contabilidad']) {
      expect(puedeVerDetalleViatico(jefe({ departmentId: 9, roleKey }), fila)).toBe(true);
    }
  });

  it('el permiso de consola con la clave de permisos nueva no abre más que el detalle: solo vale la cadena que usa el servicio', () => {
    expect(puedeVerDetalleViatico(conPermisos(31, [PERMISSIONS.CONSOLE_ADMIN]), fila)).toBe(false);
  });

  it('la plataforma ve todos', () => {
    expect(puedeVerDetalleViatico({ id: 2, isSuperAdmin: true }, fila)).toBe(true);
    expect(puedeVerDetalleViatico({ id: 2, superadmin: true }, fila)).toBe(true);
  });
});

/** Quién ve qué, para cada tipo y cada persona, con el estado del interruptor que se le pase. */
async function matriz(modo: string | null) {
  reiniciarCachePiloto();
  const { servicio } = armarBase({ modo });
  const personas: Array<[string, Fila]> = [
    ['administrador', admin],
    ['plataforma', superadmin],
    ['dueño del viático', duenoDelViatico],
    ['auditor', auditor],
    ['contadora', contadora],
    ['jefe del depto 4', jefeDelDepto4],
    ['sin permisos', conPermisos(77, [])],
  ];
  const casos: Array<[string, number]> = [['Viatico', 5], ['Expense', 5], ['ServiceClient', 5], ['EmployeePayment', 5]];
  const salida: Record<string, unknown> = {};
  for (const [tipo, id] of casos) {
    for (const [nombre, persona] of personas) {
      salida[`${tipo} · ${nombre}`] = await servicio.acceso(tipo as never, id, persona, EMPRESA);
    }
  }
  return salida;
}

describe('sin la regla activa todo responde exactamente igual que antes', () => {
  /** Lo que contestaba `decidirAcceso` antes de esta pieza: lista roja solo para administradores. */
  const DE_HOY = { ver: false, motivo: 'lista-roja' } as const;
  const CON_TODO = { ver: true, verMontos: true, puedeComentar: true } as const;
  const SIN_PERMISO = { ver: false, motivo: 'no-visible' } as const;

  it('apagado (sin fila): administrador y plataforma ven viáticos y gastos; todos los demás, 403 por lista roja', async () => {
    const m = await matriz(null);
    for (const tipo of ['Viatico', 'Expense', 'EmployeePayment']) {
      expect(m[`${tipo} · administrador`]).toEqual(CON_TODO);
      expect(m[`${tipo} · plataforma`]).toEqual(CON_TODO);
      for (const nombre of ['dueño del viático', 'auditor', 'contadora', 'jefe del depto 4', 'sin permisos']) {
        expect(`${tipo} · ${nombre}: ${JSON.stringify(m[`${tipo} · ${nombre}`])}`).toBe(`${tipo} · ${nombre}: ${JSON.stringify(DE_HOY)}`);
      }
    }
  });

  it('cliente: la regla de siempre (administrador, soporte, mantenimiento o activos), sea cual sea el interruptor', async () => {
    const m = await matriz(null);
    expect(m['ServiceClient · administrador']).toEqual(CON_TODO);
    expect(m['ServiceClient · plataforma']).toEqual(CON_TODO);
    // El auditor y el técnico no tienen ninguno de los cuatro permisos del detalle del cliente.
    for (const nombre of ['dueño del viático', 'auditor', 'contadora', 'jefe del depto 4', 'sin permisos']) {
      expect(m[`ServiceClient · ${nombre}`]).toEqual(SIN_PERMISO);
    }
    expect(await matriz('activo')).toMatchObject(Object.fromEntries(Object.entries(m).filter(([k]) => k.startsWith('ServiceClient'))));
  });

  it('apagado explícito, un valor ilegible y observar dan la misma respuesta que sin fila', async () => {
    const base = JSON.stringify(await matriz(null));
    for (const modo of ['apagado', 'off', 'basura-que-nadie-entiende', 'observar']) {
      expect(`${modo}: ${JSON.stringify(await matriz(modo))}`).toBe(`${modo}: ${base}`);
    }
  });

  it('apagado: no se consulta el registro de quien no es administrador (ni siquiera se dice si existe)', async () => {
    const { servicio, prisma } = armarBase();
    expect(await servicio.acceso('Viatico', 5, duenoDelViatico, EMPRESA)).toEqual(DE_HOY);
    expect(await servicio.acceso('Expense', 5, contadora, EMPRESA)).toEqual(DE_HOY);
    expect(prisma.viatico.findFirst).not.toHaveBeenCalled();
    expect(prisma.expense.findFirst).not.toHaveBeenCalled();
  });

  it('apagado: lo que consulta el administrador sigue siendo solo el id (sin traer al dueño del viático)', async () => {
    const { servicio, prisma } = armarBase();
    await servicio.acceso('Viatico', 5, admin, EMPRESA);
    expect(prisma.viatico.findFirst).toHaveBeenCalledWith({ where: { id: 5, companyId: EMPRESA, deletedAt: null }, select: { id: true } });
  });

  it('el historial y las notas responden lo mismo que hoy: 403 al dueño del viático, y nada se guarda', async () => {
    const { servicio, auditoria } = armarBase();
    const antes = auditoria.length;
    await expect(servicio.consultar('Viatico', 5, EMPRESA, duenoDelViatico)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(servicio.comentar('Viatico', 5, 'Hola', EMPRESA, duenoDelViatico)).rejects.toBeInstanceOf(ForbiddenException);
    expect(auditoria).toHaveLength(antes);
  });
});

describe('observar · decide como hoy y deja en el log lo que cambiaría', () => {
  it('anota una línea cuando la regla del detalle diría otra cosa, sin nombres, y la decisión sigue siendo la de hoy', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const { servicio } = armarBase({ modo: 'observar' });
    expect(await servicio.acceso('Viatico', 5, duenoDelViatico, EMPRESA)).toEqual({ ver: false, motivo: 'lista-roja' });
    const lineas = log.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('observar: Viatico 5'));
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toContain('hoy no lo ve (lista-roja)');
    expect(lineas[0]).toContain('con la regla del detalle lo ve con montos');
    expect(lineas[0]).toContain('persona 30');
    expect(lineas[0]).not.toMatch(/Rubén|Luis|@/);
  });

  it('no anota nada cuando las dos reglas dicen lo mismo', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const { servicio } = armarBase({ modo: 'observar' });
    await servicio.acceso('Viatico', 5, superadmin, EMPRESA);
    await servicio.acceso('Expense', 5, conPermisos(77, []), EMPRESA);
    expect(log.mock.calls.filter((c) => String(c[0]).startsWith('observar:'))).toHaveLength(0);
  });

  it('si la regla nueva no se puede calcular, avisa por el log y la decisión de hoy sale igual', async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { servicio, prisma } = armarBase({ modo: 'observar' });
    prisma.viatico.findFirst.mockRejectedValueOnce(new Error('base lenta'));
    expect(await servicio.acceso('Viatico', 5, duenoDelViatico, EMPRESA)).toEqual({ ver: false, motivo: 'lista-roja' });
    expect(warn.mock.calls.some((c) => String(c[0]).includes('no se pudo calcular la regla del detalle de Viatico 5'))).toBe(true);
  });
});

describe('activo · el historial lo ve quien puede abrir el detalle', () => {
  it('viático: el dueño ve el suyo y ningún otro; quien no tiene permiso de viáticos, no', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    expect(await servicio.acceso('Viatico', 5, duenoDelViatico, EMPRESA)).toEqual({ ver: true, verMontos: true, puedeComentar: true });
    expect(await servicio.acceso('Viatico', 7, duenoDelViatico, EMPRESA)).toEqual({ ver: false, motivo: 'no-visible' });
    expect(await servicio.acceso('Viatico', 5, conPermisos(30, [PERMISSIONS.CONTABILIDAD_VIEW]), EMPRESA)).toEqual({ ver: false, motivo: 'no-visible' });
    expect(await servicio.acceso('Viatico', 5, conPermisos(30, []), EMPRESA)).toEqual({ ver: false, motivo: 'no-visible' });
    expect(await servicio.acceso('Viatico', 5, null, EMPRESA)).toEqual({ ver: false, motivo: 'no-visible' });
  });

  it('viático: quien lo administra con departamento ve los de su departamento, no los del otro ni los de una jefa de consola', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    expect(await servicio.puedeVer('Viatico', 5, jefeDelDepto4, EMPRESA)).toBe(true);
    expect(await servicio.puedeVer('Viatico', 7, jefeDelDepto4, EMPRESA)).toBe(false);
    expect(await servicio.puedeVer('Viatico', 6, jefeDelDepto4, EMPRESA)).toBe(false);
    // Sin departamento, o con rol de dirección: todos los de la empresa.
    expect(await servicio.puedeVer('Viatico', 7, conPermisos(41, [PERMISSIONS.VIATICS_MANAGE]), EMPRESA)).toBe(true);
    expect(await servicio.puedeVer('Viatico', 7, conPermisos(42, [PERMISSIONS.VIATICS_MANAGE], { departmentId: 4, roleKey: 'dir_admin' }), EMPRESA)).toBe(true);
  });

  it('viático: un administrador de consola sin permisos de viáticos tampoco abre su detalle, así que tampoco su historial', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    expect(await servicio.puedeVer('Viatico', 5, admin, EMPRESA)).toBe(false);
    expect(await servicio.puedeVer('Viatico', 5, conPermisos(1, [PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.VIATICS_VIEW]), EMPRESA)).toBe(false); // solo ve los suyos
    expect(await servicio.puedeVer('Viatico', 5, conPermisos(1, [PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.VIATICS_MANAGE]), EMPRESA)).toBe(true);
  });

  it('la matriz de URL del rol también cuenta: un rol sin acceso a /api/viatics no ve el historial aunque tenga el permiso', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    const sinRuta = ['cliente', 'rh', 'disenador', 'vendedor'].find((rol) => !checkUrlAccess(rol as never, '/api/viatics/5', 'GET').allowed);
    expect(sinRuta).toBeDefined();
    expect(await servicio.puedeVer('Viatico', 5, conPermisos(30, [PERMISSIONS.VIATICS_VIEW], { roleKey: sinRuta }), EMPRESA)).toBe(false);
    expect(checkUrlAccess('ing_campo' as never, '/api/viatics/5', 'GET').allowed).toBe(true);
    expect(await servicio.puedeVer('Viatico', 5, conPermisos(30, [PERMISSIONS.VIATICS_VIEW], { roleKey: 'ing_campo' }), EMPRESA)).toBe(true);
  });

  it('gasto: lo ve quien ve contabilidad; el dueño del gasto sin ese permiso, no (igual que su detalle)', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    expect(await servicio.acceso('Expense', 5, contadora, EMPRESA)).toEqual({ ver: true, verMontos: true, puedeComentar: true });
    expect(await servicio.puedeVer('Expense', 5, conPermisos(30, [PERMISSIONS.VIATICS_VIEW]), EMPRESA)).toBe(false);
    expect(await servicio.puedeVer('Expense', 5, admin, EMPRESA)).toBe(false);
    expect(await servicio.puedeVer('Expense', 5, superadmin, EMPRESA)).toBe(true);
    const sinRuta = ['cliente', 'disenador', 'vendedor', 'rh'].find((rol) => !checkUrlAccess(rol as never, '/api/expenses/5', 'GET').allowed);
    expect(sinRuta).toBeDefined();
    expect(await servicio.puedeVer('Expense', 5, conPermisos(21, [PERMISSIONS.CONTABILIDAD_VIEW], { roleKey: sinRuta }), EMPRESA)).toBe(false);
  });

  it('un registro que no existe, de otra empresa o borrado es 404 para todos, la plataforma incluida', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    for (const [tipo, id] of [['Viatico', 999], ['Viatico', 8], ['Viatico', 9], ['Expense', 8], ['Expense', 999]] as const) {
      expect(await servicio.acceso(tipo, id, superadmin, EMPRESA)).toEqual({ ver: false, motivo: 'no-visible' });
      expect(await servicio.acceso(tipo, id, jefeDelDepto4, EMPRESA)).toEqual({ ver: false, motivo: 'no-visible' });
    }
    // El registro de la empresa 1 no existe para la empresa 2.
    expect(await servicio.puedeVer('Viatico', 5, superadmin, OTRA_EMPRESA)).toBe(false);
    expect(await servicio.puedeVer('Expense', 5, contadora, OTRA_EMPRESA)).toBe(false);
    expect(await servicio.puedeVer('Viatico', 0, superadmin, EMPRESA)).toBe(false);
    expect(await servicio.puedeVer('Viatico', Number.NaN, superadmin, EMPRESA)).toBe(false);
    expect(await servicio.puedeVer('Viatico', 99_999_999_999, superadmin, EMPRESA)).toBe(false);
  });

  it('la consulta del viático lleva la empresa y pide solo lo que mira la regla (dueño, su departamento y quién lleva el proyecto)', async () => {
    const { servicio, prisma } = armarBase({ modo: 'activo' });
    await servicio.acceso('Viatico', 5, duenoDelViatico, EMPRESA);
    expect(prisma.viatico.findFirst).toHaveBeenCalledWith({
      where: { id: 5, companyId: EMPRESA, deletedAt: null },
      select: {
        id: true,
        usuarioId: true,
        destino: true,
        proyecto: { select: { responsableId: true } },
        Activity: { select: { project: { select: { responsableId: true } } } },
        User: { select: { departmentId: true, role: { select: { accesoConsoleAdmin: true } } } },
      },
    });
    await servicio.acceso('Expense', 5, contadora, EMPRESA);
    expect(prisma.expense.findFirst).toHaveBeenCalledWith({ where: { id: 5, companyId: EMPRESA, deletedAt: null }, select: { id: true } });
  });

  it('nómina y personas siguen siendo solo para administradores, con el interruptor que sea', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    expect(await servicio.acceso('EmployeePayment', 5, auditor, EMPRESA)).toEqual({ ver: false, motivo: 'lista-roja' });
    expect(await servicio.acceso('User', 3, auditor, EMPRESA)).toEqual({ ver: false, motivo: 'lista-roja' });
    expect(await servicio.acceso('EmployeePayment', 5, admin, EMPRESA)).toEqual({ ver: true, verMontos: true, puedeComentar: true });
  });

  it('cliente: la misma regla en activo y en apagado', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    expect(await servicio.puedeVer('ServiceClient', 5, conPermisos(2, [PERMISSIONS.SUPPORT_VIEW]), EMPRESA)).toBe(true);
    expect(await servicio.puedeVer('ServiceClient', 5, conPermisos(2, [PERMISSIONS.SALES_VIEW]), EMPRESA)).toBe(false);
    expect(await servicio.puedeVer('ServiceClient', 6, admin, EMPRESA)).toBe(false); // de la otra empresa
  });

  it('el dueño de un viático lo puede comentar; en apagado, no', async () => {
    const activo = armarBase({ modo: 'activo' });
    await expect(activo.servicio.comentar('Viatico', 5, 'Ya mandé los tickets.', EMPRESA, duenoDelViatico)).resolves.toMatchObject({ clase: 'comentario', nota: 'Ya mandé los tickets.' });
    reiniciarCachePiloto();
    const apagado = armarBase();
    await expect(apagado.servicio.comentar('Viatico', 5, 'Ya mandé los tickets.', EMPRESA, duenoDelViatico)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('404 y no 403 cuando no abre el detalle: no se distingue «no existe» de «no es tuyo»', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    await expect(servicio.consultar('Viatico', 7, EMPRESA, duenoDelViatico)).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.consultar('Expense', 5, EMPRESA, conPermisos(30, []))).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('activo · los montos se esconden a quien no ve precios', () => {
  const AHORA = new Date('2026-11-29T23:00:00.000Z');
  const sinPrecios = conPermisos(30, [PERMISSIONS.VIATICS_VIEW]);
  const conPrecios = conPermisos(30, [PERMISSIONS.VIATICS_VIEW], { accesos: ['precios.ver'] });

  it('con «quién ve qué» apagado, el dueño ve los montos con formato', async () => {
    const { servicio } = armarBase({ modo: 'activo' });
    const r = await servicio.consultar('Viatico', 5, EMPRESA, sinPrecios, 100, AHORA);
    expect(r.entradas.map((e) => e.id)).toEqual([703, 702, 701]);
    expect(r.entradas[2]!.campos).toEqual([{ campo: 'montoSolicitado', etiqueta: 'Monto solicitado', antes: '$800.00', despues: '$1,200.00' }]);
  });

  it('prendido y sin «Ver precios»: sale el estado, no el dinero, y una entrada solo de dinero no sale ni delata el cambio', async () => {
    fijarCompartimentada(true);
    const { servicio } = armarBase({ modo: 'activo' });
    const r = await servicio.consultar('Viatico', 5, EMPRESA, sinPrecios, 100, AHORA);
    expect(r.puedeComentar).toBe(true);
    expect(r.entradas.map((e) => e.id)).toEqual([702]);
    expect(r.entradas[0]).toMatchObject({ titulo: 'lo aprobó', campos: [{ campo: 'estatus', etiqueta: 'Estado', antes: 'Pendiente', despues: 'Aprobado' }] });
    expect(JSON.stringify(r)).not.toMatch(/\$|1,?200|950|Monto/);
  });

  it('prendido y con «Ver precios», o siendo la plataforma, sale todo', async () => {
    fijarCompartimentada(true);
    const { servicio } = armarBase({ modo: 'activo' });
    expect((await servicio.consultar('Viatico', 5, EMPRESA, conPrecios, 100, AHORA)).entradas.map((e) => e.id)).toEqual([703, 702, 701]);
    expect((await servicio.consultar('Viatico', 5, EMPRESA, superadmin, 100, AHORA)).entradas.map((e) => e.id)).toEqual([703, 702, 701]);
  });

  it('el gasto sin «Ver precios» ve el estado de pago; con ello, también el monto', async () => {
    fijarCompartimentada(true);
    const { servicio, auditoria } = armarBase({ modo: 'activo' });
    auditoria.push({
      id: 712, createdAt: new Date('2026-11-28T19:00:00.000Z'), entityType: 'Expense', entityId: 5, action: 'EXP', companyId: EMPRESA, userId: 8,
      changes: { v: 1, clase: 'cambio', origen: 'web', campos: { montoSolicitado: { antes: '100.00', despues: '150.00' } } },
    });
    const sin = await servicio.consultar('Expense', 5, EMPRESA, contadora, 100, AHORA);
    expect(sin.entradas.map((e) => e.id)).toEqual([711]);
    expect(sin.entradas[0]).toMatchObject({ titulo: 'lo pagó', campos: [{ campo: 'estatusPago', etiqueta: 'Estado del pago', antes: 'Pendiente', despues: 'Pagado' }] });
    const con = await servicio.consultar('Expense', 5, EMPRESA, { ...contadora, accesos: ['precios.ver'] }, 100, AHORA);
    expect(con.entradas.map((e) => e.id)).toEqual([712, 711]);
    expect(con.entradas[0]!.campos).toEqual([{ campo: 'montoSolicitado', etiqueta: 'Monto solicitado', antes: '$100.00', despues: '$150.00' }]);
  });
});

describe('puedeAbrirElDetalle con las reglas de dinero', () => {
  it('el superadministrador entra siempre; sin sesión con permisos, no', () => {
    expect(puedeAbrirElDetalle({ id: 1, isSuperAdmin: true }, REGLAS_DE_DETALLE_DINERO.Viatico!, 5)).toBe(true);
    expect(puedeAbrirElDetalle({ id: 1, permissions: [] }, REGLAS_DE_DETALLE_DINERO.Expense!, 5)).toBe(false);
  });
});

describe('el interruptor', () => {
  it('es del Piloto: vive bajo «piloto.» (solo la plataforma lo cambia) y se lee con su caché', () => {
    expect(CLAVE_ACCESO_DETALLE_DINERO).toBe('piloto.expediente.acceso_dinero');
    expect(CLAVE_ACCESO_DETALLE_DINERO.startsWith('piloto.')).toBe(true);
  });

  it('un cambio del interruptor llega en menos de 30 s, sin desplegar', async () => {
    const { servicio, prisma } = armarBase();
    expect(await servicio.puedeVer('Viatico', 5, duenoDelViatico, EMPRESA)).toBe(false);
    prisma.systemSetting.findFirst.mockResolvedValue({ value: 'activo' } as never);
    reiniciarCachePiloto();
    expect(await servicio.puedeVer('Viatico', 5, duenoDelViatico, EMPRESA)).toBe(true);
    prisma.systemSetting.findFirst.mockResolvedValue({ value: 'apagado' } as never);
    reiniciarCachePiloto();
    expect(await servicio.puedeVer('Viatico', 5, duenoDelViatico, EMPRESA)).toBe(false);
  });

  it('si la base de ajustes falla, se queda como hoy', async () => {
    const { servicio, prisma } = armarBase();
    prisma.systemSetting.findFirst.mockRejectedValue(new Error('base caída'));
    reiniciarCachePiloto();
    expect(await servicio.acceso('Viatico', 5, duenoDelViatico, EMPRESA)).toEqual({ ver: false, motivo: 'lista-roja' });
  });
});

describe('decidirAcceso con reglas de dinero de prueba', () => {
  it('un tipo rojo solo usa la regla de detalle si está en el catálogo de reglas de dinero', async () => {
    const { prisma } = armarBase({ modo: 'activo' });
    const sinReglas = { prisma, reglasDinero: {} };
    expect(await decidirAcceso(sinReglas, 'Viatico', 5, duenoDelViatico, EMPRESA)).toEqual({ ver: false, motivo: 'lista-roja' });
  });
});
