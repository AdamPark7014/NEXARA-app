/**
 * Cotizaciones · reglas de presentación de la lista (dirección visual v2, 04-12-2026).
 *
 * Todo lo que la lista dice sale de lo que ya trae `GET cotizaciones/core`: estado, fechas, importe,
 * proyecto, autor. Aquí no se inventa nada: si un dato falta, la regla devuelve «no hay» y la pantalla
 * lo omite. Módulo puro (sin React) para poder probarlo.
 *
 * Los filtros y las agrupaciones son del lado del cliente porque la API entrega la lista de trabajo
 * completa (hasta `TOPE_LISTA_CORE`) y solo filtra por texto.
 */
import { ESTADOS, ESTADO_LABEL, SECCIONES, SECCION_LABEL, formatoMoneda, type CotizacionRow, type EstadoCotizacion, type MargenDeCotizacion, type AreaDeCotizacion, type SeccionCotizacion } from "./cotizaciones-api";

const ZONA = "America/Mexico_City";
const DIA = 24 * 60 * 60 * 1000;
/** Mismo plazo que el aviso de «por vencer» de la API (`seguimiento-cotizacion`). */
export const DIAS_POR_VENCER = 3;

export type TonoChip = "ok" | "warn" | "bad" | "info" | "brand" | "neutral";

/** El tono de cada estado (maqueta del 24-12-2026): borrador ámbar, enviada azul, ganada verde, perdida roja, vencida apagada. */
export function tonoDeEstado(estado: EstadoCotizacion): TonoChip {
  switch (estado) {
    case "ENVIADA":
      return "info";
    case "APROBADA":
      return "ok";
    case "RECHAZADA":
      return "bad";
    case "VENCIDA":
      return "neutral";
    default:
      return "warn";
  }
}

/* ─── Fechas en hora de México ─────────────────────────────────────────── */

function llaveDia(fecha: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha);
}

function diasEnteros(llave: string): number {
  const [a, m, d] = llave.split("-").map(Number);
  return Math.round(Date.UTC(a!, m! - 1, d!) / DIA);
}

/**
 * Días de calendario de la fecha a «hoy» (hoy = 0, ayer = 1). `null` si la fecha no es válida.
 * Las fechas sin hora (vigencia, emisión) se guardan a medianoche UTC y se leen como día UTC.
 */
export function diasDesdeHoy(valor: string | null | undefined, ahora = new Date(), soloFecha = false): number | null {
  if (!valor) return null;
  const f = new Date(valor);
  if (Number.isNaN(f.getTime())) return null;
  const llave = soloFecha ? f.toISOString().slice(0, 10) : llaveDia(f);
  return diasEnteros(llaveDia(ahora)) - diasEnteros(llave);
}

function esSoloFecha(valor: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z)?$/.test(valor);
}

function hora(valor: string): string {
  return new Date(valor).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: ZONA });
}

function diaMes(valor: string, conDiaDeSemana: boolean): string {
  const f = new Date(valor);
  const timeZone = esSoloFecha(valor) ? "UTC" : ZONA;
  const fecha = f.toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone }).replace(/\./g, "");
  if (!conDiaDeSemana) return fecha;
  return `${f.toLocaleDateString("es-MX", { weekday: "long", timeZone })} ${fecha}`;
}

/* ─── Seguimiento: qué sigue con esta cotización ───────────────────────── */

export type SeguimientoFila = {
  texto: string;
  /** Ámbar: pide que alguien haga algo. */
  aviso: boolean;
  /** Con reloj: se acerca una fecha. */
  reloj: boolean;
  /** Más detalle, para el título de la celda. */
  detalle?: string;
};

/** Cuánto falta para que venza la vigencia (0 = vence hoy, negativo = ya pasó). `null` sin vigencia. */
export function diasParaVencer(row: Pick<CotizacionRow, "validUntil">, ahora = new Date()): number | null {
  const d = diasDesdeHoy(row.validUntil, ahora, true);
  return d === null ? null : -d;
}

/** Ganada que todavía no tiene proyecto. La de Servicios o Comercial, y la que ya se mandó a algún lado, no lo necesita. */
export function faltaSuProyecto(row: Pick<CotizacionRow, "estado" | "proyectoId" | "mandadaA" | "seccion">): boolean {
  return row.estado === "APROBADA" && !row.proyectoId && !row.mandadaA && row.seccion !== "SERVICIO" && row.seccion !== "OPERATIVO";
}

/** ¿Es de las que alguien tiene que atender ya? Enviada por vencer o ganada sin proyecto. */
export function pideAtencion(row: CotizacionRow, ahora = new Date()): boolean {
  if (row.estado === "ENVIADA") {
    const faltan = diasParaVencer(row, ahora);
    return faltan !== null && faltan <= DIAS_POR_VENCER;
  }
  return faltaSuProyecto(row);
}

/**
 * El texto de la columna «Seguimiento», calculado de las fechas reales de la fila:
 * «Sin enviar», «Enviada hoy 09:12», «Vence en 2 días», «Falta crear el proyecto»…
 */
export type EntradaSeguimiento = Pick<CotizacionRow, "estado" | "sentAt" | "validUntil" | "aceptadaAt" | "updatedAt" | "proyectoId" | "mandadaA" | "seccion">;

export function seguimientoDe(row: EntradaSeguimiento, ahora = new Date()): SeguimientoFila {
  switch (row.estado) {
    case "BORRADOR":
      return { texto: row.sentAt ? "Retomada, sin reenviar" : "Sin enviar", aviso: false, reloj: false };
    case "ENVIADA": {
      const faltan = diasParaVencer(row, ahora);
      if (faltan !== null && faltan <= DIAS_POR_VENCER) {
        const texto = faltan < 0 ? "Su vigencia ya pasó" : faltan === 0 ? "Vence hoy" : faltan === 1 ? "Vence mañana" : `Vence en ${faltan} días`;
        return { texto, aviso: true, reloj: true, detalle: row.sentAt ? enviadaEn(row.sentAt, ahora) : undefined };
      }
      return { texto: row.sentAt ? enviadaEn(row.sentAt, ahora) : "Enviada", aviso: false, reloj: false };
    }
    case "APROBADA": {
      const cuando = row.aceptadaAt ?? row.updatedAt ?? null;
      const dias = cuando ? diasDesdeHoy(cuando, ahora) : null;
      const fecha = cuando ? `Ganada el ${diaMes(cuando, dias !== null && dias >= 0 && dias < 7)}` : "Ganada";
      if (faltaSuProyecto(row)) return { texto: "Falta crear el proyecto", aviso: true, reloj: false, detalle: fecha };
      return { texto: fecha, aviso: false, reloj: false };
    }
    case "RECHAZADA": {
      const cuando = row.updatedAt ?? null;
      const verbo = row.sentAt ? "Perdida" : "Descartada";
      return { texto: cuando ? `${verbo} el ${diaMes(cuando, false)}` : verbo, aviso: false, reloj: false };
    }
    default:
      return {
        texto: row.validUntil ? `Venció el ${diaMes(row.validUntil, false)}` : "Vencida",
        aviso: false,
        reloj: false,
      };
  }
}

function enviadaEn(sentAt: string, ahora: Date): string {
  const dias = diasDesdeHoy(sentAt, ahora);
  if (dias === null) return "Enviada";
  if (dias === 0) return `Enviada hoy ${hora(sentAt)}`;
  if (dias === 1) return `Enviada ayer ${hora(sentAt)}`;
  return `Enviada hace ${dias} días`;
}

/** «Hoy 09:14», «Ayer 17:30» o «28 nov 16:12»: cuándo pasó algo, en hora de México. */
export function cuandoEnPalabras(iso: string, ahora = new Date()): string {
  const dias = diasDesdeHoy(iso, ahora);
  if (dias === null) return "";
  if (dias <= 0) return `Hoy ${hora(iso)}`;
  if (dias === 1) return `Ayer ${hora(iso)}`;
  return `${diaMes(iso, false)} ${hora(iso)}`;
}

/** «19 de diciembre», para una fecha sin hora (vigencia, emisión). */
export function fechaLarga(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const f = new Date(valor);
  if (Number.isNaN(f.getTime())) return null;
  return f.toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: esSoloFecha(valor) ? "UTC" : ZONA });
}

/* ─── Importes ─────────────────────────────────────────────────────────── */

export type SumaImportes = { total: number; moneda: string };

/**
 * La suma de los importes, solo si TODAS traen importe y están en la misma moneda: sumar pesos con
 * dólares o con un dato que falta sería una cifra falsa. `null` = no se puede decir.
 */
export function sumarImportes(rows: ReadonlyArray<Pick<CotizacionRow, "total" | "currency">>): SumaImportes | null {
  if (!rows.length) return null;
  let moneda: string | null = null;
  let total = 0;
  for (const r of rows) {
    const importe = Number(r.total);
    if (r.total === null || r.total === undefined || !Number.isFinite(importe)) return null;
    const m = (r.currency || "MXN").toUpperCase();
    if (moneda && m !== moneda) return null;
    moneda = m;
    total += importe;
  }
  return { total: Math.round(total * 100) / 100, moneda: moneda ?? "MXN" };
}

export function textoDeSuma(suma: SumaImportes | null): string | null {
  return suma ? formatoMoneda(suma.total, suma.moneda) : null;
}

/** Lo ganado que todavía no tiene proyecto: cuántas y cuánto suman. */
export function ganadasSinProyecto(rows: ReadonlyArray<CotizacionRow>): { cuantas: number; suma: SumaImportes | null } {
  const filas = rows.filter(faltaSuProyecto);
  return { cuantas: filas.length, suma: sumarImportes(filas) };
}

/** «$3,950» si es cerrado y «$89,180.70» si trae centavos: el importe exacto, sin ceros de más. */
export function montoLimpio(total: number, moneda = "MXN"): string {
  return Math.round(total * 100) % 100 === 0 ? montoSinCentavos(total, moneda) : formatoMoneda(total, moneda);
}

/** «$486,200»: en la tarjeta va sin centavos; el importe exacto está en el detalle. */
export function montoSinCentavos(total: number, moneda = "MXN"): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: (moneda || "MXN").toUpperCase(), maximumFractionDigits: 0 }).format(total);
}

/** «$2.4 M», «$486 mil»: para una cifra de arriba. */
export function montoCompacto(total: number, moneda = "MXN"): string {
  const signo = (moneda || "MXN").toUpperCase() === "MXN" ? "$" : `${moneda.toUpperCase()} `;
  if (Math.abs(total) >= 1_000_000) return `${signo}${(total / 1_000_000).toLocaleString("es-MX", { maximumFractionDigits: total >= 10_000_000 ? 1 : 2 })} M`;
  if (Math.abs(total) >= 10_000) return `${signo}${Math.round(total / 1000).toLocaleString("es-MX")} mil`;
  return `${signo}${Math.round(total).toLocaleString("es-MX")}`;
}

/* ─── Margen contra la meta ────────────────────────────────────────────── */

export type TonoMargen = "ok" | "aviso" | "mal";

/** Verde en la meta o arriba; ámbar entre el mínimo y la meta; rojo debajo del mínimo (la firma dirección). */
export function tonoDeMargen(porcentaje: number, meta: number, minimo: number | null): TonoMargen {
  if (porcentaje >= meta) return "ok";
  return minimo != null && porcentaje < minimo ? "mal" : porcentaje <= 0 ? "mal" : "aviso";
}

/** De 0 a 100: hasta dónde llega la barra y dónde va la raya de la meta. La meta queda a dos tercios. */
export function largoDeMargen(porcentaje: number, meta: number): { barra: number; meta: number } {
  const tope = Math.max(meta * 1.5, 1);
  const aPorciento = (n: number) => Math.round(Math.min(100, Math.max(0, (n / tope) * 100)));
  return { barra: aPorciento(porcentaje), meta: aPorciento(meta) };
}

export function textoDeMargen(porcentaje: number): string {
  return `${porcentaje.toLocaleString("es-MX", { maximumFractionDigits: 1 })} %`;
}

/** Qué hacer con un margen corto, en una línea y con lo que de verdad se sabe. `null` si no hay nada que decir. */
export function pistaDeMargen(m: Pick<MargenDeCotizacion, "porcentaje" | "falta" | "sinCosto" | "flojo">): string | null {
  if (m.porcentaje == null) {
    if (!m.sinCosto) return null;
    return `Falta el costo de ${m.sinCosto === 1 ? "1 partida" : `${m.sinCosto} partidas`} para saber cuánto deja.`;
  }
  if (!m.falta || !m.flojo) return null;
  const { etiqueta, porcentaje } = m.flojo;
  const deja = porcentaje < 0 ? `está ${textoDeMargen(-porcentaje)} debajo de su costo` : porcentaje < 0.5 ? "va a costo" : `deja ${textoDeMargen(porcentaje)}`;
  return `Lo que más lo baja es «${etiqueta}»: ${deja}.`;
}

/* ─── Filtros ──────────────────────────────────────────────────────────── */

export const PERIODOS = [
  { id: "7d", label: "Últimos 7 días" },
  { id: "30d", label: "Últimos 30 días" },
  { id: "mes", label: "Este mes" },
  { id: "anio", label: "Este año" },
] as const;
export type Periodo = (typeof PERIODOS)[number]["id"];

export function esPeriodo(valor: unknown): valor is Periodo {
  return PERIODOS.some((p) => p.id === valor);
}

export function etiquetaDePeriodo(id: Periodo): string {
  return PERIODOS.find((p) => p.id === id)!.label;
}

/** La fecha en que nació la cotización (alta o, si falta, emisión). */
export function fechaDeAlta(row: Pick<CotizacionRow, "createdAt" | "issueDate">): string | null {
  return row.createdAt ?? row.issueDate ?? null;
}

export function enPeriodo(row: Pick<CotizacionRow, "createdAt" | "issueDate">, periodo: Periodo | null, ahora = new Date()): boolean {
  if (!periodo) return true;
  const fecha = fechaDeAlta(row);
  const dias = diasDesdeHoy(fecha, ahora);
  if (dias === null) return false;
  if (periodo === "7d") return dias <= 6;
  if (periodo === "30d") return dias <= 29;
  const hoy = llaveDia(ahora);
  const suya = llaveDia(new Date(fecha as string));
  return periodo === "mes" ? suya.slice(0, 7) === hoy.slice(0, 7) : suya.slice(0, 4) === hoy.slice(0, 4);
}

export type Responsable = { id: number; nombre: string };

/** Quienes elaboraron las cotizaciones de la lista (sin repetir, por nombre). */
export function responsablesDe(rows: ReadonlyArray<CotizacionRow>): Responsable[] {
  const vistos = new Map<number, string>();
  for (const r of rows) if (r.elaboro?.id && r.elaboro.nombre) vistos.set(r.elaboro.id, r.elaboro.nombre);
  return [...vistos.entries()].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Lo que una cifra de arriba deja ver al tocarla. */
export type Pendiente = "viejos" | "seguimiento";
export const PENDIENTES: Record<Pendiente, string> = { viejos: "Borradores viejos", seguimiento: "Esperan seguimiento" };

/** En días: cuándo un borrador ya es viejo y cuándo una enviada pide que alguien pregunte. Los dice la API. */
export type Plazos = { viejo: number; seguimiento: number };
export const PLAZOS_RESPALDO: Plazos = { viejo: 15, seguimiento: 3 };

export function estaPendiente(row: Pick<CotizacionRow, "estado" | "updatedAt" | "createdAt" | "sentAt">, cual: Pendiente, ahora = new Date(), plazos = PLAZOS_RESPALDO): boolean {
  const horasDesde = (iso: string | null | undefined) => (iso ? (ahora.getTime() - new Date(iso).getTime()) / 3_600_000 : -1);
  if (cual === "viejos") return row.estado === "BORRADOR" && horasDesde(row.updatedAt ?? row.createdAt) > plazos.viejo * 24;
  return row.estado === "ENVIADA" && horasDesde(row.sentAt) >= plazos.seguimiento * 24;
}

export type FiltrosLista = {
  q: string;
  segmento: string | null;
  periodo: Periodo | null;
  /** Ids de quienes elaboraron; vacío = todos. */
  responsables: number[];
  soloSinProyecto: boolean;
  pendiente: Pendiente | null;
};

export const SIN_FILTROS: FiltrosLista = { q: "", segmento: null, periodo: null, responsables: [], soloSinProyecto: false, pendiente: null };

export function textoCoincide(row: CotizacionRow, q: string): boolean {
  const texto = q.trim().toLowerCase();
  if (!texto) return true;
  return [
    row.folio,
    row.clienteNombre,
    row.clienteEmpresa,
    row.projectName,
    row.elaboro?.nombre,
    ...row.intervinieron.map((p) => `${p.nombre} ${p.siglas}`),
  ]
    .filter(Boolean)
    .some((v) => String(v).toLowerCase().includes(texto));
}

/** Todo menos el estado: las fichas de estado cuentan sobre lo que dejan pasar los demás filtros. */
export function pasaFiltros(row: CotizacionRow, f: FiltrosLista, ahora = new Date(), plazos = PLAZOS_RESPALDO): boolean {
  return (
    (!f.segmento || row.segmento === f.segmento) &&
    enPeriodo(row, f.periodo, ahora) &&
    (!f.responsables.length || (row.elaboro ? f.responsables.includes(row.elaboro.id) : false)) &&
    (!f.soloSinProyecto || faltaSuProyecto(row)) &&
    (!f.pendiente || estaPendiente(row, f.pendiente, ahora, plazos)) &&
    textoCoincide(row, f.q)
  );
}

export function contarPorEstado(rows: ReadonlyArray<CotizacionRow>): Record<EstadoCotizacion, number> {
  const c = Object.fromEntries(ESTADOS.map((e) => [e, 0])) as Record<EstadoCotizacion, number>;
  for (const r of rows) c[r.estado] = (c[r.estado] ?? 0) + 1;
  return c;
}

/** Cuántos filtros hay puestos además de la búsqueda y el estado (el número del botón «Filtros»). */
export function filtrosPuestos(f: FiltrosLista): number {
  return (f.segmento ? 1 : 0) + (f.periodo ? 1 : 0) + (f.responsables.length ? 1 : 0) + (f.soloSinProyecto ? 1 : 0) + (f.pendiente ? 1 : 0);
}

/* ─── Orden y grupos ───────────────────────────────────────────────────── */

export const ORDENES = [
  { id: "recientes", label: "Las más recientes" },
  { id: "monto-desc", label: "Mayor importe" },
  { id: "monto-asc", label: "Menor importe" },
  { id: "margen-asc", label: "Menor margen" },
] as const;
export type Orden = (typeof ORDENES)[number]["id"];

export function esOrden(valor: unknown): valor is Orden {
  return ORDENES.some((o) => o.id === valor);
}

export function ordenar<T extends Pick<CotizacionRow, "total" | "createdAt" | "id" | "margen">>(rows: ReadonlyArray<T>, orden: Orden): T[] {
  const copia = [...rows];
  if (orden === "monto-desc") return copia.sort((a, b) => Number(b.total) - Number(a.total) || b.id - a.id);
  if (orden === "monto-asc") return copia.sort((a, b) => Number(a.total) - Number(b.total) || b.id - a.id);
  // Las que no se pueden medir van al final: no son las de menor margen.
  if (orden === "margen-asc") return copia.sort((a, b) => (a.margen ?? Infinity) - (b.margen ?? Infinity) || b.id - a.id);
  return copia.sort((a, b) => b.id - a.id);
}

export const AGRUPACIONES = [
  { id: "area", label: "Sección" },
  { id: "ninguna", label: "Sin agrupar" },
  { id: "semana", label: "Semana" },
  { id: "cliente", label: "Cliente" },
  { id: "estado", label: "Estado" },
] as const;
export type Agrupacion = (typeof AGRUPACIONES)[number]["id"];

export function esAgrupacion(valor: unknown): valor is Agrupacion {
  return AGRUPACIONES.some((a) => a.id === valor);
}

export type GrupoDeFilas = {
  clave: string;
  titulo: string;
  filas: CotizacionRow[];
  suma: SumaImportes | null;
};

/** Lunes de la semana (México) de una fecha, como día entero. */
function inicioDeSemana(llave: string): number {
  const d = diasEnteros(llave);
  const diaSemana = new Date(d * DIA).getUTCDay(); // 0 = domingo
  return d - ((diaSemana + 6) % 7);
}

function semanaDe(row: CotizacionRow, ahora: Date): { clave: string; titulo: string; orden: number } {
  const alta = fechaDeAlta(row);
  if (!alta || Number.isNaN(new Date(alta).getTime())) return { clave: "sin-fecha", titulo: "Sin fecha", orden: -1 };
  const lunesHoy = inicioDeSemana(llaveDia(ahora));
  const lunesSuyo = inicioDeSemana(llaveDia(new Date(alta)));
  if (lunesSuyo >= lunesHoy) return { clave: "esta", titulo: "Esta semana", orden: 2 };
  if (lunesSuyo === lunesHoy - 7) return { clave: "pasada", titulo: "La semana pasada", orden: 1 };
  return { clave: "antes", titulo: "Antes", orden: 0 };
}

export function esSeccion(valor: unknown): valor is SeccionCotizacion {
  return (SECCIONES as readonly unknown[]).includes(valor);
}

export function esAreaDeCotizacion(valor: unknown): valor is AreaDeCotizacion {
  return esSeccion(valor) && valor !== "SIN_DESTINO";
}

export function seccionDe(row: Pick<CotizacionRow, "seccion">): SeccionCotizacion {
  return row.seccion ?? "SIN_DESTINO";
}

/** Cuántas hay en cada sección. */
export function contarPorSeccion(rows: ReadonlyArray<CotizacionRow>): Record<SeccionCotizacion, number> {
  const c = Object.fromEntries(SECCIONES.map((x) => [x, 0])) as Record<SeccionCotizacion, number>;
  for (const r of rows) c[seccionDe(r)] += 1;
  return c;
}

/** Las de una misma área juntas, sin perder el orden que ya traían: así una página no parte las áreas. */
export function juntarPorArea(rows: ReadonlyArray<CotizacionRow>): CotizacionRow[] {
  return SECCIONES.flatMap((x) => rows.filter((r) => seccionDe(r) === x));
}

/** Las filas en grupos con su subtotal. `ninguna` deja un solo grupo sin título. */
export function agrupar(rows: ReadonlyArray<CotizacionRow>, por: Agrupacion, ahora = new Date()): GrupoDeFilas[] {
  if (por === "ninguna") return rows.length ? [{ clave: "todas", titulo: "", filas: [...rows], suma: sumarImportes(rows) }] : [];
  const grupos = new Map<string, { titulo: string; orden: number; filas: CotizacionRow[] }>();
  for (const r of rows) {
    let clave: string;
    let titulo: string;
    let orden = 0;
    if (por === "semana") {
      const s = semanaDe(r, ahora);
      ({ clave, titulo, orden } = s);
    } else if (por === "cliente") {
      titulo = r.clienteEmpresa || r.clienteNombre || "Sin cliente";
      clave = titulo.trim().toLowerCase();
    } else if (por === "area") {
      clave = seccionDe(r);
      titulo = SECCION_LABEL[seccionDe(r)];
      orden = -SECCIONES.indexOf(seccionDe(r));
    } else {
      clave = r.estado;
      titulo = ESTADO_LABEL[r.estado] ?? r.estado;
      orden = -ESTADOS.indexOf(r.estado);
    }
    const g = grupos.get(clave) ?? { titulo, orden, filas: [] };
    g.filas.push(r);
    grupos.set(clave, g);
  }
  const lista = [...grupos.entries()].map(([clave, g]) => ({ clave, ...g }));
  if (por === "cliente") lista.sort((a, b) => a.titulo.localeCompare(b.titulo, "es"));
  else lista.sort((a, b) => b.orden - a.orden);
  return lista.map((g) => ({ clave: g.clave, titulo: g.titulo, filas: g.filas, suma: sumarImportes(g.filas) }));
}

/* ─── Orden de navegación entre la lista y el detalle ─────────────────── */

const LLAVE_ORDEN = "nexara.cotizaciones.orden";

/** La lista deja el orden en que se vio, para que el detalle diga «3 de 10» y tenga anterior y siguiente. */
export function guardarOrdenDeLista(ids: ReadonlyArray<number>): void {
  try {
    window.sessionStorage.setItem(LLAVE_ORDEN, JSON.stringify(ids.slice(0, 500)));
  } catch {
    /* sin storage: el detalle simplemente no muestra la navegación */
  }
}

export function leerOrdenDeLista(): number[] {
  try {
    const crudo = JSON.parse(window.sessionStorage.getItem(LLAVE_ORDEN) ?? "[]") as unknown;
    return Array.isArray(crudo) ? crudo.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

export type VecinosEnLista = { posicion: number; total: number; anterior: number | null; siguiente: number | null };

/** Dónde está `id` en el orden guardado. `null` si no estaba (se entró por un enlace directo). */
export function vecinosEnLista(id: number, orden: ReadonlyArray<number>): VecinosEnLista | null {
  const i = orden.indexOf(id);
  if (i < 0) return null;
  return { posicion: i + 1, total: orden.length, anterior: i > 0 ? orden[i - 1]! : null, siguiente: i < orden.length - 1 ? orden[i + 1]! : null };
}
