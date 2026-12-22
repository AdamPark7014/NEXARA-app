/**
 * NEXARA · Vistas de módulo por rol
 * =================================
 * Define qué módulos aparecen en el sidebar de cada panel y cómo se comporta
 * cada sección según el rol (solo ejecutar, solo administrar, o ambos).
 */
import type { ModuleEntry, ModuleId } from '@/lib/access-matrix';
import { canOpenPage } from '@/lib/rbac/page-matrix';
import { canUsarMesaContable, canUsarNominaPorCorreo } from '@/lib/mesa-por-correo';
import { ROLES, ROLE_TIER, type RoleKey } from '@/lib/rbac/roles';
import { resolveV2RoleKey, type UserAccessInput } from '@/lib/rbac/role-mapping';
import { esExterna, noSeMide, sinActividades } from '@/lib/platform-accounts';
import { isAdvancedOnlyModuleId, isNavAdvanced } from '@/lib/nav-mode';
import { PERMISSIONS } from '@/lib/permissions';
import { canCreateToolLoan, canManageTools } from '@/lib/tools-access';
import { canManageAlmacen } from '@/lib/almacen-access';
import { veDisenadorCctv } from '@/lib/cctv/acceso';
import { puedeVender } from '@/lib/ventas-acceso';

export type SectionViewMode = 'manage' | 'execute' | 'manage_execute';

export type SectionConfig = {
  viewMode: SectionViewMode;
  defaultScope: 'team' | 'self';
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canAssign: boolean;
  canApprove: boolean;
  title: string;
  subtitle: string;
};

const EXECUTIVE = new Set<RoleKey>([ROLES.CEO, ROLES.SUPER_ADMIN]);
const OPS_MANAGERS = new Set<RoleKey>([
  ROLES.DIR_OPERACIONES,
  ROLES.COORD_OPERACIONES,
  ROLES.ARQUITECTO,
]);
const FIELD = new Set<RoleKey>([ROLES.ING_CAMPO]);
const SUPPORT = new Set<RoleKey>([ROLES.ING_SOPORTE, ROLES.ENC_SOPORTE]);
const HR_MANAGERS = new Set<RoleKey>([ROLES.RH, ROLES.DIR_ADMIN, ROLES.COORD_ADMIN]);
const SALES_MANAGERS = new Set<RoleKey>([ROLES.SUPER_ADMIN, ROLES.CEO, ROLES.COORD_VENTAS, ROLES.DIR_ADMIN]);
const SALES_REP = new Set<RoleKey>([ROLES.VENDEDOR]);
// `SUPER_ADMIN` entra en los conjuntos de mando porque estos deciden qué se ve
// en el sidebar, no solo qué puesto ocupa cada quien: sin él, el super admin
// perdía ejecutivo, gobierno, finanzas, almacén y CRM completos (37 módulos).
// Los pares personales de OPS (`ops-my-*`) siguen ocultos vía `EXECUTIVE`.
const ERP_EXECUTIVE = new Set<RoleKey>([ROLES.SUPER_ADMIN, ROLES.CEO, ROLES.DIR_ADMIN, ROLES.DIR_OPERACIONES]);
const ERP_ADMIN = new Set<RoleKey>([ROLES.SUPER_ADMIN, ROLES.CEO, ROLES.DIR_ADMIN, ROLES.COORD_ADMIN, ROLES.DIR_OPERACIONES]);
const FINANCE_ROLES = new Set<RoleKey>([ROLES.SUPER_ADMIN, ROLES.CEO, ROLES.DIR_ADMIN, ROLES.COORD_ADMIN, ROLES.CONTABILIDAD, ROLES.DIR_OPERACIONES]);
const HR_ONLY = new Set<RoleKey>([ROLES.RH]);
const WAREHOUSE_ROLES = new Set<RoleKey>([ROLES.SUPER_ADMIN, ROLES.CEO, ROLES.DIR_ADMIN, ROLES.COORD_ADMIN, ROLES.DIR_OPERACIONES]);
const DESIGN_TEAM = new Set<RoleKey>([ROLES.LIDER_DISENO, ROLES.DISENADOR]);
/** Plan de mañana / cierre diario: encargados y dirección (no técnicos, vendedores, diseñadores ni contabilidad). */
const SUPERVISION_ROLES = new Set<RoleKey>([
  ROLES.SUPER_ADMIN,
  ROLES.CEO,
  ROLES.ARQUITECTO,
  ROLES.DIR_OPERACIONES,
  ROLES.DIR_ADMIN,
  ROLES.COORD_ADMIN,
  ROLES.ADMINISTRATIVO,
  ROLES.COORD_OPERACIONES,
  ROLES.ENC_SOPORTE,
  ROLES.COORD_VENTAS,
  ROLES.LIDER_DISENO,
  ROLES.RH,
]);

function isOpsManager(role: RoleKey): boolean {
  return EXECUTIVE.has(role) || OPS_MANAGERS.has(role);
}

function isFieldRole(role: RoleKey): boolean {
  return FIELD.has(role);
}

function isSupportRole(role: RoleKey): boolean {
  return SUPPORT.has(role);
}

function tier(role: RoleKey): number {
  return ROLE_TIER[role] ?? 0;
}

/** Pares OPS que comparten un solo ítem de menú (vista equipo vs propia). */
export type OpsNavPair = 'activities' | 'evidences' | 'viatics' | 'vehicles';

const OPS_TEAM_MODULE: Record<OpsNavPair, ModuleId> = {
  activities: 'ops-activities',
  evidences: 'ops-evidences',
  viatics: 'ops-viatics',
  vehicles: 'ops-vehicles',
};

const OPS_SELF_MODULE: Record<OpsNavPair, ModuleId> = {
  activities: 'ops-my-activities',
  evidences: 'ops-my-evidences',
  viatics: 'ops-my-viatics',
  vehicles: 'ops-my-vehicles',
};

const OPS_UNIFIED_COPY: Record<OpsNavPair, { team: { label: string; description: string }; self: { label: string; description: string } }> = {
  activities: {
    team: { label: 'Actividades', description: 'Asigna OT, revisa evidencias y cierra.' },
    self: { label: 'Actividades', description: 'Inicia, evidencia y cierra en sitio.' },
  },
  evidences: {
    team: { label: 'Actividades', description: 'Revisa evidencias del equipo.' },
    self: { label: 'Actividades', description: 'Sube evidencias desde cada actividad.' },
  },
  viatics: {
    team: { label: 'Viáticos', description: 'Revisar y autorizar solicitudes del equipo.' },
    self: { label: 'Viáticos', description: 'Solicitar y comprobar tus gastos de campo.' },
  },
  vehicles: {
    team: { label: 'Vehículos', description: 'Asigna y controla la flotilla.' },
    self: { label: 'Vehículos', description: 'Tus unidades — incidentes y entregas.' },
  },
};

/** ¿Vista de equipo, propia o sin acceso para un par OPS? */
const OPS_PAIR_ACCESS_KEY: Record<OpsNavPair, string> = {
  activities: 'ops-activities',
  evidences: 'ops-activities',
  viatics: 'ops-viatics',
  vehicles: 'ops-vehicles',
};

export function resolveOpsPairNav(
  user: UserAccessInput | null | undefined,
  pair: OpsNavPair,
): 'team' | 'self' | null {
  const v2 = resolveV2RoleKey(user);
  if (!v2) return null;
  if (user?.isSuperAdmin) return 'team';

  const override = user?.moduleAccess?.[OPS_PAIR_ACCESS_KEY[pair]];
  if (override === 'off') return null;
  if (override === 'supervise') return 'team';
  if (override === 'deliver') return 'self';
  if (override === 'both') return 'team';

  switch (pair) {
    case 'activities':
      if (isFieldRole(v2) || isSupportRole(v2)) return 'self';
      if (isOpsManager(v2)) return 'team';
      // Admin necesita vista de equipo (read) para facturación y seguimiento a clientes
      if (v2 === ROLES.DIR_ADMIN || v2 === ROLES.COORD_ADMIN) return 'team';
      return null;
    case 'evidences':
      if (isFieldRole(v2) || isSupportRole(v2)) return 'self';
      if (isOpsManager(v2)) return 'team';
      return null;
    case 'viatics':
      if (isFieldRole(v2) || isSupportRole(v2)) return 'self'; // field & support engineers request own viatics
      if (isOpsManager(v2)) return 'team';
      return null;
    case 'vehicles':
      if (isFieldRole(v2)) return 'self';
      // Arquitecto supervisa OT/evidencias pero no gestiona flotilla.
      if (v2 === ROLES.ARQUITECTO) return null;
      // Administrativo consulta/gestiona la flotilla a nivel equipo desde Core.
      if (v2 === ROLES.ADMINISTRATIVO) return 'team';
      if (v2 === ROLES.CONTABILIDAD) return null;
      if (isOpsManager(v2)) return 'team';
      return null;
    default:
      return null;
  }
}

/** Dónde debe vivir Viáticos en el menú (un solo lugar por rol, sin duplicar ERP/OPS). */
export type ViaticsSidebarHome = 'erp-finance' | 'ops-team' | 'ops-self' | null;

export function resolveViaticsSidebarHome(
  user: UserAccessInput | null | undefined,
): ViaticsSidebarHome {
  const v2 = resolveV2RoleKey(user);
  if (!v2) return null;
  if (user?.isSuperAdmin) return 'erp-finance';

  const opsNav = resolveOpsPairNav(user, 'viatics');
  if (opsNav === 'self') return 'ops-self';

  if (
    EXECUTIVE.has(v2) ||
    v2 === ROLES.DIR_ADMIN ||
    v2 === ROLES.COORD_ADMIN ||
    v2 === ROLES.CONTABILIDAD ||
    v2 === ROLES.RH ||
    v2 === ROLES.ADMINISTRATIVO
  ) {
    return 'erp-finance';
  }

  if (opsNav === 'team') return 'ops-team';

  return null;
}

function opsPairFromModuleId(id: ModuleId): OpsNavPair | null {
  for (const pair of Object.keys(OPS_TEAM_MODULE) as OpsNavPair[]) {
    if (id === OPS_TEAM_MODULE[pair] || id === OPS_SELF_MODULE[pair]) return pair;
  }
  return null;
}

function opsCanonicalRelativePath(user: UserAccessInput | null | undefined, pair: OpsNavPair): string {
  const nav = resolveOpsPairNav(user, pair);
  // Evidencias vive dentro de Actividades (pestaña), no como módulo aparte.
  if (pair === 'evidences') {
    const actNav = nav ?? resolveOpsPairNav(user, 'activities');
    const base = actNav === 'self' ? '/my-activities' : '/activities';
    return `${base}?tab=evidencias`;
  }
  const paths: Record<OpsNavPair, { team: string; self: string }> = {
    activities: { team: '/activities', self: '/my-activities' },
    evidences: { team: '/activities', self: '/my-activities' },
    viatics: { team: '/viatics', self: '/my-viatics' },
    vehicles: { team: '/vehicles', self: '/my-vehicles' },
  };
  return nav === 'self' ? paths[pair].self : paths[pair].team;
}

/** ¿Puede ver contratos de mantenimiento (pestaña/enlace desde /ops/maintenance)? */
export function canAccessMaintenanceContracts(
  user: UserAccessInput | null | undefined,
): boolean {
  const v2 = resolveV2RoleKey(user);
  if (!v2) return false;
  if (user?.isSuperAdmin) return true;
  return (
    EXECUTIVE.has(v2)
    || v2 === ROLES.DIR_OPERACIONES
    || v2 === ROLES.COORD_OPERACIONES
    || v2 === ROLES.ING_SOPORTE
  );
}

/** ¿Mostrar este módulo en el sidebar del panel actual? */
export function shouldShowModuleInSidebar(
  user: UserAccessInput | null | undefined,
  module: ModuleEntry,
  opts?: { advanced?: boolean },
): boolean {
  // Centro de control: solo la plataforma, pase lo que pase con el rol o los comodines de /erp.
  if (module.id === 'erp-control') return Boolean(user?.isSuperAdmin);
  const v2 = resolveV2RoleKey(user);
  // isSuperAdmin resolves to ROLES.SUPER_ADMIN via resolveV2RoleKey;
  // fall through to switch so ops-my-* modules stay hidden for admin/exec roles
  if (!v2) return module.visible !== false;

  // Menú operativo: oculta Analítica / Architecture / Inteligencia suelta / etc.
  // Se reactivan con Menú avanzado (localStorage) o opts.advanced en tests.
  const advanced =
    opts?.advanced
    ?? (typeof window !== 'undefined' ? isNavAdvanced() : false);
  if (!advanced && isAdvancedOnlyModuleId(module.id)) {
    return false;
  }

  switch (module.id as ModuleId) {
    case 'mis-actividades':
      // Vive dentro de Actividades (pestaña «Mis actividades»); no va suelto en el menú.
      return false;
    case 'erp-clients':
      // Fuera del menú (Adam, 13-12-2026, punto 2.1: «El módulo de clientes pues lo vamos a quitar»). Cada cliente
      // vive en su vertiente: Proyectos, Servicios u Operativo (clientes finales). Las páginas `/erp/clientes` no se
      // borran: la ficha sigue abriendo por enlace desde una cotización, un proyecto o el buscador.
      return false;
    case 'erp-ventas':
      // Ventas: quien vende por su puesto o por «También vende» (9.1).
      return puedeVender(user ? { ...user, roleKey: v2 } : null);
    case 'erp-videovigilancia':
      // Encargados de área y el arquitecto; soporte solo su encargado (`lib/cctv/acceso.ts`).
      return veDisenadorCctv(user);
    case 'ops-activities': {
      const ov = user?.moduleAccess?.['ops-activities'];
      if (ov === 'both') return true;
      return resolveOpsPairNav(user, 'activities') === 'team';
    }
    case 'ops-my-activities': {
      if (EXECUTIVE.has(v2) && user?.moduleAccess?.['ops-activities'] !== 'both' && user?.moduleAccess?.['ops-activities'] !== 'deliver') return false;
      const ov = user?.moduleAccess?.['ops-activities'];
      if (ov === 'both' || ov === 'deliver') return true;
      return resolveOpsPairNav(user, 'activities') === 'self';
    }
    case 'ops-evidences':
    case 'ops-my-evidences':
      // Evidencias integradas en Actividades (pestaña) — no duplicar menú.
      return false;
    case 'ops-viatics':
      return resolveViaticsSidebarHome(user) === 'ops-team';
    case 'ops-my-viatics':
      if (EXECUTIVE.has(v2)) return false;
      return resolveViaticsSidebarHome(user) === 'ops-self';
    case 'ops-vehicles': {
      if (v2 === ROLES.ADMINISTRATIVO || v2 === ROLES.CONTABILIDAD) return false;
      const ov = user?.moduleAccess?.['ops-vehicles'];
      if (ov === 'both') return true;
      return resolveOpsPairNav(user, 'vehicles') === 'team';
    }
    case 'ops-my-vehicles': {
      if (EXECUTIVE.has(v2) && user?.moduleAccess?.['ops-vehicles'] !== 'both' && user?.moduleAccess?.['ops-vehicles'] !== 'deliver') return false;
      const ov = user?.moduleAccess?.['ops-vehicles'];
      if (ov === 'both' || ov === 'deliver') return true;
      return resolveOpsPairNav(user, 'vehicles') === 'self';
    }
    case 'ops-gps':
      return isOpsManager(v2);
    case 'ops-tools':
      return isFieldRole(v2) || isOpsManager(v2) || isSupportRole(v2);
    case 'ops-projects':
      return isOpsManager(v2) || v2 === ROLES.DIR_ADMIN || v2 === ROLES.COORD_ADMIN;
    case 'ops-dashboard':
      return isOpsManager(v2) || isFieldRole(v2) || isSupportRole(v2);
    case 'ops-noc':
    case 'ops-support-inbox':
    case 'ops-support-sla':
      return EXECUTIVE.has(v2) || OPS_MANAGERS.has(v2) || isSupportRole(v2);
    case 'ops-maintenance-contracts':
      // Contratos accesibles desde /ops/maintenance (pestaña/enlace), no duplicar menú.
      return false;
    case 'ops-maintenance':
    case 'ops-assets':
      return EXECUTIVE.has(v2) || OPS_MANAGERS.has(v2);
    case 'ops-service-clients':
      return EXECUTIVE.has(v2) || OPS_MANAGERS.has(v2);
    case 'ops-cvs':
      return EXECUTIVE.has(v2) || OPS_MANAGERS.has(v2) || v2 === ROLES.RH;
    case 'attendance':
      return v2 !== ROLES.CLIENTE;
    case 'kpis-equipo':
      // 14-12-2026 (Adam): Desempeño lo ve todo el personal, para que compitan dentro de su rango.
      return v2 !== ROLES.CLIENTE;
    case 'lunch-breaks':
      // Alineado con PAGE_MATRIX / SELF_ATTENDANCE_PATHS (no solo ing. de campo).
      return canOpenPage(v2, '/erp/hr/lunch-breaks');
    case 'viatics-admin':
      return resolveViaticsSidebarHome(user) === 'erp-finance';
    case 'gestion-viaticos':
      return (
        FINANCE_ROLES.has(v2) ||
        v2 === ROLES.ADMINISTRATIVO ||
        v2 === ROLES.COORD_ADMIN
      );
    case 'expenses-admin':
      return FINANCE_ROLES.has(v2) || v2 === ROLES.ADMINISTRATIVO;
    // ERP — tablero ejecutivo y resumen corporativo solo dirección
    case 'dashboard': {
      if (EXECUTIVE.has(v2)) return false;
      if (DESIGN_TEAM.has(v2)) return false;
      const minimalErp = new Set<RoleKey>([
        ROLES.COORD_OPERACIONES,
        ROLES.ING_CAMPO,
        ROLES.ING_SOPORTE,
        ROLES.VENDEDOR,
        ROLES.LIDER_DISENO,
        ROLES.DISENADOR,
      ]);
      return !minimalErp.has(v2);
    }
    case 'executive':
      return ERP_EXECUTIVE.has(v2);
    case 'users':
    case 'audit':
    case 'settings':
    case 'architecture':
      return ERP_ADMIN.has(v2);
    case 'accounting':
      // Solo vía hub Contadora (/erp/contabilidad/polizas); no duplicar en Finanzas.
      return false;
    case 'invoicing':
    case 'banking':
    case 'erp-contabilidad':
      return FINANCE_ROLES.has(v2) || v2 === ROLES.RH || v2 === ROLES.ADMINISTRATIVO;
    case 'employee-payments':
      // Paulina (finanzas@) sí; Mónica/Daniela (administrativo genérico) no.
      if (v2 === ROLES.ADMINISTRATIVO) return canUsarNominaPorCorreo(user?.email);
      return FINANCE_ROLES.has(v2) || v2 === ROLES.RH;
    case 'supervision':
      return SUPERVISION_ROLES.has(v2);
    case 'pizarra':
      // Todo el personal interno crea y se autoasigna actividades desde aquí.
      return true;
    case 'hr':
    case 'fines':
    case 'kpis-hr':
      return HR_ONLY.has(v2) || HR_MANAGERS.has(v2) || EXECUTIVE.has(v2);
    case 'warehouse':
      return WAREHOUSE_ROLES.has(v2) || v2 === ROLES.ADMINISTRATIVO;
    // Core · Recursos. El Almacén lo operan almacén y administración; los coordinadores de
    // campo (OPS_MANAGERS) lo consultan para planear la OT.
    case 'erp-almacen':
      return WAREHOUSE_ROLES.has(v2) || v2 === ROLES.ADMINISTRATIVO || OPS_MANAGERS.has(v2);
    // Campo pide kit/auto; oficina financiera no necesita esos menús.
    case 'erp-herramientas':
    case 'erp-vehiculos':
      if (v2 === ROLES.ADMINISTRATIVO || v2 === ROLES.CONTABILIDAD) return false;
      return v2 !== ROLES.CLIENTE;
    case 'erp-organigrama':
      return v2 !== ROLES.CLIENTE;
    case 'procurement':
      return WAREHOUSE_ROLES.has(v2) || v2 === ROLES.ADMINISTRATIVO;
    // CRM — gerente vs vendedor vs diseño
    case 'crm-sales-team':
    case 'crm-targets':
      return SALES_MANAGERS.has(v2);
    case 'crm-tenders':
      // Una licitación se gana con el alcance técnico: Operaciones la trabaja
      // con Ventas, y `PAGE_MATRIX` ya se la concede.
      return SALES_MANAGERS.has(v2) || v2 === ROLES.DIR_OPERACIONES;
    case 'crm-templates':
      return SALES_MANAGERS.has(v2) || v2 === ROLES.LIDER_DISENO;
    case 'crm-quotes':
      return (
        DESIGN_TEAM.has(v2)
        || SALES_MANAGERS.has(v2)
        || SALES_REP.has(v2)
        || v2 === ROLES.ING_SOPORTE
        || v2 === ROLES.COORD_OPERACIONES
        // Arquitecto y Dir. Operaciones aprueban la cotización técnicamente
        // (`url-matrix` les da scope `approve`); ocultarla era incoherente.
        || v2 === ROLES.ARQUITECTO
        || v2 === ROLES.DIR_OPERACIONES
        || v2 === ROLES.CONTABILIDAD
        || v2 === ROLES.COORD_ADMIN
        || v2 === ROLES.ADMINISTRATIVO
      );
    case 'crm-products':
      return DESIGN_TEAM.has(v2) || SALES_MANAGERS.has(v2) || SALES_REP.has(v2) || v2 === ROLES.COORD_ADMIN;
    case 'crm-pipeline':
      // Dir. Operaciones dimensiona la carga de campo desde el embudo.
      return (
        SALES_MANAGERS.has(v2)
        || SALES_REP.has(v2)
        || v2 === ROLES.COORD_ADMIN
        || v2 === ROLES.ADMINISTRATIVO
        || v2 === ROLES.DIR_OPERACIONES
      );
    case 'crm-agenda':
    case 'crm-clients':
    case 'crm-leads':
      return SALES_MANAGERS.has(v2) || SALES_REP.has(v2) || v2 === ROLES.COORD_ADMIN || v2 === ROLES.ADMINISTRATIVO;
    case 'crm-opportunities':
      return EXECUTIVE.has(v2) || SALES_MANAGERS.has(v2) || SALES_REP.has(v2) || v2 === ROLES.COORD_ADMIN;
    case 'crm-dashboard':
      return SALES_MANAGERS.has(v2) || SALES_REP.has(v2) || v2 === ROLES.COORD_ADMIN || v2 === ROLES.DIR_OPERACIONES;
    case 'crm-reports':
      return SALES_MANAGERS.has(v2) || v2 === ROLES.DIR_ADMIN || v2 === ROLES.DIR_OPERACIONES;
    case 'crm-projects':
      return (
        SALES_MANAGERS.has(v2)
        || SALES_REP.has(v2)
        || v2 === ROLES.COORD_ADMIN
        || v2 === ROLES.CONTABILIDAD
        // Quien ejecuta el proyecto vendido: Arquitecto lo diseña y planea,
        // Dir. Operaciones lo entrega. Ambos ya tenían la ruta en PAGE_MATRIX.
        || v2 === ROLES.ARQUITECTO
        || v2 === ROLES.DIR_OPERACIONES
      );
    case 'approvals':
      return (
        tier(v2) >= 45
        && v2 !== ROLES.ING_CAMPO
        && v2 !== ROLES.ING_SOPORTE
        && !DESIGN_TEAM.has(v2)
        && v2 !== ROLES.VENDEDOR
      );
    case 'bi':
      return ERP_EXECUTIVE.has(v2) || v2 === ROLES.DIR_OPERACIONES;
    case 'kb':
      return (
        (tier(v2) >= 50 && !DESIGN_TEAM.has(v2) && v2 !== ROLES.VENDEDOR)
        || isSupportRole(v2)
      );
    case 'documents':
      return (
        (tier(v2) >= 45 && v2 !== ROLES.VENDEDOR && !DESIGN_TEAM.has(v2))
        || isSupportRole(v2)
        || isFieldRole(v2)
      );
    case 'exports':
      return FINANCE_ROLES.has(v2);
    case 'news':
      return ERP_ADMIN.has(v2) || v2 === ROLES.ADMINISTRATIVO || v2 === ROLES.COORD_ADMIN;
    case 'companies':
      return ERP_ADMIN.has(v2) || v2 === ROLES.ADMINISTRATIVO || v2 === ROLES.COORD_ADMIN;
    case 'orgchart':
      return EXECUTIVE.has(v2) || HR_MANAGERS.has(v2) || v2 === ROLES.RH || tier(v2) >= 70;
    case 'calendar':
    case 'my-profile':
    case 'notifications-center':
      return v2 !== ROLES.CLIENTE;
    case 'studio-dashboard':
    case 'studio-hero':
    case 'studio-pages':
    case 'studio-cases':
    case 'studio-news':
    case 'studio-social':
    case 'studio-newsletter':
      return DESIGN_TEAM.has(v2) || EXECUTIVE.has(v2);
    case 'studio-contacts':
    case 'studio-leads':
      return DESIGN_TEAM.has(v2) || EXECUTIVE.has(v2) || SALES_MANAGERS.has(v2);
    case 'lab-home':
    case 'lab-ai':
    case 'lab-flags':
    case 'lab-health':
      return EXECUTIVE.has(v2) || v2 === ROLES.SUPER_ADMIN;
    default:
      return module.visible !== false;
  }
}

/** Etiquetas del sidebar según rol. */
export function adaptModulePresentation(
  user: UserAccessInput | null | undefined,
  module: ModuleEntry,
): ModuleEntry {
  const v2 = resolveV2RoleKey(user);
  if (!v2) return module;

  const copy: Partial<Record<ModuleId, { label: string; description: string }>> = {
    // Dirección y externas no piden para sí ni entran al ranking: el menú les habla del equipo.
    ...(noSeMide(user) ? { 'kpis-equipo': { label: 'Desempeño', description: 'Ranking del equipo contra lo planeado' } } : {}),
    ...(sinActividades(user)
      ? {
          'erp-herramientas': { label: 'Herramientas', description: 'Inventario, préstamos y kits del equipo' },
          'erp-vehiculos': { label: 'Vehículos', description: 'Flotilla, solicitudes y entregas con fotos' },
        }
      : {}),
    'ops-activities': {
      label: isSupportRole(v2)
        ? 'Actividades'
        : (v2 === ROLES.DIR_ADMIN || v2 === ROLES.COORD_ADMIN)
          ? 'Actividades · Reportes'
          : EXECUTIVE.has(v2)
            ? 'Actividades · Asignación'
            : 'Actividades · Equipo',
      description: isSupportRole(v2)
        ? 'Revisa y aprueba evidencias.'
        : (v2 === ROLES.DIR_ADMIN || v2 === ROLES.COORD_ADMIN)
          ? 'Reportes de campo para facturar.'
          : EXECUTIVE.has(v2)
            ? 'Asigna y supervisa OT del equipo.'
            : 'OT, evidencias y seguimiento.',
    },
    'ops-my-activities': {
      label: 'Actividades',
      description: OPS_MANAGERS.has(v2)
        ? 'Ejecuta y evidencia tus OT.'
        : 'Inicia, evidencia y cierra hoy.',
    },
    'ops-viatics': {
      label: 'Viáticos',
      description: 'Revisar y autorizar solicitudes del equipo de campo.',
    },
    'ops-my-viatics': {
      label: 'Mis viáticos',
      description: 'Solicitar y comprobar tus viáticos de campo',
    },
    'ops-vehicles': {
      label: 'Flotilla · Gestión',
      description: 'Asigna y controla la flotilla.',
    },
    'ops-my-vehicles': {
      label: 'Mis vehículos',
      description: 'Tus vehículos asignados.',
    },
    'ops-gps': {
      label: 'GPS en vivo',
      description: 'Rastreo de cuadrillas en tiempo real',
    },
    'ops-tools': isFieldRole(v2)
      ? { label: 'Herramientas', description: 'Solicita y rastrea tu kit.' }
      : { label: 'Herramientas', description: 'Inventario, préstamos y kits.' },
    'ops-maintenance': canAccessMaintenanceContracts(user)
      ? { label: 'Mantenimiento', description: 'Órdenes de trabajo y contratos de servicio (SLA).' }
      : { label: 'Mantenimiento', description: 'Visitas preventivas, correctivas y OT de activos.' },
    'viatics-admin': {
      label: 'Viáticos',
      description: 'Solicitudes, aprobación y pago de viáticos de campo.',
    },
    'gestion-viaticos': {
      label: 'Mesa de viáticos',
      description: 'Bandeja de la gestora: solicitudes, tickets y facturación.',
    },
    warehouse: {
      label: 'Almacén',
      description: 'Stock, ubicaciones y mínimos.',
    },
    procurement: {
      label: 'Compras',
      description: 'Comprar y recibir → llena el inventario.',
    },
    'crm-products': {
      label: 'Catálogo',
      description: 'SKUs y precios para cotizar. El stock físico está en ERP › Inventario.',
    },
    attendance: EXECUTIVE.has(v2)
      ? { label: 'Asistencia del equipo', description: 'Supervisión de jornadas del equipo' }
      : HR_MANAGERS.has(v2)
        ? { label: 'Asistencia del equipo', description: 'Registrar y gestionar jornadas' }
        : { label: 'Mi asistencia', description: 'Registrar tu entrada y salida' },
    'crm-pipeline': SALES_REP.has(v2)
      ? { label: 'Pipeline', description: 'Tus oportunidades activas por etapa' }
      : { label: 'Pipeline', description: 'Kanban del equipo — supervisa cierre por etapa' },
    'crm-leads': SALES_REP.has(v2)
      ? { label: 'Leads', description: 'Prospectos asignados a ti' }
      : { label: 'Leads', description: 'Prospectos del equipo comercial' },
    'crm-opportunities': { label: 'Oportunidades', description: 'Listado detallado del pipeline comercial' },
    'crm-agenda': SALES_REP.has(v2)
      ? { label: 'Agenda', description: 'Tus llamadas, visitas y seguimientos' }
      : { label: 'Agenda', description: 'Actividades comerciales del equipo' },
    'crm-clients': { label: 'Clientes', description: 'Cuentas y contactos.' },
    'crm-quotes': DESIGN_TEAM.has(v2)
      ? { label: 'Cotizaciones', description: 'Propuestas y diseño.' }
      : SALES_REP.has(v2)
        ? { label: 'Cotizaciones', description: 'Tus propuestas en curso.' }
        : { label: 'Cotizaciones', description: 'Propuestas del equipo.' },
    'crm-projects': SALES_REP.has(v2)
      ? { label: 'Proyectos', description: 'Tus negocios ganados.' }
      : { label: 'Proyectos', description: 'Handoff a operaciones.' },
    'crm-dashboard': SALES_REP.has(v2)
      ? { label: 'Mi dashboard', description: 'Resumen de tu pipeline y metas' }
      : { label: 'Dashboard comercial', description: 'KPIs del equipo y embudo de ventas' },
    // Integra — copy amigable para cliente externo
    'integra-home':
      v2 === ROLES.CLIENTE
        ? { label: 'Mi sitio', description: 'Estado de cámaras, puertas y eventos' }
        : { label: 'Consola Ops', description: 'Árbol, puertas, video y eventos en vivo' },
    'integra-video':
      v2 === ROLES.CLIENTE
        ? { label: 'Cámaras', description: 'Vivo y grabaciones recientes' }
        : { label: 'Video · 24h', description: 'Vivo, muro y playback NVR' },
    'integra-access':
      v2 === ROLES.CLIENTE
        ? { label: 'Accesos', description: 'Estado y apertura de puertas' }
        : { label: 'Accesos', description: 'Abrir puertas y asignar privilegios' },
    'integra-people':
      v2 === ROLES.CLIENTE
        ? { label: 'Personas', description: 'Quién tiene acceso a tu sitio' }
        : { label: 'Personas', description: 'Alta persona · Face ID en terminales' },
    'integra-schedules':
      v2 === ROLES.CLIENTE
        ? { label: 'Horarios', description: 'Cuándo pueden entrar y a qué puertas' }
        : { label: 'Horarios', description: 'Vigencia, presets y plan por puerta' },
    'integra-espacios':
      v2 === ROLES.CLIENTE
        ? { label: 'Espacios', description: 'Uso de salas y quién entra a cada puerta' }
        : { label: 'Espacios', description: 'Indefinido vs temporal · uso planificado · vivo' },
    'integra-events':
      v2 === ROLES.CLIENTE
        ? { label: 'Actividad', description: 'Entradas y salidas con foto' }
        : { label: 'Eventos Face', description: 'Accesos ACS con nombre y foto' },
    'integra-alarms':
      v2 === ROLES.CLIENTE
        ? { label: 'Alarmas', description: 'Alertas de tu sede' }
        : { label: 'Alarmas', description: 'Búsqueda de alarmas del sitio' },
    'integra-visitors':
      v2 === ROLES.CLIENTE
        ? { label: 'Visitas', description: 'Citas únicas y recurrentes con acceso limitado' }
        : { label: 'Visitas', description: 'Única · recurrente · QR · ACS' },
    'integra-vehicles':
      v2 === ROLES.CLIENTE
        ? { label: 'Vehículos', description: 'Flota autorizada' }
        : { label: 'Vehículos', description: 'Flota registrada en el sitio' },
    'integra-anpr':
      v2 === ROLES.CLIENTE
        ? { label: 'Placas', description: 'Cruces de vehículos detectados' }
        : { label: 'ANPR / placas', description: 'Cruces de reconocimiento vehicular' },
  };

  const hit = copy[module.id as ModuleId];
  const pair = opsPairFromModuleId(module.id as ModuleId);
  if (pair) {
    const nav = resolveOpsPairNav(user, pair);
    if (!nav) return module;
    const unified = OPS_UNIFIED_COPY[pair][nav];
    return {
      ...module,
      ...unified,
      path: opsCanonicalRelativePath(user, pair),
    };
  }

  if (module.id === 'warehouse' || module.id === 'procurement') {
    const inv = getErpInventorySectionConfig(user, module.id);
    return { ...module, label: inv.title, description: inv.subtitle };
  }

  const crmSalesKey = CRM_SIDEBAR_MODULE_MAP[module.id as ModuleId];
  if (crmSalesKey) {
    const cfg = getCrmSalesSectionConfig(user, crmSalesKey);
    const hitCrm = copy[module.id as ModuleId];
    return {
      ...module,
      label: hitCrm?.label ?? cfg.title,
      description: hitCrm?.description ?? cfg.subtitle,
    };
  }

  const crmMgrKey = CRM_MGR_SIDEBAR_MAP[module.id as ModuleId];
  if (crmMgrKey) {
    const cfg = getCrmManagerSubmoduleConfig(user, crmMgrKey);
    return { ...module, label: cfg.title, description: cfg.subtitle };
  }

  const govKey = ERP_GOV_SIDEBAR_MAP[module.id as ModuleId];
  if (govKey) {
    const cfg = getErpGovernanceSectionConfig(user, govKey);
    return { ...module, label: cfg.title, description: cfg.subtitle };
  }

  const studioKey = STUDIO_SIDEBAR_MAP[module.id as ModuleId];
  if (studioKey) {
    const cfg = getStudioSectionConfig(user, studioKey);
    return { ...module, label: cfg.title, description: cfg.subtitle };
  }

  if (module.id === 'exports' || module.id === 'accounting' || module.id === 'banking' || module.id === 'invoicing' || module.id === 'employee-payments') {
    const fin = getErpFinanceSectionConfig(user, module.id === 'employee-payments' ? 'employee-payments' : module.id as ErpFinanceModule);
    return { ...module, label: fin.title, description: fin.subtitle };
  }

  if (module.id === 'approvals') {
    const cfg = getApprovalsSectionConfig(user);
    return { ...module, label: cfg.title, description: cfg.subtitle };
  }

  if (module.id === 'bi') {
    const cfg = getBiSectionConfig(user);
    return { ...module, label: cfg.title, description: cfg.subtitle };
  }

  if (module.id === 'orgchart') {
    const cfg = getHrSubmoduleConfig(user, 'orgchart');
    return { ...module, label: cfg.title, description: cfg.subtitle };
  }

  if (module.id === 'lunch-breaks') {
    const cfg = getLunchBreaksSectionConfig(user);
    return { ...module, label: cfg.title, description: cfg.subtitle };
  }

  if (module.id === 'lab-home' || module.id === 'lab-ai' || module.id === 'lab-flags' || module.id === 'lab-health') {
    const labKey =
      module.id === 'lab-home' ? 'home'
      : module.id === 'lab-ai' ? 'ai'
      : module.id === 'lab-flags' ? 'flags'
      : 'health';
    const cfg = getLabSectionConfig(user, labKey);
    return { ...module, label: cfg.title, description: cfg.subtitle };
  }

  if (module.id === 'fines') {
    return { ...module, label: 'Multas y sanciones', description: 'Sanciones administrativas del personal.' };
  }

  if (module.id === 'kpis-hr') {
    return { ...module, label: 'KPIs de personas', description: 'Productividad, rotación y clima.' };
  }

  return hit ? { ...module, ...hit } : module;
}

export function getActivitiesSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  if (!v2 || user?.isSuperAdmin) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canAssign: true,
      canApprove: true,
      title: 'Órdenes de trabajo · Asignación',
      subtitle: 'Asigna y da seguimiento. El técnico ejecuta en Mis OT.',
    };
  }
  if (EXECUTIVE.has(v2)) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canAssign: true,
      canApprove: true,
      title: 'Órdenes de trabajo · Asignación',
      subtitle: 'Supervisa OT del equipo.',
    };
  }
  // Encargado de soporte: puede crear/asignar OT (sin aprobar/eliminar).
  if (v2 === ROLES.ENC_SOPORTE) {
    return {
      viewMode: 'manage_execute',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canAssign: true,
      canApprove: false,
      title: 'Órdenes de trabajo · Soporte',
      subtitle: 'Asigna servicios al equipo y ejecuta las tuyas.',
    };
  }
  // Gerencia y coordinación administrativa asignan entre departamentos.
  if (v2 === ROLES.DIR_ADMIN || v2 === ROLES.COORD_ADMIN) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canAssign: true,
      canApprove: false,
      title: 'Órdenes de trabajo · Asignación',
      subtitle: 'Asigna actividades, también fuera de tu departamento.',
    };
  }
  if (OPS_MANAGERS.has(v2)) {
    return {
      viewMode: 'manage_execute',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: tier(v2) >= 85,
      canAssign: true,
      canApprove: true,
      title: 'Órdenes de trabajo · Equipo',
      subtitle: 'Asigna OT; ejecuta las tuyas en Mis OT.',
    };
  }
  if (isSupportRole(v2)) {
    return {
      viewMode: 'execute',
      defaultScope: 'self',
      canCreate: false,
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: 'Mis OT',
      subtitle: '1. Iniciar → 2. Evidencias → 3. Cerrar.',
    };
  }
  return {
    viewMode: 'execute',
    defaultScope: 'self',
    canCreate: false,
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: 'Mis OT',
    subtitle: '1. Iniciar → 2. Evidencias → 3. Cerrar.',
  };
}

export function getEvidencesSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  const activities = getActivitiesSectionConfig(user);
  if (activities.viewMode === 'execute') {
    return {
      ...activities,
      title: 'Mis evidencias',
      subtitle: 'Sube fotos, videos y firmas de tus OT en campo.',
    };
  }
  return {
    viewMode: activities.viewMode === 'manage_execute' ? 'manage_execute' : 'manage',
    defaultScope: 'team',
    canCreate: false,
    canEdit: false,
    canDelete: activities.canDelete,
    canAssign: false,
    canApprove: activities.canApprove,
    title: 'Evidencias · Revisión',
    subtitle: 'Aprueba o rechaza evidencias capturadas por el equipo de campo.',
  };
}

export function getViaticsSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  if (!v2 || user?.isSuperAdmin || v2 === ROLES.CEO || v2 === ROLES.SUPER_ADMIN) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: false,
      canEdit: true,
      canDelete: false,
      canAssign: true,
      canApprove: true,
      title: 'Viáticos · Aprobación',
      subtitle: 'Asigna y autoriza viáticos del equipo para actividades o proyectos.',
    };
  }
  if (isOpsManager(v2)) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: false,
      canEdit: true,
      canDelete: false,
      canAssign: true,
      canApprove: true,
      title: 'Viáticos · Gestión',
      subtitle: 'Asigna viáticos a ingenieros y autoriza solicitudes del equipo.',
    };
  }
  return {
    viewMode: 'execute',
    defaultScope: 'self',
    canCreate: true,
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: 'Mis viáticos',
    subtitle: 'Solicita y comprueba tus viáticos de campo.',
  };
}

export function getAttendanceViewMode(
  user: UserAccessInput | null | undefined,
): 'manage' | 'register' | 'manage_register' {
  const v2 = resolveV2RoleKey(user);
  if (!user || user.isSuperAdmin) return 'manage';
  if (!v2) return 'register';
  // Dirección (Christian y super admin) y las externas (Tere y Liz, 17-12-2026): solo tablero, sin checador propio.
  if (EXECUTIVE.has(v2) || v2 === ROLES.RH || esExterna(user)) return 'manage';
  // Encargados de gente: ven equipo (entrada/salida / en sitio) + checan ellos.
  // GPS en vivo sigue siendo GPS_MANAGE (API), no este viewMode.
  if (
    HR_MANAGERS.has(v2) ||
    // Supervisor general (Luis): ve a todo su equipo y también checa su jornada.
    v2 === ROLES.DIR_OPERACIONES ||
    v2 === ROLES.COORD_OPERACIONES ||
    v2 === ROLES.ARQUITECTO ||
    v2 === ROLES.ING_SOPORTE
  ) {
    return 'manage_register';
  }
  return 'register';
}

export type AttendanceSectionConfig = {
  viewMode: ReturnType<typeof getAttendanceViewMode>;
  title: string;
  subtitle: string;
  visibilityHint: string;
  canRegisterSelf: boolean;
  canManageTeam: boolean;
};

export function getAttendanceSectionConfig(
  user: UserAccessInput | null | undefined,
): AttendanceSectionConfig {
  const viewMode = getAttendanceViewMode(user);
  const canRegisterSelf = viewMode === 'register' || viewMode === 'manage_register';
  const canManageTeam = viewMode === 'manage' || viewMode === 'manage_register';

  if (viewMode === 'manage') {
    return {
      viewMode,
      canRegisterSelf: false,
      canManageTeam: true,
      title: 'Asistencia del equipo',
      subtitle: 'Entradas y salidas de todos, comparadas con sus pasos por las puertas.',
      visibilityHint: 'Dirección y Recursos Humanos ven a todo el equipo. Abajo se compara el checador con las puertas.',
    };
  }
  if (viewMode === 'manage_register') {
    return {
      viewMode,
      canRegisterSelf: true,
      canManageTeam: true,
      title: 'Asistencia',
      subtitle: 'Tu jornada, la de tu equipo y sus pasos por las puertas.',
      visibilityHint: 'Coordinadores y Recursos Humanos ven a su equipo y registran su propia jornada.',
    };
  }
  return {
    viewMode,
    canRegisterSelf: true,
    canManageTeam: false,
    title: 'Mi asistencia',
    subtitle: 'Registra tu entrada y tu salida.',
    visibilityHint: 'Solo ves y registras tu propia asistencia. Tus pasos por las puertas aparecen cuando tu número de empleado es el mismo en el lector.',
  };
}

export function getActivitiesCanonicalPath(user: UserAccessInput | null | undefined): string {
  return `/ops${opsCanonicalRelativePath(user, 'activities')}`;
}

export function getEvidencesCanonicalPath(user: UserAccessInput | null | undefined): string {
  return `/ops${opsCanonicalRelativePath(user, 'evidences')}`;
}

export function getViaticsCanonicalPath(user: UserAccessInput | null | undefined): string {
  const home = resolveViaticsSidebarHome(user);
  if (home === 'erp-finance') return '/erp/finance/viatics';
  return `/ops${opsCanonicalRelativePath(user, 'viatics')}`;
}

export function getVehiclesCanonicalPath(user: UserAccessInput | null | undefined): string {
  return `/ops${opsCanonicalRelativePath(user, 'vehicles')}`;
}

// ─── CRM ───────────────────────────────────────────────────────────────────

function isSalesManager(role: RoleKey): boolean {
  return SALES_MANAGERS.has(role);
}

function isSalesRep(role: RoleKey): boolean {
  return SALES_REP.has(role);
}

export function canAccessCrmManagerPages(user: UserAccessInput | null | undefined): boolean {
  if (!user || user.isSuperAdmin) return true;
  const v2 = resolveV2RoleKey(user);
  if (!v2) return false;
  return isSalesManager(v2);
}

/** Páginas solo gerente: equipo, cuotas, licitaciones, plantillas, reportes globales. */
export function getCrmManagerSectionConfig(user: UserAccessInput | null | undefined): SectionConfig & { canAccess: boolean } {
  const v2 = resolveV2RoleKey(user);
  const canAccess = canAccessCrmManagerPages(user);
  if (!v2 || user?.isSuperAdmin) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canAssign: true,
      canApprove: true,
      canAccess: true,
      title: 'Gestión comercial',
      subtitle: 'Vista del equipo — métricas, cuotas y desempeño.',
    };
  }
  if (!canAccess) {
    return {
      viewMode: 'execute',
      defaultScope: 'self',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      canAccess: false,
      title: 'Acceso restringido',
      subtitle: 'Esta sección es solo para coordinadores y dirección comercial.',
    };
  }
  return {
    viewMode: 'manage',
    defaultScope: 'team',
    canCreate: true,
    canEdit: true,
    canDelete: tier(v2) >= 70,
    canAssign: true,
    canApprove: true,
    canAccess: true,
    title: 'Gestión comercial · Equipo',
    subtitle: 'Supervisa ejecutivos, cuotas y cumplimiento del mes.',
  };
}

type CrmManagerModule = 'team' | 'targets' | 'tenders' | 'reports' | 'templates';

const CRM_MGR_COPY: Record<CrmManagerModule, { title: string; subtitle: string }> = {
  team: {
    title: 'Equipo comercial',
    subtitle: 'Ranking y desempeño de ejecutivos del mes.',
  },
  targets: {
    title: 'Cuotas y metas',
    subtitle: 'Asignación de objetivos mensuales y seguimiento de cumplimiento.',
  },
  tenders: {
    title: 'Licitaciones · Gestión',
    subtitle: 'RFPs, concursos públicos y propuestas formales.',
  },
  reports: {
    title: 'Reportes comerciales',
    subtitle: 'Métricas consolidadas del pipeline y cartera.',
  },
  templates: {
    title: 'Plantillas de cotización',
    subtitle: 'Formatos y branding para documentos comerciales.',
  },
};

const CRM_MGR_SIDEBAR_MAP: Partial<Record<ModuleId, CrmManagerModule>> = {
  'crm-sales-team': 'team',
  'crm-targets': 'targets',
  'crm-tenders': 'tenders',
  'crm-reports': 'reports',
  'crm-templates': 'templates',
};

export function getCrmManagerSubmoduleConfig(
  user: UserAccessInput | null | undefined,
  module: CrmManagerModule = 'team',
): SectionConfig & { canAccess: boolean } {
  const base = getCrmManagerSectionConfig(user);
  const copy = CRM_MGR_COPY[module];
  return {
    viewMode: base.viewMode,
    defaultScope: base.defaultScope,
    canCreate: base.canCreate,
    canEdit: base.canEdit,
    canDelete: base.canDelete,
    canAssign: base.canAssign,
    canApprove: base.canApprove,
    canAccess: base.canAccess,
    title: copy.title,
    subtitle: copy.subtitle,
  };
}

type CrmSalesModule = 'leads' | 'pipeline' | 'opportunities' | 'agenda' | 'clients' | 'quotes' | 'projects';

const CRM_SIDEBAR_MODULE_MAP: Partial<Record<ModuleId, CrmSalesModule>> = {
  'crm-leads': 'leads',
  'crm-pipeline': 'pipeline',
  'crm-opportunities': 'opportunities',
  'crm-agenda': 'agenda',
  'crm-clients': 'clients',
  'crm-quotes': 'quotes',
  'crm-projects': 'projects',
  'crm-dashboard': 'opportunities',
};

const CRM_SALES_COPY: Record<CrmSalesModule, { manager: { title: string; subtitle: string }; rep: { title: string; subtitle: string } }> = {
  leads: {
    manager: { title: 'Leads · Equipo', subtitle: 'Prospectos de todos los ejecutivos — califica y asigna.' },
    rep: { title: 'Mis leads', subtitle: 'Tus prospectos asignados — califica y convierte en oportunidades.' },
  },
  pipeline: {
    manager: { title: 'Pipeline · Equipo', subtitle: 'Kanban global — arrastra oportunidades y supervisa el cierre.' },
    rep: { title: 'Mi pipeline', subtitle: 'Tus oportunidades activas por etapa — avanza cada negocio.' },
  },
  opportunities: {
    manager: { title: 'Oportunidades · Equipo', subtitle: 'Listado completo del pipeline comercial.' },
    rep: { title: 'Mis oportunidades', subtitle: 'Negocios en proceso que tienes asignados.' },
  },
  agenda: {
    manager: { title: 'Agenda comercial · Equipo', subtitle: 'Llamadas, visitas y demos de todo el equipo.' },
    rep: { title: 'Mi agenda', subtitle: 'Tus llamadas, visitas y seguimientos pendientes.' },
  },
  clients: {
    manager: { title: 'Clientes comerciales', subtitle: 'Cartera CRM y contactos.' },
    rep: { title: 'Mis clientes', subtitle: 'Tus cuentas y contactos.' },
  },
    quotes: {
      manager: { title: 'Cotizaciones', subtitle: 'Propuestas del equipo.' },
      rep: { title: 'Mis cotizaciones', subtitle: 'Tus propuestas en curso.' },
    },
    projects: {
      manager: { title: 'Proyectos de venta', subtitle: 'Ganados y handoff a operaciones.' },
      rep: { title: 'Mis proyectos', subtitle: 'Proyectos que tienes asignados.' },
    },
  };

/** Leads, pipeline, oportunidades, agenda — vendedor ejecuta; gerente administra. */
export function getCrmSalesSectionConfig(
  user: UserAccessInput | null | undefined,
  module: CrmSalesModule = 'leads',
): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  const copy = CRM_SALES_COPY[module];
  if (!v2 || user?.isSuperAdmin) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canAssign: true,
      canApprove: true,
      title: copy.manager.title,
      subtitle: copy.manager.subtitle,
    };
  }
  if (EXECUTIVE.has(v2) || isSalesManager(v2)) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: tier(v2) >= 85,
      canAssign: true,
      canApprove: false,
      title: copy.manager.title,
      subtitle: copy.manager.subtitle,
    };
  }
  if (DESIGN_TEAM.has(v2) && (module === 'quotes' || module === 'projects')) {
    return {
      viewMode: 'manage_execute',
      defaultScope: 'team',
      canCreate: module === 'quotes',
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: module === 'quotes' ? 'Cotizaciones · Diseño' : copy.manager.title,
      subtitle: module === 'quotes'
        ? 'Propuestas visuales y técnicas.'
        : copy.manager.subtitle,
    };
  }
  if (module === 'projects' && v2 === ROLES.COORD_OPERACIONES) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: false,
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: 'Proyectos de venta',
      subtitle: 'Seguimiento de proyectos en ejecución.',
    };
  }
  // Coordinador Administrativo: ve clientes, cotizaciones y pipeline con scope de equipo
  if (v2 === ROLES.COORD_ADMIN) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: module === 'quotes' || module === 'clients' || module === 'leads',
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: module === 'clients'
        ? 'Seguimiento de clientes'
        : module === 'quotes'
          ? 'Cotizaciones'
          : module === 'leads'
            ? 'Leads · Equipo'
            : module === 'projects'
              ? 'Proyectos de venta'
              : copy.manager.title,
      subtitle: module === 'clients'
        ? 'Clientes activos y seguimiento admin.'
        : module === 'quotes'
          ? 'Cotizaciones para revisión administrativa.'
          : module === 'leads'
            ? 'Prospectos del equipo — seguimiento admin.'
            : module === 'projects'
              ? 'Cerrados — factura borrador desde cierre.'
              : copy.manager.subtitle,
    };
  }
  // Contabilidad: proyectos CRM para facturación desde orden de cierre
  if (module === 'projects' && v2 === ROLES.CONTABILIDAD) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: 'Proyectos de venta',
      subtitle: 'Cerrados — factura borrador desde cierre.',
    };
  }
  // Arquitecto: ve proyectos CRM para planeacion tecnica (solo lectura)
  if (module === 'projects' && v2 === ROLES.ARQUITECTO) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: 'Proyectos de venta',
      subtitle: 'Proyectos para planeación y diseño técnico.',
    };
  }
  return {
    viewMode: 'execute',
    defaultScope: 'self',
    canCreate: true,
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: copy.rep.title,
    subtitle: copy.rep.subtitle,
  };
}

export function getCrmCatalogSectionConfig(
  user: UserAccessInput | null | undefined,
): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  if (!v2 || user?.isSuperAdmin) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: 'Catálogo de productos',
      subtitle: 'SKUs comerciales, precios sugeridos y disponibilidad.',
    };
  }
  if (DESIGN_TEAM.has(v2)) {
    return {
      viewMode: 'manage_execute',
      defaultScope: 'team',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: 'Catálogo · Referencia',
      subtitle: 'Consulta productos y paquetes para armar cotizaciones.',
    };
  }
  return {
    viewMode: 'manage',
    defaultScope: 'team',
    canCreate: tier(v2) >= 70,
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: 'Catálogo de productos',
    subtitle: 'Maestro comercial — el stock físico vive en ERP › Almacén.',
  };
}

/** Filtra filas al scope del usuario (vendedor = solo lo suyo). */
export function filterRowsByScope<T extends {
  asignadoA?: string | null;
  owner?: { nombre?: string | null; email?: string | null } | null;
  creadoPor?: { nombre?: string | null } | null;
  createdBy?: { nombre?: string | null; email?: string | null } | null;
  responsable?: { nombre?: string | null } | null;
  usuario?: { nombre?: string | null; email?: string | null } | null;
}>(
  items: T[],
  user: { nombre?: string | null; email?: string | null } | null | undefined,
  scope: 'team' | 'self',
): T[] {
  if (scope === 'team' || !user) return items;
  const fullName = (user.nombre ?? '').toLowerCase().trim();
  const firstName = fullName.split(/\s+/)[0] ?? '';
  const email = (user.email ?? '').toLowerCase();
  const emailUser = email.split('@')[0] ?? '';

  return items.filter((row) => {
    const who =
      row.asignadoA ??
      row.owner?.nombre ??
      row.owner?.email ??
      row.creadoPor?.nombre ??
      row.createdBy?.nombre ??
      row.createdBy?.email ??
      row.responsable?.nombre ??
      row.usuario?.nombre ??
      row.usuario?.email ??
      '';
    const w = String(who).toLowerCase();
    if (!w) return false;
    if (email && w === email) return true;
    if (emailUser && w.includes(emailUser)) return true;
    if (firstName && w.includes(firstName)) return true;
    if (fullName && w.includes(fullName)) return true;
    return false;
  });
}

// ─── ERP finanzas / RH ─────────────────────────────────────────────────────

const ERP_VIATICS_APPROVERS = new Set<RoleKey>([
  ROLES.CEO,
  ROLES.DIR_ADMIN,
  ROLES.COORD_ADMIN,
  ROLES.CONTABILIDAD,
  ROLES.RH,
  ROLES.DIR_OPERACIONES,
  // Es la primera firma de un viático; la segunda es dirección (21-12-2026). `canApprove` también abre pagar y
  // regresar, por eso administración sigue en la lista: si puede firmar lo dice la API por viático (`puedeDecidir`).
  ROLES.COORD_OPERACIONES,
  ROLES.ADMINISTRATIVO,
]);

/** Roles que pueden solicitar (CEO / dueño nunca pide; solo aprueba). */
const ERP_VIATICS_REQUESTERS = new Set<RoleKey>([
  ROLES.ADMINISTRATIVO,
  ROLES.COORD_ADMIN,
  ROLES.DIR_ADMIN,
]);

/** Viáticos administrativos (ERP) — solicitar vs aprobar. */
export function getErpViaticsAdminSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  // Dueño / super-admin / sin rol: solo gestión y aprobación — nunca "Solicitar".
  if (!v2 || user?.isSuperAdmin || v2 === ROLES.CEO || v2 === ROLES.SUPER_ADMIN) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: false,
      canEdit: true,
      canDelete: Boolean(user?.isSuperAdmin) || v2 === ROLES.SUPER_ADMIN,
      canAssign: true,
      canApprove: true,
      title: 'Viáticos',
      subtitle: 'Autoriza y asigna los viáticos del equipo.',
    };
  }
  if (ERP_VIATICS_APPROVERS.has(v2)) {
    const canCreate = ERP_VIATICS_REQUESTERS.has(v2);
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate,
      canEdit: true,
      canDelete: tier(v2) >= 70,
      canAssign: true,
      canApprove: true,
      title: 'Viáticos',
      subtitle: canCreate
        ? 'Asigna viáticos al equipo, preaprueba solicitudes y, si lo necesitas, solicita los tuyos.'
        : 'Asigna y autoriza los viáticos del equipo. Cada solicitud pasa por administración, coordinación y dirección.',
    };
  }
  return {
    viewMode: 'execute',
    defaultScope: 'self',
    canCreate: true,
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: 'Mis viáticos',
    subtitle: 'Solicita viáticos ligados a actividad o proyecto y adjunta comprobante.',
  };
}

const ERP_EXPENSE_MANAGERS = new Set<RoleKey>([
  ROLES.CEO,
  ROLES.DIR_ADMIN,
  ROLES.COORD_ADMIN,
  ROLES.CONTABILIDAD,
  ROLES.DIR_OPERACIONES,
]);

/** Gastos administrativos — registrar vs gestionar y aprobar. */
export function getErpExpensesSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  if (!v2 || user?.isSuperAdmin) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canAssign: false,
      canApprove: true,
      title: 'Gastos · Administración',
      subtitle: 'Captura y autorización de gastos no operativos.',
    };
  }
  if (ERP_EXPENSE_MANAGERS.has(v2)) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: tier(v2) >= 60,
      canAssign: false,
      canApprove: true,
      title: 'Gastos',
      subtitle: 'Autoriza gastos del equipo: renta, servicios, suscripciones y recurrentes.',
    };
  }
  return {
    viewMode: 'execute',
    defaultScope: 'self',
    canCreate: true,
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: 'Mis gastos',
    subtitle: 'Registra tus gastos administrativos y da seguimiento a su aprobación.',
  };
}

const HR_PAGE_ROLES = new Set<RoleKey>([ROLES.RH, ROLES.CEO, ROLES.DIR_ADMIN, ROLES.COORD_ADMIN]);

export function canAccessHrManagement(user: UserAccessInput | null | undefined): boolean {
  if (!user || user.isSuperAdmin) return true;
  const v2 = resolveV2RoleKey(user);
  if (!v2) return false;
  return HR_PAGE_ROLES.has(v2);
}

export function getHrSectionConfig(user: UserAccessInput | null | undefined): SectionConfig & { canAccess: boolean } {
  const canAccess = canAccessHrManagement(user);
  const v2 = resolveV2RoleKey(user);
  if (!canAccess) {
    return {
      viewMode: 'execute',
      defaultScope: 'self',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      canAccess: false,
      title: 'Recursos Humanos',
      subtitle: 'No tienes acceso a la gestión de plantilla.',
    };
  }
  if (!v2 || user?.isSuperAdmin || v2 === ROLES.CEO) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canAssign: true,
      canApprove: true,
      canAccess: true,
      title: 'Recursos Humanos',
      subtitle: 'Supervisión de plantilla, altas y organigrama corporativo.',
    };
  }
  if (v2 === ROLES.RH) {
    return {
      viewMode: 'manage_execute',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canAssign: true,
      canApprove: true,
      canAccess: true,
      title: 'Recursos Humanos',
      subtitle: 'Plantilla, vacaciones, incidencias y onboarding — fuente de verdad del personal.',
    };
  }
  return {
    viewMode: 'manage',
    defaultScope: 'team',
    canCreate: false,
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: true,
    canAccess: true,
    title: 'Recursos Humanos · Supervisión',
    subtitle: 'Vista de dirección sobre la plantilla y el estado del equipo.',
  };
}

type HrSubmodule = 'fines' | 'kpis' | 'orgchart';

const HR_SUB_COPY: Record<HrSubmodule, { title: string; subtitle: string }> = {
  fines: {
    title: 'Multas y sanciones',
    subtitle: 'Sanciones administrativas: faltas, daños y comportamiento.',
  },
  kpis: {
    title: 'KPIs de personas',
    subtitle: 'Productividad, rotación y clima.',
  },
  orgchart: {
    title: 'Organigrama',
    subtitle: 'Jerarquía corporativa y líneas de reporte.',
  },
};

export function getHrSubmoduleConfig(
  user: UserAccessInput | null | undefined,
  module: HrSubmodule = 'fines',
): SectionConfig {
  const base = getHrSectionConfig(user);
  const copy = HR_SUB_COPY[module];
  return {
    viewMode: base.viewMode,
    defaultScope: base.defaultScope,
    canCreate: base.canCreate,
    canEdit: base.canEdit,
    canDelete: base.canDelete,
    canAssign: base.canAssign,
    canApprove: base.canApprove,
    title: copy.title,
    subtitle: copy.subtitle,
  };
}

export function getCrmManagerCanonicalPath(): string {
  return '/crm/dashboard';
}

/** Dashboard OPS — equipo vs vista personal. */
export function getOpsDashboardSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  const activities = getActivitiesSectionConfig(user);
  if (activities.viewMode === 'execute') {
    return {
      ...activities,
      title: 'Mi día en campo',
      subtitle: 'Resumen de tus OT y alertas de hoy.',
    };
  }
  if (activities.viewMode === 'manage_execute') {
    return {
      ...activities,
      title: 'Centro de operaciones',
      subtitle: 'OT del equipo, alertas NOC y estado del día.',
    };
  }
  if (!activities.canCreate && !activities.canAssign && !activities.canApprove) {
    return {
      ...activities,
      title: 'Reportes de campo',
      subtitle: 'Evidencias y avances para facturar.',
    };
  }
  return {
    viewMode: 'manage',
    defaultScope: 'team',
    canCreate: true,
    canEdit: true,
    canDelete: false,
    canAssign: true,
    canApprove: true,
    title: 'Centro de operaciones',
    subtitle: 'OT, alertas y desempeño del equipo.',
  };
}

// ─── OPS · gestión de equipo ───────────────────────────────────────────────

type OpsTeamModule =
  | 'vehicles'
  | 'tools'
  | 'projects'
  | 'maintenance'
  | 'maintenance-contracts'
  | 'service-clients'
  | 'assets'
  | 'support'
  | 'support-sla'
  | 'gps'
  | 'recruiting';

const OPS_TEAM_COPY: Record<OpsTeamModule, { title: string; subtitle: string }> = {
  vehicles: { title: 'Flotilla · Gestión', subtitle: 'Asigna y controla la flotilla.' },
  tools: { title: 'Herramientas', subtitle: 'Inventario, préstamos y kits de campo.' },
  projects: { title: 'Proyectos OPS', subtitle: 'Proyectos de implementación y entrega en sitio.' },
  maintenance: { title: 'Mantenimiento', subtitle: 'Órdenes de mantenimiento preventivo y correctivo.' },
  'maintenance-contracts': { title: 'Contratos de mantenimiento', subtitle: 'Acuerdos de servicio y SLA con clientes.' },
  'service-clients': { title: 'Clientes operativos', subtitle: 'Cuentas de campo/portal. Al crear se vinculan al cliente comercial CRM.' },
  assets: { title: 'Activos en campo', subtitle: 'Equipos instalados por cliente y sucursal.' },
  support: { title: 'Tickets de soporte', subtitle: 'Bandeja de solicitudes y escalaciones del equipo.' },
  'support-sla': { title: 'Cumplimiento de SLA', subtitle: 'Tiempo de respuesta y resolución — últimos 30 días.' },
  gps: { title: 'GPS en vivo', subtitle: 'Rastreo de cuadrillas y unidades en tiempo real.' },
  recruiting: { title: 'Reclutamiento', subtitle: 'Pipeline de candidatos y vacantes operativas.' },
};

/** Módulos OPS de gestión de equipo — permisos derivados de actividades. */
export function getOpsTeamSectionConfig(
  user: UserAccessInput | null | undefined,
  module: OpsTeamModule = 'vehicles',
): SectionConfig {
  const base = getActivitiesSectionConfig(user);
  const copy = OPS_TEAM_COPY[module];
  const v2 = resolveV2RoleKey(user);

  if (module === 'gps') {
    const teamView = base.viewMode !== 'execute';
    return {
      ...base,
      defaultScope: teamView ? 'team' : 'self',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: copy.title,
      subtitle: teamView
        ? 'Ubicación de todas las cuadrillas activas en el mapa.'
        : 'Tu última ubicación reportada desde la app móvil.',
    };
  }

  if (module === 'recruiting' && v2 === ROLES.RH) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canAssign: true,
      canApprove: true,
      title: copy.title,
      subtitle: 'Gestión de candidatos y etapas del proceso de selección.',
    };
  }

  // Tools: administrar por correo (espejo API), NO por OPS_MANAGERS/WAREHOUSE.
  // Todo el personal pide; Christian/Iván aprueban. TOOLS_MANAGE JWT = señal secundaria.
  if (module === 'tools') {
    const manageUi =
      canManageTools(user?.email)
      || Boolean(user?.isSuperAdmin)
      || Boolean(user?.permissions?.includes(PERMISSIONS.TOOLS_MANAGE));
    const createLoan = canCreateToolLoan({ roleKey: v2, isSuperAdmin: user?.isSuperAdmin });

    if (manageUi && createLoan) {
      return {
        viewMode: 'manage_execute',
        defaultScope: 'team',
        canCreate: true,
        canEdit: true,
        canDelete: false,
        canAssign: true,
        canApprove: true,
        title: copy.title,
        subtitle: copy.subtitle,
      };
    }
    if (manageUi) {
      return {
        viewMode: 'manage',
        defaultScope: 'team',
        canCreate: false,
        canEdit: true,
        canDelete: false,
        canAssign: true,
        canApprove: true,
        title: copy.title,
        subtitle: copy.subtitle,
      };
    }
    if (createLoan) {
      return {
        viewMode: 'execute',
        defaultScope: 'self',
        canCreate: true,
        canEdit: true,
        canDelete: false,
        canAssign: false,
        canApprove: false,
        title: 'Mis herramientas',
        subtitle: 'Solicita y rastrea tu kit.',
      };
    }
    return {
      viewMode: 'execute',
      defaultScope: 'self',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: 'Herramientas',
      subtitle: 'Consulta tu kit asignado.',
    };
  }

  if (module === 'vehicles' && v2 && isFieldRole(v2)) {
    return {
      viewMode: 'execute',
      defaultScope: 'self',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: 'Mis vehículos',
      subtitle: 'Tus unidades — incidentes y entregas.',
    };
  }

  if (module === 'maintenance') {
    return {
      ...base,
      title: copy.title,
      subtitle: canAccessMaintenanceContracts(user)
        ? 'Órdenes de trabajo y contratos de servicio (SLA).'
        : copy.subtitle,
    };
  }

  if (module === 'maintenance-contracts') {
    const canManage = canAccessMaintenanceContracts(user);
    return {
      ...base,
      canCreate: canManage && base.canCreate,
      canEdit: canManage && base.canEdit,
      canDelete: false,
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }

  return { ...base, title: copy.title, subtitle: copy.subtitle };
}

export function getVehiclesSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  return getOpsTeamSectionConfig(user, 'vehicles');
}

// ─── ERP · inventario / compras ────────────────────────────────────────────

type ErpInventoryModule = 'warehouse' | 'procurement';

const ERP_INVENTORY_COPY: Record<ErpInventoryModule, { title: string; subtitle: string }> = {
  warehouse: { title: 'Almacén', subtitle: 'Stock, ubicaciones y mínimos.' },
  procurement: { title: 'Compras', subtitle: 'Órdenes de compra y aprobaciones.' },
};

export function getErpInventorySectionConfig(
  user: UserAccessInput | null | undefined,
  module: ErpInventoryModule = 'warehouse',
): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  const copy = ERP_INVENTORY_COPY[module];
  if (!v2 || user?.isSuperAdmin) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canAssign: false,
      canApprove: module === 'procurement',
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  // Almacén concedido por persona (Iván): lo opera como el equipo de almacén, sin borrar ni aprobar compras.
  if (module === 'warehouse' && canManageAlmacen(user?.email)) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  if (WAREHOUSE_ROLES.has(v2)) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: tier(v2) >= 70,
      canAssign: false,
      canApprove: module === 'procurement' && tier(v2) >= 60,
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  if (v2 === ROLES.ADMINISTRATIVO) {
    return {
      viewMode: 'manage_execute',
      defaultScope: 'team',
      canCreate: module === 'procurement',
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: module === 'procurement' ? 'Compras · Solicitudes' : 'Almacén · Consulta',
      subtitle: module === 'procurement'
        ? 'Solicita OC — requiere aprobación.'
        : 'Consulta existencias y ubicaciones.',
    };
  }
  return {
    viewMode: 'execute',
    defaultScope: 'self',
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: copy.title,
    subtitle: copy.subtitle,
  };
}

// ─── ERP · finanzas ────────────────────────────────────────────────────────

type ErpFinanceModule = 'accounting' | 'banking' | 'invoicing' | 'employee-payments' | 'exports';

const ERP_FINANCE_COPY: Record<ErpFinanceModule, { title: string; subtitle: string }> = {
  accounting: { title: 'Pólizas y cuentas', subtitle: 'Libro diario, catálogo de cuentas y cierre mensual.' },
  banking: { title: 'Bancos', subtitle: 'Cuentas bancarias, movimientos y conciliación.' },
  invoicing: { title: 'Facturación', subtitle: 'Emisión, timbrado CFDI y cancelación de facturas.' },
  'employee-payments': { title: 'Nómina', subtitle: 'Control semanal, sugerencia de nómina y pagos al personal.' },
  exports: { title: 'Exportaciones contables', subtitle: 'Descarga de layouts para SAT y sistemas externos.' },
};

export function getErpFinanceSectionConfig(
  user: UserAccessInput | null | undefined,
  module: ErpFinanceModule = 'accounting',
): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  const copy = ERP_FINANCE_COPY[module];
  if (!v2 || user?.isSuperAdmin) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: module !== 'exports',
      canEdit: true,
      canDelete: module !== 'exports',
      canAssign: false,
      canApprove: true,
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  // Mesa contable concedida por persona (Contadora General): como contabilidad, salvo Nómina.
  const mesaPorCorreo = module !== 'employee-payments' && canUsarMesaContable(user?.email);
  if (!FINANCE_ROLES.has(v2) && !mesaPorCorreo) {
    return {
      viewMode: 'execute',
      defaultScope: 'self',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  if (v2 === ROLES.CONTABILIDAD || mesaPorCorreo) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: module !== 'exports',
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: module === 'accounting' || module === 'banking' || module === 'invoicing',
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  if (EXECUTIVE.has(v2) || v2 === ROLES.DIR_ADMIN) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: module !== 'exports',
      canEdit: true,
      canDelete: true,
      canAssign: false,
      canApprove: true,
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  if (v2 === ROLES.COORD_ADMIN) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: module === 'accounting' || module === 'employee-payments' || module === 'invoicing' || module === 'banking',
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: module === 'accounting' || module === 'banking' || module === 'invoicing',
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  return {
    viewMode: 'manage',
    defaultScope: 'team',
    canCreate: false,
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: copy.title,
    subtitle: copy.subtitle,
  };
}

// ─── ERP · aprobaciones ──────────────────────────────────────────────────────

export function getApprovalsSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  const manage = !v2 || user?.isSuperAdmin || tier(v2) >= 70;
  return {
    viewMode: manage ? 'manage' : 'execute',
    defaultScope: 'self',
    canCreate: false,
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: true,
    title: 'Aprobaciones',
    subtitle: manage
      ? 'Firmas pendientes y flujo jerárquico del equipo.'
      : 'Solicitudes que requieren tu visto bueno.',
  };
}

// ─── ERP · gobierno / comunicación interna ─────────────────────────────────

type ErpGovernanceModule = 'users' | 'companies' | 'settings' | 'documents' | 'kb' | 'news';

const ERP_GOV_COPY: Record<ErpGovernanceModule, { title: string; subtitle: string }> = {
  users: { title: 'Usuarios y roles', subtitle: 'Alta, permisos y organigrama de acceso.' },
  companies: { title: 'Empresas del grupo', subtitle: 'Razones sociales, RFC y configuración fiscal.' },
  settings: { title: 'Configuración global', subtitle: 'Parámetros del sistema — solo dirección.' },
  documents: { title: 'Documentos corporativos', subtitle: 'Políticas, contratos y flujo de aprobación.' },
  kb: { title: 'Base de conocimiento', subtitle: 'Artículos internos para el equipo NEXARA.' },
  news: { title: 'Comunicados internos', subtitle: 'Boletines y anuncios para toda la organización.' },
};

export function getErpGovernanceSectionConfig(
  user: UserAccessInput | null | undefined,
  module: ErpGovernanceModule = 'users',
): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  const copy = ERP_GOV_COPY[module];
  if (!v2 || user?.isSuperAdmin) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canAssign: true,
      canApprove: true,
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  if (module === 'settings') {
    const isCeo = EXECUTIVE.has(v2);
    return {
      viewMode: isCeo ? 'manage' : 'execute',
      defaultScope: 'team',
      canCreate: isCeo,
      canEdit: isCeo,
      canDelete: isCeo,
      canAssign: false,
      canApprove: false,
      title: copy.title,
      subtitle: isCeo ? copy.subtitle : 'Consulta de parámetros — la edición es solo para CEO.',
    };
  }
  if (module === 'users' || module === 'companies') {
    const canManageUsers = EXECUTIVE.has(v2) || v2 === ROLES.DIR_ADMIN || v2 === ROLES.RH;
    const canManageCompanies = canManageUsers || v2 === ROLES.COORD_ADMIN;
    const canManage = module === 'companies' ? canManageCompanies : canManageUsers;
    return {
      viewMode: canManage ? 'manage' : 'execute',
      defaultScope: 'team',
      canCreate: canManage,
      canEdit: canManage,
      canDelete: EXECUTIVE.has(v2) || v2 === ROLES.DIR_ADMIN,
      canAssign: canManage,
      canApprove: EXECUTIVE.has(v2) || v2 === ROLES.DIR_ADMIN,
      title: copy.title,
      subtitle: module === 'users' && !canManage
        ? 'Consulta del directorio — la edición es para Dirección y RH.'
        : copy.subtitle,
    };
  }
  if (ERP_ADMIN.has(v2)) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: tier(v2) >= 70,
      canAssign: false,
      canApprove: true,
      title: copy.title,
      subtitle: copy.subtitle,
    };
  }
  return {
    viewMode: 'execute',
    defaultScope: 'self',
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: copy.title,
    subtitle: copy.subtitle,
  };
}

// ─── Studio · marketing ────────────────────────────────────────────────────

type StudioModule =
  | 'social'
  | 'news'
  | 'cases'
  | 'contacts'
  | 'dashboard'
  | 'hero'
  | 'pages'
  | 'leads'
  | 'newsletter';

const STUDIO_SIDEBAR_MAP: Partial<Record<ModuleId, StudioModule>> = {
  'studio-dashboard': 'dashboard',
  'studio-hero': 'hero',
  'studio-pages': 'pages',
  'studio-cases': 'cases',
  'studio-news': 'news',
  'studio-social': 'social',
  'studio-newsletter': 'newsletter',
  'studio-contacts': 'contacts',
  'studio-leads': 'leads',
};

const ERP_GOV_SIDEBAR_MAP: Partial<Record<ModuleId, ErpGovernanceModule>> = {
  users: 'users',
  companies: 'companies',
  settings: 'settings',
  documents: 'documents',
  kb: 'kb',
  news: 'news',
};

const STUDIO_MANAGERS = new Set<RoleKey>([ROLES.LIDER_DISENO, ROLES.CEO, ROLES.DIR_ADMIN]);
const STUDIO_COPY: Record<StudioModule, { manager: { title: string; subtitle: string }; creator: { title: string; subtitle: string } }> = {
  dashboard: {
    manager: { title: 'Studio', subtitle: 'Marca, sitio público, redes y captación de leads.' },
    creator: { title: 'Studio', subtitle: 'Tu espacio de diseño y contenido.' },
  },
  hero: {
    manager: { title: 'Banner del inicio', subtitle: 'Carrusel principal del sitio público.' },
    creator: { title: 'Banner del inicio', subtitle: 'Propuestas de carrusel para revisión.' },
  },
  pages: {
    manager: { title: 'Páginas públicas', subtitle: 'Secciones principales del sitio nexara.com.mx.' },
    creator: { title: 'Páginas públicas', subtitle: 'Bloques de contenido que estás editando.' },
  },
  leads: {
    manager: { title: 'Leads del sitio', subtitle: 'Prospectos captados por marketing — handoff a CRM.' },
    creator: { title: 'Leads del sitio', subtitle: 'Prospectos recientes del formulario web.' },
  },
  newsletter: {
    manager: { title: 'Newsletter público', subtitle: 'Boletín a clientes y suscriptores del sitio.' },
    creator: { title: 'Newsletter', subtitle: 'Borradores del boletín externo.' },
  },
  social: {
    manager: { title: 'Redes sociales', subtitle: 'Calendario editorial y publicaciones del equipo.' },
    creator: { title: 'Mis publicaciones', subtitle: 'Borradores y posts programados por ti.' },
  },
  news: {
    manager: { title: 'Noticias del sitio', subtitle: 'Artículos públicos y comunicados en nexara.com.mx.' },
    creator: { title: 'Mis borradores', subtitle: 'Publicaciones que estás preparando.' },
  },
  cases: {
    manager: { title: 'Casos de éxito', subtitle: 'Portafolio de proyectos destacados en el sitio.' },
    creator: { title: 'Mis casos', subtitle: 'Casos que estás documentando para el portafolio.' },
  },
  contacts: {
    manager: { title: 'Contactos del sitio', subtitle: 'Leads y mensajes del formulario web.' },
    creator: { title: 'Contactos', subtitle: 'Consulta mensajes recibidos — sin eliminar.' },
  },
};

export function getStudioSectionConfig(
  user: UserAccessInput | null | undefined,
  module: StudioModule = 'social',
): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  const copy = STUDIO_COPY[module];
  if (!v2 || user?.isSuperAdmin) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canAssign: true,
      canApprove: true,
      title: copy.manager.title,
      subtitle: copy.manager.subtitle,
    };
  }
  if (STUDIO_MANAGERS.has(v2)) {
    return {
      viewMode: 'manage',
      defaultScope: 'team',
      canCreate: true,
      canEdit: true,
      canDelete: tier(v2) >= 70,
      canAssign: true,
      canApprove: true,
      title: copy.manager.title,
      subtitle: copy.manager.subtitle,
    };
  }
  if (v2 === ROLES.DISENADOR) {
    return {
      viewMode: 'execute',
      defaultScope: 'self',
      canCreate: module !== 'contacts',
      canEdit: true,
      canDelete: false,
      canAssign: false,
      canApprove: false,
      title: copy.creator.title,
      subtitle: copy.creator.subtitle,
    };
  }
  return {
    viewMode: 'execute',
    defaultScope: 'self',
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: copy.manager.title,
    subtitle: copy.manager.subtitle,
  };
}

// ─── ERP · comidas ───────────────────────────────────────────────────────────

export function getLunchBreaksSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  const viewMode = getAttendanceViewMode(user);
  const isManager = viewMode !== 'register';
  return {
    viewMode: isManager ? 'manage' : 'execute',
    defaultScope: isManager ? 'team' : 'self',
    canCreate: viewMode === 'register' || viewMode === 'manage_register',
    canEdit: isManager,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: isManager ? 'Comidas y descansos' : 'Mis comidas y descansos',
    subtitle: isManager
      ? 'Supervisión del horario de comida del personal.'
      : 'Registra tu comida y consulta tu historial del día.',
  };
}

// ─── ERP · BI ────────────────────────────────────────────────────────────────

export function getBiSectionConfig(user: UserAccessInput | null | undefined): SectionConfig {
  const v2 = resolveV2RoleKey(user);
  const canManage = !v2 || user?.isSuperAdmin || ERP_EXECUTIVE.has(v2) || v2 === ROLES.DIR_OPERACIONES;
  return {
    viewMode: canManage ? 'manage' : 'execute',
    defaultScope: 'team',
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: 'Business Intelligence',
    subtitle: 'Rentabilidad por línea de negocio, eficiencia operativa y ROI — últimos 12 meses.',
  };
}

// ─── LAB · sandbox ─────────────────────────────────────────────────────────

type LabModule = 'home' | 'ai' | 'flags' | 'health';

const LAB_COPY: Record<LabModule, { title: string; subtitle: string }> = {
  home: {
    title: 'NEXARA Lab',
    subtitle: 'Sandbox para APIs, feature flags, modelos de IA e integraciones antes de producción.',
  },
  ai: {
    title: 'Prompt Playground',
    subtitle: 'Prueba modelos de IA contra el motor de NEXARA — resultados no persistidos en DB.',
  },
  flags: {
    title: 'Feature flags',
    subtitle: 'Activa o desactiva capacidades de Lab y plataforma sin redeploy.',
  },
  health: {
    title: 'Health API',
    subtitle: 'Estado en vivo del backend: base de datos, memoria y disco.',
  },
};

export function getLabSectionConfig(
  user: UserAccessInput | null | undefined,
  module: LabModule = 'home',
): SectionConfig {
  const copy = LAB_COPY[module];
  return {
    viewMode: 'manage',
    defaultScope: 'team',
    canCreate: module === 'ai',
    canEdit: true,
    canDelete: false,
    canAssign: false,
    canApprove: false,
    title: copy.title,
    subtitle: copy.subtitle,
  };
}
