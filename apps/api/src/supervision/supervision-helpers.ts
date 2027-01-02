import { BadRequestException } from '@nestjs/common';
import { workDateKey, workDayStart } from '../common/time/workday.js';
import { ROLES, ROLES_ENCARGADOS_DE_AREA } from '../common/rbac/roles.v2.js';
import { esDeTodaLaEmpresa } from '../me/equipo-alcance.js';
import { estatusCerrado, estatusNoCumplida } from '../me/pizarra-kpi.js';
import { esExterna, PLATFORM_DEVELOPER_EMAIL, STORE_REVIEWER_EMAIL, TESTER_CEO_EMAIL } from '../common/platform-accounts.js';

/** Encargados de área: mandan su plan aunque hoy no tengan gente directa en el organigrama. */
const MANDAN_PLAN: string[] = [...ROLES_ENCARGADOS_DE_AREA, ROLES.COORD_VENTAS];

export function mandaPlan(roleKey: string | null | undefined, tieneGente: boolean): boolean {
  return tieneGente || MANDAN_PLAN.includes(String(roleKey ?? ''));
}

/** Hasta qué hora se espera el plan del día siguiente si la empresa no la ha cambiado (`avisos.plan_hora`). */
export const HORA_PLAN_DE_FABRICA = '17:00';

/** ¿Recibe planes de alguien? Quien no supervisa a nadie solo ve el suyo: su menú dice «Mi plan», no «Supervisión». */
export function supervisa(viewer: Parameters<typeof esDeTodaLaEmpresa>[0], tieneGente: boolean): boolean {
  return tieneGente || viewer.roleKey === ROLES.DIR_OPERACIONES || esDeTodaLaEmpresa(viewer);
}

/** A quién le sale Supervisión en el menú: quien manda plan, quien los programa o lee, y quien lleva un proyecto (decide los choques). */
export function abreSupervision(
  viewer: Parameters<typeof esDeTodaLaEmpresa>[0],
  { tieneGente, llevaProyecto }: { tieneGente: boolean; llevaProyecto: boolean },
): boolean {
  // Liz atiende solicitudes: ni lleva ni supervisa actividades (Adam, 18-12-2026). Tere sí las supervisa todas.
  if (esExterna(viewer) && viewer.roleKey !== ROLES.RH) return tieneGente || llevaProyecto;
  return mandaPlan(viewer.roleKey, tieneGente) || llevaProyecto || viewer.roleKey === ROLES.DIR_OPERACIONES || esDeTodaLaEmpresa(viewer);
}

export type EstadoPlanDiario = 'ENVIADO' | 'PROGRAMADO' | 'DEVUELTO';

const FECHA_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseFechaIso(fecha: string): Date {
  const m = FECHA_RE.exec(String(fecha ?? '').trim());
  if (!m) throw new BadRequestException('Fecha inválida. Usa AAAA-MM-DD.');
  const fechaDate = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (fechaDate.toISOString().slice(0, 10) !== fecha.trim()) throw new BadRequestException("La fecha no existe.");
  return fechaDate;
}

/**
 * El siguiente día hábil después de `desdeIso` (hoy si no viene): salta sábado, domingo y los días
 * de `sinLaborar` (`AAAA-MM-DD`, p. ej. los festivos en que no se trabaja). Sin `sinLaborar` es el
 * de siempre: el siguiente día de lunes a viernes.
 */
export function mananaIso(desdeIso?: string, sinLaborar: readonly string[] = []): string {
  const base = desdeIso?.trim() ? parseFechaIso(desdeIso) : parseFechaIso(workDateKey(new Date()));
  const saltar = new Set(sinLaborar);
  let next = new Date(base.getTime() + 24 * 60 * 60 * 1000);
  for (let i = 0; i < 60 && ([0, 6].includes(next.getUTCDay()) || saltar.has(next.toISOString().slice(0, 10))); i++) {
    next = new Date(next.getTime() + 86400000);
  }
  const y = next.getUTCFullYear();
  const mo = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return y + '-' + mo + '-' + d;
}

export function esCuentaRealParaAviso(u: { email?: string | null; puesto?: string | null }): boolean {
  const email = String(u?.email ?? '').trim().toLowerCase();
  if (!email) return false;
  if (email.endsWith('.invalid')) return false;
  if (email.startsWith('play.review@')) return false;
  if ([PLATFORM_DEVELOPER_EMAIL, STORE_REVIEWER_EMAIL, TESTER_CEO_EMAIL].includes(email)) return false;
  const puesto = String(u?.puesto ?? '').toLowerCase();
  if (puesto.includes('tester') || puesto.includes('demostracion') || puesto.includes('demostración')) return false;
  return true;
}

export function clasificarEstatusActividad(estatus?: string | null, evidencia?: { status: string; reviewStatus: string } | null, inicioRealAt?: Date | null): 'terminada' | 'en_revision' | 'no_cumplida' | 'sin_empezar' | 'en_curso' {
  if (estatusNoCumplida(estatus)) return 'no_cumplida';
  if (evidencia?.reviewStatus === 'APPROVED') return 'terminada';
  if (evidencia?.status === 'COMPLETED' || /por validar/i.test(estatus ?? '')) return 'en_revision';
  if (estatusCerrado(estatus)) return 'terminada';
  if (inicioRealAt) return 'en_curso';
  if (!estatus || /pendiente/i.test(estatus)) return 'sin_empezar';
  return 'en_curso';
}

function dayKey(v: Date | string | null | undefined, civil = false): string | null {
  if (v == null || v === '') return null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (civil && FECHA_RE.test(s.slice(0, 10))) return s.slice(0, 10);
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : workDateKey(d);
  }
  return civil ? v.toISOString().slice(0, 10) : workDateKey(v);
}

export function actividadCubreFecha(
  a: {
    periodoInicio?: Date | string | null;
    periodoFin?: Date | string | null;
    fechaInicio?: Date | string | null;
    fechaMaxima?: Date | string | null;
    fechaAsignacion?: Date | string | null;
  },
  fechaIso: string,
): boolean {
  const ini = dayKey(a.periodoInicio, true);
  const fin = dayKey(a.periodoFin, true);
  if (ini || fin) {
    const from = ini ?? fin!;
    const to = fin ?? ini!;
    return fechaIso >= from && fechaIso <= to;
  }
  for (const raw of [a.fechaInicio, a.fechaMaxima, a.fechaAsignacion]) {
    const k = dayKey(raw);
    if (k === fechaIso) return true;
  }
  return false;
}

/** Cada cuánto dan vuelta las tareas de recordatorio de supervisión (minutos). */
export const VUELTA_RECORDATORIOS_MIN = 5;

/**
 * ¿Esta vuelta es la que le toca a un aviso configurado a las `hora` («HH:MM», hora de la empresa)?
 * La tarea da vuelta cada `ventanaMin` minutos: toca en la primera vuelta a partir de esa hora y solo en esa,
 * así una hora que no cae en múltiplo de 5 (17:03) sale a las 17:05 y no se repite.
 */
export function tocaAvisoALas(hora: string, ahora: Date, ventanaMin = VUELTA_RECORDATORIOS_MIN): boolean {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hora ?? '').trim());
  if (!m) return false;
  const [h, min] = [Number(m[1]), Number(m[2])];
  if (h > 23 || min > 59) return false;
  const minutoDelDia = Math.floor((ahora.getTime() - workDayStart(ahora).getTime()) / 60_000);
  const desde = minutoDelDia - (h * 60 + min);
  return desde >= 0 && desde < ventanaMin;
}
