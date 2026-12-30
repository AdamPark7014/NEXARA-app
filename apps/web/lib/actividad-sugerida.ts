import type { ActividadSolicitable } from "@/lib/almacen-api";

/** La que se pone al abrir un formulario. Con dos a la vez, ninguna: la elige la persona. */
export function actividadSugerida(mias: ActividadSolicitable[]): ActividadSolicitable | null {
  const corriendo = mias.filter((a) => a.enCurso);
  return mias.find((a) => a.sugerida) ?? (corriendo.length === 1 ? corriendo[0] : null);
}
