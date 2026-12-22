import { apiRequest } from "@/lib/api-base";

export type UrgenciaBandeja =
  | "ticket_hoy"
  | "comprobacion"
  | "viatico"
  | "vehiculo"
  | "multa"
  | "mantenimiento"
  | "sin_responsable";

export type FilaBandeja = {
  clave: string;
  urgencia: UrgenciaBandeja;
  titulo: string;
  resumen: string;
  accion: string;
  href: string;
  entidadId: number;
  venceHoy?: boolean;
  monto?: number | null;
  createdAt?: string | null;
  fotoUrl?: string;
  /** Todos los papeles del ticket (el que suma y sus respaldos). Una API vieja no lo trae: queda `fotoUrl`. */
  archivos?: string[];
  viaticoId?: number;
  puedeRevisar?: boolean;
  /** Lo que hay que ver antes de aprobarlo. API vieja: no viene. */
  dudas?: string[];
};

export type BandejaResponse = {
  hoy: string;
  items: FilaBandeja[];
  conteo: Record<string, number>;
  iaTicketsDisponible: boolean;
  avisoLimite?: string;
};

export type TicketViatico = {
  id: number;
  tipo: string;
  monto: number;
  estado: string;
  fotoUrl: string;
  archivos?: string[];
  estacionComercio?: string | null;
  fechaLimiteFacturacion?: string | null;
  venceHoy?: boolean;
  puedeFacturar?: boolean;
  viatico?: { id: number; motivo?: string | null; User?: { nombre?: string | null } | null };
};

async function parseError(res: Response) {
  const text = await res.text().catch(() => "");
  if (!text) return `HTTP ${res.status}`;
  try {
    const json = JSON.parse(text);
    return Array.isArray(json?.message) ? json.message.join(", ") : json?.message || text;
  } catch {
    return text;
  }
}

async function getJson<T>(token: string, path: string): Promise<T> {
  const res = await apiRequest(path, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

/** Bandeja unificada de la gestora (y contadora). */
export function fetchBandeja(token: string) {
  return getJson<BandejaResponse>(token, "gestion-viaticos/bandeja");
}

export function fetchMisTickets(token: string) {
  return getJson<TicketViatico[]>(token, "gestion-viaticos/mis-tickets");
}

export function fetchPorFacturar(token: string) {
  return getJson<{ hoy: string; items: TicketViatico[]; puedeFacturarTickets: boolean }>(token, "gestion-viaticos/por-facturar");
}

export async function subirTicket(
  token: string,
  fields: {
    viaticoId: number;
    tipo?: string;
    monto: number;
    fechaHora?: string;
    estacionComercio?: string;
    rfcEmisor?: string;
    puedeFacturar?: boolean;
    fechaLimiteFacturacion?: string;
    actividadId?: number;
    notas?: string;
  },
  foto: File,
) {
  const form = new FormData();
  form.append("viaticoId", String(fields.viaticoId));
  form.append("monto", String(fields.monto));
  if (fields.tipo) form.append("tipo", fields.tipo);
  if (fields.fechaHora) form.append("fechaHora", fields.fechaHora);
  if (fields.estacionComercio) form.append("estacionComercio", fields.estacionComercio);
  if (fields.rfcEmisor) form.append("rfcEmisor", fields.rfcEmisor);
  if (fields.puedeFacturar != null) form.append("puedeFacturar", String(fields.puedeFacturar));
  if (fields.fechaLimiteFacturacion) form.append("fechaLimiteFacturacion", fields.fechaLimiteFacturacion);
  if (fields.actividadId) form.append("actividadId", String(fields.actividadId));
  if (fields.notas) form.append("notas", fields.notas);
  form.append("foto", foto);
  const res = await apiRequest("gestion-viaticos/tickets", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function revisarTicket(
  token: string,
  id: number,
  /** `distinto`: ya se vio que no es el mismo gasto que otro ticket aprobado por el mismo importe. */
  body: { accion: "aprobar" | "rechazar"; motivo?: string; distinto?: boolean },
) {
  const res = await apiRequest(`gestion-viaticos/tickets/${id}/revisar`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await errorConCodigo(res);
  return res.json();
}

/** Cambia un ticket que nadie ha revisado; la API contesta la comprobación ya recalculada. */
async function cambiarTicket(token: string, id: number, que: string, body: Record<string, unknown> = {}) {
  const res = await apiRequest(`gestion-viaticos/tickets/${id}/${que}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await errorConCodigo(res);
  return res.json() as Promise<ComprobacionViatico>;
}

/** Lo que la IA leyó en la foto suelta: `importe` nulo si no pudo, y `mensaje` dice qué hacer. */
export type LecturaDeFoto = { importe: number | null; mensaje: string; revisar?: boolean };

/** Que la IA lea el total de la foto suelta. Solo lo propone: no aprueba ni guarda nada. */
export async function leerFotoDeAntes(token: string, viaticoId: number): Promise<LecturaDeFoto> {
  const res = await apiRequest(`gestion-viaticos/viaticos/${viaticoId}/leer-foto`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw await errorConCodigo(res);
  return res.json() as Promise<LecturaDeFoto>;
}

/** Quien revisa aprueba la foto suelta con el total que se lee, o la rechaza con su motivo: queda entre los tickets. */
export async function registrarFotoDeAntes(
  token: string,
  viaticoId: number,
  /** `distinto`: ya se vio que no es el mismo ticket que otro. */
  body: { accion: "aprobar"; monto: number; distinto?: boolean } | { accion: "rechazar"; motivo: string },
): Promise<ComprobacionViatico> {
  const res = await apiRequest(`gestion-viaticos/viaticos/${viaticoId}/registrar-foto`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await errorConCodigo(res);
  return res.json() as Promise<ComprobacionViatico>;
}

export const corregirTicket = (token: string, id: number, monto: number) => cambiarTicket(token, id, "corregir", { monto });
export const quitarTicket = (token: string, id: number) => cambiarTicket(token, id, "quitar");
/** «Es el mismo gasto»: los dos papeles se quedan y solo uno suma. Sin `otroId`, la API sabe cuál es el otro. */
export const juntarTickets = (token: string, id: number, otroId?: number | null) =>
  cambiarTicket(token, id, "mismo-gasto", otroId ? { otroId } : {});
/** «Es otro gasto»: el respaldo vuelve a sumar y pasa a revisión. */
export const separarTicket = (token: string, id: number) => cambiarTicket(token, id, "otro-gasto");

export async function facturarTicket(
  token: string,
  id: number,
  body: { accion: "facturado" | "no_facturable"; notas?: string },
  files?: { xml?: File; pdf?: File },
) {
  const form = new FormData();
  form.append("accion", body.accion);
  if (body.notas) form.append("notas", body.notas);
  if (files?.xml) form.append("facturaXml", files.xml);
  if (files?.pdf) form.append("facturaPdf", files.pdf);
  const res = await apiRequest(`gestion-viaticos/tickets/${id}/facturar`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function leerTicketIa(token: string, foto: File) {
  const form = new FormData();
  form.append("foto", foto);
  const res = await apiRequest("gestion-viaticos/leer-ticket", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<{
    disponible: boolean;
    mensaje: string | null;
    datos: Record<string, unknown> | null;
  }>;
}

/** Cuánto lleva comprobado un viático y cuánto falta (lo calcula la API). */
export type AvanceComprobacion = {
  entregado: number;
  comprobado: number;
  aprobado: number;
  enRevision: number;
  falta: number;
  excedente: number;
  tickets: number;
  completo: boolean;
  porcentaje: number;
  mensaje: string;
  /** Cuánto va aprobado, en revisión y cuánto falta. API vieja: no viene. */
  desglose?: string;
};

export type TicketComprobacion = {
  id: number;
  tipo: string;
  monto: number;
  fechaHora: string;
  estacionComercio?: string | null;
  fotoUrl: string;
  estado: string;
  motivoRechazo?: string | null;
  dudas: string[];
  /** Es otro papel del gasto de ese ticket (el voucher y la nota): se conserva y no suma. */
  respaldoDeId?: number | null;
  /** Podría ser el mismo gasto que ese ticket: mismo importe y sin datos para saberlo. */
  mismoGastoQue?: number | null;
  /** El número impreso en el ticket (folio, comprobante, operación), si se leyó. */
  folioTicket?: string | null;
  /** Ya está en otro viático, y con cuál se repite. No suma hasta que administración diga que es otro gasto. */
  yaEstaEn?: string | null;
  /** Quien mira lo aprueba o lo rechaza aquí mismo, viendo su foto. */
  puedeAprobar?: boolean;
  puedeCorregir?: boolean;
  puedeQuitar?: boolean;
  puedeJuntar?: boolean;
  puedeSeparar?: boolean;
};

export type ComprobacionViatico = {
  viaticoId: number;
  puedeSubir: boolean;
  puedeRevisar?: boolean;
  iaDisponible: boolean;
  /** La foto suelta de un viático de antes, que nadie ha registrado con su importe. */
  fotoDeAntes?: string | null;
  puedeRegistrarFoto?: boolean;
  avance: AvanceComprobacion;
  tickets: TicketComprobacion[];
};

export function fetchComprobacion(token: string, viaticoId: number) {
  return getJson<ComprobacionViatico>(token, `gestion-viaticos/viaticos/${viaticoId}/comprobacion`);
}

/** Error de la API con su código (p. ej. `TICKET_SIN_TOTAL`: la IA no leyó el total y hay que escribirlo). */
export class ErrorConCodigo extends Error {
  constructor(message: string, readonly code?: string, readonly status?: number) {
    super(message);
  }
}

/** La API pregunta si es el mismo gasto que otro ticket: se contesta antes de aprobar. */
export const preguntaSiSeRepite = (e: unknown): e is ErrorConCodigo => e instanceof ErrorConCodigo && e.code === "POSIBLE_MISMO_GASTO";

/** El motivo que lee quien lo subió, a partir de lo que preguntó la API. */
export const motivoDeRepetido = (aviso: string) =>
  aviso.startsWith("Este ticket ya está") ? aviso.split(/\.\s/)[0].replace(/\.$/, "") : "Es el mismo gasto que otro ticket ya aprobado en este viático";

async function errorConCodigo(res: Response): Promise<ErrorConCodigo> {
  const text = await res.text().catch(() => "");
  try {
    const json = JSON.parse(text);
    const message = Array.isArray(json?.message) ? json.message.join(", ") : json?.message || `HTTP ${res.status}`;
    return new ErrorConCodigo(message, typeof json?.code === "string" ? json.code : undefined, res.status);
  } catch {
    return new ErrorConCodigo(text || `HTTP ${res.status}`, undefined, res.status);
  }
}

/**
 * Sube la foto de un ticket para comprobar: la IA lee el total, la fecha y el comercio. Sin `monto`, la API usa lo
 * leído; si no lo pudo leer contesta `TICKET_SIN_TOTAL` y se vuelve a mandar con el monto escrito (la segunda vez la
 * lectura sale de memoria y no se paga).
 */
export async function subirTicketComprobacion(token: string, viaticoId: number, foto: File, monto?: number) {
  const form = new FormData();
  form.append("viaticoId", String(viaticoId));
  if (monto != null) form.append("monto", String(monto));
  form.append("foto", foto);
  const res = await apiRequest("gestion-viaticos/tickets", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) throw await errorConCodigo(res);
  return res.json() as Promise<{ id: number; monto: number; dudas: string[]; avance: AvanceComprobacion; respaldoDeId?: number | null; yaEstaba?: boolean }>;
}

/** Reporte: solicitado contra aprobado, comprobado y lo que falta, por persona y por mes (Adam, 18-12-2026). */
export type TotalesReporte = {
  viaticos: number;
  solicitado: number;
  aprobado: number;
  noAprobado: number;
  enTramite: number;
  comprobado: number;
  enRevision: number;
  porComprobar: number;
  excedente: number;
  porcentaje: number;
};
export type ReporteViaticos = {
  desde: string;
  hasta: string;
  totales: TotalesReporte;
  personas: (TotalesReporte & { usuarioId: number; nombre: string })[];
  meses: (TotalesReporte & { mes: string })[];
};

export function fetchReporteViaticos(token: string, q: { mes?: string; desde?: string; hasta?: string; usuarioId?: number }) {
  const p = new URLSearchParams();
  if (q.mes) p.set("mes", q.mes);
  if (q.desde) p.set("desde", q.desde);
  if (q.hasta) p.set("hasta", q.hasta);
  if (q.usuarioId) p.set("usuarioId", String(q.usuarioId));
  return getJson<ReporteViaticos>(token, `gestion-viaticos/reporte?${p.toString()}`);
}
