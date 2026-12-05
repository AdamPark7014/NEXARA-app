/**
 * Empareja identidad ERP ↔ ACS Integra sin inventar biometría.
 *
 * Claves candidatas ERP: User.employeeNumber y UserCompany.employeeNumber.
 * Claves ACS: personId (employeeNoString del terminal) y personCode del espejo.
 * La nómina sigue saliendo del checador ERP; el ACS solo enriquece / contrasta.
 * La sugerencia de checador es opt-in (RH aplica): no escribe sola.
 */

import { WORKDAY_TIMEZONE } from '../common/time/workday.js';

export type HybridLinkStatus = 'linked' | 'erp_only' | 'acs_only';

export type HybridFlag =
  | 'sin_numero_empleado'
  | 'acs_sin_checador'
  | 'checador_sin_acs'
  | 'acs_sin_salida'
  | 'erp_sin_salida'
  | 'desfase_entrada'
  | 'desfase_salida'
  | 'retardo';

export type HybridSuggestion = {
  action: 'aplicar_entrada_acs';
  at: string;
  door: string | null;
  note: string;
};

export type ScheduleLateKey =
  | 'office_hours'
  | 'contractor'
  | 'always_on'
  | 'visitor'
  | 'disabled'
  | 'none'
  | string
  | null
  | undefined;

export function normalizeIdentityKey(value?: string | null): string | null {
  if (value == null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.toLowerCase();
}

/** Todas las claves normalizadas con las que un empleado ERP puede vincularse al ACS. */
export function erpIdentityKeys(opts: {
  employeeNumber?: string | null;
  companyEmployeeNumber?: string | null;
}): string[] {
  const keys = new Set<string>();
  for (const raw of [opts.employeeNumber, opts.companyEmployeeNumber]) {
    const k = normalizeIdentityKey(raw);
    if (k) keys.add(k);
  }
  return [...keys];
}

/** Claves normalizadas de una jornada ACS. */
export function acsIdentityKeys(opts: {
  personId?: string | null;
  personCode?: string | null;
}): string[] {
  const keys = new Set<string>();
  for (const raw of [opts.personId, opts.personCode]) {
    const k = normalizeIdentityKey(raw);
    if (k) keys.add(k);
  }
  return [...keys];
}

export function findAcsMatchKey(
  erpKeys: string[],
  acsByKey: Map<string, unknown>,
): string | null {
  for (const k of erpKeys) {
    if (acsByKey.has(k)) return k;
  }
  return null;
}

/** Desfase > 30 min entre checador y primer/último acceso ACS. */
export const HYBRID_SKEW_MS = 30 * 60_000;

/** Gracia de llegada vs horario de plantilla (minutos). */
export const RETARDO_GRACE_MINUTES = 15;

/**
 * Jornada normal de NEXARA (Adam, 05-10-2026): entrada 10:00 y salida 18:00, para oficina y
 * contratistas. Hay quien entra antes o sale después; el retardo se mide contra la entrada
 * (más la gracia). Si el editor guardó `work_schedules.horaEntrada`, manda esa hora.
 */
export const JORNADA_ENTRADA_HM = '10:00';
export const JORNADA_SALIDA_HM = '18:00';

/**
 * Jornada de la empresa (parámetros `jornada.entrada`, `jornada.salida` y `jornada.gracia_min`,
 * pantalla «Reglas de la empresa»). Es el respaldo de quien no tiene horario propio; sin ella
 * rigen 10:00, 18:00 y 15 min.
 */
export type JornadaEmpresa = { entrada: string; salida: string; graciaMin: number };

/** ¿La plantilla ACS ERP mide horario? 24/7 y visitante no marcan retardo. */
function plantillaConHorario(scheduleKey?: ScheduleLateKey): boolean {
  const key = String(scheduleKey || '').trim().toLowerCase();
  return key === 'office_hours' || key === 'contractor';
}

/**
 * `HH:MM` que el editor guardó en `work_schedules.horaEntrada`.
 * Otra cosa (vacío, texto, hora sin cero) no es una hora: no se inventa otra.
 */
export function horaEntradaGuardada(valor?: string | null): string | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((valor ?? '').trim());
  return m ? `${m[1]}:${m[2]}` : null;
}

/**
 * Minutos de gracia de `work_schedules.graciaMin`.
 * Si no viene, o no es un número ≥ 0, quedan los 15 de siempre.
 */
export function graciaMinGuardada(valor?: number | null, jornada?: JornadaEmpresa | null): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) {
    return jornada?.graciaMin ?? RETARDO_GRACE_MINUTES;
  }
  return Math.round(valor);
}

/**
 * Hora de entrada contra la que se mide el retardo, en America/Mexico_City.
 *
 * Si la persona tiene `horaEntrada` guardada, manda esa. Si no (o no es `HH:MM`),
 * sigue la plantilla: 10:00 para oficina y contratista; null para 24/7 y visitante,
 * que no marcan retardo.
 */
export function expectedStartHm(
  scheduleKey?: ScheduleLateKey,
  horaEntrada?: string | null,
  jornada?: JornadaEmpresa | null,
): string | null {
  const propia = horaEntradaGuardada(horaEntrada);
  if (propia) return propia;
  return plantillaConHorario(scheduleKey) ? horaEntradaGuardada(jornada?.entrada) ?? JORNADA_ENTRADA_HM : null;
}

/** Hora de salida esperada (HH:MM) según plantilla ACS ERP; null = sin horario. Informativa. */
export function expectedEndHm(scheduleKey?: ScheduleLateKey, jornada?: JornadaEmpresa | null): string | null {
  return plantillaConHorario(scheduleKey) ? horaEntradaGuardada(jornada?.salida) ?? JORNADA_SALIDA_HM : null;
}

/**
 * ¿El instante cae después de la entrada esperada + gracia, en America/Mexico_City?
 * `opts.horaEntrada` es la de `work_schedules`; si falta, manda la plantilla.
 */
export function isLateVsSchedule(
  atIso: string | null | undefined,
  scheduleKey?: ScheduleLateKey,
  opts?: { graceMinutes?: number | null; tz?: string; horaEntrada?: string | null; jornada?: JornadaEmpresa | null },
): boolean {
  if (!atIso) return false;
  const hm = expectedStartHm(scheduleKey, opts?.horaEntrada, opts?.jornada);
  if (!hm) return false;
  const at = new Date(atIso);
  if (Number.isNaN(at.getTime())) return false;

  const tz = opts?.tz || WORKDAY_TIMEZONE;
  const grace = graciaMinGuardada(opts?.graceMinutes, opts?.jornada) * 60_000;
  const [hh, mm] = hm.split(':').map((n) => Number(n));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return false;

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const val = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const y = val('year');
  const mo = val('month');
  const d = val('day');

  // Construye el instante UTC de expectedHm en la zona (misma técnica que workday).
  const asUtc = Date.UTC(y, mo - 1, d, hh, mm, 0);
  const probe = new Date(asUtc);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const pp = fmt.formatToParts(probe);
  const pv = (t: string) => Number(pp.find((p) => p.type === t)?.value ?? 0);
  const localAsUtc = Date.UTC(
    pv('year'),
    pv('month') - 1,
    pv('day'),
    pv('hour') % 24,
    pv('minute'),
    pv('second'),
  );
  const offset = localAsUtc - (probe.getTime() - probe.getMilliseconds());
  const expectedUtc = new Date(asUtc - offset);

  return at.getTime() > expectedUtc.getTime() + grace;
}

/** Sugerencia de entrada ERP desde el primer acceso ACS del día (no auto-escribe). */
export function buildAcsCheckInSuggestion(opts: {
  hasErp: boolean;
  hasUser: boolean;
  acsFirstAt?: string | null;
  acsFirstDoor?: string | null;
}): HybridSuggestion | null {
  if (opts.hasErp || !opts.hasUser || !opts.acsFirstAt) return null;
  return {
    action: 'aplicar_entrada_acs',
    at: opts.acsFirstAt,
    door: opts.acsFirstDoor ?? null,
    note: 'Primera puerta del día sugerida como entrada de checador (nómina). Requiere confirmación de RH.',
  };
}

export function hybridTimeFlags(opts: {
  erpCheckIn?: string | null;
  erpCheckOut?: string | null;
  erpOpen?: boolean;
  acsFirstAt?: string | null;
  acsLastAt?: string | null;
  acsMinutes?: number | null;
  acsPasses?: number;
  scheduleKey?: ScheduleLateKey;
  /** `work_schedules.horaEntrada`. Vacía o inválida: manda la plantilla. */
  horaEntrada?: string | null;
  /** `work_schedules.graciaMin`. Si no viene, la de la empresa (15 min de fábrica). */
  graciaMin?: number | null;
  /** Jornada de la empresa, respaldo de quien no tiene horario propio. */
  jornada?: JornadaEmpresa | null;
}): HybridFlag[] {
  const flags: HybridFlag[] = [];
  const hasErp = Boolean(opts.erpCheckIn);
  const hasAcs = Boolean(opts.acsFirstAt);

  if (hasAcs && !hasErp) flags.push('acs_sin_checador');
  if (hasErp && !hasAcs) flags.push('checador_sin_acs');
  if (hasAcs && (opts.acsMinutes == null || (opts.acsPasses ?? 0) <= 1)) {
    flags.push('acs_sin_salida');
  }
  if (hasErp && !opts.erpCheckOut && !opts.erpOpen) {
    flags.push('erp_sin_salida');
  }
  if (opts.erpCheckIn && opts.acsFirstAt) {
    const delta = Math.abs(
      new Date(opts.erpCheckIn).getTime() - new Date(opts.acsFirstAt).getTime(),
    );
    if (delta > HYBRID_SKEW_MS) flags.push('desfase_entrada');
  }
  if (opts.erpCheckOut && opts.acsLastAt && (opts.acsPasses ?? 0) > 1) {
    const delta = Math.abs(
      new Date(opts.erpCheckOut).getTime() - new Date(opts.acsLastAt).getTime(),
    );
    if (delta > HYBRID_SKEW_MS) flags.push('desfase_salida');
  }

  // Retardo: primera señal del día (checador o puerta) vs su hora de entrada.
  // Sin horaEntrada guardada, la plantilla (10:00 oficina/contratista).
  const arrival = opts.erpCheckIn || opts.acsFirstAt || null;
  if (
    isLateVsSchedule(arrival, opts.scheduleKey, {
      horaEntrada: opts.horaEntrada,
      graceMinutes: opts.graciaMin,
      jornada: opts.jornada,
      tz: WORKDAY_TIMEZONE,
    })
  ) {
    flags.push('retardo');
  }

  return flags;
}
