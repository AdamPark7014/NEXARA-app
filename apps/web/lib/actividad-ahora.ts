import type { MyActivityItem } from "@/lib/my-activities-api";
import { formatoMinutos, textoChipSemaforo } from "@/lib/actividad-tiempos";

export const devuelta = (a: Pick<MyActivityItem, "estatus">) => (a.estatus ?? "").toLowerCase().includes("rechazada");
/** Ya mandó toda su evidencia y espera a su jefe: no le queda nada por hacer (si se la devuelven, vuelve a la cola). */
export const yaEnviada = (a: Pick<MyActivityItem, "estatus" | "evidenceStatus">) => a.evidenceStatus === "COMPLETED" && !devuelta(a);

/** La cola con lo que sí falta primero y lo ya enviado al final, sin cambiar el orden de cada grupo. */
export const enviadasAlFinal = (lista: readonly MyActivityItem[]) => [...lista.filter((a) => !yaEnviada(a)), ...lista.filter(yaEnviada)];

/**
 * Tarjeta «Ahora» de Mis actividades (maqueta v4, Adam 21-12-2026 «Exacto de eso hablo»):
 * la actividad cuyo reloj corre; si ninguna corre, la que quedó en pausa. Sin ninguna, nada.
 * Misma regla que las apps (ActividadesPremiumReglas.lineaAhora en iOS y Android).
 */
export function actividadAhora(open: MyActivityItem[]): MyActivityItem | null {
  return open.find((a) => a.enCurso) ?? open.find((a) => a.enPausa) ?? null;
}

/** Minutos de la sesión abierta; null si no hay hora de inicio válida. */
export function minutosEnCurso(a: MyActivityItem, ahoraMs: number): number | null {
  if (!a.enCurso || !a.sesionAbiertaDesde) return null;
  const desde = Date.parse(a.sesionAbiertaDesde);
  if (!Number.isFinite(desde)) return null;
  return Math.max(0, Math.floor((ahoraMs - desde) / 60000));
}

/** «Ahora · 37 min · en tiempo» / «En pausa · atrasada · 20 min». */
export function lineaAhora(a: MyActivityItem, ahoraMs: number): string {
  const partes: string[] = [a.enPausa && !a.enCurso ? "En pausa" : "Ahora"];
  const min = minutosEnCurso(a, ahoraMs);
  const t = min != null ? formatoMinutos(min) : null;
  if (t) partes.push(t);
  if (a.semaforo) {
    const luz = textoChipSemaforo(a.semaforo, a.minutosAtraso, a.minutosParaVencer, a.motivoSemaforo);
    partes.push(luz.charAt(0).toLowerCase() + luz.slice(1));
  }
  return partes.join(" · ");
}

/** «Cliente · AN-120»; sin cliente ni proyecto, solo el folio. */
export function subtituloAhora(a: MyActivityItem): string {
  const lugar = a.cliente || a.proyecto;
  return lugar ? `${lugar} · ${a.anNumber}` : a.anNumber;
}
