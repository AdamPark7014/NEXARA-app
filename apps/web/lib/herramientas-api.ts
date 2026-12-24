/**
 * Portada de Herramientas (`GET /api/tool-requests/resumen`): cuántas hay, quién espera respuesta, qué no ha vuelto y
 * cómo está el kit de cada quien. Lo que cambia (mover la fecha, avisar) lo vuelve a revisar la API.
 */
import { erpFetch } from "@/lib/erp-api";
import { diaCercano, elDia, type PersonaResumen } from "@/lib/almacen-resumen-api";

export type ParaQue = { tipo: "PROYECTO" | "SERVICIO" | "OPERATIVO" | "ACTIVIDAD"; nombre: string | null } | null;

export type SolicitudDeHerramienta = {
  id: number;
  herramienta: string;
  modelo: string;
  serie: string;
  foto: string | null;
  persona: PersonaResumen;
  motivo: string;
  /** Días de México, `AAAA-MM-DD`. */
  desde: string;
  hasta: string;
  pedidaEl: string;
  para: ParaQue;
  /** Por qué no se podría entregar hoy («La trae Israel hasta el 18 dic»). */
  estorbo: string | null;
  /** La pidió quien mira: nadie se aprueba lo suyo. */
  esMia: boolean;
};

export type HerramientaTarde = {
  id: number;
  herramienta: string;
  modelo: string;
  persona: PersonaResumen;
  vuelve: string;
  dias: number;
  para: ParaQue;
  avisadoEl: string | null;
  esMia: boolean;
};

export type EstadoDelKit =
  | { clase: "REPORTES"; cuantos: number }
  | { clase: "REVISION_VENCIDA"; dia: string }
  | { clase: "REVISION_PROXIMA"; dia: string }
  | { clase: "COMPLETO" };

export type KitDePersona = { persona: PersonaResumen; piezas: number; estado: EstadoDelKit };

export type ResumenHerramientas = {
  hoy: string;
  cifras: {
    total: number;
    enReparacion: number;
    prestadas: number;
    porEntregar: number;
    porAprobar: number;
    renovaciones: number;
    tarde: number;
    personasConKit: number;
  };
  porAprobar: SolicitudDeHerramienta[];
  tarde: HerramientaTarde[];
  kits: KitDePersona[];
  puede: { administrar: boolean };
};

/** Quién trae una herramienta, tal como viene en cada renglón del inventario. */
export type Poseedor = {
  persona: PersonaResumen;
  tipo: "PRESTAMO" | "KIT" | "APARTADA";
  prestamoId: number | null;
  vuelve: string | null;
  tarde: number;
  para: ParaQue;
};

export type PersonaParaKit = { id: number; nombre: string; email: string; avatarUrl: string | null; puesto: string | null };

export const leerResumenHerramientas = (token: string) => erpFetch<ResumenHerramientas>("tool-requests/resumen", token);

/** Otra fecha de regreso: vale para lo que se pide y para lo que ya anda fuera. */
export const moverDevolucion = (token: string, id: number, dia: string) =>
  erpFetch<{ id: number; vuelve: string }>(`tool-requests/${id}/mover-devolucion`, token, { method: "POST", body: JSON.stringify({ dia }) });

export const recordarDevolucion = (token: string, id: number) =>
  erpFetch<{ ok: true; avisado: string | null }>(`tool-requests/${id}/recordar`, token, { method: "POST" });

/** Sacar una pieza del kit de alguien. */
export const regresarKitAlAlmacen = (token: string, asignacionId: number) =>
  erpFetch<{ ok: boolean }>(`tool-requests/kits/${asignacionId}/regresar`, token, { method: "POST" });
export const personasParaKit = (token: string) => erpFetch<PersonaParaKit[]>("tool-requests/kits/personas", token);

// ── Textos ──────────────────────────────────────────────────────────

export const ETIQUETA_PARA: Record<NonNullable<ParaQue>["tipo"], { texto: string; icono: string }> = {
  PROYECTO: { texto: "Proyecto", icono: "erp-proyectos" },
  SERVICIO: { texto: "Servicio", icono: "erp-servicios" },
  OPERATIVO: { texto: "Operativo", icono: "erp-operativo" },
  ACTIVIDAD: { texto: "Actividad", icono: "actividades" },
};

/** «Del jue 17 al vie 18», «El vie 18» u «Hoy». */
export function periodoDelPrestamo(desde: string, hasta: string, hoy: string): string {
  if (desde === hasta) {
    const dia = elDia(desde, hoy);
    return dia.charAt(0).toUpperCase() + dia.slice(1);
  }
  return `De ${elDia(desde, hoy)} a ${elDia(hasta, hoy)}`.replace("De el ", "Del ").replace(" a el ", " al ");
}

const DIA_MX = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" });
const HORA_MX = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" });

/** «pedida 9:12 a.m.» si fue hoy; si no, el día: una solicitud vieja no puede parecer de hoy. */
export function cuandoLaPidio(pedidaEl: string, hoy: string): string {
  const momento = new Date(pedidaEl);
  const dia = DIA_MX.format(momento);
  return dia === hoy ? `pedida ${HORA_MX.format(momento)}` : `pedida ${elDia(dia, hoy)}`;
}

/** Suma días a un día suelto, sin pasar por la zona del navegador. */
export function sumarDias(dia: string, dias: number): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
}

/** La API acepta un recordatorio por hora. */
export function sePuedeAvisar(avisadoEl: string | null, ahora: Date = new Date()): boolean {
  return !avisadoEl || ahora.getTime() - Date.parse(avisadoEl) >= 3_600_000;
}

export function textoDelKit(estado: EstadoDelKit, hoy: string): { texto: string; tono: "warning" | "danger" | "info" | "success" } {
  switch (estado.clase) {
    case "REPORTES":
      return { texto: estado.cuantos === 1 ? "1 reporte" : `${estado.cuantos} reportes`, tono: "warning" };
    case "REVISION_VENCIDA":
      return { texto: "Revisión vencida", tono: "danger" };
    case "REVISION_PROXIMA":
      return { texto: `Revisión ${diaCercano(estado.dia, hoy)}`, tono: "info" };
    default:
      return { texto: "Completo", tono: "success" };
  }
}

/** Dónde está la pieza y con qué color se dice. */
export function dondeEsta(
  estatus: string,
  poseedor: Poseedor | null | undefined,
  hoy: string,
): { texto: string; tono: "success" | "info" | "warning" | "danger" | "neutral" } {
  if (estatus === "RETIRED") return { texto: "Retirada", tono: "neutral" };
  if (poseedor?.tipo === "PRESTAMO") {
    return poseedor.tarde > 0
      ? { texto: "No ha vuelto", tono: "danger" }
      : { texto: poseedor.vuelve ? `Vuelve ${diaCercano(poseedor.vuelve, hoy)}` : "Prestada", tono: "info" };
  }
  if (estatus === "IN_REPAIR") return { texto: "En reparación", tono: "warning" };
  if (poseedor?.tipo === "KIT") return { texto: "En su kit", tono: "neutral" };
  if (poseedor?.tipo === "APARTADA") return { texto: "Apartada", tono: "info" };
  return estatus === "ASSIGNED" ? { texto: "Fuera del almacén", tono: "neutral" } : { texto: "Disponible", tono: "success" };
}

/** Lo que anda fuera va arriba (lo que no ha vuelto, primero); luego lo que hay en el almacén, y al final los kits. */
export function ordenDeInventario(estatus: string, poseedor: Poseedor | null | undefined): number {
  if (poseedor?.tipo === "PRESTAMO") return poseedor.tarde > 0 ? 0 : 1;
  if (poseedor?.tipo === "APARTADA") return 2;
  if (estatus === "IN_REPAIR") return 3;
  if (estatus === "AVAILABLE") return 4;
  return estatus === "RETIRED" ? 6 : 5;
}
