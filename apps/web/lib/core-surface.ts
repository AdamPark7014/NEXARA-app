export const CORE_SURFACE_ONLY: boolean = process.env.NEXT_PUBLIC_CORE_SURFACE_ONLY !== 'false';
export const CORE_OLA1_MODULE_IDS: readonly string[] = [
  'mis-actividades',
  'pizarra',
  'supervision',
  'asistencias',
  'chat',
  // Reuniones y acuerdos: convocar, grabar, acta con IA y archivo de actas en PDF.
  'reuniones',
  'my-profile',
  // Vista ejecutiva (KPIs) — visible para dirección en Core.
  'executive',
  // Clientes: el padrón único (proyecto, corporativo y comercial). Quién lo ve en el menú
  // lo decide `shouldShowModuleInSidebar` (quienes llevan actividades comerciales).
  'erp-clients',
  // Servicios (vertiente 2): clientes con sucursales y tickets con folio.
  'erp-servicios',
  // Cotizaciones entra a Core: sin esto el módulo existe pero el sidebar lo esconde.
  'erp-cotizaciones',
  // Proyectos (plan, cronograma, alcance, equipo y documentos), mismo motivo.
  'erp-proyectos',
  // Operativo (ventas a clientes finales y tareas internas) y Documentos con la portada de las cotizaciones (14-12).
  'erp-operativo',
  // Ventas (prospectos y embudo): quien vende por su puesto o por «También vende» (`lib/ventas-acceso.ts`).
  'erp-ventas',
  'erp-documentos',
  // Diseñador de videovigilancia: encargados de área y el arquitecto (`lib/cctv/acceso.ts`).
  'erp-videovigilancia',
  // KPIs del equipo (retardos, uniforme, horas laboradas vs productivas): vive en /erp/asistencias.
  'kpis-equipo',
  // Centro de control de Piloto: solo super admin (lo decide `shouldShowModuleInSidebar`).
  'erp-control',
  // Recursos: almacén (inventario), herramientas y vehículos para todo el personal, y el
  // organigrama de solo lectura. Antes vivían en /ops y /erp/hr, fuera de Core.
  'erp-almacen',
  'erp-herramientas',
  'erp-vehiculos',
  'erp-organigrama',
  // Hub contadora: finanzas orquestadas bajo /erp/contabilidad.
  'erp-contabilidad',
  // Costos: libro de costos, horas sin ligar y tarifas.
  'erp-costos',
  'invoicing',
  'banking',
  'employee-payments',
  'exports',
  'expenses-admin',
  'viatics-admin',
  'gestion-viaticos',
  // 07-11: Aprobaciones (permisos, vacaciones, gastos, OT) y el área de RH vivían en Core solo
  // por URL. Quién los ve lo sigue decidiendo `shouldShowModuleInSidebar`.
  'approvals',
  'hr',
  'fines',
  'kpis-hr',
  'users',
];
export const CORE_PANEL_ID = 'erp' as const;

/** Home post-login para rol contabilidad (Core-only). */
export const CONTABILIDAD_HOME_PATH = '/erp/contabilidad';

export function isCoreOla1ModuleId(id: string): boolean {
  return CORE_OLA1_MODULE_IDS.includes(id);
}

export const CORE_HOME_PATH = '/erp/inicio';

/** Paneles fuera de /erp que en Core-only no se abren (links viejos, notificaciones, push, chat). */
const NON_ERP_PANEL_RE =
  /^\/(ops|crm|studio|lab|integra|finance|hr|sales|console|consola|contabilidad|people|operacion|noc|support|ventas)(\/|$)/;

/**
 * Módulos que se mudaron a Core con el mismo contenido: la ruta vieja abre la nueva y conserva
 * el id (y, donde se usa, la query: `?highlight=`, `?tab=`, `?productId=`).
 */
const MOVED_TO_CORE: ReadonlyArray<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^\/ops\/(?:vehicles|vehiculos)\/(\d+)(?:\/.*)?$/, (m) => `/erp/vehiculos/${m[1]}`],
  [/^\/ops\/(?:vehicles|vehiculos)$/, () => '/erp/vehiculos'],
  [/^\/ops\/(?:my-vehicles|mis-vehiculos)(?:\/.*)?$/, () => '/erp/vehiculos/mis-vehiculos'],
  [/^\/ops\/(?:tools|herramientas)(?:\/.*)?$/, () => '/erp/almacen/herramientas'],
  // Los avisos ya enviados traen esta ruta: antes regresaban al Inicio (24-12-2026).
  [/^\/ops\/(?:my-viatics|mis-viaticos|viatics|viaticos)(?:\/.*)?$/, () => '/erp/finance/viatics'],
  [/^\/erp\/warehouse(?:\/.*)?$/, () => '/erp/almacen'],
  [/^\/erp\/hr\/orgchart(?:\/.*)?$/, () => '/erp/organigrama'],
  // Ventas (9.1): prospectos y embudo viven en /erp/ventas; la ruta corta y las del CRM anterior la abren.
  [/^\/(?:ventas|sales|crm)$/, () => '/erp/ventas'],
  [/^\/(?:ventas|sales|crm)\/(?:leads|prospectos|pipeline|embudo|opportunities|oportunidades)(?:\/.*)?$/, () => '/erp/ventas'],
  // CRM ola1 ya vive en Core: sin este mapa, /crm/quotes cae en la pizarra.
  [/^\/crm\/(?:quotes|cotizaciones)(?:\/(\d+))?(?:\/.*)?$/, (m) => (m[1] ? `/erp/cotizaciones/${m[1]}` : '/erp/cotizaciones')],
  [/^\/crm\/(?:clients|clientes)(?:\/(\d+))?(?:\/.*)?$/, (m) => (m[1] ? `/erp/clientes/${m[1]}` : '/erp/clientes')],
  [/^\/(?:ops|erp|crm|core|sales)\/work-projects(?:\/.*)?$/, () => '/erp/proyectos'],
  [/^\/(?:crm|sales)\/(?:projects|proyectos)\/(?:new|nuevo)\/?$/, () => '/erp/proyectos/nuevo'],
  // El id comercial se resuelve por su vínculo 1:1, nunca se usa como id operativo.
  [/^\/(?:crm|sales)\/(?:projects|proyectos)(?:\/(\d+))?(?:\/.*)?$/, (m) => (m[1] ? `/erp/proyectos/comercial/${m[1]}` : '/erp/proyectos')],
];

/** Core-only: la ruta nueva de un módulo que se mudó a /erp, o null si no es uno de ellos. */
export function coreMovedModulePath(pathname: string): string | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  for (const [re, target] of MOVED_TO_CORE) {
    const m = clean.match(re);
    if (m) return target(m);
  }
  return null;
}

/**
 * Core-only: destino dentro de /erp para una ruta de otro panel, o null si no aplica.
 * Detalle de actividad, evidencias y proyecto conservan el id; «Mi perfil» y «Mis
 * actividades» van a su equivalente; vehículos, herramientas, almacén, organigrama,
 * cotizaciones/clientes/proyectos CRM abren su página de Core
 * ({@link coreMovedModulePath}); todo lo demás cae en CORE_HOME_PATH.
 */
export function coreSurfaceRedirect(
  pathname: string,
  search?: URLSearchParams | string | null,
): string | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const moved = coreMovedModulePath(clean);
  if (moved) return moved;
  if (!NON_ERP_PANEL_RE.test(clean)) return null;

  const act = clean.match(/^\/ops\/(?:activities|actividades)\/(\d+)(\/.*)?$/);
  if (act) {
    return /^\/(evidences|evidencias)(\/|$)/.test(act[2] || '')
      ? `/erp/actividades/${act[1]}/evidencias`
      : `/erp/actividades/${act[1]}`;
  }

  // Proyectos operativos: el mismo registro vive ahora en /erp/proyectos, con el mismo id.
  const params = typeof search === 'string' ? new URLSearchParams(search) : (search ?? null);
  const proyecto = clean.match(/^\/ops\/(?:projects|proyectos)(?:\/(\d+))?(?:\/.*)?$/);
  if (proyecto) {
    // Un aviso viejo trae el proyecto en `?highlight=`: abre su ficha, no la lista.
    const resaltado = params?.get('highlight');
    const id = proyecto[1] ?? (resaltado && /^\d+$/.test(resaltado) ? resaltado : null);
    return id ? `/erp/proyectos/${id}` : '/erp/proyectos';
  }

  const activityId = Number(params?.get('activityId'));
  if (Number.isInteger(activityId) && activityId > 0) {
    if (/^\/ops\/(my-evidences|mis-evidencias|evidences|evidencias)$/.test(clean)) {
      return `/erp/actividades/${activityId}/evidencias`;
    }
    if (/^\/ops\/(my-activities|mis-actividades|activities|actividades)$/.test(clean)) {
      return `/erp/actividades/${activityId}`;
    }
  }

  if (/\/my-profile$/.test(clean)) return '/erp/my-profile';
  if (/^\/ops\/(my-activities|mis-actividades)$/.test(clean)) return '/erp/mis-actividades';
  return CORE_HOME_PATH;
}
/**
 * Subdominios que son la puerta de un módulo (9.1: «su subdominio de ventas, como ventas.nexara.com.mx»).
 * La plataforma vive en un solo host, así que la puerta lleva a su pantalla dentro de app. con la sesión de siempre.
 */
export const PUERTA_DE_SUBDOMINIO: Readonly<Record<string, string>> = { ventas: '/erp/ventas', sales: '/erp/ventas', crm: '/erp/ventas' };

export const NON_CORE_SUBDOMAINS: string[] = ['sales', 'crm', 'ventas', 'ops', 'operacion', 'studio', 'web', 'lab', 'dev', 'integra', 'people', 'rh', 'hr', 'contabilidad', 'finance'];
