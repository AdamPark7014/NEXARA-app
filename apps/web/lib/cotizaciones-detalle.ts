/**
 * Cotizaciones · reglas de presentación del detalle (dirección visual v2, 04-12-2026).
 *
 * Etapas, acciones del flujo según el estado, indicadores y partidas, todo a partir de lo que ya devuelve
 * `GET cotizaciones/core/:id` y `costos-de-hoy`. Nada de aquí inventa un dato: lo que la API no trae
 * (cliente al corriente, meta de margen de la empresa, historial por partida) simplemente no se pinta.
 * Módulo puro para poder probarlo.
 */
import type { CostoDeHoy, CotizacionDetalle, HiloNegocio, PartidaCotizacion } from "./cotizaciones-api";
import { brutoDeLinea, importeDeLinea, porcentajeMargen } from "./cotizacion-documento";
import { margenModoGuardado, type MargenModo } from "./cotizacion-valores";

/* ─── Etapas ───────────────────────────────────────────────────────────── */

export type EstadoDeEtapa = "hecha" | "actual" | "pendiente" | "mala";
export type Etapa = { id: string; label: string; estado: EstadoDeEtapa };

/**
 * Las etapas reales del flujo de hoy, en píldoras: Borrador › Enviada › Ganada › Proyecto › Facturada.
 * Una perdida o vencida se queda en tres (no tiene proyecto ni factura) y la última se pinta en rojo/ámbar.
 */
export function etapasDe(d: Pick<CotizacionDetalle, "estado" | "sentAt" | "hilo">): Etapa[] {
  const { estado } = d;
  const salio = Boolean(d.sentAt);
  const borrador: Etapa = { id: "borrador", label: "Borrador", estado: estado === "BORRADOR" ? "actual" : "hecha" };
  const enviada: Etapa = {
    id: "enviada",
    label: "Enviada",
    estado: estado === "ENVIADA" ? "actual" : estado === "BORRADOR" ? "pendiente" : salio ? "hecha" : "pendiente",
  };

  if (estado === "RECHAZADA") return [borrador, enviada, { id: "final", label: salio ? "Perdida" : "Descartada", estado: "mala" }];
  if (estado === "VENCIDA") return [borrador, enviada, { id: "final", label: "Vencida", estado: "mala" }];

  const ganada = estado === "APROBADA";
  const proyecto = d.hilo?.proyecto ?? null;
  const facturada = d.hilo?.factura?.estado === "FACTURADA";
  const etapas: Etapa[] = [
    borrador,
    enviada,
    { id: "ganada", label: "Ganada", estado: ganada ? "hecha" : "pendiente" },
    { id: "proyecto", label: "Proyecto", estado: proyecto ? (proyecto.status === "COMPLETED" ? "hecha" : "actual") : "pendiente" },
    { id: "factura", label: "Facturada", estado: facturada ? "hecha" : "pendiente" },
  ];
  // Un solo paso «en curso»: el primero que falta (si nadie lo marcó ya).
  if (!etapas.some((e) => e.estado === "actual")) {
    const primera = etapas.findIndex((e) => e.estado === "pendiente");
    if (primera >= 0) etapas[primera] = { ...etapas[primera]!, estado: "actual" };
  }
  return etapas;
}

/**
 * Los pasos del panel de la lista: Borrador › Aprobación › Enviada › Ganada. «Aprobación» solo sale si esta la necesita
 * (margen debajo del mínimo o monto sobre el tope); el proyecto y la factura se siguen en la ficha.
 */
export function pasosDelPanel(d: Pick<CotizacionDetalle, "estado" | "sentAt" | "hilo" | "autorizacion">): Etapa[] {
  const [borrador, enviada, final] = etapasDe(d);
  const firma = d.autorizacion?.motivo ? d.autorizacion.estado : null;
  if (!firma) return [borrador!, enviada!, final!];
  return [
    { ...borrador!, estado: firma === "por_pedir" ? "actual" : "hecha" },
    { id: "aprobacion", label: "Aprobación", estado: firma === "pendiente" ? "actual" : firma === "autorizada" ? "hecha" : "pendiente" },
    // Ya firmada, lo que sigue es mandarla.
    { ...enviada!, estado: firma === "autorizada" ? "actual" : enviada!.estado },
    final!,
  ];
}

/** Lo que dice el botón grande del panel. `esperar` no se puede tocar: la tiene dirección. */
export type AccionDePanel = "pedir-aprobacion" | "esperar" | AccionDeDetalle;

export function accionDelPanel(d: Pick<CotizacionDetalle, "estado" | "bloqueada" | "hilo" | "autorizacion" | "margenReservado">, faltas: readonly string[]): AccionDePanel {
  if (d.estado === "BORRADOR") {
    if (faltas.length) return d.margenReservado ? "pdf" : "editar";
    if (d.autorizacion?.motivo && d.autorizacion.estado === "por_pedir") return "pedir-aprobacion";
    if (d.autorizacion?.motivo && d.autorizacion.estado === "pendiente") return "esperar";
    return "enviar";
  }
  if (d.estado === "APROBADA" && !d.hilo?.proyecto) return "ganada";
  return planDeAcciones(d, false).principal;
}

/** El renglón que explica por qué el botón es ese. `null` si no hay nada que explicar. */
export function porQueEsaAccion(d: Pick<CotizacionDetalle, "estado" | "autorizacion" | "margen">, faltas: readonly string[]): string | null {
  if (d.estado !== "BORRADOR") return null;
  if (faltas.length) return `Para enviarla falta ${faltas.join(" y ")}.`;
  const { motivo, estado } = d.autorizacion ?? { motivo: null, estado: null };
  if (!motivo) return null;
  if (estado === "autorizada") return "Dirección ya la autorizó: se puede enviar.";
  if (estado === "pendiente") return "Ya la tiene dirección. Te avisamos cuando conteste.";
  return motivo === "margen"
    ? `Con margen debajo de ${d.margen?.minimo ?? 10} %, la autoriza dirección antes de enviarse.`
    : "Por su monto, la autoriza dirección antes de enviarse.";
}

/* ─── Acciones del flujo ───────────────────────────────────────────────── */

export type AccionDeDetalle =
  | "enviar"
  | "editar"
  | "pdf"
  | "pdf-interno"
  | "retomar"
  | "revision"
  | "pasar"
  | "revisar"
  | "descartar"
  | "ganada"
  | "perdida"
  | "proyecto"
  | "editor";

export type PlanDeAcciones = {
  /** La siguiente acción lógica: un solo primario. */
  principal: AccionDeDetalle;
  secundarias: AccionDeDetalle[];
  /** Lo que va en el menú «⋯». */
  menu: AccionDeDetalle[];
};

/**
 * Qué se puede hacer con la cotización según su estado. Son las mismas funciones del editor y de su
 * seguimiento: enviar, PDF, retomar o crear revisión, pasar a un compañero, marcar revisada, descartar y
 * registrar cómo terminó (la ganamos / la perdimos). La API decide en última instancia (un 400/403 se muestra
 * tal cual); aquí solo se ordena lo que se ofrece.
 */
export function planDeAcciones(
  d: Pick<CotizacionDetalle, "estado" | "bloqueada" | "margenReservado"> & { hilo?: Pick<HiloNegocio, "proyecto"> | null },
  veCostos: boolean,
): PlanDeAcciones {
  if (d.margenReservado) {
    // La lleva otra persona: ni editarla (se guardaría sin su costo) ni su PDF interno.
    const plan = planDeAcciones({ ...d, margenReservado: false }, false);
    const queda = (a: AccionDeDetalle) => !["editar", "editor", "retomar", "revision"].includes(a);
    const secundarias = plan.secundarias.filter(queda);
    return queda(plan.principal)
      ? { principal: plan.principal, secundarias, menu: plan.menu.filter(queda) }
      : { principal: "pdf", secundarias: secundarias.filter((a) => a !== "pdf"), menu: plan.menu.filter(queda) };
  }
  const interno: AccionDeDetalle[] = veCostos ? ["pdf-interno"] : [];
  switch (d.estado) {
    case "BORRADOR":
      return {
        principal: "enviar",
        secundarias: ["editar", "pdf"],
        menu: ["pasar", "revisar", "descartar", ...interno],
      };
    case "ENVIADA":
      // Ya salió: lo que falta es la respuesta del cliente. Cambiarla es crear una revisión (menú).
      return { principal: "ganada", secundarias: ["pdf", "perdida"], menu: ["revision", "revisar", ...interno, "editor"] };
    case "APROBADA":
      return d.hilo?.proyecto
        ? { principal: "proyecto", secundarias: ["pdf"], menu: [...interno, "editor"] }
        : { principal: "pdf", secundarias: ["ganada"], menu: [...interno, "editor"] };
    default:
      // Perdida o vencida: se retoma como borrador (la API guarda la versión que vio el cliente).
      return { principal: "retomar", secundarias: ["pdf"], menu: ["revisar", ...interno, "editor"] };
  }
}

/** Lo que falta para poder enviarla (las mismas tres condiciones del editor), en palabras. */
export function faltasParaEnviar(d: Pick<CotizacionDetalle, "items" | "clientName" | "salesClientId">): string[] {
  const faltas: string[] = [];
  if (!d.items.some((p) => p.name?.trim())) faltas.push("al menos una partida");
  if (!d.clientName?.trim()) faltas.push("el cliente");
  else if (!d.salesClientId) faltas.push("elegir o crear el cliente");
  return faltas;
}

/** A quién le toca: si se la pasaron a alguien, esa persona; si no, quien la elaboró. */
export function responsableDe(
  d: Pick<CotizacionDetalle, "asignadoA" | "elaboro">,
): { nombre: string; puesto: string | null; avatarUrl: string | null } | null {
  const p = d.asignadoA ?? d.elaboro ?? null;
  const nombre = p?.nombre?.trim();
  if (!nombre) return null;
  return { nombre, puesto: d.asignadoA?.puesto?.trim() || null, avatarUrl: p?.avatarUrl ?? null };
}

/* ─── Partidas ─────────────────────────────────────────────────────────── */

export type RenglonDePartida = {
  numero: string;
  concepto: string;
  detalle: string;
  cantidad: number;
  unidad: string;
  precio: number;
  importe: number;
  /** El costo de hoy en CT cambió más de 3 % contra el guardado. */
  costoCambio: CostoDeHoy | null;
};

/** El número impreso de la partida («1», «1.1») o, si no lo trae, su lugar en la lista. */
export function renglonesDe(items: ReadonlyArray<PartidaCotizacion>, costos: Record<number, CostoDeHoy> | null): RenglonDePartida[] {
  return items.map((p, i) => ({
    numero: p.partida?.trim() || String(i + 1),
    concepto: p.name,
    detalle: [p.brand, p.model].filter(Boolean).join(" · "),
    cantidad: Number(p.qty || 0),
    unidad: p.unit?.trim() || "",
    precio: Number(p.unitPrice || 0),
    importe: importeDeLinea(p),
    costoCambio: p.id != null ? (costos?.[p.id] ?? null) : null,
  }));
}

/* ─── Totales ──────────────────────────────────────────────────────────── */

export type DesgloseDeTotal = {
  subtotal: number;
  iva: number;
  /** «16 %» si todas las partidas llevan la misma tasa; `null` si no. */
  tasaIva: number | null;
  /**
   * Lo que sobra entre el desglose y el total (el margen sobre el total, por ejemplo). `null` si cuadra.
   * Con el margen antes del IVA el desglose ya incluye descuento, IEPS y retenciones, y esto es casi siempre `null`.
   */
  ajuste: number | null;
  total: number;
  conIva: boolean;
  /** Dónde se aplicó el margen de la cotización: una guardada sin el dato es `DESPUES_IVA`, la forma de siempre. */
  margenModo: MargenModo;
  /**
   * Solo con el margen antes del IVA, que ya va dentro del subtotal: subtotal − descuento + IVA + IEPS − retenciones =
   * total. En la forma de siempre estos tres son `null` (el subtotal y el IVA van sin margen y manda `ajuste`).
   */
  descuento: number | null;
  ieps: number | null;
  retenciones: number | null;
  /** Solo con el margen antes del IVA y un margen puesto: lo que el margen suma al subtotal («Incluye margen 20 %: $400.00»). */
  margenIncluido: { porcentaje: number; monto: number } | null;
};

const centavos = (n: number) => Math.round(n * 100) / 100;

export function desgloseDeTotal(
  d: Pick<
    CotizacionDetalle,
    "subtotal" | "taxTotal" | "total" | "conIva" | "items" | "marginMode" | "marginPercent" | "discountTotal" | "iepsTotal" | "retentionTotal"
  >,
): DesgloseDeTotal {
  const subtotal = Number(d.subtotal || 0);
  const iva = Number(d.taxTotal || 0);
  const total = Number(d.total || 0);
  const tasas = new Set(d.items.map((p) => Number(p.tax ?? 16)));
  const comun = {
    subtotal,
    iva,
    tasaIva: tasas.size === 1 ? [...tasas][0]! : null,
    total,
    conIva: d.conIva !== false,
  };
  if (margenModoGuardado(d.marginMode) !== "ANTES_IVA") {
    const resto = centavos(total - subtotal - iva);
    return { ...comun, ajuste: Math.abs(resto) > 0.01 ? resto : null, margenModo: "DESPUES_IVA", descuento: null, ieps: null, retenciones: null, margenIncluido: null };
  }
  const descuento = centavos(Number(d.discountTotal || 0));
  const ieps = centavos(Number(d.iepsTotal || 0));
  const retenciones = centavos(Number(d.retentionTotal || 0));
  const resto = centavos(total - (subtotal - descuento + iva + ieps - retenciones));
  // Lo que el margen sumó al subtotal: el guardado (ya con margen) menos las partidas tal como se capturaron.
  const porcentaje = porcentajeMargen(d.marginPercent);
  const sinMargen = centavos(d.items.reduce((suma, p) => suma + brutoDeLinea(p), 0));
  const monto = centavos(subtotal - sinMargen);
  return {
    ...comun,
    ajuste: Math.abs(resto) > 0.01 ? resto : null,
    margenModo: "ANTES_IVA",
    descuento,
    ieps,
    retenciones,
    margenIncluido: porcentaje != null && porcentaje !== 0 && sinMargen > 0 && monto !== 0 ? { porcentaje, monto } : null,
  };
}

/* ─── Indicadores ──────────────────────────────────────────────────────── */

export type Indicador = { id: string; tono: "ok" | "aviso"; titulo: string; texto: string };

/**
 * La tira de indicadores, solo con datos que la API devuelve hoy:
 * - Margen de la cotización (si se capturó uno).
 * - Partidas cuyo costo en CT cambió más de 3 % desde que se cotizaron (`costos-de-hoy`).
 * «Cliente al corriente» y la meta de margen de la empresa no existen en la API: no se pintan.
 */
export function indicadoresDe(
  d: Pick<CotizacionDetalle, "marginPercent" | "marginMode">,
  costos: Record<number, CostoDeHoy> | null,
): Indicador[] {
  const lista: Indicador[] = [];
  if (d.marginPercent != null && Number.isFinite(Number(d.marginPercent))) {
    lista.push({ id: "margen", tono: "ok", titulo: `Margen ${Number(d.marginPercent).toLocaleString("es-MX", { maximumFractionDigits: 2 })} %`, texto: margenModoGuardado(d.marginMode) === "ANTES_IVA" ? "Antes del IVA: sube el subtotal" : "Sobre el total con IVA" });
  }
  const cambiaron = Object.values(costos ?? {});
  if (cambiaron.length) {
    const mayor = cambiaron.reduce((a, c) => (Math.abs(c.diferencia) > Math.abs(a.diferencia) ? c : a));
    const pct = Math.round(Math.abs(mayor.diferencia) * 100);
    lista.push({
      id: "costos",
      tono: "aviso",
      titulo: cambiaron.length === 1 ? "1 partida cuesta distinto hoy en CT" : `${cambiaron.length} partidas cuestan distinto hoy en CT`,
      texto: `La mayor diferencia: ${mayor.diferencia >= 0 ? "+" : "−"}${pct} %`,
    });
  }
  return lista;
}

/* ─── Campos del resumen ───────────────────────────────────────────────── */

/** La forma de pago: la de las condiciones comerciales y, si no hay, el término «Forma de pago». */
export function formaDePago(d: Pick<CotizacionDetalle, "opciones" | "terminos">): string | null {
  const propia = d.opciones?.condiciones?.formaPago?.trim();
  if (propia) return propia;
  return d.terminos?.partes?.find((p) => p.clave === "pago")?.texto?.trim() || null;
}

export function tiempoDeEntrega(d: Pick<CotizacionDetalle, "opciones" | "deliveryTime" | "terminos">): string | null {
  const propio = d.opciones?.condiciones?.tiempoEntrega?.trim();
  if (propio) return propio;
  return d.deliveryTime?.trim() || d.terminos?.partes?.find((p) => p.clave === "entrega")?.texto?.trim() || null;
}
