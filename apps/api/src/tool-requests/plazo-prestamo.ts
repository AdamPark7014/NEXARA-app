import { BadRequestException } from '@nestjs/common';

/**
 * Fechas y motivo de una solicitud de préstamo. Lo que se pacta es un DÍA, no una hora, y cada
 * cliente lo mandaba distinto: la web a medianoche UTC (que en México es la tarde del día
 * anterior: la lista mostraba un día menos y lo daba por vencido desde las 6 de la tarde), la
 * prórroga de la web a las 23:59 locales (el día siguiente en UTC) y las apps a mediodía UTC.
 * Aquí se lee qué día quiso decir la persona y se guarda siempre a mediodía de México, que cae
 * en el mismo día para cualquiera que lo lea.
 */

const ZONA = 'America/Mexico_City';
/** México central no cambia de horario desde 2022: el mediodía local es las 18:00 UTC. */
const MEDIODIA_LOCAL = 'T12:00:00-06:00';

const diaEnMexico = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** «27 dic al 30 dic»: los días de un préstamo, tal cual se guardaron. */
export function diasEnPalabras(desde: unknown, hasta: unknown): string | null {
  const corto = (v: unknown) => {
    const d = diaDePrestamo(v);
    return d && new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00.000Z`));
  };
  const [a, b] = [corto(desde), corto(hasta)];
  return a && b && a !== b ? `${a} al ${b}` : a || b || null;
}

/** El día (`AAAA-MM-DD`) que la persona quiso decir, o `null` si no es una fecha. */
export function diaDePrestamo(valor: unknown): string | null {
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor.trim())) {
    const dia = valor.trim();
    const fecha = new Date(`${dia}${MEDIODIA_LOCAL}`);
    // «2026-02-30» no existe: el motor lo recorre a marzo y deja de coincidir.
    return !Number.isNaN(fecha.getTime()) && diaEnMexico.format(fecha) === dia ? dia : null;
  }
  const fecha = valor instanceof Date ? valor : typeof valor === 'string' && valor.trim() ? new Date(valor.trim()) : null;
  if (!fecha || Number.isNaN(fecha.getTime())) return null;
  const iso = fecha.toISOString();
  // Medianoche UTC exacta es un día suelto (así lo mandaba la web): vale el día escrito.
  if (iso.endsWith('T00:00:00.000Z')) return iso.slice(0, 10);
  return diaEnMexico.format(fecha);
}

/** Convierte lo que llegue al mediodía de México de ese día, o `null`. */
export function fechaDePrestamo(valor: unknown): Date | null {
  const dia = diaDePrestamo(valor);
  return dia ? new Date(`${dia}${MEDIODIA_LOCAL}`) : null;
}

export type PlazoDePrestamo = { startDate: Date; expectedReturnDate: Date; reason: string };

/** Valida motivo y fechas de la solicitud; lanza 400 con la frase que la persona puede corregir. */
export function plazoDePrestamo(datos: {
  reason?: unknown;
  startDate?: unknown;
  expectedReturnDate?: unknown;
}): PlazoDePrestamo {
  const reason = typeof datos.reason === 'string' ? datos.reason.trim() : '';
  if (!reason) throw new BadRequestException('Cuenta para qué necesitas la herramienta');
  const startDate = fechaDePrestamo(datos.startDate);
  if (!startDate) throw new BadRequestException('Indica desde qué día necesitas la herramienta');
  const expectedReturnDate = fechaDePrestamo(datos.expectedReturnDate);
  if (!expectedReturnDate) throw new BadRequestException('Indica qué día la devuelves');
  // El mismo día sí vale: lo que se usa en una actividad de un día se regresa ese día.
  if (expectedReturnDate.getTime() < startDate.getTime()) {
    throw new BadRequestException('El día de devolución no puede ser antes del día en que la recoges');
  }
  return { startDate, expectedReturnDate, reason };
}

/** Nuevo día de devolución de una prórroga, ya a mediodía de México. */
export function nuevaDevolucion(valor: unknown): Date {
  const fecha = fechaDePrestamo(valor);
  if (!fecha) throw new BadRequestException('Indica hasta qué día necesitas la herramienta');
  return fecha;
}

/** Vencido es que el día pactado ya pasó: durante todo ese día el préstamo sigue en plazo. */
export function prestamoVencido(devolucion: unknown, ahora: Date = new Date()): boolean {
  const dia = diaDePrestamo(devolucion);
  return dia !== null && dia < diaEnMexico.format(ahora);
}

/** Días completos de atraso de un préstamo: el día pactado todavía cuenta como a tiempo. */
export function diasTarde(devolucion: unknown, hoy: string): number {
  const dia = diaDePrestamo(devolucion);
  if (!dia || dia >= hoy) return 0;
  return Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${dia}T00:00:00Z`)) / 86_400_000);
}

/** «24 nov»: el día pactado como se le dice a la persona. Vacío si no hay fecha. */
export function textoDiaDePrestamo(valor: unknown): string {
  const dia = diaDePrestamo(valor);
  if (!dia) return '';
  return new Date(`${dia}T12:00:00.000Z`)
    .toLocaleDateString('es-MX', { timeZone: 'UTC', day: 'numeric', month: 'short' })
    .replace('.', '');
}

/** Primer instante de hoy en México: sirve para no repetir el aviso del día. */
export function inicioDeHoyEnMexico(ahora: Date = new Date()): Date {
  return new Date(`${diaEnMexico.format(ahora)}T00:00:00-06:00`);
}
