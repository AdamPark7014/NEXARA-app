import { erpFetch } from "./erp-api";

/** Atención a solicitudes de viáticos y vehículos (Liz). API: `GET /desempeno/atencion`. */
export type AtencionPersona = {
  userId: number;
  nombre: string;
  avatarUrl: string | null;
  puesto: string | null;
  desde: string;
  hasta: string;
  atendidas: number;
  aprobadas: number;
  rechazadas: number;
  medianaHoras: number | null;
  dentroDeMetaPct: number | null;
  pendientes: number;
  pendientesFueraDeMeta: number;
  masAntiguaHoras: number | null;
  metaHoras: number;
};

export function fetchAtencion(token: string, dias = 30): Promise<AtencionPersona[]> {
  return erpFetch<AtencionPersona[]>(`desempeno/atencion?dias=${dias}`, token);
}

/** 0.4 → «24 min», 3.5 → «3 h 30 min», 30 → «1 d 6 h». */
export function horasCortas(horas: number | null | undefined): string {
  if (horas == null || !Number.isFinite(horas)) return "—";
  const min = Math.round(horas * 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`;
  const d = Math.floor(h / 24);
  const hr = h % 24;
  return hr ? `${d} d ${hr} h` : `${d} d`;
}

export type TonoAtencion = "success" | "warning" | "danger" | "neutral";

export function tonoAtencion(a: Pick<AtencionPersona, "dentroDeMetaPct" | "pendientesFueraDeMeta">): TonoAtencion {
  if (a.pendientesFueraDeMeta > 0) return "danger";
  if (a.dentroDeMetaPct == null) return "neutral";
  if (a.dentroDeMetaPct >= 90) return "success";
  if (a.dentroDeMetaPct >= 70) return "warning";
  return "danger";
}
