import { buildApiUrl } from "@/lib/api-base";

/** Una persona con el reloj corriendo ahora mismo. La frase la arma la API («Daniela está haciendo una cotización…»). */
export type FilaEnCurso = {
  userId: number;
  nombre: string;
  actividadId: number;
  frase: string;
  vertiente: "PROYECTO" | "SERVICIO" | "OPERATIVO";
  clase: "campo" | "administrativa";
  proyectoId: number | null;
  desde: string;
  minutos: number;
  estimadoMin: number | null;
  pasada: boolean;
};

export type PanelEnCurso = {
  enCurso: FilaEnCurso[];
  cuenta: { personas: number; campo: number; administrativas: number };
};

export async function obtenerEnCurso(token: string): Promise<PanelEnCurso> {
  const res = await fetch(buildApiUrl("actividades-panel/en-curso"), {
    credentials: "include",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(res.status === 403 ? "No tienes permiso para ver qué hace el equipo." : "No se pudo leer qué hace el equipo.");
  return (await res.json()) as PanelEnCurso;
}

/** 95 → «1 h 35 min»; 40 → «40 min». */
export function duracion(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  const h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
}
