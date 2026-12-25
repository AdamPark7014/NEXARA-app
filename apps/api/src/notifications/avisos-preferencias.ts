/**
 * Preferencias de avisos de cada persona (Perfil › Avisos de las apps, 20-12-2026).
 *
 * Qué elige: qué categorías de aviso le llegan al teléfono y un horario de «No molestar». Se guarda en la tabla
 * `user_preferences` que ya existe (una fila por persona, llave `avisos.preferencias`, valor JSON): no hay migración.
 * Solo se guardan las diferencias con lo de fábrica (las categorías apagadas), así una categoría nueva nace encendida
 * para todos sin tocar nada.
 *
 * Qué NO cambia: el aviso sigue creándose y se ve en la campana. Estas preferencias solo deciden si además
 * se manda al teléfono (FCM / Web Push) o se pinta como notificación del sistema por el socket.
 *
 * Las categorías se derivan de lo que el push ya trae (`event`, `kind`, `channel`, `threadTitle`, `category`): no hay
 * una taxonomía aparte que mantener. Lo que no cae en ninguna categoría (asistencia, seguridad, llamadas, GPS…)
 * no se puede apagar, solo lo detiene «No molestar» cuando no es urgente.
 *
 * Módulo puro: sin Nest ni Prisma (el lector con caché va al final y recibe lo que necesita).
 */
import { WORKDAY_TIMEZONE } from '../common/time/workday.js';

export const PREF_AVISOS = 'avisos.preferencias';
export const VERSION_PREFERENCIAS_AVISOS = 1;

export type GrupoAviso = 'actividades' | 'chat' | 'aprobaciones';

export const GRUPOS_AVISO: Record<GrupoAviso, string> = {
  actividades: 'Actividades',
  chat: 'Chat',
  aprobaciones: 'Aprobaciones y pagos',
};

export const CATEGORIAS_AVISO = [
  {
    clave: 'actividad_asignada',
    grupo: 'actividades',
    titulo: 'Nueva actividad asignada',
    descripcion: 'Te asignan, reprograman o cancelan una actividad.',
  },
  {
    clave: 'actividad_atraso',
    grupo: 'actividades',
    titulo: 'Atrasos y tiempo excedido',
    descripcion: 'Una actividad pasó de su plazo o de su tiempo estimado.',
  },
  {
    clave: 'actividad_revision',
    grupo: 'actividades',
    titulo: 'Aprobada o con correcciones',
    descripcion: 'Revisaron tu trabajo: lo aprobaron o te piden corregirlo.',
  },
  {
    clave: 'chat_directo',
    grupo: 'chat',
    titulo: 'Mensajes directos',
    descripcion: 'Alguien te escribe en una conversación de dos.',
  },
  {
    clave: 'chat_mencion',
    grupo: 'chat',
    titulo: 'Menciones @',
    descripcion: 'Te mencionan con @ en un canal.',
  },
  {
    clave: 'chat_canal',
    grupo: 'chat',
    titulo: 'Canales y grupos',
    descripcion: 'Mensajes nuevos en los canales y grupos donde participas.',
  },
  {
    clave: 'aprobacion_pendiente',
    grupo: 'aprobaciones',
    titulo: 'Algo espera mi aprobación',
    descripcion: 'Te toca aprobar, revisar o decidir algo.',
  },
  {
    clave: 'pagos',
    grupo: 'aprobaciones',
    titulo: 'Pago de viáticos y nómina',
    descripcion: 'Te pagaron un viático o hay un recibo de nómina para ti.',
  },
] as const satisfies ReadonlyArray<{ clave: string; grupo: GrupoAviso; titulo: string; descripcion: string }>;

export type ClaveAviso = (typeof CATEGORIAS_AVISO)[number]['clave'];

const CLAVES: ReadonlySet<string> = new Set(CATEGORIAS_AVISO.map((c) => c.clave));

/** Lo que siempre suena, aunque haya «No molestar»: se enseña como nota en la pantalla. */
export const SIEMPRE_SUENA = [
  { clave: 'llamadas', titulo: 'Llamadas y videollamadas' },
  { clave: 'seguridad', titulo: 'Alertas de seguridad' },
] as const;

export type NoMolestar = { activo: boolean; desde: string; hasta: string };

export type PreferenciasAvisos = {
  /** Categorías APAGADAS (todo lo demás está encendido). */
  apagadas: ClaveAviso[];
  noMolestar: NoMolestar;
  /** Cuándo se guardó por última vez; null si nunca se tocó. */
  actualizadoEl: string | null;
};

export const NO_MOLESTAR_DE_FABRICA: NoMolestar = { activo: false, desde: '21:00', hasta: '07:00' };

export const PREFERENCIAS_DE_FABRICA: PreferenciasAvisos = {
  apagadas: [],
  noMolestar: NO_MOLESTAR_DE_FABRICA,
  actualizadoEl: null,
};

/** `HH:MM` de 00:00 a 23:59. */
export function horaValida(valor: unknown): valor is string {
  return typeof valor === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
}

function aMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Lo guardado → preferencias. Tolerante: un valor roto, de otra versión o editado a mano vuelve a lo de fábrica. */
export function leerPreferenciasGuardadas(valor: string | null | undefined, actualizadoEl: Date | null = null): PreferenciasAvisos {
  const base: PreferenciasAvisos = {
    apagadas: [],
    noMolestar: { ...NO_MOLESTAR_DE_FABRICA },
    actualizadoEl: actualizadoEl ? actualizadoEl.toISOString() : null,
  };
  if (!valor) return base;
  let crudo: unknown;
  try {
    crudo = JSON.parse(valor);
  } catch {
    return base;
  }
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return base;
  const o = crudo as Record<string, unknown>;
  const apagadas = Array.isArray(o.apagadas)
    ? [...new Set(o.apagadas.filter((c): c is ClaveAviso => typeof c === 'string' && CLAVES.has(c)))]
    : [];
  const nm = o.noMolestar && typeof o.noMolestar === 'object' ? (o.noMolestar as Record<string, unknown>) : {};
  const desde = horaValida(nm.desde) ? nm.desde : NO_MOLESTAR_DE_FABRICA.desde;
  const hasta = horaValida(nm.hasta) ? nm.hasta : NO_MOLESTAR_DE_FABRICA.hasta;
  return {
    apagadas,
    // Un horario con el mismo inicio y fin no es un horario: se queda en lo de fábrica.
    noMolestar:
      desde === hasta
        ? { ...NO_MOLESTAR_DE_FABRICA, activo: nm.activo === true }
        : { activo: nm.activo === true, desde, hasta },
    actualizadoEl: base.actualizadoEl,
  };
}

/** Preferencias → texto para guardar. */
export function serializarPreferencias(p: PreferenciasAvisos): string {
  return JSON.stringify({ v: VERSION_PREFERENCIAS_AVISOS, apagadas: p.apagadas, noMolestar: p.noMolestar });
}

export type ResultadoParche = { ok: true; prefs: PreferenciasAvisos } | { ok: false; error: string };

/**
 * Aplica lo que mandó la app sobre lo que había. Parcial: solo cambia lo que viene.
 *
 *   { categorias: { chat_canal: false, pagos: true }, noMolestar: { activo: true, desde: '22:00', hasta: '06:30' } }
 *
 * Una llave de categoría que no existe, un valor que no es booleano, una hora mal escrita o un horario con el mismo
 * inicio y fin rechazan TODO el parche (no se guarda la mitad).
 */
export function aplicarParche(actual: PreferenciasAvisos, parche: unknown): ResultadoParche {
  if (!parche || typeof parche !== 'object' || Array.isArray(parche)) {
    return { ok: false, error: 'Manda un objeto con «categorias» y/o «noMolestar».' };
  }
  const p = parche as Record<string, unknown>;
  const conocidas = new Set(['categorias', 'noMolestar']);
  const raras = Object.keys(p).filter((k) => !conocidas.has(k));
  if (raras.length) return { ok: false, error: `No reconozco: ${raras.slice(0, 3).join(', ')}.` };
  if (p.categorias === undefined && p.noMolestar === undefined) {
    return { ok: false, error: 'No hay nada que cambiar: manda «categorias» y/o «noMolestar».' };
  }

  const apagadas = new Set<string>(actual.apagadas);
  if (p.categorias !== undefined) {
    if (!p.categorias || typeof p.categorias !== 'object' || Array.isArray(p.categorias)) {
      return { ok: false, error: '«categorias» debe ser un objeto { clave: true | false }.' };
    }
    for (const [clave, valor] of Object.entries(p.categorias as Record<string, unknown>)) {
      if (!CLAVES.has(clave)) return { ok: false, error: `La categoría «${clave.slice(0, 40)}» no existe.` };
      if (typeof valor !== 'boolean') return { ok: false, error: `«${clave}» debe ser true o false.` };
      if (valor) apagadas.delete(clave);
      else apagadas.add(clave);
    }
  }

  let noMolestar = actual.noMolestar;
  if (p.noMolestar !== undefined) {
    if (!p.noMolestar || typeof p.noMolestar !== 'object' || Array.isArray(p.noMolestar)) {
      return { ok: false, error: '«noMolestar» debe ser un objeto { activo, desde, hasta }.' };
    }
    const n = p.noMolestar as Record<string, unknown>;
    const raro = Object.keys(n).find((k) => !['activo', 'desde', 'hasta'].includes(k));
    if (raro) return { ok: false, error: `En «noMolestar» no reconozco «${raro.slice(0, 40)}».` };
    if (n.activo !== undefined && typeof n.activo !== 'boolean') return { ok: false, error: '«noMolestar.activo» debe ser true o false.' };
    if (n.desde !== undefined && !horaValida(n.desde)) return { ok: false, error: '«noMolestar.desde» debe ser una hora HH:MM (00:00 a 23:59).' };
    if (n.hasta !== undefined && !horaValida(n.hasta)) return { ok: false, error: '«noMolestar.hasta» debe ser una hora HH:MM (00:00 a 23:59).' };
    noMolestar = {
      activo: typeof n.activo === 'boolean' ? n.activo : actual.noMolestar.activo,
      desde: horaValida(n.desde) ? n.desde : actual.noMolestar.desde,
      hasta: horaValida(n.hasta) ? n.hasta : actual.noMolestar.hasta,
    };
    if (noMolestar.desde === noMolestar.hasta) {
      return { ok: false, error: 'El horario de silencio no puede empezar y terminar a la misma hora.' };
    }
  }

  const orden = CATEGORIAS_AVISO.map((c) => c.clave as string);
  return {
    ok: true,
    prefs: {
      apagadas: orden.filter((c) => apagadas.has(c)) as ClaveAviso[],
      noMolestar,
      actualizadoEl: actual.actualizadoEl,
    },
  };
}

/** Hora y minuto del día en la zona de la empresa (el horario de silencio se escribe en hora de México). */
const FORMATEADOR_HORA = new Map<string, Intl.DateTimeFormat>();
export function minutosDelDia(ahora: Date, tz: string = WORKDAY_TIMEZONE): number {
  let f = FORMATEADOR_HORA.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
    FORMATEADOR_HORA.set(tz, f);
  }
  const partes = f.formatToParts(ahora);
  const n = (tipo: string) => Number(partes.find((x) => x.type === tipo)?.value ?? 0);
  return (n('hour') % 24) * 60 + n('minute');
}

/** ¿Ahora cae dentro del horario de silencio? Cruza la medianoche si `desde` > `hasta` (21:00 → 07:00). */
export function enNoMolestar(nm: NoMolestar, ahora: Date, tz: string = WORKDAY_TIMEZONE): boolean {
  if (!nm.activo) return false;
  const desde = aMinutos(nm.desde);
  const hasta = aMinutos(nm.hasta);
  if (desde === hasta) return false;
  const m = minutosDelDia(ahora, tz);
  return desde < hasta ? m >= desde && m < hasta : m >= desde || m < hasta;
}

/** Lo que de un push hace falta para clasificarlo (un subconjunto de `PushPayload`, sin importarlo). */
export type AvisoParaPreferencias = {
  event?: string | null;
  kind?: string | null;
  channel?: string | null;
  category?: string | null;
  entityType?: string | null;
  threadTitle?: string | null;
  /** Lo marca quien emite el aviso cuando es urgente de verdad: pasa «No molestar». */
  urgente?: boolean;
};

const ASIGNACION = new Set(['ACTIVITY_ASSIGNED', 'ACTIVITY_RESCHEDULED', 'ACTIVITY_CANCELLED']);
const ATRASO = new Set(['ACTIVITY_OVERDUE', 'ACTIVITY_OVERTIME', 'SLA_ALERT', 'SLA_BREACH']);
const REVISION = new Set([
  'ACTIVITY_APPROVED',
  'ACTIVITY_REJECTED',
  'ACTIVITY_RESUBMIT_REQUESTED',
  'ACTIVITY_VALIDATION_REJECTED',
  'EVIDENCE_APPROVED',
  'EVIDENCE_REJECTED',
  'EVIDENCE_RESUBMIT_REQUESTED',
]);
const POR_APROBAR = new Set([
  'WORKFLOW_PENDING',
  'WORKFLOW_ESCALATION',
  'BAJA_PENDIENTE',
  'EVIDENCE_SUBMITTED',
  'VEHICLE_REQUEST_NEXT_STEP',
  'VEHICLE_DELIVERY_REQUESTED',
  'VEHICLE_RENEWAL_REQUESTED',
  'TOOL_REQUESTED',
  'MATERIAL_REQUESTED',
  'TOOL_RENEWAL_REQUESTED',
  'VIATICO_TICKET_NUEVO',
]);

/** La categoría configurable de un push, o null si no pertenece a ninguna (no se puede apagar). */
export function categoriaDeAviso(aviso: AvisoParaPreferencias): ClaveAviso | null {
  const evento = String(aviso.event ?? '').toUpperCase();
  // Llamadas: nunca configurables.
  if (aviso.channel === 'calls' || String(aviso.event ?? '').toLowerCase().startsWith('llamada')) return null;
  if (evento === 'CHAT_MENTION') return 'chat_mencion';
  if (aviso.kind === 'chat' || evento === 'CHAT_MESSAGE') return aviso.threadTitle ? 'chat_canal' : 'chat_directo';
  if (ASIGNACION.has(evento)) return 'actividad_asignada';
  if (ATRASO.has(evento)) return 'actividad_atraso';
  if (REVISION.has(evento)) return 'actividad_revision';
  if (POR_APROBAR.has(evento) || /^RH_.+_PENDIENTE$/.test(evento)) return 'aprobacion_pendiente';
  if (evento === 'VIATICO_PAID' || evento === 'EXPENSE_PAID') return 'pagos';
  if (evento === 'PAYMENT_REGISTERED' && (aviso.category === 'nomina' || aviso.entityType === 'NominaRecibo')) return 'pagos';
  return null;
}

/**
 * Lo que atraviesa «No molestar»: llamadas, alertas de seguridad y lo que quien emite marcó como urgente.
 * La prioridad `high` NO basta: el chat y casi todo lo operativo la traen.
 */
export function pasaNoMolestar(aviso: AvisoParaPreferencias): boolean {
  if (aviso.urgente === true) return true;
  if (aviso.channel === 'calls' || String(aviso.event ?? '').toLowerCase().startsWith('llamada')) return true;
  if (aviso.channel === 'alerts' || String(aviso.category ?? '').toLowerCase() === 'security') return true;
  return false;
}

export type DecisionEnvio = { enviar: true } | { enviar: false; motivo: 'categoria' | 'no_molestar' };

/** ¿Este aviso va al teléfono de esta persona ahora? */
export function decidirEnvio(prefs: PreferenciasAvisos, aviso: AvisoParaPreferencias, ahora: Date = new Date()): DecisionEnvio {
  const categoria = categoriaDeAviso(aviso);
  if (categoria && prefs.apagadas.includes(categoria)) return { enviar: false, motivo: 'categoria' };
  if (enNoMolestar(prefs.noMolestar, ahora) && !pasaNoMolestar(aviso)) return { enviar: false, motivo: 'no_molestar' };
  return { enviar: true };
}

// ─── Lectura con caché ──────────────────────────────────────────────────────────────────────────────

/** Lo mínimo de Prisma que se necesita (así la caché se prueba sin base). */
export type LectorDePreferencias = {
  userPreference?: {
    findUnique(args: {
      where: { userId_key: { userId: number; key: string } };
      select: { value: true; updatedAt: true };
    }): Promise<{ value: string; updatedAt: Date } | null>;
  };
};

const VIGENCIA_CACHE_MS = 30_000;
const TOPE_CACHE = 2_000;
const cache = new Map<number, { hasta: number; prefs: PreferenciasAvisos }>();

/** Después de guardar: este proceso lee lo nuevo de inmediato (otros procesos, a lo más en 30 s). */
export function olvidarPreferenciasAvisos(userId?: number): void {
  if (userId == null) cache.clear();
  else cache.delete(userId);
}

/**
 * Las preferencias de una persona, con caché de 30 s. Si no se pueden leer, rigen las de fábrica:
 * ante la duda no se esconde ningún aviso.
 */
export async function leerPreferenciasDe(
  prisma: LectorDePreferencias,
  userId: number,
  ahoraMs: number = Date.now(),
): Promise<PreferenciasAvisos> {
  const previo = cache.get(userId);
  if (previo && previo.hasta > ahoraMs) return previo.prefs;
  let prefs = PREFERENCIAS_DE_FABRICA;
  try {
    const fila = await prisma.userPreference?.findUnique({
      where: { userId_key: { userId, key: PREF_AVISOS } },
      select: { value: true, updatedAt: true },
    });
    if (fila) prefs = leerPreferenciasGuardadas(fila.value, fila.updatedAt);
  } catch {
    prefs = PREFERENCIAS_DE_FABRICA;
  }
  // Que la caché no crezca sin fin: pasado cierto tamaño se sueltan las entradas vencidas.
  if (cache.size >= TOPE_CACHE) for (const [id, e] of cache) if (e.hasta <= ahoraMs) cache.delete(id);
  cache.set(userId, { hasta: ahoraMs + VIGENCIA_CACHE_MS, prefs });
  return prefs;
}
