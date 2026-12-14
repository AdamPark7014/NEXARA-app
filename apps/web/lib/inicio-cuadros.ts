/**
 * Inicio de cuadros de Core (Adam, 12-12-2026: «un formato tipo Odoo… de cuadritos… y sean 3 módulos grandotes:
 * proyectos, servicios, operaciones»). Aquí solo se decide QUÉ se enseña; a qué puede entrar cada persona lo sigue
 * decidiendo el menú que arma el AppShell (`buildUserSidebar` + navegación del servidor).
 */
import type { TintaModulo } from "@/lib/tintas-modulo";
import type { ShellIconName } from "@/components/app-shell/ShellIcons";

export const INICIO_DE_CUADROS = "/erp/inicio";

export function esInicioDeCuadros(pathname: string | null | undefined): boolean {
  return (pathname ?? "").replace(/\/+$/, "") === INICIO_DE_CUADROS;
}

export type Vertiente = {
  clave: "proyectos" | "servicios" | "operativo";
  nombre: string;
  frase: string;
  tinta: TintaModulo;
  glifo: ShellIconName;
  /** Módulos que hoy abren esta vertiente; se usa el primero que la persona tenga. */
  destinos: readonly string[];
};

/**
 * Las tres vertientes. Mientras llegan sus pantallas propias (olas 1 a 5 de la reestructura), cada una abre el módulo
 * que hoy guarda ese trabajo, y su frase dice lo que hay hoy, no lo que habrá.
 */
export const VERTIENTES: readonly Vertiente[] = [
  { clave: "proyectos", nombre: "Proyectos", frase: "Obra, planeación y cierre", tinta: "proyectos", glifo: "folder", destinos: ["erp-proyectos"] },
  { clave: "servicios", nombre: "Servicios", frase: "Clientes y sucursales", tinta: "asistencia", glifo: "users", destinos: ["erp-servicios", "erp-clients"] },
  { clave: "operativo", nombre: "Operativo", frase: "Actividades y tareas", tinta: "almacen", glifo: "task", destinos: ["erp-operativo", "pizarra", "mis-actividades"] },
];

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
    if (id) salida.push({ ...v, url: porId.get(id)!, moduloId: id });
  }
  return salida.some((v) => v.clave !== "operativo") ? salida : [];
}

/** Los módulos de abajo: todos los de la persona menos los que ya abre un cuadro grande. */
export function cuadrosDeModulos(modulos: readonly Cuadro[], vertientes: readonly { moduloId: string }[] = []): Cuadro[] {
  const yaArriba = new Set(vertientes.map((v) => v.moduloId));
  return modulos.filter((m) => !yaArriba.has(m.id)).map((m) => ({ ...m, label: ETIQUETA[m.id] ?? m.label }));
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
): RegresoDeCuadros {
  const inicio: RegresoDeCuadros = { href: INICIO_DE_CUADROS, label: "Inicio", alInicio: true };
  const ruta = String(pathname ?? "").split(/[?#]/)[0].replace(/\/+$/, "");
  if (!ruta || modulos.some((m) => m.url === ruta)) return inicio;
  const padre = modulos
    .filter((m) => m.url && ruta.startsWith(`${m.url}/`))
    .sort((a, b) => b.url.length - a.url.length)[0];
  return padre ? { href: padre.url, label: padre.label, alInicio: false } : inicio;
}
