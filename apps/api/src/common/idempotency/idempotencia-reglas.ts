import { stripSecrets } from '../security/strip-secrets.interceptor.js';
import { huella } from './clave-idempotencia.js';

/**
 * Las reglas puras del interceptor general de `Idempotency-Key`: qué rutas cubre, qué cuerpos y respuestas se
 * guardan y cuánto vive cada cosa. Sin Nest ni base de datos, para que se puedan probar una por una.
 */

/** Interruptor del Piloto (`PUT /api/settings`, categoría `piloto`). Sin fila: `observar`. */
export const CLAVE_PILOTO_IDEMPOTENCIA = 'piloto.idempotencia';

/** Los métodos que cambian datos. Un GET se repite sin riesgo y no lleva clave. */
export const METODOS_QUE_CAMBIAN = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Cuánto vive una petición ya terminada. Pasado esto, la misma clave se trata como una petición nueva. */
export const VIDA_TERMINADA_SEG = 24 * 60 * 60;
/** Cuánto dura el «estoy trabajando en esto». Si el proceso muere a medias, pasado esto otra petición puede tomarla. */
export const VIDA_EN_CURSO_SEG = 120;
/** Cuánto espera una repetición a que termine la primera antes de pedirle a la app que reintente. */
export const ESPERA_EN_CURSO_MS = 4_000;
export const PASO_ESPERA_MS = 200;
/** Cada cuánto, como máximo y por proceso, se borran las claves vencidas. */
export const LIMPIEZA_CADA_MS = 10 * 60 * 1000;
export const LIMPIEZA_LOTE = 500;

/**
 * LO ÚNICO QUE ESTE INTERCEPTOR PUEDE CONTESTAR POR SU CUENTA (y por qué)
 * ----------------------------------------------------------------------
 * Las apps (Android: `OfflineSyncCoordinator.PERMANENT_CLIENT`; iOS: `OfflineSyncCoordinator.permanentClient`) sacan de
 * su cola y DESCARTAN para siempre la mutación que reciba uno de estos códigos. Una checada o una captura hecha sin
 * señal, reenviada, que recibiera uno, se perdería sin que el servidor la hubiera procesado. Por eso ninguna respuesta
 * propia del interceptor puede ser uno de ellos. La prueba `respuestas-seguras-para-apps.spec.ts` lee los dos archivos
 * de las apps y falla si alguno agrega un código que aquí no está, o si el interceptor llegara a contestar uno.
 *
 * Lo que sí contesta: (1) en `activo`, la respuesta 2xx que ya había guardado; (2) en `activo`, 425 con `Retry-After`
 * cuando la primera petición de esa clave sigue en curso (las apps lo reintentan: no está en ninguna lista).
 */
export const CODIGOS_QUE_LAS_APPS_DESCARTAN: readonly number[] = [400, 401, 403, 404, 409, 410, 422];

/**
 * «Todavía lo estoy procesando, vuelve a intentar.» Es 425 y no 409 a propósito: las apps reintentan un 425 con su
 * espera creciente (2 s, 4 s, 8 s… hasta 5 min, 8 intentos) y descartan un 409. Como una petición «en curso» vive 120 s
 * (`VIDA_EN_CURSO_SEG`) y el séptimo intento llega después de 126 s de esperas (2+4+8+16+32+64), el 425 no agota en la
 * práctica los 8 intentos de una app: cuando la clave en curso vence, la repetición la toma y corre.
 */
export const CODIGO_EN_CURSO = 425;

/** Solo se repite un éxito (2xx): un código de error guardado a mano o por una versión vieja se ignora y la petición corre. */
export function esEstadoDeExito(estado: unknown): estado is number {
  return typeof estado === 'number' && Number.isInteger(estado) && estado >= 200 && estado < 300;
}

/** Una petición con cuerpo más grande que esto no se cubre: no se calcula su huella ni se guarda nada. */
export const CUERPO_MAX_BYTES = 1_000_000;
/** Una respuesta más larga que esto no se guarda (la petición se libera y, si se repite, corre otra vez). */
export const RESPUESTA_MAX_CARACTERES = 100_000;
export const RUTA_MAX = 300;

/**
 * Rutas donde NO se aplica nunca, aunque venga la cabecera: sesiones y contraseñas (la respuesta lleva tokens y no
 * debe quedar en la base), los portales, el acceso por llave de la API, los webhooks y el flujo de INTEGRA que entra
 * a miles por día. Una ruta que coincide se deja pasar tal cual, como si no hubiera cabecera.
 */
const FRAGMENTOS_EXCLUIDOS = [
  '/auth',
  '/login',
  '/logout',
  'password',
  'contrasena',
  '/mfa',
  'token',
  '/oauth',
  '/sso',
  '/scim',
  'api-key',
  'apikey',
  'secret',
  'webhook',
  '/portal/',
  'integra/hik',
  '/health',
];

/**
 * Rutas que ya guardan su propia clave de envío y por eso NO pasan por aquí: las notas del historial
 * (`POST /api/expediente/:tipo/:id/notas`, ver `ExpedienteService.comentar`) contestan la nota ya guardada con la misma
 * clave SIN límite de tiempo y sin importar el texto. Una segunda capa con otras reglas (24 h, 409 por texto distinto)
 * solo podría contradecir ese contrato.
 */
const RUTAS_CON_CLAVE_PROPIA: readonly RegExp[] = [/^\/api\/expediente\/[^/]+\/\d+\/notas\/?$/i];

/** ¿Esta ruta (sin la cadena de consulta) entra al interceptor? */
export function rutaCubierta(ruta: string): boolean {
  if (!ruta || ruta.length > RUTA_MAX) return false;
  const minuscula = ruta.toLowerCase();
  if (!minuscula.startsWith('/api/')) return false;
  if (RUTAS_CON_CLAVE_PROPIA.some((r) => r.test(ruta))) return false;
  return !FRAGMENTOS_EXCLUIDOS.some((f) => minuscula.includes(f));
}

/** `/api/x?a=1` → `{ ruta: '/api/x', consulta: '?a=1' }`. */
export function partirUrl(url: unknown): { ruta: string; consulta: string } {
  const texto = typeof url === 'string' ? url : '';
  const corte = texto.indexOf('?');
  return corte < 0 ? { ruta: texto, consulta: '' } : { ruta: texto.slice(0, corte), consulta: texto.slice(corte) };
}

/** ¿Es un formulario con archivos? El interceptor solo lo cubre con una clave del primer envío. */
export function esMultipart(contentType: unknown): boolean {
  return typeof contentType === 'string' && contentType.toLowerCase().includes('multipart/');
}

/** `Content-Length` más grande que el tope (o ilegible pero presente y enorme). */
export function cuerpoDemasiadoGrande(contentLength: unknown): boolean {
  const largo = Number(contentLength);
  return Number.isFinite(largo) && largo > CUERPO_MAX_BYTES;
}

/**
 * La huella de lo que pidió la petición: la cadena de consulta y el cuerpo ya leído. Dos envíos con la misma clave
 * pero distinta huella son una clave reutilizada para otra cosa.
 *
 * `offline: true` no cuenta: es la marca que la cola sin conexión de Android le agrega al mismo envío
 * (`OfflineQueueBody.markOffline`). Contarla haría que una checada y su reenvío parecieran dos.
 */
export function huellaDePeticion(consulta: string, cuerpo: unknown): string {
  let texto: string;
  try {
    texto = typeof cuerpo === 'string' ? cuerpo : JSON.stringify(sinMarcaDeCola(cuerpo) ?? {}, enOrden);
  } catch {
    texto = '[no serializable]';
  }
  return huella(`${consulta}\n${texto ?? ''}`);
}

function sinMarcaDeCola(cuerpo: unknown): unknown {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo) || (cuerpo as Record<string, unknown>)['offline'] !== true) return cuerpo;
  const { offline: _marca, ...resto } = cuerpo as Record<string, unknown>;
  return resto;
}

/** Las llaves en orden: el iPhone no promete escribir un mismo cuerpo dos veces en el mismo orden. */
function enOrden(_llave: string, valor: unknown): unknown {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return valor;
  return Object.fromEntries(Object.entries(valor).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** Llaves que delatan un secreto: si la respuesta trae alguna, no se guarda. */
/** Una fecha, no un secreto: viene en el `User` completo que traen gastos, pagos y cotizaciones. */
const LLAVES_QUE_NO_SON_SECRETO: ReadonlySet<string> = new Set(['passwordChangedAt']);
const LLAVE_SENSIBLE = /token|secret|passw|contrase|apikey|api_key|authorization|cookie|credential|jwt/i;
const MAX_NODOS = 20_000;
const MAX_PROFUNDIDAD = 14;

/** ¿Algún objeto de la respuesta trae una llave de secreto? Si el árbol es demasiado grande, se asume que sí. */
export function traeSecretos(valor: unknown): boolean {
  let visitados = 0;
  const visto = new WeakSet<object>();
  const recorrer = (v: unknown, nivel: number): boolean => {
    if (v === null || typeof v !== 'object') return false;
    if (visto.has(v as object)) return false;
    visto.add(v as object);
    if (++visitados > MAX_NODOS || nivel > MAX_PROFUNDIDAD) return true;
    if (Array.isArray(v)) return v.some((x) => recorrer(x, nivel + 1));
    for (const [llave, hijo] of Object.entries(v as Record<string, unknown>)) {
      if (LLAVE_SENSIBLE.test(llave) && !LLAVES_QUE_NO_SON_SECRETO.has(llave)) return true;
      if (recorrer(hijo, nivel + 1)) return true;
    }
    return false;
  };
  return recorrer(valor, 0);
}

/** Lo que se guarda de una respuesta (la columna `responseBody`). `v` permite cambiar la forma sin romper lo viejo. */
export type RespuestaGuardada = {
  v: 1;
  /** El manejador no devolvió nada (204 o similar). */
  vacio: boolean;
  cuerpo?: unknown;
  /** Cuántas veces llegó la misma clave con el mismo cuerpo después de terminada (se cuenta en `observar`). */
  repeticiones?: number;
  /** Cuántas veces llegó la misma clave con OTRO cuerpo. */
  cuerposDistintos?: number;
};

export type Serializada = { ok: true; json: string } | { ok: false; motivo: 'no-json' | 'grande' | 'secretos' };

/**
 * La respuesta del manejador lista para guardar, o por qué no se guarda. Lo que no es JSON simple (archivos,
 * streams, buffers), lo muy largo y lo que trae llaves de secreto se descarta: esa petición no queda protegida.
 */
export function serializarRespuesta(original: unknown): Serializada {
  // Lo mismo que recibe la persona: `StripSecretsInterceptor` corre después y quita estas llaves. Sin quitarlas aquí, toda
  // respuesta con un `User` completo se quedaba sin guardar y el envío repetido se volvía a ejecutar.
  const dato = stripSecrets(original);
  if (dato === undefined || dato === null) {
    return { ok: true, json: JSON.stringify({ v: 1, vacio: true } satisfies RespuestaGuardada) };
  }
  if (typeof dato === 'function' || typeof dato === 'symbol' || typeof dato === 'bigint') return { ok: false, motivo: 'no-json' };
  if (typeof dato === 'object') {
    const o = dato as Record<string, unknown>;
    if (Buffer.isBuffer(dato) || typeof o['pipe'] === 'function' || typeof o['getStream'] === 'function') {
      return { ok: false, motivo: 'no-json' };
    }
    if (traeSecretos(dato)) return { ok: false, motivo: 'secretos' };
  }
  let cuerpoJson: string | undefined;
  try {
    cuerpoJson = JSON.stringify(dato);
  } catch {
    return { ok: false, motivo: 'no-json' };
  }
  if (cuerpoJson === undefined) return { ok: false, motivo: 'no-json' };
  if (cuerpoJson.length > RESPUESTA_MAX_CARACTERES) return { ok: false, motivo: 'grande' };
  // Se guarda la copia ya pasada por JSON: es exactamente lo que Express habría escrito en la respuesta.
  const envoltura: RespuestaGuardada = { v: 1, vacio: false, cuerpo: JSON.parse(cuerpoJson) as unknown };
  return { ok: true, json: JSON.stringify(envoltura) };
}

/** Lee lo guardado. `null` si no tiene la forma conocida (entonces la petición se deja correr como siempre). */
export function leerRespuestaGuardada(guardada: unknown): RespuestaGuardada | null {
  let valor = guardada;
  if (typeof valor === 'string') {
    try {
      valor = JSON.parse(valor);
    } catch {
      return null;
    }
  }
  if (!valor || typeof valor !== 'object') return null;
  const r = valor as Partial<RespuestaGuardada>;
  if (r.v !== 1 || typeof r.vacio !== 'boolean') return null;
  return r as RespuestaGuardada;
}
