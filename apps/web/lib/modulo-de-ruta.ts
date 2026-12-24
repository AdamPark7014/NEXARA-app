import { MODULES, getModuleUrl, type ModuleId } from "@/lib/access-matrix";
import { tintaDeModulo, type TintaModulo } from "@/lib/tintas-modulo";

/**
 * Qué módulo del menú es el dueño de una ruta (dirección visual v2, 04-12-2026).
 *
 * Una ruta es de un módulo si es su URL o cuelga de ella; si varios cuentan, gana la más específica (la misma
 * regla del menú: `/erp/asistencias/indicadores` es de «Desempeño», no de «Asistencias»). Con esto el
 * encabezado de cada pantalla interna lleva el mosaico y la tinta de SU módulo sin que cada página lo declare.
 */
let tabla: ReadonlyArray<{ url: string; id: ModuleId }> | null = null;

function urlsDeModulos(): ReadonlyArray<{ url: string; id: ModuleId }> {
  if (!tabla) {
    tabla = (Object.keys(MODULES) as ModuleId[])
      .map((id) => ({ id, url: getModuleUrl(id) }))
      .filter((m) => m.url.length > 1);
  }
  return tabla;
}

/** Pantallas que cuelgan de un módulo aunque su dirección no lo diga: las multas de antes, las hojas y lo propio. */
const DE_OTRO_MODULO: ReadonlyArray<{ url: string; id: ModuleId }> = [
  { url: "/erp/hr/fines", id: "fines" },
  { url: "/erp/hr/medidas", id: "fines" },
  { url: "/erp/hr/cargos-perdida", id: "fines" },
  { url: "/erp/mis-incidencias", id: "fines" },
];

export function moduloDeRuta(pathname: string | null | undefined): ModuleId | null {
  if (!pathname) return null;
  const ruta = pathname.split("?")[0]!.replace(/\/+$/, "") || "/";
  let mejor: { url: string; id: ModuleId } | null = null;
  for (const m of [...urlsDeModulos(), ...DE_OTRO_MODULO]) {
    const coincide = ruta === m.url || ruta.startsWith(`${m.url}/`);
    if (coincide && (mejor === null || m.url.length > mejor.url.length)) mejor = m;
  }
  return mejor ? mejor.id : null;
}

/** La tinta del módulo dueño de la ruta; `null` si la ruta no es de ningún módulo (no se inventa una). */
export function tintaDeRuta(pathname: string | null | undefined): TintaModulo | null {
  const id = moduloDeRuta(pathname);
  return id ? tintaDeModulo(id) : null;
}
