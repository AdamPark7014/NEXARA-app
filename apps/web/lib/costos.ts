/**
 * NEXARA · Costos (libro de costos, tarifas y bandeja de horas sin proyecto).
 *
 * Contrato con `/api/costos/**` y las reglas puras de las pantallas, probadas en `costos.spec.ts`.
 * Los porcentajes de los parámetros viajan como fracción (0.25 = 25 %); los de margen, como 0–100.
 * Ver `docs/COSTOS-PRECIOS-UNITARIOS.md`.
 */
import { erpFetch } from "@/lib/erp-api";

const API = "/costos";

const json = (cuerpo: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(cuerpo) });

/* ── Tipos ────────────────────────────────────────────────────────────────── */

export type Acceso = { veTodo: boolean; puedeLigar: boolean };

export type TipoLiga = "PROYECTO" | "COTIZACION" | "INTERNA";

export type Sugerencia = { tipo: TipoLiga; id: number | null; nombre: string; motivo: string; fuente: "REGLA" | "IA" };

export type FilaPorLigar = {
  activityId: number;
  folio: string;
  titulo: string;
  coreKind: string | null;
  cliente: string | null;
  horas: number;
  personas: number;
  dias: number;
  /** Quién la trabajó, de quien más horas puso a quien menos. */
  gente: PersonaDeFila[];
  /** Primer y último instante trabajado, y sus días en el calendario de la empresa. */
  inicio: string;
  fin: string;
  dia: string;
  ultimoDia: string;
  sugerencia: Sugerencia | null;
  /** Solo lo recibe quien ve costos. */
  costo?: number;
};

export type PersonaDeFila = { id: number; nombre: string; avatarUrl: string | null };

/** Una actividad que ya se ligó a mano: a dónde quedó, quién lo decidió y cuándo. */
export type FilaLigada = Omit<FilaPorLigar, "sugerencia"> & {
  liga: { tipo: TipoLiga; id: number | null; nombre: string; por: string | null; cuando: string | null };
};

export type Candidato = { tipo: "PROYECTO" | "COTIZACION"; id: number; nombre: string; clientId?: number | null; cliente?: string | null; estado?: string | null };

export type Periodo = "este-mes" | "mes-anterior" | "todo";

export type MesDeCostos = { anio: number; mes: number } | null;

export type Bandeja = {
  periodo: Periodo;
  /** El mes que se está viendo; `null` cuando es todo. */
  mes: MesDeCostos;
  resumen: {
    horasTotal: number;
    horasLigadas: number;
    horasPorLigar: number;
    actividades: number;
    pctLigado: number | null;
    conSugerencia: number;
    ligadasAMano: number;
    /** Lo que cuestan las horas sin ligar, y cuántas valen cero por falta de sueldo. Solo para quien ve costos. */
    costoPorLigar?: number;
    horasSinTarifa?: number;
  };
  iaDisponible: boolean;
  filas: FilaPorLigar[];
  candidatos: Candidato[];
};

export type Parametros = {
  anio: number;
  ps: number;
  psValidado: boolean;
  otrosDias: number;
  aguinaldoDias: number;
  primaVacacional: number;
  kh: number;
  ks: number;
  indirectoPct: number | null;
  tasaInteres: number | null;
  notas: string | null;
  guardado: boolean;
  actualizadoEn: string | null;
};

export type Categoria = {
  id: number;
  clave: string;
  nombre: string;
  tipo: "DIRECTO" | "INDIRECTO";
  activo: boolean;
  sueldoSemanalRef: number | null;
  personas: number;
  costoHora: number | null;
  origenTarifa: "REFERENCIA" | "PROMEDIO";
};

export type PersonaTarifa = {
  userId: number;
  nombre: string;
  puesto: string | null;
  categoriaId: number | null;
  categoriaAsignada: boolean;
  psPropio: number | null;
  sueldoSemanal: number;
  vacacionesDias: number;
  fsr: number;
  costoHora: number;
  sinSueldo: boolean;
};

export type TarifaEquipo = {
  d: number;
  im: number;
  sm: number;
  mn: number;
  co: number;
  lb: number;
  n: number;
  otros: number;
  fijos: number;
  consumos: number;
  total: number;
};

export type UnidadEquipo = "KM" | "HORA" | "DIA";

export type DatosEquipo = {
  tipo: "VEHICULO" | "HERRAMIENTA";
  nombre: string;
  unidad: UnidadEquipo;
  vehicleId?: number | null;
  toolId?: number | null;
  valor: number;
  valorLlantas?: number;
  rescatePct?: number;
  vidaUnidades: number;
  unidadesAnio: number;
  tasaInteres?: number;
  primaSeguro?: number;
  ko?: number;
  rendimiento?: number;
  precioCombustible?: number;
  costoAceite?: number;
  aceiteCadaUnidades?: number;
  vidaLlantasUnidades?: number;
  otrosAnuales?: number;
  notas?: string | null;
};

export type Equipo = DatosEquipo & { id: number; tarifa: TarifaEquipo };

export type Tarifas = {
  anio: number;
  parametros: Parametros;
  factor: { tp: number; tl: number; tpTl: number; fsr: number; diasHabiles: number; festivosEnDiaHabil: number; vacacionesDias: number };
  categorias: Categoria[];
  personas: PersonaTarifa[];
  equipos: Equipo[];
  vehiculos: Array<{ id: number; nombre: string; placas: string | null }>;
  herramientas: Array<{ id: number; nombre: string; codigo: string | null }>;
  avisos: { psSinValidar: boolean; personasSinSueldo: number; personasSinCategoria: number; vehiculosSinFicha: number };
};

export type Rubro = "MATERIAL" | "MANO_OBRA" | "VEHICULO" | "HERRAMIENTA" | "VIATICO_GASTO" | "SUBCONTRATO";

export type Margen = { importe: number; pct: number | null };

export type MovimientoCostoProyecto = { origen: string; fecha: string; actividadId: number | null; cantidad: number; unidad: string; importe: number; nota: string | null };

export type CostosProyecto = {
  proyecto: { id: number; titulo: string; cotizacion: string | null; cotizacionId: number | null };
  venta: number | null;
  costoReal?: number;
  avance?: number | null;
  costoAlTerminar?: number | null;
  rubros: Array<{ rubro: Rubro; etiqueta: string; cotizado: number | null; real: number; diferencia?: number | null; consumidoPct?: number | null; movimientos?: MovimientoCostoProyecto[] }>;
  directo: { cotizado: number | null; real: number };
  indirecto: { pct: number | null; cotizado: number | null; real: number | null };
  margen: { cotizado: Margen | null; hoy: Margen | null };
  manoDeObra: { horas: number; categorias: Array<{ categoria: string; horas: number; importe: number }> | null };
  vehiculos?: {
    km: number;
    importe: number;
    otros: number;
    viajes: Array<{ fecha: string; actividad: string | null; vehiculo: string | null; km: number; importe: number }>;
    desglose: Array<{ nombre: string; importe: number }>;
  };
  avisos: {
    sinCotizacion: boolean;
    sinVenta: boolean;
    partidasSinCosto: number;
    partidas: number;
    indirectoSinCapturar: boolean;
    sesionesSinSueldo: number;
    sesionesRecortadas: number;
    salidasSinCosto: number;
    psSinValidar: boolean;
  };
  acceso: { detalle: boolean };
};

export type ListaProyectos = {
  proyectos: Array<{
    id: number;
    titulo: string;
    estado: string;
    cliente: string | null;
    cotizacion: string | null;
    venta: number | null;
    costo: number;
    real: Record<Rubro, number>;
    margen: Margen | null;
    margenCotizado?: Margen | null;
    semaforoMargen?: "verde" | "ambar" | "rojo" | null;
    sobrecosto?: boolean;
    /** La API lo pone cuando quien pide no ve el dinero de ese proyecto (montos en `null`). */
    montosOcultos?: boolean;
  }>;
  conSobrecosto?: number;
  sinLigar?: { etiqueta: "Sin ligar"; importe: number; movimientos: MovimientoCostoProyecto[] };
  cotizacionesSinProyecto: Array<{
    id: number;
    folio: string;
    nombre: string;
    clienteId: number | null;
    costo: number;
    real: Record<Rubro, number>;
  }>;
  manoDeObra: {
    horas: number;
    importe: number;
    horasSinLigar: number;
    importeSinLigar: number;
    horasInternas: number;
    importeInterno: number;
  };
};

/* ── API ──────────────────────────────────────────────────────────────────── */

export const getAcceso = (token: string) => erpFetch<Acceso>(`${API}/acceso`, token);

export const getBandeja = (token: string, periodo: Periodo) =>
  erpFetch<Bandeja>(`${API}/por-ligar?periodo=${periodo}`, token);

export type Ligadas = { periodo: Periodo; mes: MesDeCostos; total: number; filas: FilaLigada[] };

/** Lo que ya se ligó a mano, lo último primero: aquí se corrige una liga equivocada. */
export const getLigadas = (token: string, periodo: Periodo) => erpFetch<Ligadas>(`${API}/por-ligar/ligadas?periodo=${periodo}`, token);

/** `cambiar`: mover a propósito una que ya estaba ligada. Sin él, la que otra persona ya ligó no se encima. */
export const ligarActividad = (token: string, activityId: number, tipo: TipoLiga, id?: number | null, cambiar = false) =>
  erpFetch<{ ok: true }>(`${API}/por-ligar/${activityId}`, token, json({ tipo, id: id ?? null, ...(cambiar ? { cambiar } : {}) }));

export type SugerenciaDeLiga = {
  pendiente: boolean;
  sugerencia: Sugerencia | null;
  proyectos: Array<{ id: number; nombre: string }>;
};

/** Para preguntar una vez de qué proyecto es una actividad suelta. Solo reglas, sin IA. */
export const getSugerenciaDeLiga = (token: string, activityId: number) =>
  erpFetch<SugerenciaDeLiga>(`${API}/por-ligar/${activityId}/sugerencia`, token);

export const deshacerLiga = (token: string, activityId: number) =>
  erpFetch<{ ok: true }>(`${API}/por-ligar/${activityId}`, token, { method: "DELETE" });

export type ResultadoIa = { consultadas: number; sugeridas: number; quedan: number; fallo: boolean; iaDisponible: boolean };

export const sugerirConIa = (token: string, periodo: Periodo) =>
  erpFetch<ResultadoIa>(`${API}/por-ligar/sugerir`, token, json({ periodo }));

export const getTarifas = (token: string, anio?: number) =>
  erpFetch<Tarifas>(`${API}/tarifas${anio ? `?anio=${anio}` : ""}`, token);

export const guardarParametros = (token: string, anio: number, cambios: Partial<Parametros>) =>
  erpFetch<Parametros>(`${API}/parametros/${anio}`, token, json(cambios, "PUT"));

export const editarCategoria = (
  token: string,
  id: number,
  cambios: { nombre?: string; tipo?: string; sueldoSemanalRef?: number | null },
) => erpFetch(`${API}/categorias/${id}`, token, json(cambios, "PATCH"));

export const asignarPersona = (
  token: string,
  userId: number,
  cambios: { categoriaId?: number | null; psPropio?: number | null },
) => erpFetch(`${API}/personas/${userId}`, token, json(cambios, "PUT"));

export const crearEquipo = (token: string, datos: DatosEquipo) => erpFetch<Equipo>(`${API}/fichas`, token, json(datos));

export const editarEquipo = (token: string, id: number, datos: Partial<DatosEquipo>) =>
  erpFetch<Equipo>(`${API}/fichas/${id}`, token, json(datos, "PATCH"));

export const quitarEquipo = (token: string, id: number) => erpFetch(`${API}/fichas/${id}`, token, { method: "DELETE" });

/** Deshacer «Quitar»: la ficha no se borró, solo dejó de contar. */
export const regresarEquipo = (token: string, id: number) => erpFetch<Equipo>(`${API}/fichas/${id}`, token, json({ activo: true }, "PATCH"));

export const recalcularLibro = (token: string) =>
  erpFetch<{ creados: number; actualizados: number; borrados: number; total: number }>(`${API}/recalcular`, token, { method: "POST" });

export const getListaProyectos = (token: string, resumen = false) => erpFetch<ListaProyectos>(`${API}/proyectos${resumen ? "?resumen=1" : ""}`, token);

export const getCostosProyecto = (token: string, id: number) => erpFetch<CostosProyecto>(`${API}/proyectos/${id}`, token);

/* ── Reglas puras ─────────────────────────────────────────────────────────── */

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const MXN2 = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NUM = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 });

export const pesos = (n: number | null | undefined) => (n == null ? "—" : MXN.format(n));
export const pesos2 = (n: number | null | undefined) => (n == null ? "—" : MXN2.format(n));
export const horas = (n: number | null | undefined) => (n == null ? "—" : `${NUM.format(n)} h`);
export const pct = (n: number | null | undefined) => (n == null ? "—" : `${NUM.format(n)} %`);

/** Fracción a texto de porcentaje para un campo («0.25» → «25»). */
export const fraccionATexto = (f: number | null | undefined) =>
  f == null ? "" : String(Math.round(f * 10000) / 100);

/** Texto de porcentaje a fracción; vacío o inválido, null. */
export function textoAFraccion(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (!limpio) return null;
  const n = Number(limpio);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 10000 : null;
}

export type Tono = "ok" | "atencion" | "mal" | "neutro";

/** Real contra cotizado: en verde hasta el 100 %, en ámbar hasta 115 %, y en rojo después. */
export function tonoDeAvance(real: number, cotizado: number | null): Tono {
  if (cotizado == null || cotizado <= 0) return "neutro";
  const r = real / cotizado;
  if (r <= 1) return "ok";
  return r <= 1.15 ? "atencion" : "mal";
}

/** La barra pone el 100 % a dos tercios del ancho, para que se vea cuánto se pasó. */
export function anchoDeBarra(real: number, cotizado: number | null): number {
  if (cotizado == null || cotizado <= 0) return 0;
  return Math.max(0, Math.min(100, ((real / cotizado) * 100) / 1.5));
}

export const pctDeAvance = (real: number, cotizado: number | null): number | null =>
  cotizado == null || cotizado <= 0 ? null : Math.round((real / cotizado) * 100);

/** Tono de un margen: bajo 5 % es rojo; negativo también. */
export function tonoDeMargen(p: number | null | undefined): Tono {
  if (p == null) return "neutro";
  if (p < 5) return "mal";
  return p < 15 ? "atencion" : "ok";
}

const ZONA = "America/Mexico_City";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «diciembre», o «diciembre de 2025» si no es de este año. */
export function nombreDeMes(m: MesDeCostos, hoy = new Date()): string | null {
  if (!m) return null;
  const anio = Number(hoy.toLocaleDateString("en-CA", { timeZone: ZONA }).slice(0, 4));
  return m.anio === anio ? MESES[m.mes - 1] : `${MESES[m.mes - 1]} de ${m.anio}`;
}

/** «15 dic», con el año si no es el actual. */
function diaCorto(dia: string, conMes: boolean, hoy: Date): string {
  const [y, m, d] = dia.split("-").map(Number);
  const anio = Number(hoy.toLocaleDateString("en-CA", { timeZone: ZONA }).slice(0, 4));
  return [String(d), conMes ? MESES[m - 1].slice(0, 3) : null, conMes && y !== anio ? String(y) : null].filter(Boolean).join(" ");
}

const reloj = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-MX", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).replace(/^0(?=\d:)/, "");

/** Cuándo se trabajó: «15 dic · 9:00 a 12:00», o «15 al 18 dic · 3 días» si fueron varios. */
export function cuandoSeTrabajo(f: Pick<FilaPorLigar, "inicio" | "fin" | "dia" | "ultimoDia" | "dias">, hoy = new Date()): string {
  if (f.dias <= 1) return `${diaCorto(f.dia, true, hoy)} · ${reloj(f.inicio)} a ${reloj(f.fin)}`;
  const mismoMes = f.dia.slice(0, 7) === f.ultimoDia.slice(0, 7);
  return `${diaCorto(f.dia, !mismoMes, hoy)} al ${diaCorto(f.ultimoDia, true, hoy)} · ${f.dias} días`;
}

/** «Roberto Vivanco» o «Roberto Vivanco y 2 más». */
export function quienLaTrabajo(f: Pick<FilaPorLigar, "gente" | "personas">): string {
  const [primera] = f.gente;
  if (!primera) return f.personas === 1 ? "1 persona" : `${f.personas} personas`;
  return f.personas > 1 ? `${primera.nombre} y ${f.personas - 1} más` : primera.nombre;
}

const ESTADO_COTIZACION: Record<string, string> = {
  APPROVED: "Cotización aceptada",
  SENT: "Cotización enviada",
  DRAFT: "Cotización en borrador",
};

/** El renglón chico de cada destino: «Proyecto · IPADE», «Cotización aceptada · Colegio Andes». */
export function detalleDeCandidato(c: Pick<Candidato, "tipo" | "cliente" | "estado">): string {
  const que = c.tipo === "PROYECTO" ? "Proyecto" : (ESTADO_COTIZACION[String(c.estado ?? "")] ?? "Cotización");
  return [que, c.cliente].filter(Boolean).join(" · ");
}

/**
 * Los destinos en el orden en que se eligen: el que ya tiene o se le sugiere, los que nombra su cliente y el resto como
 * los manda el servidor (los proyectos y lo más nuevo primero).
 */
export function ordenarCandidatos(lista: readonly Candidato[], elegido: { tipo: TipoLiga; id: number | null } | null, cliente: string | null): Candidato[] {
  const deQuien = quitarAcentos(cliente ?? "");
  const peso = (c: Candidato) => {
    if (elegido && c.tipo === elegido.tipo && c.id === elegido.id) return 0;
    const suyo = quitarAcentos(c.cliente ?? "");
    return suyo.length > 2 && deQuien.includes(suyo) ? 1 : 2;
  };
  return lista.map((c, i) => ({ c, i, p: peso(c) })).sort((a, b) => a.p - b.p || a.i - b.i).map((x) => x.c);
}

export function filtrarCandidatos(lista: readonly Candidato[], texto: string, tope = 40): Candidato[] {
  const q = quitarAcentos(texto);
  const salida = q ? lista.filter((c) => quitarAcentos(`${c.nombre} ${c.cliente ?? ""}`).includes(q)) : lista;
  return salida.slice(0, tope);
}

function quitarAcentos(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** Liga para abrir un proyecto ya con su cotización; el formulario lee estos parámetros. */
export function rutaProyectoDesdeCotizacion(cotizacionId: number, clienteId?: number | null): string {
  const qs = new URLSearchParams({ cotizacionId: String(cotizacionId) });
  if (clienteId) qs.set("clienteId", String(clienteId));
  return `/erp/proyectos/nuevo?${qs.toString()}`;
}
