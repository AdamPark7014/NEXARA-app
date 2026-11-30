/**
 * Expediente de un registro: quién cambió qué, con su antes y su después.
 *
 * La bitácora general guarda cada petición, pero no el valor anterior (en producción, 0 renglones lo traen) y la mitad
 * son escrituras masivas sin id. Por eso no sirve para contestar «¿quién le cambió la fecha a esta actividad?» ni para
 * deshacer. El expediente guarda SOLO los campos que cada tipo declara como seguidos (`tipos-registro.ts`), y solo
 * cuando de verdad cambiaron.
 *
 * Este archivo es puro: compara y da forma. Guardar y leer lo hace `expediente.service.ts`.
 */
import { TIPOS_REGISTRO, normalizarTipo, tipoRegistro, type ClaveTipo } from '../registros/tipos-registro.js';
import { PERMISSIONS } from '../permissions.js';
import { ROLES } from '../rbac/roles.v2.js';
import { puedeVerPrecios, type Actor } from '../visibilidad/visibilidad.js';

export type ClaseExpediente = 'cambio' | 'alta' | 'comentario' | 'sistema';
/** De dónde vino el cambio. `regla` e `ia` son los motores automáticos. */
export type OrigenExpediente = 'web' | 'app' | 'regla' | 'ia' | 'sistema';

/**
 * De dónde vino una petición, según su User-Agent: `app` si la mandó una de las dos apps nativas, `web` en lo demás
 * (navegador, o sin dato). Las apps se presentan como `NexaraApp/<versión> (Android …)` o `NexaraApp/<versión> (iOS …)`.
 * La cola sin conexión de Android reenviaba con `okhttp/…` pelón y la de iOS con `CFNetwork/… Darwin/…`: ningún
 * navegador manda eso (el WebView lleva `Mozilla/`), así que también cuentan como app. Mismo criterio que
 * `origenChecada` en asistencia, sin traer ese módulo.
 */
export function origenDeUserAgent(userAgent?: string | null): OrigenExpediente {
  const ua = String(userAgent ?? '').trim().toLowerCase();
  if (!ua) return 'web';
  if (/nexaraapp\//.test(ua)) return 'app';
  if (/^okhttp\//.test(ua)) return 'app';
  if (/cfnetwork\/.*darwin\//.test(ua) && !/mozilla\//.test(ua)) return 'app';
  return 'web';
}

/** Quien consulta: es el `req.user` de la sesión. */
export type QuienConsulta = {
  id?: number;
  superadmin?: boolean | null;
  isSuperAdmin?: boolean | null;
  role?: string | null;
  admin?: boolean | null;
  roleFlags?: { accesoConsoleAdmin?: boolean | null } | null;
  permissions?: readonly string[] | null;
  accesos?: readonly string[] | null;
};

/** Mismo criterio que `RbacGuard` para decir que alguien es administrador de la consola (el superadmin también). */
export function esAdministradorConsola(user: QuienConsulta | null | undefined): boolean {
  if (!user) return false;
  if (user.superadmin || user.isSuperAdmin || user.role === ROLES.SUPER_ADMIN) return true;
  return Boolean(user.admin || user.roleFlags?.accesoConsoleAdmin || user.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN));
}

/** Tipos que no son lista roja pero cuyo antes y después traen montos: se ven con el mismo permiso que los montos. */
export const TIPOS_CON_MONTOS: readonly ClaveTipo[] = ['Cotizacion', 'OperationalProject'];

export type AccesoExpediente = 'ok' | 'solo-administradores' | 'sin-precios';

/**
 * Quién puede leer el historial de un tipo, además de tener la bitácora (`AUDIT_VIEW`):
 * - lista roja (dinero, nómina, personas): solo administradores de la consola;
 * - cotizaciones y proyectos (montos): quien ve precios (`precios.ver`; con «quién ve qué» apagado, todos);
 * - el resto: quien ve la bitácora.
 * El administrador de la consola entra a todo.
 */
export function accesoAlExpediente(tipo: ClaveTipo, user: QuienConsulta | null | undefined): AccesoExpediente {
  if (esAdministradorConsola(user)) return 'ok';
  if (tipoRegistro(tipo)?.rojo) return 'solo-administradores';
  if (TIPOS_CON_MONTOS.includes(tipo) && !puedeVerPrecios(user as Actor | null | undefined)) return 'sin-precios';
  return 'ok';
}

export type CambioDeCampo = { antes: ValorSeguido; despues: ValorSeguido };
export type ValorSeguido = string | number | boolean | null;

/** Largo máximo de un texto guardado. */
export const MAX_TEXTO_SEGUIDO = 300;
/** Nombres de campo que jamás se guardan aunque alguien los declare por error. */
const NUNCA = /pass|secret|token|hash|mfa|clabe|cuenta|tarjeta|card|curp|nss/i;

/** ¿El nombre del campo suena a dato que jamás se guarda ni se muestra? También se revisa al leer. */
export function esCampoSensible(campo: string): boolean {
  return NUNCA.test(campo);
}

/** Un valor comparable y guardable: fechas a ISO, decimales a número o texto, objetos a JSON corto. */
export function valorSeguido(valor: unknown): ValorSeguido {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'boolean') return valor;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (typeof valor === 'bigint') return valor.toString();
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor.toISOString();
  if (typeof valor === 'string') return valor.length > MAX_TEXTO_SEGUIDO ? `${valor.slice(0, MAX_TEXTO_SEGUIDO)}…` : valor;
  // Decimal de Prisma y parecidos: se guardan por su texto.
  const texto = typeof (valor as { toFixed?: unknown }).toFixed === 'function' || typeof (valor as { toNumber?: unknown }).toNumber === 'function'
    ? String(valor)
    : (() => {
        try {
          return JSON.stringify(valor) ?? '';
        } catch {
          return '';
        }
      })();
  return texto.length > MAX_TEXTO_SEGUIDO ? `${texto.slice(0, MAX_TEXTO_SEGUIDO)}…` : texto;
}

/**
 * Qué campos seguidos cambiaron entre `antes` y `despues`. Solo compara los campos que vienen en LOS DOS objetos: si
 * quien llama no leyó un campo, no se inventa un cambio. Devuelve `null` si no cambió nada que se siga.
 */
export function diffSeguido(
  tipo: unknown,
  antes: Record<string, unknown> | null | undefined,
  despues: Record<string, unknown> | null | undefined,
): Record<string, CambioDeCampo> | null {
  const clave = normalizarTipo(tipo);
  if (!clave || !antes || !despues) return null;
  const cambios: Record<string, CambioDeCampo> = {};
  for (const campo of TIPOS_REGISTRO[clave].camposSeguidos as readonly string[]) {
    if (NUNCA.test(campo)) continue;
    if (!(campo in antes) || !(campo in despues)) continue;
    const a = valorSeguido(antes[campo]);
    const d = valorSeguido(despues[campo]);
    if (a !== d) cambios[campo] = { antes: a, despues: d };
  }
  return Object.keys(cambios).length ? cambios : null;
}

/** Lo que se guarda en la fila (columna `changes`). `v` permite cambiar la forma más adelante sin romper lo viejo. */
export type FilaExpediente = {
  v: 1;
  clase: ClaseExpediente;
  origen: OrigenExpediente;
  campos?: Record<string, CambioDeCampo>;
  nota?: string;
  /** Qué regla o función automática lo hizo, si aplica. */
  motor?: string;
  /**
   * Si esta entrada deshace otra del mismo registro: el id de esa otra, tal como se ve en el Historial (el de
   * `audit_logs`). Solo lo escribe «Deshacer desde el historial» (`piloto.historial_deshacer`); ausente = no deshace nada.
   */
  revierteId?: number;
};

export type EntradaExpediente = {
  id: number;
  at: string;
  tipo: ClaveTipo;
  registroId: number;
  clase: ClaseExpediente;
  origen: OrigenExpediente;
  autor: { id: number; nombre: string } | null;
  campos: Array<{ campo: string; antes: ValorSeguido; despues: ValorSeguido }>;
  nota: string | null;
  motor: string | null;
  /**
   * El id VISIBLE (el mismo que se ve en el Historial) de la entrada que ésta deshace. Solo está si la fila lo trae:
   * una entrada normal no lleva la llave.
   */
  revierteId?: number;
};

const CLASES: readonly ClaseExpediente[] = ['cambio', 'alta', 'comentario', 'sistema'];
const ORIGENES: readonly OrigenExpediente[] = ['web', 'app', 'regla', 'ia', 'sistema'];

/** Una fila guardada → una entrada para mostrar. Tolera basura: lo que no tiene la forma v1 da `null`. */
export function leerFilaExpediente(fila: {
  id: number;
  createdAt: Date;
  entityType: string;
  entityId: number;
  changes: unknown;
  user?: { id: number; nombre: string } | null;
}): EntradaExpediente | null {
  const tipo = normalizarTipo(fila.entityType);
  const c = fila.changes as Partial<FilaExpediente> | null;
  if (!tipo || !c || typeof c !== 'object' || c.v !== 1) return null;
  if (!CLASES.includes(c.clase as ClaseExpediente)) return null;
  const campos: EntradaExpediente['campos'] = [];
  if (c.campos && typeof c.campos === 'object') {
    for (const [campo, cambio] of Object.entries(c.campos)) {
      if (!cambio || typeof cambio !== 'object') continue;
      campos.push({ campo, antes: valorSeguido((cambio as CambioDeCampo).antes), despues: valorSeguido((cambio as CambioDeCampo).despues) });
    }
  }
  return {
    id: fila.id,
    at: fila.createdAt.toISOString(),
    tipo,
    registroId: fila.entityId,
    clase: c.clase as ClaseExpediente,
    origen: ORIGENES.includes(c.origen as OrigenExpediente) ? (c.origen as OrigenExpediente) : 'sistema',
    autor: fila.user ? { id: fila.user.id, nombre: fila.user.nombre } : null,
    campos,
    nota: typeof c.nota === 'string' && c.nota ? c.nota : null,
    motor: typeof c.motor === 'string' && c.motor ? c.motor : null,
    // La llave solo existe en la entrada que deshace otra: una entrada normal sale idéntica a como siempre.
    ...(esIdDeEntrada(c.revierteId) ? { revierteId: c.revierteId } : {}),
  };
}

/** Un id de entrada válido: entero positivo. */
function esIdDeEntrada(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor > 0;
}

/**
 * El id que ven la web y las apps de una fila de `historial_registros` (`piloto.historial_tabla` en `activo`).
 *
 * Las filas `EXP` de `audit_logs` se muestran con su propio id (hoy la secuencia va en 9.6 millones) y la web y las
 * apps pueden tenerlas en caché. Los ids de la tabla nueva empiezan en 1 y subirían por el mismo carril: para que una
 * entrada de la tabla nunca choque con una entrada de la bitácora ya vista, la tabla se muestra con este
 * desplazamiento. 1,000 millones cabe en `Int` de 32 bits (Android lo lee como `Long`, iOS como `Int`) y deja 1,147
 * millones de filas por delante; la secuencia de `audit_logs` tardaría décadas en llegar a él.
 *
 * El id de la fila NO cambia: solo el que sale en `GET /api/expediente/…`. Quien más adelante reciba un id de una
 * entrada (por ejemplo «Deshacer», que escribe `revierteId`) lo devuelve a la tabla con `idDeTablaDesdeVisible`.
 */
export const DESPLAZAMIENTO_ID_TABLA = 1_000_000_000;

/** Id de una fila de `historial_registros` → el que se muestra. */
export function idVisibleDeTabla(id: number): number {
  return DESPLAZAMIENTO_ID_TABLA + id;
}

/** El id que se mostró → el de la fila de `historial_registros`; `null` si es de la bitácora (no pasó el desplazamiento). */
export function idDeTablaDesdeVisible(idVisible: number): number | null {
  return Number.isInteger(idVisible) && idVisible > DESPLAZAMIENTO_ID_TABLA ? idVisible - DESPLAZAMIENTO_ID_TABLA : null;
}

/**
 * Dónde guarda la tabla la huella de la `Idempotency-Key` de una nota, sin columna nueva: dentro de `campos`, que en
 * un comentario nunca lleva cambios. La clave jamás se guarda tal cual (es la huella SHA-256 recortada). Esa llave NO
 * sale en lo que se le muestra a la gente: `leerFilaHistorial` la salta, y `armarEntrada` solo ve campos de verdad.
 */
export const CLAVE_ENVIO_EN_CAMPOS = '_claveEnvio';

/** Una fila de `historial_registros` tal como la devuelve Prisma (el modelo no tiene relación con `User`). */
export type FilaHistorial = {
  id: number;
  createdAt: Date;
  tipo: string;
  registroId: number;
  clase: string;
  origen: string;
  autorId: number | null;
  campos: unknown;
  nota: string | null;
  motor: string | null;
  /** Si la fila deshace otra: el id de la otra (de esta misma tabla). Ausente en las filas de siempre. */
  revierteId?: number | null;
};

/**
 * Una fila de la tabla → una entrada para mostrar, con la misma forma que `leerFilaExpediente` (la tabla no lleva el
 * sobre `{ v, clase, … }`: cada dato tiene su columna). `autor` llega ya resuelto, porque la fila solo trae el id.
 * Tolera basura: un tipo o una clase desconocidos dan `null`. El id sale desplazado (`idVisibleDeTabla`).
 */
export function leerFilaHistorial(fila: FilaHistorial, autor: { id: number; nombre: string } | null): EntradaExpediente | null {
  const tipo = normalizarTipo(fila.tipo);
  if (!tipo || !CLASES.includes(fila.clase as ClaseExpediente)) return null;
  const campos: EntradaExpediente['campos'] = [];
  const guardados = fila.campos;
  if (guardados && typeof guardados === 'object' && !Array.isArray(guardados)) {
    for (const [campo, cambio] of Object.entries(guardados as Record<string, unknown>)) {
      if (campo === CLAVE_ENVIO_EN_CAMPOS) continue;
      if (!cambio || typeof cambio !== 'object') continue;
      campos.push({ campo, antes: valorSeguido((cambio as CambioDeCampo).antes), despues: valorSeguido((cambio as CambioDeCampo).despues) });
    }
  }
  return {
    id: idVisibleDeTabla(fila.id),
    at: fila.createdAt.toISOString(),
    tipo,
    registroId: fila.registroId,
    clase: fila.clase as ClaseExpediente,
    origen: ORIGENES.includes(fila.origen as OrigenExpediente) ? (fila.origen as OrigenExpediente) : 'sistema',
    autor,
    campos,
    nota: typeof fila.nota === 'string' && fila.nota ? fila.nota : null,
    motor: typeof fila.motor === 'string' && fila.motor ? fila.motor : null,
    // El id de la otra fila sale desplazado, igual que el de cada entrada de la tabla.
    ...(esIdDeEntrada(fila.revierteId) ? { revierteId: idVisibleDeTabla(fila.revierteId) } : {}),
  };
}

/** El valor que tenía un campo ANTES del último cambio registrado (para deshacer). `undefined` si no hay cambio. */
export function valorAnterior(entradas: readonly EntradaExpediente[], campo: string): ValorSeguido | undefined {
  // `entradas` viene de la más reciente a la más vieja.
  for (const e of entradas) {
    const c = e.campos.find((x) => x.campo === campo);
    if (c) return c.antes;
  }
  return undefined;
}
