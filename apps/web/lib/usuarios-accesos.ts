/**
 * Usuarios y accesos (fila 1.6, maqueta «Usuarios y accesos» aprobada por Adam el 16-12-2026): cada persona ve los
 * cuadros de su puesto y, encima, los accesos propios que dirección general le prende. Aquí solo se resume y se
 * traduce; quién ve qué lo sigue decidiendo la API (`visibilidad.ts`) y la matriz de su puesto.
 */
import { ACCESOS_PERSONA } from "@/lib/accesos-persona";
import { MODULES, type ModuleId } from "@/lib/access-matrix";

const CLAVES = new Set<string>(ACCESOS_PERSONA.map((a) => a.clave));

function propios(accesos?: readonly string[] | null): string[] {
  return (accesos ?? []).filter((c) => CLAVES.has(c));
}

/** «2 accesos propios», «1 acceso propio» o «Solo los de su puesto». */
export function resumenDeAccesos(accesos?: readonly string[] | null): string {
  const n = propios(accesos).length;
  if (n === 0) return "Solo los de su puesto";
  return n === 1 ? "1 acceso propio" : `${n} accesos propios`;
}

export function tieneAccesosPropios(u: { accesos?: readonly string[] | null }): boolean {
  return propios(u.accesos).length > 0;
}

export function conAccesosPropios<U extends { accesos?: readonly string[] | null }>(lista: readonly U[]): U[] {
  return lista.filter(tieneAccesosPropios);
}

/** Las tres vertientes van primero, como en su Inicio; lo demás en el orden del puesto. */
const PRIMERO: readonly string[] = ["erp-proyectos", "erp-servicios", "erp-operativo"];

export type CuadroDelPuesto = { id: string; label: string };

/**
 * Los módulos que le da su puesto (`roles/:id/nav-preview`), con el nombre que ve en su Inicio. Sin los ocultos del
 * menú y sin repetir nombre: «Clientes» o «Chat» existen en varios paneles y la persona ve uno solo.
 */
export function cuadrosDelPuesto(webModuleIds: readonly string[]): CuadroDelPuesto[] {
  const nombres = new Set<string>();
  const salida: CuadroDelPuesto[] = [];
  for (const id of webModuleIds) {
    const m = MODULES[id as ModuleId];
    if (!m || m.visible === false || nombres.has(m.label)) continue;
    nombres.add(m.label);
    salida.push({ id, label: m.label });
  }
  const orden = (id: string) => {
    const i = PRIMERO.indexOf(id);
    return i < 0 ? PRIMERO.length : i;
  };
  return salida.map((c, i) => ({ c, i })).sort((a, b) => orden(a.c.id) - orden(b.c.id) || a.i - b.i).map(({ c }) => c);
}
