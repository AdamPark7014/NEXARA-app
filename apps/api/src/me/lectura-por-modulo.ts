import { PERMISSIONS } from '../common/permissions.js';
import { checkUrlAccess } from '../common/rbac/url-matrix.js';
import type { RoleKey } from '../common/rbac/roles.v2.js';
import { esContadora, esGestora } from '../gestion-viaticos/gestion-viaticos.helpers.js';
import { papelEnIncidencias } from '../hr/incidencias/incidencias-reglas.js';

/**
 * Un módulo sale en el menú solo si quien entra puede LEER su lista (07-12-2026).
 *
 * El menú se arma con la matriz de rutas (`/erp/finance/**` abre todo Finanzas), pero cada lista
 * además pide su permiso con `@RBAC`. Luis (Director de Operaciones) veía «Gastos» y «Nómina» en el
 * menú y al entrar leía «No tienes permisos para esta acción». Adam: «si no tienen acceso a él y no
 * tienen permisos de él, ¿por qué rayos les aparece?».
 *
 * Aquí va, por página, la llamada que la pantalla necesita para enseñar algo. La navegación quita del
 * menú (web y apps) el módulo cuya lectura respondería 403, y lo manda a `hiddenModuleIds`, que la
 * web también usa para enseñar «Sin acceso» si alguien entra por la dirección.
 *
 * `permisos` y `algunPermiso` son copia de los `@RBAC` de `fuente`: `lectura-por-modulo.spec.ts` los
 * lee del decorador y falla si alguien cambia uno sin el otro. Una sola verdad: la API.
 */
export type LecturaDeModulo = {
  /** Página del menú (como la lista la matriz de rutas). */
  pagina: string;
  /**
   * Claves de ese módulo en el menú de la web (access-matrix) y de las apps (ModuleCatalog). Van a
   * mano: derivarlas de la ruta arrastraba vecinos (Facturación se llevaba Mesa contable y Bancos).
   */
  web: string[];
  app: string[];
  /** Llamada GET que la página hace para enseñar su lista. */
  url: string;
  permisos?: string[];
  algunPermiso?: string[];
  /** `Controlador.metodo` del que salen los permisos (lo comprueba la prueba). */
  fuente: string;
  /** Regla propia del servicio (por persona), cuando la lista la decide el servicio y no un decorador. */
  regla?: (quien: QuienLee) => boolean;
  /**
   * Es una pestaña, no todo el módulo: sin lectura no se quita el módulo del menú, solo se manda esta
   * clave en `hiddenModuleIds` para que la pantalla esconda la pestaña y abra la que sí puede.
   */
  seccion?: string;
};

export const LECTURA_POR_MODULO: LecturaDeModulo[] = [
  {
    pagina: '/erp/finance/expenses',
    web: ['expenses-admin', 'erp-gastos'],
    app: ['expenses', 'erp-gastos'],
    url: '/api/expenses',
    permisos: [PERMISSIONS.CONTABILIDAD_VIEW],
    fuente: 'ExpensesController.findAll',
  },
  {
    // La pantalla abre en el control semanal: RH (Tere) lo lee con HR_MANAGE aunque no vea los pagos sueltos.
    pagina: '/erp/finance/employee-payments',
    web: ['employee-payments', 'erp-pagos-empleados'],
    app: ['employee-payments', 'erp-pagos-empleados'],
    url: '/api/employee-payments/control-semanal',
    algunPermiso: [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE],
    fuente: 'ControlNominaController.consultar',
    // Punto 7.10 (lista de Adam): «Contadora sin nómina». La dirección (y el superadmin) sí la ven.
    regla: (q) =>
      q.isSuperAdmin ||
      !esContadora({ roleKey: q.roleKey, email: q.email ?? null, puesto: q.puesto ?? null, isSuperAdmin: false }),
  },
  {
    pagina: '/erp/hr',
    web: ['hr'],
    app: ['hr'],
    url: '/api/users/hr-staff',
    algunPermiso: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_VIEW, PERMISSIONS.HR_MANAGE],
    fuente: 'UsersController.findHrStaff',
  },
  {
    // Barrido por perfil (18-12-2026): Liz veía «Usuarios» y al entrar no cargaban roles ni departamentos (403).
    // Solo la clave `users`: `hr` (Plantilla) sale de la misma ruta y tiene su propia lectura.
    pagina: '/erp/users',
    web: ['users'],
    app: ['users'],
    url: '/api/users/roles',
    algunPermiso: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.ROLES_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_VIEW, PERMISSIONS.HR_MANAGE],
    fuente: 'UsersController.listRoles',
  },
  {
    // «Incidencias y sanciones» en la web abre el tablero, no la tabla de multas de antes (24-12-2026). Las apps siguen
    // en la suya hasta que lo lleven.
    pagina: '/erp/hr/incidencias',
    web: ['fines'],
    app: [],
    url: '/api/hr/incidencias/tablero',
    fuente: 'IncidenciasPersonalController.verTablero',
    regla: (quien) => papelEnIncidencias(quien) !== null,
  },
  {
    pagina: '/erp/hr/fines',
    web: [],
    app: ['fines'],
    url: '/api/fines',
    fuente: 'FinesController.findAll',
  },
  {
    pagina: '/erp/invoicing',
    web: ['invoicing'],
    app: ['invoicing'],
    url: '/api/accounting/invoices',
    permisos: [PERMISSIONS.INVOICING_VIEW],
    fuente: 'InvoicesController.findAll',
  },
  {
    pagina: '/erp/proyectos',
    web: ['erp-proyectos'],
    app: ['erp-proyectos'],
    url: '/api/proyectos',
    permisos: [PERMISSIONS.CONSOLE_ACCESS],
    fuente: 'ProyectosProfesionalController.listar',
  },
  {
    // Vendedores, diseño y RH tienen «Mis vehículos» pero no la flotilla de la empresa.
    pagina: '/erp/vehiculos',
    web: [],
    app: [],
    seccion: 'erp-vehiculos:flotilla',
    url: '/api/vehicles/flotilla',
    algunPermiso: [PERMISSIONS.VEHICLES_VIEW, PERMISSIONS.VEHICLES_REQUEST, PERMISSIONS.VEHICLES_INVENTORY],
    fuente: 'VehiclesController.listarFlotilla',
  },
  {
    // La pantalla lee el panel nuevo (`viatics/panel`): la gestora (coord_admin), el CEO o la contadora (que factura
    // desde «Por facturar»).
    pagina: '/erp/gestion-viaticos',
    web: ['gestion-viaticos'],
    app: ['gestion-viaticos'],
    url: '/api/viatics/panel',
    algunPermiso: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.CONTABILIDAD_MANAGE],
    fuente: 'PanelGastosController.ver',
    regla: (q) =>
      esGestora(q.roleKey, q.isSuperAdmin) ||
      esContadora({ roleKey: q.roleKey, email: q.email ?? null, puesto: q.puesto ?? null, isSuperAdmin: q.isSuperAdmin }),
  },
];

export type QuienLee = {
  roleKey: RoleKey | null;
  permisos: string[];
  isSuperAdmin: boolean;
  email?: string | null;
  puesto?: string | null;
};

/** ¿Esta persona puede leer la lista de esta página? Misma regla que `RbacGuard`: matriz Y permisos. */
export function puedeLeer(lectura: LecturaDeModulo, quien: QuienLee): boolean {
  if (quien.isSuperAdmin) return true;
  if (quien.roleKey && !checkUrlAccess(quien.roleKey, lectura.url, 'GET').allowed) return false;
  if (lectura.permisos?.length && !lectura.permisos.every((p) => quien.permisos.includes(p))) return false;
  if (lectura.algunPermiso?.length && !lectura.algunPermiso.some((p) => quien.permisos.includes(p))) return false;
  if (lectura.regla && !lectura.regla(quien)) return false;
  return true;
}

/** Claves de menú (web y apps) del módulo de una página. */
export function clavesDePagina(pagina: string): { web: string[]; app: string[] } {
  const l = LECTURA_POR_MODULO.find((x) => x.pagina === pagina);
  return { web: [...(l?.web ?? [])], app: [...(l?.app ?? [])] };
}

/**
 * Lo que la persona no puede leer: `web`/`app` se quitan del menú; `secciones` son pestañas que la
 * pantalla esconde. Todo va a `hiddenModuleIds`.
 */
export function sinLectura(quien: QuienLee): { web: string[]; app: string[]; secciones: string[] } {
  const web = new Set<string>();
  const app = new Set<string>();
  const secciones = new Set<string>();
  for (const l of LECTURA_POR_MODULO) {
    if (puedeLeer(l, quien)) continue;
    l.web.forEach((k) => web.add(k));
    l.app.forEach((k) => app.add(k));
    if (l.seccion) secciones.add(l.seccion);
  }
  return { web: [...web].sort(), app: [...app].sort(), secciones: [...secciones].sort() };
}
