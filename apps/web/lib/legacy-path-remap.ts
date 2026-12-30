/**
 * NEXARA · Remapeo de rutas legacy → canónicas
 * Single source of truth para middleware, page-matrix y redirects cliente.
 */

import { CORE_SURFACE_ONLY, coreMovedModulePath, coreSurfaceRedirect } from './core-surface';

const SEGMENT_ALIASES: Record<string, string> = {
  cotizaciones: 'quotes',
  plantillas: 'templates',
  proyectos: 'projects',
  licitaciones: 'tenders',
  productos: 'products',
  clientes: 'clients',
  oportunidades: 'opportunities',
  cuotas: 'targets',
  reportes: 'reports',
  'sales-team': 'team',
  viaticos: 'viatics',
  'mis-viaticos': 'my-viatics',
  'mis-actividades': 'my-activities',
  'mis-evidencias': 'my-evidences',
  'mis-vehiculos': 'my-vehicles',
  vehiculos: 'vehicles',
  actividades: 'activities',
  evidencias: 'evidences',
  herramientas: 'tools',
  mantenimiento: 'maintenance',
  monitoreo: 'noc',
  soporte: 'support',
  reclutamiento: 'recruiting',
  asistencia: 'attendance',
  'mis-vacaciones': 'my-vacation',
  multas: 'fines',
  organigrama: 'orgchart',
  'kpis-rh': 'kpis',
  nomina: 'employee-payments',
  gastos: 'expenses',
  bancos: 'banking',
  banca: 'banking',
  contabilidad: 'accounting',
  facturacion: 'invoicing',
  almacen: 'warehouse',
  inventario: 'warehouse',
  compras: 'procurement',
  auditoria: 'audit',
  documentos: 'documents',
  exportaciones: 'exports',
  notificaciones: 'notifications-center',
  calendario: 'calendar',
  'mi-perfil': 'my-profile',
  'mi-equipo': 'team',
  'mi-area': 'orgchart',
  aprobaciones: 'approvals',
  usuarios: 'users',
  configuracion: 'settings',
  empleados: 'hr',
  sanciones: 'fines',
  paginas: 'pages',
  casos: 'cases',
  noticias: 'news',
  redes: 'social',
  contactos: 'contacts',
  boletin: 'newsletter',
  cvs: 'recruiting',
  equipos: 'assets',
  'mi-agenda': 'dashboard',
  'mi-cuota': 'targets',
  'mis-leads': 'leads',
  'mis-clientes': 'clients',
  equipo: 'team',
};

const CROSS_PANEL_REMAPS: Array<[RegExp, string]> = [
  // ── /panel/* (portal legacy) ───────────────────────────────────────────
  // (\ /.*)? — NO (\ /?.*) : evita que /asistencias (plural Core) matchee /asistencia + "s"
  [/^\/panel\/asistencia(\/.*)?$/, '/erp/hr/attendance'],
  // Vehículos y herramientas viven en Core (`/erp/vehiculos`, `/erp/almacen/herramientas`).
  [/^\/panel\/vehiculos(\/.*)?$/, '/erp/vehiculos'],
  [/^\/panel\/herramientas(\/.*)?$/, '/erp/almacen/herramientas'],
  [/^\/panel\/actividades(\/?.*)$/, '/ops/activities'],
  [/^\/panel\/multas(\/?.*)$/, '/erp/hr/fines'],
  [/^\/panel\/ventas(\/.*)?$/, '/crm'],
  // El destino NO admite `$1`: `joinRemapTarget` concatena el resto capturado,
  // no hace sustitución de grupos. Con '/tickets$1' un bookmark de portal
  // `/panel/tickets/9` acababa en `/tickets$1/9`, que ninguna regla de la
  // whitelist del rol `cliente` reconoce → el cliente veía un bloqueo.
  [/^\/panel\/tickets(\/?.*)$/, '/tickets'],

  // ── /core/* (RBAC v1) ──────────────────────────────────────────────────
  [/^\/core\/clientes(\/.*)?$/, '/crm/clients'],
  [/^\/core\/cotizaciones(\/.*)?$/, '/crm/quotes'],
  [/^\/core\/crm-resumen(\/?.*)$/, '/crm/dashboard'],
  [/^\/core\/actividades(\/.*)?$/, '/ops/activities'],
  [/^\/core\/proyectos(\/.*)?$/, '/ops/projects'],
  [/^\/core\/mantenimiento(\/?.*)$/, '/ops/maintenance'],
  [/^\/core\/sla(\/?.*)$/, '/ops/support/sla'],
  [/^\/core\/viaticos(\/?.*)$/, '/erp/finance/viatics'],
  [/^\/core\/contabilidad(\/?.*)$/, '/erp/contabilidad'],
  [/^\/core\/facturacion(\/?.*)$/, '/erp/invoicing'],
  [/^\/core\/banca(\/?.*)$/, '/erp/banking'],
  [/^\/core\/gastos(\/?.*)$/, '/erp/finance/expenses'],
  [/^\/core\/compras(\/?.*)$/, '/erp/procurement'],
  [/^\/core\/inventario(\/.*)?$/, '/erp/almacen'],
  [/^\/core\/almacen(\/.*)?$/, '/erp/almacen'],
  [/^\/core\/catalogo(\/?.*)$/, '/crm/products'],
  [/^\/core\/empleados(\/?.*)$/, '/erp/hr'],
  [/^\/core\/nomina(\/?.*)$/, '/erp/finance/employee-payments'],
  [/^\/core\/asistencia(\/.*)?$/, '/erp/hr/attendance'],
  [/^\/core\/cvs(\/?.*)$/, '/ops/recruiting'],
  [/^\/core\/sanciones(\/?.*)$/, '/erp/hr/fines'],
  [/^\/core\/usuarios(\/?.*)$/, '/erp/users'],
  [/^\/core\/configuracion(\/?.*)$/, '/erp/settings'],
  [/^\/core\/auditoria(\/?.*)$/, '/erp/audit'],
  [/^\/core\/reportes(\/?.*)$/, '/erp/executive'],
  [/^\/core\/executive(\/?.*)$/, '/erp/executive'],
  [/^\/core\/aprobaciones(\/?.*)$/, '/erp/approvals'],
  [/^\/core\/dashboard(\/?.*)$/, '/erp/dashboard'],
  [/^\/core\/?$/, '/erp/dashboard'],

  // ── /sales/* (CRM legacy) ──────────────────────────────────────────────
  [/^\/sales\/oportunidades(\/.*)?$/, '/crm/opportunities'],
  [/^\/sales\/mis-leads(\/?.*)$/, '/crm/leads'],
  [/^\/sales\/mis-clientes(\/?.*)$/, '/crm/clients'],
  [/^\/sales\/cotizaciones(\/?.*)$/, '/crm/quotes'],
  [/^\/sales\/equipo(\/?.*)$/, '/crm/team'],
  [/^\/sales\/cuotas(\/?.*)$/, '/crm/targets'],
  [/^\/sales\/licitaciones(\/?.*)$/, '/crm/tenders'],
  [/^\/sales\/reportes(\/?.*)$/, '/crm/reports'],
  [/^\/sales\/catalogo(\/?.*)$/, '/crm/products'],
  [/^\/sales\/agenda(\/?.*)$/, '/crm/agenda'],
  [/^\/sales\/mi-cuota(\/?.*)$/, '/crm/targets'],
  [/^\/sales\/dashboard(\/?.*)$/, '/crm/dashboard'],

  // ── /ops/* español ─────────────────────────────────────────────────────
  [/^\/ops\/mis-actividades(\/?.*)$/, '/ops/my-activities'],
  [/^\/ops\/actividades(\/.*)?$/, '/ops/activities'],
  [/^\/ops\/evidences(\/?.*)$/, '/ops/activities?tab=evidencias'],
  [/^\/ops\/my-evidences(\/?.*)$/, '/ops/my-activities?tab=evidencias'],
  [/^\/ops\/evidencias(\/?.*)$/, '/ops/activities?tab=evidencias'],
  [/^\/ops\/mis-evidencias(\/?.*)$/, '/ops/my-activities?tab=evidencias'],
  [/^\/ops\/mis-viaticos(\/?.*)$/, '/ops/my-viatics'],
  [/^\/ops\/asistencia(\/.*)?$/, '/erp/hr/attendance'],
  [/^\/ops\/mis-vehiculos(\/?.*)$/, '/ops/my-vehicles'],
  [/^\/ops\/soporte(\/?.*)$/, '/ops/support'],
  [/^\/ops\/mantenimiento(\/?.*)$/, '/ops/maintenance'],
  [/^\/ops\/proyectos(\/.*)?$/, '/ops/projects'],
  [/^\/ops\/vehiculos(\/?.*)$/, '/ops/vehicles'],
  [/^\/ops\/mi-agenda(\/?.*)$/, '/ops/dashboard'],

  // ── Cross-panel ERP/OPS ────────────────────────────────────────────────
  [/^\/erp\/cvs(\/.*)?$/, '/ops/recruiting'],
  [/^\/erp\/recruiting(\/.*)?$/, '/ops/recruiting'],
  // `/erp/cotizaciones` ya no viaja a CRM: es la página de Core (ver el atajo de arriba).
  [/^\/erp\/quotes(\/.*)?$/, '/erp/cotizaciones'],
  // Inglés → Proyectos Core (misma idea que quotes → cotizaciones).
  [/^\/erp\/projects(\/.*)?$/, '/erp/proyectos'],
  // Costos › Por proyecto: el alias `proyectos`→`projects` la mandaba a una ruta que no existe, y ese
  // 308 se queda guardado en el navegador. Por eso la página vive en `por-proyecto` y las dos
  // direcciones viejas llegan ahí, sin riesgo de ciclo con el 308 guardado.
  [/^\/erp\/costos\/(?:proyectos|projects)(\/.*)?$/, '/erp/costos/por-proyecto'],
  [/^\/erp\/multas(\/?.*)$/, '/erp/hr/fines'],
  [/^\/erp\/fines(\/?.*)$/, '/erp/hr/fines'],
  [/^\/erp\/sanciones(\/?.*)$/, '/erp/hr/fines'],
  [/^\/erp\/asistencia(\/.*)?$/, '/erp/hr/attendance'],
  [/^\/erp\/attendance(\/.*)?$/, '/erp/hr/attendance'],
  // Typo/caché 308: plural mal formado por el regex viejo
  [/^\/erp\/hr\/attendances(\/.*)?$/, '/erp/asistencias'],
  [/^\/erp\/lunch-breaks(\/?.*)$/, '/erp/hr/lunch-breaks'],
  [/^\/erp\/my-lunch-breaks(\/?.*)$/, '/erp/hr/lunch-breaks'],
  [/^\/erp\/my-vacation(\/?.*)$/, '/erp/hr/attendance'],
  // El organigrama es uno solo, `/erp/organigrama` (el de RH, `/erp/hr/orgchart`, se quitó el 11-12-2026).
  [/^\/erp\/team(\/.*)?$/, '/erp/organigrama'],
  [/^\/erp\/my-area(\/.*)?$/, '/erp/organigrama'],
  [/^\/erp\/mi-area(\/.*)?$/, '/erp/organigrama'],
  [/^\/erp\/orgchart(\/.*)?$/, '/erp/organigrama'],
  [/^\/erp\/kpis(\/?.*)$/, '/erp/hr/kpis'],
  [/^\/erp\/kpis-rh(\/?.*)$/, '/erp/hr/kpis'],
  [/^\/ops\/my-vacation(\/?.*)$/, '/erp/hr/attendance'],
  [/^\/ops\/mis-vacaciones(\/?.*)$/, '/erp/hr/attendance'],
  [/^\/erp\/viaticos(\/?.*)$/, '/erp/finance/viatics'],
  [/^\/erp\/viatics(\/?.*)$/, '/erp/finance/viatics'],
  [/^\/erp\/expenses(\/?.*)$/, '/erp/finance/expenses'],
  [/^\/erp\/employee-payments(\/?.*)$/, '/erp/finance/employee-payments'],
  [/^\/erp\/contact-messages(\/?.*)$/, '/studio/contacts'],
  [/^\/erp\/accounting\/reports(\/?.*)$/, '/erp/contabilidad/reportes'],
  // Escritorio Contadora: la ruta vieja de pólizas vive bajo el hub.
  [/^\/erp\/accounting\/?$/, '/erp/contabilidad/polizas'],
  [/^\/erp\/procurement\/dashboard(\/?.*)$/, '/erp/procurement'],
  [/^\/ops\/work-projects(\/?.*)$/, '/ops/projects'],
  [/^\/ops\/assets\/depreciation(\/?.*)$/, '/ops/assets'],
  [/^\/erp\/financial-dashboard(\/?.*)$/, '/erp/executive'],
  [/^\/erp\/(?:reportes|reports)\/?$/, '/erp/exports'],
  [/^\/erp\/dashboard\/dashboard(\/?.*)$/, '/erp/dashboard'],
  [/^\/erp\/newsletter(\/?.*)$/, '/erp/news'],
  [/^\/erp\/warehouse\/stock(\/?.*)$/, '/erp/warehouse'],
  // Inglés legacy → Core Clientes (ya no mandar a CRM).
  [/^\/erp\/clients(\/.*)?$/, '/erp/clientes'],
  [/^\/erp\/empleados(\/?.*)$/, '/erp/hr'],
];

function joinRemapTarget(target: string, rest: string): string {
  if (!rest || rest === '/') return target;
  return `${target}${rest}`;
}

/**
 * Traduce paths legacy (español, /core, /sales) a rutas canónicas en
 * `apps/web/app/(panels)/*`.
 */
/**
 * Pantallas de la plataforma anterior que se quitaron el 11-12-2026 (solo abrían escribiendo la URL;
 * su código vive en C:\dev\datos\proyectos-claude\nexara\modulos-archivados). Un enlace viejo, un
 * marcador o un aviso que apunte a ellas cae en su equivalente de Core en vez de un 404.
 */
const RETIRADAS: ReadonlyArray<[RegExp, string]> = [
  [/^\/erp\/(?:dashboard|kb|news|newsletter|architecture|audit|documents|facilities)(?:\/.*)?$/, '/erp/pizarra'],
  [/^\/erp\/pizarra\/que-sigue\/?$/, '/erp/pizarra'],
  [/^\/erp\/(?:actividades|activities)\/(?:proyectos|projects)\/?$/, '/erp/proyectos'],
  [/^\/erp\/(?:actividades|activities)\/(?:diarias|tareas|servicios)\/?$/, '/erp/pizarra'],
  [/^\/erp\/activities\/?$/, '/erp/pizarra'],
  [/^\/erp\/clientes\/(?:comercial|corporativo|proyecto)\/?$/, '/erp/clientes'],
];

/**
 * A dónde manda el middleware una dirección de pantalla retirada, o null si la pantalla existe.
 * Va aparte de `remapLegacySlugs` a propósito: los permisos (`normalizePathToCanonical`) siguen
 * viendo la ruta vieja tal cual, así un módulo retirado no hereda los permisos de la pizarra.
 */
export function pantallaRetirada(pathname: string): string | null {
  for (const [re, destino] of RETIRADAS) if (re.test(pathname)) return destino;
  return null;
}

/** Ver arriba: traduce paths legacy a rutas canónicas. */
export function remapLegacySlugs(pathname: string): string {
  if (/^\/(?:crm|sales)\/(?:projects|proyectos)\/(?:new|nuevo)\/?$/.test(pathname)) return '/erp/proyectos/nuevo';
  // SalesProject usa otro id: resolver el vínculo antes de abrir la ficha maestra.
  const comercial = pathname.match(/^\/(?:crm|sales)\/(?:projects|proyectos)\/(\d+)(?:\/.*)?$/);
  if (comercial) return `/erp/proyectos/comercial/${comercial[1]}`;
  // WorkProject tiene ids propios: nunca trasladarlos al maestro.
  if (/^\/(?:erp|ops|core|crm|sales)\/work-projects(?:\/|$)/.test(pathname)) return '/erp/proyectos';
  // Los proyectos OPS ya usan el id del maestro operativo.
  const operational = pathname.match(/^\/(?:ops|core)\/(?:projects|proyectos)(\/.*)?$/);
  if (operational) return '/erp/proyectos' + (operational[1] ?? '');
  if (/^\/(?:crm|sales)\/(?:projects|proyectos)\/?$/.test(pathname)) return '/erp/proyectos';

  // Core ola1 canónicas en ES — evaluar ANTES de CROSS_PANEL / SEGMENT_ALIASES.
  if (pathname === '/erp/asistencias' || pathname.startsWith('/erp/asistencias/')) {
    return pathname;
  }
  if (pathname === '/erp/actividades' || pathname.startsWith('/erp/actividades/')) {
    return pathname;
  }
  // Clientes Core: no traducir "clientes"→"clients" ni mandar a /crm/clients.
  if (pathname === '/erp/clientes' || pathname.startsWith('/erp/clientes/')) {
    return pathname;
  }
  // Cotizaciones Core: desde el contrato del viernes son una página propia de /erp. Antes esta
  // ruta se remapeaba a /crm/quotes y, en superficie Core, terminaba rebotando a la pizarra.
  if (pathname === '/erp/cotizaciones' || pathname.startsWith('/erp/cotizaciones/')) {
    return pathname;
  }
  // Documentos Core (cartas, oficios e informes, e7fe512ff): sin este atajo el alias `documentos`→`documents` la
  // mandaba a `/erp/documents`, retirada, y de ahí a la pizarra: el módulo no abría para nadie (capataz por rol, 19-12).
  if (pathname === '/erp/documentos' || pathname.startsWith('/erp/documentos/')) {
    return pathname;
  }
  // Proyectos Core: la página del proyecto completo. Sin este atajo el alias
  // `proyectos`→`projects` la mandaba a `/erp/projects`, que no existe.
  if (pathname === '/erp/proyectos' || pathname.startsWith('/erp/proyectos/')) {
    return pathname;
  }
  // Escritorio Contadora (`/erp/contabilidad/*`): sin atajo el alias contabilidad→accounting
  // mandaba al módulo legacy de pólizas en `/erp/accounting`.
  if (pathname === '/erp/contabilidad' || pathname.startsWith('/erp/contabilidad/')) {
    return pathname;
  }
  // Mis actividades Core: no traducir "mis-actividades"→"my-activities" (eso es OPS).
  if (pathname === '/erp/mis-actividades' || pathname.startsWith('/erp/mis-actividades/')) {
    return pathname;
  }
  // Recursos de Core en español: sin el atajo, los alias `almacen`→`warehouse`,
  // `herramientas`→`tools`, `vehiculos`→`vehicles` y el remapeo de `organigrama` los sacaban
  // de su página (308 a rutas de OPS/RH que en Core rebotan). `operativo/clientes/12` es la ficha del cliente final.
  if (/^\/erp\/(almacen|vehiculos|organigrama|operativo)(\/|$)/.test(pathname)) {
    return pathname;
  }

  // Las cotizaciones de Servicios (30-12-2026): el alias `cotizaciones`→`quotes` las mandaba a la ficha de un ticket.
  if (/^\/erp\/servicios\/cotizaciones\/?$/.test(pathname)) return pathname;

  for (const [pattern, target] of CROSS_PANEL_REMAPS) {
    const match = pathname.match(pattern);
    if (!match) continue;
    const rest = match[1] || '';
    return joinRemapTarget(target, rest);
  }

  const segments = pathname.split('/').filter(Boolean);
  if (segments.length < 2) return pathname;

  const panel = segments[0];
  if (!['erp', 'crm', 'ops', 'studio', 'lab'].includes(panel)) return pathname;

  const remapped = segments.map((seg, idx) => {
    if (idx === 0) return seg;
    return SEGMENT_ALIASES[seg] || seg;
  });
  return '/' + remapped.join('/');
}

/** Prefijos legacy de panel → canónico (solo el primer segmento). */
export const LEGACY_PANEL_PREFIX_MAP: Record<string, string> = {
  '/core': '/erp',
  '/console': '/erp',
  '/consola': '/erp',
  '/contabilidad': '/erp',
  '/people': '/erp/hr',
  '/operacion': '/ops',
  '/noc': '/ops/noc',
  '/support': '/ops/support',
  '/ventas': '/crm',
  '/sales': '/crm',
  '/web': '/studio',
  '/portal': '/tickets',
};

/** Evita `/people/hr/...` → `/erp/hr/hr/...` tras el prefijo legacy. */
function dedupePanelPath(pathname: string): string {
  return pathname
    .replace(/^\/erp\/hr\/hr(\/|$)/, '/erp/hr$1')
    .replace(/^\/erp\/erp(\/|$)/, '/erp$1');
}

/** Normaliza prefijo legacy y aplica remapeo de slugs. */
export function normalizeLegacyPath(pathname: string): string {
  let clean = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  // Rutas /core/* y /sales/* tienen destinos cross-panel explícitos.
  clean = remapLegacySlugs(clean);
  for (const [legacy, canonical] of Object.entries(LEGACY_PANEL_PREFIX_MAP)) {
    if (clean === legacy) {
      clean = canonical;
      break;
    }
    if (clean.startsWith(`${legacy}/`)) {
      clean = `${canonical}${clean.slice(legacy.length)}`;
      break;
    }
  }
  clean = dedupePanelPath(clean);
  return remapLegacySlugs(clean);
}

/**
 * Normaliza relatedUrl completo (path + query) sin generar `?` duplicados.
 * Útil cuando el remap ya incluye `?tab=` y el emisor añade `activityId`.
 */
export function normalizeLegacyRelatedUrl(fullUrl: string): string {
  const qIdx = fullUrl.indexOf('?');
  const pathname = qIdx >= 0 ? fullUrl.slice(0, qIdx) : fullUrl;
  const originalSearch = qIdx >= 0 ? fullUrl.slice(qIdx + 1) : '';
  const remapped = normalizeLegacyPath(pathname);
  const rq = remapped.indexOf('?');
  const basePath = rq >= 0 ? remapped.slice(0, rq) : remapped;
  const remapSearch = rq >= 0 ? remapped.slice(rq + 1) : '';
  const params = new URLSearchParams(remapSearch);
  new URLSearchParams(originalSearch).forEach((value, key) => {
    params.set(key, value);
  });
  // Core-only: un módulo que se mudó a /erp (vehículos, herramientas, almacén, organigrama)
  // abre su página nueva con la misma query (`?highlight=`, `?tab=`, `?productId=`).
  const moved = CORE_SURFACE_ONLY ? coreMovedModulePath(basePath) : null;
  if (moved) {
    const qs = params.toString();
    return qs ? `${moved}?${qs}` : moved;
  }
  // Core-only: notificaciones/feeds guardados con rutas de OPS/CRM abren su equivalente /erp.
  const coreTarget = CORE_SURFACE_ONLY ? coreSurfaceRedirect(basePath, params) : null;
  if (coreTarget) return coreTarget;
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
