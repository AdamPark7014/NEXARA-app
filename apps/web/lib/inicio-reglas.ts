/**
 * Inicio del director (dirección visual v2, 04-12-2026): reglas de PRESENTACIÓN, puras y sin red.
 *
 * La regla de negocio vive en la API; aquí solo se decide qué se enseña, en qué orden y con qué palabras.
 * Espejo web de `apps/mobile-native/android/.../ui/console/inicio/InicioV2Rules.kt`, con los datos que la
 * web ya trae (workflow/my-pending con su `resumen`, la bandeja, `me/board`, `me/kpis/equipo`,
 * `cotizaciones/core`, `activity-feed` y `reuniones`).
 *
 * Nada se inventa: lo que la API no trae se queda fuera (sin comparación, sin importe, sin teléfono).
 */
import { atencionEquipo, esFinDeSemanaMx, motivoSinActividad } from "@/components/pizarra/equipo-estado";
import type { ShellIconName } from "@/components/app-shell/ShellIcons";
import type { ActivityFeedItem } from "@/lib/activity-feed-api";
import type { GrupoBandeja } from "@/lib/bandeja";
import type { CotizacionRow } from "@/lib/cotizaciones-api";
import { acortarFolios } from "@/lib/cotizacion-folio";
import { textoCubres } from "@/lib/delegaciones-reglas";
import type { KpisEquipoResponse } from "@/lib/kpis-equipo";
import type { MeetingRow } from "@/lib/meetings-api";
import { MEETING_TYPE_LABEL } from "@/lib/meetings-api";
import { fechaMx, formatMinutes, type TeamBoardUser } from "@/lib/team-board-api";
import type { TintaModulo } from "@/lib/tintas-modulo";
import type { PendingApproval } from "@/lib/workflow-api";

const ZONA = "America/Mexico_City";
const NBSP = " ";

/* ─── Día, hora y saludo (hora de México) ──────────────────────────────── */

/** «Buenos días» / «Buenas tardes» / «Buenas noches». De 0 a 5 h también es noche (07-11: a las 00:26 decía «Buenos días»). */
export function saludoPara(ahora: Date): string {
  const h = horaMx(ahora);
  return h < 6 ? "Buenas noches" : h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

function horaMx(d: Date): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: ZONA, hour: "numeric", hourCycle: "h23" }).format(d);
  return Number(h) % 24;
}

/** «09:41», siempre de dos dígitos y en 24 h. */
export function horaCorta(d: Date): string {
  const p = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return `${get("hour")}:${get("minute")}`;
}

/** «viernes 4 de diciembre, 09:41». Se arma por partes para no depender de la coma que pone cada navegador. */
export function fechaLargaMx(d: Date): string {
  const p = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long" }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("weekday")} ${get("day")} de ${get("month")}, ${horaCorta(d)}`;
}

export function nombrePila(nombre: string | null | undefined, correo?: string | null): string {
  const base = (nombre || correo || "").trim();
  return base.split(/\s+/)[0] ?? "";
}

/* ─── Dinero ───────────────────────────────────────────────────────────── */

const PESOS = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** «$305,732.50». */
export function pesos(valor: number): string {
  return PESOS.format(valor);
}

const esMxn = (moneda: string | null | undefined) => (moneda || "MXN").toUpperCase() === "MXN";

/** El importe como lo lee una persona: «$48,720.50» o, en otra moneda, «USD 1,000.00». */
export function importeTexto(importe: number, moneda: string | null | undefined): string {
  if (esMxn(moneda)) return pesos(importe);
  try {
    return new Intl.NumberFormat("es-MX", { style: "currency", currency: String(moneda).toUpperCase() }).format(importe);
  } catch {
    return `${importe.toFixed(2)} ${moneda}`;
  }
}

/* ─── Esperan tu aprobación ────────────────────────────────────────────── */

/** Desde aquí se revisa antes de aprobar; por debajo es «rutinaria» (misma constante que Android: `UMBRAL_DESLIZAR_CENTAVOS`). */
export const UMBRAL_RUTINARIA = 5_000;

export type ClaseEspera = "gasto" | "viatico" | "compra" | "cotizacion" | "pago" | "horas" | "actividad" | "proyecto" | "personal" | "generico";

/** Tinta y glifo de la fila según lo que se autoriza (`ModuloTile`). */
export const ESTILO_CLASE: Readonly<Record<ClaseEspera, { tinta: TintaModulo; glifo: ShellIconName }>> = {
  gasto: { tinta: "gastos", glifo: "wallet" },
  viatico: { tinta: "viaticos", glifo: "receipt" },
  compra: { tinta: "compras", glifo: "cart" },
  cotizacion: { tinta: "cotizaciones", glifo: "quote" },
  pago: { tinta: "contable", glifo: "bank" },
  horas: { tinta: "asistencia", glifo: "clock" },
  actividad: { tinta: "actividades", glifo: "task" },
  proyecto: { tinta: "proyectos", glifo: "folder" },
  personal: { tinta: "organigrama", glifo: "users" },
  generico: { tinta: "aprobaciones", glifo: "shield" },
};

export type Espera = {
  clave: string;
  /** `workflow`: una firma de `workflow/my-pending`; `bandeja`: un grupo de la bandeja (evidencias, viáticos…). */
  origen: "workflow" | "bandeja";
  /** Solo `workflow`: el id para decidir. */
  aprobacionId: number | null;
  clase: ClaseEspera;
  titulo: string;
  /** Segunda línea de un grupo de la bandeja (lo que importa de ese grupo). */
  detalle: string | null;
  solicita: string | null;
  creadaAt: string | null;
  /** Importe conocido; `null` = la API no lo trae (nunca un cero fingido). */
  importe: number | null;
  moneda: string;
  /** A dónde lleva «Revisar»: el detalle que ya existe. */
  href: string;
  /** «Cubres a Luis · hasta el 14 dic» si llega por una delegación (API v2); ausente o `null` si te toca a ti. */
  cubres?: string | null;
};

const quitaAcentos = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Qué se autoriza, en español, y la clase que decide su glifo y su tinta. */
export function tipoDeEntidad(entityType: string | null | undefined): { etiqueta: string; clase: ClaseEspera } {
  const clave = String(entityType ?? "").toUpperCase().replace(/_MONTO$/, "");
  switch (clave) {
    case "PURCHASE_ORDER":
      return { etiqueta: "Orden de compra", clase: "compra" };
    case "PURCHASE_REQUISITION":
    case "REQUISITION":
      return { etiqueta: "Requisición", clase: "compra" };
    case "EXPENSE":
      return { etiqueta: "Gasto", clase: "gasto" };
    case "VIATIC":
    case "VIATICS":
      return { etiqueta: "Viáticos", clase: "viatico" };
    case "QUOTE":
    case "COTIZACION":
      return { etiqueta: "Cotización", clase: "cotizacion" };
    case "DISCOUNT":
      return { etiqueta: "Descuento", clase: "cotizacion" };
    case "SALES_PROJECT":
    case "PROJECT":
      return { etiqueta: "Proyecto", clase: "proyecto" };
    case "ACTIVITY_CLOSURE":
      return { etiqueta: "Cierre de actividad", clase: "actividad" };
    case "VENDOR_PAYMENT":
    case "SUPPLIER_PAYMENT":
      return { etiqueta: "Pago a proveedor", clase: "pago" };
    case "OVERTIME":
    case "HORAS_EXTRA":
      return { etiqueta: "Horas extra", clase: "horas" };
    case "HIRING":
      return { etiqueta: "Contratación", clase: "personal" };
    case "VACATION":
      return { etiqueta: "Vacaciones", clase: "personal" };
    case "CONTRACT":
    case "MAINTENANCE_CONTRACT":
      return { etiqueta: "Contrato", clase: "generico" };
    case "":
      return { etiqueta: "Solicitud", clase: "generico" };
    default: {
      const t = String(entityType).toLowerCase().replace(/_/g, " ");
      return { etiqueta: t.charAt(0).toUpperCase() + t.slice(1), clase: "generico" };
    }
  }
}

/** «Gasto · Combustible de flotilla», «Cotización NEX-0010 · Clínica Santa Elena»: sin repetir el tipo si ya viene. */
export function tituloDeEspera(etiqueta: string, titulo: string | null | undefined, detalle: string | null | undefined): string {
  let base = (titulo ?? "").trim();
  if (!base) base = etiqueta;
  else if (!quitaAcentos(base).startsWith(quitaAcentos(etiqueta).slice(0, 5))) base = `${etiqueta} · ${base}`;
  const extra = (detalle ?? "").trim();
  if (extra && !quitaAcentos(base).includes(quitaAcentos(extra))) base = `${base} · ${extra}`;
  return base;
}

/** Una firma de `workflow/my-pending` como fila. */
export function esperaDeWorkflow(p: PendingApproval): Espera {
  const inst = p.instance;
  const tipo = tipoDeEntidad(inst?.entityType);
  const r = p.resumen ?? null;
  const importe = r && typeof r.monto === "number" && Number.isFinite(r.monto) ? r.monto : null;
  return {
    clave: `aprobacion-${p.id}`,
    origen: "workflow",
    aprobacionId: p.id,
    clase: tipo.clase,
    titulo: r
      ? tituloDeEspera(tipo.etiqueta, r.titulo, r.detalle)
      : tituloDeEspera(tipo.etiqueta, inst?.workflow?.name ?? null, inst?.entityId != null ? `folio ${inst.entityId}` : null),
    detalle: null,
    solicita: inst?.startedBy?.nombre?.trim() || null,
    creadaAt: p.createdAt ?? null,
    importe,
    moneda: r?.moneda || "MXN",
    href: `/erp/approvals?highlight=${p.id}`,
    cubres: textoCubres(p.delegadoDe),
  };
}

const CLASE_DE_GRUPO: Partial<Record<GrupoBandeja["clave"], ClaseEspera>> = {
  evidencias: "actividad",
  viaticos: "viatico",
  solicitudes: "actividad",
  bajas: "personal",
  rhSolicitudes: "personal",
};

/** Grupos de la bandeja que sí son «esperan tu firma» (lo de nómina, las bajas ya aplicadas y las firmas de flujo no). */
export function esperaDeGrupo(g: GrupoBandeja): Espera | null {
  const clase = CLASE_DE_GRUPO[g.clave];
  if (!clase || g.cantidad <= 0) return null;
  return {
    clave: `grupo-${g.clave}`,
    origen: "bandeja",
    aprobacionId: null,
    clase,
    titulo: `${g.titulo} · ${g.cantidad}`,
    detalle: g.resumen,
    solicita: null,
    creadaAt: null,
    importe: g.importe ?? null,
    moneda: "MXN",
    href: g.href.startsWith("/") ? g.href : "/erp/approvals",
  };
}

/**
 * Todo lo que espera la firma: primero cada firma del flujo, luego los grupos de la bandeja.
 * Los viáticos que ya llegaron como firma de flujo no se cuentan otra vez como grupo.
 */
export function construirEsperas(workflow: readonly PendingApproval[], grupos: readonly GrupoBandeja[]): Espera[] {
  const filas = workflow.map(esperaDeWorkflow);
  const viaticosEnFlujo = filas.filter((e) => e.clase === "viatico").length;
  const deGrupos = grupos
    .filter((g) => !(g.clave === "viaticos" && g.cantidad <= viaticosEnFlujo))
    .map(esperaDeGrupo)
    .filter((e): e is Espera => e !== null);
  return [...filas, ...deGrupos];
}

/** Solo una firma de flujo con importe CONOCIDO en pesos y bajo el umbral se aprueba desde el Inicio. */
export function esRutinaria(e: Espera): boolean {
  return e.origen === "workflow" && e.aprobacionId != null && e.importe != null && esMxn(e.moneda) && e.importe < UMBRAL_RUTINARIA;
}

/** Mayor importe primero; sin importe al final; a igual importe, lo más viejo primero. */
function porImporte(a: Espera, b: Espera): number {
  const ia = a.importe ?? -1;
  const ib = b.importe ?? -1;
  if (ia !== ib) return ib - ia;
  return (a.creadaAt ?? "9999").localeCompare(b.creadaAt ?? "9999");
}

export function separarEsperas(esperas: readonly Espera[]): { paraRevisar: Espera[]; rutinarias: Espera[] } {
  const rutinarias = esperas.filter(esRutinaria).sort(porImporte);
  const paraRevisar = esperas.filter((e) => !esRutinaria(e)).sort(porImporte);
  return { paraRevisar, rutinarias };
}

/** La suma solo existe si TODAS traen importe en pesos: una suma parcial sería una cifra falsa. */
export function totalDeEsperas(esperas: readonly Espera[]): number | null {
  if (esperas.length === 0) return null;
  let t = 0;
  for (const e of esperas) {
    if (e.importe == null || !esMxn(e.moneda)) return null;
    t += e.importe;
  }
  return Math.round(t * 100) / 100;
}

/** «6 aprobaciones esperan · $305,732.50», «1 aprobación espera» o «Nada espera tu aprobación». */
export function resumenDelDia(esperas: readonly Espera[]): string {
  const n = esperas.length;
  if (n === 0) return "Nada espera tu aprobación";
  const base = `${n} ${n === 1 ? "aprobación espera" : "aprobaciones esperan"}`;
  const total = totalDeEsperas(esperas);
  return total != null ? `${base} · ${pesos(total)}` : base;
}

/** Cuánto lleva esperando: «hoy 09:14», «espera desde ayer», «espera desde hace 3 días» (las dos últimas, en ámbar). */
export function cuantoEspera(creadaAt: string | null | undefined, ahora: Date = new Date()): { texto: string; atrasada: boolean } | null {
  if (!creadaAt) return null;
  const t = new Date(creadaAt);
  if (Number.isNaN(t.getTime())) return null;
  const dias = diferenciaDias(fechaMx(t), fechaMx(ahora));
  if (dias <= 0) return { texto: `hoy ${horaCorta(t)}`, atrasada: false };
  if (dias === 1) return { texto: "espera desde ayer", atrasada: true };
  return { texto: `espera desde hace ${dias} días`, atrasada: true };
}

/* ─── Periodos y comparaciones ─────────────────────────────────────────── */

export type PeriodoInicio = "hoy" | "semana" | "mes";

export const PERIODOS_INICIO: ReadonlyArray<{ id: PeriodoInicio; label: string }> = [
  { id: "hoy", label: "Hoy" },
  { id: "semana", label: "Semana" },
  { id: "mes", label: "Mes" },
];

export type Rango = { desde: string; hasta: string };
export type RangosComparables = { actual: Rango; anterior: Rango; contra: string };

function partes(dia: string): [number, number, number] {
  const [y, m, d] = dia.split("-").map(Number);
  return [y ?? 1970, m ?? 1, d ?? 1];
}

export function sumarDias(dia: string, n: number): string {
  const [y, m, d] = partes(dia);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Días de `a` a `b` (b − a). */
export function diferenciaDias(a: string, b: string): number {
  const [ya, ma, da] = partes(a);
  const [yb, mb, db] = partes(b);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

/**
 * El periodo de hoy y el anterior, del MISMO largo: la semana en curso va del lunes a hoy y se compara con
 * los mismos días de la semana pasada (un lunes no se mide contra siete días); igual el mes.
 */
export function rangosComparables(periodo: PeriodoInicio, hoy: string = fechaMx()): RangosComparables {
  if (periodo === "hoy") {
    const ayer = sumarDias(hoy, -1);
    return { actual: { desde: hoy, hasta: hoy }, anterior: { desde: ayer, hasta: ayer }, contra: "ayer" };
  }
  if (periodo === "semana") {
    const [y, m, d] = partes(hoy);
    const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // lunes = 0
    const lunes = sumarDias(hoy, -dow);
    const lunesAnterior = sumarDias(lunes, -7);
    return {
      actual: { desde: lunes, hasta: hoy },
      anterior: { desde: lunesAnterior, hasta: sumarDias(lunesAnterior, dow) },
      contra: "semana pasada",
    };
  }
  const d = partes(hoy)[2];
  const primero = `${hoy.slice(0, 7)}-01`;
  const ultimoAnterior = sumarDias(primero, -1);
  const primeroAnterior = `${ultimoAnterior.slice(0, 7)}-01`;
  const mismoDia = sumarDias(primeroAnterior, d - 1);
  return {
    actual: { desde: primero, hasta: hoy },
    anterior: { desde: primeroAnterior, hasta: mismoDia > ultimoAnterior ? ultimoAnterior : mismoDia },
    contra: "mes pasado",
  };
}

export type Delta = { texto: string; sube: boolean | null; contra: string };

/** «▲ 12 %» / «▼ 4 %» / «igual»: sin dato anterior (o en cero) no hay comparación. */
export function compararPorcentaje(actual: number | null, anterior: number | null, contra: string): Delta | null {
  if (actual == null || anterior == null || !Number.isFinite(actual) || !Number.isFinite(anterior) || anterior <= 0) return null;
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  if (pct === 0) return { texto: "Igual", sube: null, contra };
  return { texto: `${Math.abs(pct)}${NBSP}%`, sube: pct > 0, contra };
}

/** Diferencia de puntos porcentuales: «▲ 3 pts». */
export function compararPuntos(actual: number | null, anterior: number | null, contra: string): Delta | null {
  if (actual == null || anterior == null || !Number.isFinite(actual) || !Number.isFinite(anterior)) return null;
  const d = Math.round(actual) - Math.round(anterior);
  if (d === 0) return { texto: "Igual", sube: null, contra };
  return { texto: `${Math.abs(d)}${NBSP}pts`, sube: d > 0, contra };
}

/* ─── Tres cifras ──────────────────────────────────────────────────────── */

export type CifraInicio = {
  clave: "porCerrar" | "aprobadas" | "aTiempo" | "enviadas" | "firmadas";
  etiqueta: string;
  valor: string;
  pie: string;
  delta: Delta | null;
  href: string;
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Día (AAAA-MM-DD, México) de un instante ISO; `null` si no se entiende. */
function diaDe(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? null : fechaMx(t);
}

const enRango = (dia: string | null, r: Rango) => dia != null && dia >= r.desde && dia <= r.hasta;

/**
 * «Por cerrar» (enviadas sin respuesta, vigentes) y «Ganadas» (las que aceptó el cliente en el periodo, con
 * su comparación). «Por cerrar» es un saldo de hoy: no tiene periodo anterior y por eso va sin flecha.
 */
export function cifrasDeCotizaciones(
  filas: readonly CotizacionRow[],
  rangos: RangosComparables,
  hoy: string = fechaMx(),
): { porCerrar: CifraInicio; aprobadas: CifraInicio } {
  const mxn = (r: CotizacionRow) => esMxn(r.currency);

  const enviadas = filas.filter((r) => r.estado === "ENVIADA" && (diaDe(r.validUntil) == null || (diaDe(r.validUntil) as string) >= hoy));
  const totalEnviadas = enviadas.filter(mxn).reduce((a, r) => a + (Number(r.total) || 0), 0);
  const porVencer = enviadas.filter((r) => {
    const v = diaDe(r.validUntil);
    return v != null && diferenciaDias(hoy, v) <= 7;
  }).length;
  const pieEnviadas =
    enviadas.length === 0
      ? "Ninguna cotización enviada"
      : `${plural(enviadas.length, "cotización enviada", "cotizaciones enviadas")}${porVencer > 0 ? ` · ${plural(porVencer, "vence", "vencen")} en 7 días` : ""}`;

  const aprobadasTodas = filas.filter((r) => r.estado === "APROBADA");
  const fechaAprobada = (r: CotizacionRow) => diaDe(r.aceptadaAt ?? r.updatedAt);
  const delPeriodo = aprobadasTodas.filter((r) => enRango(fechaAprobada(r), rangos.actual));
  const delAnterior = aprobadasTodas.filter((r) => enRango(fechaAprobada(r), rangos.anterior));
  const suma = (rs: readonly CotizacionRow[]) => rs.filter(mxn).reduce((a, r) => a + (Number(r.total) || 0), 0);
  const sinProyecto = aprobadasTodas.filter((r) => r.proyectoId == null).length;
  const pieAprobadas =
    delPeriodo.length === 0
      ? "Ninguna ganada en el periodo"
      : plural(delPeriodo.length, "ganada", "ganadas");

  return {
    porCerrar: {
      clave: "porCerrar",
      etiqueta: "Por cerrar",
      valor: pesos(totalEnviadas),
      pie: pieEnviadas,
      delta: null,
      href: "/erp/cotizaciones",
    },
    aprobadas: {
      clave: "aprobadas",
      etiqueta: "Ganadas",
      valor: pesos(suma(delPeriodo)),
      pie: `${pieAprobadas}${sinProyecto > 0 ? ` · ${sinProyecto} por iniciar en obra` : ""}`,
      delta: compararPorcentaje(suma(delPeriodo), suma(delAnterior), rangos.contra),
      href: "/erp/cotizaciones",
    },
  };
}

/**
 * Cotizaciones del periodo sin cifras de dinero (Adam, 11-12-2026: fuera «Por cerrar», «Ganadas», «Por cobrar» y
 * «Por pagar»): cuántas se enviaron y cuántas se firmaron, y cuáles vencen pronto.
 */
export function cotizacionesDelPeriodo(
  filas: readonly CotizacionRow[],
  rangos: RangosComparables,
  hoy: string = fechaMx(),
): { enviadas: CifraInicio; firmadas: CifraInicio } {
  const enviadaEl = (r: CotizacionRow) => diaDe(r.sentAt ?? null);
  const firmadaEl = (r: CotizacionRow) => diaDe(r.aceptadaAt ?? r.updatedAt);
  const enviadas = filas.filter((r) => enRango(enviadaEl(r), rangos.actual)).length;
  const enviadasAntes = filas.filter((r) => enRango(enviadaEl(r), rangos.anterior)).length;
  const aprobadas = filas.filter((r) => r.estado === "APROBADA");
  const firmadas = aprobadas.filter((r) => enRango(firmadaEl(r), rangos.actual)).length;
  const firmadasAntes = aprobadas.filter((r) => enRango(firmadaEl(r), rangos.anterior)).length;
  const porVencer = filas.filter((r) => {
    if (r.estado !== "ENVIADA") return false;
    const v = diaDe(r.validUntil);
    return v != null && v >= hoy && diferenciaDias(hoy, v) <= 7;
  }).length;
  const sinProyecto = aprobadas.filter((r) => r.proyectoId == null).length;
  return {
    enviadas: {
      clave: "enviadas",
      etiqueta: "Cotizaciones enviadas",
      valor: String(enviadas),
      pie: porVencer > 0 ? `${plural(porVencer, "vence", "vencen")} en 7 días` : "Ninguna por vencer",
      delta: compararPorcentaje(enviadas, enviadasAntes, rangos.contra),
      href: "/erp/cotizaciones",
    },
    firmadas: {
      clave: "firmadas",
      etiqueta: "Firmadas",
      valor: String(firmadas),
      pie: sinProyecto > 0 ? `${plural(sinProyecto, "por iniciar en obra", "por iniciar en obra")}` : "Todas con proyecto",
      delta: compararPorcentaje(firmadas, firmadasAntes, rangos.contra),
      href: "/erp/cotizaciones",
    },
  };
}

/** Con menos medidas no se saca porcentaje: el mismo mínimo que pide el ranking. */
export const MEDIDAS_PARA_PORCENTAJE = 3;

/** «Actividades a tiempo»: el % de entregas a tiempo del equipo, contra el periodo anterior en puntos. */
export function cifraATiempo(
  actual: KpisEquipoResponse | null | undefined,
  anterior: KpisEquipoResponse | null | undefined,
  contra: string,
): CifraInicio {
  const e = actual?.equipo?.totales?.entregas;
  const pct = e?.pctATiempo ?? null;
  const pctAnterior = anterior?.equipo?.totales?.entregas?.pctATiempo ?? null;
  // Con una o dos medidas se dice la cuenta: «1 de 1» no es un «100 %».
  const pocas = !!e && e.medidas > 0 && e.medidas < MEDIDAS_PARA_PORCENTAJE;
  return {
    clave: "aTiempo",
    etiqueta: "Actividades a tiempo",
    valor: pocas ? `${e.aTiempo} de ${e.medidas}` : pct != null ? `${Math.round(pct)}${NBSP}%` : "—",
    pie: pocas ? "Aún son pocas para sacar porcentaje" : e && e.medidas > 0 ? `${e.aTiempo} de ${e.medidas} terminadas a tiempo` : "Sin actividades medidas en el periodo",
    delta: pocas ? null : compararPuntos(pct, pctAnterior, contra),
    href: "/erp/asistencias/indicadores",
  };
}

/* ─── Equipo por excepción ─────────────────────────────────────────────── */

export type MotivoExcepcion = "atrasado" | "sinNada" | "sinEntrada";

export type Excepcion = {
  persona: TeamBoardUser;
  motivo: MotivoExcepcion;
  /** warn = ámbar; bad = rojo. */
  tono: "warn" | "bad";
  /** «Atrasado 45 min · no la ha iniciado». */
  linea: string;
  /** «AN-0142 · Revisión en Hotel Casa Azul», «Última actividad…». */
  detalle: string | null;
};

export type EquipoInicio = {
  excepciones: Excepcion[];
  /** Quien va en orden: trabajando o libre dentro de su jornada. */
  vanBien: TeamBoardUser[];
  total: number;
};

/** Solo quien necesita algo (atrasado, sin actividad, sin entrada); el resto se cuenta aparte con caras. */
export function equipoPorExcepcion(users: readonly TeamBoardUser[], ahora: number = Date.now()): EquipoInicio {
  const a = atencionEquipo(users, ahora, { finDeSemana: esFinDeSemanaMx(ahora) });
  const excepciones: Excepcion[] = [];

  for (const x of a.atrasados) {
    const minutos = x.minutosAtraso;
    const motivo = x.motivo ? ` · ${x.motivo}` : "";
    excepciones.push({
      persona: x.persona,
      motivo: "atrasado",
      tono: minutos != null && minutos >= 120 ? "bad" : "warn",
      linea: minutos != null && minutos > 0 ? `Atrasado ${formatMinutes(minutos)}${motivo}` : `Atrasado${motivo}`,
      detalle: [x.folio, x.titulo].filter(Boolean).join(" · ") || null,
    });
  }
  for (const x of a.sinNada) {
    const m = x.minutosSinNada;
    excepciones.push({
      persona: x.persona,
      motivo: "sinNada",
      tono: m != null && m >= 60 ? "bad" : "warn",
      linea: m != null ? `Sin actividad desde hace ${formatMinutes(m)}` : "Sin actividad asignada",
      detalle: x.ultima || null,
    });
  }
  for (const x of a.sinEntrada) {
    excepciones.push({
      persona: x.persona,
      motivo: "sinEntrada",
      tono: "warn",
      linea: "Sin entrada hoy",
      detalle: x.ultima || null,
    });
  }

  const ids = new Set(excepciones.map((e) => e.persona.id));
  const vanBien = users.filter((u) => !ids.has(u.id) && (u.status === "activo" || u.status === "libre") && motivoSinActividad(u) == null);
  return { excepciones, vanBien, total: excepciones.length + vanBien.length };
}

/** «2 necesitan atención» / «Nadie atrasado ni sin actividad». Solo habla de hoy, no califica al equipo (27-12). */
export function encabezadoEquipo(e: EquipoInicio): string {
  const n = e.excepciones.length;
  if (n === 0) return e.vanBien.length === 0 ? "Nadie en jornada ahora" : "Nadie atrasado ni sin actividad";
  return n === 1 ? "1 necesita atención" : `${n} necesitan atención`;
}

/**
 * La línea de debajo del resumen del día: «2 personas del equipo necesitan atención. Las otras 8 van a tiempo.»
 * Capataz 19-12: decía «Lo demás va en orden: 0 de 12 van a tiempo», que se contradice.
 */
export function lineaDelEquipo(e: EquipoInicio): string | null {
  if (e.total === 0) return null;
  const n = e.excepciones.length;
  const bien = e.vanBien.length;
  if (n === 0) return bien === 1 ? "Nadie del equipo necesita atención: va a tiempo." : `Nadie del equipo necesita atención: los ${bien} van a tiempo.`;
  const quienes = n === 1 ? "1 persona del equipo necesita atención" : `${n} personas del equipo necesitan atención`;
  if (bien === 0) return `${quienes}; nadie va a tiempo.`;
  return `${quienes}. ${bien === 1 ? "La otra va a tiempo" : `Las otras ${bien} van a tiempo`}.`;
}

/** Iniciales para el avatar sin foto. */
export function inicialesDe(nombre: string): string {
  const p = nombre.trim().split(/\s+/).filter(Boolean);
  if (p.length === 0) return "?";
  if (p.length === 1) return p[0]!.slice(0, 2).toUpperCase();
  return `${p[0]![0]}${p[1]![0]}`.toUpperCase();
}

/** Un teléfono marcable (solo dígitos y +), o `null`: «Llamar» solo existe si la persona tiene uno. */
export function telefonoMarcable(telefono: string | null | undefined): string | null {
  const limpio = (telefono ?? "").replace(/[^\d+]/g, "");
  return limpio.replace(/\D/g, "").length >= 7 ? limpio : null;
}

/* ─── Actividad en vivo ────────────────────────────────────────────────── */

export type EventoVivo = {
  id: string;
  tinta: TintaModulo;
  glifo: ShellIconName;
  actor: string | null;
  titulo: string;
  detalle: string | null;
  hora: string;
  at: string;
  href: string | null;
};

/**
 * Los avisos del servidor a veces cierran con dos puntos («… 7:43 p. m..») porque la abreviatura ya trae el suyo.
 * Aquí se muestran con uno (API: el texto debería salir bien armado).
 */
export function sinPuntoDoble(texto: string): string {
  return texto.replace(/(?<!\.)\.{2}(?!\.)/g, ".");
}

/** «11:17 p. m.» → «23:17»: los avisos del servidor traen 12 h; el panel escribe las horas en 24 h (maqueta). */
export function horasEn24(texto: string): string {
  return texto.replace(/\b(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\b(\.{1,2})?/gi, (todo: string, h: string, m: string, p: string, puntos: string | undefined, donde: number, entero: string) => {
    const hh = (Number(h) % 12) + (p.toLowerCase() === "p" ? 12 : 0);
    // El punto de «p. m.» a veces también cierra la frase: si sigue otra oración, se conserva como punto final.
    const cierra = Boolean(puntos) && /^\s+[A-ZÁÉÍÓÚÑ¿¡]/.test(entero.slice(donde + todo.length));
    return `${String(hh).padStart(2, "0")}:${m}${cierra || puntos === ".." ? "." : ""}`;
  });
}

/** Un aviso del servidor listo para pintar: un solo punto, horas en 24 h y folios sin el relleno de la clave de RH. */
export function limpiarAviso(texto: string): string {
  return acortarFolios(sinPuntoDoble(horasEn24(texto)));
}

/**
 * Corta un texto largo en una palabra entera y lo cierra con «…» (nunca a media palabra). Un recorte por CSS
 * (`line-clamp`) deja el texto sobrante debajo del siguiente renglón y las pantallas lo leen como texto encimado;
 * recortarlo aquí deja solo lo que se ve. El texto completo va en el `title` de quien lo pinta.
 */
export function recortar(texto: string, max: number): string {
  const t = texto.trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  const ultimoEspacio = corte.lastIndexOf(" ");
  return `${(ultimoEspacio > max * 0.5 ? corte.slice(0, ultimoEspacio) : corte).replace(/[\s,.;:]+$/, "")}…`;
}

/** Qué mosaico lleva un aviso: por el módulo al que apunta o, si no, por su tipo. */
export function estiloDeEvento(item: Pick<ActivityFeedItem, "kind" | "deepLink">): { tinta: TintaModulo; glifo: ShellIconName } {
  const enlace = item.deepLink ?? "";
  if (/\/chat\b/.test(enlace)) return { tinta: "chat", glifo: "chat" };
  if (/cotizaci/.test(enlace)) return { tinta: "cotizaciones", glifo: "quote" };
  if (/asisten|attendance/.test(enlace)) return { tinta: "asistencia", glifo: "clock" };
  if (/procurement|compras|warehouse|almacen/.test(enlace)) return { tinta: "compras", glifo: "cart" };
  if (/viatic/.test(enlace)) return { tinta: "viaticos", glifo: "receipt" };
  if (/expenses|gastos/.test(enlace)) return { tinta: "gastos", glifo: "wallet" };
  if (/approvals/.test(enlace)) return { tinta: "aprobaciones", glifo: "shield" };
  if (/clientes|crm/.test(enlace)) return { tinta: "clientes", glifo: "users" };
  switch (item.kind) {
    case "sales":
      return { tinta: "cotizaciones", glifo: "quote" };
    case "procurement":
      return { tinta: "compras", glifo: "cart" };
    case "crm":
      return { tinta: "clientes", glifo: "users" };
    case "ops":
      return { tinta: "actividades", glifo: "task" };
    default:
      return { tinta: "aprobaciones", glifo: "bell" };
  }
}

/**
 * Lo más reciente que pasó, de lo nuevo a lo viejo: sin el registro de auditoría (sus títulos son códigos),
 * sin lo que aún no ocurre (una cotización por vencer) y sin lo de más de 36 horas.
 */
export function actividadReciente(items: readonly ActivityFeedItem[], ahora: Date = new Date(), max = 4): EventoVivo[] {
  const t0 = ahora.getTime();
  return items
    .filter((i) => i.kind !== "audit" && i.title.trim().length > 0)
    .map((i) => ({ i, t: new Date(i.at).getTime() }))
    .filter(({ t }) => Number.isFinite(t) && t <= t0 + 60_000 && t0 - t <= 36 * 3_600_000)
    .sort((a, b) => b.t - a.t)
    // El mismo aviso a la misma hora (dos registros del servidor para un solo hecho) se cuenta una vez.
    .filter(({ i, t }, n, todos) => todos.findIndex((o) => o.i.title === i.title && Math.floor(o.t / 60_000) === Math.floor(t / 60_000)) === n)
    .slice(0, max)
    .map(({ i, t }) => {
      const d = new Date(t);
      const dias = diferenciaDias(fechaMx(d), fechaMx(ahora));
      const estilo = estiloDeEvento(i);
      return {
        id: i.id,
        tinta: estilo.tinta,
        glifo: estilo.glifo,
        actor: i.actorName?.trim() || null,
        titulo: limpiarAviso(i.title.trim()),
        detalle: i.subtitle ? limpiarAviso(i.subtitle.trim()) || null : null,
        hora: dias <= 0 ? horaCorta(d) : `ayer ${horaCorta(d)}`,
        at: i.at,
        href: i.deepLink && i.deepLink.startsWith("/erp/") ? i.deepLink : null,
      };
    });
}

/* ─── Agenda de hoy ────────────────────────────────────────────────────── */

export type ItemAgenda = { id: number; hora: string | null; titulo: string; sub: string };

/** Las reuniones programadas para hoy, por hora (sin hora, al final). */
export function agendaDeHoy(filas: readonly MeetingRow[], hoy: string = fechaMx()): ItemAgenda[] {
  return filas
    .filter((r) => r.estado === "PROGRAMADA" && String(r.fecha).slice(0, 10) === hoy)
    .map((r) => {
      const gente = r.asistentes > 0 ? ` · ${plural(r.asistentes, "persona", "personas")}` : "";
      return {
        id: r.id,
        hora: r.horaInicio ? r.horaInicio.slice(0, 5) : null,
        titulo: r.titulo,
        sub: `${MEETING_TYPE_LABEL[r.tipo] ?? "Reunión"}${gente}`,
      };
    })
    .sort((a, b) => (a.hora ?? "99:99").localeCompare(b.hora ?? "99:99"));
}
