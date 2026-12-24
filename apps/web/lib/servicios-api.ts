/**
 * Servicios (vertiente 2, 14-12-2026): cliente de la API `/api/servicios`.
 * La regla de negocio vive en la API (`apps/api/src/servicios/servicios-reglas.ts`); aquí solo
 * tipos, llamadas y etiquetas.
 */
import { apiRequest } from "@/lib/api-base";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import { withTenantHeaders } from "@/lib/tenant";
import type { Tone } from "@/components/base";
import type { CajaApi, EventoCaja, Ficha, VistaCaja } from "@/lib/caja-fuerte";

export type EstadoTicket = "ABIERTO" | "ASIGNADO" | "EN_SITIO" | "RESUELTO" | "CERRADO" | "CANCELADO";
export type Prioridad = "BAJA" | "NORMAL" | "ALTA" | "URGENTE";
export type Categoria = "POS" | "CCTV" | "RED" | "COMPUTO" | "ACCESO" | "ELECTRICO" | "OTRO";

export const ESTADO_ETIQUETA: Record<EstadoTicket, string> = {
  ABIERTO: "Sin asignar",
  ASIGNADO: "Asignado",
  EN_SITIO: "En sitio",
  RESUELTO: "Resuelto",
  CERRADO: "Cerrado",
  CANCELADO: "Cancelado",
};
export const ESTADO_TONO: Record<EstadoTicket, Tone> = {
  ABIERTO: "warning",
  ASIGNADO: "info",
  EN_SITIO: "violet",
  RESUELTO: "success",
  CERRADO: "neutral",
  CANCELADO: "neutral",
};
export const PRIORIDAD_ETIQUETA: Record<Prioridad, string> = { BAJA: "Baja", NORMAL: "Normal", ALTA: "Alta", URGENTE: "Urgente" };
export const PRIORIDAD_TONO: Record<Prioridad, Tone> = { BAJA: "neutral", NORMAL: "outline", ALTA: "warning", URGENTE: "danger" };
export const CATEGORIA_ETIQUETA: Record<Categoria, string> = {
  POS: "Punto de venta",
  CCTV: "Cámaras",
  RED: "Red y cableado",
  COMPUTO: "Cómputo",
  ACCESO: "Control de acceso",
  ELECTRICO: "Eléctrico",
  OTRO: "Otro",
};
export const CATEGORIAS = Object.keys(CATEGORIA_ETIQUETA) as Categoria[];
export const PRIORIDADES = Object.keys(PRIORIDAD_ETIQUETA) as Prioridad[];

export type Persona = { id: number; nombre: string };
/** `atiende`: su puesto le deja abrir Servicios, así que se le puede asignar un ticket. */
export type PersonaDeServicio = Persona & { rol: string | null; atiende?: boolean };
export type PersonaConFoto = Persona & { avatarUrl?: string | null };

export type ClienteFila = {
  id: number;
  nombre: string;
  prefijo: string;
  encargado: Persona | null;
  sucursales: number;
  tickets: number;
  abiertos: number;
  urgentes: number;
  conAcceso: boolean;
};

export type TicketFila = {
  id: number;
  folio: string;
  titulo: string;
  categoria: Categoria;
  prioridad: Prioridad;
  estado: EstadoTicket;
  origen: string;
  cliente: { id: number; nombre: string };
  sucursal: { id: number; nombre: string; clave: string | null; ciudad: string | null } | null;
  atiende: PersonaConFoto | null;
  fotos: number;
  creado: string;
  resueltoEn: string | null;
  /** Tiempo límite por prioridad (19-12) y si ya pasó sin resolverse. */
  limite?: string;
  vencido?: boolean;
  /** Su límite es hoy y todavía está a tiempo. */
  venceHoy?: boolean;
};

export type ResumenTickets = {
  abiertos: number;
  vencenHoy: number;
  vencidos: number;
  sinAsignar: number;
  enSitio: number;
  /** Resueltos que esperan su visto bueno. */
  porCerrar: number;
  /** De levantado a resuelto, en los últimos `diasCierreMedio` días; `null` si no hay ninguno. */
  cierreMedioMin: number | null;
  resueltos: number;
  diasCierreMedio: number;
};

export type Panel = {
  nivel: "gestion" | "tecnico";
  administraAccesos: boolean;
  archivados: number;
  clientes: ClienteFila[];
  misTickets: TicketFila[];
};

export type Acceso = { correo: string | null; activo: boolean; ultimoAcceso: string | null };

export type SucursalFila = {
  id: number;
  clave: string | null;
  nombre: string;
  direccion: string | null;
  ciudad: string | null;
  estado: string | null;
  contactoNombre: string | null;
  contactoTelefono: string | null;
  activa: boolean;
  acceso: Acceso;
  abiertos: number;
  tickets: number;
};

export type ClienteFicha = {
  id: number;
  nombre: string;
  prefijo: string;
  razonSocial: string | null;
  rfc: string | null;
  contactoNombre: string | null;
  contactoCorreo: string | null;
  contactoTelefono: string | null;
  encargado: Persona | null;
  archivadoEn: string | null;
  ultimoFolio: number;
  acceso: Acceso;
  administraAccesos: boolean;
  tickets: Partial<Record<EstadoTicket, number>>;
  viaticos: { cuantos: number; solicitado: number; aprobado: number };
  sucursales: SucursalFila[];
};

/** Contra la dirección de la sucursal; «sin_referencia» si la sucursal no tiene sus coordenadas. */
export type UbicacionDeVisita = { estado: "en_sitio" | "lejos" | "sin_referencia"; distanciaM: number | null };
export type Visita = {
  id: number;
  persona: string;
  avatarUrl?: string | null;
  usuarioId?: number;
  entrada: string;
  salida: string | null;
  minutos: number;
  nota: string | null;
  gpsEntrada?: UbicacionDeVisita | null;
  gpsSalida?: UbicacionDeVisita | null;
  /** Nadie marcó la salida: se cerró con la de la jornada. */
  salidaSola?: boolean;
};
export type Evidencia = { id: number; momento: "ANTES" | "DESPUES"; url: string; nota: string | null; creado: string; visitaId?: number | null };
export type Evento = { tipo: string; detalle: string | null; autor: string | null; fecha: string };

export type TicketDetalle = {
  id: number;
  folio: string;
  titulo: string;
  descripcion: string | null;
  categoria: Categoria;
  prioridad: Prioridad;
  estado: EstadoTicket;
  origen: string;
  levantadoPor: string | null;
  creado: string;
  asignadoEn: string | null;
  resueltoEn: string | null;
  cerradoEn: string | null;
  resolucion: string | null;
  calificacion: number | null;
  comentarioCliente: string | null;
  canceladoMotivo: string | null;
  cliente: { id: number; nombre: string; prefijo: string };
  sucursal: { id: number; nombre: string; clave: string | null; direccion: string | null; ciudad: string | null } | null;
  atiende: PersonaConFoto | null;
  limite?: string;
  vencido?: boolean;
  minutosEnSitio: number;
  visitas: Visita[];
  evidencias: Evidencia[];
  eventos: Evento[];
  viaticos: Array<{ id: number; monto: number; estatus: string; categoria: string | null; persona: string }>;
  puedeGestionar?: boolean;
  /** El visto bueno lo da otra persona de gestión, no quien lo atendió. */
  puedeCerrar?: boolean;
  miVisitaAbierta?: number | null;
};

export type ViaticoFila = {
  id: number;
  persona: string;
  origen: string;
  categoria: string | null;
  monto: number;
  aprobado: number | null;
  comprobado: number | null;
  estatus: string;
  motivo: string | null;
  fecha: string;
  ticket: { id: number; folio: string } | null;
  estanciaId: number | null;
};
export type Estancia = {
  id: number;
  nombre: string;
  ciudad: string | null;
  desde: string;
  hasta: string;
  periodicidad: "DIARIO" | "SEMANAL";
  montoPorPeriodo: number;
  personas: Persona[];
  porPersona: number;
};

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const serviciosApi = {
  panel: (t: string) => erpFetch<Panel>("/servicios/panel", t),
  personas: (t: string) => erpFetch<PersonaDeServicio[]>("/servicios/personas", t),
  archivados: (t: string) => erpFetch<Array<{ id: number; nombre: string; prefijo: string; archivadoEn: string; tickets: number }>>("/servicios/archivados", t),
  crearCliente: (t: string, b: Record<string, unknown>) => erpFetch<{ id: number; prefijo: string }>("/servicios/clientes", t, json(b)),
  cliente: (t: string, id: number) => erpFetch<ClienteFicha>(`/servicios/clientes/${id}`, t),
  editarCliente: (t: string, id: number, b: Record<string, unknown>) =>
    erpFetch(`/servicios/clientes/${id}`, t, { method: "PATCH", body: JSON.stringify(b) }),
  archivar: (t: string, id: number) => erpFetch(`/servicios/clientes/${id}/archivar`, t, json({})),
  reactivar: (t: string, id: number) => erpFetch(`/servicios/clientes/${id}/reactivar`, t, json({})),
  borrar: (t: string, id: number) => erpFetch(`/servicios/clientes/${id}`, t, { method: "DELETE" }),
  accesoCliente: (t: string, id: number, b: Record<string, unknown>) =>
    erpFetch(`/servicios/clientes/${id}/acceso`, t, { method: "PUT", body: JSON.stringify(b) }),
  crearSucursal: (t: string, clienteId: number, b: Record<string, unknown>) =>
    erpFetch<{ id: number }>(`/servicios/clientes/${clienteId}/sucursales`, t, json(b)),
  editarSucursal: (t: string, id: number, b: Record<string, unknown>) =>
    erpFetch(`/servicios/sucursales/${id}`, t, { method: "PATCH", body: JSON.stringify(b) }),
  accesoSucursal: (t: string, id: number, b: Record<string, unknown>) =>
    erpFetch(`/servicios/sucursales/${id}/acceso`, t, { method: "PUT", body: JSON.stringify(b) }),
  tickets: (t: string, q: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") p.set(k, String(v));
    return erpFetch<TicketFila[]>(`/servicios/tickets?${p.toString()}`, t);
  },
  resumenTickets: (t: string) => erpFetch<ResumenTickets>("/servicios/tickets/resumen", t),
  crearTicket: (t: string, b: Record<string, unknown>) => erpFetch<{ id: number; folio: string }>("/servicios/tickets", t, json(b)),
  ticket: (t: string, id: number) => erpFetch<TicketDetalle>(`/servicios/tickets/${id}`, t),
  asignar: (t: string, id: number, atiendeId: number) => erpFetch(`/servicios/tickets/${id}/asignar`, t, json({ atiendeId })),
  entrada: (t: string, id: number, b: Record<string, unknown>) => erpFetch(`/servicios/tickets/${id}/entrada`, t, json(b)),
  salida: (t: string, id: number, b: Record<string, unknown>) => erpFetch(`/servicios/tickets/${id}/salida`, t, json(b)),
  resolver: (t: string, id: number, nota: string) => erpFetch(`/servicios/tickets/${id}/resolver`, t, json({ nota })),
  accion: (t: string, id: number, accion: "cerrar" | "reabrir" | "cancelar", motivo?: string) =>
    erpFetch(`/servicios/tickets/${id}/${accion}`, t, json({ motivo })),
  viaticos: (t: string, clienteId: number) => erpFetch<{ viaticos: ViaticoFila[]; estancias: Estancia[] }>(`/servicios/clientes/${clienteId}/viaticos`, t),
  crearViatico: (t: string, b: Record<string, unknown>) => erpFetch<{ id: number }>("/servicios/viaticos", t, json(b)),
  crearEstancia: (t: string, clienteId: number, b: Record<string, unknown>) =>
    erpFetch<{ id: number; porPersona: number; total: number }>(`/servicios/clientes/${clienteId}/estancias`, t, json(b)),
  async subirFoto(token: string, ticketId: number, momento: "ANTES" | "DESPUES", archivo: File) {
    const cuerpo = new FormData();
    cuerpo.append("momento", momento);
    cuerpo.append("foto", archivo, archivo.name);
    const headers = withTenantHeaders({ Authorization: `Bearer ${token}` });
    const res = await apiRequest(`/servicios/tickets/${ticketId}/evidencias`, { method: "POST", body: cuerpo, headers, credentials: "include" });
    if (!res.ok) throw new Error((await res.text().catch(() => "")) || `HTTP ${res.status}`);
    return (await res.json()) as { id: number; url: string };
  },
};

/**
 * Caja fuerte del cliente, del lado de Nexara. La ficha de 5 minutos viaja en el cuerpo, nunca en la URL; los errores
 * llegan ya en palabras para la pantalla.
 */
/** Sala del cliente en el Chat: la crea o la pone al día y devuelve su canal (`/erp/chat?channel=`). */
export function abrirSalaCliente(t: string, clienteId: number) {
  return erpFetch<{ channelId: number }>(`/servicios/clientes/${clienteId}/sala`, t).catch((e: unknown) =>
    Promise.reject(new Error(mensajeError(e, "No se pudo abrir la sala"))),
  );
}

/** Sala del proyecto en el Chat (`proyecto-<id>`): igual que la del cliente, desde la ficha del proyecto. */
export function abrirSalaProyecto(t: string, proyectoId: number) {
  return erpFetch<{ channelId: number }>(`/chat/salas/proyecto/${proyectoId}`, t).catch((e: unknown) =>
    Promise.reject(new Error(mensajeError(e, "No se pudo abrir la sala"))),
  );
}

export function cajaNexara(t: string, clienteId: number): CajaApi {
  const base = `/servicios/clientes/${clienteId}/caja`;
  const en = <T,>(p: Promise<T>) => p.catch((e: unknown) => Promise.reject(new Error(mensajeError(e, "No se pudo completar"))));
  const envia = <T,>(ruta: string, cuerpo: unknown, metodo = "POST") => en(erpFetch<T>(ruta, t, { method: metodo, body: JSON.stringify(cuerpo) }));
  return {
    modo: "nexara",
    vista: () => en(erpFetch<VistaCaja>(base, t)),
    bitacora: () => en(erpFetch<EventoCaja[]>(`${base}/bitacora`, t)),
    pedirCodigo: (contrasena) => envia("/servicios/caja/codigo", { contrasena }),
    confirmarCodigo: (codigo) => envia<Ficha>("/servicios/caja/abrir", { codigo }),
    ver: (id, ficha) => envia(`/servicios/caja/secretos/${id}/ver`, { ficha }),
    acceso: (b, ficha) => envia(`${base}/acceso`, { ...b, ficha }, "PUT"),
    activar: (b, ficha) => envia(`${base}/activar`, { ...b, ficha }),
    equipo: (b, ficha) => envia(`${base}/equipos`, { ...b, ficha }),
    cambiarEquipo: (id, b, ficha) => envia(`/servicios/caja/secretos/${id}`, { ...b, ficha }, "PATCH"),
    borrarEquipo: (id, ficha) => envia(`/servicios/caja/secretos/${id}/borrar`, { ficha }),
    altaPrevia: (texto) => envia(`${base}/alta/previa`, { texto }),
    alta: (filas, ficha) => envia(`${base}/alta`, { filas, ficha }),
  };
}

export function mensajeError(e: unknown, porOmision = "No se pudo completar"): string {
  return formatApiError(e, porOmision);
}

export const pesos = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n || 0);

export function duracion(minutos: number): string {
  if (!minutos) return "0 min";
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

const hoyMx = () => new Date().toLocaleDateString("es-MX", { timeZone: "America/Mexico_City" });

/** «hoy 14:05», «ayer 09:10» o «12 dic 18:40», en hora de México. */
export function cuando(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const dia = d.toLocaleDateString("es-MX", { timeZone: "America/Mexico_City" });
  const hora = d.toLocaleTimeString("es-MX", { timeZone: "America/Mexico_City", hour: "2-digit", minute: "2-digit", hour12: false });
  if (dia === hoyMx()) return `hoy ${hora}`;
  const ayer = new Date(Date.now() - 86400000).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City" });
  if (dia === ayer) return `ayer ${hora}`;
  return `${d.toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "short" })} ${hora}`;
}

/** Ubicación del teléfono para la entrada y la salida (si la niegan, sigue sin ella). */
export function ubicacion(): Promise<{ lat?: number; lng?: number }> {
  return new Promise((ok) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return ok({});
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => ok({}),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}
