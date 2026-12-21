import { toCoord } from "./gps-map-links";

/**
 * Quién va en el mapa de «Recorrido del día» y en qué punto (Adam, 17-12-2026: el recorrido
 * tiene que verse dentro de la plataforma, no en un enlace a Maps).
 *
 * - Hoy: donde está ahora (último punto que mandó su teléfono). Si no comparte, donde checó.
 * - Otro día: donde salió, o donde entró si no hubo salida.
 * - Quien no checó ese día no sale. Quien checó sin ubicación sale en la lista, sin punto.
 */

type Checada = {
  type: string;
  timestamp: string;
  entryLatitude?: unknown;
  entryLongitude?: unknown;
  exitLatitude?: unknown;
  exitLongitude?: unknown;
};

export type FilaRecorrido = {
  userId: number;
  nombre: string;
  puesto?: string | null;
  avatarUrl?: string | null;
  attendances?: Checada[];
};

export type UbicacionViva = {
  usuarioId: number;
  latitud?: number | string | null;
  longitud?: number | string | null;
  ultimaActualizacion?: string;
  usuario?: {
    nombre?: string;
    avatarUrl?: string | null;
    role?: { nombre?: string } | null;
    department?: { nombre?: string } | null;
  } | null;
};

export type PersonaEnMapa = {
  userId: number;
  nombre: string;
  puesto: string | null;
  avatarUrl: string | null;
  /** activo: entró y no ha salido · salio: ya registró su salida. */
  estado: "activo" | "salio";
  lat: number | null;
  lng: number | null;
  /** De dónde sale el punto: su teléfono ahora, su salida o su entrada. */
  fuente: "vivo" | "salida" | "entrada" | null;
  /** Hora del punto. */
  cuando: string | null;
};

function ultima(lista: Checada[] | undefined, tipo: "entrada" | "salida"): Checada | undefined {
  const del = (lista ?? []).filter((a) => a.type === tipo);
  if (!del.length) return undefined;
  return del.reduce((max, a) => (a.timestamp > max.timestamp ? a : max));
}

export function personasEnMapa(filas: FilaRecorrido[], vivos: UbicacionViva[], esHoy: boolean): PersonaEnMapa[] {
  const vivoDe = new Map<number, UbicacionViva>();
  if (esHoy) for (const v of vivos) vivoDe.set(v.usuarioId, v);

  const out: PersonaEnMapa[] = [];
  const vistos = new Set<number>();

  for (const f of filas) {
    const entrada = ultima(f.attendances, "entrada");
    if (!entrada) continue;
    const salida = ultima(f.attendances, "salida");
    const salio = Boolean(salida && salida.timestamp >= entrada.timestamp);
    const base = {
      userId: f.userId,
      nombre: f.nombre,
      puesto: f.puesto ?? null,
      avatarUrl: f.avatarUrl ?? null,
      estado: salio ? ("salio" as const) : ("activo" as const),
    };
    vistos.add(f.userId);

    const v = vivoDe.get(f.userId);
    const vLat = toCoord(v?.latitud);
    const vLng = toCoord(v?.longitud);
    if (v && vLat != null && vLng != null) {
      out.push({ ...base, lat: vLat, lng: vLng, fuente: "vivo", cuando: v.ultimaActualizacion ?? null });
      continue;
    }
    const sLat = toCoord(salida?.exitLatitude);
    const sLng = toCoord(salida?.exitLongitude);
    if (salio && sLat != null && sLng != null) {
      out.push({ ...base, lat: sLat, lng: sLng, fuente: "salida", cuando: salida!.timestamp });
      continue;
    }
    const eLat = toCoord(entrada.entryLatitude);
    const eLng = toCoord(entrada.entryLongitude);
    if (eLat != null && eLng != null) {
      out.push({ ...base, lat: eLat, lng: eLng, fuente: "entrada", cuando: entrada.timestamp });
      continue;
    }
    out.push({ ...base, lat: null, lng: null, fuente: null, cuando: null });
  }

  // Comparte su ubicación hoy pero no viene en la lista del día (otro árbol, alta reciente).
  for (const v of vivoDe.values()) {
    if (vistos.has(v.usuarioId)) continue;
    const lat = toCoord(v.latitud);
    const lng = toCoord(v.longitud);
    if (lat == null || lng == null) continue;
    out.push({
      userId: v.usuarioId,
      nombre: v.usuario?.nombre?.trim() || `Usuario #${v.usuarioId}`,
      puesto: v.usuario?.role?.nombre ?? v.usuario?.department?.nombre ?? null,
      avatarUrl: v.usuario?.avatarUrl ?? null,
      estado: "activo",
      lat,
      lng,
      fuente: "vivo",
      cuando: v.ultimaActualizacion ?? null,
    });
  }

  return out.sort((a, b) => {
    const conA = a.lat != null ? 0 : 1;
    const conB = b.lat != null ? 0 : 1;
    return conA - conB || a.nombre.localeCompare(b.nombre, "es");
  });
}

/** La ruta sin puntos que repiten al anterior: si no, el punto de inicio queda tapado por uno igual. */
export function sinPuntosRepetidos<T extends { lat: number; lng: number }>(puntos: T[]): T[] {
  return puntos.filter((p, i) => i === 0 || p.lat !== puntos[i - 1]!.lat || p.lng !== puntos[i - 1]!.lng);
}

/**
 * El mapa del equipo en Inicio (maqueta 21-12): de `GET gps/team` (la última posición de cada quien que el API deja ver a
 * este rol) a personas con punto. Sin quien consulta, sin (0, 0) y una vez cada quien (la más reciente).
 */
export function personasDeUbicaciones(vivos: UbicacionViva[], yo?: number | null): PersonaEnMapa[] {
  const porId = new Map<number, UbicacionViva>();
  for (const v of vivos ?? []) {
    if (v == null || v.usuarioId == null || v.usuarioId === yo) continue;
    const prev = porId.get(v.usuarioId);
    if (!prev || String(v.ultimaActualizacion ?? "") > String(prev.ultimaActualizacion ?? "")) porId.set(v.usuarioId, v);
  }
  const salida: PersonaEnMapa[] = [];
  for (const v of porId.values()) {
    const lat = toCoord(v.latitud);
    const lng = toCoord(v.longitud);
    if (lat == null || lng == null || (lat === 0 && lng === 0)) continue;
    salida.push({
      userId: v.usuarioId,
      nombre: v.usuario?.nombre?.trim() || "Sin nombre",
      puesto: v.usuario?.role?.nombre ?? v.usuario?.department?.nombre ?? null,
      avatarUrl: v.usuario?.avatarUrl ?? null,
      estado: "activo",
      lat,
      lng,
      fuente: "vivo",
      cuando: v.ultimaActualizacion ?? null,
    });
  }
  return salida.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** El chip del mapa: «13 en campo · todos», «8 en campo · tu equipo» o «Nadie en campo ahora» (igual que las apps). */
export function chipMapa(cantidad: number, alcance: string | null): string {
  if (cantidad <= 0) return "Nadie en campo ahora";
  return alcance ? `${cantidad} en campo · ${alcance}` : `${cantidad} en campo`;
}
