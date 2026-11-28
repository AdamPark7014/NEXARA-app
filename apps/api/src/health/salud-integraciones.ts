/**
 * Salud de las integraciones, para el monitor (Gatus). Evaluadores PUROS: reciben números y fechas, devuelven un
 * veredicto. Nada de nombres de personas, sitios, empresas, rutas ni textos de error: solo cuentas y minutos.
 *
 * Por qué existe: `/api/health` solo mira base, memoria, disco, Redis y go2rtc. Ninguna alarma vio que los eventos de
 * INTEGRA llevaban dos semanas en cero ni que la IA respondía 401. Cada comprobación de aquí es una causa con su
 * propia alerta.
 *
 * `exigido`: una comprobación no exigida nunca pasa de aviso (no manda correos). Se enciende con
 * `salud.<id>.exigido = true` en `system_settings`.
 */
import type { EvaluacionTarea } from '../common/cron/evaluar-tareas.js';
import type { EstadisticasColas } from '../jobs/job-queue.service.js';

export type EstadoSalud = 'ok' | 'aviso' | 'rojo';

export type CheckSalud = {
  estado: EstadoSalud;
  /** Falso solo con rojo exigido: es lo que decide el 503. */
  ok: boolean;
  exigido: boolean;
  /** Una frase corta y fija (sin datos de nadie). */
  detalle: string;
  [dato: string]: string | number | boolean | null;
};

export const IDS_SALUD = ['tareas', 'ct', 'integra-sync', 'integra-push', 'ia', 'disco', 'respaldo', 'cola'] as const;
export type IdSalud = (typeof IDS_SALUD)[number];

/** Lo que se exige de fábrica. Lo demás nace en aviso hasta que Adam lo encienda. */
export const EXIGIDO_POR_OMISION: Record<IdSalud, boolean> = {
  tareas: true,
  ct: true,
  'integra-sync': true,
  disco: true,
  cola: true,
  'integra-push': false,
  ia: false,
  respaldo: false,
};

const MIN = 60_000;
const HORA = 60 * MIN;

export const UMBRALES = {
  CT_JSON_AVISO_MS: 30 * MIN,
  CT_JSON_ROJO_MS: 60 * MIN,
  CT_XML_AVISO_MS: 16 * HORA,
  CT_XML_ROJO_MS: 26 * HORA,
  INTEGRA_SYNC_AVISO_MS: 30 * MIN,
  INTEGRA_SYNC_ROJO_MS: 90 * MIN,
  INTEGRA_PUSH_AVISO_MS: 1 * HORA,
  INTEGRA_PUSH_ROJO_MS: 6 * HORA,
  DISCO_AVISO_PCT: 85,
  DISCO_ROJO_PCT: 90,
  COLA_ESPERA_AVISO: 200,
  REDIS_MEMORIA_AVISO_PCT: 70,
} as const;

/** Un veredicto antes de aplicarle la regla de «exigido». */
export type Parcial = {
  estado: EstadoSalud;
  detalle: string;
  [dato: string]: string | number | boolean | null;
};

const peor = (a: EstadoSalud, b: EstadoSalud): EstadoSalud =>
  a === 'rojo' || b === 'rojo' ? 'rojo' : a === 'aviso' || b === 'aviso' ? 'aviso' : 'ok';

const minutos = (ms: number | null): number | null => (ms == null ? null : Math.max(0, Math.round(ms / MIN)));

/** Edad de una fecha; `null` si no hay fecha. Una fecha en el futuro (relojes distintos) cuenta como recién. */
const edad = (ms: number | null | undefined, ahora: number): number | null =>
  typeof ms === 'number' && Number.isFinite(ms) ? Math.max(0, ahora - ms) : null;

const porEdad = (e: number | null, aviso: number, rojo: number): EstadoSalud =>
  e == null ? 'rojo' : e > rojo ? 'rojo' : e > aviso ? 'aviso' : 'ok';

/** Aplica la regla de «exigido»: un rojo no exigido se queda en aviso. */
export function cerrar(parcial: Parcial, exigido: boolean): CheckSalud {
  const estado: EstadoSalud = parcial.estado === 'rojo' && !exigido ? 'aviso' : parcial.estado;
  return { ...parcial, estado, ok: estado !== 'rojo', exigido } as CheckSalud;
}

/** Cuando la consulta falló o tardó de más: aviso, nunca rojo (que la API esté caída ya lo vigila `/live`). */
export function sinDato(exigido: boolean): CheckSalud {
  return { estado: 'aviso', ok: true, exigido, detalle: 'sin dato' };
}

export function evaluarTareasSalud(evaluaciones: EvaluacionTarea[], relevo: boolean): Parcial {
  if (relevo) return { estado: 'ok', detalle: 'relevo', total: evaluaciones.length, criticasMal: 0, otrasMal: 0 };
  const mal = evaluaciones.filter((e) => e.estado === 'atrasada' || e.estado === 'atorada' || e.estado === 'fallando');
  const criticasMal = mal.filter((e) => e.critica).length;
  const otrasMal = mal.length - criticasMal;
  const sinDatos = evaluaciones.filter((e) => e.estado === 'sin_datos').length;
  return {
    estado: criticasMal > 0 ? 'rojo' : otrasMal > 0 ? 'aviso' : 'ok',
    detalle: criticasMal > 0 ? 'hay tareas críticas atrasadas o fallando' : otrasMal > 0 ? 'hay tareas atrasadas o fallando' : 'tareas al corriente',
    total: evaluaciones.length,
    criticasMal,
    otrasMal,
    sinDatos,
  };
}

export function evaluarCt(
  d: { apagado: boolean; jsonUltimoOkMs: number | null; xmlUltimoOkMs: number | null; errores24h: number },
  ahora: number,
): Parcial {
  if (d.apagado) return { estado: 'ok', detalle: 'apagado por configuración' };
  const eJson = edad(d.jsonUltimoOkMs, ahora);
  const eXml = edad(d.xmlUltimoOkMs, ahora);
  const json = porEdad(eJson, UMBRALES.CT_JSON_AVISO_MS, UMBRALES.CT_JSON_ROJO_MS);
  const xml = porEdad(eXml, UMBRALES.CT_XML_AVISO_MS, UMBRALES.CT_XML_ROJO_MS);
  const estado = peor(json, xml);
  return {
    estado,
    detalle: estado === 'ok' ? 'catálogo al corriente' : json !== 'ok' ? 'precios y existencias sin actualizar' : 'catálogo completo sin actualizar',
    jsonMin: minutos(eJson),
    xmlMin: minutos(eXml),
    errores24h: d.errores24h,
  };
}

export function evaluarIntegraSync(ultimosOkMs: (number | null)[], ahora: number): Parcial {
  if (ultimosOkMs.length === 0) return { estado: 'ok', detalle: 'sin sitios activos', sitios: 0 };
  let estado: EstadoSalud = 'ok';
  let peorEdad = 0;
  let atrasados = 0;
  for (const ms of ultimosOkMs) {
    const e = edad(ms, ahora);
    const uno = porEdad(e, UMBRALES.INTEGRA_SYNC_AVISO_MS, UMBRALES.INTEGRA_SYNC_ROJO_MS);
    if (uno !== 'ok') atrasados += 1;
    estado = peor(estado, uno);
    peorEdad = Math.max(peorEdad, e ?? 7 * 24 * HORA);
  }
  return {
    estado,
    detalle: estado === 'ok' ? 'lectura periódica al corriente' : 'lectura periódica atrasada',
    sitios: ultimosOkMs.length,
    atrasados,
    peorMin: minutos(peorEdad),
  };
}

export function evaluarIntegraPush(ultimoEventoMs: number | null, ahora: number): Parcial {
  const e = edad(ultimoEventoMs, ahora);
  const estado = porEdad(e, UMBRALES.INTEGRA_PUSH_AVISO_MS, UMBRALES.INTEGRA_PUSH_ROJO_MS);
  return {
    estado,
    detalle: e == null ? 'nunca ha llegado un evento' : estado === 'ok' ? 'llegan eventos' : 'no llegan eventos de los equipos',
    ultimoMin: minutos(e),
  };
}

export function evaluarIa(
  d: {
    configurada: boolean;
    caida: boolean;
    /** El corte fue por llave, token, proyecto o presupuesto (lo que no se arregla solo). */
    fallosSeguidos: number;
    ultimaBuenaMs: number | null;
    ultimoFalloMs: number | null;
  } | null,
  ahora: number,
): Parcial {
  if (!d) return { estado: 'aviso', detalle: 'sin dato' };
  if (!d.configurada) return { estado: 'aviso', detalle: 'IA sin configurar' };
  if (d.ultimaBuenaMs == null && d.ultimoFalloMs == null) return { estado: 'ok', detalle: 'sin llamadas desde el arranque' };
  const falloDespues = d.ultimoFalloMs != null && (d.ultimaBuenaMs == null || d.ultimoFalloMs > d.ultimaBuenaMs);
  const estado: EstadoSalud = d.caida ? 'rojo' : falloDespues && d.fallosSeguidos >= 3 ? 'aviso' : 'ok';
  return {
    estado,
    detalle: estado === 'rojo' ? 'la IA no responde (llave, permiso o presupuesto)' : estado === 'aviso' ? 'la IA está fallando' : 'la IA responde',
    fallosSeguidos: d.fallosSeguidos,
    ultimaBuenaMin: minutos(edad(d.ultimaBuenaMs, ahora)),
  };
}

export function evaluarDisco(
  d: { usadoPct: number; libreGb: number },
  umbrales: { avisoPct?: number; rojoPct?: number } = {},
): Parcial {
  const aviso = umbrales.avisoPct ?? UMBRALES.DISCO_AVISO_PCT;
  const rojo = Math.max(aviso, umbrales.rojoPct ?? UMBRALES.DISCO_ROJO_PCT);
  const pct = Math.round(d.usadoPct * 10) / 10;
  const estado: EstadoSalud = pct >= rojo ? 'rojo' : pct >= aviso ? 'aviso' : 'ok';
  return {
    estado,
    detalle: estado === 'ok' ? 'disco con espacio' : estado === 'aviso' ? 'disco llenándose' : 'disco casi lleno',
    usadoPct: pct,
    libreGb: Math.round(d.libreGb * 10) / 10,
  };
}

/** Todavía no hay de dónde leer el respaldo (llega con la tanda de migraciones): se dice, no se inventa. */
export function evaluarRespaldo(ultimoOkMs: number | null | undefined, ahora: number): Parcial {
  if (ultimoOkMs === undefined) return { estado: 'aviso', detalle: 'desconocido' };
  const e = edad(ultimoOkMs, ahora);
  const estado = porEdad(e, 30 * HORA, 48 * HORA);
  return { estado, detalle: estado === 'ok' ? 'respaldo al día' : 'respaldo atrasado', ultimoHoras: e == null ? null : Math.round(e / HORA) };
}

export function evaluarCola(stats: EstadisticasColas | null, esProduccion: boolean): Parcial {
  if (!stats) return { estado: 'aviso', detalle: 'sin dato' };
  if (stats.backend === 'memory') {
    return { estado: esProduccion ? 'aviso' : 'ok', detalle: esProduccion ? 'cola en memoria (sin Redis)' : 'cola en memoria', colas: stats.colas.length };
  }
  const sinTrabajador = stats.colas.filter((c) => c.workers === 0).length;
  const sinLectura = stats.colas.filter((c) => c.workers == null).length;
  const fallidos = stats.colas.reduce((s, c) => s + (c.failed ?? 0), 0);
  const esperando = Math.max(0, ...stats.colas.map((c) => c.waiting ?? 0));
  const redis = stats.redis;
  const base = {
    colas: stats.colas.length, sinTrabajador, fallidos, esperandoMax: esperando,
    memoriaPct: redis?.usoPct ?? null, perdidosEnMemoria: stats.fallosEnMemoria,
  };
  if (!redis || (stats.colas.length > 0 && sinLectura === stats.colas.length)) {
    return { estado: 'rojo', detalle: 'Redis no responde', ...base };
  }
  if (sinTrabajador > 0) return { estado: 'rojo', detalle: 'hay colas sin trabajador', ...base };
  const avisos: string[] = [];
  if (fallidos > 0 || stats.fallosEnMemoria > 0) avisos.push('hay trabajos fallidos');
  if (esperando > UMBRALES.COLA_ESPERA_AVISO) avisos.push('hay trabajos acumulados');
  if ((redis.usoPct ?? 0) >= UMBRALES.REDIS_MEMORIA_AVISO_PCT) avisos.push('Redis con poca memoria');
  if (redis.maxmemoryPolicy && redis.maxmemoryPolicy !== 'noeviction') avisos.push('Redis puede tirar trabajos (política de memoria)');
  return avisos.length
    ? { estado: 'aviso', detalle: avisos.join('; '), ...base }
    : { estado: 'ok', detalle: 'colas al corriente', ...base };
}

/** El estado general: el peor de todos. El 503 solo lo decide un `ok: false` (rojo exigido). */
export function estadoGeneral(checks: Partial<Record<IdSalud, CheckSalud>>): { estado: EstadoSalud; ok: boolean } {
  let estado: EstadoSalud = 'ok';
  let ok = true;
  for (const c of Object.values(checks)) {
    if (!c) continue;
    estado = peor(estado, c.estado);
    if (!c.ok) ok = false;
  }
  return { estado, ok };
}
