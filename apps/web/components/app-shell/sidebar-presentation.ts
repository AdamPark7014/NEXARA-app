import type { PanelId } from "@/lib/access-matrix";

/**
 * Menú de Core (`/erp`) por FAMILIAS (dirección v2, aprobada por Adam el 04-12-2026):
 * Hoy · Clientes y obra · Equipo · Recursos · Dinero · Plataforma.
 * Solo reagrupa lo que `buildUserSidebar` ya decidió mostrar: no da acceso a nadie ni quita nada.
 * Los grupos que no estén aquí caen en «Plataforma».
 */
export const CORE_GROUP_ORDER: readonly string[] = [
  "Hoy",
  "Clientes y obra",
  "Equipo",
  "Recursos",
  "Dinero",
  // Controles de la plataforma, usuarios, auditoría y documentos: plegada de fábrica.
  "Plataforma",
  // Módulos que la empresa aún no estrena (sin un solo registro): al final y plegados (15-11).
  "Por estrenar",
];

export const GRUPO_POR_ESTRENAR = "Por estrenar";
const GRUPO_PLATAFORMA = "Plataforma";

/** A qué familia va cada módulo. El `group` de `MODULES` se queda como estaba para los demás paneles. */
const GRUPO_CORE: Readonly<Record<string, string>> = {
  // Hoy
  executive: "Hoy",
  dashboard: "Hoy",
  "mis-actividades": "Hoy",
  pizarra: "Hoy",
  supervision: "Hoy",
  chat: "Hoy",
  approvals: "Hoy",
  bi: "Hoy",
  // Clientes y obra
  "erp-clients": "Clientes y obra",
  "erp-cotizaciones": "Clientes y obra",
  "erp-proyectos": "Clientes y obra",
  "erp-videovigilancia": "Clientes y obra",
  // Equipo
  asistencias: "Equipo",
  "kpis-equipo": "Equipo",
  reuniones: "Equipo",
  hr: "Equipo",
  fines: "Equipo",
  "kpis-hr": "Equipo",
  "erp-organigrama": "Equipo",
  calendar: "Equipo",
  "my-profile": "Equipo",
  // Recursos
  "erp-almacen": "Recursos",
  warehouse: "Recursos",
  "erp-herramientas": "Recursos",
  "erp-vehiculos": "Recursos",
  procurement: "Recursos",
  // Dinero
  "erp-contabilidad": "Dinero",
  accounting: "Dinero",
  invoicing: "Dinero",
  banking: "Dinero",
  "viatics-admin": "Dinero",
  "gestion-viaticos": "Dinero",
  "expenses-admin": "Dinero",
  "employee-payments": "Dinero",
  "erp-costos": "Dinero",
  exports: "Dinero",
  // Plataforma
  "erp-control": GRUPO_PLATAFORMA,
  users: GRUPO_PLATAFORMA,
  companies: GRUPO_PLATAFORMA,
  settings: GRUPO_PLATAFORMA,
  audit: GRUPO_PLATAFORMA,
  "notifications-center": GRUPO_PLATAFORMA,
  news: GRUPO_PLATAFORMA,
  kb: GRUPO_PLATAFORMA,
  documents: GRUPO_PLATAFORMA,
  architecture: GRUPO_PLATAFORMA,
};

/** El grupo de un módulo en Core: su familia; lo que el mapa no conozca va a «Plataforma». */
export function grupoCore(id: string, _grupoOriginal?: string): string {
  return GRUPO_CORE[id] ?? GRUPO_PLATAFORMA;
}

/** Con Mesa contable, Facturación y Bancos se abren desde ahí; quien no la tiene los sigue viendo. */
const DENTRO_DE_MESA: ReadonlySet<string> = new Set(["invoicing", "banking"]);

/** Dentro de cada familia: primero el trabajo del día, luego la conversación y las decisiones. */
export const CORE_ITEM_ORDER: readonly string[] = [
  // Hoy
  "executive",
  "dashboard",
  "mis-actividades",
  "pizarra",
  "supervision",
  "chat",
  "approvals",
  "bi",
  // Clientes y obra
  "erp-clients",
  "erp-cotizaciones",
  "erp-proyectos",
  "erp-videovigilancia",
  // Equipo
  "asistencias",
  "kpis-equipo",
  "reuniones",
  "hr",
  "fines",
  "kpis-hr",
  "erp-organigrama",
  "calendar",
  "my-profile",
  // Recursos
  "erp-almacen",
  "warehouse",
  "erp-herramientas",
  "erp-vehiculos",
  "procurement",
  // Dinero
  "erp-contabilidad",
  "accounting",
  "invoicing",
  "banking",
  "viatics-admin",
  "gestion-viaticos",
  "expenses-admin",
  "employee-payments",
  "erp-costos",
  "exports",
  // Plataforma
  "erp-control",
  "users",
  "companies",
  "settings",
  "audit",
  "notifications-center",
  "news",
  "kb",
  "documents",
  "architecture",
];

/** Grupos que arrancan plegados (id = slug del título, como lo genera `buildUserSidebar`). */
export const DEFAULT_FOLDED_GROUP_IDS: readonly string[] = ["plataforma", "por-estrenar"];

// v4 (04-12): menú por familias; las preferencias de los grupos viejos no valen para los nuevos.
export const FOLDED_GROUPS_STORAGE_KEY = "nx-shell-folded-groups-v4";

/** El chat es el mismo en todos los paneles: el mismo contador de no leídos. */
export const CHAT_MODULE_IDS: ReadonlySet<string> = new Set([
  "chat",
  "crm-chat",
  "ops-chat",
  "studio-chat",
  "lab-chat",
]);

function rank(order: readonly string[], key: string): number {
  const i = order.indexOf(key);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

function idDeGrupo(titulo: string): string {
  return titulo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function presentSidebarGroups<I extends { id: string }, G extends { title: string; items: I[] }>(
  groups: G[],
  panel: PanelId,
  porEstrenar: ReadonlySet<string> = new Set(),
): G[] {
  if (panel !== "erp") return groups;
  const conMesa = groups.some((g) => g.items.some((it) => it.id === "erp-contabilidad"));
  const porTitulo = new Map<string, I[]>();
  for (const g of groups) {
    for (const it of g.items) {
      if (conMesa && DENTRO_DE_MESA.has(it.id)) continue;
      const titulo = porEstrenar.has(it.id) ? GRUPO_POR_ESTRENAR : grupoCore(it.id, g.title);
      porTitulo.set(titulo, [...(porTitulo.get(titulo) ?? []), it]);
    }
  }
  const acomodados = [...porTitulo.entries()].map(
    ([title, items]) => ({ id: idDeGrupo(title), title, items }) as unknown as G,
  );
  // Todo grupo sale de `grupoCore` (o es «Por estrenar»), que solo devuelven títulos de la lista.
  const groupRank = (g: G) => rank(CORE_GROUP_ORDER, g.title);
  return acomodados
    .map((g, i) => ({ g, i }))
    .sort((a, b) => groupRank(a.g) - groupRank(b.g) || a.i - b.i)
    .map(({ g }) => ({
      ...g,
      items: g.items
        .map((it, i) => ({ it, i }))
        .sort((a, b) => rank(CORE_ITEM_ORDER, a.it.id) - rank(CORE_ITEM_ORDER, b.it.id) || a.i - b.i)
        .map(({ it }) => it),
    }));
}

export function readFoldedGroups(): Set<string> {
  try {
    const raw = window.localStorage.getItem(FOLDED_GROUPS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return new Set(parsed.filter((x): x is string => typeof x === "string"));
    }
  } catch {
    /* sin almacenamiento: valen los de fábrica */
  }
  return new Set(DEFAULT_FOLDED_GROUP_IDS);
}

export function writeFoldedGroups(ids: Set<string>): void {
  try {
    window.localStorage.setItem(FOLDED_GROUPS_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    /* sin almacenamiento: vale para esta sesión */
  }
}

/** Texto del contador: nada en cero, «99+» arriba de 99. */
export function formatNavCount(n: number | null | undefined): string | null {
  if (!n || n <= 0 || !Number.isFinite(n)) return null;
  return n > 99 ? "99+" : String(Math.floor(n));
}
