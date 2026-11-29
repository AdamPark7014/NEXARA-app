/**
 * Caja negra de errores: la cuenta, por hora, de cada rechazo o falla que la API le respondió a alguien.
 *
 * Por qué existe: en producción hubo 881 rechazos en dos meses y la mitad eran el mismo error repetido, pero nadie
 * lo veía porque cada uno era una línea suelta en el log del contenedor (que se pierde al reiniciar). Aquí cada error
 * «igual» (misma huella: método, ruta, estado, código y mensaje sin lo variable) se vuelve UN renglón por hora con
 * cuántas veces pasó y a cuántas personas les tocó.
 *
 * Este archivo es puro: no toca base, reloj ni red. Todo entra por parámetro.
 *
 * Privacidad: no se guarda quién, solo a cuántas personas distintas. El mensaje pasa por `normalizarMensaje`
 * (sin números, sin valores entre comillas, sin correos) y la ruta es el patrón del controlador, no la URL.
 */
import { huellaDeError, normalizarMensaje } from '../errors/normalizar.js';

/** Cuántos errores distintos caben en una hora. Lo que no cabe se suma en el renglón «desbordado». */
export const MAX_HUELLAS_POR_HORA = 400;
/**
 * De esos 400 lugares, los últimos 100 son solo para fallas del servidor (estado 500 o más). Así una avalancha de
 * rechazos 4xx (un escáner, un bucle del cliente) llena sus 300 lugares y se va a «desbordado», pero un 500 real
 * todavía conserva su propia huella.
 */
export const HUELLAS_RESERVADAS_5XX = 100;
/** Hasta cuántas personas distintas se cuentan por renglón (después dice «100 o más»). */
export const MAX_PERSONAS = 100;
/** Largo máximo del mensaje guardado. */
export const MAX_MENSAJE = 200;
/** Huella del renglón que junta lo que ya no cupo. */
export const HUELLA_DESBORDE = 'desbordado';
/** Ruta y mensaje del renglón único donde se juntan los 404 de URLs que ninguna ruta de la API atiende. */
export const RUTA_SIN_RUTA = '*';
export const MENSAJE_SIN_RUTA = '404 de rutas que no existen';

export type EventoError = {
  metodo: string;
  /** Patrón de la ruta (`/api/activities/:id`), no la URL. */
  ruta: string;
  estado: number;
  /** Código propio (`JORNADA_NO_ABIERTA`) o el `errorCode` genérico. */
  codigo?: string | null;
  mensaje?: unknown;
  /** Id del usuario si había sesión. Solo se usa para contar personas distintas; no se guarda. */
  usuarioId?: number | null;
  /**
   * `true` cuando Express no encontró ninguna ruta para la petición (no hay `req.route`). Con estado 404, esos
   * rechazos se juntan en un solo renglón (`RUTA_SIN_RUTA`) en vez de gastar una huella por cada URL inventada.
   */
  sinRuta?: boolean;
};

export type RenglonHora = {
  v: 1;
  /** Inicio de la hora en ISO (UTC), p. ej. `2026-11-28T18:00:00.000Z`. */
  hora: string;
  huella: string;
  metodo: string;
  ruta: string;
  estado: number;
  codigo: string | null;
  mensaje: string;
  /** Veces que pasó en este tramo. */
  n: number;
  /** Personas distintas con sesión a las que les pasó en este tramo (tope `MAX_PERSONAS`). */
  personas: number;
  /** Veces que pasó sin sesión (página pública, sesión vencida, un escáner). */
  anonimos: number;
  primera: string;
  ultima: string;
};

type Celda = Omit<RenglonHora, 'personas'> & { quienes: Set<number> };

export function inicioDeHora(ms: number): string {
  return new Date(Math.floor(ms / 3_600_000) * 3_600_000).toISOString();
}

/** El carácter de reemplazo (U+FFFD) que ocupa el lugar de una mitad suelta. */
const CARACTER_DE_REEMPLAZO = String.fromCharCode(0xfffd);
/** Un sustituto suelto (mitad de un emoji) no es texto válido: el JSON de la base lo rechaza. */
const SUSTITUTO_SUELTO = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/**
 * Corta a `max` caracteres sin partir un par sustituto (un emoji) y sin dejar sustitutos sueltos. Una mitad suelta
 * haría fallar el guardado de todo el tramo, no solo de este renglón.
 */
function cortarSeguro(texto: string, max: number): string {
  // El doble de `max` unidades alcanza para `max` caracteres; así no se recorre un texto sin tope.
  const corto = Array.from(texto.slice(0, max * 2)).slice(0, max).join('');
  return corto.replace(SUSTITUTO_SUELTO, CARACTER_DE_REEMPLAZO);
}

/**
 * Junta eventos en memoria y los entrega como renglones cuando se le pide (`vaciar`). Cada entrega es un TRAMO:
 * si en la misma hora se vacía dos veces, salen dos renglones con la misma hora y huella, y quien lee los suma.
 */
export class AcumuladorHora {
  private celdas = new Map<string, Celda>();
  private huellasPorHora = new Map<string, number>();

  get pendientes(): number {
    return this.celdas.size;
  }

  registrar(ev: EventoError, ahoraMs: number): void {
    const estado = Number.isFinite(ev.estado) ? Math.trunc(ev.estado) : 500;
    // Un 404 de una URL que ninguna ruta atiende (`/api/x1`, `/api/x2`…) es una sola cosa: «alguien pide lo que no hay».
    const sinRuta = estado === 404 && ev.sinRuta === true;
    const metodo = cortarSeguro(String(ev.metodo ?? '').toUpperCase(), 10);
    const ruta = sinRuta ? RUTA_SIN_RUTA : cortarSeguro(String(ev.ruta ?? ''), 160);
    const codigo = ev.codigo ? cortarSeguro(String(ev.codigo), 80) : null;
    const mensaje = sinRuta ? MENSAJE_SIN_RUTA : cortarSeguro(normalizarMensaje(ev.mensaje), MAX_MENSAJE);
    const hora = inicioDeHora(ahoraMs);
    const momento = new Date(ahoraMs).toISOString();

    let huella = huellaDeError({ metodo, ruta, estado, codigo, mensaje });
    let llave = `${hora}|${huella}`;
    let celda = this.celdas.get(llave);
    if (!celda) {
      const usadas = this.huellasPorHora.get(hora) ?? 0;
      // Los últimos lugares de la hora son solo para fallas del servidor (5xx).
      const tope = estado >= 500 ? MAX_HUELLAS_POR_HORA : MAX_HUELLAS_POR_HORA - HUELLAS_RESERVADAS_5XX;
      if (usadas >= tope) {
        // Una avalancha de errores distintos (un escáner, un bucle) no puede llenar la memoria ni la tabla.
        huella = HUELLA_DESBORDE;
        llave = `${hora}|${huella}`;
        celda = this.celdas.get(llave);
        if (!celda) {
          celda = {
            v: 1, hora, huella, metodo: '*', ruta: '*', estado: 0, codigo: null,
            mensaje: 'Errores distintos que ya no cupieron en esta hora', n: 0, anonimos: 0,
            primera: momento, ultima: momento, quienes: new Set(),
          };
          this.celdas.set(llave, celda);
        }
      } else {
        this.huellasPorHora.set(hora, usadas + 1);
        celda = {
          v: 1, hora, huella, metodo, ruta, estado, codigo, mensaje, n: 0, anonimos: 0,
          primera: momento, ultima: momento, quienes: new Set(),
        };
        this.celdas.set(llave, celda);
      }
    }
    celda.n += 1;
    celda.ultima = momento;
    const quien = ev.usuarioId;
    if (typeof quien === 'number' && Number.isInteger(quien) && quien > 0) {
      if (celda.quienes.size < MAX_PERSONAS) celda.quienes.add(quien);
    } else {
      celda.anonimos += 1;
    }
  }

  /** Entrega lo acumulado y empieza de cero. El cupo de huellas se conserva solo para la hora en curso. */
  vaciar(ahoraMs: number): RenglonHora[] {
    const renglones: RenglonHora[] = [];
    for (const { quienes, ...resto } of this.celdas.values()) {
      renglones.push({ ...resto, personas: quienes.size });
    }
    this.celdas.clear();
    const horaActual = inicioDeHora(ahoraMs);
    for (const hora of [...this.huellasPorHora.keys()]) {
      if (hora !== horaActual) this.huellasPorHora.delete(hora);
    }
    return renglones;
  }
}

export type ResumenError = {
  huella: string;
  metodo: string;
  ruta: string;
  estado: number;
  codigo: string | null;
  mensaje: string;
  veces: number;
  /** Suma de personas por tramo: es un máximo, la misma persona puede contarse en dos tramos. */
  personasMax: number;
  anonimos: number;
  horas: number;
  primera: string;
  ultima: string;
  /** Versiones (commit corto) en las que se vio. */
  versiones: string[];
};

/**
 * Suma los renglones guardados (uno por tramo) en un resumen por error, del que más pasó al que menos.
 * Tolera basura: lo que no tiene la forma de un renglón v1 se ignora.
 */
export function resumirRenglones(filas: unknown[]): ResumenError[] {
  const porHuella = new Map<string, ResumenError & { _horas: Set<string>; _versiones: Set<string> }>();
  for (const cruda of filas) {
    const f = cruda as Partial<RenglonHora> & { version?: unknown };
    if (!f || typeof f !== 'object' || f.v !== 1) continue;
    if (typeof f.huella !== 'string' || typeof f.n !== 'number' || !Number.isFinite(f.n) || f.n <= 0) continue;
    let r = porHuella.get(f.huella);
    if (!r) {
      r = {
        huella: f.huella,
        metodo: String(f.metodo ?? ''),
        ruta: String(f.ruta ?? ''),
        estado: Number(f.estado ?? 0),
        codigo: typeof f.codigo === 'string' ? f.codigo : null,
        mensaje: String(f.mensaje ?? ''),
        veces: 0, personasMax: 0, anonimos: 0, horas: 0,
        primera: String(f.primera ?? ''), ultima: String(f.ultima ?? ''),
        versiones: [], _horas: new Set(), _versiones: new Set(),
      };
      porHuella.set(f.huella, r);
    }
    r.veces += f.n;
    r.personasMax += typeof f.personas === 'number' ? f.personas : 0;
    r.anonimos += typeof f.anonimos === 'number' ? f.anonimos : 0;
    if (typeof f.hora === 'string') r._horas.add(f.hora);
    if (typeof f.version === 'string' && f.version) r._versiones.add(f.version);
    if (typeof f.primera === 'string' && f.primera && (!r.primera || f.primera < r.primera)) r.primera = f.primera;
    if (typeof f.ultima === 'string' && f.ultima > r.ultima) r.ultima = f.ultima;
  }
  return [...porHuella.values()]
    .map(({ _horas, _versiones, ...r }) => ({ ...r, horas: _horas.size, versiones: [..._versiones].sort() }))
    .sort((a, b) => b.veces - a.veces || (a.huella < b.huella ? -1 : 1));
}
