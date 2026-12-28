/**
 * Inicio de cuadros de Core (Adam, 12-12-2026: «un formato tipo Odoo… de cuadritos… y sean 3 módulos grandotes:
 * proyectos, servicios, operaciones»). Aquí solo se decide QUÉ se enseña; a qué puede entrar cada persona lo sigue
 * decidiendo el menú que arma el AppShell (`buildUserSidebar` + navegación del servidor).
 */
import type { TintaModulo } from "@/lib/tintas-modulo";
import type { ShellIconName } from "@/components/app-shell/ShellIcons";
import { CORE_GROUP_ORDER, grupoCore } from "@/components/app-shell/sidebar-presentation";

export const INICIO_DE_CUADROS = "/erp/inicio";

export function esInicioDeCuadros(pathname: string | null | undefined): boolean {
  return (pathname ?? "").replace(/\/+$/, "") === INICIO_DE_CUADROS;
}

/** Las cuatro áreas de Nexara (Adam, 18-12-2026): Interna, Proyectos, Servicios y Comercial. */
export type ClaveVertiente = "proyectos" | "servicios" | "operativo" | "comercial";

export type Vertiente = {
  clave: ClaveVertiente;
  nombre: string;
  frase: string;
  tinta: TintaModulo;
  glifo: ShellIconName;
  /** Módulos que hoy abren esta vertiente; se usa el primero que la persona tenga. */
  destinos: readonly string[];
  /** Lo que se agrega a la dirección de ese módulo para abrir el área (Interna y Comercial comparten módulo). */
  consulta?: Readonly<Record<string, string>>;
};

/**
 * Las cuatro áreas (Adam, 18-12-2026): «son 4 puntos, no 3, es proyectos, servicios, comercial y operativo».
 *  · Proyectos: obra, instalaciones, CCTV, planeación, cronología y cierre; sus actividades, traslados y cotizaciones.
 *  · Servicios: clientes de servicio y sus sucursales; sus tickets, actividades, traslados y cotizaciones.
 *  · Comercial: clientes que solo piden suministro de equipo; sus ventas, cotizaciones y traslados mínimos.
 *  · Operativo (clave `operativo`, área `interna` del módulo): lo que no es de ningún cliente ni proyecto: tareas, traslados y lo administrativo.
 * Comercial y Operativo abren el módulo Operativo en su área.
 */
export const VERTIENTES: readonly Vertiente[] = [
  { clave: "proyectos", nombre: "Proyectos", frase: "Obra, instalaciones, CCTV, planeación, cronología y cierre", tinta: "proyectos", glifo: "folder", destinos: ["erp-proyectos"] },
  { clave: "servicios", nombre: "Servicios", frase: "Clientes de servicio y sus sucursales", tinta: "asistencia", glifo: "users", destinos: ["erp-servicios"] },
  { clave: "comercial", nombre: "Comercial", frase: "Clientes que solo piden suministro de equipo", tinta: "clientes", glifo: "cart", destinos: ["erp-operativo", "erp-ventas"], consulta: { area: "comercial" } },
  { clave: "operativo", nombre: "Operativo", frase: "Lo interno: tareas, traslados y lo administrativo, sin cliente", tinta: "almacen", glifo: "task", destinos: ["erp-operativo", "pizarra", "mis-actividades"], consulta: { area: "interna" } },
];

/** La dirección del cuadro: la del módulo y, si es Operativo, el área que abre. */
function urlDeVertiente(v: Vertiente, moduloId: string, url: string): string {
  if (!v.consulta || moduloId !== "erp-operativo") return url;
  const q = new URLSearchParams(v.consulta).toString();
  return `${url}${url.includes("?") ? "&" : "?"}${q}`;
}

/** El tablero de antes se llamaba «Inicio»; ahora el inicio son los cuadros. */
const ETIQUETA: Readonly<Record<string, string>> = { executive: "Resumen", dashboard: "Resumen" };

export type Cuadro = { id: string; label: string; url: string; cuenta?: string | null };
export type CuadroDeVertiente = Vertiente & { url: string; moduloId: string };

/**
 * Los cuadros grandes de la persona. Solo salen cuando lleva Proyectos o Servicios: quien nada más tiene sus
 * actividades (instaladores, soporte) ve directo sus módulos, sin tres cuadros que abran lo mismo.
 */
export function cuadrosDeVertiente<M extends { id: string; url: string }>(modulos: readonly M[]): CuadroDeVertiente[] {
  const porId = new Map(modulos.map((m) => [m.id, m.url]));
  const salida: CuadroDeVertiente[] = [];
  for (const v of VERTIENTES) {
    const id = v.destinos.find((d) => porId.has(d));
    if (id) salida.push({ ...v, url: urlDeVertiente(v, id, porId.get(id)!), moduloId: id });
  }
  return salida.some((v) => v.clave === "proyectos" || v.clave === "servicios") ? salida : [];
}

/** Los módulos de abajo: todos los de la persona menos los que ya abre un cuadro grande. */
export function cuadrosDeModulos(modulos: readonly Cuadro[], vertientes: readonly { moduloId: string }[] = []): Cuadro[] {
  const yaArriba = new Set(vertientes.map((v) => v.moduloId));
  return modulos.filter((m) => !yaArriba.has(m.id)).map((m) => ({ ...m, label: ETIQUETA[m.id] ?? m.label }));
}

/** Desde cuántos módulos hace falta un buscador (la app trae el suyo en «Módulos»). */
export const MODULOS_CON_BUSCADOR = 8;

export type GrupoDeCuadros = { titulo: string; cuadros: Cuadro[] };

const sinAcentos = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * Los módulos de abajo por familia (las mismas del menú de Core: Trabajo · Clientes y obra · Recursos · Dinero ·
 * Personas · Ajustes), como «Módulos» en la app, y filtrados por lo que la persona escribe. Lo que el menú no
 * conoce cae en «Ajustes»; las familias vacías no salen. «Inicio» (Resumen y Chat) va dentro de «Trabajo».
 */
export function agruparCuadros(cuadros: readonly Cuadro[], consulta = ""): GrupoDeCuadros[] {
  const q = sinAcentos(consulta);
  const visibles = q ? cuadros.filter((c) => sinAcentos(c.label).includes(q)) : cuadros;
  // «Inicio» (Resumen y Chat) se une a «Trabajo»: un título para un solo cuadro sobra.
  const nombre = (t: string) => (t === "Inicio" ? "Trabajo" : t);
  const orden = CORE_GROUP_ORDER.map(nombre);
  const porTitulo = new Map<string, Cuadro[]>();
  for (const c of visibles) {
    const t = nombre(grupoCore(c.id));
    porTitulo.set(t, [...(porTitulo.get(t) ?? []), c]);
  }
  return [...porTitulo.keys()]
    .sort((a, b) => orden.indexOf(a) - orden.indexOf(b))
    .map((titulo) => ({ titulo, cuadros: porTitulo.get(titulo)! }));
}

/** «Buenos días», «Buenas tardes» o «Buenas noches» según la hora local. */
export function saludo(hora: number): string {
  if (hora >= 5 && hora < 12) return "Buenos días";
  if (hora >= 12 && hora < 19) return "Buenas tardes";
  return "Buenas noches";
}

/** Desde este ancho la cuadrícula se acomoda sola; debajo (teléfono) son 3 cuadros de tamaño fijo, como la pantalla de un teléfono. */
export const ANCHO_CUADROS_FLUIDOS = 520;
const CUADRO_MIN = 128;
const CUADRO_HUECO = 12;

const dejaHuerfano = (n: number, cols: number) => n > cols && n % cols === 1;

/**
 * Cuántas columnas lleva la cuadrícula (tablet y escritorio) para que el último cuadro no quede solo en su renglón:
 * las que caben y, si dejan uno solo, una menos (nunca menos de 3). Con pocos cuadros no pasa de los que hay.
 */
export function columnasDeCuadros(n: number, ancho: number): number {
  const caben = Math.max(3, Math.floor((ancho + CUADRO_HUECO) / (CUADRO_MIN + CUADRO_HUECO)));
  if (dejaHuerfano(n, caben) && caben - 1 >= 3 && !dejaHuerfano(n, caben - 1)) return caben - 1;
  return Math.min(caben, Math.max(n, 3));
}

export type RegresoDeCuadros = { href: string; label: string; alInicio: boolean };

/**
 * A dónde lleva la flecha de la barra (Adam, 12-12-2026: «te metes al modulito y cuando sales, le das la flechita
 * para atrás»). En la portada de un módulo regresa al Inicio; dentro de un registro o una subpágina
 * (`/erp/proyectos/25`, `/erp/proyectos/nuevo`) regresa a su módulo, que es de donde la persona venía.
 */
export function regresoDeCuadros(
  pathname: string | null | undefined,
  modulos: ReadonlyArray<{ url: string; label: string }>,
  /** Quien no lee la flotilla entra directo a «Mis vehículos»: esa es su portada de Vehículos. */
  sinFlotilla = false,
): RegresoDeCuadros {
  const inicio: RegresoDeCuadros = { href: INICIO_DE_CUADROS, label: "Inicio", alInicio: true };
  // La ficha del cliente final es de Comercial: regresa a su lista, no a Operativo.
  if (/^\/erp\/operativo\/clientes\/\d+/.test(pathname ?? "")) return { href: "/erp/operativo?area=comercial&vista=clientes", label: "Clientes finales", alInicio: false };
  const ruta = String(pathname ?? "").split(/[?#]/)[0].replace(/\/+$/, "");
  // Contabilidad está fuera del menú (Adam, 11-12-2026): sus secciones regresan a su portada, no al Inicio.
  if (/^\/erp\/contabilidad\/.+/.test(ruta)) return { href: "/erp/contabilidad", label: "Contabilidad", alInicio: false };
  // Las hojas y las multas de antes se abren desde Incidencias; la propia, desde su lista.
  if (/^\/erp\/mis-incidencias\/\d+$/.test(ruta)) return { href: "/erp/mis-incidencias", label: "Mis incidencias", alInicio: false };
  const incidencias = /^\/erp\/hr\/(fines|medidas|cargos-perdida)(\/|$)/.test(ruta) ? modulos.find((m) => m.url === "/erp/hr/incidencias") : undefined;
  if (incidencias) return { href: incidencias.url, label: incidencias.label, alInicio: false };
  // Costos tampoco está en el menú: se entra desde Proyectos o, quien no lo tiene, desde Contabilidad.
  if (/^\/erp\/costos\/.+/.test(ruta)) return { href: "/erp/costos", label: "Horas sin proyecto", alInicio: false };
  if (ruta === "/erp/costos") {
    const proyectos = modulos.find((m) => m.url === "/erp/proyectos");
    return { href: proyectos?.url ?? "/erp/contabilidad", label: proyectos?.label ?? "Contabilidad", alInicio: false };
  }
  // El Centro de control se abre desde Parámetros; no lleva cuadro propio.
  if (ruta === "/erp/control") return { href: "/erp/settings", label: "Parámetros", alInicio: false };
  if (!ruta || modulos.some((m) => m.url === ruta)) return inicio;
  // `/erp/vehiculos` lo devolvía aquí mismo: la flecha no salía de la pantalla (28-12-2026).
  if (sinFlotilla && ruta === "/erp/vehiculos/mis-vehiculos") return inicio;
  // Una actividad se abre desde Actividades; quien solo ve lo suyo, desde su lista.
  if (/^\/erp\/(actividades|mis-actividades)\/.+/.test(ruta)) {
    const lista = modulos.find((m) => m.url === "/erp/pizarra") ?? modulos.find((m) => m.url === "/erp/mis-actividades");
    if (lista) return { href: lista.url, label: "Actividades", alInicio: false };
  }
  const padre = modulos
    .filter((m) => m.url && ruta.startsWith(`${m.url}/`))
    .sort((a, b) => b.url.length - a.url.length)[0];
  return padre ? { href: padre.url, label: padre.label, alInicio: false } : inicio;
}

/**
 * Frase corta bajo cada módulo en Inicio, como la maqueta aprobada «menú de cuadros» (12-12): «Qué hace cada quien»,
 * «Entradas y salidas»… Lo que no esté aquí va solo con su nombre.
 */
export const FRASE_DE_MODULO: Readonly<Record<string, string>> = {
  executive: "Cifras de la empresa",
  dashboard: "Cifras de la empresa",
  pizarra: "Qué hace cada quien",
  "mis-actividades": "Lo tuyo de hoy",
  attendance: "Entradas y salidas",
  asistencias: "Entradas y salidas",
  "kpis-equipo": "Rendimiento por rango",
  "erp-ventas": "CRM de vendedores",
  "erp-cotizaciones": "Borradores y envíos",
  "erp-documentos": "Con portada Nexara",
  "erp-videovigilancia": "Cámaras y planos",
  "erp-vehiculos": "Estado y préstamos",
  "erp-herramientas": "Almacén y kits",
  "erp-almacen": "Inventario y salidas",
  reuniones: "Internas y con clientes",
  "gestion-viaticos": "Gastos de campo",
  "viatics-admin": "Gastos de campo",
  "expenses-admin": "Gastos de campo",
  "employee-payments": "Pagos al personal",
  invoicing: "Emitidas y por emitir",
  users: "Perfiles y permisos",
  hr: "Perfiles y permisos",
  "erp-organigrama": "Quién reporta a quién",
  orgchart: "Quién reporta a quién",
  approvals: "Lo que te toca decidir",
  fines: "Qué pasó y qué procede",
  chat: "Equipo y clientes",
  settings: "Parámetros",
};
