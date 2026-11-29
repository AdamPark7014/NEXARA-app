/**
 * Textos listos para mostrar en el Historial. Todo aquí es puro: recibe el valor guardado (`ValorSeguido`), la
 * definición del campo (`tipos-registro.ts`) y los nombres ya resueltos, y devuelve el texto que ve la persona.
 *
 * Una fecha con hora sale en hora de México («sáb 28 nov, 6:00 p.m.»); un día sin hora sale como día («sáb 28 nov»).
 * Lo que no se puede resolver (una persona borrada, un valor raro) sale como «#id» o tal cual, nunca vacío.
 */
import { workDateParts, workDayStart } from '../time/workday.js';
import type { CampoDeRegistro, ClaseValor } from '../registros/tipos-registro.js';
import type { ValorSeguido } from './expediente.js';

/** Las clases de valor que son un id y se cambian por un nombre. */
export type ClaseConNombre = 'persona' | 'proyecto' | 'cliente' | 'clienteVentas' | 'departamento';
export const CLASES_CON_NOMBRE: readonly ClaseConNombre[] = ['persona', 'proyecto', 'cliente', 'clienteVentas', 'departamento'];

/** Nombres ya consultados, por clase y por id. */
export type Nombres = Partial<Record<ClaseConNombre, ReadonlyMap<number, string>>>;

export function esClaseConNombre(clase: ClaseValor | undefined): clase is ClaseConNombre {
  return clase !== undefined && (CLASES_CON_NOMBRE as readonly string[]).includes(clase);
}

const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'] as const;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;
const DIA_EN_MS = 86_400_000;

function aInstante(valor: ValorSeguido): Date | null {
  if (typeof valor !== 'string' && typeof valor !== 'number') return null;
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

function aNumero(valor: ValorSeguido): number | null {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (typeof valor === 'string' && /^-?\d+(\.\d+)?$/.test(valor.trim())) return Number(valor.trim());
  return null;
}

function aId(valor: ValorSeguido): number | null {
  const n = aNumero(valor);
  return n !== null && Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Una fecha en español corto. `instante` lleva la hora de México; `dia` no lleva hora.
 *
 * Un día sin hora vive a medianoche UTC (6:00 p.m. de la víspera en México): en modo `dia` se lee tal cual, sin
 * moverlo, porque convertirlo lo mandaría al día anterior. En modo `instante` medianoche UTC sí se convierte.
 * El año solo aparece cuando no es el año en curso.
 */
export function formatearFecha(valor: ValorSeguido, modo: 'instante' | 'dia', ahora: Date = new Date()): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const fecha = aInstante(valor);
  if (!fecha) return String(valor);

  let year: number;
  let month: number;
  let day: number;
  let hora = 0;
  let minuto = 0;
  if (modo === 'dia' && fecha.getTime() % DIA_EN_MS === 0) {
    year = fecha.getUTCFullYear();
    month = fecha.getUTCMonth() + 1;
    day = fecha.getUTCDate();
  } else {
    ({ year, month, day } = workDateParts(fecha));
    const desdeMedianoche = Math.floor((fecha.getTime() - workDayStart(fecha).getTime()) / 60_000);
    hora = Math.floor(desdeMedianoche / 60);
    minuto = desdeMedianoche % 60;
  }

  const diaSemana = DIAS_SEMANA[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  const anio = year === workDateParts(ahora).year ? '' : ` ${year}`;
  const fechaCorta = `${diaSemana} ${day} ${MESES[month - 1]}${anio}`;
  if (modo === 'dia') return fechaCorta;

  const hora12 = hora % 12 || 12;
  return `${fechaCorta}, ${hora12}:${String(minuto).padStart(2, '0')} ${hora < 12 ? 'a.m.' : 'p.m.'}`;
}

/** Minutos a «45 min», «7 h» o «7 h 30 min». */
export function formatearMinutos(valor: ValorSeguido): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = aNumero(valor);
  if (n === null) return String(valor);
  const total = Math.round(Math.abs(n));
  const horas = Math.floor(total / 60);
  const minutos = total % 60;
  const signo = n < 0 && total > 0 ? '-' : '';
  if (horas === 0) return `${signo}${minutos} min`;
  return minutos === 0 ? `${signo}${horas} h` : `${signo}${horas} h ${minutos} min`;
}

const FORMATO_DINERO = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Dinero a «$1,234.50». Un valor que no es número sale tal cual. */
export function formatearDinero(valor: ValorSeguido): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = aNumero(valor);
  if (n === null) return String(valor);
  const texto = FORMATO_DINERO.format(Math.abs(n));
  return `${n < 0 && Number(texto.replace(/,/g, '')) !== 0 ? '-' : ''}$${texto}`;
}

export function formatearBooleano(valor: ValorSeguido): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (valor === true || valor === 'true') return 'Sí';
  if (valor === false || valor === 'false') return 'No';
  return String(valor);
}

/** `EN_PROCESO` o `En Proceso` a «En proceso»: espacios en vez de guiones bajos y solo la primera en mayúscula. */
export function humanizar(valor: string): string {
  const limpio = valor.replace(/[_\s]+/g, ' ').trim().toLowerCase();
  return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : '';
}

/** «#12» cuando no se encontró el nombre. */
export function marcaDeId(id: number): string {
  return `#${id}`;
}

/**
 * El texto de un valor según la clase de su campo. `def` puede faltar (un campo que ya no está en el catálogo):
 * entonces sale tal cual, y los booleanos como «Sí» / «No».
 */
export function formatearValor(
  valor: ValorSeguido,
  def: CampoDeRegistro | undefined,
  contexto: { nombres: Nombres; ahora?: Date },
): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const clase: ClaseValor = def?.clase ?? 'texto';
  switch (clase) {
    case 'instante':
    case 'dia':
      return formatearFecha(valor, clase, contexto.ahora);
    case 'minutos':
      return formatearMinutos(valor);
    case 'dinero':
      return formatearDinero(valor);
    case 'booleano':
      return formatearBooleano(valor);
    case 'estado':
    case 'opcion': {
      const crudo = String(valor);
      return def?.valores?.[crudo] ?? (humanizar(crudo) || crudo);
    }
    case 'persona':
    case 'proyecto':
    case 'cliente':
    case 'clienteVentas':
    case 'departamento': {
      const id = aId(valor);
      if (id === null) return String(valor);
      return contexto.nombres[clase]?.get(id) ?? marcaDeId(id);
    }
    case 'numero':
      return String(valor);
    case 'texto':
    default:
      return typeof valor === 'boolean' ? formatearBooleano(valor) : String(valor);
  }
}

/** El id de un valor que se cambia por un nombre, o `null` si no es un id. */
export function idDeValor(valor: ValorSeguido): number | null {
  return aId(valor);
}
