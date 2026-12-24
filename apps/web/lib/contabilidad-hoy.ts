/**
 * NEXARA · Portada de Contabilidad: contrato con `GET accounting/workspace/mesa/hoy`, los periodos que se eligen en
 * ella y las dos formas de deshacer un registro hecho por error. Lo urgente y los atajos los arma el servidor.
 */
import { erpFetch } from "@/lib/erp-api";
import { canUsarMesaContable } from "@/lib/mesa-por-correo";
import { MENOS, dinero, dineroCorto } from "@/lib/mesa-contable";
import { PERMISSIONS, hasAnyPermission, type UserPermissions } from "@/lib/permissions";

export type Montos = { total: number; otras: Array<{ moneda: string; total: number }> };
export type TipoPendiente = "COBRO" | "PAGO" | "NOMINA" | "TIMBRE" | "FACTURAR" | "BANCO" | "CIERRE";
export type PendienteHoy = {
  clave: string;
  tipo: TipoPendiente;
  titulo: string;
  detalle: string;
  importe: number | null;
  moneda: string;
  accion: string;
  href: string;
  urgente: boolean;
};
export type AtajoHoy = { clave: "cobrar" | "pagar" | "banco" | "facturas" | "polizas" | "cierre"; titulo: string; detalle: string; href: string };
export type HoyContable = {
  hoy: string;
  periodo: Rango;
  cifras: {
    banco: (Montos & { cuentas: number }) | null;
    meDeben: Montos & { facturas: number; vencido: number };
    deboPagar: Montos & { facturas: number; vencido: number };
    nomina: { borradores: number; importe: number } | null;
    porFacturar: number;
    borradores: number;
  };
  pendientes: PendienteHoy[];
  atajos: AtajoHoy[];
  mes: {
    entro: number;
    salio: number;
    quedo: number;
    desglose: Array<{ clave: string; etiqueta: string; importe: number }>;
    /** Hay pagos al personal que esta persona no ve: la suma no los trae. */
    sinNomina: boolean;
  };
  arranque: { cuentas: boolean; periodo: boolean; banco: boolean };
  acceso: { facturar: boolean; verBanco: boolean; cuadrar: boolean; cerrar: boolean; nomina: boolean };
};

export type Rango = { from: string; to: string };

export const cargarHoy = (token: string, rango: Rango | null) =>
  erpFetch<HoyContable>(`accounting/workspace/mesa/hoy${rango ? `?${new URLSearchParams(rango)}` : ""}`, token);

/* ── Periodos ───────────────────────────────────────────────────────────── */

export type Preset = "mes" | "anterior" | "anio";
export const PRESETS: Array<{ id: Preset; nombre: string }> = [
  { id: "mes", nombre: "Este mes" },
  { id: "anterior", nombre: "El mes pasado" },
  { id: "anio", nombre: "Este año" },
];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ES_DIA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const dos = (n: number) => String(n).padStart(2, "0");
const finDeMes = (a: number, m: number) => `${a}-${dos(m)}-${dos(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;

export function rangoDe(preset: Preset, hoy: string): Rango {
  const [a, m] = hoy.split("-").map(Number);
  if (preset === "anio") return { from: `${a}-01-01`, to: hoy };
  if (preset === "mes") return { from: `${hoy.slice(0, 7)}-01`, to: hoy };
  const [pa, pm] = m === 1 ? [a - 1, 12] : [a, m - 1];
  return { from: `${pa}-${dos(pm)}-01`, to: finDeMes(pa, pm) };
}

/** Lo que hay que corregir en un rango escrito a mano, o `null` si está bien. */
export function errorDelRango(r: Rango): { campo: "from" | "to"; mensaje: string } | null {
  if (!ES_DIA.test(r.from)) return { campo: "from", mensaje: "Elige el día en que empieza." };
  if (!ES_DIA.test(r.to)) return { campo: "to", mensaje: "Elige el día en que termina." };
  if (r.from > r.to) return { campo: "to", mensaje: "La fecha final va antes que la inicial. Ponla el mismo día o después." };
  return null;
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const diaCorto = (d: string, conAnio: boolean) => `${Number(d.slice(8))} ${MESES[Number(d.slice(5, 7)) - 1].slice(0, 3)}${conAnio ? ` ${d.slice(0, 4)}` : ""}`;

/** «Diciembre», «2026» o «Del 3 al 10 dic», y si todavía le falta correr. */
export function nombreDelRango(r: Rango, hoy: string): { nombre: string; enCurso: boolean } {
  const [a, m] = r.from.split("-").map(Number);
  const otroAnio = r.from.slice(0, 4) !== hoy.slice(0, 4);
  if (r.from.endsWith("-01") && r.from.slice(0, 7) === r.to.slice(0, 7)) {
    const enCurso = r.to === hoy && r.to !== finDeMes(a, m);
    if (enCurso || r.to === finDeMes(a, m)) return { nombre: `${mayuscula(MESES[m - 1])}${otroAnio ? ` de ${a}` : ""}`, enCurso };
  }
  if (r.from === `${a}-01-01` && (r.to === hoy || r.to === `${a}-12-31`) && r.to.startsWith(String(a)))
    return { nombre: String(a), enCurso: r.to === hoy && r.to !== `${a}-12-31` };
  if (r.from === r.to) return { nombre: `El ${diaCorto(r.from, otroAnio)}`, enCurso: false };
  const mismoMes = r.from.slice(0, 7) === r.to.slice(0, 7);
  const cruzaAnio = r.from.slice(0, 4) !== r.to.slice(0, 4);
  return { nombre: `Del ${mismoMes ? Number(r.from.slice(8)) : diaCorto(r.from, cruzaAnio)} al ${diaCorto(r.to, cruzaAnio || otroAnio)}`, enCurso: false };
}

/* ── Dinero ─────────────────────────────────────────────────────────────── */

/** Cifra de tarjeta: «$612,400» y, desde el millón, «$1.28 M». */
export function dineroDeTarjeta(n: number): string {
  if (Math.abs(n) < 1_000_000) return dineroCorto(n);
  const millones = (Math.abs(n) / 1_000_000).toLocaleString("es-MX", { maximumFractionDigits: Math.abs(n) < 10_000_000 ? 2 : 1 });
  return `${n < 0 ? MENOS : ""}$${millones} M`;
}

/** «$5,000» en pesos y «US$5,000» o «EUR 5,000» en otra moneda: nunca se suman. */
export function importeEn(n: number, moneda: string): string {
  const conCentavos = Math.abs(n - Math.round(n)) >= 0.005;
  if (moneda === "MXN") return conCentavos ? dinero(n) : dineroCorto(n);
  return `${moneda === "USD" ? "US$" : `${moneda} `}${n.toLocaleString("es-MX", { minimumFractionDigits: conCentavos ? 2 : 0, maximumFractionDigits: conCentavos ? 2 : 0 })}`;
}

export const otrasMonedas = (m: Montos): string | null => (m.otras.length ? `y ${m.otras.map((o) => importeEn(o.total, o.moneda)).join(" y ")}` : null);

/* ── Deshacer ───────────────────────────────────────────────────────────── */

export type PagoDeshecho = { pagoId: number; facturaId: number; folio: string; importe: number; esCobro: boolean };

export const deshacerPago = (token: string, pagoId: number, motivo?: string) =>
  erpFetch<PagoDeshecho>(`accounting/invoices/payments/${pagoId}/deshacer`, token, {
    method: "POST",
    body: JSON.stringify(motivo?.trim() ? { motivo: motivo.trim() } : {}),
  });

export const quitarCuadre = (token: string, movimientoId: number) =>
  erpFetch<{ movimientoId: number; pago: { folio: string; importe: number; esCobro: boolean } | null }>(
    `accounting/workspace/conciliacion/${movimientoId}/deshacer`,
    token,
    { method: "POST" },
  );

type Persona = (UserPermissions & { email?: string | null }) | null | undefined;
/** Los mismos permisos que piden las rutas que escriben; la Mesa concedida por correo los trae todos. */
export const puedeRegistrarPagos = (u: Persona) => canUsarMesaContable(u?.email) || hasAnyPermission(u, [PERMISSIONS.INVOICING_MANAGE]);
export const puedeCerrarPeriodo = (u: Persona) => canUsarMesaContable(u?.email) || hasAnyPermission(u, [PERMISSIONS.ACCOUNTING_CLOSE_PERIOD]);
export const puedeCuadrarBanco = (u: Persona) => canUsarMesaContable(u?.email) || hasAnyPermission(u, [PERMISSIONS.BANKING_RECONCILE]);
