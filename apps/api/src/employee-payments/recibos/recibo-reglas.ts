/**
 * Recibos de nómina (docs/RECIBOS-NOMINA.md): reglas puras, sin Prisma ni Nest, para probarlas solas.
 */
import { createHash } from 'node:crypto';
import { isPlatformOwnerEmail } from '../../common/platform-accounts.js';

export const ESTADO_RECIBO = {
  PENDIENTE_FIRMA: 'PENDIENTE_FIRMA',
  FIRMADO: 'FIRMADO',
  ANULADO: 'ANULADO',
} as const;
export type EstadoRecibo = (typeof ESTADO_RECIBO)[keyof typeof ESTADO_RECIBO];

export const ETIQUETA_ESTADO_RECIBO: Record<string, string> = {
  PENDIENTE_FIRMA: 'Por firmar',
  FIRMADO: 'Firmado',
  ANULADO: 'Anulado',
};

export const TIPO_CORREO = { EMITIDO: 'EMITIDO', FIRMADO: 'FIRMADO' } as const;
export type TipoCorreo = (typeof TIPO_CORREO)[keyof typeof TIPO_CORREO];

export const ESTADO_CORREO = {
  ENVIADO: 'ENVIADO',
  ENTREGADO: 'ENTREGADO',
  ABIERTO: 'ABIERTO',
  REBOTADO: 'REBOTADO',
  ERROR: 'ERROR',
  NO_ENVIADO: 'NO_ENVIADO',
} as const;
export type EstadoCorreo = (typeof ESTADO_CORREO)[keyof typeof ESTADO_CORREO];

export type ModoCorreo = 'real' | 'prueba' | 'apagado';

/** Solo el CEO (Christian, dueño de la plataforma) emite, anula y reenvía recibos (Adam, 20-12-2026). */
export function puedeEmitirRecibos(viewer: { email?: string | null }): boolean {
  return isPlatformOwnerEmail(viewer.email);
}

/** `RN-2026-00012`: consecutivo por empresa y año. */
export function folioRecibo(anio: number, consecutivo: number): string {
  return `RN-${anio}-${String(Math.max(1, Math.trunc(consecutivo))).padStart(5, '0')}`;
}

/** Folio escrito suelto en el chat (`rn-2026-12` también vale). */
export function esFolioRecibo(texto: string): boolean {
  return /^RN-\d{4}-\d{1,6}$/i.test(String(texto ?? '').trim());
}

/** Normaliza un folio escrito a mano a su forma guardada (`rn-2026-12` → `RN-2026-00012`). */
export function normalizarFolioRecibo(texto: string): string | null {
  const m = /^RN-(\d{4})-(\d{1,6})$/i.exec(String(texto ?? '').trim());
  return m ? folioRecibo(Number(m[1]), Number(m[2])) : null;
}

/** El siguiente consecutivo a partir del último folio del año (o 1). */
export function siguienteConsecutivo(ultimoFolio: string | null | undefined): number {
  const m = /^RN-\d{4}-(\d+)$/.exec(String(ultimoFolio ?? ''));
  return m ? Number(m[1]) + 1 : 1;
}

export function huellaDe(pdf: Buffer): string {
  return createHash('sha256').update(pdf).digest('hex');
}

/** Lo que se le enseña a la persona de la huella: 16 caracteres en 4 grupos. */
export function huellaCorta(huella: string): string {
  return (huella || '').slice(0, 16).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

/** Modo del correo según el entorno. Sin decir nada, prueba: nunca le llega a un empleado sin el OK de Adam. */
export function modoCorreo(env: Record<string, string | undefined> = process.env): ModoCorreo {
  const v = String(env.NOMINA_RECIBOS_CORREO ?? '').trim().toLowerCase();
  if (v === 'real') return 'real';
  if (v === 'apagado' || v === 'off') return 'apagado';
  return 'prueba';
}

/**
 * A quién se manda de verdad. En prueba, al buzón de prueba (si no hay, no se manda). En real, a la persona (si no
 * tiene correo, no se manda).
 */
export function destinoCorreo(
  modo: ModoCorreo,
  correoPersona: string | null | undefined,
  buzonPrueba: string | null | undefined,
): { para: string | null; motivo: string | null } {
  if (modo === 'apagado') return { para: null, motivo: 'Los correos de recibos están apagados' };
  if (modo === 'prueba') {
    const b = String(buzonPrueba ?? '').trim();
    return b ? { para: b, motivo: null } : { para: null, motivo: 'Modo prueba sin buzón de prueba configurado' };
  }
  const c = String(correoPersona ?? '').trim();
  return c && /.+@.+\..+/.test(c) ? { para: c, motivo: null } : { para: null, motivo: 'La persona no tiene correo registrado' };
}

/** Evento de Brevo → estado del correo. Los rebotes mandan sobre la entrega; la apertura sobre todo lo demás. */
export function estadoDeEventosBrevo(
  actual: string,
  eventos: Array<{ event?: string; date?: string }>,
): { estado: string; entregadoAt: Date | null; abiertoAt: Date | null; error: string | null } {
  let entregadoAt: Date | null = null;
  let abiertoAt: Date | null = null;
  let rebote: string | null = null;
  /** La más temprana de dos fechas (la primera entrega, la primera apertura). */
  const primera = (a: Date | null, b: Date | null): Date | null => (a && b ? (a.getTime() <= b.getTime() ? a : b) : (a ?? b));
  for (const e of eventos) {
    const ev = String(e.event ?? '').toLowerCase();
    const fecha = e.date ? new Date(e.date) : null;
    const valida = fecha && Number.isFinite(fecha.getTime()) ? fecha : null;
    if (ev === 'delivered') entregadoAt = primera(entregadoAt, valida);
    else if (ev === 'opened' || ev === 'loadedbyproxy' || ev === 'clicks' || ev === 'click') {
      abiertoAt = primera(abiertoAt, valida);
    } else if (['hardbounces', 'hard_bounce', 'softbounces', 'soft_bounce', 'blocked', 'invalid', 'error', 'spam'].includes(ev)) {
      rebote = ev;
    }
  }
  if (abiertoAt && !entregadoAt) entregadoAt = abiertoAt;
  if (rebote && !entregadoAt) {
    return { estado: ESTADO_CORREO.REBOTADO, entregadoAt: null, abiertoAt: null, error: `Brevo: ${rebote}` };
  }
  if (abiertoAt) return { estado: ESTADO_CORREO.ABIERTO, entregadoAt, abiertoAt, error: null };
  if (entregadoAt) return { estado: ESTADO_CORREO.ENTREGADO, entregadoAt, abiertoAt: null, error: null };
  return { estado: actual, entregadoAt: null, abiertoAt: null, error: null };
}

/** Un correo ya enviado vale la pena revisarlo con Brevo si aún no se sabe si llegó o se abrió. */
export function correoPorRevisar(c: { estado: string; messageId: string | null; revisadoAt: Date | null }, ahora = new Date(), minutos = 5) {
  if (!c.messageId) return false;
  if (c.estado !== ESTADO_CORREO.ENVIADO && c.estado !== ESTADO_CORREO.ENTREGADO) return false;
  return !c.revisadoAt || ahora.getTime() - c.revisadoAt.getTime() > minutos * 60_000;
}

/** La firma llega como PNG; se valida por sus bytes, no por lo que diga el cliente. */
export function esPng(b: Buffer | null | undefined): boolean {
  return Boolean(b && b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])));
}

export const FIRMA_MAX = 1024 * 1024;

export function validarFirma(b: Buffer | null | undefined, acepto: unknown): { ok: true } | { ok: false; error: string } {
  if (!(acepto === true || acepto === 'true' || acepto === '1' || acepto === 1)) {
    return { ok: false, error: 'Para firmar hay que aceptar que recibiste el pago' };
  }
  if (!b?.length) return { ok: false, error: 'Falta tu firma' };
  if (b.length > FIRMA_MAX) return { ok: false, error: 'La firma pesa más de 1 MB' };
  if (!esPng(b)) return { ok: false, error: 'La firma debe llegar como imagen PNG' };
  // Un PNG de una firma real pesa más que un lienzo vacío (≈ 1 KB o menos a 600×200).
  if (b.length < 600) return { ok: false, error: 'La firma está vacía; traza tu firma' };
  return { ok: true };
}

/** Texto de conformidad que firma la persona (va en el PDF y en la pantalla, idéntico). */
export function textoConformidad(p: { nombre: string; total: string; totalLetra: string; periodo: string; empresa: string }) {
  const letra = p.totalLetra.trim().replace(/^\((.*)\)$/, '$1');
  return (
    `Yo, ${p.nombre}, recibí de ${p.empresa} la cantidad de ${p.total} (${letra}) por concepto de mi pago ` +
    `de nómina del periodo ${p.periodo}, con el detalle de este recibo. Estoy de acuerdo con el importe y lo firmo de conformidad.`
  );
}

/** «14 al 20 de diciembre de 2026» a partir de lunes y domingo `AAAA-MM-DD`. */
export function periodoLargo(inicio: string, fin: string): string {
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const [a1, m1, d1] = inicio.split('-').map(Number);
  const [a2, m2, d2] = fin.split('-').map(Number);
  if (a1 === a2 && m1 === m2) return `${d1} al ${d2} de ${meses[m2 - 1]} de ${a2}`;
  if (a1 === a2) return `${d1} de ${meses[m1 - 1]} al ${d2} de ${meses[m2 - 1]} de ${a2}`;
  return `${d1} de ${meses[m1 - 1]} de ${a1} al ${d2} de ${meses[m2 - 1]} de ${a2}`;
}

/** Fecha y hora de México para la constancia: «20/12/2026 09:41». */
export function fechaHoraMx(d: Date): string {
  return d.toLocaleString('es-MX', {
    timeZone: 'America/Mexico_City',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export const FORMA_PAGO: Record<string, string> = {
  transferencia: 'Transferencia',
  efectivo: 'Efectivo',
  otro: 'Otro',
  lista: 'Pago registrado',
};

/** Lo que el recibo congela al emitirse. */
export type DatosRecibo = {
  nombre: string;
  puesto: string | null;
  area: string | null;
  numeroEmpleado: string | null;
  correo: string | null;
  semana: string;
  fin: string;
  totalLetra: string;
  renglones: Array<{ concepto: string; detalle?: string | null; importe: number }>;
  pagos: Array<{ fecha: string; monto: number; forma: string; conComprobante: boolean; registroId: number | null }>;
  emisor: { nombre: string; puesto: string };
  empresa: { nombre: string; rfc: string | null; domicilio: string | null };
};
