/**
 * Resumen de Almacén (`GET /api/stock/resumen`): qué frena una obra, qué se movió hoy, qué herramienta anda fuera
 * y qué conteo toca. Lo que cada quien puede hacer lo dice la API en `puede`; la pantalla no lo adivina.
 */
import { pluralEmpaque } from "@/lib/empaque";
import { erpFetch } from "@/lib/erp-api";
import { formPedidoVacio, type FormPedidoCompra } from "@/lib/pedidos-compra-api";

export type PedidoDelArticulo = { folio: string; estado: "PEDIDO" | "APROBADO" | "EN_CAMINO"; el: string };

export type FilaBajoMinimo = {
  stockLevelId: number;
  productId: number;
  sku: string;
  producto: string;
  unidad: string;
  lugar: string;
  existencia: number;
  minimo: number;
  sugerido: number;
  agotado: boolean;
  pedido: PedidoDelArticulo | null;
};

export type ClaseDeMovimiento = "SALIDA" | "ENTRADA" | "REGRESO" | "TRASPASO" | "AJUSTE" | "MERMA";

export type PersonaResumen = { id: number; nombre: string; avatarUrl: string | null };

export type MovimientoDeHoy = {
  id: number;
  clase: ClaseDeMovimiento;
  producto: string;
  cantidad: number;
  unidad: string;
  destino: string | null;
  persona: PersonaResumen | null;
  hora: string;
};

export type HerramientaPrestada = {
  id: number;
  herramienta: string;
  modelo: string;
  serie: string;
  persona: PersonaResumen;
  /** Días de México, `AAAA-MM-DD`. */
  desde: string;
  vuelve: string;
  /** Días de atraso; 0 si va a tiempo. */
  tarde: number;
  para: string | null;
  fotosEntrega: string[];
  entregadaEl: string | null;
};

export type ConteoQueToca = { id: number; folio: string; almacen: string; para: string; articulos: number; empezado: boolean };

export type ResumenAlmacen = {
  hoy: string;
  articulos: number;
  bajoMinimo: FilaBajoMinimo[];
  /** Renglones de «Reabastecimiento» (solo material circulante). */
  porReponer: number;
  movimientosDeHoy: { total: number; filas: MovimientoDeHoy[] };
  /** `null` para quien no tiene herramientas en su menú. */
  herramientas: null | { total: number; prestadas: number; tarde: number; porAprobar: number; filas: HerramientaPrestada[] };
  conteo: { abiertos: number; diasDesdeElUltimo: number | null; toca: ConteoQueToca | null };
  /** `null` para quien no ve precios. */
  valor: null | { total: number; sinCosto: number };
  puede: { mover: boolean; recibirHerramientas: boolean };
};

export function leerResumenAlmacen(token: string): Promise<ResumenAlmacen> {
  return erpFetch<ResumenAlmacen>("stock/resumen", token);
}

// ── Pedir a Compras (el pedido viaja por `lib/pedidos-compra-api.ts`) ──

/** «Nombre (SKU)»: con el SKU entre paréntesis el Resumen reconoce el artículo y lo marca «Ya pedido». */
export function descripcionDePedido(f: Pick<FilaBajoMinimo, "producto" | "sku">): string {
  const cola = ` (${f.sku})`;
  return `${f.producto.slice(0, 300 - cola.length)}${cola}`;
}

/** Lo sugerido llega de la API (hasta el máximo); sin máximo, al menos lo que falta para el mínimo. */
export const cantidadPorPedir = (f: Pick<FilaBajoMinimo, "sugerido" | "minimo" | "existencia">) => Math.max(1, Math.ceil(f.sugerido || f.minimo - f.existencia));

/** Lo que la API acepta en un pedido; con más faltantes, lo demás se pide después (sigue en la lista). */
const MAX_RENGLONES = 50;

/** El formulario de «Pedir compra» ya lleno con lo que falta: solo queda revisar cantidades. */
export function formularioDeFaltantes(faltantes: readonly FilaBajoMinimo[]): FormPedidoCompra {
  const filas = faltantes.slice(0, MAX_RENGLONES);
  const [primera] = filas;
  return {
    ...formPedidoVacio(),
    para: (filas.length === 1 && primera ? `Reponer ${primera.producto}` : `Reponer ${filas.length} artículos de almacén`).slice(0, 200),
    renglones: filas.map((f) => ({ clave: f.stockLevelId, material: descripcionDePedido(f), cantidad: String(cantidadPorPedir(f)) })),
    urgente: filas.some((f) => f.agotado),
  };
}

// ── Textos ──────────────────────────────────────────────────────────

const NUMERO = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });
export const numero = (n: number) => NUMERO.format(n);

/** «2 cajas», «140 pz»: las abreviaturas (pz, m, kg) no llevan plural. */
export function conUnidad(n: number, unidad: string): string {
  return `${numero(n)} ${unidad.trim().length > 3 ? pluralEmpaque(unidad, n) : unidad}`;
}

export const ETIQUETA_MOVIMIENTO: Record<ClaseDeMovimiento, { texto: string; tono: "info" | "success" | "neutral" | "warning" }> = {
  SALIDA: { texto: "Salida", tono: "info" },
  ENTRADA: { texto: "Entrada", tono: "success" },
  REGRESO: { texto: "Regreso", tono: "neutral" },
  TRASPASO: { texto: "Traspaso", tono: "neutral" },
  AJUSTE: { texto: "Ajuste", tono: "warning" },
  MERMA: { texto: "Merma", tono: "warning" },
};

export const ETIQUETA_PEDIDO: Record<PedidoDelArticulo["estado"], string> = {
  PEDIDO: "Ya pedido",
  APROBADO: "Compra aprobada",
  EN_CAMINO: "En camino",
};

/** Rojo si ya no hay o queda menos de la mitad del mínimo; ámbar si todavía aguanta. */
export function tonoDeExistencia(f: Pick<FilaBajoMinimo, "existencia" | "minimo">): "danger" | "warning" {
  return f.minimo > 0 && f.existencia / f.minimo > 0.6 ? "warning" : "danger";
}

const enUTC = (dia: string, opciones: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-MX", { ...opciones, timeZone: "UTC" }).format(new Date(`${dia}T12:00:00Z`)).replace(/[.,]/g, "");

/** «hoy», «ayer», «mañana» o «lun 14», contra el día que dice el servidor. */
export function diaCercano(dia: string, hoy: string): string {
  const dias = Math.round((Date.parse(`${dia}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86_400_000);
  if (dias === 0) return "hoy";
  if (dias === -1) return "ayer";
  if (dias === 1) return "mañana";
  return Math.abs(dias) < 7 ? enUTC(dia, { weekday: "short", day: "numeric" }) : enUTC(dia, { day: "numeric", month: "short" });
}

/** El mismo día dentro de una frase: «hoy», «mañana» o «el mar 22». */
export function elDia(dia: string, hoy: string): string {
  const texto = diaCercano(dia, hoy);
  return /^\d|\s/.test(texto) ? `el ${texto}` : texto;
}

/** Cuándo vuelve una herramienta: «2 días tarde», «Vuelve hoy», «Vuelve jue 17». */
export function textoDeVuelta(p: Pick<HerramientaPrestada, "tarde" | "vuelve">, hoy: string): { texto: string; tono: "danger" | "info" | "neutral" } {
  if (p.tarde > 0) return { texto: p.tarde === 1 ? "1 día tarde" : `${p.tarde} días tarde`, tono: "danger" };
  const dia = diaCercano(p.vuelve, hoy);
  return { texto: `Vuelve ${dia}`, tono: dia === "hoy" ? "info" : "neutral" };
}

/** «Conteo pendiente»: a cuántos días sin contar conviene programar uno. */
export const DIAS_SIN_CONTAR = 30;
