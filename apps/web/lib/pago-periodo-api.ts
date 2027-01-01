/**
 * Pagar la nómina de cuándo a cuándo (24-12-2026). Los importes los calcula el API; aquí se eligen las fechas, se muestra la
 * cuenta y se manda lo que dirección decidió.
 */
import { buildApiUrl } from "@/lib/api-base";
import { financeFetch } from "@/lib/finance-api";
import { hoyMx, lunesDe, minutosAHorasTexto, sumarDias } from "@/lib/horarios-api";
import { sumarMeses } from "@/lib/ausencias-api";
import { formatoMonedaMx } from "@/lib/nomina-pago-api";
import type { EstadoRecibo } from "@/lib/recibos-nomina";
import { withTenantHeaders } from "@/lib/tenant";

const BASE = "employee-payments/periodos";

export type FormaPagoPeriodo = "transferencia" | "deposito" | "efectivo";
export type Rango = { desde: string; hasta: string };
export type TipoPeriodo = "semana" | "quincena" | "mes" | "fechas";

export type Asistencia = {
  diasEsperados: number;
  diasTrabajados: number;
  faltasInjustificadas: number;
  faltasJustificadas: number;
  vacaciones: number;
  permisos: number;
  retardos: number;
  minutosTarde: number;
  salidasAntes: number;
  minutosAntes: number;
  minutosEsperados: number;
  /** Festivos que trabajó y se pagan aparte; las semanas cerradas antes no lo traen. */
  festivosTrabajados?: number;
  minutosTrabajados: number;
  minutosPermiso: number;
  minutosFaltantes: number;
  minutosExtraAprobados: number;
  minutosExtraPendientes: number;
};

export type PagoHecho = Rango & {
  id: number;
  userId: number;
  titulo: string;
  total: number;
  forma: string;
  fecha: string;
  conComprobante: boolean;
  pagadoPor: string | null;
  recibo: { id: number; folio: string; estado: EstadoRecibo } | null;
};

export type YaPagado = Rango & { tipo: "periodo" | "semana" | "lista"; id: number; texto: string };

export type FilaPeriodo = {
  userId: number;
  nombre: string;
  puesto: string | null;
  area: string | null;
  avatarUrl: string | null;
  total: number;
  sinSueldo: boolean;
  asistencia: Asistencia | null;
  /** Cuántos descuentos (faltas, permisos sin goce) se pueden aplicar al pagar. */
  sugeridos: number;
  pagado: YaPagado | null;
  pago: PagoHecho | null;
};

export type EquipoPeriodo = Rango & {
  titulo: string;
  hoy: string;
  filas: FilaPeriodo[];
  totales: { porPagar: number; personas: number; pagado: number; pagadas: number };
};

export type PersonaPeriodo = Rango & {
  userId: number;
  nombre: string;
  puesto: string | null;
  titulo: string;
  renglones: Array<{ concepto: string; detalle: string | null; importe: number }>;
  total: number;
  asistencia: Asistencia | null;
  sugeridos: Array<{ fecha: string; concepto: string; monto: number }>;
  dias: Array<{ fecha: string; lugar: string | null; entrada: string | null; salida: string | null; horas: number; festivo: string | null }>;
  avisos: string[];
  pagado: YaPagado | null;
  historial: PagoHecho[];
};

export const equipoPeriodo = (token: string, r: Rango): Promise<EquipoPeriodo> => financeFetch(`${BASE}?${new URLSearchParams({ desde: r.desde, hasta: r.hasta })}`, token);

export const personaPeriodo = (token: string, userId: number, r: Rango): Promise<PersonaPeriodo> =>
  financeFetch(`${BASE}/persona?${new URLSearchParams({ userId: String(userId), desde: r.desde, hasta: r.hasta })}`, token);

export function pagarPeriodo(
  token: string,
  b: Rango & { userId: number; forma: FormaPagoPeriodo; fecha: string; total: number; descontar: string[]; ajuste: { monto: number; motivo: string } | null },
  comprobante: File | null,
): Promise<{ ok: boolean; id: number; reciboId: number | null; aviso: string | null }> {
  const form = new FormData();
  form.append("userId", String(b.userId));
  form.append("desde", b.desde);
  form.append("hasta", b.hasta);
  form.append("forma", b.forma);
  form.append("fecha", b.fecha);
  form.append("total", b.total.toFixed(2));
  form.append("descontar", b.descontar.join(","));
  if (b.ajuste) {
    form.append("ajusteMonto", String(b.ajuste.monto));
    form.append("ajusteMotivo", b.ajuste.motivo);
  }
  if (comprobante) form.append("comprobante", comprobante);
  return financeFetch(BASE, token, { method: "POST", body: form });
}

export const anularPeriodo = (token: string, id: number, motivo: string) => financeFetch(`${BASE}/${id}/anular`, token, { method: "POST", body: JSON.stringify({ motivo }) });

export const emitirReciboPeriodo = (token: string, id: number): Promise<{ id: number; folio: string }> => financeFetch(`${BASE}/${id}/recibo`, token, { method: "POST", body: "{}" });

/** El comprobante va con sesión: no tiene liga pública. */
export async function abrirComprobantePeriodo(token: string, id: number): Promise<void> {
  const res = await fetch(buildApiUrl(`${BASE}/${id}/comprobante`), { headers: withTenantHeaders({ Authorization: `Bearer ${token}` }) as Record<string, string> });
  if (!res.ok) throw new Error("No se pudo abrir el comprobante.");
  const url = URL.createObjectURL(await res.blob());
  window.open(url, "_blank", "noopener");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ─────────────────────────────────────────────────────────────── fechas

const finDeMes = (mes: string) => sumarDias(`${sumarMeses(mes, 1)}-01`, -1);

/** La semana (lunes a domingo), la quincena (1 al 15, 16 al fin) o el mes que contiene ese día. */
export function rangoDe(tipo: Exclude<TipoPeriodo, "fechas">, dia: string = hoyMx()): Rango {
  if (tipo === "semana") return { desde: lunesDe(dia), hasta: sumarDias(lunesDe(dia), 6) };
  const mes = dia.slice(0, 7);
  if (tipo === "mes") return { desde: `${mes}-01`, hasta: finDeMes(mes) };
  return Number(dia.slice(8)) <= 15 ? { desde: `${mes}-01`, hasta: `${mes}-15` } : { desde: `${mes}-16`, hasta: finDeMes(mes) };
}

/** El periodo de al lado, del mismo tamaño. */
export function mover(tipo: TipoPeriodo, r: Rango, hacia: -1 | 1): Rango {
  if (tipo !== "fechas") return rangoDe(tipo, hacia < 0 ? sumarDias(r.desde, -1) : sumarDias(r.hasta, 1));
  const n = diasEntre(r).length * hacia;
  return { desde: sumarDias(r.desde, n), hasta: sumarDias(r.hasta, n) };
}

/** De un periodo pagado a medias, los días que faltan (el tramo de después; si no hay, el de antes). */
export function loQueFalta(r: Rango, pagado: Rango | null): Rango | null {
  if (!pagado) return null;
  if (pagado.hasta < r.hasta) return { desde: sumarDias(pagado.hasta, 1), hasta: r.hasta };
  if (pagado.desde > r.desde) return { desde: r.desde, hasta: sumarDias(pagado.desde, -1) };
  return null;
}

export function diasEntre(r: Rango): string[] {
  const out: string[] = [];
  for (let f = r.desde; f <= r.hasta && out.length < 400; f = sumarDias(f, 1)) out.push(f);
  return out;
}

/** Tocar el calendario: el primer toque empieza el rango y el segundo lo cierra (en cualquier orden). */
export function tocarRango(actual: { desde: string; hasta: string | null }, dia: string): { desde: string; hasta: string | null } {
  if (actual.hasta) return { desde: dia, hasta: null };
  return dia < actual.desde ? { desde: dia, hasta: actual.desde } : { desde: actual.desde, hasta: dia };
}

// ─────────────────────────────────────────────────────────────── palabras

const veces = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** «9 de 11 días · 2 faltas · 2 retardos»: solo lo que hay. */
export function asistenciaCorta(a: Asistencia | null): string {
  if (!a) return "Sin asistencia";
  if (!a.diasEsperados && !a.diasTrabajados) return "Sin días por checar";
  return [
    `${a.diasTrabajados} de ${a.diasEsperados} días`,
    a.faltasInjustificadas ? veces(a.faltasInjustificadas, "falta", "faltas") : null,
    a.faltasJustificadas ? veces(a.faltasJustificadas, "justificada", "justificadas") : null,
    a.vacaciones ? `${a.vacaciones} de vacaciones` : null,
    a.festivosTrabajados ? veces(a.festivosTrabajados, "festivo trabajado", "festivos trabajados") : null,
    a.retardos ? veces(a.retardos, "retardo", "retardos") : null,
    a.minutosExtraAprobados ? `${minutosAHorasTexto(a.minutosExtraAprobados)} extra`.replace(/ /g, "\u00a0") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Los ocho datos de asistencia que también lleva el recibo. */
export function asistenciaEnDatos(a: Asistencia): Array<{ nombre: string; valor: string }> {
  return [
    { nombre: "Días trabajados", valor: `${a.diasTrabajados} de ${a.diasEsperados}` },
    { nombre: "Faltas sin justificar", valor: String(a.faltasInjustificadas) },
    { nombre: "Faltas justificadas", valor: String(a.faltasJustificadas) },
    { nombre: "Vacaciones y permisos", valor: String(a.vacaciones + a.permisos) },
    { nombre: "Horas trabajadas", valor: a.minutosTrabajados || a.minutosEsperados ? `${minutosAHorasTexto(a.minutosTrabajados)} de ${minutosAHorasTexto(a.minutosEsperados)}` : "Ninguna" },
    { nombre: "Horas extra pagadas", valor: a.minutosExtraAprobados ? minutosAHorasTexto(a.minutosExtraAprobados) : "Ninguna" },
    { nombre: "Llegó tarde", valor: a.retardos ? `${veces(a.retardos, "vez", "veces")}, ${minutosAHorasTexto(a.minutosTarde)}` : "Nunca" },
    { nombre: "Salió antes sin permiso", valor: a.salidasAntes ? `${veces(a.salidasAntes, "vez", "veces")}, ${minutosAHorasTexto(a.minutosAntes)}` : "Nunca" },
  ];
}

/** El total con los descuentos y el ajuste que se van eligiendo; el API lo vuelve a sumar y avisa si no cuadra. */
export function totalElegido(p: Pick<PersonaPeriodo, "total" | "sugeridos">, descontar: readonly string[], ajuste: number): number {
  const menos = p.sugeridos.filter((x) => descontar.includes(x.fecha)).reduce((n, x) => n + Math.round(x.monto * 100), 0);
  return (Math.round(p.total * 100) - menos + Math.round(ajuste * 100)) / 100;
}

/** Qué falta para poder pagar, en una frase, o null si ya está. */
export function faltaParaPagar(e: { total: number; forma: FormaPagoPeriodo; conComprobante: boolean; fecha: string; hoy: string; ajuste: { monto: number | null; motivo: string } | null }): string | null {
  if (e.ajuste) {
    if (!e.ajuste.monto) return "Escribe cuánto sumar o restar en el ajuste.";
    if (e.ajuste.motivo.trim().length < 5) return "Escribe el motivo del ajuste (al menos 5 letras).";
  }
  if (e.total <= 0) return `No hay nada que pagar: el total queda en ${formatoMonedaMx(e.total)}.`;
  if (!e.fecha || e.fecha > e.hoy) return "La fecha del pago no puede ser futura.";
  if (e.forma !== "efectivo" && !e.conComprobante) return "Adjunta el comprobante de la transferencia o del depósito.";
  return null;
}
