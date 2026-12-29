/**
 * El orden de un viático, en cinco pasos (Adam, 24-12-2026: «no deja claro el esquema y la secuencia»). Antes eran dos
 * pantallas y diez filtros; ahora cada viático está en su paso, y cada paso dice cuántos hay, cuánto suman y de quién es.
 * Las apps usan los mismos pasos, en el mismo orden y con las mismas palabras (`PasosViaticos.kt` y `PasosViaticos.swift`).
 */
import { comprobacionDe, ticketsPorRevisar, type ViaticoBandeja } from "./viaticos-bandeja";

export type PasoId = "autorizar" | "depositar" | "comprobar" | "revisar" | "cerrado";
export type DestinoViatico = "PROYECTO" | "SERVICIO" | "OPERATIVO";

export const PASOS: ReadonlyArray<{ id: PasoId; titulo: string; quien: string }> = [
  { id: "autorizar", titulo: "Por aprobar", quien: "Encargado de proyectos y luego Dirección" },
  { id: "depositar", titulo: "Por depositar", quien: "Administración" },
  { id: "comprobar", titulo: "Por comprobar", quien: "Quien gastó sube sus tickets" },
  { id: "revisar", titulo: "Tickets por revisar", quien: "Administración" },
  { id: "cerrado", titulo: "Cerrados", quien: "Comprobados o rechazados" },
];

export type ViaticoPaso = Omit<ViaticoBandeja, "liquidacion"> & {
  montoAprobado?: number | string | null;
  /** Lo que falta depositar después de lo que ya devolvió la nómina. Solo viene si hubo algo. */
  porDepositar?: number | null;
  usuario?: { id?: number } | null;
  cargo?: { destino?: string | null; nombre?: string | null } | null;
  liquidacion?: (NonNullable<ViaticoBandeja["liquidacion"]> & { enRevision?: number }) | null;
};

/** Quién mira: lo que decide si un paso le toca. */
export type QuienMira = { id?: number | null; puedeAutorizar: boolean; puedeDepositar: boolean; revisaTickets: boolean };

/** En qué pasos está. Normalmente uno; dos si faltan tickets y los que ya subió esperan revisión. */
export function pasosDe(v: ViaticoPaso): PasoId[] {
  const enRevision = ticketsPorRevisar(v) > 0;
  switch (v.estatus) {
    case "Rechazado":
    case "Cancelado":
      return ["cerrado"];
    case "Aprobado":
      return enRevision ? ["depositar", "revisar"] : ["depositar"];
    case "Pagado": {
      const va = comprobacionDe(v);
      if (va === "FALTA") return enRevision ? ["comprobar", "revisar"] : ["comprobar"];
      return enRevision || va === "EN_REVISION" ? ["revisar"] : ["cerrado"];
    }
    default:
      return ["autorizar"];
  }
}

const esMio = (v: ViaticoPaso, quien: QuienMira) => quien.id != null && Number(v.usuario?.id) === Number(quien.id);

/** Si en ese paso le toca a quien mira. Nadie revisa sus propios tickets. */
export function teTocaEn(v: ViaticoPaso, paso: PasoId, quien: QuienMira): boolean {
  if (!pasosDe(v).includes(paso)) return false;
  switch (paso) {
    case "autorizar":
      return v.puedeDecidir ? v.puedeDecidir.aprobar : quien.puedeAutorizar && v.estatus === "Pendiente";
    case "depositar":
      return quien.puedeDepositar;
    case "comprobar":
      return esMio(v, quien);
    case "revisar":
      return quien.revisaTickets && !esMio(v, quien);
    default:
      return false;
  }
}

export const teToca = (v: ViaticoPaso, quien: QuienMira) => pasosDe(v).some((p) => teTocaEn(v, p, quien));

function num(x: unknown): number {
  const n = Number(x ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** El dinero que se mueve en ese paso: lo pedido, lo que falta depositar, lo que falta comprobar, lo que espera revisión. */
export function montoEnPaso(v: ViaticoPaso, paso: PasoId): number {
  const autorizado = num(v.montoAprobado) || num(v.montoSolicitado);
  switch (paso) {
    case "autorizar":
      return num(v.montoSolicitado);
    case "depositar":
      return v.porDepositar ?? autorizado;
    case "comprobar":
      return v.liquidacion?.faltaComprobar ?? autorizado;
    case "revisar":
      return v.liquidacion?.enRevision ?? 0;
    default:
      return v.estatus === "Pagado" ? num(v.montoComprobado) || autorizado : 0;
  }
}

export type ResumenPaso = { id: PasoId; titulo: string; quien: string; cuantos: number; monto: number; teTocan: number };

export function resumenDePasos(lista: readonly ViaticoPaso[], quien: QuienMira): ResumenPaso[] {
  return PASOS.map((p) => {
    const suyos = lista.filter((v) => pasosDe(v).includes(p.id));
    return {
      ...p,
      cuantos: suyos.length,
      monto: Math.round(suyos.reduce((n, v) => n + montoEnPaso(v, p.id), 0) * 100) / 100,
      teTocan: suyos.filter((v) => teTocaEn(v, p.id, quien)).length,
    };
  });
}

/** Con qué paso abre la pantalla: el primero que espera a quien mira; si nada espera, todos. */
export function pasoInicial(pasos: readonly ResumenPaso[]): PasoId | null {
  return pasos.find((p) => p.teTocan > 0)?.id ?? null;
}

/** A qué se carga, con su nombre. La API nueva lo manda resuelto; con una anterior se lee del proyecto o la actividad. */
export function cargoDe(v: ViaticoPaso & { project?: { name?: string } | null; actividad?: { anNumber?: string; titulo?: string } | null }): {
  destino: DestinoViatico;
  nombre: string;
} {
  const d = v.cargo?.destino;
  const actividad = [v.actividad?.anNumber, v.actividad?.titulo].filter(Boolean).join(" · ");
  if (d === "PROYECTO" || d === "SERVICIO" || d === "OPERATIVO") return { destino: d, nombre: v.cargo?.nombre || actividad || "Operativo" };
  const nombre = v.project?.name || actividad;
  return nombre ? { destino: "PROYECTO", nombre } : { destino: "OPERATIVO", nombre: "Operativo" };
}

/** `?tab=` y `?vista=` de enlaces viejos (avisos ya enviados, apps anteriores), en palabras de ahora. */
export function vistaDeEnlace(tab: string | null, vista: string | null, paso: string | null): { vista: "solicitudes" | "facturar" | "reportes"; paso?: PasoId | null } {
  if (vista === "por-facturar") return { vista: "facturar" };
  if (vista === "reporte" || vista === "reportes" || tab === "analytics") return { vista: "reportes" };
  if (vista === "tickets") return { vista: "solicitudes", paso: "revisar" };
  if (PASOS.some((p) => p.id === paso)) return { vista: "solicitudes", paso: paso as PasoId };
  if (tab === "contabilidad") return { vista: "solicitudes", paso: "depositar" };
  if (tab === "todos") return { vista: "solicitudes", paso: null };
  return { vista: "solicitudes" };
}
