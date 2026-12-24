/**
 * Recibos de nómina firmados (docs/RECIBOS-NOMINA.md, 20-12-2026): cliente del API y reglas de pantalla.
 *
 * La regla de negocio vive en el API (`apps/api/src/employee-payments/recibos`): quién emite, cuándo se manda cada
 * correo, qué firma vale. Aquí solo se lee, se ordena y se dice en palabras de la persona. Las rutas:
 *
 *   me/recibos-nomina                      mis recibos (+ cuántos faltan por firmar)
 *   me/recibos-nomina/:id[/pdf|/firmar]    el recibo, su PDF y la firma
 *   me/recibos-nomina/:id/correos/:c/html  el correo tal como salió
 *   employee-payments/control-semanal/recibos…   los de la semana (dirección y contabilidad con montos)
 */
import { buildApiUrl } from "@/lib/api-base";
import { formatoMonedaMx } from "@/lib/nomina-pago-api";
import { getActiveCompanyId, withTenantHeaders } from "@/lib/tenant";

export const RECIBOS_PATH = "/erp/recibos-nomina";
export const reciboPath = (id: number | string) => `${RECIBOS_PATH}/${id}`;

const MIS_RECIBOS = "me/recibos-nomina";
const SEMANA_RECIBOS = "employee-payments/control-semanal/recibos";

export type EstadoRecibo = "PENDIENTE_FIRMA" | "FIRMADO" | "ANULADO";
export type TipoCorreo = "EMITIDO" | "FIRMADO";
export type ModoCorreo = "real" | "prueba" | "apagado";
export type EstadoCorreo = "ENVIADO" | "ENTREGADO" | "ABIERTO" | "REBOTADO" | "ERROR" | "NO_ENVIADO";

export type PagoDeRecibo = {
  fecha: string;
  monto: number;
  forma: string;
  conComprobante: boolean;
  registroId: number | null;
};

export type CorreoDeRecibo = {
  id: number;
  tipo: TipoCorreo;
  para: string;
  asunto: string;
  modo: ModoCorreo;
  estado: EstadoCorreo;
  enviadoAt: string | null;
  entregadoAt: string | null;
  abiertoAt: string | null;
  error: string | null;
};

/** `ReciboNominaDto` del API (`recibos-nomina.service.ts › dto`). */
export type ReciboNomina = {
  id: number;
  folio: string;
  estado: EstadoRecibo;
  userId: number;
  nombre: string;
  puesto: string | null;
  /** Primer día pagado, `AAAA-MM-DD` (el lunes si es una semana). */
  semana: string;
  /** Último día pagado. */
  fin: string;
  /** «Semana del…» o «Del 1 al 15 de…». Opcional: un API anterior no lo manda. */
  periodo?: string;
  total: number;
  totalLetra: string;
  moneda: string;
  /** Nombre de la empresa tal como sale en el PDF. Opcional: un API anterior no lo manda. */
  empresa?: string;
  /** El texto de conformidad exacto del PDF. Opcional: si falta, se arma con `textoConformidad`. */
  conformidad?: string;
  renglones?: Array<{ concepto: string; detalle?: string | null; importe: number }>;
  pagos: PagoDeRecibo[];
  emitidoAt: string;
  emitidoPor: string;
  firmadoAt: string | null;
  firmaEmpleadoUrl: string | null;
  anuladoAt: string | null;
  motivoAnulacion: string | null;
  huella: string;
  /** La lista de «Mis recibos» llega sin correos; el detalle los trae. */
  correos: CorreoDeRecibo[];
  puedeFirmar: boolean;
  puedeAnular: boolean;
  puedeReenviar: boolean;
};

export type MisRecibos = { items: ReciboNomina[]; pendientes: number };
export type RecibosDeSemana = { items: ReciboNomina[]; puedeEmitir: boolean };

// ─────────────────────────────────────────────────────────────── llamadas

/** Un fallo del API con su código: 409 «ya está firmado», 403 «no es tuyo», 400 «tu firma está vacía». */
export class ErrorDeRecibos extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ErrorDeRecibos";
  }
}

async function mensajeDeError(res: Response): Promise<string> {
  const t = await res.text().catch(() => "");
  if (!t) return `HTTP ${res.status}`;
  try {
    const j = JSON.parse(t) as { message?: string | string[] };
    return Array.isArray(j?.message) ? j.message.join(", ") : j?.message || t;
  } catch {
    return t;
  }
}

async function pedir(token: string, ruta: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(withTenantHeaders({ Authorization: `Bearer ${token}` }));
  const esForm = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (init.body && !esForm) headers.set("Content-Type", "application/json");
  const res = await fetch(buildApiUrl(ruta), { ...init, credentials: "include", headers });
  if (!res.ok) throw new ErrorDeRecibos(await mensajeDeError(res), res.status);
  return res;
}

async function json<T>(token: string, ruta: string, init?: RequestInit): Promise<T> {
  const res = await pedir(token, ruta, init);
  const texto = await res.text();
  return (texto ? JSON.parse(texto) : null) as T;
}

export function misRecibos(token: string): Promise<MisRecibos> {
  return json(token, MIS_RECIBOS);
}

export function verRecibo(token: string, id: number): Promise<ReciboNomina> {
  return json(token, `${MIS_RECIBOS}/${id}`);
}

/** Firma de conformidad: el trazo como PNG y la casilla de «recibí el pago». 409 si ya está firmado o anulado. */
export function firmarRecibo(token: string, id: number, firma: Blob): Promise<ReciboNomina> {
  const form = new FormData();
  form.append("firma", firma, "firma.png");
  form.append("acepto", "true");
  return json(token, `${MIS_RECIBOS}/${id}/firmar`, { method: "POST", body: form });
}

/** El PDF del recibo (con sesión; no tiene liga pública). Lo dibuja el visor pdf.js de la web. */
export async function bajarPdfRecibo(token: string, id: number): Promise<Uint8Array> {
  const res = await pedir(token, `${MIS_RECIBOS}/${id}/pdf`);
  return new Uint8Array(await res.arrayBuffer());
}

/** El correo tal como salió, como HTML para un `<iframe sandbox="" srcDoc>`. */
export async function htmlDeCorreo(token: string, id: number, correoId: number): Promise<string> {
  const res = await pedir(token, `${MIS_RECIBOS}/${id}/correos/${correoId}/html`);
  return res.text();
}

export function recibosDeSemana(token: string, semana: string): Promise<RecibosDeSemana> {
  return json(token, `${SEMANA_RECIBOS}?${new URLSearchParams({ semana })}`);
}

export function emitirRecibo(token: string, b: { semana: string; userId: number }): Promise<ReciboNomina> {
  return json(token, `${SEMANA_RECIBOS}/emitir`, { method: "POST", body: JSON.stringify(b) });
}

export function reenviarRecibo(token: string, id: number): Promise<ReciboNomina> {
  return json(token, `${SEMANA_RECIBOS}/${id}/reenviar`, { method: "POST", body: "{}" });
}

export function anularRecibo(token: string, id: number, motivo: string): Promise<ReciboNomina> {
  return json(token, `${SEMANA_RECIBOS}/${id}/anular`, { method: "POST", body: JSON.stringify({ motivo }) });
}

let empresaEnCache: { clave: string; nombre: string } | null = null;

/**
 * Nombre de la empresa para el texto de conformidad (el API lo congela en el PDF; el recibo no lo trae). Es el que
 * usa el PDF: nombre comercial, si no razón social, si no NEXARA. Si falla la consulta, NEXARA.
 */
export async function nombreEmpresaActiva(token: string): Promise<string> {
  const activa = getActiveCompanyId();
  const clave = `${token.slice(-12)}|${activa ?? ""}`;
  if (empresaEnCache?.clave === clave) return empresaEnCache.nombre;
  try {
    const lista = (await json(token, "company/mine")) as Array<{ id: number; tradeName?: string | null; legalName?: string | null; isPrimary?: boolean }> | null;
    const empresas = Array.isArray(lista) ? lista : [];
    const e = empresas.find((x) => x.id === activa) ?? empresas.find((x) => x.isPrimary) ?? empresas[0];
    const nombre = e?.tradeName?.trim() || e?.legalName?.trim() || "NEXARA";
    empresaEnCache = { clave, nombre };
    return nombre;
  } catch {
    return "NEXARA";
  }
}

// ─────────────────────────────────────────────────────────────── palabras

export const ETIQUETA_RECIBO: Record<EstadoRecibo, string> = {
  PENDIENTE_FIRMA: "Por firmar",
  FIRMADO: "Firmado",
  ANULADO: "Anulado",
};

export const TONO_RECIBO: Record<EstadoRecibo, "warning" | "success" | "neutral"> = {
  PENDIENTE_FIRMA: "warning",
  FIRMADO: "success",
  ANULADO: "neutral",
};

export const ETIQUETA_TIPO_CORREO: Record<TipoCorreo, string> = {
  EMITIDO: "Recibo para firmar",
  FIRMADO: "Recibo firmado",
};

export const ETIQUETA_ESTADO_CORREO: Record<EstadoCorreo, string> = {
  ENVIADO: "Enviado",
  ENTREGADO: "Entregado",
  ABIERTO: "Abierto",
  REBOTADO: "Rebotado",
  ERROR: "Con error",
  NO_ENVIADO: "No se envió",
};

export const TONO_ESTADO_CORREO: Record<EstadoCorreo, "neutral" | "info" | "success" | "danger" | "warning"> = {
  ENVIADO: "info",
  ENTREGADO: "success",
  ABIERTO: "success",
  REBOTADO: "danger",
  ERROR: "danger",
  NO_ENVIADO: "warning",
};

/** El modo en palabras. En prueba el correo NO llegó al empleado: se dice claro, no se disimula. */
export const ETIQUETA_MODO_CORREO: Record<ModoCorreo, string> = {
  real: "Al correo de la persona",
  prueba: "Prueba: no llegó a la persona",
  apagado: "Apagado: no se mandó",
};

export function esRecibo(x: unknown): x is ReciboNomina {
  return Boolean(x) && typeof x === "object" && typeof (x as ReciboNomina).id === "number" && typeof (x as ReciboNomina).folio === "string";
}

/** Por firmar arriba (lo único que pide acción), luego lo más reciente primero. */
export function ordenarRecibos(items: ReadonlyArray<ReciboNomina>): ReciboNomina[] {
  const peso = (r: ReciboNomina) => (r.estado === "PENDIENTE_FIRMA" ? 0 : r.estado === "FIRMADO" ? 1 : 2);
  return [...items].sort((a, b) => peso(a) - peso(b) || b.emitidoAt.localeCompare(a.emitidoAt) || b.id - a.id);
}

/** El recibo que cuenta de una persona en la semana: el que no está anulado. */
export function reciboVigenteDe(items: ReadonlyArray<ReciboNomina>, userId: number): ReciboNomina | null {
  return items.find((r) => r.userId === userId && r.estado !== "ANULADO") ?? null;
}

/**
 * ¿Se le ofrece «Emitir recibo» a esta persona? Solo si quien mira puede emitir, la semana ya quedó pagada completa
 * (saldo en cero y algo pagado) y no tiene un recibo vigente. El API vuelve a decidir; esto solo evita un botón que
 * rebotaría con 409.
 */
export function puedeEmitirA(p: { puedeEmitir: boolean; saldo: number | null | undefined; pagado: number | null | undefined; vigente: ReciboNomina | null }): boolean {
  if (!p.puedeEmitir || p.vigente) return false;
  return (p.saldo ?? 1) <= 0 && (p.pagado ?? 0) > 0;
}

/** Texto corto del recibo de una persona para la tabla de Pago semanal. */
export function estadoDeRecibo(vigente: ReciboNomina | null): { texto: string; tono: "neutral" | "warning" | "success" } {
  if (!vigente) return { texto: "Sin recibo", tono: "neutral" };
  return { texto: ETIQUETA_RECIBO[vigente.estado], tono: TONO_RECIBO[vigente.estado] };
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «14 al 20 de diciembre de 2026» a partir de lunes y domingo (la misma frase y los mismos meses que el PDF). */
export function periodoLargo(inicio: string, fin: string): string {
  const [a1, m1, d1] = inicio.split("-").map(Number);
  const [a2, m2, d2] = fin.split("-").map(Number);
  if (inicio === fin) return `${d1} de ${MESES[m1! - 1]} de ${a1}`;
  if (a1 === a2 && m1 === m2) return `${d1} al ${d2} de ${MESES[m2! - 1]} de ${a2}`;
  if (a1 === a2) return `${d1} de ${MESES[m1! - 1]} al ${d2} de ${MESES[m2! - 1]} de ${a2}`;
  return `${d1} de ${MESES[m1! - 1]} de ${a1} al ${d2} de ${MESES[m2! - 1]} de ${a2}`;
}

/** Cómo se titula el periodo de un recibo. */
export const tituloDeRecibo = (r: Pick<ReciboNomina, "periodo" | "semana" | "fin">): string => r.periodo || `Semana del ${periodoLargo(r.semana, r.fin)}`;

/** Texto que firma la persona: el mismo de `textoConformidad` en el API (va igual en el PDF). */
export function textoConformidad(p: { nombre: string; total: string; totalLetra: string; periodo: string; empresa: string }): string {
  const letra = p.totalLetra.trim().replace(/^\((.*)\)$/, "$1");
  return (
    `Yo, ${p.nombre}, recibí de ${p.empresa} la cantidad de ${p.total} (${letra}) por concepto de mi pago ` +
    `de nómina del periodo ${p.periodo}, con el detalle de este recibo. Estoy de acuerdo con el importe y lo firmo de conformidad.`
  );
}

/**
 * El texto que se firma. Lo manda el API (`conformidad`, el mismo del PDF) y se muestra tal cual; solo si no
 * viene (API anterior) se arma aquí con la empresa que mande el recibo o, en su defecto, la que se consultó.
 */
export function conformidadDe(r: ReciboNomina, empresa: string): string {
  const dado = r.conformidad?.trim();
  if (dado) return dado;
  return textoConformidad({
    nombre: r.nombre,
    total: formatoMonedaMx(r.total),
    totalLetra: r.totalLetra,
    periodo: periodoLargo(r.semana, r.fin),
    empresa: r.empresa?.trim() || empresa,
  });
}

const FECHA_HORA = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  year: "numeric",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/** «20 dic, 09:41 a. m.» en hora de México (con el año si no es el de hoy); vacío si no hay fecha. a. m./p. m. como en todo NEXARA. */
export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const partes = (fecha: Date) => Object.fromEntries(FECHA_HORA.formatToParts(fecha).map((p) => [p.type, p.value]));
  const x = partes(d);
  const esteAnio = partes(new Date()).year;
  const dia = `${x.day} ${String(x.month).replace(".", "")}${x.year !== esteAnio ? ` ${x.year}` : ""}`;
  const periodo = /^p/i.test(String(x.dayPeriod ?? "")) ? "p. m." : "a. m.";
  return `${dia}, ${x.hour}:${x.minute} ${periodo}`;
}

/** Lo que pasó con un correo, en frases cortas y en orden: «Enviado 20 dic, 09:41 · Entregado … · Abierto …». */
export function lineaDeTiempoDeCorreo(c: CorreoDeRecibo): string[] {
  const partes: string[] = [];
  if (c.enviadoAt) partes.push(`Enviado ${fechaHora(c.enviadoAt)}`);
  if (c.entregadoAt) partes.push(`Entregado ${fechaHora(c.entregadoAt)}`);
  if (c.abiertoAt) partes.push(`Abierto ${fechaHora(c.abiertoAt)}`);
  return partes;
}

/** Todos los correos del recibo quedaron sin mandarse porque el envío está apagado (no es una falla de nadie). */
export function correosApagados(correos: ReadonlyArray<CorreoDeRecibo>): boolean {
  return correos.length > 0 && correos.every((c) => c.estado === "NO_ENVIADO" && c.modo === "apagado");
}

/** El error de un correo en español sencillo (lo que guarda el API puede venir de Brevo en inglés). */
export function errorDeCorreo(c: CorreoDeRecibo): string | null {
  if (c.estado === "NO_ENVIADO") return c.error || "No se mandó porque los correos de recibos están apagados.";
  if (c.estado === "REBOTADO" || c.estado === "ERROR") return c.error || "El correo no llegó.";
  return null;
}
