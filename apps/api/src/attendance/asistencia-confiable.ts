/**
 * Asistencia no manipulable — reglas puras (contrato del viernes 18-09, sección A).
 *
 * De estos registros sale la nómina, así que ninguna de estas decisiones puede
 * depender de lo que diga el teléfono: la hora la pone el servidor, la
 * ubicación simulada se rechaza y lo que no se puede comprobar se marca para
 * que una persona lo revise.
 *
 * Aquí sólo hay funciones puras: se prueban sin base de datos y las usan tanto
 * `AttendanceService.register` como la tarea de cierre automático.
 */

import { workDayAtClock, WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';
import { detectDeviceDetails } from '../common/device-detector.js';
import { umbralNocheH as umbralNocheHora } from './horario/horario-de.js';
import { cierreAutomaticoConHorario } from './horario/cierre-con-horario.js';

/** Estado de una checada: OK, PENDIENTE (sin conexión) o REVISAR (algo no cuadra). */
export type ValidacionChecada = 'OK' | 'PENDIENTE' | 'REVISAR';

/** Textos exactos del contrato: los clientes (Android/iOS/web) los muestran tal cual. */
export const MOTIVO_VALIDACION = {
  sinConexion: 'Registrada sin conexión',
  horaTelefono: 'La hora del teléfono no coincidía',
  ubicacionImprecisa: 'Ubicación imprecisa',
  sinUbicacion: 'Sin ubicación',
  cierreAutomatico: 'Sin salida registrada: cierre automático',
  ubicacionVieja: 'La ubicación no era del momento',
  coordenadaRepetida: 'La misma coordenada exacta otra vez',
  checadaWeb: 'Checada desde el navegador (habilitada temporalmente)',
} as const;

/**
 * Por qué una checada llegó sin coordenadas, según el propio cliente (`ubicacionFalla`).
 *
 * Adam (08-10): «que diga por qué sin ubicación». Antes solo se guardaba «Sin ubicación» y el jefe
 * no sabía si el teléfono tenía el GPS apagado, si negaron el permiso o si no hubo señal. Las apps
 * y la web lo diagnostican al no obtener posición y lo mandan; el servidor lo vuelve texto.
 */
export const FALLA_UBICACION = {
  PERMISO_NEGADO: 'permiso de ubicación negado',
  UBICACION_APAGADA: 'ubicación del teléfono apagada',
  SIN_SENAL: 'el teléfono no consiguió señal a tiempo',
  NO_DISPONIBLE: 'el equipo no tiene GPS',
  ERROR: 'falló la lectura del GPS',
} as const;

export type FallaUbicacion = keyof typeof FALLA_UBICACION;

/**
 * Motivo «Sin ubicación: …» con lo que se sepa. Empieza siempre igual para que se lea (y se busque)
 * como la misma familia. Sin diagnóstico del cliente se dice lo que el servidor sí sabe: desde una
 * computadora no hay GPS; una app vieja no informa la causa.
 */
export function motivoSinUbicacion(params: {
  falla?: string | null;
  /** En la web «el teléfono» es «el navegador». */
  origen?: OrigenChecada | null;
}): string {
  const base = MOTIVO_VALIDACION.sinUbicacion;
  const clave = String(params.falla ?? '').trim().toUpperCase() as FallaUbicacion;
  const web = params.origen === 'WEB';
  if (clave in FALLA_UBICACION) {
    let texto: string = FALLA_UBICACION[clave];
    if (web && clave === 'PERMISO_NEGADO') texto = 'el navegador no dio permiso de ubicación';
    if (web && clave === 'SIN_SENAL') texto = 'el navegador no consiguió la ubicación a tiempo';
    return `${base}: ${texto}`;
  }
  if (web) return `${base}: checada desde el navegador`;
  return `${base}: la app no informó la causa (versión anterior)`;
}

/**
 * Ventana temporal para checar desde el navegador.
 *
 * Por decisión del dueño nadie checa desde la web (la ubicación de una pestaña se falsea). A veces hace
 * falta abrir una excepción de emergencia —la app no funciona, el equipo se quedó sin teléfono—: dirección
 * (o el desarrollador) fija `attendance.web_checkin_until` (fecha ISO) para una empresa. Mientras esa hora
 * no llegue, la web puede checar; al llegar, **se cierra sola**. Toda checada hecha así queda marcada
 * («desde el navegador») para que se pueda revisar.
 */
export const WEB_CHECKIN_SETTING_KEY = 'attendance.web_checkin_until';
/** La misma ventana, abierta solo para una persona (p. ej. mientras su app no trae el botón de entrada). */
export const claveWebCheckinPersona = (userId: number) => `${WEB_CHECKIN_SETTING_KEY}.user.${userId}`;

export type VentanaWebCheckin = { abierta: boolean; hasta: Date | null };

/** Valor guardado (fecha ISO) → ¿está abierta la ventana ahora? Cualquier cosa rara = cerrada. */
export function ventanaWebCheckin(valor: string | null | undefined, ahora: Date): VentanaWebCheckin {
  const texto = String(valor ?? '').trim();
  // Solo fechas ISO completas (`2026-09-30T23:59:00-06:00`): `new Date('0')` o `new Date('2099')` "parsean" y
  // una ventana no debe abrirse por un valor mal escrito.
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(texto)) {
    return { abierta: false, hasta: null };
  }
  const hasta = new Date(texto);
  if (Number.isNaN(hasta.getTime())) return { abierta: false, hasta: null };
  return { abierta: ahora.getTime() < hasta.getTime(), hasta };
}

/** 422 cuando una captura sin conexión llegó fuera de la ventana (más de 12 h tarde, o con el reloj adelantado). */
export const MENSAJE_SIN_CONEXION_FUERA_DE_VENTANA =
  'La checada se guardó sin conexión y llegó fuera de la ventana permitida (12 h): no se registra sola, avisamos a tu jefe para que la revise.';

/** 422 cuando el teléfono reporta ubicación simulada. */
export const MENSAJE_UBICACION_SIMULADA =
  'Detectamos una ubicación simulada. Desactiva cualquier app de GPS falso para checar.';

/** Una captura sin conexión puede llegar hasta 12 h tarde. */
export const VENTANA_OFFLINE_ATRAS_MS = 12 * 60 * 60 * 1000;
/** Y como mucho 2 min adelantada (relojes que van un poco por delante). */
export const VENTANA_OFFLINE_ADELANTE_MS = 2 * 60 * 1000;
/** Con conexión, más de 5 min de diferencia con el servidor es sospechoso. */
export const DESFASE_MAXIMO_MS = 5 * 60 * 1000;
/** Precisión peor que esto no sirve para decir dónde estuvo alguien. */
export const PRECISION_MAXIMA_M = 200;
/** Radio de los sitios permitidos. */
export const RADIO_SITIO_M = 300;
/** Jornada máxima que asume el cierre automático. */
export const JORNADA_MAXIMA_H = 9;
/** Hora (México) a la que corre el cierre automático y tope de la salida inventada. */
export const HORA_CIERRE_AUTOMATICO = { hora: 23, minuto: 30 } as const;

/** Un sitio donde es legítimo checar. */
export type SitioPermitido = {
  nombre: string;
  latitude: number;
  longitude: number;
  /** Radio propio; por omisión `RADIO_SITIO_M`. */
  radioM?: number;
};

/**
 * Oficina de NEXARA (Puebla). Configurable por entorno mientras `company_profile`
 * no tenga columnas de coordenadas: `ATTENDANCE_OFFICE_LAT` / `_LNG` / `_RADIO_M`.
 */
export function sitioOficina(env: NodeJS.ProcessEnv = process.env): SitioPermitido {
  const num = (valor: string | undefined, porOmision: number) => {
    const n = Number(valor);
    return Number.isFinite(n) && valor?.trim() ? n : porOmision;
  };
  return {
    nombre: env.ATTENDANCE_OFFICE_NAME?.trim() || 'Oficina',
    latitude: num(env.ATTENDANCE_OFFICE_LAT, 19.074),
    longitude: num(env.ATTENDANCE_OFFICE_LNG, -98.278),
    radioM: num(env.ATTENDANCE_OFFICE_RADIO_M, RADIO_SITIO_M),
  };
}

/** Metros entre dos puntos (haversine); suficiente para radios de cientos de metros. */
export function distanciaMetros(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const R = 6_371_000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** REVISAR manda sobre PENDIENTE, y PENDIENTE sobre OK. */
export function combinarValidacion(a: ValidacionChecada, b: ValidacionChecada): ValidacionChecada {
  const peso = { OK: 0, PENDIENTE: 1, REVISAR: 2 } as const;
  return peso[a] >= peso[b] ? a : b;
}

export type HoraChecada = {
  /** La hora que se guarda en `timestamp`. */
  at: Date;
  /** Hora del teléfono al capturar, informativa (`clientCapturedAt`). */
  clientCapturedAt: Date | null;
  offline: boolean;
  validacion: ValidacionChecada;
  motivo: string | null;
  /**
   * Captura sin conexión fuera de la ventana: su hora no es confiable y `at` NO es la
   * de la checada. Quien la use la rechaza; no puede abrir ni cerrar la jornada de hoy.
   */
  fueraDeVentana: boolean;
};

/**
 * Qué hora se guarda.
 *
 * La regla es «manda el servidor». La única excepción es la captura sin
 * conexión, que por definición ocurrió antes de llegar: se respeta su hora si
 * cae dentro de la ventana razonable, y aun así queda PENDIENTE para que
 * alguien la mire. Un teléfono con la hora corrida (el truco más fácil para
 * fabricar una entrada puntual) se guarda con la hora del servidor y REVISAR.
 *
 * Una captura sin conexión fuera de la ventana (llegó más de 12 h tarde) no se
 * guarda con la hora del servidor: esa hora no es la de la checada. Pondría una
 * salida de ayer como si fuera de hoy y cerraría la jornada de hoy (caso del
 * 14-10: salida de la tarde anterior, llegada a las 10:22, cerró la entrada de
 * las 10:05). Va con `fueraDeVentana` para que se rechace y avise a sus jefes.
 */
export function resolverHoraChecada(params: {
  ahora: Date;
  capturedAt?: string | Date | null;
  offline?: boolean | null;
}): HoraChecada {
  const ahora = params.ahora;
  const offline = params.offline === true;
  const capturada = normalizarFecha(params.capturedAt);
  const base: HoraChecada = {
    at: ahora,
    clientCapturedAt: capturada,
    offline,
    validacion: 'OK',
    motivo: null,
    fueraDeVentana: false,
  };

  if (offline) {
    if (!capturada) {
      // Se capturó sin conexión pero no dijo cuándo: hora del servidor y a revisión suave.
      return { ...base, validacion: 'PENDIENTE', motivo: MOTIVO_VALIDACION.sinConexion };
    }
    const desfase = capturada.getTime() - ahora.getTime();
    const dentroDeVentana =
      desfase <= VENTANA_OFFLINE_ADELANTE_MS && desfase >= -VENTANA_OFFLINE_ATRAS_MS;
    if (dentroDeVentana) {
      return {
        ...base,
        at: capturada,
        validacion: 'PENDIENTE',
        motivo: MOTIVO_VALIDACION.sinConexion,
      };
    }
    // Fuera de ventana: no se sabe cuándo pasó. No se acepta ni con la hora del teléfono ni con la del servidor.
    return {
      ...base,
      validacion: 'REVISAR',
      motivo: MOTIVO_VALIDACION.horaTelefono,
      fueraDeVentana: true,
    };
  }

  if (capturada && Math.abs(capturada.getTime() - ahora.getTime()) > DESFASE_MAXIMO_MS) {
    return { ...base, validacion: 'REVISAR', motivo: MOTIVO_VALIDACION.horaTelefono };
  }

  return base;
}

export type UbicacionChecada = {
  validacion: ValidacionChecada;
  motivo: string | null;
  fueraDeSitio: boolean;
  distanciaSitioM: number | null;
  sitioNombre: string | null;
};

/**
 * Qué se puede afirmar de dónde se checó.
 *
 * Nada de esto rechaza el fichaje: la app que la gente ya tiene instalada manda
 * (0,0) cuando se niega el permiso, y un 400 dejaría a media plantilla sin
 * poder checar. Se acepta y se marca lo que de verdad hubo.
 */
export function evaluarUbicacion(params: {
  coords?: { latitude: number; longitude: number } | null;
  accuracyM?: number | null;
  sitios: SitioPermitido[];
  /** Diagnóstico del cliente cuando no hubo coordenadas (`ubicacionFalla`). */
  falla?: string | null;
  origen?: OrigenChecada | null;
}): UbicacionChecada {
  const { coords, sitios } = params;
  if (!coords) {
    return {
      validacion: 'REVISAR',
      motivo: motivoSinUbicacion({ falla: params.falla, origen: params.origen }),
      fueraDeSitio: false,
      distanciaSitioM: null,
      sitioNombre: null,
    };
  }

  const accuracyM =
    typeof params.accuracyM === 'number' && Number.isFinite(params.accuracyM)
      ? params.accuracyM
      : null;
  const imprecisa = accuracyM != null && accuracyM > PRECISION_MAXIMA_M;

  let cercano: { sitio: SitioPermitido; distancia: number } | null = null;
  let dentro = false;
  for (const sitio of sitios) {
    const distancia = distanciaMetros(coords, sitio);
    if (!cercano || distancia < cercano.distancia) cercano = { sitio, distancia };
    if (distancia <= (sitio.radioM ?? RADIO_SITIO_M)) dentro = true;
  }

  return {
    validacion: imprecisa ? 'REVISAR' : 'OK',
    motivo: imprecisa ? MOTIVO_VALIDACION.ubicacionImprecisa : null,
    // Sin sitios conocidos no se puede afirmar que estuvo fuera de ninguno.
    fueraDeSitio: cercano ? !dentro : false,
    distanciaSitioM: cercano ? Math.round(cercano.distancia) : null,
    sitioNombre: cercano ? cercano.sitio.nombre : null,
  };
}

/**
 * Turno de noche (Adam, 20-11-2026: la cuadrilla entra 22:00 y sale 8:00): una entrada a partir de esta
 * hora no se corta a las 23:30. Su jornada cruza la medianoche y sigue siendo la del día en que entró.
 */
export const TURNO_NOCHE_DESDE_H = 18;
/** Una jornada de noche que nadie cerró se cierra sola pasadas estas horas desde la entrada. */
export const JORNADA_NOCHE_TOPE_H = 14;

export function horaLocal(fecha: Date, tz = WORKDAY_TIMEZONE): number {
  const h = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(fecha);
  return Number(h) % 24;
}

/**
 * A qué día laboral pertenece una entrada nueva (Adam, 21-11-2026: quien cerró su turno de día y vuelve
 * de noche no podía checar porque «ya existe una entrada registrada para hoy»).
 *
 * - Si hoy no tiene jornada, es la de hoy.
 * - Si hoy ya tiene una jornada cerrada y la entrada es de noche (desde `TURNO_NOCHE_DESDE_H`), es un
 *   segundo turno: se registra como la jornada del día siguiente, que es donde cae casi todo ese turno.
 * - De día, con jornada ya registrada hoy: no hay segunda entrada.
 *
 * La jornada abierta se revisa antes de llamar aquí.
 */
export function diaDeJornadaParaEntrada(p: {
  ahora: Date;
  hoy: Date;
  manana: Date;
  /** Ya hay una entrada con hora de hoy, o una entrada asignada al día laboral de hoy. */
  hoyOcupado: boolean;
  /** El día siguiente ya tiene una entrada asignada. */
  mananaOcupado: boolean;
  tz?: string;
  /** Horario citado: sustituye el umbral fijo de 18:00 cuando existe. */
  horario?: { horaEntrada?: string | null; horaSalida?: string | null; tipo?: 'diurno' | 'nocturno' | 'mixto' | null } | null;
}): { dia: Date; segundoTurno: boolean } | null {
  if (!p.hoyOcupado) return { dia: p.hoy, segundoTurno: false };
  if (esEntradaDeNoche(p.ahora, p.tz, p.horario) && !p.mananaOcupado) return { dia: p.manana, segundoTurno: true };
  return null;
}

export function esEntradaDeNoche(
  entrada: Date,
  tz = WORKDAY_TIMEZONE,
  /** Horario citado del día; si existe y es nocturno, sustituye el umbral fijo de 18:00. */
  horario?: { horaEntrada?: string | null; horaSalida?: string | null; tipo?: 'diurno' | 'nocturno' | 'mixto' | null } | null,
): boolean {
  const umbral = horario ? umbralNocheHora(horario) : TURNO_NOCHE_DESDE_H;
  return horaLocal(entrada, tz) >= umbral;
}

/**
 * Salida que se inventa cuando alguien olvidó checarla: `min(entrada + 9 h, 23:30)`
 * del día de la entrada, en hora de México.
 */
export function horaCierreAutomatico(
  entrada: Date,
  tz = WORKDAY_TIMEZONE,
  horario?: {
    horaEntrada?: string | null;
    horaSalida?: string | null;
    graciaMin?: number | null;
    tipo?: 'diurno' | 'nocturno' | 'mixto' | null;
  } | null,
): Date {
  // Con horario citado: salida citada + gracia (sustituye el tope fijo de 18:00 / 23:30).
  const conHorario = cierreAutomaticoConHorario(entrada, tz, horario);
  if (conHorario) return conHorario;

  // Sin horario: comportamiento histórico (umbral 18:00 / tope 23:30).
  if (esEntradaDeNoche(entrada, tz, horario)) return new Date(entrada.getTime() + JORNADA_MAXIMA_H * 60 * 60 * 1000);
  const tope = workDayAtClock(
    entrada,
    HORA_CIERRE_AUTOMATICO.hora,
    HORA_CIERRE_AUTOMATICO.minuto,
    tz,
  );
  const maxJornada = new Date(entrada.getTime() + JORNADA_MAXIMA_H * 60 * 60 * 1000);
  const elegida = maxJornada.getTime() < tope.getTime() ? maxJornada : tope;
  // Una entrada posterior al tope (checada muy noche) no puede cerrar antes de empezar.
  return elegida.getTime() > entrada.getTime() ? elegida : new Date(entrada.getTime());
}

/**
 * Dónde está cada quien (`gps/team`) y su recorrido del día: dirección y Recursos Humanos. «CEO y Tere todos, cada quien
 * lo suyo» (Adam, 21-12-2026). El GPS de los vehículos sigue solo con dirección (`puedeVerGpsDireccion`).
 */
export function puedeVerUbicacionDeTodos(user?: { email?: string | null; roleKey?: string | null } | null): boolean {
  return puedeVerGpsDireccion(user) || String(user?.roleKey ?? '').trim().toLowerCase() === 'rh';
}

/** Luis y David: el mapa y el recorrido de la gente que les reporta, y de nadie más (Adam, 24-12-2026). */
const ROLES_UBICACION_DE_SU_GENTE = new Set(['dir_operaciones', 'coord_operaciones']);

export function puedeVerUbicacionDeSuGente(user?: { roleKey?: string | null } | null): boolean {
  return ROLES_UBICACION_DE_SU_GENTE.has(String(user?.roleKey ?? '').trim().toLowerCase());
}

/**
 * GPS en vivo (mapa del equipo, trayectorias, recorrido de la geocerca): sólo
 * dirección. Un coordinador ve las checadas de su gente —con su punto y su
 * distancia al sitio—, no su telemetría minuto a minuto.
 */
export function puedeVerGpsDireccion(user?: { email?: string | null } | null): boolean {
  return isCeoEquivalentEmail(user?.email);
}

/** El motivo de una corrección de hora es obligatorio y tiene que decir algo (≥ 10). */
export function motivoCorreccionValido(motivo?: string | null): boolean {
  return (motivo ?? '').trim().length >= 10;
}

// ─────────────────────────────────────────────────────────────────────────────
// De dónde vino la checada
// ─────────────────────────────────────────────────────────────────────────────

/** Desde dónde se registró: las dos apps, o un navegador. */
export type OrigenChecada = 'ANDROID' | 'IOS' | 'WEB';

/**
 * Origen a partir de lo que manda el cliente.
 *
 * Las dos apps se identifican igual (`X-Device-Browser: NEXARA App` y un
 * `User-Agent` que empieza por `NexaraApp/`), así que basta con mirar el
 * sistema. Cualquier otra cosa es un navegador, y desde el navegador ya no se
 * checa: la ubicación de una pestaña no se puede comprobar.
 */
export function origenChecada(userAgent?: string | null, headers?: Record<string, unknown>): OrigenChecada {
  const nativo = clienteNativoSinIdentidad(userAgent);
  if (nativo) return nativo;
  const detalle = detectDeviceDetails(userAgent, headers as never);
  if (!detalle.isApp) return 'WEB';
  const so = `${detalle.os} ${userAgent ?? ''}`.toLowerCase();
  if (/ios|iphone|ipad|ipod/.test(so)) return 'IOS';
  if (/android/.test(so)) return 'ANDROID';
  // App NEXARA de un sistema que no reconocemos: es app, no navegador.
  return 'ANDROID';
}

/**
 * Cliente HTTP nativo que no se identificó como la app: ningún navegador manda estos User-Agent.
 *
 * La cola sin conexión de Android (`OfflineSyncCoordinator`) usaba su propio OkHttp sin las
 * cabeceras de la app y mandaba `okhttp/4.x`: el servidor la leía como «Escritorio · PC», origen
 * WEB, y con la excepción web cerrada RECHAZABA checadas reales capturadas sin señal (5 entre el
 * 28-09 y el 06-10). `CFNetwork … Darwin` es el equivalente de URLSession en iOS. Las apps
 * nuevas ya mandan su identidad; esto cubre las versiones instaladas.
 */
export function clienteNativoSinIdentidad(userAgent?: string | null): 'ANDROID' | 'IOS' | null {
  const ua = String(userAgent ?? '').trim().toLowerCase();
  if (/^okhttp\//.test(ua)) return 'ANDROID';
  if (/cfnetwork\/.*darwin\//.test(ua) && !/mozilla\//.test(ua)) return 'IOS';
  return null;
}

/** Cómo se describe el equipo de una checada que llegó de un cliente nativo sin identidad. */
export function deviceInfoNativo(origen: 'ANDROID' | 'IOS'): string {
  return origen === 'IOS' ? 'Móvil · iOS · NEXARA App (envío diferido)' : 'Móvil · Android · NEXARA App (envío diferido)';
}

// ─────────────────────────────────────────────────────────────────────────────
// Intentos rechazados
// ─────────────────────────────────────────────────────────────────────────────

/** Claves de `AttendanceRejection.motivo`. Cortas y estables: la UI las traduce. */
export const MOTIVO_RECHAZO = {
  ubicacionApagada: 'UBICACION_APAGADA',
  sinPermisoUbicacion: 'SIN_PERMISO_UBICACION',
  ubicacionSimulada: 'MOCK_LOCATION',
  desdeNavegador: 'ORIGEN_WEB',
  viajeImposible: 'VIAJE_IMPOSIBLE',
  ubicacionVieja: 'UBICACION_VIEJA',
  finDeSemanaSinGuardia: 'FIN_DE_SEMANA_SIN_GUARDIA',
  sinConexionFueraDeVentana: 'SIN_CONEXION_FUERA_DE_VENTANA',
  festivoSinLaborar: 'FESTIVO_SIN_LABORAR',
  /** No es un rechazo de verdad: el aviso del freno de salida (`freno-salida.ts`). RH no lo ve en su lista. */
  salidaSinConfirmar: 'SALIDA_SIN_CONFIRMAR',
} as const;

export type MotivoRechazo = (typeof MOTIVO_RECHAZO)[keyof typeof MOTIVO_RECHAZO];

/** Cómo se lee cada motivo en la web y en las apps. */
export const ETIQUETA_MOTIVO_RECHAZO: Record<string, string> = {
  UBICACION_APAGADA: 'Ubicación del teléfono apagada',
  SIN_PERMISO_UBICACION: 'NEXARA sin permiso de ubicación',
  MOCK_LOCATION: 'Ubicación simulada',
  ORIGEN_WEB: 'Intento desde el navegador',
  VIAJE_IMPOSIBLE: 'Viaje imposible entre checadas',
  UBICACION_VIEJA: 'Ubicación guardada, no del momento',
  FIN_DE_SEMANA_SIN_GUARDIA: 'Fin de semana sin guardia',
  SIN_CONEXION_FUERA_DE_VENTANA: 'Sin conexión fuera de ventana',
  FESTIVO_SIN_LABORAR: 'Festivo que no se labora',
  SALIDA_SIN_CONFIRMAR: 'Salida sin confirmar: tenía actividad abierta',
};

/**
 * 422 cuando alguien intenta checar desde la web.
 *
 * Decisión del dueño: nadie checa desde el navegador. Una pestaña puede decir
 * que está donde quiera —la API de geolocalización se falsea con dos líneas en
 * la consola— y de estos registros sale la nómina.
 */
export const MENSAJE_SOLO_APP =
  'Las checadas se registran solo desde la app NEXARA en tu teléfono. Abre la app para checar.';

/** 422 cuando el punto de esta checada está imposiblemente lejos del anterior. */
export const MENSAJE_VIAJE_IMPOSIBLE =
  'Tu ubicación no coincide con tu checada anterior: es una distancia imposible en ese tiempo. Avisa a tu jefe.';

/** 422 cuando el teléfono mandó una posición guardada en vez de medir una nueva. */
export const MENSAJE_UBICACION_VIEJA =
  'Tu teléfono mandó una ubicación vieja. Sal al aire libre unos segundos y vuelve a intentarlo.';

// ─────────────────────────────────────────────────────────────────────────────
// Comprobaciones del servidor que no necesitan hardware nuevo
// ─────────────────────────────────────────────────────────────────────────────

/** Nadie llega a su siguiente checada a más de esto. Un vuelo tampoco. */
export const VELOCIDAD_IMPOSIBLE_KMH = 300;
/** Por debajo de un kilómetro manda el ruido del GPS, no el movimiento. */
export const VIAJE_MINIMO_M = 1_000;
/** Y hace falta medio minuto para que dividir distancia entre tiempo signifique algo. */
export const VIAJE_MINIMO_MS = 30_000;
/** Una posición de hace más de esto ya no dice dónde estás: se marca para revisión. */
export const FIX_VIEJO_REVISAR_MS = 5 * 60 * 1000;
/** Y de hace más de esto no se acepta: es una posición guardada, no una medida. */
export const FIX_VIEJO_RECHAZO_MS = 30 * 60 * 1000;
/** Dos puntos a menos de esto son «el mismo punto» para un GPS. */
export const REPETIDA_TOLERANCIA_M = 1;
/** Cuántas checadas seguidas con el punto calcado hacen falta para sospechar. */
export const REPETIDAS_PARA_SOSPECHAR = 3;

export type PuntoChecada = { latitude: number; longitude: number; at: Date };

export type ViajeImposible = {
  imposible: boolean;
  /** Velocidad implícita entre las dos checadas, km/h. null si no se pudo calcular. */
  velocidadKmh: number | null;
  distanciaM: number | null;
};

/**
 * ¿La distancia entre esta checada y la anterior es imposible en ese tiempo?
 *
 * Es la comprobación más barata que hay contra un GPS falso que el teléfono no
 * delató: aunque cada punto por separado sea creíble, la pareja no lo es. Se
 * exige un kilómetro y medio minuto antes de opinar, porque a distancias cortas
 * el error del GPS produce velocidades absurdas sin que nadie se haya movido.
 */
export function viajeImposible(
  anterior: PuntoChecada | null | undefined,
  actual: PuntoChecada,
  limiteKmh = VELOCIDAD_IMPOSIBLE_KMH,
): ViajeImposible {
  const vacio: ViajeImposible = { imposible: false, velocidadKmh: null, distanciaM: null };
  if (!anterior) return vacio;
  const ms = actual.at.getTime() - anterior.at.getTime();
  if (!Number.isFinite(ms) || ms < VIAJE_MINIMO_MS) return vacio;
  const distanciaM = distanciaMetros(anterior, actual);
  if (distanciaM < VIAJE_MINIMO_M) return { ...vacio, distanciaM: Math.round(distanciaM) };
  const velocidadKmh = distanciaM / 1000 / (ms / 3_600_000);
  return {
    imposible: velocidadKmh > limiteKmh,
    velocidadKmh: Math.round(velocidadKmh),
    distanciaM: Math.round(distanciaM),
  };
}

/** Qué hacer con la antigüedad del punto que reportó el teléfono. */
export type EdadDelPunto = { veredicto: 'ok' | 'revisar' | 'rechazar'; edadMs: number | null };

/**
 * Antigüedad de la medición, no de la petición.
 *
 * El teléfono la calcula con su reloj monótono (`elapsedRealtime` en Android,
 * la diferencia contra `location.timestamp` en iOS), así que cambiar la hora
 * del sistema no la altera. Una posición de hace media hora es la última que el
 * teléfono guardó, no dónde está su dueño.
 */
export function edadDelPunto(fixAgeMs?: number | null): EdadDelPunto {
  if (typeof fixAgeMs !== 'number' || !Number.isFinite(fixAgeMs) || fixAgeMs < 0) {
    return { veredicto: 'ok', edadMs: null };
  }
  if (fixAgeMs >= FIX_VIEJO_RECHAZO_MS) return { veredicto: 'rechazar', edadMs: Math.round(fixAgeMs) };
  if (fixAgeMs >= FIX_VIEJO_REVISAR_MS) return { veredicto: 'revisar', edadMs: Math.round(fixAgeMs) };
  return { veredicto: 'ok', edadMs: Math.round(fixAgeMs) };
}

/**
 * ¿Las últimas checadas cayeron en el mismo punto exacto?
 *
 * Un GPS real nunca repite: entre dos medidas en el mismo escritorio siempre
 * hay metros de diferencia. Una coordenada calcada varias veces seguidas es una
 * posición fija puesta a mano. No se rechaza —un teléfono con el GPS averiado
 * puede clavarse— pero se marca y sus jefes se enteran.
 */
export function coordenadaRepetida(
  actual: { latitude: number; longitude: number } | null | undefined,
  anteriores: Array<{ latitude: number; longitude: number }>,
  minimo = REPETIDAS_PARA_SOSPECHAR,
): boolean {
  if (!actual) return false;
  // `minimo` cuenta la de ahora: con 3 hacen falta 2 anteriores idénticas.
  const necesarias = Math.max(0, minimo - 1);
  if (necesarias === 0) return true;
  if (anteriores.length < necesarias) return false;
  return anteriores
    .slice(0, necesarias)
    .every((p) => distanciaMetros(actual, p) <= REPETIDA_TOLERANCIA_M);
}

function normalizarFecha(valor?: string | Date | null): Date | null {
  if (!valor) return null;
  const d = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}
