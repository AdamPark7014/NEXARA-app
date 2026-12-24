/**
 * Viáticos y gastos operativos (panel de Liz) y Vehículos como estatus simple. Paquete G, 14-12-2026.
 * La regla vive en la API (`viatics/panel/*`, `vehicles/estatus`, `vehicles/prestamos/*`); aquí solo se consume.
 */
import { apiRequest, parseResponseJson } from "@/lib/api-base";

export type DestinoGasto = "PROYECTO" | "SERVICIO" | "OPERATIVO";
export type EtapaViatico = "POR_APROBAR" | "POR_PAGAR" | "POR_COMPROBAR" | "CERRADO" | "RECHAZADO";

export const ETIQUETA_DESTINO: Record<DestinoGasto, string> = {
  PROYECTO: "Proyecto",
  SERVICIO: "Servicio",
  OPERATIVO: "Operativo",
};

export const ETIQUETA_ETAPA: Record<EtapaViatico, string> = {
  POR_APROBAR: "Por aprobar",
  POR_PAGAR: "Por pagar",
  POR_COMPROBAR: "Por comprobar",
  CERRADO: "Cerrado",
  RECHAZADO: "Rechazado",
};

export type FilaPanel = {
  id: number;
  persona: { id: number; nombre: string };
  destino: DestinoGasto | null;
  destinoNombre: string;
  rubro: string;
  motivo: string | null;
  monto: number;
  comprobado: number | null;
  etapa: EtapaViatico;
  origen: "SOLICITUD" | "ASIGNACION";
  /** Quién lo asignó: esa persona no lo aprueba, lo autoriza dirección (18-12-2026). API vieja: no viene. */
  asignadoPorId?: number | null;
  foraneo: boolean;
  fecha: string;
  ticketUrl: string | null;
  comprobantePagoUrl: string | null;
  /** Tickets que esperan que administración los apruebe o rechace. API vieja: no viene. */
  ticketsPorRevisar?: number;
  /** Cuántos ha subido en total. 0 y sin foto: no ha llegado nada. API vieja: no viene. */
  ticketsSubidos?: number;
  /** «Aprobado $500.00 de $1,000.00 · En revisión $250.00 · Falta $250.00», ya escrito por la API. */
  desglose?: string | null;
  /** Trae la foto suelta de antes y nadie ha dicho cuánto comprueba. */
  fotoPorRegistrar?: boolean;
  /** Por pagar: lo que la nómina ya le devolvió y lo que falta depositar. Solo vienen si hubo algo. */
  pagadoPorNomina?: number;
  porDepositar?: number;
  /** Solo en lo que falta aprobar: si quien mira lo firma ahora y, si no, a quién espera. API vieja: no viene. */
  puedeDecidir?: { aprobar: boolean; rechazar: boolean } | null;
  espera?: string | null;
};

export type PanelGastos = {
  resumen: { porAprobar: number; porPagar: number; porComprobar: number; montoPorPagar: number; ticketsPorRevisar?: number };
  porDestino: Array<{ destino: DestinoGasto; monto: number; abiertos: number }>;
  filas: FilaPanel[];
};

export type Rubro = { clave: string; etiqueta: string; soloForaneo: boolean };

export type OpcionesDestino = {
  destinos: Array<{ clave: DestinoGasto; etiqueta: string }>;
  proyectos: Array<{ id: number; title: string }>;
  personas: Array<{ id: number; nombre: string }>;
};

export type OpcionServicio = { id: number; nombre: string };

async function leer<T>(res: Response, fallo: string): Promise<T> {
  if (!res.ok) {
    let msg = fallo;
    try {
      const j = await res.json();
      msg = Array.isArray(j?.message) ? j.message.join(", ") : j?.message || fallo;
    } catch {
      /* sin cuerpo */
    }
    throw new Error(msg);
  }
  return (await parseResponseJson<T>(res)) as T;
}

export async function fetchPanelGastos(): Promise<PanelGastos> {
  return leer(await apiRequest("viatics/panel"), "No se pudo cargar el panel de viáticos");
}

export async function fetchRubros(foraneo: boolean): Promise<Rubro[]> {
  const r = await leer<{ rubros: Rubro[] }>(
    await apiRequest(`viatics/panel/rubros?foraneo=${foraneo ? "true" : "false"}`),
    "No se pudieron cargar los rubros",
  );
  return r?.rubros ?? [];
}

export async function fetchOpcionesDestino(): Promise<OpcionesDestino> {
  return leer(await apiRequest("viatics/panel/destinos"), "No se pudieron cargar los proyectos");
}

/**
 * Clientes de servicio para elegir destino. Vienen del módulo Servicios; si todavía no responde, la lista queda vacía
 * y el formulario lo dice en vez de tronar.
 */
export async function fetchServiciosOpciones(): Promise<OpcionServicio[]> {
  try {
    const res = await apiRequest("servicios/opciones");
    if (!res.ok) return [];
    const j = (await parseResponseJson<unknown>(res)) as
      | { clientes?: Array<{ id: number; nombre?: string; name?: string }> }
      | Array<{ id: number; nombre?: string; name?: string }>
      | null;
    const lista = Array.isArray(j) ? j : (j?.clientes ?? []);
    return lista
      .filter((c) => typeof c?.id === "number")
      .map((c) => ({ id: c.id, nombre: String(c.nombre ?? c.name ?? `Cliente ${c.id}`) }));
  } catch {
    return [];
  }
}

export type AsignarViatico = {
  usuarioId: number;
  destino: DestinoGasto;
  proyectoId?: number | null;
  servicioClienteId?: number | null;
  foraneo: boolean;
  categoria: string;
  montoSolicitado: number;
  motivo: string;
};

export async function asignarViatico(d: AsignarViatico) {
  return leer(await apiRequest("viatics/assign", { method: "POST", body: JSON.stringify(d) }), "No se pudo asignar");
}

export async function decidirViatico(id: number, accion: "approve" | "reject", nota?: string) {
  return leer(
    await apiRequest(`viatics/${id}/approve`, { method: "PATCH", body: JSON.stringify({ action: accion, note: nota }) }),
    "No se pudo guardar la decisión",
  );
}

/** `monto`: lo que se depositó. Sin comprobante solo se cierra lo que la nómina ya pagó completo. */
export async function pagarViatico(id: number, comprobante: File | null, monto: number) {
  const form = new FormData();
  if (comprobante) form.append("comprobante", comprobante);
  form.append("monto", String(monto));
  return leer(await apiRequest(`viatics/panel/${id}/pagar`, { method: "POST", body: form }), "No se pudo registrar el pago");
}

/* ─── Vehículos ─────────────────────────────────────────────────────────── */

export type EstadoVehiculo = "DISPONIBLE" | "PRESTADO" | "APARTADO" | "INACTIVO";

export const ETIQUETA_ESTADO: Record<EstadoVehiculo, string> = {
  DISPONIBLE: "Disponible",
  PRESTADO: "Prestado",
  APARTADO: "Por salir",
  INACTIVO: "Desactivado",
};

export type FilaVehiculo = {
  id: number;
  nombre: string;
  placas: string | null;
  estado: EstadoVehiculo;
  conQuien: { id: number; nombre: string } | null;
  destino: DestinoGasto | null;
  destinoNombre: string | null;
  prestamoId: number | null;
  desde: string | null;
  hasta: string | null;
  atrasado: boolean;
  kmActual: number | null;
  porKm: number | null;
};

export type SolicitudVehiculo = {
  id: number;
  persona: { id: number; nombre: string };
  vehiculo: string | null;
  vehicleId: number | null;
  destino: DestinoGasto | null;
  destinoNombre: string;
  desde: string | null;
  hasta: string | null;
  motivo: string | null;
};

export type EstatusVehiculos = { vehiculos: FilaVehiculo[]; solicitudes: SolicitudVehiculo[] };

export async function fetchEstatusVehiculos(): Promise<EstatusVehiculos> {
  return leer(await apiRequest("vehicles/estatus"), "No se pudo cargar el estatus de los vehículos");
}

export type AsignarVehiculo = {
  vehicleId: number;
  usuarioId: number;
  destino: DestinoGasto;
  proyectoId?: number | null;
  servicioClienteId?: number | null;
  hasta: string;
  motivo?: string;
};

export async function asignarVehiculo(d: AsignarVehiculo) {
  return leer(
    await apiRequest("vehicles/prestamos/asignar", { method: "POST", body: JSON.stringify(d) }),
    "No se pudo prestar el vehículo",
  );
}

export async function decidirSolicitudVehiculo(id: number, accion: "approve" | "reject", nota?: string) {
  return leer(
    await apiRequest(`vehicles/${id}/approve`, { method: "PATCH", body: JSON.stringify({ action: accion, note: nota }) }),
    "No se pudo guardar la decisión",
  );
}

export async function activarVehiculo(id: number, activo: boolean) {
  return leer(
    await apiRequest(`vehicles/inventory/${id}`, { method: "PATCH", body: JSON.stringify({ activo }) }),
    "No se pudo cambiar el vehículo",
  );
}

export function dinero(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return v.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: v % 1 ? 2 : 0 });
}

export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "America/Mexico_City" });
}
