/**
 * Dispositivos con sesión (Perfil › Seguridad de las apps, 20-12-2026).
 *
 * La fuente es `user_sessions`: una fila por inicio de sesión (web o app). Ahí SOLO se guarda el nombre corto del
 * equipo («Chrome · Windows», «NEXARA App · iOS»), el agente de usuario, la IP y cuándo se usó por última vez. No hay
 * ubicación ni nombre del teléfono, y aquí no se inventa: lo que no se guarda no se enseña.
 *
 * Módulo puro: sin Nest ni Prisma.
 */
import { MOBILE_SESSION_IDLE_MS } from '../auth/sesion-inactividad.js';
import { detectDeviceDetails } from '../common/device-detector.js';

export type SesionGuardada = {
  id: number;
  jti: string;
  device: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
};

export type Dispositivo = {
  /** Id de la sesión (`DELETE me/dispositivos/:id`). */
  id: number;
  /** Cómo se llama el equipo («Chrome · Windows»). */
  nombre: string;
  /** Móvil, Tablet o Escritorio. */
  tipo: string;
  /** Windows, macOS, Android, iOS… ('' si no se pudo saber). */
  plataforma: string;
  /** Entró desde la app nativa (no desde un navegador). */
  esApp: boolean;
  /** Es la sesión con la que se está pidiendo esto. */
  actual: boolean;
  /** Cuándo inició sesión. */
  inicio: string;
  /** Última vez que esa sesión hizo algo. */
  ultimoUso: string;
  /** IP con el último tramo oculto (`189.203.14.*`). */
  ip: string | null;
};

/** La IP sin el último tramo: sirve para reconocer la red, no para rastrear a nadie. */
export function ipEnmascarada(ip: string | null | undefined): string | null {
  const v = (ip ?? '').trim();
  if (!v) return null;
  const v4 = /^(?:::ffff:)?(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/i.exec(v);
  if (v4) return `${v4[1]}.*`;
  if (v.includes(':')) {
    const grupos = v.split(':').filter(Boolean);
    return grupos.length > 2 ? `${grupos.slice(0, 2).join(':')}:*` : '*';
  }
  return null;
}

/**
 * ¿Esa sesión todavía sirve? Misma regla que el servidor: las sesiones de la app se renuevan solas y mueren tras
 * 30 días sin usarse (`MOBILE_SESSION_IDLE_MS`); las de navegador, al vencer su token (`expiresAt`).
 * Una sesión cerrada (logout, cambio de contraseña, cierre remoto) nunca cuenta.
 */
export function sesionVigente(s: SesionGuardada, ahora: Date): boolean {
  if (s.revokedAt) return false;
  const esApp = detectDeviceDetails(s.userAgent).isApp;
  if (esApp) {
    const ultimo = Math.max(s.lastSeenAt.getTime(), s.createdAt.getTime());
    return ahora.getTime() - ultimo <= MOBILE_SESSION_IDLE_MS;
  }
  return s.expiresAt.getTime() > ahora.getTime();
}

/** Las sesiones vigentes como dispositivos: la actual primero y luego las más recientes. */
export function aDispositivos(sesiones: SesionGuardada[], jtiActual: string | null | undefined, ahora: Date): Dispositivo[] {
  return sesiones
    .filter((s) => sesionVigente(s, ahora))
    .map((s): Dispositivo => {
      const d = detectDeviceDetails(s.userAgent);
      const os = d.os === 'Desconocido' ? '' : d.os;
      return {
        id: s.id,
        nombre: (s.device ?? '').trim() || d.label || 'Equipo desconocido',
        tipo: d.kind,
        plataforma: os,
        esApp: d.isApp,
        actual: !!jtiActual && s.jti === jtiActual,
        inicio: s.createdAt.toISOString(),
        ultimoUso: (s.lastSeenAt > s.createdAt ? s.lastSeenAt : s.createdAt).toISOString(),
        ip: ipEnmascarada(s.ipAddress),
      };
    })
    .sort((a, b) => Number(b.actual) - Number(a.actual) || b.ultimoUso.localeCompare(a.ultimoUso));
}

/** Cuánto atrás se buscan sesiones (las de la app viven hasta 30 días sin usarse). */
export const BUSQUEDA_SESIONES_MAX = 50;
