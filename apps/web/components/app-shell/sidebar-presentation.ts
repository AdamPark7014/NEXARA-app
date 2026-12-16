import type { PanelId } from "@/lib/access-matrix";

/**
 * Menú de Core (`/erp`), versión simple (Adam, 11-12-2026: «dejar de tener la cantidad asquerosa de módulos de más…
 * mucho más limpia, concreta y usable»). Plan: `docs/SIMPLIFICAR-NEXARA-2026-12.md`, parte 2.
 * Inicio · Trabajo · Clientes y obra · Recursos · Dinero · Personas · Ajustes.
 * Solo presenta lo que `buildUserSidebar` ya decidió mostrar: no da acceso a nadie. Lo que sale del menú
 * (`FUERA_DEL_MENU`) sigue abriendo por su liga mientras se muda o se retira.
 */
export const CORE_GROUP_ORDER: readonly string[] = [
  "Inicio",
  "Trabajo",
  "Clientes y obra",
  "Recursos",
  "Dinero",
  "Personas",
  "Ajustes",
];

/** Ya no se usa: los módulos sin estrenar van en su familia (Adam, 11-12: almacén y herramientas en Recursos). */
export const GRUPO_POR_ESTRENAR = "Por estrenar";
const GRUPO_AJUSTES = "Ajustes";

/** A qué familia va cada módulo. El `group` de `MODULES` se queda como estaba para los demás paneles. */
const GRUPO_CORE: Readonly<Record<string, string>> = {
  executive: "Inicio",
  dashboard: "Inicio",
  chat: "Inicio",
  pizarra: "Trabajo",
  "mis-actividades": "Trabajo",
  asistencias: "Trabajo",
  "kpis-equipo": "Trabajo",
  "erp-clients": "Clientes y obra",
  "erp-servicios": "Clientes y obra",
  "erp-cotizaciones": "Clientes y obra",
  "erp-documentos": "Clientes y obra",
  "erp-proyectos": "Clientes y obra",
  "erp-operativo": "Clientes y obra",
  "erp-ventas": "Clientes y obra",
  "erp-videovigilancia": "Clientes y obra",
  "erp-vehiculos": "Recursos",
  "erp-herramientas": "Recursos",
  "erp-almacen": "Recursos",
  reuniones: "Recursos",
  "gestion-viaticos": "Dinero",
  "viatics-admin": "Dinero",
  "expenses-admin": "Dinero",
  "employee-payments": "Dinero",
  invoicing: "Dinero",
  users: "Personas",
  hr: "Personas",
  fines: "Personas",
  "erp-organigrama": "Personas",
  settings: GRUPO_AJUSTES,
  audit: GRUPO_AJUSTES,
};

/**
 * Fuera del menú (Adam, 11-12-2026). Redundantes o sin uso: Supervisión, Aprobaciones (evidencias ya en Actividades,
 * horas extra en Nómina), Analítica, Centro de control, KPIs de personas (ya es Desempeño), Mesa contable, Pólizas,
 * Bancos, Costos, Exportaciones, Inventario y Compras (ya es Almacén), Calendario, Mi perfil (está en tu foto),
 * Empresas (es una sola), Avisos, Noticias, Base de conocimiento, Documentos y Mapa del sistema.
 */
export const FUERA_DEL_MENU: ReadonlySet<string> = new Set([
  "supervision",
  "approvals",
  "bi",
  "erp-control",
  "kpis-hr",
  "erp-contabilidad",
  "accounting",
  "banking",
  "erp-costos",
  "exports",
  "warehouse",
  "procurement",
  "calendar",
  "my-profile",
  "companies",
  "notifications-center",
  "news",
  "kb",
  "documents",
  "architecture",
  "orgchart",
]);

/**
 * Un solo renglón por tarea: de cada lista sale el primero que la persona tenga, con el nombre de la tarea.
 * Así nadie pierde acceso (p. ej. RH sin «Usuarios» ve su plantilla como «Usuarios»).
 */
const UN_RENGLON: ReadonlyArray<{ ids: readonly string[]; etiqueta: string }> = [
  { ids: ["executive", "dashboard"], etiqueta: "Inicio" },
  { ids: ["pizarra", "mis-actividades"], etiqueta: "Actividades" },
  { ids: ["gestion-viaticos", "viatics-admin", "expenses-admin"], etiqueta: "Viáticos y gastos" },
  { ids: ["users", "hr"], etiqueta: "Usuarios" },
];

/** Nombres del menú simple (la ruta no cambia). */
const ETIQUETA_CORE: Readonly<Record<string, string>> = {
  asistencias: "Asistencia",
  "employee-payments": "Nómina y pagos",
  invoicing: "Facturar",
  fines: "Incidencias y sanciones",
  "erp-videovigilancia": "Diseño de cámaras",
  settings: "Ajustes",
};

/** El grupo de un módulo en Core: su familia; lo que el mapa no conozca va a «Ajustes». */
export function grupoCore(id: string, _grupoOriginal?: string): string {
  return GRUPO_CORE[id] ?? GRUPO_AJUSTES;
}

/** Dentro de cada familia, el orden en que Adam los dictó. */
export const CORE_ITEM_ORDER: readonly string[] = [
  "executive",
  "dashboard",
  "chat",
  "pizarra",
  "mis-actividades",
  "asistencias",
  "kpis-equipo",
  "erp-clients",
  "erp-ventas",
  "erp-servicios",
  "erp-cotizaciones",
  "erp-proyectos",
  "erp-videovigilancia",
  "erp-vehiculos",
  "erp-herramientas",
  "erp-almacen",
  "reuniones",
  "gestion-viaticos",
  "viatics-admin",
  "expenses-admin",
  "employee-payments",
  "invoicing",
  "users",
  "hr",
  "fines",
  "erp-organigrama",
  "settings",
  "audit",
];

/** Grupos que arrancan plegados (id = slug del título, como lo genera `buildUserSidebar`). */
export const DEFAULT_FOLDED_GROUP_IDS: readonly string[] = ["ajustes"];

// v5 (11-12): menú simple; las preferencias de los grupos viejos no valen para los nuevos.
export const FOLDED_GROUPS_STORAGE_KEY = "nx-shell-folded-groups-v5";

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

/**
 * `porEstrenar` se sigue recibiendo para no romper a quien lo pasa, pero ya no aparta módulos: cada uno va en su
 * familia (Adam, 11-12-2026).
 */
export function presentSidebarGroups<I extends { id: string }, G extends { title: string; items: I[] }>(
  groups: G[],
  panel: PanelId,
  _porEstrenar: ReadonlySet<string> = new Set(),
): G[] {
  if (panel !== "erp") return groups;
  const tiene = new Set(groups.flatMap((g) => g.items.map((it) => it.id)));
  // De cada tarea, solo el primer renglón que la persona tenga; los demás se omiten.
  const omitidos = new Set<string>();
  const etiquetas = new Map<string, string>(Object.entries(ETIQUETA_CORE));
  for (const { ids, etiqueta } of UN_RENGLON) {
    const primero = ids.find((id) => tiene.has(id));
    if (!primero) continue;
    etiquetas.set(primero, etiqueta);
    for (const id of ids) if (id !== primero) omitidos.add(id);
  }
  const porTitulo = new Map<string, I[]>();
  for (const g of groups) {
    for (const it of g.items) {
      if (FUERA_DEL_MENU.has(it.id) || omitidos.has(it.id)) continue;
      const etiqueta = etiquetas.get(it.id);
      const item = etiqueta ? ({ ...it, label: etiqueta } as I) : it;
      const titulo = grupoCore(it.id, g.title);
      porTitulo.set(titulo, [...(porTitulo.get(titulo) ?? []), item]);
    }
  }
  const acomodados = [...porTitulo.entries()].map(
    ([title, items]) => ({ id: idDeGrupo(title), title, items }) as unknown as G,
  );
  // Todo grupo sale de `grupoCore`, que solo devuelve títulos de la lista.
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
