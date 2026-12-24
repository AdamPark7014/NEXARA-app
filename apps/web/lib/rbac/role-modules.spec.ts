/**
 * NEXARA · Red de seguridad del déficit de módulos por rol
 * ========================================================
 *
 * El fallo que esta suite existe para impedir: un rol se queda con un puñado de
 * módulos aunque su trabajo exija muchos más. Pasa porque el menú se decide en
 * TRES capas encadenadas y basta con que una niegue:
 *
 *   1. `PAGE_MATRIX`            (apps/web/lib/rbac/page-matrix.ts)    — whitelist de páginas
 *   2. `shouldShowModuleInSidebar` (apps/web/lib/section-views.ts)    — qué se pinta en el menú
 *   3. `URL_MATRIX` → `/me/navigation` (apps/api/.../url-matrix.ts)   — clip del servidor
 *
 * Como se intersectan, el resultado es siempre la MÁS restrictiva. Aquí se fija
 * el conjunto exacto que ve cada rol y, sobre todo, se exige que las tres capas
 * digan lo mismo: cualquier módulo que 1 y 2 concedan y 3 recorte es un bug.
 *
 * El catálogo que se fija es el del «Menú avanzado»: todo lo que el puesto
 * alcanza. El menú operativo (el de arranque) solo esconde `ADVANCED_ONLY_MODULE_IDS`,
 * y eso tiene su propia prueba abajo.
 */
import { describe, expect, it } from 'vitest';
import { MODULES, getModuleUrl, type ModuleEntry } from '@/lib/access-matrix';
import { buildUserSidebar, canUserAccessPath, enlaceSiPuede } from '@/lib/user-access';
import { veQueHaceCadaQuien } from '@/lib/actividades-panel-api';
import { ORG_EMAILS } from '@/lib/activity-kinds';
import { shouldShowModuleInSidebar } from '@/lib/section-views';
import { filterModulesByNavigation, type MeNavigation } from '@/lib/me-navigation';
import { ADVANCED_ONLY_MODULE_IDS } from '@/lib/nav-mode';
import { CORE_OLA1_MODULE_IDS } from '@/lib/core-surface';
import { canOpenPage } from '@/lib/rbac/page-matrix';
import { ALL_ROLES, ROLES, type RoleKey } from '@/lib/rbac/roles';
// La API es la tercera capa: se importa de verdad para que un recorte allí
// rompa esta suite en vez de descubrirse en producción.
import { URL_MATRIX } from '../../../api/src/common/rbac/url-matrix';
import { deriveModuleKeysFromPaths } from '../../../api/src/me/navigation-module-map';

const ALL_MODULES = Object.values(MODULES) as ModuleEntry[];

function userFor(role: RoleKey) {
  return { roleKey: role, isSuperAdmin: role === ROLES.SUPER_ADMIN };
}

/** Réplica exacta de lo que hace `AppShell`: sidebar y luego clip de `/me/navigation`. */
function navigationFor(role: RoleKey): MeNavigation {
  const paths = (URL_MATRIX[role] ?? []).map((r) => r.path);
  const { moduleKeys, webModuleIds } = deriveModuleKeysFromPaths(paths);
  return { roleKey: role, orgRoleKey: null, panels: [], paths, moduleKeys, webModuleIds };
}

/** Misma URL que enlaza el menú: Finanzas y RRHH viven en /erp (`routePanel`), no en /finance ni /hr. */
function passesPageMatrix(role: RoleKey, m: ModuleEntry): boolean {
  return canUserAccessPath(userFor(role), getModuleUrl(m.id));
}

function passesSidebarRules(role: RoleKey, m: ModuleEntry, advanced = true): boolean {
  return shouldShowModuleInSidebar(userFor(role), m, { advanced });
}

/** Módulos que el usuario ve de verdad, tras las tres capas (menú avanzado salvo que se pida el operativo). */
function visibleModules(role: RoleKey, advanced = true): string[] {
  const afterWeb = ALL_MODULES.filter(
    (m) => passesPageMatrix(role, m) && passesSidebarRules(role, m, advanced),
  );
  return filterModulesByNavigation(afterWeb, navigationFor(role))
    .map((m) => m.id)
    .sort();
}

/**
 * Conjunto esperado por rol. Si un cambio de RBAC mueve un módulo, este archivo
 * tiene que moverse en el mismo commit: es el registro de qué ve cada puesto.
 */
const EXPECTED_MODULES: Record<RoleKey, string[]> = {
  super_admin: [
    'approvals',
    'architecture',
    'asistencias',
    'attendance',
    'audit',
    'banking',
    'bi',
    'calendar',
    'chat',
    'companies',
    'crm-agenda',
    'crm-chat',
    'crm-clients',
    'crm-dashboard',
    'crm-leads',
    'crm-opportunities',
    'crm-pipeline',
    'crm-products',
    'crm-projects',
    'crm-quotes',
    'crm-reports',
    'crm-sales-team',
    'crm-targets',
    'crm-templates',
    'crm-tenders',
    'documents',
    'employee-payments',
    'erp-almacen',
    'erp-contabilidad',
    'erp-control',
    'erp-costos',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-servicios',
    'erp-vehiculos',
    'erp-ventas',
    'erp-videovigilancia',
    'executive',
    'expenses-admin',
    'exports',
    'facilities-access',
    'fines',
    'hr',
    'integra-access',
    'integra-alarms',
    'integra-anpr',
    'integra-attendance',
    'integra-audit',
    'integra-detection',
    'integra-espacios',
    'integra-events',
    'integra-home',
    'integra-map',
    'integra-my-profile',
    'integra-notifications',
    'integra-people',
    'integra-schedules',
    'integra-settings',
    'integra-vehicles',
    'integra-video',
    'integra-visitors',
    'invoicing',
    'kb',
    'kpis-equipo',
    'kpis-hr',
    'lab-ai',
    'lab-chat',
    'lab-flags',
    'lab-health',
    'lab-home',
    'lunch-breaks',
    'my-profile',
    'news',
    'notifications-center',
    'ops-activities',
    'ops-assets',
    'ops-chat',
    'ops-cvs',
    'ops-dashboard',
    'ops-dispatch',
    'ops-gps',
    'ops-maintenance',
    'ops-noc',
    'ops-projects',
    'ops-service-clients',
    'ops-support-inbox',
    'ops-support-sla',
    'ops-tools',
    'ops-vehicles',
    'orgchart',
    'pizarra',
    'procurement',
    'reuniones',
    'settings',
    'studio-cases',
    'studio-chat',
    'studio-contacts',
    'studio-dashboard',
    'studio-hero',
    'studio-leads',
    'studio-news',
    'studio-newsletter',
    'studio-pages',
    'studio-social',
    'supervision',
    'users',
    'viatics-admin',
    'warehouse',
  ],
  ceo: [
    'approvals',
    'architecture',
    'asistencias',
    'attendance',
    'audit',
    'banking',
    'bi',
    'calendar',
    'chat',
    'companies',
    'crm-agenda',
    'crm-chat',
    'crm-clients',
    'crm-dashboard',
    'crm-leads',
    'crm-opportunities',
    'crm-pipeline',
    'crm-products',
    'crm-projects',
    'crm-quotes',
    'crm-reports',
    'crm-sales-team',
    'crm-targets',
    'crm-templates',
    'crm-tenders',
    'documents',
    'employee-payments',
    'erp-almacen',
    'erp-contabilidad',
    'erp-costos',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-servicios',
    'erp-vehiculos',
    'erp-ventas',
    'erp-videovigilancia',
    'executive',
    'expenses-admin',
    'exports',
    'facilities-access',
    'fines',
    'hr',
    'integra-access',
    'integra-alarms',
    'integra-anpr',
    'integra-attendance',
    'integra-audit',
    'integra-detection',
    'integra-espacios',
    'integra-events',
    'integra-home',
    'integra-map',
    'integra-my-profile',
    'integra-notifications',
    'integra-people',
    'integra-schedules',
    'integra-settings',
    'integra-vehicles',
    'integra-video',
    'integra-visitors',
    'invoicing',
    'kb',
    'kpis-equipo',
    'kpis-hr',
    'lab-ai',
    'lab-chat',
    'lab-flags',
    'lab-health',
    'lab-home',
    'lunch-breaks',
    'my-profile',
    'news',
    'notifications-center',
    'ops-activities',
    'ops-assets',
    'ops-chat',
    'ops-cvs',
    'ops-dashboard',
    'ops-dispatch',
    'ops-gps',
    'ops-maintenance',
    'ops-noc',
    'ops-projects',
    'ops-service-clients',
    'ops-support-inbox',
    'ops-support-sla',
    'ops-tools',
    'ops-vehicles',
    'orgchart',
    'pizarra',
    'procurement',
    'reuniones',
    'settings',
    'studio-cases',
    'studio-chat',
    'studio-contacts',
    'studio-dashboard',
    'studio-hero',
    'studio-leads',
    'studio-news',
    'studio-newsletter',
    'studio-pages',
    'studio-social',
    'supervision',
    'users',
    'viatics-admin',
    'warehouse',
  ],
  arquitecto: [
    'approvals',
    'asistencias',
    'attendance',
    'calendar',
    'chat',
    'crm-projects',
    'crm-quotes',
    'dashboard',
    'documents',
    'erp-almacen',
    'erp-costos',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-vehiculos',
    'erp-videovigilancia',
    'exports',
    'integra-access',
    'integra-alarms',
    'integra-anpr',
    'integra-attendance',
    'integra-audit',
    'integra-detection',
    'integra-espacios',
    'integra-events',
    'integra-home',
    'integra-map',
    'integra-my-profile',
    'integra-notifications',
    'integra-people',
    'integra-schedules',
    'integra-settings',
    'integra-vehicles',
    'integra-video',
    'integra-visitors',
    'kb',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'ops-activities',
    'ops-assets',
    'ops-chat',
    'ops-cvs',
    'ops-dashboard',
    'ops-dispatch',
    'ops-gps',
    'ops-maintenance',
    'ops-noc',
    'ops-projects',
    'ops-service-clients',
    'ops-support-inbox',
    'ops-support-sla',
    'ops-tools',
    'orgchart',
    'pizarra',
    'reuniones',
    'supervision',
    'viatics-admin',
  ],
  dir_operaciones: [
    'approvals',
    'architecture',
    'asistencias',
    'attendance',
    'bi',
    'calendar',
    'chat',
    'companies',
    'crm-dashboard',
    'crm-pipeline',
    'crm-projects',
    'crm-quotes',
    'crm-reports',
    'crm-tenders',
    'dashboard',
    'documents',
    'employee-payments',
    'erp-almacen',
    'erp-costos',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-servicios',
    'erp-vehiculos',
    'erp-ventas',
    'erp-videovigilancia',
    'executive',
    'expenses-admin',
    'exports',
    'facilities-access',
    'integra-access',
    'integra-alarms',
    'integra-anpr',
    'integra-attendance',
    'integra-audit',
    'integra-detection',
    'integra-espacios',
    'integra-events',
    'integra-home',
    'integra-map',
    'integra-my-profile',
    'integra-notifications',
    'integra-people',
    'integra-schedules',
    'integra-settings',
    'integra-vehicles',
    'integra-video',
    'integra-visitors',
    'kb',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'news',
    'notifications-center',
    'ops-activities',
    'ops-assets',
    'ops-chat',
    'ops-cvs',
    'ops-dashboard',
    'ops-dispatch',
    'ops-gps',
    'ops-maintenance',
    'ops-noc',
    'ops-projects',
    'ops-service-clients',
    'ops-support-inbox',
    'ops-support-sla',
    'ops-tools',
    'ops-vehicles',
    'orgchart',
    'pizarra',
    'procurement',
    'reuniones',
    'supervision',
    'viatics-admin',
    'warehouse',
  ],
  dir_admin: [
    'approvals',
    'architecture',
    'asistencias',
    'attendance',
    'audit',
    'banking',
    'bi',
    'calendar',
    'chat',
    'companies',
    'crm-agenda',
    'crm-clients',
    'crm-dashboard',
    'crm-leads',
    'crm-opportunities',
    'crm-pipeline',
    'crm-products',
    'crm-projects',
    'crm-quotes',
    'crm-reports',
    'crm-sales-team',
    'crm-targets',
    'crm-templates',
    'crm-tenders',
    'dashboard',
    'documents',
    'employee-payments',
    'erp-almacen',
    'erp-contabilidad',
    'erp-costos',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-servicios',
    'erp-vehiculos',
    'erp-ventas',
    'erp-videovigilancia',
    'executive',
    'expenses-admin',
    'exports',
    'facilities-access',
    'fines',
    'hr',
    'invoicing',
    'kb',
    'kpis-equipo',
    'kpis-hr',
    'lunch-breaks',
    'my-profile',
    'news',
    'notifications-center',
    'ops-activities',
    'ops-projects',
    'orgchart',
    'pizarra',
    'procurement',
    'reuniones',
    'settings',
    'supervision',
    'users',
    'viatics-admin',
    'warehouse',
  ],
  coord_admin: [
    'approvals',
    'asistencias',
    'attendance',
    'banking',
    'calendar',
    'chat',
    'companies',
    'crm-agenda',
    'crm-clients',
    'crm-dashboard',
    'crm-leads',
    'crm-opportunities',
    'crm-pipeline',
    'crm-products',
    'crm-projects',
    'crm-quotes',
    'dashboard',
    'documents',
    'employee-payments',
    'erp-almacen',
    'erp-contabilidad',
    'erp-costos',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-servicios',
    'erp-vehiculos',
    'erp-videovigilancia',
    'expenses-admin',
    'exports',
    'hr',
    'kb',
    'kpis-equipo',
    'kpis-hr',
    'lunch-breaks',
    'my-profile',
    'news',
    'notifications-center',
    'ops-activities',
    'ops-projects',
    'orgchart',
    'pizarra',
    'procurement',
    'reuniones',
    'supervision',
    'users',
    'viatics-admin',
    'warehouse',
  ],
  administrativo: [
    'approvals',
    'asistencias',
    'attendance',
    'calendar',
    'chat',
    'companies',
    'crm-agenda',
    'crm-clients',
    'crm-leads',
    'crm-pipeline',
    'crm-quotes',
    'dashboard',
    'documents',
    'erp-almacen',
    'erp-costos',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-servicios',
    'erp-videovigilancia',
    'expenses-admin',
    'exports',
    'invoicing',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'news',
    'notifications-center',
    'pizarra',
    'procurement',
    'reuniones',
    'supervision',
    'viatics-admin',
    'warehouse',
  ],
  coord_operaciones: [
    'approvals',
    'asistencias',
    'attendance',
    'calendar',
    'chat',
    'crm-quotes',
    'documents',
    'erp-almacen',
    'erp-costos',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-servicios',
    'erp-vehiculos',
    'erp-videovigilancia',
    'exports',
    'integra-access',
    'integra-alarms',
    'integra-anpr',
    'integra-attendance',
    'integra-audit',
    'integra-detection',
    'integra-espacios',
    'integra-events',
    'integra-home',
    'integra-map',
    'integra-my-profile',
    'integra-notifications',
    'integra-people',
    'integra-schedules',
    'integra-settings',
    'integra-vehicles',
    'integra-video',
    'integra-visitors',
    'kb',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'ops-activities',
    'ops-assets',
    'ops-chat',
    'ops-cvs',
    'ops-dashboard',
    'ops-dispatch',
    'ops-gps',
    'ops-maintenance',
    'ops-noc',
    'ops-projects',
    'ops-service-clients',
    'ops-support-inbox',
    'ops-support-sla',
    'ops-tools',
    'ops-vehicles',
    'orgchart',
    'pizarra',
    'reuniones',
    'supervision',
    'viatics-admin',
  ],
  ing_campo: [
    'asistencias',
    'attendance',
    'calendar',
    'chat',
    'documents',
    'erp-herramientas',
    'erp-organigrama',
    'erp-servicios',
    'erp-vehiculos',
    'exports',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'ops-chat',
    'ops-dashboard',
    'ops-dispatch',
    'ops-my-activities',
    'ops-my-vehicles',
    'ops-tools',
    'pizarra',
    'reuniones',
    'supervision',
    'viatics-admin',
  ],
  ing_soporte: [
    'asistencias',
    'attendance',
    'calendar',
    'chat',
    'crm-quotes',
    'documents',
    'erp-herramientas',
    'erp-organigrama',
    'erp-servicios',
    'erp-vehiculos',
    'exports',
    'integra-access',
    'integra-alarms',
    'integra-anpr',
    'integra-attendance',
    'integra-audit',
    'integra-detection',
    'integra-espacios',
    'integra-events',
    'integra-home',
    'integra-map',
    'integra-my-profile',
    'integra-notifications',
    'integra-people',
    'integra-schedules',
    'integra-settings',
    'integra-vehicles',
    'integra-video',
    'integra-visitors',
    'kb',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'ops-chat',
    'ops-dashboard',
    'ops-my-activities',
    'ops-noc',
    'ops-support-inbox',
    'ops-support-sla',
    'ops-tools',
    'pizarra',
    'reuniones',
    'supervision',
    'viatics-admin',
  ],
  // Encargado de Soporte: lo del ingeniero de soporte sin cotizaciones del CRM (paridad enc-soporte).
  enc_soporte: [
    'asistencias',
    'attendance',
    'calendar',
    'chat',
    'documents',
    'erp-costos',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-servicios',
    'erp-vehiculos',
    'erp-videovigilancia',
    'exports',
    'integra-access',
    'integra-alarms',
    'integra-anpr',
    'integra-attendance',
    'integra-audit',
    'integra-detection',
    'integra-espacios',
    'integra-events',
    'integra-home',
    'integra-map',
    'integra-my-profile',
    'integra-notifications',
    'integra-people',
    'integra-schedules',
    'integra-settings',
    'integra-vehicles',
    'integra-video',
    'integra-visitors',
    'kb',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'ops-chat',
    'ops-dashboard',
    'ops-my-activities',
    'ops-noc',
    'ops-support-inbox',
    'ops-support-sla',
    'ops-tools',
    'pizarra',
    'reuniones',
    'supervision',
    'viatics-admin',
  ],
  coord_ventas: [
    'approvals',
    'attendance',
    'calendar',
    'chat',
    'crm-agenda',
    'crm-chat',
    'crm-clients',
    'crm-dashboard',
    'crm-leads',
    'crm-opportunities',
    'crm-pipeline',
    'crm-products',
    'crm-projects',
    'crm-quotes',
    'crm-reports',
    'crm-sales-team',
    'crm-targets',
    'crm-templates',
    'crm-tenders',
    'dashboard',
    'documents',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-vehiculos',
    'erp-ventas',
    'erp-videovigilancia',
    'exports',
    'kb',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'orgchart',
    'pizarra',
    'reuniones',
    'studio-contacts',
    'studio-leads',
    'supervision',
    'viatics-admin',
  ],
  vendedor: [
    'attendance',
    'calendar',
    'chat',
    'crm-agenda',
    'crm-chat',
    'crm-clients',
    'crm-dashboard',
    'crm-leads',
    'crm-opportunities',
    'crm-pipeline',
    'crm-products',
    'crm-projects',
    'crm-quotes',
    'erp-cotizaciones',
    'erp-documentos',
    'erp-herramientas',
    'erp-operativo',
    'erp-organigrama',
    'erp-proyectos',
    'erp-vehiculos',
    'erp-ventas',
    'exports',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'pizarra',
    'reuniones',
    'supervision',
    'viatics-admin',
  ],
  lider_diseno: [
    'asistencias',
    'attendance',
    'calendar',
    'chat',
    'crm-products',
    'crm-quotes',
    'crm-templates',
    'erp-herramientas',
    'erp-organigrama',
    'erp-vehiculos',
    'exports',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'pizarra',
    'reuniones',
    'studio-cases',
    'studio-chat',
    'studio-contacts',
    'studio-dashboard',
    'studio-hero',
    'studio-leads',
    'studio-news',
    'studio-newsletter',
    'studio-pages',
    'studio-social',
    'supervision',
    'viatics-admin',
  ],
  disenador: [
    'attendance',
    'calendar',
    'chat',
    'crm-products',
    'crm-quotes',
    'erp-herramientas',
    'erp-organigrama',
    'erp-vehiculos',
    'exports',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'pizarra',
    'reuniones',
    'studio-cases',
    'studio-chat',
    'studio-contacts',
    'studio-dashboard',
    'studio-hero',
    'studio-leads',
    'studio-news',
    'studio-newsletter',
    'studio-pages',
    'studio-social',
    'supervision',
    'viatics-admin',
  ],
  rh: [
    'approvals',
    'asistencias',
    'attendance',
    'calendar',
    'chat',
    'dashboard',
    'documents',
    'employee-payments',
    'erp-herramientas',
    'erp-organigrama',
    'erp-vehiculos',
    'exports',
    'fines',
    'hr',
    'kb',
    'kpis-equipo',
    'kpis-hr',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'ops-cvs',
    'orgchart',
    'pizarra',
    'reuniones',
    'supervision',
    'viatics-admin',
  ],
  contabilidad: [
    'approvals',
    'attendance',
    'banking',
    'calendar',
    'chat',
    'crm-projects',
    'crm-quotes',
    'dashboard',
    'documents',
    'employee-payments',
    'erp-contabilidad',
    'erp-costos',
    'erp-organigrama',
    'erp-proyectos',
    'expenses-admin',
    'exports',
    'invoicing',
    'kb',
    'kpis-equipo',
    'lunch-breaks',
    'my-profile',
    'notifications-center',
    'pizarra',
    'reuniones',
    'supervision',
    'viatics-admin',
  ],
  cliente: [
    'integra-access',
    'integra-alarms',
    'integra-anpr',
    'integra-events',
    'integra-home',
    'integra-map',
    'integra-my-profile',
    'integra-notifications',
    'integra-people',
    'integra-vehicles',
    'integra-video',
    'integra-visitors',
  ],
};

/** Suelo por puesto: por debajo de esto el rol no puede hacer su trabajo. */
const MIN_MODULES: Partial<Record<RoleKey, number>> = {
  administrativo: 17,
  contabilidad: 19,
  rh: 16,
  vendedor: 15,
  coord_ventas: 25,
  ing_campo: 13,
  ing_soporte: 30,
  coord_operaciones: 40,
  arquitecto: 40,
  dir_admin: 45,
  dir_operaciones: 55,
  coord_admin: 34, // sin «Incidencias y sanciones» (24-12-2026): la API ya le negaba las multas y abre el tablero de RH
  lider_diseno: 18,
  disenador: 17,
  ceo: 90,
  super_admin: 90,
};

describe('modulos visibles por rol', () => {
  it.each(ALL_ROLES)('%s ve exactamente su catalogo', (role) => {
    expect(visibleModules(role)).toEqual(EXPECTED_MODULES[role]);
  });

  it('ningun rol interno se queda por debajo de su suelo de trabajo', () => {
    for (const [role, floor] of Object.entries(MIN_MODULES) as Array<[RoleKey, number]>) {
      expect(visibleModules(role).length, `${role} bajo de ${floor} modulos`).toBeGreaterThanOrEqual(floor);
    }
  });

  it('el super admin ve el catalogo completo salvo bandejas personales y pestanas', () => {
    // `ops-my-*` son bandejas de otro; evidencias y contratos viven como pestana
    // dentro de Actividades y Mantenimiento; el ejecutivo sustituye al dashboard.
    // Tareas/Proyectos/Servicios y «Mis actividades» se consolidaron en la Pizarra;
    // Clientes salió del menú de todos (Adam, 13-12-2026, punto 2.1): cada cliente vive en su vertiente.
    // `gestion-viaticos` se unió a Viáticos (24-12-2026).
    // `accounting` (pólizas) ya no es entrada de menú: vive en /erp/contabilidad/polizas.
    const shown = new Set(EXPECTED_MODULES.super_admin);
    expect(ALL_MODULES.filter((m) => !shown.has(m.id)).map((m) => m.id).sort()).toEqual([
      'accounting',
      'activities-daily',
      'activities-projects',
      'activities-services',
      'dashboard',
      'erp-clients',
      'gestion-viaticos',
      'mis-actividades',
      'ops-evidences',
      'ops-maintenance-contracts',
      'ops-my-activities',
      'ops-my-evidences',
      'ops-my-vehicles',
      'ops-my-viatics',
      'ops-viatics',
    ]);
  });

  it('el menu operativo solo esconde los modulos del menu avanzado', () => {
    // El menú de arranque es el operativo: Analítica, Calendario, KB, etc. se
    // reactivan con «Menú avanzado». Esconder cualquier otra cosa sería un recorte.
    const advancedOnly = new Set<string>(ADVANCED_ONLY_MODULE_IDS);
    for (const role of ALL_ROLES) {
      expect(visibleModules(role, false), role).toEqual(
        visibleModules(role).filter((id) => !advancedOnly.has(id)),
      );
    }
  });
});

describe('Core: todo vive en /erp', () => {
  it('cada modulo del menu de Core enlaza dentro de /erp', () => {
    for (const id of CORE_OLA1_MODULE_IDS) {
      expect(getModuleUrl(id as ModuleEntry['id']), id).toMatch(/^\/erp\//);
    }
  });

  it('quien tiene paginas de Core llega a la pizarra y a sus asistencias', () => {
    // Mismos puestos que reciben `CORE_OLA1_URL_RULES` en la API.
    for (const role of [
      ROLES.ARQUITECTO,
      ROLES.ADMINISTRATIVO,
      ROLES.COORD_OPERACIONES,
      ROLES.ING_CAMPO,
      ROLES.ING_SOPORTE,
      ROLES.LIDER_DISENO,
    ]) {
      expect(visibleModules(role), role).toEqual(expect.arrayContaining(['pizarra', 'asistencias']));
    }
  });
});

describe('coherencia de las tres capas', () => {
  it('lo que la web concede, /me/navigation no lo recorta', () => {
    const clipped: string[] = [];
    for (const role of ALL_ROLES) {
      const afterWeb = ALL_MODULES.filter(
        (m) => passesPageMatrix(role, m) && passesSidebarRules(role, m),
      );
      const afterNav = new Set(
        filterModulesByNavigation(afterWeb, navigationFor(role)).map((m) => m.id),
      );
      for (const m of afterWeb) {
        if (!afterNav.has(m.id)) clipped.push(`${role} -> ${m.id}`);
      }
    }
    expect(clipped).toEqual([]);
  });

  it('el comodin raiz de url-matrix significa acceso total, no cero', () => {
    // `/**` colapsaba a base vacia y dejaba al super admin con 1 modulo.
    const nav: MeNavigation = {
      roleKey: 'super_admin',
      orgRoleKey: null,
      panels: [],
      paths: ['/**'],
      moduleKeys: [],
      webModuleIds: ['my-profile'],
    };
    expect(filterModulesByNavigation(ALL_MODULES, nav)).toHaveLength(ALL_MODULES.length);
  });

  it('una navegacion vacia nunca recorta (build viejo o API caida)', () => {
    const nav: MeNavigation = {
      roleKey: 'vendedor',
      orgRoleKey: null,
      panels: [],
      paths: [],
      moduleKeys: [],
      webModuleIds: [],
    };
    expect(filterModulesByNavigation(ALL_MODULES, nav)).toHaveLength(ALL_MODULES.length);
  });
});

describe('el modulo se abre entero, no solo su listado', () => {
  // Un path sin `/**` deja ver la lista y bloquea el detalle: el usuario cree
  // que tiene el modulo hasta que hace clic en la primera fila.
  const LIST_AND_DETAIL: Array<[RoleKey, string]> = [
    [ROLES.ADMINISTRATIVO, '/erp/invoicing'],
    [ROLES.ADMINISTRATIVO, '/erp/warehouse'],
    [ROLES.ADMINISTRATIVO, '/erp/procurement'],
    [ROLES.COORD_ADMIN, '/erp/procurement'],
    [ROLES.CONTABILIDAD, '/erp/invoicing'],
    [ROLES.CONTABILIDAD, '/crm/quotes'],
    [ROLES.COORD_OPERACIONES, '/crm/quotes'],
    [ROLES.DIR_ADMIN, '/crm/tenders'],
    [ROLES.DIR_OPERACIONES, '/erp/warehouse'],
    [ROLES.DIR_OPERACIONES, '/erp/procurement'],
    [ROLES.ING_SOPORTE, '/crm/quotes'],
  ];

  it.each(LIST_AND_DETAIL)('%s abre %s y tambien su detalle', (role, path) => {
    expect(canOpenPage(role, path)).toBe(true);
    expect(canOpenPage(role, `${path}/123`)).toBe(true);
  });

  it('no queda ningun modulo con listado accesible y detalle bloqueado', () => {
    const parents = [
      '/crm/clients',
      '/crm/leads',
      '/crm/opportunities',
      '/crm/projects',
      '/crm/quotes',
      '/crm/tenders',
      '/erp/invoicing',
      '/erp/warehouse',
      '/erp/procurement',
      '/ops/activities',
      '/ops/projects',
      '/ops/service-clients',
      '/ops/support',
      '/ops/vehicles',
      '/erp/almacen',
      '/erp/vehiculos',
    ];
    const broken: string[] = [];
    for (const role of ALL_ROLES) {
      if (role === ROLES.SUPER_ADMIN) continue;
      for (const p of parents) {
        if (canOpenPage(role, p) && !canOpenPage(role, `${p}/123`)) broken.push(`${role} -> ${p}`);
      }
    }
    expect(broken).toEqual([]);
  });
});

describe('cada puesto llega a su objeto de trabajo', () => {
  // Casos reportados por el dueno del producto. Cada asercion nombra la funcion
  // documentada en `docs/AREAS-VS-SISTEMA.md` que la justifica.
  it('administrativo factura (Adam, 24-12-2026) sin ver pólizas ni bancos', () => {
    expect(visibleModules(ROLES.ADMINISTRATIVO)).toContain('invoicing');
    expect(canOpenPage(ROLES.ADMINISTRATIVO, '/erp/invoicing/42')).toBe(true);
    for (const ruta of ['/erp/contabilidad', '/erp/contabilidad/polizas', '/erp/banking']) {
      expect(canOpenPage(ROLES.ADMINISTRATIVO, ruta)).toBe(false);
    }
  });

  it('las externas (coord_admin y rh) no abren facturas', () => {
    for (const rol of [ROLES.COORD_ADMIN, ROLES.RH]) {
      expect(visibleModules(rol)).not.toContain('invoicing');
      expect(canOpenPage(rol, '/erp/invoicing/42')).toBe(false);
    }
  });

  it('administrativo da seguimiento a clientes: leads, embudo y agenda', () => {
    expect(visibleModules(ROLES.ADMINISTRATIVO)).toEqual(
      expect.arrayContaining(['crm-clients', 'crm-leads', 'crm-pipeline', 'crm-agenda']),
    );
  });

  it('administrativo compra a mayorista y consulta almacen', () => {
    expect(visibleModules(ROLES.ADMINISTRATIVO)).toEqual(
      expect.arrayContaining(['procurement', 'warehouse']),
    );
  });

  it('ing_soporte tiene el NOC, que es donde vive su turno', () => {
    expect(visibleModules(ROLES.ING_SOPORTE)).toEqual(
      expect.arrayContaining(['ops-noc', 'ops-support-inbox', 'ops-support-sla']),
    );
    expect(canOpenPage(ROLES.ING_SOPORTE, '/ops/noc')).toBe(true);
  });

  it('vendedor ve Oportunidades y su pipeline', () => {
    expect(visibleModules(ROLES.VENDEDOR)).toEqual(
      expect.arrayContaining([
        'crm-opportunities',
        'crm-pipeline',
        'crm-leads',
        'crm-quotes',
        'crm-clients',
      ]),
    );
  });

  it('quien abre Aprobaciones abre «Cuando no esté», que está dentro (24-12-2026: a todos los regresaba al Inicio)', () => {
    for (const rol of Object.values(ROLES)) {
      expect([rol, canOpenPage(rol, '/erp/approvals/cuando-no-este')]).toEqual([rol, canOpenPage(rol, '/erp/approvals')]);
    }
  });

  it('arquitecto valida los cierres: aprobaciones + supervision OPS', () => {
    expect(canOpenPage(ROLES.ARQUITECTO, '/erp/approvals')).toBe(true);
    expect(visibleModules(ROLES.ARQUITECTO)).toEqual(
      expect.arrayContaining(['approvals', 'ops-activities', 'documents', 'kb']),
    );
  });

  it('arquitecto conserva INTEGRA, que /me/navigation le borraba entero', () => {
    expect(visibleModules(ROLES.ARQUITECTO)).toEqual(
      expect.arrayContaining(['integra-home', 'integra-video', 'integra-access']),
    );
  });

  it('rh autoriza permisos y lleva pagos al personal', () => {
    expect(visibleModules(ROLES.RH)).toEqual(
      expect.arrayContaining(['approvals', 'hr', 'fines', 'employee-payments', 'attendance']),
    );
  });

  it('contabilidad autoriza gastos y abre la cotizacion que factura', () => {
    expect(visibleModules(ROLES.CONTABILIDAD)).toEqual(
      expect.arrayContaining(['approvals', 'erp-contabilidad', 'invoicing', 'crm-quotes']),
    );
    expect(canOpenPage(ROLES.CONTABILIDAD, '/crm/quotes/7')).toBe(true);
  });

  it('coord_ventas tiene calendario propio y los leads del sitio', () => {
    expect(visibleModules(ROLES.COORD_VENTAS)).toEqual(
      expect.arrayContaining(['calendar', 'studio-leads', 'studio-contacts', 'approvals']),
    );
  });

  // Calendario está en el menú avanzado desde el menú operativo; el puesto lo sigue alcanzando.
  it('el equipo de diseno conserva chat y calendario', () => {
    for (const role of [ROLES.LIDER_DISENO, ROLES.DISENADOR]) {
      expect(visibleModules(role)).toEqual(expect.arrayContaining(['chat', 'calendar']));
    }
  });

  it('el ingeniero de campo llega a documentos y su calendario', () => {
    expect(visibleModules(ROLES.ING_CAMPO)).toEqual(
      expect.arrayContaining(['documents', 'calendar']),
    );
  });

  it('el cliente externo sigue confinado al portal y su INTEGRA', () => {
    expect(visibleModules(ROLES.CLIENTE).every((id) => id.startsWith('integra-'))).toBe(true);
    expect(canOpenPage(ROLES.CLIENTE, '/erp/invoicing')).toBe(false);
    expect(canOpenPage(ROLES.CLIENTE, '/integra/settings')).toBe(false);
  });

  it('ampliar no rompio el confinamiento: nadie operativo entra en gobierno', () => {
    for (const role of [ROLES.ING_CAMPO, ROLES.ING_SOPORTE, ROLES.VENDEDOR, ROLES.DISENADOR]) {
      expect(canOpenPage(role, '/erp/users')).toBe(false);
      expect(canOpenPage(role, '/erp/accounting')).toBe(false);
      expect(canOpenPage(role, '/erp/banking')).toBe(false);
      expect(canOpenPage(role, '/erp/settings')).toBe(false);
    }
    // Facturacion fiscal sigue fuera del alcance operativo.
    expect(canOpenPage(ROLES.ING_CAMPO, '/erp/invoicing')).toBe(false);
    expect(canOpenPage(ROLES.VENDEDOR, '/erp/invoicing')).toBe(false);
  });
});

describe('Core · Recursos (almacen, herramientas, vehiculos, organigrama)', () => {
  const INTERNAL = ALL_ROLES.filter((r) => r !== ROLES.CLIENTE);

  it('campo y operaciones piden herramienta y vehiculo; oficina financiera no', () => {
    const FIELD_AND_OPS = INTERNAL.filter(
      (r) => r !== ROLES.ADMINISTRATIVO && r !== ROLES.CONTABILIDAD,
    );
    for (const role of FIELD_AND_OPS) {
      expect(visibleModules(role), role).toEqual(
        expect.arrayContaining(['erp-herramientas', 'erp-vehiculos', 'erp-organigrama']),
      );
      expect(canOpenPage(role, '/erp/almacen/herramientas'), role).toBe(true);
      expect(canOpenPage(role, '/erp/vehiculos/mis-vehiculos'), role).toBe(true);
      expect(canOpenPage(role, '/erp/organigrama'), role).toBe(true);
    }
    for (const role of [ROLES.ADMINISTRATIVO, ROLES.CONTABILIDAD]) {
      expect(visibleModules(role), role).not.toContain('erp-herramientas');
      expect(visibleModules(role), role).not.toContain('erp-vehiculos');
      expect(visibleModules(role), role).toContain('erp-organigrama');
    }
    expect(visibleModules(ROLES.CLIENTE)).not.toContain('erp-vehiculos');
    expect(canOpenPage(ROLES.CLIENTE, '/erp/vehiculos')).toBe(false);
  });

  it('el almacen lo operan almacen y administracion, y lo consultan direccion y coordinadores', () => {
    for (const role of [
      ROLES.CEO,
      ROLES.DIR_ADMIN,
      ROLES.DIR_OPERACIONES,
      ROLES.COORD_ADMIN,
      ROLES.ADMINISTRATIVO,
      ROLES.COORD_OPERACIONES,
      ROLES.ARQUITECTO,
    ]) {
      expect(visibleModules(role), role).toContain('erp-almacen');
      expect(canOpenPage(role, '/erp/almacen/5'), role).toBe(true);
    }
    for (const role of [ROLES.ING_CAMPO, ROLES.ING_SOPORTE, ROLES.VENDEDOR, ROLES.RH, ROLES.CONTABILIDAD]) {
      expect(visibleModules(role), role).not.toContain('erp-almacen');
      expect(canOpenPage(role, '/erp/almacen'), role).toBe(false);
    }
  });

  it('pedir herramienta no abre el almacen', () => {
    expect(canOpenPage(ROLES.ING_CAMPO, '/erp/almacen/herramientas?tab=requests')).toBe(true);
    expect(canOpenPage(ROLES.ING_CAMPO, '/erp/almacen')).toBe(false);
  });
});

describe('Clientes en el menu: quien lleva actividades comerciales', () => {
  /** El menu de Core de una persona concreta, tal como lo arma `AppShell`: sidebar y clip del servidor. */
  function menuDe(email: string, role: RoleKey, extra: Record<string, unknown> = {}): string[] {
    const user = { email, roleKey: role, ...extra };
    const items = buildUserSidebar('erp', user).flatMap((g) => g.items);
    return filterModulesByNavigation(items, navigationFor(role)).map((m) => m.id);
  }

  // Los mismos que `activity-kinds.ts` deja crear o recibir una actividad comercial,
  // con la clave de rol que les da `prisma/seed-core-roster.ts`.
  const COMERCIALES: Array<[string, string, RoleKey]> = [
    ['David', ORG_EMAILS.david, ROLES.COORD_OPERACIONES],
    ['Luis', ORG_EMAILS.luis, ROLES.COORD_OPERACIONES],
    ['Antonio', ORG_EMAILS.antonio, ROLES.ENC_SOPORTE],
    ['Daniela', ORG_EMAILS.daniela, ROLES.ADMINISTRATIVO],
    ['Monica', ORG_EMAILS.monica, ROLES.ADMINISTRATIVO],
    ['Josue', ORG_EMAILS.josue, ROLES.ARQUITECTO],
    // Paulina no esta en la matriz de sectores: entra por llevar actividades comerciales.
    ['Paulina', 'finanzas@nexara.com.mx', ROLES.ADMINISTRATIVO],
  ];

  // Adam, 13-12-2026 (lista del 14-12, punto 2.1): «El módulo de clientes pues lo vamos a quitar». Los clientes
  // viven en su vertiente (Proyectos, Servicios, Operativo); el padrón viejo ya no está en el menú de nadie, pero
  // sus páginas siguen abriendo por enlace (desde una cotización, un proyecto o el buscador).
  it.each(COMERCIALES)('%s ya no tiene Clientes en el menú; la ficha del cliente le sigue abriendo por enlace', (_nombre, email, role) => {
    const menu = menuDe(email, role);
    expect(menu).not.toContain('erp-clients');
    expect(menu).toContain('erp-cotizaciones');
    expect(canOpenPage(role, '/erp/clientes')).toBe(true);
    expect(canOpenPage(role, '/erp/clientes/12')).toBe(true);
  });

  it('tampoco Christian ni la cuenta de desarrollo', () => {
    expect(menuDe(ORG_EMAILS.ceo, ROLES.CEO)).not.toContain('erp-clients');
    expect(menuDe(ORG_EMAILS.developer, ROLES.SUPER_ADMIN, { isSuperAdmin: true })).not.toContain('erp-clients');
  });

  it('quien solo lleva tareas, proyectos o servicios no lo ve, aunque su rol abra la pagina', () => {
    // Campo y soporte: ni menu ni pagina.
    expect(menuDe(ORG_EMAILS.joan, ROLES.ING_CAMPO)).not.toContain('erp-clients');
    expect(menuDe(ORG_EMAILS.carolina, ROLES.ING_SOPORTE)).not.toContain('erp-clients');
    // Un administrativo que no lleva actividades comerciales: la pagina le abre por enlace
    // (su rol tiene padron), pero el menu no se la pone.
    expect(menuDe('otra.persona@nexara.com.mx', ROLES.ADMINISTRATIVO)).not.toContain('erp-clients');
    expect(canOpenPage(ROLES.ADMINISTRATIVO, '/erp/clientes')).toBe(true);
  });
});

describe('Centro de control: solo la plataforma', () => {
  it('ningún rol que no sea super admin lo ve en el menú, ni el CEO ni la dirección', () => {
    for (const role of ALL_ROLES) {
      if (role === ROLES.SUPER_ADMIN) continue;
      expect(visibleModules(role), role).not.toContain('erp-control');
    }
    expect(visibleModules(ROLES.SUPER_ADMIN)).toContain('erp-control');
  });

  it('aunque alguien tenga el rol de CEO, sin ser super admin no se pinta', () => {
    const control = MODULES['erp-control'];
    expect(shouldShowModuleInSidebar({ roleKey: ROLES.CEO, isSuperAdmin: false }, control, { advanced: true })).toBe(false);
    expect(shouldShowModuleInSidebar({ roleKey: ROLES.CEO, isSuperAdmin: true }, control, { advanced: true })).toBe(true);
  });
});

describe('a dónde llevan los enlaces', () => {
  it('Desempeño lo abre todo el personal: «Tu lugar» del Inicio lleva ahí a todos', () => {
    for (const rol of ALL_ROLES.filter((r) => r !== ROLES.CLIENTE)) {
      expect([rol, canUserAccessPath(userFor(rol), '/erp/desempeno')]).toEqual([rol, true]);
    }
  });

  it('a quien se le enseña «Qué hace cada quien», la página se le abre', () => {
    for (const rol of ALL_ROLES) {
      if (veQueHaceCadaQuien(userFor(rol))) expect([rol, canUserAccessPath(userFor(rol), '/erp/actividades/ahora')]).toEqual([rol, true]);
    }
  });

  it('el enlace solo existe si la persona puede abrirlo; si no, se queda el texto', () => {
    const tecnico = userFor(ROLES.ING_CAMPO);
    expect(enlaceSiPuede(tecnico, '/erp/proyectos/7?regreso=%2Ferp%2Factividades%2F3')).toBeUndefined();
    expect(enlaceSiPuede(tecnico, '/erp/servicios/tickets/4#fotos')).toBe('/erp/servicios/tickets/4#fotos');
    expect(enlaceSiPuede(userFor(ROLES.COORD_OPERACIONES), '/erp/proyectos/7')).toBe('/erp/proyectos/7');
    expect(enlaceSiPuede(null, '/erp/proyectos/7')).toBeUndefined();
  });
});
