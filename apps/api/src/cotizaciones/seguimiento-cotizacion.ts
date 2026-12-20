/**
 * Seguimiento de cotizaciones (Adam, 01-11-2026, Programa Velocidad Core): «que se lleve un estatus,
 * que esté preguntándole a la persona que hizo la cotización, le lleguen notificaciones».
 *
 * Medido: 56 de 56 en borrador y ningún envío desde el sistema, porque el PDF sale por WhatsApp o por
 * fuera. Sin saber que salió, nada de lo demás arranca.
 *
 * Módulo puro (sin Nest ni Prisma).
 */

/** Cómo se puede marcar que salió, sin pasar por el correo del sistema. */
export const MEDIOS_ENVIO = ['WHATSAPP', 'CORREO_EXTERNO', 'EN_PERSONA', 'OTRO'] as const;
export type MedioEnvio = (typeof MEDIOS_ENVIO)[number];

/** Días desde que salió en que se pregunta si ya hubo respuesta. */
export const DIAS_SEGUIMIENTO = [3, 7];
/** Horas de borrador antes de preguntar si ya la mandó. */
export const HORAS_BORRADOR = 48;

/** Lo menos que una empresa puede elegir para el aviso del borrador: la consulta del cron parte de aquí. */
export const HORAS_BORRADOR_MINIMO = 12;

/** Lo que cada empresa puede mover en Parámetros › Cotizaciones. */
export type ReglasSeguimiento = { horasBorrador: number; diasSeguimiento: number[] };
export const SEGUIMIENTO_FABRICA: ReglasSeguimiento = { horasBorrador: HORAS_BORRADOR, diasSeguimiento: DIAS_SEGUIMIENTO };

const acotar = (valor: unknown, min: number, max: number, porOmision: number) => {
  const n = Number(valor);
  return valor == null || !Number.isFinite(n) ? porOmision : Math.min(max, Math.max(min, Math.round(n)));
};

/** De lo guardado a reglas que sirven: acota cada una y el segundo seguimiento siempre va después del primero. */
export function reglasSeguimientoDesde(
  crudas?: { borradorAvisoH?: number | null; seguimiento1Dias?: number | null; seguimiento2Dias?: number | null } | null,
): ReglasSeguimiento {
  const primero = acotar(crudas?.seguimiento1Dias, 1, 30, DIAS_SEGUIMIENTO[0]!);
  const segundo = Math.max(primero + 1, acotar(crudas?.seguimiento2Dias, 2, 60, DIAS_SEGUIMIENTO[1]!));
  return {
    horasBorrador: acotar(crudas?.borradorAvisoH, HORAS_BORRADOR_MINIMO, 240, HORAS_BORRADOR),
    diasSeguimiento: [primero, segundo],
  };
}

const DIA_MS = 24 * 60 * 60 * 1000;

/** La etapa que toca avisar ahora, o null. Si pasaron varias, una sola: no se manda dos veces. */
export function etapaDeSeguimiento(
  p: { sentAt: Date; etapaActual: number; ahora: Date },
  reglas: ReglasSeguimiento = SEGUIMIENTO_FABRICA,
): number | null {
  const dias = (p.ahora.getTime() - p.sentAt.getTime()) / DIA_MS;
  const alcanzada = reglas.diasSeguimiento.filter((d) => dias >= d).length;
  return alcanzada > p.etapaActual ? alcanzada : null;
}

/** La hoja del cliente: la empresa o, si no hay, la persona. */
function clienteDe(c: { clientCompany?: string | null; clientName?: string | null }): string {
  return c.clientCompany?.trim() || c.clientName?.trim() || 'el cliente';
}

export function textoSeguimiento(c: {
  quoteNumber: string;
  clientCompany?: string | null;
  clientName?: string | null;
  sentAt: Date;
  ahora: Date;
}): { title: string; message: string } {
  const dias = Math.max(1, Math.floor((c.ahora.getTime() - c.sentAt.getTime()) / DIA_MS));
  return {
    title: `¿Ya hubo respuesta de ${clienteDe(c)}?`,
    message: `${c.quoteNumber} salió hace ${dias} ${dias === 1 ? 'día' : 'días'}. Dale seguimiento o márcala como aprobada o rechazada.`,
  };
}

/** Días de borrador para la segunda y última pregunta. */
export const DIAS_SEGUNDA_PREGUNTA = 7;

export function textoBorradores(n: number, segunda = false): { title: string; message: string } {
  if (segunda) {
    return {
      title: n === 1 ? 'Tu cotización lleva una semana en borrador' : `Tus ${n} cotizaciones llevan una semana en borrador`,
      message: 'Mándala al cliente o archívala si ya no va. Si ya salió, márcala con «Ya la envié».',
    };
  }
  return {
    title: n === 1 ? '¿Ya mandaste tu cotización?' : `¿Ya mandaste tus ${n} cotizaciones?`,
    message: 'Si ya salieron, márcalas con «Ya la envié» para que les demos seguimiento.',
  };
}
