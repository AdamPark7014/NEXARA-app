/**
 * NEXARA · RBAC v2 (FRONTEND) — Matriz de páginas por rol.
 * --------------------------------------------------------
 * Whitelist de páginas (no endpoints) por rol. Cualquier ruta NO listada está
 * bloqueada. Las APIs (`/api/**`) las controla el backend `UrlAccessGuard`.
 *
 * Convención de paths (canónica, alineada con `apps/web/app/(panels)/*` y
 * con el subdominio bonito):
 *   /erp/...     → app.nexara.com.mx        (ERP: CEO, directores, admin, RH, contabilidad)
 *   /crm/...     → sales.nexara.com.mx       (CRM: vendedores, coord. ventas)
 *   /ops/...     → ops.nexara.com.mx         (Ingenieros de campo, soporte, NOC)
 *   /studio/...  → studio.nexara.com.mx      (Diseñadores, marketing)
 *   /lab/...     → lab.nexara.com.mx         (Sandbox técnico, super_admin)
 *   /integra/... → integra.nexara.com.mx     (CCTV/ACS Artemis)
 *   /tickets/... → portal.nexara.com.mx      (Cliente externo)
 *
 * Aliases legacy (`/core`, `/sales`) se normalizan automáticamente vía
 * `normalizePathToCanonical()` para no romper bookmarks viejos.
 */
import { ROLES, SELF_ATTENDANCE_PATHS, type RoleKey } from './roles';
import { normalizeLegacyPath } from '@/lib/legacy-path-remap';

export type PageRule = string; // path con comodines: /erp/**, /crm/quotes/*, /erp/users/:id

/** Pizarra y el formulario de autoasignación. Quien ya tiene `CORE_OLA1_PAGE_PATHS` no lo necesita. */
export const ACTIVIDAD_PROPIA_PAGE_PATHS: PageRule[] = [
  '/erp/mis-actividades',
  '/erp/mis-actividades/**',
  '/erp/pizarra',
  '/erp/pizarra/**',
  // Detalle de su propia actividad (07-11): «Mis actividades», la revisión y el chat enlazan
  // aquí. Solo el número (`:id` es numérico); la API decide si es suya.
  // Con sus pestañas (25-11): sin ellas, «Evidencias» regresaba a Actividades al supervisor.
  '/erp/actividades/:id',
  '/erp/actividades/:id/**',
];

/** Core ola1 — Pizarra / Asistencias / Chat / Actividades (paths canónicos ERP). */
export const CORE_OLA1_PAGE_PATHS: PageRule[] = [
  '/erp/mis-actividades',
  '/erp/mis-actividades/**',
  '/erp/actividades',
  '/erp/actividades/**',
  '/erp/pizarra',
  '/erp/pizarra/**',
  '/erp/asistencias',
  '/erp/asistencias/**',
  // Desempeño (14-12-2026): todos lo ven; la API decide qué rango le toca a cada quien.
  '/erp/desempeno',
  '/erp/desempeno/**',
  '/erp/chat',
  '/erp/chat/**',
  '/erp/actividades/tareas',
  '/erp/actividades/tareas/**',
  '/erp/actividades/diarias',
  '/erp/actividades/diarias/**',
  '/erp/activities/diarias',
  '/erp/activities/diarias/**',
  '/erp/activities/tareas',
  '/erp/activities/tareas/**',
  '/erp/activities/projects',
  '/erp/activities/projects/**',
  '/erp/activities/servicios',
  '/erp/activities/servicios/**',
  '/erp/actividades/proyectos',
  '/erp/actividades/proyectos/**',
  '/erp/actividades/servicios',
  '/erp/actividades/servicios/**',
  '/erp/my-profile',
];

/**
 * Plan de mañana y cierre diario (espejo de SUPERVISION_URL_RULES). Depende de la persona, no del rol: lo usa quien tiene
 * gente a cargo o lleva un proyecto. A los demás el servidor se lo quita del menú (`hiddenModuleIds`).
 */
export const SUPERVISION_PAGE_PATHS: PageRule[] = [
  '/erp/supervision',
  '/erp/supervision/**',
];

/**
 * Reportes (espejo de REPORTES_URL_RULES). También depende de la persona: la pantalla enseña solo los que el servidor dice
 * que puede descargar, y a quien no le toca ninguno se lo quita del menú (`hiddenModuleIds`).
 */
export const REPORTES_PAGE_PATHS: PageRule[] = ['/erp/exports'];

/** Mesa de Liz (viáticos/vehículos) y «Por facturar» de la contadora. */
export const GESTION_VIATICOS_PAGE_PATHS: PageRule[] = [
  '/erp/gestion-viaticos',
  '/erp/gestion-viaticos/**',
];

/**
 * Cotizaciones en Core (contrato del viernes, D): dirección, administración y coordinadores.
 *
 * No entra en `CORE_OLA1_PAGE_PATHS` a propósito: eso lo abriría para todo el personal de campo, y
 * aquí se ven precios de compra, márgenes y la cartera de clientes.
 */
export const COTIZACIONES_CORE_PATHS: PageRule[] = [
  '/erp/cotizaciones',
  '/erp/cotizaciones/**',
  // Operativo (clientes finales y ventas sueltas): el mismo público que cotiza, igual que en el servidor
  // (`COTIZACIONES_CORE_URL_RULES`, 13-12-2026). Sin esto solo dirección lo tenía en el menú y, al quitar el
  // módulo Clientes (punto 2.1), quien cotiza se quedaba sin dónde ver a sus clientes finales.
  '/erp/operativo',
  '/erp/operativo/**',
  // Documentos (cartas, oficios e informes con la portada de la cotización): el mismo público, espejo de
  // `COTIZACIONES_CORE_URL_RULES` en la API. Antes la ruta se traducía a /erp/documents y quedaba abierta a todos.
  '/erp/documentos',
  '/erp/documentos/**',
];

/**
 * Proyectos en Core (`/erp/proyectos`): fechas, cronograma, alcance, equipo, presupuesto y
 * documentos. Mismo público que las cotizaciones de Core, por el mismo motivo: ahí se ve el
 * presupuesto y la cartera. El personal de campo sigue viendo sus actividades en la pizarra.
 */
export const PROYECTOS_CORE_PATHS: PageRule[] = ['/erp/proyectos', '/erp/proyectos/**'];

/**
 * Diseñador de videovigilancia (`/erp/videovigilancia`): encargados de área y el arquitecto.
 * Soporte entra a la página; la API deja pasar solo a quien tiene gente a cargo (José Antonio) y
 * la página muestra «sin acceso» a los demás. Instaladores, no (`docs/DISENADOR-CCTV.md` §8).
 */
/**
 * Costos (`/erp/costos`). La página abre a quien coordina y a quien lleva las cuentas; la API afina:
 * sueldos y tarifas solo para CEO y contadora. Espejo de `COSTOS_URL_RULES` en la API.
 */
export const COSTOS_CORE_PATHS: PageRule[] = ['/erp/costos', '/erp/costos/**'];

export const VIDEOVIGILANCIA_CORE_PATHS: PageRule[] = ['/erp/videovigilancia', '/erp/videovigilancia/**'];

/**
 * Ventas (`/erp/ventas`, 9.1): vendedor y coordinación de ventas por su puesto. A quien tiene «También vende» se lo
 * abre `canUserAccessPath` (`lib/ventas-acceso.ts`). Espejo de `VENTAS_URL_RULES` en la API.
 */
export const VENTAS_CORE_PATHS: PageRule[] = ['/erp/ventas', '/erp/ventas/**'];

/**
 * Clientes en Core (`/erp/clientes`): coordinación, gerencia y comercial.
 * Ingenieros y operativos no tienen estas páginas; el alta la confirma el API.
 */
export const CLIENTES_CORE_PATHS: PageRule[] = ['/erp/clientes', '/erp/clientes/**'];

/**
 * Servicios (vertiente 2, 14-12-2026): clientes con sucursales y tickets con folio. Dirección y
 * coordinación gestionan; soporte y campo solo ven sus tickets (lo decide la API).
 */
export const SERVICIOS_CORE_PATHS: PageRule[] = ['/erp/servicios', '/erp/servicios/**'];

/**
 * Recursos de Core para todo el personal interno (espejo de `CORE_RECURSOS_URL_RULES` en la API):
 * herramientas (pedir y ver su kit), vehículos (pedir, entregar y recibir) y el organigrama de
 * lectura. Aprobar lo decide la API; el GPS de vehículos (`/erp/vehiculos/gps`) lo filtra la
 * página a Dirección General.
 */
export const CORE_RECURSOS_PATHS: PageRule[] = [
  // Solo la ficha numérica; la API limita lectura al propio empleado y a su jefe. No abre la plantilla.
  '/erp/hr/:id',
  '/erp/almacen/herramientas',
  '/erp/almacen/herramientas/**',
  '/erp/vehiculos',
  '/erp/vehiculos/**',
  '/erp/organigrama',
  // Viáticos es una sola pantalla: el técnico ve los suyos y el project manager firma (24-12-2026). La API filtra.
  '/erp/finance/viatics',
  '/erp/gestion-viaticos',
];

/**
 * «Mis recibos de nómina» (20-12-2026): los recibos de pago de la propia persona, que revisa y firma de conformidad.
 * Es de todo el personal interno (espejo de `/erp/recibos-nomina` en `SHARED_SESSION_URL_RULES` de la API); lo que
 * cada quien ve lo decide el API (`me/recibos-nomina` devuelve solo los suyos). El cliente externo no entra.
 */
export const MIS_RECIBOS_PAGE_PATHS: PageRule[] = ['/erp/recibos-nomina', '/erp/recibos-nomina/**'];

/**
 * «Mis incidencias» (24-12-2026): cada quien ve lo que le registraron y cuenta su versión; quien lleva gente consulta lo
 * de ellos. Qué ve cada uno lo decide el API (`me/incidencias`).
 */
export const MIS_INCIDENCIAS_PAGE_PATHS: PageRule[] = ['/erp/mis-incidencias', '/erp/mis-incidencias/**'];

/** Vacaciones y permisos: todo el personal pide y ve lo suyo; qué más ve o decide cada quien lo dice el API (`ausencias`). */
export const AUSENCIAS_PAGE_PATHS: PageRule[] = ['/erp/ausencias'];

/**
 * Almacén de Core (`/erp/almacen`): almacén y administración lo operan; dirección de operaciones
 * y coordinadores de campo lo consultan (`getErpInventorySectionConfig` decide qué pueden mover).
 */
export const ALMACEN_CORE_PATHS: PageRule[] = ['/erp/almacen', '/erp/almacen/**'];

/**
 * Mapeo legacy documentado en `lib/legacy-path-remap.ts`.
 */

/** Normaliza un pathname al prefijo de panel canónico (`/erp`, `/crm`, etc.). */
export function normalizePathToCanonical(pathname: string): string {
  return normalizeLegacyPath(pathname);
}

/**
 * Páginas permitidas por rol (whitelist). Los paths usan los slugs reales que
 * existen en `apps/web/app/(panels)/*`. Si no aparece, está bloqueado.
 */
export const PAGE_MATRIX: Record<RoleKey, PageRule[]> = {
  // ─── SUPER_ADMIN — bypass total ───────────────────────────────────────
  [ROLES.SUPER_ADMIN]: ['/**'],

  // ─── CEO — ve TODO en lectura ─────────────────────────────────────────
  [ROLES.CEO]: [
    '/erp/**',
    '/crm/**',
    '/ops/**',
    '/studio/**',
    '/lab/**',
    '/integra/**',
  ],

  // ─── ARQUITECTO — OPS supervisor + ERP parcial ────────────────────────
  [ROLES.ARQUITECTO]: [
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...COSTOS_CORE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS, ...ALMACEN_CORE_PATHS,
    '/ops/**',
    ...CLIENTES_CORE_PATHS,
    ...COTIZACIONES_CORE_PATHS,
    ...PROYECTOS_CORE_PATHS,
    ...VIDEOVIGILANCIA_CORE_PATHS,
    ...CORE_OLA1_PAGE_PATHS,
    '/erp/dashboard',
    '/erp/chat',
    '/erp/reuniones',
    '/erp/calendar',
    '/erp/approvals',
    '/erp/approvals/cuando-no-este',
    // Diseña y planea proyectos: expedientes y base de conocimiento técnica.
    // `url-matrix` ya se las concedía; era esta capa la que las negaba.
    '/erp/documents',
    '/erp/documents/**',
    '/erp/kb',
    '/erp/kb/**',
    '/erp/hr/orgchart',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    '/crm/quotes/**',
    '/crm/projects/**',
    '/integra/**',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── DIR. OPERACIONES — visión global, aprobaciones operativas ────────
  [ROLES.DIR_OPERACIONES]: [
    // Qué hace cada quien ahora: la API ya le contesta y el botón está en Actividades (24-12-2026).
    '/erp/actividades/ahora',
    ...SERVICIOS_CORE_PATHS,
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    // 07-11: tablero de asistencias de su gente (espejo de url-matrix).
    '/erp/asistencias',
    '/erp/asistencias/**',
    '/erp/desempeno',
    '/erp/desempeno/**',
    ...COSTOS_CORE_PATHS,
    ...ACTIVIDAD_PROPIA_PAGE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS, ...ALMACEN_CORE_PATHS,
    '/erp',
    ...CLIENTES_CORE_PATHS,
    ...COTIZACIONES_CORE_PATHS,
    ...PROYECTOS_CORE_PATHS,
    ...VIDEOVIGILANCIA_CORE_PATHS,
    '/erp/dashboard',
    '/erp/chat',
    '/erp/reuniones',
    '/erp/executive',
    '/erp/approvals',
    '/erp/approvals/cuando-no-este',
    '/erp/architecture',
    '/erp/companies',
    '/erp/calendar',
    '/erp/documents',
    '/erp/finance/**',
    // Con el path desnudo se abría la lista pero no el detalle (`/erp/warehouse/5`).
    '/erp/procurement/**',
    '/erp/warehouse/**',
    '/erp/analytics/**',
    '/erp/kb',
    '/erp/kb/**',
    '/erp/hr/orgchart',
    '/erp/news',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    '/ops/**',
    '/crm/dashboard',
    '/crm/quotes/**',
    '/crm/projects/**',
    '/crm/tenders/**',
    '/crm/pipeline',
    '/crm/reports',
    '/erp/facilities/**',
    '/integra/**',
    // Un director también ficha su propia entrada.
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── DIR. ADMIN — finanzas, RH, gobierno + lectura OPS para facturación ──
  [ROLES.DIR_ADMIN]: [
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...COSTOS_CORE_PATHS,
    '/erp/**',
    '/crm/dashboard',
    '/crm/quotes/**',
    '/crm/reports',
    '/crm/team',
    '/crm/targets',
    '/crm/templates',
    '/crm/tenders/**',
    // Dirección Administrativa lleva el seguimiento a clientes (organigrama):
    // `section-views` ya la cuenta como SALES_MANAGERS, esta capa la frenaba.
    '/crm/leads/**',
    '/crm/opportunities/**',
    '/crm/clients/**',
    '/crm/products/**',
    '/crm/projects/**',
    '/crm/pipeline',
    '/crm/agenda',
    // Acceso de lectura a OPS: reportes de campo → facturación y seguimiento cliente
    '/ops/activities',
    '/ops/activities/**',
    '/ops/projects',
    '/ops/projects/**',
  ],

  // ─── COORD ADMIN — segundo nivel administrativo ───────────────────────
  [ROLES.COORD_ADMIN]: [
    ...SERVICIOS_CORE_PATHS,
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...GESTION_VIATICOS_PAGE_PATHS,
    // 07-11: tablero de asistencias de su gente (espejo de url-matrix).
    '/erp/asistencias',
    '/erp/asistencias/**',
    '/erp/desempeno',
    '/erp/desempeno/**',
    ...COSTOS_CORE_PATHS,
    ...ACTIVIDAD_PROPIA_PAGE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS, ...ALMACEN_CORE_PATHS,
    '/erp',
    ...CLIENTES_CORE_PATHS,
    ...COTIZACIONES_CORE_PATHS,
    ...PROYECTOS_CORE_PATHS,
    ...VIDEOVIGILANCIA_CORE_PATHS,
    '/erp/dashboard',
    '/erp/chat',
    '/erp/reuniones',
    '/erp/approvals',
    '/erp/approvals/cuando-no-este',
    '/erp/companies',
    '/erp/calendar',
    '/erp/documents',
    '/erp/accounting',
    '/erp/banking',
    '/erp/contabilidad',
    '/erp/contabilidad/**',
    // El detalle de una factura vive en `/erp/invoicing/:id`: sin el comodín se
    // abría el listado y no se podía entrar a ninguna.
    '/erp/finance/**',
    '/erp/procurement/**',
    '/erp/warehouse',
    '/erp/warehouse/**',
    '/erp/users',
    // Coordinación Administrativa es HR_MANAGER en `section-views`: plantilla,
    // incidencias y KPIs de personas ya se le muestran, faltaba dejarla entrar.
    '/erp/hr',
    '/erp/hr/fines',
    '/erp/hr/medidas',
    '/erp/hr/medidas/**',
    '/erp/hr/cargos-perdida',
    '/erp/hr/cargos-perdida/**',
    '/erp/hr/kpis',
    '/erp/hr/orgchart',
    '/erp/kb',
    '/erp/kb/**',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    '/erp/news',
    '/crm/dashboard',
    '/crm/leads/**',
    '/crm/clients/**',
    '/crm/opportunities/**',
    '/crm/quotes/**',
    '/crm/products',
    '/crm/products/**',
    '/crm/projects/**',
    '/crm/pipeline',
    '/crm/agenda',
    '/ops/tools',
    '/ops/tools/**',
    // Acceso de lectura a OPS: reportes de campo → facturación y seguimiento cliente
    '/ops/activities',
    '/ops/activities/**',
    '/ops/projects',
    '/ops/projects/**',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── ADMINISTRATIVO — operación día a día ─────────────────────────────
  [ROLES.ADMINISTRATIVO]: [
    ...SERVICIOS_CORE_PATHS,
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...GESTION_VIATICOS_PAGE_PATHS,
    ...COSTOS_CORE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS, ...ALMACEN_CORE_PATHS,
    '/erp',
    ...CLIENTES_CORE_PATHS,
    ...COTIZACIONES_CORE_PATHS,
    ...PROYECTOS_CORE_PATHS,
    ...VIDEOVIGILANCIA_CORE_PATHS,
    '/erp/dashboard',
    ...CORE_OLA1_PAGE_PATHS,
    '/erp/chat',
    '/erp/reuniones',
    '/erp/approvals',
    '/erp/approvals/cuando-no-este',
    '/erp/companies',
    '/erp/calendar',
    '/erp/documents',
    '/erp/finance/viatics',
    '/erp/finance/expenses',
    // Facturación es su función #1 en el organigrama (`docs/AREAS-VS-SISTEMA.md`
    // §2; Adam, 24-12-2026). El path desnudo dejaba abrir el listado pero ninguna factura.
    '/erp/invoicing/**',
    // "Compras con Mayorista" y almacén, también función propia del área.
    '/erp/procurement/**',
    '/erp/warehouse/**',
    '/crm/quotes/**',
    '/crm/clients/**',
    // Seguimiento a clientes: `section-views` ya nombra a ADMINISTRATIVO en
    // crm-leads / crm-pipeline / crm-agenda; faltaba la whitelist de páginas.
    '/crm/leads/**',
    '/crm/pipeline',
    '/crm/agenda',
    // Flotilla: `resolveOpsPairNav(vehicles)` le devuelve vista de equipo.
    '/ops/vehicles',
    '/ops/vehicles/**',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    '/erp/news',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── COORD OPERACIONES — supervisa campo / project manager ────────────
  [ROLES.COORD_OPERACIONES]: [
    ...SERVICIOS_CORE_PATHS,
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...COSTOS_CORE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS, ...ALMACEN_CORE_PATHS,
    '/ops/**',
    ...CLIENTES_CORE_PATHS,
    ...COTIZACIONES_CORE_PATHS,
    ...PROYECTOS_CORE_PATHS,
    ...VIDEOVIGILANCIA_CORE_PATHS,
    '/ops/chat',
    ...CORE_OLA1_PAGE_PATHS,
    '/erp/chat',
    '/erp/reuniones',
    '/erp/calendar',
    // Planifica servicios y da seguimiento a proyectos: aprueba viáticos y OT,
    // y necesita expedientes y procedimientos. `section-views` ya lo asume.
    '/erp/approvals',
    '/erp/approvals/cuando-no-este',
    '/erp/documents',
    '/erp/documents/**',
    '/erp/kb',
    '/erp/kb/**',
    '/erp/hr/orgchart',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    // Sin comodín no podía abrir una cotización concreta, solo el listado.
    '/crm/quotes/**',
    '/integra/**',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── ING. CAMPO — solo lo suyo ────────────────────────────────────────
  [ROLES.ING_CAMPO]: [
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...SERVICIOS_CORE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS,
    '/ops/**',
    '/ops/chat',
    ...CORE_OLA1_PAGE_PATHS,
    '/erp/chat',
    '/erp/reuniones',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    '/erp/calendar',
    '/erp/documents',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── ING. SOPORTE — campo + cuenta ERP operativa ───────────────────────
  [ROLES.ING_SOPORTE]: [
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...SERVICIOS_CORE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS,
    ...VIDEOVIGILANCIA_CORE_PATHS,
    '/ops/my-activities',
    '/ops/my-activities/**',
    '/ops/activities/**',
    '/ops/my-viatics',
    '/ops/my-viatics/**',
    '/ops/my-vehicles',
    '/ops/my-vehicles/**',
    '/ops/tools',
    '/ops/tools/**',
    '/ops/dashboard',
    '/ops/chat',
    '/ops/support',
    '/ops/support/**',
    '/ops/noc',
    '/ops/noc/**',
    ...CORE_OLA1_PAGE_PATHS,
    '/erp/chat',
    '/erp/reuniones',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    '/erp/calendar',
    '/erp/kb',
    '/erp/kb/**',
    '/erp/documents',
    '/erp/documents/**',
    // Soporte cotiza refacciones y renovaciones: `section-views` ya lo nombra
    // explícitamente en `crm-quotes`.
    '/crm/quotes',
    '/crm/quotes/**',
    '/integra/**',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── ENC. SOPORTE — coordina soporte; mismas páginas base que soporte ──
  [ROLES.ENC_SOPORTE]: [
    ...SERVICIOS_CORE_PATHS,
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...COTIZACIONES_CORE_PATHS,
    ...COSTOS_CORE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS,
    ...VIDEOVIGILANCIA_CORE_PATHS,
    '/ops/my-activities',
    '/ops/my-activities/**',
    '/ops/activities/**',
    '/ops/my-viatics',
    '/ops/my-viatics/**',
    '/ops/my-vehicles',
    '/ops/my-vehicles/**',
    '/ops/tools',
    '/ops/tools/**',
    '/ops/dashboard',
    '/ops/chat',
    '/ops/support',
    '/ops/support/**',
    '/ops/noc',
    '/ops/noc/**',
    ...CORE_OLA1_PAGE_PATHS,
    '/erp/chat',
    '/erp/reuniones',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    '/erp/calendar',
    '/erp/kb',
    '/erp/kb/**',
    '/erp/documents',
    '/erp/documents/**',
    '/crm/quotes',
    '/crm/quotes/**',
    ...CLIENTES_CORE_PATHS,
    '/integra/**',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── COORD VENTAS — gerente comercial ─────────────────────────────────
  [ROLES.COORD_VENTAS]: [
    // Desempeño (14-12-2026): lo ve todo el personal; a este puesto le faltaba y «Tu lugar» lo regresaba al Inicio.
    '/erp/desempeno',
    '/erp/desempeno/**',
    ...VENTAS_CORE_PATHS,
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...ACTIVIDAD_PROPIA_PAGE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS,
    '/crm/**',
    ...CLIENTES_CORE_PATHS,
    ...COTIZACIONES_CORE_PATHS,
    ...PROYECTOS_CORE_PATHS,
    ...VIDEOVIGILANCIA_CORE_PATHS,
    '/crm/chat',
    '/erp/dashboard',
    '/erp/chat',
    '/erp/reuniones',
    // Faltaba hasta su propio calendario, que `section-views` da a todo el
    // personal interno. Aprobaciones y KB corresponden a su nivel (tier 70).
    '/erp/calendar',
    '/erp/approvals',
    '/erp/approvals/cuando-no-este',
    '/erp/kb',
    '/erp/kb/**',
    '/erp/documents',
    '/erp/documents/**',
    '/erp/hr/orgchart',
    // Los leads y contactos que entran por el sitio son materia de ventas:
    // `studio-contacts` / `studio-leads` ya listan a SALES_MANAGERS.
    '/studio/contacts',
    '/studio/leads',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── VENDEDOR — su pipeline ──────────────────────────────────────────
  [ROLES.VENDEDOR]: [
    // Desempeño (14-12-2026): lo ve todo el personal; a este puesto le faltaba y «Tu lugar» lo regresaba al Inicio.
    '/erp/desempeno',
    '/erp/desempeno/**',
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...VENTAS_CORE_PATHS,
    ...ACTIVIDAD_PROPIA_PAGE_PATHS,
    // 07-11: cotiza (`ROLES_QUE_COTIZAN` y la API ya se lo daban; la web lo rebotaba).
    ...COTIZACIONES_CORE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS,
    '/crm/**',
    ...CLIENTES_CORE_PATHS,
    // 17-11: /crm/projects ahora abre el listado único (maestro OperationalProject).
    ...PROYECTOS_CORE_PATHS,
    '/crm/chat',
    '/erp/chat',
    '/erp/reuniones',
    '/erp/calendar',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── LÍDER DISEÑO — Studio + material comercial (CRM) + cuenta ERP ─────
  [ROLES.LIDER_DISENO]: [
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS,
    // Daniela también es personal Core: la API ya le da estas páginas (`CORE_OLA1_URL_RULES`)
    // desde dad8869a; sin ellas aquí, la web Core-only le bloqueaba pizarra y asistencias.
    ...CORE_OLA1_PAGE_PATHS,
    '/studio/**',
    '/crm/quotes/**',
    '/crm/products/**',
    '/crm/templates',
    '/crm/templates/**',
    '/erp/chat',
    '/erp/reuniones',
    '/erp/calendar',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── DISEÑADOR — Studio + apoyo en cotizaciones ───────────────────────
  [ROLES.DISENADOR]: [
    // Desempeño (14-12-2026): lo ve todo el personal; a este puesto le faltaba y «Tu lugar» lo regresaba al Inicio.
    '/erp/desempeno',
    '/erp/desempeno/**',
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...ACTIVIDAD_PROPIA_PAGE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS,
    '/studio/**',
    '/crm/quotes/**',
    '/crm/products/**',
    '/erp/chat',
    '/erp/reuniones',
    '/erp/calendar',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── RH ───────────────────────────────────────────────────────────────
  [ROLES.RH]: [
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    // 07-11: tablero de asistencias de su gente (espejo de url-matrix).
    '/erp/asistencias',
    '/erp/asistencias/**',
    '/erp/desempeno',
    '/erp/desempeno/**',
    ...ACTIVIDAD_PROPIA_PAGE_PATHS,
    // 18-12-2026 (Adam): supervisa «tipo Christian»: qué hace cada quien ahora (solo lectura; espejo de url-matrix).
    '/erp/actividades/ahora',
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS,
    '/erp',
    '/erp/dashboard',
    '/erp/chat',
    '/erp/reuniones',
    '/erp/hr/**',
    '/erp/finance/employee-payments',
    '/erp/finance/prenomina',
    '/erp/hr/prenomina',
    '/erp/finance/viatics',
    // Autoriza permisos, vacaciones e incidencias del personal.
    '/erp/approvals',
    '/erp/approvals/cuando-no-este',
    '/erp/kb',
    '/erp/kb/**',
    '/erp/calendar',
    '/erp/documents',
    '/erp/documents/**',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    '/ops/recruiting',
  ],

  // ─── CONTABILIDAD ─────────────────────────────────────────────────────
  [ROLES.CONTABILIDAD]: [
    // Desempeño (14-12-2026): lo ve todo el personal; a este puesto le faltaba y «Tu lugar» lo regresaba al Inicio.
    '/erp/desempeno',
    '/erp/desempeno/**',
    ...SUPERVISION_PAGE_PATHS,
    ...REPORTES_PAGE_PATHS,
    ...GESTION_VIATICOS_PAGE_PATHS,
    ...COSTOS_CORE_PATHS,
    ...ACTIVIDAD_PROPIA_PAGE_PATHS,
    ...CORE_RECURSOS_PATHS, ...MIS_RECIBOS_PAGE_PATHS, ...MIS_INCIDENCIAS_PAGE_PATHS, ...AUSENCIAS_PAGE_PATHS,
    // Mesa contable: abrir la cotización que se factura (solo el detalle, sin sumarle el módulo al
    // menú; la API se la deja en lectura) y la ficha del cliente para completar sus datos fiscales.
    '/erp/cotizaciones/*',
    ...CLIENTES_CORE_PATHS,
    '/erp',
    '/erp/dashboard',
    '/erp/chat',
    '/erp/reuniones',
    '/erp/contabilidad',
    '/erp/contabilidad/**',
    '/erp/accounting',
    '/erp/accounting/**',
    '/erp/banking',
    '/erp/banking/**',
    // El detalle de la factura es su trabajo diario; el path desnudo lo impedía.
    '/erp/invoicing/**',
    '/erp/finance/**',
    // Autoriza gastos y comprobaciones (tier 60, ya contemplado en section-views).
    '/erp/approvals',
    '/erp/approvals/cuando-no-este',
    '/erp/kb',
    '/erp/kb/**',
    '/erp/calendar',
    '/erp/documents',
    '/erp/documents/**',
    '/erp/notifications-center',
    '/erp/my-profile',
    '/erp/perfiles',
    // Referencia para facturar: hacía falta poder abrir la cotización, no solo verla listada.
    '/crm/quotes',
    '/crm/quotes/**',
    '/crm/projects/**',
    // 17-11: /crm/projects ahora abre el listado único; contabilidad lo usa para el costeo.
    ...PROYECTOS_CORE_PATHS,
    ...SELF_ATTENDANCE_PATHS,
  ],

  // ─── CLIENTE EXTERNO — portal + Integra (solo módulos de su company) ──
  [ROLES.CLIENTE]: [
    '/tickets',
    '/tickets/**',
    '/integra',
    '/integra/video',
    '/integra/access',
    '/integra/people',
    '/integra/events',
    '/integra/alarms',
    '/integra/visitors',
    '/integra/vehicles',
    '/integra/anpr',
    '/integra/map',
    '/integra/my-profile',
    '/integra/notifications-center',
    // sin /integra/settings ni /integra/audit — sitios/bitácora los administra NEXARA
  ],
};

function compilePattern(path: string): RegExp {
  const escaped = path
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\/\*\*/g, '(/.*)?')
    .replace(/\/\*/g, '/[^/]+')
    .replace(/:id\b/g, '\\d+')
    .replace(/:[a-zA-Z_]+/g, '[^/]+');
  return new RegExp(`^${escaped}$`);
}

const cache = new Map<string, RegExp>();
function rx(p: string): RegExp {
  let r = cache.get(p);
  if (!r) { r = compilePattern(p); cache.set(p, r); }
  return r;
}

const EXECUTIVE_OPS_SELF_DENY = /^\/ops\/my-(activities|viatics|vehicles|evidences)(\/|$)/;

/** Verifica si un rol puede ABRIR una página concreta (acepta paths legacy). */
export function canOpenPage(role: RoleKey, pathname: string): boolean {
  if (role === ROLES.SUPER_ADMIN) return true;
  const clean = normalizePathToCanonical(pathname);
  if (
    (role === ROLES.CEO || role === ROLES.DIR_ADMIN || role === ROLES.DIR_OPERACIONES || role === ROLES.ARQUITECTO)
    && EXECUTIVE_OPS_SELF_DENY.test(clean)
  ) {
    return false;
  }
  const rules = PAGE_MATRIX[role] ?? [];
  return rules.some(p => rx(p).test(clean));
}

/** Lista plana de prefijos permitidos (para sidebar / introspección). */
export function allowedPrefixes(role: RoleKey): string[] {
  return PAGE_MATRIX[role] ?? [];
}
