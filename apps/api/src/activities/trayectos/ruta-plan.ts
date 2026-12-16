/**
 * La ruta de un traslado (Adam, 16-12-2026): «tengo que ir a tal lado, y que contemple tiempos de autobuses,
 * de caminata y de todo, y que te enseñe el trayecto que tiene que tomar, y que si se desvía te diga, y…
 * cuánto va a costar… el pasaje… y que se le genere exactamente ese tema en viáticos».
 *
 * Reglas puras: leer lo que contesta Google Routes, decir los pasos como los diría una persona, cuánto cuesta
 * el pasaje y cuándo alguien se salió de la ruta. Quien pide la ruta es `ai/estandar/rutas.ts`; quien guarda
 * y avisa es `trayectos.service.ts`.
 */
export type PuntoRuta = { lat: number; lng: number };
export type ModoRuta = 'AUTO' | 'TRANSPORTE';
export type TipoPaso = 'CAMINAR' | 'CAMION' | 'AUTO';

export type PasoRuta = {
  tipo: TipoPaso;
  minutos: number;
  metros: number;
  /** El paso como se le dice a una persona: «Toma L2 hacia CAPU en Paseo Bravo y baja en CAPU (9 paradas, 15 min)». */
  texto: string;
  linea?: string;
  sube?: string;
  baja?: string;
  paradas?: number;
};

// ── Polilínea ─────────────────────────────────────────────────────────────────

/** Decodifica el formato de polilínea de Google (precisión 5). Texto roto o vacío: lista vacía. */
export function decodificarPolilinea(texto: unknown): PuntoRuta[] {
  if (typeof texto !== 'string' || !texto) return [];
  const puntos: PuntoRuta[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const siguiente = (): number | null => {
    let resultado = 0;
    let corrimiento = 0;
    for (;;) {
      if (i >= texto.length) return null;
      const b = texto.charCodeAt(i++) - 63;
      if (b < 0) return null;
      resultado |= (b & 0x1f) << corrimiento;
      corrimiento += 5;
      if (b < 0x20) break;
    }
    return resultado & 1 ? ~(resultado >> 1) : resultado >> 1;
  };
  while (i < texto.length) {
    const dLat = siguiente();
    const dLng = siguiente();
    if (dLat == null || dLng == null) break;
    lat += dLat;
    lng += dLng;
    const p = { lat: lat / 1e5, lng: lng / 1e5 };
    if (Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) return [];
    puntos.push(p);
  }
  return puntos;
}

const METROS_POR_GRADO = 111_320;

/** Metros del punto al tramo más cercano de la ruta (plano local: sobra para distancias de ciudad). null sin ruta. */
export function metrosARuta(punto: PuntoRuta, linea: PuntoRuta[]): number | null {
  if (!linea.length) return null;
  const cos = Math.cos((punto.lat * Math.PI) / 180);
  const x = (p: PuntoRuta) => (p.lng - punto.lng) * METROS_POR_GRADO * cos;
  const y = (p: PuntoRuta) => (p.lat - punto.lat) * METROS_POR_GRADO;
  let minimo = Math.hypot(x(linea[0]), y(linea[0]));
  for (let k = 1; k < linea.length; k++) {
    const ax = x(linea[k - 1]);
    const ay = y(linea[k - 1]);
    const bx = x(linea[k]);
    const by = y(linea[k]);
    const dx = bx - ax;
    const dy = by - ay;
    const largo2 = dx * dx + dy * dy;
    // Qué tan adelante del tramo cae el punto (0 = su inicio, 1 = su fin), sin salirse de él.
    const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / largo2));
    minimo = Math.min(minimo, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return Math.round(minimo);
}

// ── Pasos ─────────────────────────────────────────────────────────────────────

type PasoGoogle = {
  travelMode?: string;
  staticDuration?: string;
  distanceMeters?: number;
  transitDetails?: {
    stopDetails?: { departureStop?: { name?: string }; arrivalStop?: { name?: string } };
    headsign?: string;
    transitLine?: { name?: string; nameShort?: string };
    stopCount?: number;
  };
};

const segundos = (v: unknown): number => {
  const n = Number(String(v ?? '').replace(/s$/, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const metrosDe = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const minutosDe = (seg: number): number => Math.max(1, Math.round(seg / 60));
const limpio = (v: unknown): string => String(v ?? '').trim();

function textoCamion(p: { linea: string; hacia: string; sube: string; baja: string; paradas: number; minutos: number }): string {
  const cabeza = `Toma ${p.linea || 'el camión'}${p.hacia ? ` hacia ${p.hacia}` : ''}${p.sube ? ` en ${p.sube}` : ''}`;
  const bajada = p.baja ? ` y baja en ${p.baja}` : '';
  const paradas = p.paradas > 0 ? `${p.paradas} ${p.paradas === 1 ? 'parada' : 'paradas'}, ` : '';
  return `${cabeza}${bajada} (${paradas}${p.minutos} min)`;
}

/**
 * Los pasos de la primera ruta de Google, juntando lo que una persona diría de corrido: varias caminatas
 * seguidas son una, y todo el camino en auto es un solo paso.
 */
export function pasosDeGoogle(ruta: unknown): PasoRuta[] {
  const legs = (ruta as { legs?: Array<{ steps?: PasoGoogle[] }> } | null)?.legs;
  if (!Array.isArray(legs)) return [];
  const pasos: PasoRuta[] = [];
  // Con `as`: lo reasigna `cerrar()` y el análisis de flujo de TypeScript no ve esa escritura.
  let acumulado = null as { tipo: 'CAMINAR' | 'AUTO'; seg: number; metros: number } | null;
  const cerrar = () => {
    if (!acumulado) return;
    const minutos = minutosDe(acumulado.seg);
    const distancia = acumulado.metros >= 1000 ? `${(acumulado.metros / 1000).toFixed(1)} km` : `${acumulado.metros} m`;
    pasos.push({
      tipo: acumulado.tipo,
      minutos,
      metros: acumulado.metros,
      texto: acumulado.tipo === 'CAMINAR' ? `Camina ${minutos} min (${distancia})` : `Maneja ${minutos} min (${distancia})`,
    });
    acumulado = null;
  };
  for (const leg of legs) {
    for (const s of leg?.steps ?? []) {
      const seg = segundos(s?.staticDuration);
      const metros = metrosDe(s?.distanceMeters);
      if (s?.travelMode === 'TRANSIT' && s.transitDetails) {
        cerrar();
        const d = s.transitDetails;
        const minutos = minutosDe(seg);
        const linea = limpio(d.transitLine?.nameShort) || limpio(d.transitLine?.name);
        const sube = limpio(d.stopDetails?.departureStop?.name);
        const baja = limpio(d.stopDetails?.arrivalStop?.name);
        const paradas = metrosDe(d.stopCount);
        pasos.push({
          tipo: 'CAMION',
          minutos,
          metros,
          linea: linea || undefined,
          sube: sube || undefined,
          baja: baja || undefined,
          paradas: paradas || undefined,
          texto: textoCamion({ linea, hacia: limpio(d.headsign), sube, baja, paradas, minutos }),
        });
        continue;
      }
      const tipo = s?.travelMode === 'WALK' ? 'CAMINAR' : 'AUTO';
      if (acumulado && acumulado.tipo !== tipo) cerrar();
      acumulado = { tipo, seg: (acumulado?.seg ?? 0) + seg, metros: (acumulado?.metros ?? 0) + metros };
    }
  }
  cerrar();
  return pasos;
}

/** Cuántos camiones se toman y cuánto se camina. */
export function resumenDeRuta(pasos: PasoRuta[]): { abordajes: number; caminataMin: number; caminataMetros: number } {
  const caminatas = pasos.filter((p) => p.tipo === 'CAMINAR');
  return {
    abordajes: pasos.filter((p) => p.tipo === 'CAMION').length,
    caminataMin: caminatas.reduce((a, p) => a + p.minutos, 0),
    caminataMetros: caminatas.reduce((a, p) => a + p.metros, 0),
  };
}

// ── Pasaje ────────────────────────────────────────────────────────────────────

export type TarifaGoogle = { currencyCode?: string; units?: string | number; nanos?: number } | null | undefined;
/** De dónde salió el monto: la tarifa que publica Google, camiones × la tarifa de Parámetros, o un camión supuesto. */
export type FuentePasaje = 'google' | 'tarifa' | 'aproximado';
export type Pasaje = { monto: number; fuente: FuentePasaje; abordajes: number };

const centavos = (n: number) => Math.round(n * 100) / 100;

/**
 * Lo que cuesta el tramo en transporte. Google solo da tarifa donde la conoce para todos los pasos; si no,
 * cada camión cuesta la tarifa de Parámetros (`traslados.pasaje_tarifa`). Sin ruta de Google (`abordajes`
 * null) se supone un camión y se marca como aproximado.
 */
export function pasajeDe(e: { modo: ModoRuta; abordajes: number | null; tarifaGoogle: TarifaGoogle; tarifa: number }): Pasaje {
  if (e.modo !== 'TRANSPORTE') return { monto: 0, fuente: 'tarifa', abordajes: 0 };
  const tarifa = Number.isFinite(e.tarifa) && e.tarifa > 0 ? e.tarifa : 0;
  if (e.abordajes == null) return { monto: centavos(tarifa), fuente: 'aproximado', abordajes: 1 };
  const g = e.tarifaGoogle;
  if (g && g.currencyCode === 'MXN') {
    const monto = Number(g.units ?? 0) + Number(g.nanos ?? 0) / 1e9;
    if (Number.isFinite(monto) && monto > 0) return { monto: centavos(monto), fuente: 'google', abordajes: e.abordajes };
  }
  return { monto: centavos(e.abordajes * tarifa), fuente: 'tarifa', abordajes: e.abordajes };
}

// ── Desvío ────────────────────────────────────────────────────────────────────

/** Entre un aviso de desvío y el siguiente, para no perseguir a quien ya se enteró. */
export const MINUTOS_ENTRE_AVISOS_DE_DESVIO = 10;
/** Un solo punto lejos puede ser el GPS rebotando: se avisa hasta el segundo seguido. */
export const PUNTOS_SEGUIDOS_PARA_DESVIO = 2;

export function evaluarDesvio(e: { metros: number | null; umbralM: number; seguidos: number; ultimoAviso: Date | null; ahora: Date }): {
  fuera: boolean;
  seguidos: number;
  avisar: boolean;
} {
  if (e.metros == null) return { fuera: false, seguidos: e.seguidos, avisar: false };
  if (e.metros <= e.umbralM) return { fuera: false, seguidos: 0, avisar: false };
  const seguidos = e.seguidos + 1;
  const yaAvisado = e.ultimoAviso != null && e.ahora.getTime() - e.ultimoAviso.getTime() < MINUTOS_ENTRE_AVISOS_DE_DESVIO * 60_000;
  return { fuera: true, seguidos, avisar: seguidos >= PUNTOS_SEGUIDOS_PARA_DESVIO && !yaAvisado };
}
