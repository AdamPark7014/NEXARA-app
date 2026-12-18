export type VistaPizarra = "mias" | "equipo" | "asignadas" | "revision" | "solicitudes" | "terminadas";

/**
 * Pestañas de Actividades según quién mira. Christian solo asigna y revisa: ve el tablero, lo que repartió y lo que
 * espera su revisión. Tere (externa, «supervisor fantasma», 18-12-2026) igual: no lleva actividades propias, así que
 * nunca abre en «Mías» ni ve «Auto-asignarme». Encargados con gente, además lo suyo.
 */
export function pestanasDePizarra(q: {
  isCeo: boolean;
  sinActividades: boolean;
  tieneEquipo: boolean;
  revisaAlgo: boolean;
}): VistaPizarra[] {
  if (q.isCeo || (q.sinActividades && q.tieneEquipo)) return ["equipo", "revision", "terminadas", "asignadas", "solicitudes"];
  if (q.tieneEquipo) return ["mias", "equipo", "revision", "terminadas", "asignadas", "solicitudes"];
  return q.revisaAlgo ? ["mias", "revision", "solicitudes"] : ["mias", "solicitudes"];
}
