import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../../auth/auth.service';
import { isCeoEquivalentEmail, isSuperAdminEmail } from '../platform-accounts';
import { RbacGuard } from '../rbac.guard';
import { EditaElProyectoGuard } from '../../projects/edita-el-proyecto.guard.js';
import { PERMISOS_SOLO_VIATICOS_Y_VEHICULOS } from './solo-lo-suyo';
import { UrlAccessGuard } from './url-access.guard';
import { checkUrlAccess } from './url-matrix';
import { CostosVehiculosController } from '../../costos/vehiculos/costos-vehiculos.controller';
import { CotizacionesController } from '../../cotizaciones/cotizaciones.controller';
import { EmployeePaymentsController } from '../../employee-payments/employee-payments.controller';
import { ExpensesController } from '../../expenses/expenses.controller';
import { ProyectosProfesionalController } from '../../projects/proyectos-profesional.controller';
import { ToolRequestsController } from '../../tool-requests/tool-requests.controller';
import { VehiclesController } from '../../vehicles/vehicles.controller';
import { accesoVehiculos } from '../../vehicles/acceso-vehiculos';
import { VehiculosEstatusController } from '../../vehicles/vehiculos-estatus.controller';
import { ViaticosController } from '../../viaticos/viaticos.controller';
import { StockController } from '../../warehouse/stock.controller';
import { WarehouseController } from '../../warehouse/warehouse.controller';
import { WorkflowController } from '../../workflow/workflow.controller';

/**
 * Lo que cada persona debe poder hacer desde la app, con las guardas reales de cada ruta.
 *
 * Adam (04-11-2026): «al CEO le aparece para escanear una herramienta [...] debería ver todo lo
 * relacionado a lo administrativo», «el que debe dar de alta es Iván» y «la gente debe poder solamente
 * solicitar préstamos». Antes la app ofrecía acciones que aquí se negaban y nadie se enteraba: Iván no
 * podía ni ver existencias, y salir con un vehículo solo le funcionaba a dos roles.
 *
 * Las reglas dentro de cada servicio (que sea lo propio, el paso de la cadena) no se miden aquí.
 */
const CONTROLADORES: Array<[string, any]> = [
  ['stock', StockController],
  ['warehouse', WarehouseController],
  ['tool-requests', ToolRequestsController],
  ['vehicles/ficha', CostosVehiculosController],
  ['vehicles', VehiculosEstatusController],
  ['vehicles', VehiclesController],
  ['viatics', ViaticosController],
  ['employee-payments', EmployeePaymentsController],
  ['workflow', WorkflowController],
  ['proyectos', ProyectosProfesionalController],
  ['expenses', ExpensesController],
  ['cotizaciones', CotizacionesController],
];
const VERBOS: Record<number, string> = { 0: 'GET', 1: 'POST', 2: 'PUT', 3: 'DELETE', 4: 'PATCH' };

const rutas: Array<{ verbo: string; patron: RegExp; handler: any; guardas: any[] }> = [];
for (const [prefijo, Controlador] of CONTROLADORES) {
  const deClase = Reflect.getMetadata('__guards__', Controlador) ?? [];
  for (const nombre of Object.getOwnPropertyNames(Controlador.prototype)) {
    const handler = Controlador.prototype[nombre];
    if (nombre === 'constructor' || typeof handler !== 'function') continue;
    const verbo = Reflect.getMetadata('method', handler);
    const ruta = Reflect.getMetadata('path', handler);
    if (verbo === undefined || ruta === undefined) continue;
    const completa = `${prefijo}/${String(ruta).replace(/^\//, '')}`.replace(/\/$/, '');
    rutas.push({
      verbo: VERBOS[verbo],
      patron: new RegExp('^' + completa.replace(/:[A-Za-z]+/g, '[^/]+') + '$'),
      handler,
      guardas: [...deClase, ...(Reflect.getMetadata('__guards__', handler) ?? [])],
    });
  }
}

const reflector = new Reflector();
const auth: any = Object.create(AuthService.prototype);

function usuario(email: string, roleKey: string) {
  const isSuperAdmin = isSuperAdminEmail(email) || isCeoEquivalentEmail(email);
  const u: any = { id: 99, email, roleKey, role: { key: roleKey }, isSuperAdmin };
  u.permissions = auth.resolveUserPermissions(u, isSuperAdmin);
  return u;
}

async function pasa(user: any, llamada: string): Promise<boolean> {
  const [verbo, ruta] = llamada.split(' ');
  const r = rutas.find((x) => x.verbo === verbo && x.patron.test(ruta));
  if (!r) throw new Error(`Sin ruta en el servidor: ${llamada}`);
  const url = `/api/${ruta}`;
  const req = { user, method: verbo, originalUrl: url, url, body: {} };
  const ctx: any = {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => r.handler,
    getClass: () => class {},
  };
  try {
    for (const G of r.guardas) {
      // `EditaElProyectoGuard` consulta quién lleva el proyecto: aquí nadie de la tabla lo lleva.
      const g =
        G === RbacGuard
          ? new RbacGuard(reflector)
          : G === UrlAccessGuard
            ? new UrlAccessGuard()
            : G === EditaElProyectoGuard
              ? new EditaElProyectoGuard(reflector, { operationalProject: { findUnique: async () => null } } as never)
              : new G();
      await g.canActivate(ctx);
    }
    return true;
  } catch (e) {
    if (e instanceof ForbiddenException) return false;
    throw e;
  }
}

async function revisar(user: any, si: string[], no: string[]) {
  const faltan: string[] = [];
  const sobran: string[] = [];
  for (const l of si) if (!(await pasa(user, l))) faltan.push(l);
  for (const l of no) if (await pasa(user, l)) sobran.push(l);
  expect({ faltan, sobran }).toEqual({ faltan: [], sobran: [] });
}

/** Lo que cualquiera del personal hace desde el teléfono. */
const DE_TODO_EL_PERSONAL = [
  'GET tool-requests/kits/my',
  'GET tool-requests/my-requests',
  'GET tool-requests/inventory/search',
  'POST tool-requests',
  'POST tool-requests/1/renewal-request',
  'POST tool-requests/kits/1/report',
  'GET vehicles/mis-vehiculos',
  'POST vehicles/inventory/1/checkout',
  'POST vehicles/inventory/1/return',
  'POST vehicles/ficha/1/cargas',
  'GET viatics',
  'POST viatics',
  'PATCH viatics/1/comprobar',
  'PUT viatics/1/reparto',
  // Quien pidió algo lo corrige o lo cancela mientras nadie lo toque (el servicio revisa que sea suyo y siga pendiente).
  'PATCH viatics/1',
  'POST viatics/1/cancelar',
  'POST vehicles/1/cancelar',
  'POST vehicles/1/cambiar-hora',
  // Quien trae un vehículo pide más tiempo y reporta un golpe (24-12-2026).
  'POST vehicles/prestamos/1/pedir-extension',
  'POST vehicles/prestamos/1/liberar',
  'POST vehicles/unidades/1/reportar',
];

/** Lo de quien gestiona vehículos, en la pantalla «Vehículos». */
const GESTIONAR_VEHICULOS = [
  'GET vehicles/estatus',
  'GET vehicles/flotilla/1',
  'GET vehicles/ficha/1',
  'GET vehicles/incidencias',
  'PATCH vehicles/1/approve',
  'POST vehicles/prestamos/asignar',
  'POST vehicles/prestamos/1/extension',
  'POST vehicles/unidades/1/reportar',
  'POST vehicles/prestamos/1/liberar',
  'POST vehicles/1/start-use',
  'POST vehicles/1/end-use',
  'POST vehicles/inventory/1/return',
];

const LO_DE_ALMACEN = [
  'POST stock/products/por-codigo',
  'POST stock/movements',
  'POST stock/movements/por-codigo',
  'POST stock/lots',
];
const LO_DE_HERRAMIENTAS = [
  'POST tool-requests/inventory',
  'POST tool-requests/1/approve',
  'POST tool-requests/1/reject',
  'POST tool-requests/1/deliver',
  'POST tool-requests/1/return',
  'POST tool-requests/kits/assign',
  'GET tool-requests/kits/users',
  'GET tool-requests/kits/personas',
  'GET tool-requests/kits/inspecciones/pendientes',
  'GET tool-requests/pickup/pendientes',
  'GET tool-requests/renewals/pending',
  'POST tool-requests/renewals/1/approve',
  'POST tool-requests/renewals/1/reject',
  'POST tool-requests/1/mover-devolucion',
  'POST tool-requests/1/recordar',
  'PUT tool-requests/inventory/1',
  'POST tool-requests/inventory/1/replace',
  'POST tool-requests/inventory/codigos/completar',
];
/** Consultar herramientas sin administrarlas: la portada, el inventario con quién trae cada una y los préstamos. */
const CONSULTAR_HERRAMIENTAS = ['GET tool-requests/resumen', 'GET tool-requests/inventory', 'GET tool-requests'];
const LO_DE_DINERO = ['GET employee-payments', 'POST employee-payments', 'PATCH employee-payments/1/pagado'];
const BORRAR = ['DELETE tool-requests/1', 'DELETE vehicles/inventory/1', 'DELETE employee-payments/1'];

describe('la app, persona por persona, contra las guardas reales', () => {
  beforeAll(() => {
    Object.getPrototypeOf(RbacGuard.prototype).canActivate = async () => true;
  });

  it('Christian: todo lo administrativo, y Pagos', async () => {
    await revisar(
      usuario('gerencia@nexara.com.mx', 'ceo'),
      [
        ...LO_DE_DINERO,
        ...LO_DE_ALMACEN,
        'GET stock/levels',
        'GET stock/movements',
        'GET tool-requests',
        'GET tool-requests/inventory',
        'GET tool-requests/status/PENDING',
        'GET vehicles/flotilla',
        'PATCH vehicles/1/approve',
        'POST viatics/assign',
        'PATCH viatics/1/approve',
        'GET workflow/my-pending',
        'PATCH proyectos/1/estado',
      ],
      [],
    );
  });

  it('el CEO sin acceso total (la cuenta de revisión de tiendas) lee lo de dirección y no escribe', async () => {
    await revisar(
      usuario('play.review@nexara.com.mx', 'ceo'),
      [
        'GET stock/levels',
        'GET tool-requests',
        'GET tool-requests/inventory',
        'GET tool-requests/status/PENDING',
        'GET vehicles/flotilla',
        'GET viatics',
        'GET expenses',
        'GET proyectos',
        'GET proyectos/1',
      ],
      ['POST stock/movements', 'POST tool-requests/inventory', 'POST employee-payments'],
    );
  });

  it('Iván: da de alta y opera almacén y herramientas, sin borrar ni tocar dinero', async () => {
    await revisar(
      usuario('administracion.ventas@nexara.com.mx', 'ing_campo'),
      [
        ...DE_TODO_EL_PERSONAL,
        ...LO_DE_ALMACEN,
        ...LO_DE_HERRAMIENTAS,
        'GET stock/levels',
        'GET stock/movements',
        'GET tool-requests',
        'GET tool-requests/inventory',
        'GET tool-requests/status/PENDING',
        'PATCH vehicles/inventory/1',
      ],
      [...LO_DE_DINERO, ...BORRAR, 'POST viatics/assign', 'PATCH vehicles/1/approve', 'POST vehicles/inventory'],
    );
  });

  it.each([
    ['otro de campo', 'tecnico@example.com', 'ing_campo'],
    ['soporte', 'soporte@example.com', 'ing_soporte'],
  ])('%s: pide y usa, no administra', async (_n, email, rol) => {
    await revisar(
      usuario(email, rol),
      DE_TODO_EL_PERSONAL,
      [...LO_DE_DINERO, ...LO_DE_ALMACEN, ...BORRAR, 'POST tool-requests/inventory', 'POST vehicles/inventory', 'POST viatics/assign', 'GET stock/levels', 'POST expenses/1/cancelar', 'PATCH expenses/1'],
    );
  });

  it('administración: lo de todos, consulta almacén y registra gastos', async () => {
    await revisar(
      usuario('daniela@example.com', 'administrativo'),
      [...DE_TODO_EL_PERSONAL, 'GET stock/levels', 'GET expenses', 'POST expenses', 'POST expenses/1/cancelar', 'PATCH expenses/1', 'GET workflow/my-pending', 'GET proyectos/1'],
      [...LO_DE_DINERO, ...LO_DE_ALMACEN, ...BORRAR, 'POST tool-requests/inventory', 'POST viatics/assign'],
    );
  });

  it('encargado de instalación: lo de todos, consulta almacén, asigna viáticos y aprueba vehículos', async () => {
    await revisar(
      usuario('operaciones@nexara.com.mx', 'coord_operaciones'),
      [...DE_TODO_EL_PERSONAL, 'GET stock/levels', 'POST viatics/assign', 'PATCH vehicles/1/approve', 'PATCH vehicles/inventory/1', 'GET proyectos/1', 'PATCH proyectos/1/estado'],
      [...LO_DE_DINERO, ...LO_DE_ALMACEN, 'POST vehicles/inventory'],
    );
  });

  it('encargado de soporte y arquitecto: lo de todos, sin administrar almacén ni dinero', async () => {
    for (const [email, rol] of [
      ['jose.ramirez@nexara.com.mx', 'enc_soporte'],
      ['josue@example.com', 'arquitecto'],
    ]) {
      await revisar(usuario(email, rol), DE_TODO_EL_PERSONAL, [...LO_DE_DINERO, ...LO_DE_ALMACEN, 'POST tool-requests/inventory']);
    }
  });

  it('herramientas: las cuentas que hacen lo del CEO y el encargado administran; los mandos consultan; los demás solo piden', async () => {
    for (const [email, rol] of [
      ['getzemani.delvalle@nexara.com.mx', 'ceo'],
      ['claudia.bernal@nexara.com.mx', 'ceo'],
      ['administracion.ventas@nexara.com.mx', 'ing_campo'],
    ]) {
      await revisar(usuario(email, rol), [...CONSULTAR_HERRAMIENTAS, ...LO_DE_HERRAMIENTAS], []);
    }
    for (const rol of ['dir_admin', 'dir_operaciones', 'arquitecto', 'coord_operaciones']) {
      await revisar(usuario('mando@example.com', rol), [...CONSULTAR_HERRAMIENTAS, 'POST tool-requests'], [
        'POST tool-requests/1/approve',
        'POST tool-requests/1/deliver',
        'POST tool-requests/1/mover-devolucion',
        'POST tool-requests/inventory',
        'GET tool-requests/renewals/pending',
      ]);
    }
    for (const rol of ['ing_campo', 'ing_soporte', 'enc_soporte', 'administrativo', 'vendedor', 'rh', 'contabilidad']) {
      await revisar(usuario('persona@example.com', rol), ['POST tool-requests', 'GET tool-requests/my-requests'], CONSULTAR_HERRAMIENTAS);
    }
  });

  it('Lizeth solo ve viáticos y vehículos, y sus propias tareas (Adam, 28-12-2026)', async () => {
    const liz = usuario('lizeth.antonio@nexara.com.mx', 'coord_admin');
    await revisar(
      liz,
      [...GESTIONAR_VEHICULOS, 'GET viatics', 'POST viatics', 'POST viatics/assign', 'POST viatics/assign/lote', 'POST viatics/1/revertir', 'PATCH viatics/1/pagado'],
      [
        'GET stock/levels',
        'POST warehouse',
        'POST tool-requests',
        'GET tool-requests/kits/users',
        'GET employee-payments',
        'PATCH employee-payments/1/pagado',
        'GET proyectos',
        'GET expenses',
        'POST expenses',
        'PATCH expenses/1/approve',
        'GET cotizaciones',
        'POST cotizaciones',
      ],
    );
    expect([...liz.permissions].sort()).toEqual([...PERMISOS_SOLO_VIATICOS_Y_VEHICULOS].sort());
    for (const ruta of ['/api/crm/leads', '/api/ventas/clientes', '/api/accounting/dinero', '/api/users', '/api/users/roles', '/api/hr/incidencias', '/api/servicios', '/api/operativo/actividades', '/api/costos/proyectos/1', '/api/cctv-disenos', '/api/evidences', '/api/procurement/requisitions', '/api/desempeno', '/api/exports/reportes']) {
      expect([ruta, checkUrlAccess('coord_admin', ruta, 'GET').allowed]).toEqual([ruta, false]);
    }
    for (const ruta of ['/api/chat/channels', '/api/notifications', '/api/me/activities', '/api/attendance/today', '/api/users/me', '/api/asignaciones/actividades', '/api/viatics/panel', '/api/gestion-viaticos/bandeja']) {
      expect([ruta, checkUrlAccess('coord_admin', ruta, 'GET').allowed]).toEqual([ruta, true]);
    }
  });

  it('la gestora de vehículos y los mandos de operaciones: préstamo, extensión, reporte y regreso', async () => {
    for (const [email, rol] of [
      ['gestora@example.com', 'coord_admin'],
      ['supervisor@example.com', 'dir_operaciones'],
      ['administracion@example.com', 'dir_admin'],
      ['coordinador@example.com', 'coord_operaciones'],
      ['gerencia@nexara.com.mx', 'ceo'],
    ]) {
      await revisar(usuario(email, rol), GESTIONAR_VEHICULOS, []);
    }
  });

  it('quien no gestiona vehículos no presta, no extiende ni aprueba', async () => {
    for (const rol of ['arquitecto', 'administrativo', 'ing_campo', 'ing_soporte', 'enc_soporte', 'vendedor', 'rh', 'contabilidad']) {
      await revisar(usuario('persona@example.com', rol), [], [
        'PATCH vehicles/1/approve',
        'POST vehicles/prestamos/asignar',
        'POST vehicles/prestamos/1/extension',
      ]);
    }
  });

  it('«acceso» dice lo mismo que las guardas: ningún rol ve un botón de Vehículos que le conteste 403', async () => {
    const roles = ['ceo', 'dir_admin', 'dir_operaciones', 'coord_admin', 'administrativo', 'coord_operaciones', 'arquitecto', 'ing_campo', 'ing_soporte', 'enc_soporte', 'vendedor', 'rh', 'contabilidad'];
    const personas = [...roles.map((r) => usuario('persona@example.com', r)), usuario('administracion.ventas@nexara.com.mx', 'ing_campo')];
    for (const u of personas) {
      const a = accesoVehiculos(u);
      const real = { gestiona: await pasa(u, 'POST vehicles/prestamos/1/extension'), inventario: await pasa(u, 'PATCH vehicles/inventory/1') };
      expect({ rol: u.roleKey, ...a }).toEqual({ rol: u.roleKey, ...real });
    }
  });
});
