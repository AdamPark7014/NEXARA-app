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
  /** En Operativo (administrativo o de campo) y en Servicios («Arranque del cliente») los tipos salen agrupados. */
  grupo?: string;
};

export type AreaActividad = { clave: AreaClave; nombre: string; ayuda: string };
export type CatalogoTipos = {
  areas: AreaActividad[];
  tipos: TipoActividad[];
  /** Los sistemas de la lista (20-12); una API vieja no los manda y la web usa los suyos. */
  sistemas?: string[];
  grupos?: Array<{ clave: string; nombre: string }>;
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

/**
 * Los tipos que se pueden elegir cuando el área ya está dicha (Adam, 27-12-2026: «un solo tipo… ya no puedo escoger
 * entre los cuatro»): solo los de esa área, agrupados. El que ya trae la tarjeta sale siempre.
 */
export function tiposDelArea(catalogo: CatalogoTipos | null, area: string, permitidos: readonly ActivityKind[], actual: string) {
  const tipos = (catalogo?.tipos ?? []).filter((t) => t.area === area && (t.clave === actual || permitidos.includes(t.coreKind)));
  const grupos = (catalogo?.grupos ?? [])
    .map((g) => ({ ...g, tipos: tipos.filter((t) => t.grupo === g.clave) }))
    .filter((g) => g.tipos.length);
  return { sueltos: tipos.filter((t) => !grupos.some((g) => g.clave === t.grupo)), grupos };
}

/** Un tipo que pide proyecto se liga a uno; los demás conservan lo que diga su `coreKind`. */
export function pideProyecto(tipo: TipoActividad | null): boolean {
  return Boolean(tipo?.pide.includes("proyecto"));
}
