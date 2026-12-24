/**
 * «Corregir» (Adam, 24-12-2026: «cuando cierran por accidente su salida, que se la puedan reabrir… pero en cada
 * módulo, y que sea lo más fácil de utilizar posible»).
 *
 * Cada módulo dice, para un registro, qué se puede arreglar y si quien pregunta lo hace él mismo (`directo`) o lo pide
 * (`pedir`). La web y las apps solo pintan esa lista: una corrección nueva en el servidor aparece en las tres sin
 * publicar otra versión. Aquí van las reglas puras; el acceso a datos vive en `modulos/`.
 */
import { esDireccion, type Alcanzador } from '../me/equipo-alcance.js';
import { parseWorkDate, workDateKey, workDayAtClock, workDayEnd } from '../common/time/workday.js';

export const MOTIVO_MIN = 10;
export const MOTIVO_MAX = 400;
/** Lo que uno deshace solo, sin motivo: la misma ventana que «deshacer mi salida». */
export const VENTANA_PROPIA_MS = 10 * 60_000;
/** Hasta cuántos días atrás se puede pedir una corrección. */
export const DIAS_PARA_PEDIR = 7;
/** Si a quien le toca no contesta, dirección también la ve en su bandeja. */
export const HORAS_ANTES_DE_DIRECCION = 2;

export type ActorCorreccion = Alcanzador & {
  nombre?: string | null;
  permissions?: string[];
};

export type CampoCorreccion = {
  clave: 'hora' | 'fecha' | 'regreso';
  tipo: 'hora' | 'fecha';
  etiqueta: string;
  obligatorio: boolean;
  /** Con lo que se abre el campo: `HH:MM` o `AAAA-MM-DD`. */
  valor: string | null;
};

export type OpcionCorreccion = {
  clave: string;
  /** «Reabrir mi salida» */
  titulo: string;
  /** Qué pasa si lo hace, en una frase. */
  detalle: string;
  /** El verbo del botón que confirma. */
  boton: string;
  destructiva: boolean;
  modo: 'directo' | 'pedir';
  /** A quién le llega cuando se pide: «Luis Aguilar». */
  aQuien: string | null;
  pideMotivo: boolean;
  campos: CampoCorreccion[];
};

/** Lo que el módulo sabe y no viaja al cliente. */
export type OpcionInterna = OpcionCorreccion & {
  /** Cómo se lee en la bandeja de quien decide: «Reabrir su salida de las 18:02». */
  tituloParaQuienDecide: string;
  decidenIds: number[];
  venceAt: Date | null;
};

export type DatosCorreccion = { hora: string | null; fecha: string | null; /** La segunda hora, cuando son dos. */ regreso: string | null; motivo: string };

export type RegistroCorregible = {
  titulo: string;
  /** De quién es lo que se corrige (a quien se le avisa). */
  personaId: number | null;
  opciones: OpcionInterna[];
};

export type AplicarCorreccion = {
  registro: string;
  clave: string;
  datos: DatosCorreccion;
  /** Quien la hace o la aprueba: cuentan sus permisos. */
  actor: ActorCorreccion;
  /** Quien la pidió, si viene de una solicitud. */
  personaId: number | null;
  companyId: number;
};

export interface ModuloCorregible {
  readonly modulo: string;
  /** Lo que `actor` puede arreglar o pedir en ese registro. 404 si no existe o no es suyo ni de su gente. */
  leer(registro: string, actor: ActorCorreccion, companyId: number): Promise<RegistroCorregible>;
  /**
   * La hace con los permisos de `actor`. En una solicitud aprobada, `actor` es quien aprueba y `personaId` quien la
   * pidió. Vuelve a revisar el estado: entre leer y aplicar pudo cambiar.
   */
  aplicar(p: AplicarCorreccion): Promise<string>;
  /** Lo que se puede revisar antes de mandarle la solicitud a alguien (una hora que no puede ser). */
  validar?(p: { registro: string; clave: string; datos: DatosCorreccion; actor: ActorCorreccion; companyId: number }): Promise<void>;
}

export function limpiarMotivo(crudo: unknown): string {
  return String(crudo ?? '').trim().replace(/\s+/g, ' ').slice(0, MOTIVO_MAX);
}

export function motivoAlcanza(motivo: string): boolean {
  return motivo.length >= MOTIVO_MIN;
}

export function dentroDeLaVentana(cuando: Date | null | undefined, ahora: Date): boolean {
  if (!cuando) return false;
  const pasados = ahora.getTime() - cuando.getTime();
  // Un reloj de servidor un poco adelantado no cierra la ventana.
  return pasados > -60_000 && pasados <= VENTANA_PROPIA_MS;
}

export function esDeHoy(cuando: Date | null | undefined, ahora: Date): boolean {
  return Boolean(cuando && workDateKey(cuando) === workDateKey(ahora));
}

export function esReciente(cuando: Date | null | undefined, ahora: Date, dias = DIAS_PARA_PEDIR): boolean {
  return Boolean(cuando && ahora.getTime() - cuando.getTime() <= dias * 86_400_000);
}

/** `9:05`, `09:05` o `09:05:00` → `09:05`; cualquier otra cosa, `null`. */
export function horaValida(crudo: unknown): string | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(crudo ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h <= 23 && min <= 59 ? `${String(h).padStart(2, '0')}:${m[2]}` : null;
}

export function fechaValida(crudo: unknown): string | null {
  const t = String(crudo ?? '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const d = new Date(`${t}T12:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t ? t : null;
}

/** El instante de «HH:MM» en ese día de México. */
export function instanteDe(dia: string, hora: string): Date {
  const [h, m] = hora.split(':').map(Number);
  return workDayAtClock(parseWorkDate(dia), h!, m!);
}

/** `HH:MM` de México, para abrir el campo con la hora que ya tiene. */
export function horaDe(instante: Date): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Mexico_City' }).format(instante);
}

/**
 * La salida que se teclea para una jornada: si es más temprano que la entrada, es del día siguiente (turno de noche).
 */
export function salidaDeLaJornada(dia: string, hora: string, entrada: Date | null): Date {
  const mismoDia = instanteDe(dia, hora);
  if (!entrada || mismoDia.getTime() > entrada.getTime()) return mismoDia;
  return new Date(mismoDia.getTime() + 86_400_000);
}

export function finDeHoy(ahora: Date): Date {
  return workDayEnd(ahora);
}

/** Dirección decide siempre; los demás, solo si les toca. Nadie decide lo que él mismo pidió. */
export function puedeDecidirSolicitud(actor: Alcanzador, s: { personaId: number; decidenIds: number[] }): boolean {
  if (Number(actor.id) === Number(s.personaId)) return false;
  return s.decidenIds.includes(Number(actor.id)) || esDireccion(actor);
}

/** ¿Le sale en «Te toca decidir»? A dirección, solo si le toca o si a quien le tocaba no ha contestado. */
export function saleEnSuBandeja(
  actor: Alcanzador,
  s: { personaId: number; decidenIds: number[]; createdAt: Date; venceAt: Date | null },
  ahora: Date,
): boolean {
  if (Number(actor.id) === Number(s.personaId)) return false;
  if (s.venceAt && s.venceAt.getTime() < ahora.getTime()) return false;
  if (s.decidenIds.includes(Number(actor.id))) return true;
  return esDireccion(actor) && ahora.getTime() - s.createdAt.getTime() >= HORAS_ANTES_DE_DIRECCION * 3_600_000;
}

/** «lun 23 dic» de un `AAAA-MM-DD`. */
export function diaCorto(dia: string): string {
  return new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${dia}T12:00:00.000Z`))
    .replace(/[.,]/g, '');
}

export function publica(o: OpcionInterna): OpcionCorreccion {
  const { tituloParaQuienDecide: _t, decidenIds: _d, venceAt: _v, ...resto } = o;
  return resto;
}
