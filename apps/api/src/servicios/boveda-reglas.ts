/**
 * Caja fuerte de los clientes de servicio (16-12-2026): reglas puras, sin base de datos.
 *
 * Adam: «la caja fuerte de clientes no es por sucursal, es por cliente… cada sucursal puede ver lo suyo, el cliente
 * puede ver la de todas las sucursales y lo suyo, y nosotros podemos verlo todo»; «el cliente puede desactivar y
 * activar sucursales… cambiar contraseñas… y a nosotros nos las cambie también… aunque cambie, la podamos seguir
 * viendo la nueva»; quién de Nexara la abre: el CEO, quien lleva la cuenta (Luis), Getsemaní y Adam (tarjeta del
 * 16-12, 07:17 UTC). Todo lo que decide quién abre, qué ve y cómo se firma la ficha de 5 minutos vive aquí.
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { ACCESOS, esSuperAdmin, tieneAcceso, type Actor } from '../common/visibilidad/visibilidad.js';

/** Minutos que la caja queda abierta tras volver a escribir la contraseña. */
export const VIGENCIA_BOVEDA_MS = 5 * 60_000;
/** Vigencia del código que llega al correo de quien es de Nexara. */
export const VIGENCIA_CODIGO_MS = 10 * 60_000;
/** Vigencia del enlace para restablecer la contraseña de la caja del cliente. */
export const VIGENCIA_RESTABLECER_MS = 30 * 60_000;

export const TIPOS_SECRETO = ['PORTAL', 'EQUIPO'] as const;
export type TipoSecreto = (typeof TIPOS_SECRETO)[number];

export type QuienTipo = 'NEXARA' | 'CLIENTE' | 'SUCURSAL' | 'SISTEMA';

/**
 * ¿Esta persona de Nexara puede ABRIR la caja de ese cliente (ver contraseñas)?
 * Dirección general (Christian, y Adam como dueño de la plataforma: los dos llegan como superadmin), quien tenga el
 * acceso por persona `boveda.clientes` (así se le da a Getsemaní sin poner su id en el código) y quien lleva la
 * cuenta (`encargadoId`, hoy Luis). Nadie más: ni técnicos ni soporte, aunque estén en la sala.
 */
export function abreBovedaDe(actor: Actor | null | undefined, cliente: { encargadoId: number | null }): boolean {
  if (!actor?.id) return false;
  if (esSuperAdmin(actor)) return true;
  if (tieneAcceso(actor, ACCESOS.BOVEDA_CLIENTES)) return true;
  return cliente.encargadoId != null && cliente.encargadoId === actor.id;
}

/** Sesión del portal (la del cliente o la de una sucursal). */
export type AlcancePortal = { tipo: 'cliente' | 'sucursal'; clienteId: number; sucursalId: number | null };

/** ¿La sesión del portal alcanza un secreto o una sucursal? El cliente: todo lo suyo. La sucursal: solo lo suyo. */
export function portalAlcanza(s: AlcancePortal, objetivo: { clienteId: number; sucursalId: number | null }): boolean {
  if (objetivo.clienteId !== s.clienteId) return false;
  if (s.tipo === 'cliente') return true;
  return objetivo.sucursalId != null && objetivo.sucursalId === s.sucursalId;
}

/** Solo la cuenta del cliente prende y apaga accesos de sus sucursales; la sucursal no se apaga a sí misma. */
export function portalPuedeActivar(s: AlcancePortal, objetivo: { clienteId: number; sucursalId: number | null }): boolean {
  return s.tipo === 'cliente' && objetivo.clienteId === s.clienteId && objetivo.sucursalId != null;
}

// ── Ficha de 5 minutos ──────────────────────────────────────────────────────────

const ALCANCE_FICHA = 'servicio-boveda';
const b64 = (x: Buffer | string) => Buffer.from(x).toString('base64url');
const firmar = (cuerpo: string, secreto: string) => createHmac('sha256', secreto).update(cuerpo).digest('base64url');

/** `u:<id>` para alguien de Nexara; `p:<cliente>:<sucursal|0>` para el portal. */
export function sujetoNexara(userId: number): string {
  return `u:${userId}`;
}
export function sujetoPortal(s: AlcancePortal): string {
  return `p:${s.clienteId}:${s.sucursalId ?? 0}`;
}

export function emitirFichaBoveda(sujeto: string, secreto: string, ahora = Date.now()): { ficha: string; venceEn: number } {
  if (!secreto) throw new Error('Falta el secreto para firmar la ficha');
  const carga = { sub: sujeto, exp: ahora + VIGENCIA_BOVEDA_MS, scope: ALCANCE_FICHA };
  const cuerpo = b64(JSON.stringify(carga));
  return { ficha: `${cuerpo}.${firmar(cuerpo, secreto)}`, venceEn: carga.exp };
}

/** ¿La ficha es de ese sujeto, la firmó este servidor y sigue vigente? Nunca lanza. */
export function fichaBovedaValida(ficha: unknown, sujeto: string, secreto: string, ahora = Date.now()): boolean {
  if (!secreto || typeof ficha !== 'string') return false;
  const partes = ficha.split('.');
  if (partes.length !== 2) return false;
  const [cuerpo, firma] = partes as [string, string];
  const a = Buffer.from(firma);
  const b = Buffer.from(firmar(cuerpo, secreto));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const c = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8'));
    return c?.scope === ALCANCE_FICHA && c?.sub === sujeto && typeof c?.exp === 'number' && c.exp > ahora;
  } catch {
    return false;
  }
}

// ── Contraseñas, códigos y enlaces ─────────────────────────────────────────────

// Sin 0/O, 1/l/I: se lee y se dicta sin confusiones.
const MAY = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN = 'abcdefghijkmnpqrstuvwxyz';
const NUM = '23456789';

/**
 * Contraseña al azar del sistema (nunca de la IA), en tres bloques que se dictan por teléfono: «Kq7m-Vt2R-w9pX».
 * Siempre trae mayúscula, minúscula y número.
 */
export function generarContrasenaBoveda(): string {
  const todo = MAY + MIN + NUM;
  const pick = (s: string) => s[randomInt(s.length)]!;
  const chars = [pick(MAY), pick(MIN), pick(NUM)];
  while (chars.length < 12) chars.push(pick(todo));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  const t = chars.join('');
  return `${t.slice(0, 4)}-${t.slice(4, 8)}-${t.slice(8, 12)}`;
}

/** Código de 6 cifras para el correo. */
export function generarCodigo(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashCorto(valor: string): string {
  return createHash('sha256').update(valor).digest('hex');
}

/** Ficha opaca para el enlace de restablecer (se guarda solo su hash). */
export function generarTokenEnlace(): string {
  return randomBytes(32).toString('base64url');
}

/** Ref al azar que ata cada cifrado a su fila. */
export function generarRef(): string {
  return randomBytes(18).toString('base64url');
}

export function aadSecreto(companyId: number, clienteId: number, ref: string): Buffer {
  return Buffer.from(`svc:${companyId}:${clienteId}:${ref}`, 'utf8');
}

/** «luis.aguilar@nexara.com.mx» → «lu•••@nexara.com.mx». */
export function correoEnmascarado(correo: string | null | undefined): string {
  const c = String(correo ?? '');
  const [u, d] = c.split('@');
  if (!u || !d) return '';
  return `${u.slice(0, 2)}•••@${d}`;
}

/** Bloques de 4 con guion (como sale del generador) o 10+ con letra y número. */
export function contrasenaBovedaValida(valor: unknown): string | null {
  const v = String(valor ?? '');
  if (v.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
  if (v.length > 120) return 'La contraseña es demasiado larga.';
  if (!/[A-Za-z]/.test(v) || !/[0-9]/.test(v)) return 'Usa letras y números.';
  return null;
}

/** Los secretos de un equipo pueden ser los de fábrica (cortos, solo números): basta con que no esté vacío. */
export function secretoEquipoValido(valor: unknown): string | null {
  const v = String(valor ?? '');
  if (!v.trim()) return 'Escribe la contraseña o pide que se genere.';
  if (v.length > 200) return 'La contraseña es demasiado larga.';
  return null;
}
