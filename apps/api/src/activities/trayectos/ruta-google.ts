import { calcularRuta, type FuenteRuta, type Punto } from '../../ai/estandar/rutas.js';
import { pasosDeGoogle, resumenDeRuta, type ModoRuta, type PasoRuta, type TarifaGoogle } from './ruta-plan.js';

/**
 * La ruta de un tramo con todo lo que hace falta para enseñarla y vigilarla: minutos, pasos (caminar, camión),
 * la línea dibujable y la tarifa cuando Google la publica. Si Google no contesta (llave sin la API de rutas,
 * sin red o ciudad sin datos de transporte) queda el tiempo de `calcularRuta` (calles u aproximado), sin pasos.
 */
export type PlanDeRuta = {
  minutos: number;
  km: number;
  fuente: FuenteRuta;
  modo: ModoRuta;
  pasos: PasoRuta[];
  /** Polilínea codificada de Google; null si la ruta no vino de Google. */
  polilinea: string | null;
  /** Camiones que se toman. null = no se sabe (no hubo ruta de Google en transporte). */
  abordajes: number | null;
  tarifaGoogle: TarifaGoogle;
};

type Pedir = typeof fetch;

const CAMPOS = [
  'routes.duration',
  'routes.distanceMeters',
  'routes.polyline.encodedPolyline',
  'routes.legs.steps.travelMode',
  'routes.legs.steps.staticDuration',
  'routes.legs.steps.distanceMeters',
  'routes.legs.steps.transitDetails',
  'routes.travelAdvisory.transitFare',
].join(',');

async function conTiempo<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    return await fn(c.signal);
  } finally {
    clearTimeout(t);
  }
}

async function planGoogle(pedir: Pedir, key: string, de: Punto, a: Punto, modo: ModoRuta, salida: Date | null): Promise<PlanDeRuta | null> {
  const r = await conTiempo(6_000, (signal) =>
    pedir('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': CAMPOS },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: de.lat, longitude: de.lng } } },
        destination: { location: { latLng: { latitude: a.lat, longitude: a.lng } } },
        travelMode: modo === 'TRANSPORTE' ? 'TRANSIT' : 'DRIVE',
        languageCode: 'es-MX',
        ...(modo === 'AUTO' ? { routingPreference: 'TRAFFIC_AWARE' } : {}),
        ...(salida && salida.getTime() > Date.now() ? { departureTime: salida.toISOString() } : {}),
      }),
    }),
  );
  if (!r.ok) return null;
  const j = (await r.json()) as {
    routes?: Array<{ duration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string }; travelAdvisory?: { transitFare?: TarifaGoogle } }>;
  };
  const ruta = j.routes?.[0];
  const seg = Number(String(ruta?.duration ?? '').replace(/s$/, ''));
  if (!ruta || !Number.isFinite(seg) || seg <= 0) return null;
  const pasos = pasosDeGoogle(ruta);
  return {
    minutos: Math.max(1, Math.round(seg / 60)),
    km: Math.round(((ruta.distanceMeters ?? 0) / 1000) * 10) / 10,
    fuente: 'google',
    modo,
    pasos,
    polilinea: ruta.polyline?.encodedPolyline?.trim() || null,
    abordajes: resumenDeRuta(pasos).abordajes,
    tarifaGoogle: ruta.travelAdvisory?.transitFare ?? null,
  };
}

export async function planearRuta(
  origen: Punto,
  destino: Punto,
  modo: ModoRuta,
  opciones: { googleKey?: string | null; osrmUrl?: string | null; salida?: Date | null; pedir?: Pedir } = {},
): Promise<PlanDeRuta> {
  const pedir = opciones.pedir ?? fetch;
  const key = (opciones.googleKey ?? '').trim();
  if (key) {
    try {
      const plan = await planGoogle(pedir, key, origen, destino, modo, opciones.salida ?? null);
      if (plan) return plan;
    } catch {
      // Sin Google: sigue con la ruta de calles.
    }
  }
  // Ya se intentó Google arriba: aquí solo calles (OSRM) o el aproximado.
  const r = await calcularRuta(origen, destino, modo, { googleKey: null, osrmUrl: opciones.osrmUrl, pedir });
  return {
    minutos: Math.round(r.idaMin),
    km: r.km,
    fuente: r.fuente,
    modo,
    pasos: [],
    polilinea: null,
    abordajes: modo === 'TRANSPORTE' ? null : 0,
    tarifaGoogle: null,
  };
}
