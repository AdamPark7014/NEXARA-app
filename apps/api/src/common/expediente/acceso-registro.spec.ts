import 'reflect-metadata';
import { BadRequestException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ActivitiesController } from '../../activities/activities.controller';
import { CotizacionesController } from '../../cotizaciones/cotizaciones.controller';
import { ProyectosProfesionalController } from '../../projects/proyectos-profesional.controller';
import { ServiceClientsController } from '../../service-clients/service-clients.controller';
import { VehiclesController } from '../../vehicles/vehicles.controller';
import { PERMISSIONS } from '../permissions';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { runWithTenantAsync } from '../tenant/tenant-context';
import { CotizacionVisibleInterceptor } from '../visibilidad/cotizacion-visible.interceptor';
import { checkUrlAccess, checkUrlRules, type UrlRule } from '../rbac/url-matrix';
import { fijarCompartimentada } from '../visibilidad/visibilidad';
import { REGLAS_DE_DETALLE, decidirAcceso, puedeAbrirElDetalle } from './acceso-registro';
import { ExpedienteController, ExpedienteService } from './expediente.service';
import { NotaExpedienteDto } from './nota-expediente.dto';

type Fila = Record<string, any>;

/** El «ahora» de las pruebas: sábado 28 de noviembre de 2026, 5:00 p.m. en México. */
const AHORA = new Date('2026-11-28T23:00:00.000Z');

/**
 * Una base de mentira con lo justo: registros de dos empresas, personas con sus empresas, y `audit_logs`.
 * Cada delegado entiende los filtros que usa el servicio (id, id en lista, empresa, membresía y borrado), así que
 * una consulta sin el filtro de empresa devolvería lo de la otra empresa y la prueba lo notaría.
 */
function armarBase(opciones: { modo?: string | null } = {}) {
  const registros: Record<string, Fila[]> = {
    activity: [
      { id: 5, companyId: 1, responsableId: 9, creadoPorId: 9, assignees: [{ userId: 12 }] },
      { id: 6, companyId: 2, responsableId: 9, creadoPorId: 9, assignees: [] },
      { id: 7, companyId: 1, deletedAt: new Date('2026-11-01T00:00:00Z'), responsableId: 9, creadoPorId: 9, assignees: [] },
    ],
    cotizacion: [{ id: 5, companyId: 1 }, { id: 6, companyId: 2 }],
    operationalProject: [{ id: 5, companyId: 1, title: 'Bodega' }, { id: 40, companyId: 1, title: 'Proyecto CCTV Bodega' }],
    serviceClient: [{ id: 5, companyId: 1, name: 'Cliente 5' }, { id: 9, companyId: 1, name: 'Distribuidora del Centro' }],
    vehicleAsset: [{ id: 5, companyId: 1 }],
    viatico: [{ id: 5, companyId: 1 }],
    expense: [{ id: 5, companyId: 1 }],
    employeePayment: [{ id: 5, companyId: 1 }],
    salesClient: [],
    department: [],
    user: [
      { id: 3, nombre: 'Rubén Ortega', companyIds: [1] },
      { id: 5, nombre: 'Marco Antonio Rosales', companyIds: [1] },
      { id: 8, nombre: 'Luis García', companyIds: [1] },
      { id: 50, nombre: 'Persona de la otra empresa', companyIds: [2] },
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
  const sembrar = (id: number, at: string, entityType: string, entityId: number, companyId: number, userId: number | null, changes: Fila) =>
    auditoria.push({ id, createdAt: new Date(at), entityType, entityId, action: 'EXP', source: 'expediente', companyId, userId, changes });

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
  const systemSetting = { findFirst: jest.fn(async () => (opciones.modo == null ? null : { value: opciones.modo })) };
  const prisma = {
    systemSetting,
    auditLog,
    activity: delegado('activity'),
    cotizacion: delegado('cotizacion'),
    operationalProject: delegado('operationalProject'),
    serviceClient: delegado('serviceClient'),
    vehicleAsset: delegado('vehicleAsset'),
    viatico: delegado('viatico'),
    expense: delegado('expense'),
    employeePayment: delegado('employeePayment'),
    salesClient: delegado('salesClient'),
    department: delegado('department'),
    user: delegado('user'),
  };

  // Historial de la actividad 5 (empresa 1): lo mismo que la muestra aprobada.
  sembrar(101, '2026-11-26T23:48:00.000Z', 'Activity', 5, 1, 8, { v: 1, clase: 'alta', origen: 'web' });
  sembrar(102, '2026-11-27T14:02:00.000Z', 'Activity', 5, 1, 8, {
    v: 1, clase: 'cambio', origen: 'web',
    campos: { tiempoEstimadoMin: { antes: 300, despues: 420 }, complejidad: { antes: 'MEDIA', despues: 'ALTA' } },
  });
  sembrar(103, '2026-11-27T14:31:00.000Z', 'Activity', 5, 1, null, {
    v: 1, clase: 'cambio', origen: 'regla', motor: 'R7', nota: 'El responsable anterior se dio de baja.',
    campos: { responsableId: { antes: 3, despues: 5 } },
  });
  sembrar(104, '2026-11-28T15:40:00.000Z', 'Activity', 5, 1, 5, { v: 1, clase: 'comentario', origen: 'app', nota: 'Faltan 6 de las 14 cámaras.' });
  sembrar(105, '2026-11-28T16:07:00.000Z', 'Activity', 5, 1, 5, {
    v: 1, clase: 'cambio', origen: 'app', campos: { estatus: { antes: 'Asignada', despues: 'En Proceso' } },
  });
  sembrar(106, '2026-11-28T22:12:00.000Z', 'Activity', 5, 1, 8, {
    v: 1, clase: 'cambio', origen: 'web',
    campos: { fechaMaxima: { antes: '2026-11-29T00:00:00.000Z', despues: '2026-12-01T00:00:00.000Z' } },
  });
  // Lo de la otra empresa, con el mismo id de registro y con id propio.
  sembrar(201, '2026-11-28T22:30:00.000Z', 'Activity', 5, 2, 50, { v: 1, clase: 'comentario', origen: 'web', nota: 'Esto es de la otra empresa.' });
  sembrar(202, '2026-11-28T22:31:00.000Z', 'Activity', 6, 2, 50, { v: 1, clase: 'comentario', origen: 'web', nota: 'Actividad de la otra empresa.' });
  // Historial de la cotización 5 (empresa 1): dinero y estado.
  sembrar(301, '2026-11-28T15:00:00.000Z', 'Cotizacion', 5, 1, 8, { v: 1, clase: 'cambio', origen: 'web', campos: { total: { antes: '1000.00', despues: '1500.50' } } });
  sembrar(302, '2026-11-28T16:00:00.000Z', 'Cotizacion', 5, 1, 8, { v: 1, clase: 'cambio', origen: 'web', campos: { status: { antes: 'DRAFT', despues: 'SENT' } } });
  // Y un viático (lista roja).
  sembrar(401, '2026-11-28T16:00:00.000Z', 'Viatico', 5, 1, 8, { v: 1, clase: 'cambio', origen: 'web', campos: { montoAprobado: { antes: 100, despues: 250 } } });

  const assertCotizacionVisible = jest.fn(async (_id: number, _actor: unknown, _empresa?: number | null) => undefined);
  const servicio = new ExpedienteService(prisma as never, { assertCotizacionVisible } as never);
  return { prisma, servicio, controlador: new ExpedienteController(servicio), auditoria, assertCotizacionVisible, registros };
}

const admin = { id: 1, permissions: [PERMISSIONS.CONSOLE_ADMIN] };
const conPermisos = (id: number, permisos: string[], extra: Fila = {}) => ({ id, permissions: permisos, ...extra });
const ver = conPermisos(40, [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.COTIZACIONES_ACCESS, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.SUPPORT_VIEW, PERMISSIONS.VEHICLES_VIEW]);

beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
});
afterEach(() => fijarCompartimentada(false));

describe('la matriz y los permisos del detalle: las reglas copiadas son las de los controladores', () => {
  const rbac = (clase: Function, metodo: string) => Reflect.getMetadata('rbac', (clase.prototype as Fila)[metodo]);
  const ruta = (clase: Function, metodo: string, id: number) => {
    const base = Reflect.getMetadata('path', clase) as string;
    const propia = Reflect.getMetadata('path', (clase.prototype as Fila)[metodo]) as string;
    return `/api/${base}/${propia}`.replace(':id', String(id));
  };
  const casos: Array<[keyof typeof REGLAS_DE_DETALLE, Function, string]> = [
    ['Activity', ActivitiesController, 'findOne'],
    ['Cotizacion', CotizacionesController, 'findOne'],
    ['OperationalProject', ProyectosProfesionalController, 'detalle'],
    ['ServiceClient', ServiceClientsController, 'findOne'],
    ['VehicleAsset', VehiclesController, 'detalleFlotilla'],
  ];

  it.each(casos)('%s: mismos permisos y misma ruta que el detalle de %p.%s', (tipo, controlador, metodo) => {
    const regla = REGLAS_DE_DETALLE[tipo]!;
    const real = rbac(controlador, metodo) as { permissions?: string[]; anyPermissions?: string[] };
    expect(regla.permissions).toEqual(real.permissions);
    expect(regla.anyPermissions).toEqual(real.anyPermissions);
    expect(regla.ruta(5)).toBe(ruta(controlador, metodo, 5));
  });

  it('las cotizaciones responden 404 a quien no las ve porque el controlador lleva el interceptor de «quién ve qué»', () => {
    const interceptores = Reflect.getMetadata('__interceptors__', CotizacionesController) as unknown[];
    expect(interceptores).toContain(CotizacionVisibleInterceptor);
  });

  it('solo hay regla de detalle para tipos que no son de la lista roja', () => {
    for (const tipo of Object.keys(REGLAS_DE_DETALLE)) {
      expect(['Viatico', 'Expense', 'EmployeePayment', 'User']).not.toContain(tipo);
    }
  });
});

describe('puedeAbrirElDetalle · matriz de URL y permisos', () => {
  const regla = REGLAS_DE_DETALLE.Activity!;

  it('sin rol de matriz cuentan solo los permisos; con rol, también la matriz', () => {
    expect(puedeAbrirElDetalle(conPermisos(1, [PERMISSIONS.ACTIVITIES_VIEW]), regla, 5)).toBe(true);
    expect(puedeAbrirElDetalle(conPermisos(1, [PERMISSIONS.AUDIT_VIEW]), regla, 5)).toBe(false);
    expect(puedeAbrirElDetalle(conPermisos(1, [PERMISSIONS.ACTIVITIES_VIEW], { roleKey: 'ing_campo' }), regla, 5)).toBe(true);
    // El cliente externo no tiene `/api/activities/:id` en su matriz, aunque su permiso diga otra cosa.
    expect(puedeAbrirElDetalle(conPermisos(1, [PERMISSIONS.ACTIVITIES_VIEW], { roleKey: 'cliente' }), regla, 5)).toBe(false);
  });

  it('un rol sin rol de la nueva matriz se resuelve por sus banderas viejas', () => {
    expect(puedeAbrirElDetalle(conPermisos(1, [PERMISSIONS.ACTIVITIES_VIEW], { orgRoleKey: 'director_commercial' }), regla, 5)).toBe(true);
    expect(puedeAbrirElDetalle(conPermisos(1, [PERMISSIONS.COTIZACIONES_ACCESS], { ingeniero: true }), REGLAS_DE_DETALLE.Cotizacion!, 5)).toBe(false);
    expect(puedeAbrirElDetalle(conPermisos(1, [PERMISSIONS.COTIZACIONES_ACCESS], { vendedor: true }), REGLAS_DE_DETALLE.Cotizacion!, 5)).toBe(true);
  });

  it('el superadministrador entra siempre; «todos los permisos» exige todos', () => {
    expect(puedeAbrirElDetalle({ id: 1, isSuperAdmin: true }, regla, 5)).toBe(true);
    const todos = { ruta: (id: number) => `/api/x/${id}`, permissions: ['a', 'b'] };
    expect(puedeAbrirElDetalle(conPermisos(1, ['a']), todos, 1)).toBe(false);
    expect(puedeAbrirElDetalle(conPermisos(1, ['a', 'b']), todos, 1)).toBe(true);
  });
});

describe('la matriz de URL que necesita el historial', () => {
  /**
   * Estas dos reglas van en `SHARED_SESSION_URL_RULES` (`common/rbac/url-matrix.ts`): hoy `/api/expediente/**` solo la
   * pasan los roles con lectura de toda la API, y ninguno puede escribir notas. La puerta de cada registro la
   * decide `ExpedienteService`, así que la matriz solo tiene que dejar llegar a toda persona con sesión.
   */
  const REGLAS_PROPUESTAS: UrlRule[] = [
    { path: '/api/expediente/*/*', methods: ['GET'], scope: 'read' },
    { path: '/api/expediente/*/*/notas', methods: ['POST'], scope: 'write' },
  ];

  it('dejan pasar leer el historial y escribir una nota de cualquier tipo, y nada más', () => {
    for (const tipo of ['Activity', 'cotizaciones', 'OperationalProject', 'VehicleAsset', 'ServiceClient']) {
      expect(checkUrlRules(REGLAS_PROPUESTAS, `/api/expediente/${tipo}/5`, 'GET').allowed).toBe(true);
      expect(checkUrlRules(REGLAS_PROPUESTAS, `/api/expediente/${tipo}/5?limite=20`, 'GET').allowed).toBe(true);
      expect(checkUrlRules(REGLAS_PROPUESTAS, `/api/expediente/${tipo}/5/notas`, 'POST').allowed).toBe(true);
    }
    expect(checkUrlRules(REGLAS_PROPUESTAS, '/api/expediente/Activity/5/notas', 'GET').allowed).toBe(false);
    expect(checkUrlRules(REGLAS_PROPUESTAS, '/api/expediente/Activity/5', 'POST').allowed).toBe(false);
    expect(checkUrlRules(REGLAS_PROPUESTAS, '/api/expediente/Activity/5', 'DELETE').allowed).toBe(false);
    expect(checkUrlRules(REGLAS_PROPUESTAS, '/api/hr/expediente/5', 'GET').allowed).toBe(false);
  });

  it('con ellas, una persona de campo llega a la regla del registro, que sigue decidiendo', async () => {
    const { servicio } = armarBase();
    // La matriz del propio rol deja ver la actividad; la del historial ya no estorba; el permiso decide.
    const ingeniero = conPermisos(60, [PERMISSIONS.ACTIVITIES_VIEW], { roleKey: 'ing_campo' });
    expect(checkUrlRules(REGLAS_PROPUESTAS, '/api/expediente/Activity/5', 'GET').allowed).toBe(true);
    expect(await servicio.puedeVer('Activity', 5, ingeniero, 1)).toBe(true);
    expect(await servicio.puedeVer('Cotizacion', 5, { ...ingeniero, permissions: [PERMISSIONS.COTIZACIONES_ACCESS] }, 1)).toBe(false);
  });
});

describe('permiso por registro · quién ve el historial', () => {
  it('el administrador de la consola ve el de cualquier registro que exista en su empresa, con montos', async () => {
    const { servicio } = armarBase();
    for (const tipo of ['Activity', 'Cotizacion', 'OperationalProject', 'ServiceClient', 'VehicleAsset', 'Viatico', 'Expense', 'EmployeePayment', 'User']) {
      const id = tipo === 'User' ? 3 : 5;
      expect(await servicio.acceso(tipo as never, id, admin, 1)).toEqual({ ver: true, verMontos: true, puedeComentar: true });
    }
  });

  it('la lista roja (dinero, nómina, personas) la ve solo un administrador, aunque sea auditor o vea el registro', async () => {
    const { servicio, prisma } = armarBase();
    const auditor = conPermisos(7, [PERMISSIONS.AUDIT_VIEW, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.COTIZACIONES_ACCESS], { accesos: ['precios.ver'] });
    for (const tipo of ['Viatico', 'Expense', 'EmployeePayment', 'User'] as const) {
      expect(await servicio.acceso(tipo, 5, auditor, 1)).toEqual({ ver: false, motivo: 'lista-roja' });
    }
    // No se consultó nada: ni siquiera se dice si existe.
    expect(prisma.viatico.findFirst).not.toHaveBeenCalled();
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
    expect(await servicio.puedeVer('viaticos', 5, auditor, 1)).toBe(false);
    expect(await servicio.puedeVer('viaticos', 5, admin, 1)).toBe(true);
  });

  it('actividad: la ve quien puede abrir su detalle', async () => {
    const { servicio } = armarBase();
    expect(await servicio.puedeVer('Activity', 5, conPermisos(40, [PERMISSIONS.ACTIVITIES_VIEW]), 1)).toBe(true);
    expect(await servicio.puedeVer('Activity', 5, conPermisos(40, [PERMISSIONS.CONSOLE_ACCESS]), 1)).toBe(true);
    // Solo ver la bitácora no abre una actividad.
    expect(await servicio.puedeVer('Activity', 5, conPermisos(40, [PERMISSIONS.AUDIT_VIEW]), 1)).toBe(false);
    expect(await servicio.puedeVer('Activity', 5, conPermisos(40, []), 1)).toBe(false);
    expect(await servicio.puedeVer('Activity', 5, null, 1)).toBe(false);
  });

  it('actividad: los roles que solo abren lo suyo ven el historial de lo suyo y de nadie más', async () => {
    const { servicio } = armarBase();
    const conta = (id: number) => conPermisos(id, [PERMISSIONS.ACTIVITIES_VIEW], { roleKey: 'contabilidad' });
    expect(await servicio.puedeVer('Activity', 5, conta(9), 1)).toBe(true); // responsable y quien la creó
    expect(await servicio.puedeVer('Activity', 5, conta(12), 1)).toBe(true); // en el equipo
    expect(await servicio.puedeVer('Activity', 5, conta(77), 1)).toBe(false);
    // Tere supervisa a todos (Adam, 24-12-2026).
    expect(await servicio.puedeVer('Activity', 5, conPermisos(77, [PERMISSIONS.ACTIVITIES_VIEW], { roleKey: 'rh' }), 1)).toBe(true);
    // Un rol de campo, que abre cualquier actividad, la ve.
    expect(await servicio.puedeVer('Activity', 5, conPermisos(77, [PERMISSIONS.ACTIVITIES_VIEW], { roleKey: 'ing_campo' }), 1)).toBe(true);
  });

  it('cotización: pide acceso a cotizaciones y poder verla; sin el servicio de «quién ve qué» no se abre', async () => {
    const { servicio, assertCotizacionVisible } = armarBase();
    const contador = conPermisos(21, [PERMISSIONS.COTIZACIONES_ACCESS]);
    expect(await servicio.puedeVer('Cotizacion', 5, contador, 1)).toBe(true);
    expect(assertCotizacionVisible).toHaveBeenCalledWith(5, contador, 1);
    expect(await servicio.puedeVer('Cotizacion', 5, conPermisos(21, [PERMISSIONS.AUDIT_VIEW]), 1)).toBe(false);

    assertCotizacionVisible.mockRejectedValueOnce(new NotFoundException('Cotización no encontrada'));
    expect(await servicio.puedeVer('Cotizacion', 5, contador, 1)).toBe(false);
    assertCotizacionVisible.mockRejectedValueOnce(new ForbiddenException());
    expect(await servicio.puedeVer('Cotizacion', 5, contador, 1)).toBe(false);
    // Un fallo de la base no se disfraza de «no la ves».
    assertCotizacionVisible.mockRejectedValueOnce(new Error('base caída'));
    await expect(servicio.puedeVer('Cotizacion', 5, contador, 1)).rejects.toThrow('base caída');

    const sinServicio = new ExpedienteService(armarBase().prisma as never);
    expect(await sinServicio.puedeVer('Cotizacion', 5, contador, 1)).toBe(false);
  });

  it('cotización: la matriz de URL del rol también cuenta', async () => {
    const { servicio } = armarBase();
    const permiso = [PERMISSIONS.COTIZACIONES_ACCESS];
    expect(await servicio.puedeVer('Cotizacion', 5, conPermisos(21, permiso, { roleKey: 'vendedor' }), 1)).toBe(true);
    expect(await servicio.puedeVer('Cotizacion', 5, conPermisos(21, permiso, { roleKey: 'rh' }), 1)).toBe(false);
  });

  it('proyecto, cliente y vehículo: el permiso de su detalle', async () => {
    const { servicio } = armarBase();
    expect(await servicio.puedeVer('OperationalProject', 5, conPermisos(2, [PERMISSIONS.CONSOLE_ACCESS]), 1)).toBe(true);
    expect(await servicio.puedeVer('OperationalProject', 5, conPermisos(2, [PERMISSIONS.ACTIVITIES_VIEW]), 1)).toBe(false);
    expect(await servicio.puedeVer('ServiceClient', 5, conPermisos(2, [PERMISSIONS.SUPPORT_VIEW]), 1)).toBe(true);
    expect(await servicio.puedeVer('ServiceClient', 5, conPermisos(2, [PERMISSIONS.SALES_VIEW]), 1)).toBe(false);
    expect(await servicio.puedeVer('VehicleAsset', 5, conPermisos(2, [PERMISSIONS.VEHICLES_REQUEST]), 1)).toBe(true);
    expect(await servicio.puedeVer('VehicleAsset', 5, conPermisos(2, [PERMISSIONS.VEHICLES_REVIEW]), 1)).toBe(false);
  });

  it('un registro que no existe, que es de otra empresa o que está borrado no se ve, ni siquiera el administrador', async () => {
    const { servicio } = armarBase();
    expect(await servicio.puedeVer('Activity', 999, admin, 1)).toBe(false);
    expect(await servicio.puedeVer('Activity', 6, admin, 1)).toBe(false); // existe, pero en la empresa 2
    expect(await servicio.puedeVer('Activity', 6, admin, 2)).toBe(true);
    expect(await servicio.puedeVer('Activity', 7, admin, 1)).toBe(false); // borrada
    expect(await servicio.puedeVer('Activity', 5, ver, 2)).toBe(false);
    expect(await servicio.puedeVer('Cotizacion', 6, ver, 1)).toBe(false);
    expect(await servicio.puedeVer('User', 50, admin, 1)).toBe(false); // persona de la otra empresa
    expect(await servicio.puedeVer('User', 3, admin, 1)).toBe(true);
    expect(await servicio.puedeVer('Activity', 0, admin, 1)).toBe(false);
    expect(await servicio.puedeVer('Activity', Number.NaN, admin, 1)).toBe(false);
  });

  it('un tipo sin expediente no se ve', async () => {
    const { servicio } = armarBase();
    expect(await servicio.puedeVer('inventado', 5, admin, 1)).toBe(false);
  });

  it('la consulta de existencia lleva la empresa y nunca pide más que el id (y lo que mira el detalle de la actividad)', async () => {
    const { servicio, prisma } = armarBase();
    await servicio.puedeVer('Cotizacion', 5, ver, 1);
    expect(prisma.cotizacion.findFirst).toHaveBeenCalledWith({ where: { id: 5, companyId: 1, deletedAt: null }, select: { id: true } });
    await servicio.puedeVer('User', 3, admin, 1);
    expect(prisma.user.findFirst).toHaveBeenCalledWith({ where: { id: 3, companyMemberships: { some: { companyId: 1 } } }, select: { id: true } });
  });

  it('un tipo sin regla de detalle se queda con la de la bitácora (audit.view) y sus candados de siempre', async () => {
    const { prisma } = armarBase();
    const sinReglas = { prisma, reglas: {} };
    const auditor = conPermisos(7, [PERMISSIONS.AUDIT_VIEW]);
    expect(await decidirAcceso(sinReglas, 'Activity', 5, auditor, 1)).toEqual({ ver: true, verMontos: true, puedeComentar: true });
    expect(await decidirAcceso(sinReglas, 'Activity', 5, conPermisos(7, [PERMISSIONS.ACTIVITIES_VIEW]), 1)).toEqual({ ver: false, motivo: 'no-visible' });
    fijarCompartimentada(true);
    expect(await decidirAcceso(sinReglas, 'Cotizacion', 5, auditor, 1)).toEqual({ ver: false, motivo: 'sin-precios' });
    expect(await decidirAcceso(sinReglas, 'Cotizacion', 5, { ...auditor, accesos: ['precios.ver'] }, 1)).toMatchObject({ ver: true, verMontos: true });
  });
});

describe('GET · el contrato exacto', () => {
  it('devuelve tipo, registroId, puedeComentar y las entradas de la más reciente a la más vieja, con textos listos', async () => {
    const { controlador, prisma } = armarBase();
    const respuesta = await runWithTenantAsync({ companyId: 1 }, () => controlador.historial('actividades', 5, undefined, 1, ver));
    // Se lee con la fecha de hoy del servidor; aquí se comprueba la forma con las fechas de 2026 ya fijadas más abajo.
    expect(Object.keys(respuesta).sort()).toEqual(['entradas', 'puedeComentar', 'registroId', 'tipo']);
    expect(respuesta.tipo).toBe('Activity');
    expect(respuesta.registroId).toBe(5);
    expect(respuesta.puedeComentar).toBe(true);
    expect(respuesta.entradas.map((e) => e.id)).toEqual([106, 105, 104, 103, 102, 101]);
    for (const e of respuesta.entradas) {
      expect(Object.keys(e).sort()).toEqual(['at', 'autor', 'campos', 'clase', 'id', 'motor', 'nota', 'origen', 'titulo']);
    }
    // El historial de la otra empresa, con el mismo id de registro, no entra.
    expect(JSON.stringify(respuesta)).not.toContain('otra empresa');
    expect((prisma.auditLog.findMany.mock.calls[0] as any)[0].where).toEqual({ entityType: 'Activity', entityId: 5, action: 'EXP', companyId: 1 });
  });

  it('las seis entradas de la muestra, con sus títulos, campos y textos', async () => {
    const { servicio } = armarBase();
    const r = await servicio.consultar('Activity', 5, 1, ver, 100, AHORA);
    expect(r).toEqual({
      tipo: 'Activity',
      registroId: 5,
      puedeComentar: true,
      entradas: [
        {
          id: 106, at: '2026-11-28T22:12:00.000Z', clase: 'cambio', origen: 'web', autor: { id: 8, nombre: 'Luis García' },
          titulo: 'cambió la entrega',
          campos: [{ campo: 'fechaMaxima', etiqueta: 'Entrega', antes: 'sáb 28 nov, 6:00 p.m.', despues: 'lun 30 nov, 6:00 p.m.' }],
          nota: null, motor: null,
        },
        {
          id: 105, at: '2026-11-28T16:07:00.000Z', clase: 'cambio', origen: 'app', autor: { id: 5, nombre: 'Marco Antonio Rosales' },
          titulo: 'la empezó',
          campos: [{ campo: 'estatus', etiqueta: 'Estado', antes: 'Asignada', despues: 'En proceso' }],
          nota: null, motor: null,
        },
        {
          id: 104, at: '2026-11-28T15:40:00.000Z', clase: 'comentario', origen: 'app', autor: { id: 5, nombre: 'Marco Antonio Rosales' },
          titulo: 'comentó', campos: [], nota: 'Faltan 6 de las 14 cámaras.', motor: null,
        },
        {
          id: 103, at: '2026-11-27T14:31:00.000Z', clase: 'cambio', origen: 'regla', autor: null,
          titulo: 'la reasignó sola',
          campos: [{ campo: 'responsableId', etiqueta: 'La lleva', antes: 'Rubén Ortega', despues: 'Marco Antonio Rosales' }],
          nota: 'El responsable anterior se dio de baja.', motor: 'R7',
        },
        {
          id: 102, at: '2026-11-27T14:02:00.000Z', clase: 'cambio', origen: 'web', autor: { id: 8, nombre: 'Luis García' },
          titulo: 'cambió dos datos',
          campos: [
            { campo: 'tiempoEstimadoMin', etiqueta: 'Tiempo', antes: '5 h', despues: '7 h' },
            { campo: 'complejidad', etiqueta: 'Complejidad', antes: 'Media', despues: 'Alta' },
          ],
          nota: null, motor: null,
        },
        {
          id: 101, at: '2026-11-26T23:48:00.000Z', clase: 'alta', origen: 'web', autor: { id: 8, nombre: 'Luis García' },
          titulo: 'la creó', campos: [], nota: null, motor: null,
        },
      ],
    });
  });

  it('cambia los ids por nombres con una sola consulta por clase, acotada a la empresa', async () => {
    const { servicio, prisma } = armarBase();
    await servicio.consultar('Activity', 5, 1, ver, 100, AHORA);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    const donde = (prisma.user.findMany.mock.calls[0] as any)[0];
    expect([...donde.where.id.in].sort()).toEqual([3, 5]);
    expect(donde.where.companyMemberships).toEqual({ some: { companyId: 1 } });
    expect(donde.select).toEqual({ id: true, nombre: true });
    // Nada de proyectos, clientes ni departamentos: no hubo ids de esas clases.
    expect(prisma.operationalProject.findMany).not.toHaveBeenCalled();
    expect(prisma.serviceClient.findMany).not.toHaveBeenCalled();
  });

  it('proyecto y cliente salen por su nombre, de la misma empresa', async () => {
    const { servicio, prisma, auditoria } = armarBase();
    auditoria.push({
      id: 500, createdAt: new Date('2026-11-28T22:45:00.000Z'), entityType: 'Activity', entityId: 5, action: 'EXP', companyId: 1, userId: 8,
      changes: { v: 1, clase: 'cambio', origen: 'web', campos: { projectId: { antes: null, despues: 40 }, clientId: { antes: 9, despues: 9999 } } },
    });
    const r = await servicio.consultar('Activity', 5, 1, ver, 100, AHORA);
    expect(r.entradas[0]!.campos).toEqual([
      { campo: 'projectId', etiqueta: 'Proyecto', antes: null, despues: 'Proyecto CCTV Bodega' },
      { campo: 'clientId', etiqueta: 'Cliente', antes: 'Distribuidora del Centro', despues: '#9999' },
    ]);
    expect((prisma.operationalProject.findMany.mock.calls[0] as any)[0].where).toEqual({ id: { in: [40] }, companyId: 1 });
    expect((prisma.serviceClient.findMany.mock.calls[0] as any)[0].where).toEqual({ id: { in: [9, 9999] }, companyId: 1 });
  });

  it('una persona de otra empresa o borrada sale como «#id»', async () => {
    const { servicio, auditoria } = armarBase();
    auditoria.push({
      id: 501, createdAt: new Date('2026-11-28T22:45:00.000Z'), entityType: 'Activity', entityId: 5, action: 'EXP', companyId: 1, userId: 8,
      changes: { v: 1, clase: 'cambio', origen: 'web', campos: { responsableId: { antes: 50, despues: 5 } } },
    });
    const r = await servicio.consultar('Activity', 5, 1, ver, 100, AHORA);
    expect(r.entradas[0]!.campos[0]).toMatchObject({ antes: '#50', despues: 'Marco Antonio Rosales' });
  });

  it('si no se pueden leer los nombres, el historial sale igual con «#id»', async () => {
    const { servicio, prisma } = armarBase();
    prisma.user.findMany.mockRejectedValueOnce(new Error('base lenta'));
    const r = await servicio.consultar('Activity', 5, 1, ver, 100, AHORA);
    expect(r.entradas).toHaveLength(6);
    expect(r.entradas.find((e) => e.id === 103)!.campos[0]).toMatchObject({ antes: '#3', despues: '#5' });
  });

  it('otra empresa no ve nada: el registro de la empresa 1 es 404 para la 2, y su historial nunca se consulta', async () => {
    const { servicio, prisma } = armarBase();
    await expect(servicio.consultar('Activity', 5, 2, admin, 100, AHORA)).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.consultar('Activity', 5, 2, ver, 100, AHORA)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
    // Y un registro con el mismo id en las dos empresas solo trae el historial de la empresa de quien pregunta.
    const base = armarBase();
    base.registros['activity']!.push({ id: 5, companyId: 2, responsableId: 1, creadoPorId: 1, assignees: [] });
    const dos = await base.servicio.consultar('Activity', 5, 2, admin, 100, AHORA);
    expect(dos.entradas.map((e) => e.nota)).toEqual(['Esto es de la otra empresa.']);
  });

  it('403 en la lista roja para quien no es administrador, 404 si no puede abrir el registro, 400 si el tipo no tiene expediente', async () => {
    const { servicio } = armarBase();
    await expect(servicio.consultar('viaticos', 5, 1, ver, 100, AHORA)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(servicio.consultar('Activity', 5, 1, conPermisos(40, []), 100, AHORA)).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.consultar('Activity', 999, 1, admin, 100, AHORA)).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.consultar('inventado', 5, 1, admin, 100, AHORA)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('el límite llega a la consulta, entre 1 y 500', async () => {
    const { controlador, prisma } = armarBase();
    await controlador.historial('actividades', 5, '20', 1, ver);
    expect((prisma.auditLog.findMany.mock.calls.at(-1) as any)[0].take).toBe(20);
    await controlador.historial('actividades', 5, undefined, 1, ver);
    expect((prisma.auditLog.findMany.mock.calls.at(-1) as any)[0].take).toBe(100);
    await controlador.historial('actividades', 5, '9999', 1, ver);
    expect((prisma.auditLog.findMany.mock.calls.at(-1) as any)[0].take).toBe(500);
    await expect(controlador.historial('actividades', 5, undefined, null, ver)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('GET · montos ocultos', () => {
  const sinPrecios = conPermisos(21, [PERMISSIONS.COTIZACIONES_ACCESS]);
  const conPrecios = conPermisos(22, [PERMISSIONS.COTIZACIONES_ACCESS], { accesos: ['precios.ver'] });

  it('con «quién ve qué» prendido y sin «Ver precios», los campos de dinero no salen ni delatan el cambio', async () => {
    fijarCompartimentada(true);
    const { servicio } = armarBase();
    const r = await servicio.consultar('Cotizacion', 5, 1, sinPrecios, 100, AHORA);
    expect(r.puedeComentar).toBe(true);
    expect(r.entradas.map((e) => e.id)).toEqual([302]);
    expect(r.entradas[0]).toMatchObject({ titulo: 'la envió', campos: [{ campo: 'status', etiqueta: 'Estado', antes: 'Borrador', despues: 'Enviada' }] });
    expect(JSON.stringify(r)).not.toMatch(/1,?500|1,?000|Total/);
  });

  it('con «Ver precios» sale el dinero con formato', async () => {
    fijarCompartimentada(true);
    const { servicio } = armarBase();
    const r = await servicio.consultar('Cotizacion', 5, 1, conPrecios, 100, AHORA);
    expect(r.entradas.map((e) => e.id)).toEqual([302, 301]);
    expect(r.entradas[1]).toMatchObject({
      titulo: 'cambió el total',
      campos: [{ campo: 'total', etiqueta: 'Total', antes: '$1,000.00', despues: '$1,500.50' }],
    });
  });

  it('con las reglas apagadas todo se ve como antes; prendidas, el dinero de una cotización lo ve la plataforma o quien tiene ese acceso', async () => {
    const { servicio } = armarBase();
    expect((await servicio.consultar('Cotizacion', 5, 1, sinPrecios, 100, AHORA)).entradas).toHaveLength(2);
    expect((await servicio.consultar('Cotizacion', 5, 1, admin, 100, AHORA)).entradas).toHaveLength(2);
    fijarCompartimentada(true);
    expect((await servicio.consultar('Cotizacion', 5, 1, { ...admin, isSuperAdmin: true }, 100, AHORA)).entradas).toHaveLength(2);
    // El administrador de una empresa sin acceso a precios ve lo mismo que le enseña el detalle: sin montos.
    const paraAdminSinPrecios = (await servicio.consultar('Cotizacion', 5, 1, admin, 100, AHORA)).entradas;
    expect(JSON.stringify(paraAdminSinPrecios)).not.toContain('$');
    expect((await servicio.consultar('Viatico', 5, 1, admin, 100, AHORA)).entradas[0]!.campos[0]).toMatchObject({ etiqueta: 'Monto aprobado', antes: '$100.00', despues: '$250.00' });
  });
});

describe('POST · notas', () => {
  const marco = conPermisos(5, [PERMISSIONS.ACTIVITIES_VIEW]);

  it('guarda la nota de quien puede ver el registro y devuelve la entrada con la forma del contrato', async () => {
    const { controlador, auditoria } = armarBase();
    const entrada = await controlador.comentar('actividades', 5, { nota: 'Llegan el lunes.' }, 1, marco);
    expect(entrada).toEqual({
      id: expect.any(Number), at: AHORA.toISOString(), clase: 'comentario', origen: 'web',
      autor: { id: 5, nombre: 'Marco Antonio Rosales' }, titulo: 'comentó', campos: [], nota: 'Llegan el lunes.', motor: null,
    });
    // Quedó en la empresa correcta, con su autor y sin campos.
    const guardada = auditoria.at(-1)!;
    expect(guardada).toMatchObject({ entityType: 'Activity', entityId: 5, action: 'EXP', source: 'expediente', companyId: 1, userId: 5 });
    expect(guardada['changes']).toEqual({ v: 1, clase: 'comentario', origen: 'web', nota: 'Llegan el lunes.' });
  });

  it('un comentario desde la app queda con origen «app» y se ve en el historial', async () => {
    const { controlador, servicio } = armarBase();
    await runWithTenantAsync({ companyId: 1, userAgent: 'NexaraApp/1.4.0 (Android 14; SM-A536B)' }, () =>
      controlador.comentar('Activity', 5, { nota: 'Desde la obra.' }, 1, conPermisos(8, [PERMISSIONS.ACTIVITIES_VIEW])),
    );
    const r = await servicio.consultar('Activity', 5, 1, ver, 100, AHORA);
    expect(r.entradas[0]).toMatchObject({ clase: 'comentario', origen: 'app', nota: 'Desde la obra.', autor: { id: 8, nombre: 'Luis García' } });
  });

  it('en una cotización lleva la misma regla de quién la ve', async () => {
    const { controlador, assertCotizacionVisible, auditoria } = armarBase();
    const contador = conPermisos(5, [PERMISSIONS.COTIZACIONES_ACCESS]);
    const e = await controlador.comentar('cotizaciones', 5, { nota: 'Pendiente de firma.' }, 1, contador);
    expect(e.titulo).toBe('comentó');
    expect(assertCotizacionVisible).toHaveBeenCalled();
    const antes = auditoria.length;
    assertCotizacionVisible.mockRejectedValueOnce(new NotFoundException('Cotización no encontrada'));
    await expect(controlador.comentar('cotizaciones', 5, { nota: 'No debería guardarse.' }, 1, contador)).rejects.toBeInstanceOf(NotFoundException);
    expect(auditoria).toHaveLength(antes);
  });

  it('sin permiso para ver el registro: 404 y no se guarda nada; lista roja sin ser administrador: 403', async () => {
    const { controlador, auditoria } = armarBase();
    const antes = auditoria.length;
    await expect(controlador.comentar('actividades', 5, { nota: 'Hola' }, 1, conPermisos(40, [PERMISSIONS.AUDIT_VIEW]))).rejects.toBeInstanceOf(NotFoundException);
    await expect(controlador.comentar('viaticos', 5, { nota: 'Hola' }, 1, ver)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controlador.comentar('inventado', 5, { nota: 'Hola' }, 1, admin)).rejects.toBeInstanceOf(BadRequestException);
    expect(auditoria).toHaveLength(antes);
    // El administrador sí puede escribir en la lista roja.
    await expect(controlador.comentar('viaticos', 5, { nota: 'Revisado' }, 1, admin)).resolves.toMatchObject({ clase: 'comentario' });
  });

  it('otra empresa no puede escribir en un registro ajeno', async () => {
    const { controlador, auditoria } = armarBase();
    const antes = auditoria.length;
    await expect(controlador.comentar('actividades', 5, { nota: 'Hola' }, 2, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(auditoria).toHaveLength(antes);
  });

  it('el servicio no guarda una nota vacía ni de más de 500 caracteres aunque llegue sin validar', async () => {
    const { servicio, auditoria } = armarBase();
    const antes = auditoria.length;
    for (const nota of ['', '    ', 'x'.repeat(501)]) {
      await expect(servicio.comentar('Activity', 5, nota, 1, marco)).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(servicio.comentar('Activity', 5, 'x'.repeat(500), 1, marco)).resolves.toMatchObject({ nota: 'x'.repeat(500) });
    expect(auditoria).toHaveLength(antes + 1);
  });

  it('sin sesión con id no se escribe', async () => {
    const { servicio } = armarBase();
    await expect(servicio.comentar('Activity', 5, 'Hola', 1, { permissions: [PERMISSIONS.ACTIVITIES_VIEW] })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('con el historial apagado o en modo observar, la nota no se pierde en silencio: 503', async () => {
    for (const modo of ['apagado', 'observar']) {
      reiniciarCachePiloto();
      const { servicio, auditoria } = armarBase({ modo });
      await expect(servicio.comentar('Activity', 5, 'Hola', 1, marco)).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(auditoria.some((f) => f['changes']?.nota === 'Hola')).toBe(false);
    }
  });

  it('un error de la base al guardar la nota se avisa, no se calla', async () => {
    const { servicio, prisma } = armarBase();
    prisma.auditLog.create.mockRejectedValueOnce(new Error('base caída'));
    await expect(servicio.comentar('Activity', 5, 'Hola', 1, marco)).rejects.toThrow('base caída');
  });

  it('frena el abuso: más de 20 notas por minuto de la misma persona dan 429', async () => {
    const { controlador } = armarBase();
    const insistente = conPermisos(9001, [PERMISSIONS.ACTIVITIES_VIEW]);
    for (let i = 0; i < 20; i += 1) await controlador.comentar('Activity', 5, { nota: `nota ${i}` }, 1, insistente);
    const error = await controlador.comentar('Activity', 5, { nota: 'una más' }, 1, insistente).catch((e) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    // Otra persona no se ve afectada.
    await expect(controlador.comentar('Activity', 5, { nota: 'hola' }, 1, conPermisos(9002, [PERMISSIONS.ACTIVITIES_VIEW]))).resolves.toBeDefined();
  });
});

describe('POST · validación del cuerpo (de 1 a 500 caracteres, ya recortada)', () => {
  const errores = async (cuerpo: unknown) => validate(plainToInstance(NotaExpedienteDto, cuerpo as object));
  const nota = (cuerpo: unknown) => (plainToInstance(NotaExpedienteDto, cuerpo as object) as NotaExpedienteDto).nota;

  it('acepta de 1 a 500 caracteres', async () => {
    expect(await errores({ nota: 'a' })).toHaveLength(0);
    expect(await errores({ nota: 'x'.repeat(500) })).toHaveLength(0);
  });

  it('rechaza vacía, solo espacios, de 501, sin nota o que no sea texto', async () => {
    expect(await errores({ nota: '' })).toHaveLength(1);
    expect(await errores({ nota: '    \n  ' })).toHaveLength(1);
    expect(await errores({ nota: 'x'.repeat(501) })).toHaveLength(1);
    expect(await errores({})).toHaveLength(1);
    expect(await errores({ nota: 12 })).toHaveLength(1);
    expect(await errores({ nota: null })).toHaveLength(1);
  });

  it('recorta los espacios de los lados antes de contar', async () => {
    expect(nota({ nota: '   hola   ' })).toBe('hola');
    expect(await errores({ nota: `  ${'x'.repeat(500)}  ` })).toHaveLength(0);
    expect(await errores({ nota: `  ${'x'.repeat(501)}  ` })).toHaveLength(1);
  });

  it('el mensaje de error es claro y en español', async () => {
    const [e] = await errores({ nota: 'x'.repeat(501) });
    expect(Object.values(e!.constraints ?? {})).toEqual(['La nota debe tener de 1 a 500 caracteres.']);
  });
});

describe('la matriz REAL de URL ya deja pasar el historial a todo el personal', () => {
  it('cualquier rol interno llega al GET y al POST de notas; la regla por registro decide después', () => {
    for (const rol of ['ing_campo', 'ing_soporte', 'administrativo', 'coord_operaciones', 'rh', 'ceo']) {
      expect(`${rol} GET ${checkUrlAccess(rol as never, '/api/expediente/Activity/5', 'GET').allowed}`).toBe(`${rol} GET true`);
      expect(`${rol} POST ${checkUrlAccess(rol as never, '/api/expediente/Activity/5/notas', 'POST').allowed}`).toBe(`${rol} POST true`);
    }
  });

  it('no abre nada más con ese prefijo', () => {
    expect(checkUrlAccess('ing_campo' as never, '/api/expediente/Activity/5', 'DELETE').allowed).toBe(false);
    expect(checkUrlAccess('ing_campo' as never, '/api/expediente/Activity/5/notas', 'GET').allowed).toBe(false);
    expect(checkUrlAccess('ing_campo' as never, '/api/expediente/Activity', 'GET').allowed).toBe(false);
  });
});

describe('bordes del permiso por registro', () => {
  it('un id que no cabe en la base no existe: no se ve y no revienta', async () => {
    const { servicio } = armarBase();
    expect(await servicio.puedeVer('Activity', 99_999_999_999, admin, 1)).toBe(false);
  });
});

describe('POST · la misma nota dos veces seguidas es una sola', () => {
  const marco = conPermisos(5, [PERMISSIONS.ACTIVITIES_VIEW]);

  it('un doble toque (o el reenvío de la cola) devuelve la nota ya guardada, sin escribir otra', async () => {
    const { controlador, auditoria } = armarBase();
    const antes = auditoria.length;
    const primera = await controlador.comentar('actividades', 5, { nota: 'Llegan el lunes.' }, 1, marco);
    const segunda = await controlador.comentar('actividades', 5, { nota: 'Llegan el lunes.' }, 1, marco);
    expect(auditoria.length).toBe(antes + 1);
    expect(segunda.id).toBe(primera.id);
    // Otro texto sí es otra nota.
    await controlador.comentar('actividades', 5, { nota: 'Ya llegaron.' }, 1, marco);
    expect(auditoria.length).toBe(antes + 2);
  });
});
