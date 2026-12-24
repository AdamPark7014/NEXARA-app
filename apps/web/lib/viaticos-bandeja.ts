/**
 * Cifras y filtros de la bandeja de Viáticos y gastos (maqueta aprobada, tanda 4): lo que espera tu
 * visto bueno, lo que falta comprobar, lo comprobado en el mes y los pasajes de traslados de hoy
 * (los apunta solo `ViaticosService.registrarPasajeDeTraslado`: categoría TRANSPORTE y motivo
 * «Pasaje de …»).
 *
 * «Te toca» es lo que la API dice que quien mira puede firmar ahora (`puedeDecidir`): primero el project manager y
 * después dirección. Sin ese dato (API vieja), lo «Pendiente» para quien puede aprobar.
 */
export type ViaticoBandeja = {
  id: number;
  estatus?: string;
  montoSolicitado?: number | string | null;
  montoComprobado?: number | string | null;
  comprobante?: string | null;
  ticketEvidenciaUrl?: string | null;
  categoria?: string | null;
  motivo?: string | null;
  fechaSolicitud?: string | null;
  puedeDecidir?: { aprobar: boolean; espera?: string } | null;
  liquidacion?: LiquidacionDeBandeja | null;
};

type LiquidacionDeBandeja = {
  comprobacion?: "FALTA" | "EN_REVISION" | "COMPLETA";
  faltaComprobar?: number;
  desglose?: string;
  ticketsEnRevision?: number;
  ticketsSinConfirmar?: number;
};

export type FiltroRapido = "todas" | "te_tocan" | "por_revisar" | "falta_comprobar" | "comprobadas";

/**
 * En qué va la comprobación. Lo dicen los tickets (`liquidacion.comprobacion`); la foto suelta del viático solo cuenta para
 * los de antes. Mirar solo esa foto dejaba «Falta comprobar» aunque los tickets ya estuvieran aprobados (22-12-2026).
 */
export function comprobacionDe(v: {
  comprobante?: string | null;
  ticketEvidenciaUrl?: string | null;
  liquidacion?: LiquidacionDeBandeja | null;
}): "FALTA" | "EN_REVISION" | "COMPLETA" {
  const c = v.liquidacion?.comprobacion;
  if (c === "COMPLETA" || c === "EN_REVISION") return c;
  return v.comprobante || v.ticketEvidenciaUrl ? "COMPLETA" : "FALTA";
}

/** Tickets subidos que esperan que administración los apruebe o rechace, incluidos los que repiten importe. */
export function ticketsPorRevisar(v: { liquidacion?: LiquidacionDeBandeja | null }): number {
  return (v.liquidacion?.ticketsEnRevision ?? 0) + (v.liquidacion?.ticketsSinConfirmar ?? 0);
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const diaMexico = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" });

function num(x: number | string | null | undefined): number {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
}

function dia(valor?: string | null): string | null {
  if (!valor) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : diaMexico.format(d);
}

export function esPasajeDeTraslado(v: ViaticoBandeja): boolean {
  return v.categoria === "TRANSPORTE" && /^pasaje de /i.test(v.motivo ?? "");
}

export function filtroRapido(v: ViaticoBandeja, filtro: FiltroRapido, opciones: { puedeAprobar: boolean }): boolean {
  switch (filtro) {
    case "te_tocan":
      return v.estatus === "Pendiente" && (v.puedeDecidir?.aprobar ?? opciones.puedeAprobar);
    case "por_revisar":
      return (v.estatus === "Aprobado" || v.estatus === "Pagado") && ticketsPorRevisar(v) > 0;
    case "falta_comprobar":
      return (v.estatus === "Aprobado" || v.estatus === "Pagado") && comprobacionDe(v) === "FALTA";
    case "comprobadas":
      return v.estatus !== "Rechazado" && comprobacionDe(v) === "COMPLETA";
    default:
      return true;
  }
}

export function cifrasDeViaticos(lista: readonly ViaticoBandeja[], opciones: { puedeAprobar: boolean; ahora?: Date }) {
  const ahora = opciones.ahora ?? new Date();
  const hoy = diaMexico.format(ahora);
  const mes = hoy.slice(0, 7);
  const esperan = lista.filter((v) => filtroRapido(v, "te_tocan", opciones)).length;
  const porComprobar = lista
    .filter((v) => filtroRapido(v, "falta_comprobar", opciones))
    .reduce((n, v) => n + (v.liquidacion?.faltaComprobar ?? num(v.montoSolicitado)), 0);
  // La API no manda la fecha de comprobación: el mes se lee de la fecha de la solicitud.
  const comprobadoMes = lista
    .filter((v) => filtroRapido(v, "comprobadas", opciones) && (dia(v.fechaSolicitud) ?? "").startsWith(mes))
    .reduce((n, v) => n + (num(v.montoComprobado) || num(v.montoSolicitado)), 0);
  const pasajes = lista.filter((v) => esPasajeDeTraslado(v) && v.estatus !== "Rechazado" && dia(v.fechaSolicitud) === hoy);
  return {
    esperan,
    porComprobar,
    comprobadoMes,
    mes: MESES[Number(mes.slice(5, 7)) - 1] ?? "",
    pasajesHoy: Math.round(pasajes.reduce((n, v) => n + num(v.montoSolicitado), 0) * 100) / 100,
    trasladosHoy: pasajes.length,
  };
}
