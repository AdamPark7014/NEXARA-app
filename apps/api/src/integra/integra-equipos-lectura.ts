import { asList, pick } from '../hikvision-isapi/xml';
import { enmascararTokenEnUrl } from './integra-push.parse';

/**
 * Lectura de a dónde avisa cada equipo, para los scripts de operación.
 *
 * Todo aquí es puro o recibe lo que necesita por parámetro: no abre conexiones
 * ni lee credenciales. Los scripts (`integra-leer-equipos.cjs`,
 * `integra-recablear-equipos.cjs`) ponen el cliente ISAPI y esto pone las reglas:
 * una sola petición por equipo, alto al primer rechazo de credenciales y nada
 * que salga de aquí lleva el token de empuje (la ruta ya sale tapada).
 */

/** Una ranura `httpHosts` de un equipo, lista para imprimir (sin el token). */
export type RanuraAviso = {
  ranura: number | null;
  /** Sin URL o sin host: el equipo no avisa a nadie por esta ranura. */
  vacia: boolean;
  /** `hostName` o, si el equipo direcciona por IP, su `ipAddress`. */
  hostName: string | null;
  /** `hostname` o `ipaddress`, tal como lo guarda el equipo. */
  direccionamiento: string | null;
  protocolo: string | null;
  puerto: number | null;
  /** Ruta con el token tapado (`/api/integra/hik/1/***`). */
  ruta: string | null;
  /** `httpBroken` del equipo: true si él mismo dio el host por caído. */
  hostCaido: boolean | null;
  formato: string | null;
};

/** A qué nombre apunta una ranura respecto del destino que se quiere. */
export type ApuntaA = 'sin-host' | 'destino' | 'integra' | 'ip' | 'otro';

function aBooleano(v: string | null): boolean | null {
  const s = (v ?? '').trim().toLowerCase();
  if (s === 'true') return true;
  if (s === 'false') return false;
  return null;
}

/**
 * Lee las ranuras de la respuesta de `GET /ISAPI/Event/notification/httpHosts`
 * (ya decodificada a objeto). Acepta la lista con o sin su envoltura y no lanza
 * con una respuesta rara: devuelve lista vacía.
 */
export function ranurasDeAviso(xml: unknown): RanuraAviso[] {
  if (xml == null || typeof xml !== 'object') return [];
  const raiz = xml as Record<string, unknown>;
  const lista = (raiz.HttpHostNotificationList ?? raiz) as Record<string, unknown>;
  return asList(lista?.HttpHostNotification).map((n) => {
    const id = Number(pick(n, 'id'));
    const hostName = pick(n, 'hostName') || pick(n, 'ipAddress') || null;
    const url = pick(n, 'url') || '';
    const protocolo = (pick(n, 'protocolType') || '').toLowerCase() || null;
    const puertoLeido = Number(pick(n, 'portNo'));
    const puerto = Number.isFinite(puertoLeido) && puertoLeido > 0 ? puertoLeido : null;
    return {
      ranura: Number.isFinite(id) ? id : null,
      vacia: !url || url === '/' || !hostName || hostName === '0.0.0.0',
      hostName,
      direccionamiento: (pick(n, 'addressingFormatType') || '').toLowerCase() || null,
      protocolo,
      puerto,
      // El token va en la ruta: aquí se tapa, y nada más abajo lo vuelve a ver.
      ruta: url ? enmascararTokenEnUrl(url) : null,
      hostCaido: aBooleano(pick(n, 'httpBroken')),
      formato: pick(n, 'parameterFormatType') || null,
    };
  });
}

/** `integra.` ya no resuelve en el DNS (14-11): es el nombre que se está dejando. */
const NOMBRE_VIEJO = /^integra\.nexara\.com\.mx$/i;

export function clasificarHost(hostName: string | null, destino: string | null): ApuntaA {
  if (!hostName) return 'sin-host';
  const h = hostName.trim().toLowerCase();
  if (destino && h === destino.trim().toLowerCase()) return 'destino';
  if (NOMBRE_VIEJO.test(h)) return 'integra';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return 'ip';
  return 'otro';
}

/** El nombre de host de una base (`https://api.nexara.com.mx` → `api.nexara.com.mx`), o null si no se lee. */
export function hostDeBase(base: string): string | null {
  try {
    return new URL(base).hostname || null;
  } catch {
    return null;
  }
}

/**
 * ¿Es una IP a la que se le pueden mandar las credenciales del sitio?
 *
 * Solo direcciones privadas de la LAN: un error al teclear una IP no debe mandar
 * el usuario y la contraseña de los equipos a una dirección pública. Las
 * `192.168.254.x` son el PoE interno del grabador y no existen en la LAN.
 */
export function esIpDeLan(ip: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip ?? '').trim());
  if (!m) return false;
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if ([a, b, c, Number(m[4])].some((n) => n > 255)) return false;
  if (a === 192 && b === 168 && c === 254) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export type EquipoLeido = {
  ip: string;
  ranuras: Array<RanuraAviso & { apuntaA: ApuntaA; cambiaria: boolean }>;
  /** Mensaje corto y sin token si la lectura falló; null si respondió. */
  error: string | null;
  /** El equipo rechazó el usuario o la contraseña: se detuvo todo. */
  credencialesRechazadas: boolean;
};

export type LecturaDeEquipos = {
  equipos: EquipoLeido[];
  /** IP del equipo que rechazó las credenciales y detuvo la lectura. */
  detenidoEn: string | null;
  /** IPs que no se llegaron a leer por esa detención. */
  sinLeer: string[];
};

/**
 * Lo único que los scripts imprimen: el objeto en JSON, con cualquier token que
 * se haya colado (ruta, mensaje de error, lo que sea) tapado a última hora.
 */
export function salidaSegura(valor: unknown): string {
  return enmascararTokenEnUrl(JSON.stringify(valor, null, 2));
}

function mensajeCorto(e: unknown): string {
  const texto = e instanceof Error ? e.message : String(e);
  return enmascararTokenEnUrl(texto.slice(0, 160));
}

/**
 * Lee, equipo por equipo, a dónde avisa cada uno.
 *
 * - UNA petición por equipo (`leer(ip)`), sin reintento: cada petición puede
 *   ocupar una ranura del firmware.
 * - `pausaMs` (2 s por omisión) entre un equipo y el siguiente.
 * - Si un equipo rechaza las credenciales se DETIENE todo: a los 5 rechazos el
 *   equipo se bloquea 30 min y los demás comparten la misma cuenta.
 * - Un fallo cualquiera de un equipo (red, timeout) se anota y se sigue con el
 *   siguiente; no se reintenta.
 *
 * `destino` es el nombre al que se quiere llegar (`hostDeBase(publicBase())`):
 * sirve para marcar qué ranuras ya están ahí y cuáles cambiarían.
 */
export async function leerEquipos(opts: {
  ips: string[];
  leer: (ip: string) => Promise<unknown>;
  esRechazoDeCredenciales: (e: unknown) => boolean;
  destino: string | null;
  pausaMs?: number;
  dormir?: (ms: number) => Promise<void>;
}): Promise<LecturaDeEquipos> {
  const pausaMs = opts.pausaMs ?? 2_000;
  const dormir = opts.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const ips = [...new Set(opts.ips)];
  const equipos: EquipoLeido[] = [];
  let detenidoEn: string | null = null;
  let leidos = 0;

  for (const ip of ips) {
    if (leidos > 0 && pausaMs > 0) await dormir(pausaMs);
    leidos += 1;
    try {
      const ranuras = ranurasDeAviso(await opts.leer(ip)).map((r) => {
        const apuntaA = clasificarHost(r.hostName, opts.destino);
        return { ...r, apuntaA, cambiaria: !r.vacia && apuntaA !== 'destino' };
      });
      equipos.push({ ip, ranuras, error: null, credencialesRechazadas: false });
    } catch (e) {
      const rechazo = opts.esRechazoDeCredenciales(e);
      equipos.push({ ip, ranuras: [], error: mensajeCorto(e), credencialesRechazadas: rechazo });
      if (rechazo) {
        detenidoEn = ip;
        break;
      }
    }
  }

  const hechos = new Set(equipos.map((e) => e.ip));
  return { equipos, detenidoEn, sinLeer: ips.filter((ip) => !hechos.has(ip)) };
}
