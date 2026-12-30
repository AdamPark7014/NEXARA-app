/**
 * Renglón 3.1 (Adam, 14-12-2026): «Flujo: lead → levantamiento → cotización → aprobación → planos → cronología → cierre →
 * proyectos anteriores». La API lo deduce (`GET proyectos/:id/expediente` → `flujo`); aquí se vuelve los pasos de la
 * cabecera del proyecto, con los nombres de la maqueta aprobada el 16-12 («Del lead a proyectos anteriores»).
 */
import type { RecordStep } from "@/components/base";
import type { FlujoProyecto, PasoFlujoProyecto } from "@/lib/proyectos-api";

const NOMBRE: Record<PasoFlujoProyecto["clave"], string> = {
  prospecto: "Lead",
  levantamiento: "Levantamiento",
  cotizacion: "Cotización",
  aprobacion: "Aprobación",
  planos: "Planos",
  cronologia: "Cronología",
  cierre: "Cierre",
};

function pista(p: PasoFlujoProyecto): string | undefined {
  if (p.estado === "saltado") return "Sin registro";
  if (p.estado === "no_aplica") return p.clave === "prospecto" ? "Directo, sin lead" : "No aplica";
  return p.detalle || undefined;
}

/** `sinArrancar`: el proyecto sigue planeado. El cierre todavía no «toca»: pintado como el paso de hoy contradecía al estado. */
export function pasosDelFlujo(flujo: FlujoProyecto, sinArrancar = false): RecordStep[] | undefined {
  if (flujo.cancelado) return undefined;
  const pasos: RecordStep[] = flujo.pasos.map((p) => ({
    id: `flujo-${p.clave}`,
    label: NOMBRE[p.clave] ?? p.titulo,
    hint: pista(p),
    state: p.estado === "hecho" || p.estado === "no_aplica" ? "done" : p.estado === "actual" && !(sinArrancar && p.clave === "cierre") ? "current" : "pending",
  }));
  pasos.push({ id: "flujo-anteriores", label: "Anteriores", hint: flujo.anterior ? "Ya está aquí" : "Al cerrar", state: flujo.anterior ? "done" : "pending" });
  return pasos;
}
