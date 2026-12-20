/**
 * Modelo único de actividades (Adam, 18-12-2026): Área → Tipo. El catálogo vive en la API
 * (`GET activities/tipos`, `apps/api/src/activities/tipos-actividad.ts`); aquí solo sus tipos y cómo
 * se filtra para quien asigna.
 */
import { buildApiUrl } from "@/lib/api-base";
import type { ActivityKind } from "@/lib/activity-kinds";

export type AreaClave = "proyectos" | "servicios" | "comercial" | "operativo";
export type PideTipo = "proyecto" | "clienteServicio" | "clienteFinal" | "horario" | "equipos";

export type TipoActividad = {
  clave: string;
  area: AreaClave;
  nombre: string;
  ayuda: string;
  coreKind: ActivityKind;
  ticketType: string;
  ticketTypeCustom: string | null;
  titulo: string | null;
  pide: PideTipo[];
  cierre: string;
  /** De escritorio la evidencia es un archivo o una foto; de campo, fotos con ubicación. */
  lugar?: "escritorio" | "campo";
  /** El tipo pregunta de qué «Sistema» es el trabajo (cámaras, control de acceso… u «Otro») — 20-12. */
  pideSistema?: boolean;
};

export type AreaActividad = { clave: AreaClave; nombre: string; ayuda: string };
export type CatalogoTipos = {
  areas: AreaActividad[];
  tipos: TipoActividad[];
  /** Los sistemas de la lista (20-12); una API vieja no los manda y la web usa los suyos. */
  sistemas?: string[];
  sistemaOtro?: { prefijo: string; etiqueta: string; min: number; max: number };
};

export async function obtenerTiposActividad(token: string): Promise<CatalogoTipos> {
  const res = await fetch(buildApiUrl("activities/tipos"), { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error("No se pudieron cargar los tipos de actividad.");
  return (await res.json()) as CatalogoTipos;
}

/** Solo los tipos cuyo `coreKind` puede asignar esta persona a la otra; áreas sin tipos no salen. */
export function tiposPermitidos(catalogo: CatalogoTipos | null, permitidos: readonly ActivityKind[]) {
  if (!catalogo) return { areas: [] as AreaActividad[], tipos: [] as TipoActividad[] };
  const tipos = catalogo.tipos.filter((t) => permitidos.includes(t.coreKind));
  const areas = catalogo.areas.filter((a) => tipos.some((t) => t.area === a.clave));
  return { areas, tipos };
}

/** Un tipo que pide proyecto se liga a uno; los demás conservan lo que diga su `coreKind`. */
export function pideProyecto(tipo: TipoActividad | null): boolean {
  return Boolean(tipo?.pide.includes("proyecto"));
}
