/**
 * Destino de una cotización (Adam, 13-12-2026): «en cuanto una cotización se manda a algún proyecto o servicio… se
 * quita del módulo de cotizaciones. Solo es como para cotizaciones de borrador». Toda cotización termina en un
 * proyecto, un cliente de servicio o un cliente final (Operativo); mientras no, se queda en Cotizaciones.
 */

export const DESTINOS_COTIZACION = ['PROYECTO', 'SERVICIO', 'OPERATIVO'] as const;
export type DestinoCotizacion = (typeof DESTINOS_COTIZACION)[number];

export type DestinoEntrada = { destino?: unknown; proyectoId?: unknown; servicioClienteId?: unknown; clienteFinalId?: unknown };

export type DestinoLimpio =
  | { destino: null; proyectoId: null; servicioClienteId: null; clienteFinalId: null }
  | { destino: DestinoCotizacion; proyectoId: number | null; servicioClienteId: number | null; clienteFinalId: number | null };

function id(valor: unknown): number | null {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** `destino: null` la regresa a Cotizaciones (deshacer un envío equivocado). */
export function limpiarDestino(e: DestinoEntrada): { error: string } | { datos: DestinoLimpio } {
  if (e.destino === null || e.destino === '' || e.destino === 'BORRADOR') {
    return { datos: { destino: null, proyectoId: null, servicioClienteId: null, clienteFinalId: null } };
  }
  const destino = String(e.destino ?? '').toUpperCase() as DestinoCotizacion;
  if (!DESTINOS_COTIZACION.includes(destino)) return { error: 'Elige si va a un proyecto, a un cliente de servicio o a un cliente final.' };
  const proyectoId = destino === 'PROYECTO' ? id(e.proyectoId) : null;
  const servicioClienteId = destino === 'SERVICIO' ? id(e.servicioClienteId) : null;
  const clienteFinalId = destino === 'OPERATIVO' ? id(e.clienteFinalId) : null;
  if (destino === 'PROYECTO' && !proyectoId) return { error: 'Elige el proyecto.' };
  if (destino === 'SERVICIO' && !servicioClienteId) return { error: 'Elige el cliente de servicio.' };
  if (destino === 'OPERATIVO' && !clienteFinalId) return { error: 'Elige el cliente final.' };
  return { datos: { destino, proyectoId, servicioClienteId, clienteFinalId } };
}

/** Ya se dijo para qué es: un proyecto, un cliente de servicio o un cliente final. */
export function tieneDestino(c: { destino?: unknown } | null | undefined): boolean {
  return DESTINOS_COTIZACION.includes(String(c?.destino ?? '').toUpperCase() as DestinoCotizacion);
}

/** Para la pantalla: ¿le falta decir para qué es antes de poder salir? */
export function faltaDestinoPara(c: { destino?: unknown } | null | undefined, exige: boolean, dioOrigenAProyecto: boolean): boolean {
  return exige && !tieneDestino(c) && !dioOrigenAProyecto;
}

/**
 * Lo que se le dice a quien quiere mandarla al cliente o aprobarla sin destino (Adam, 13-12-2026: «tienen que a
 * fuerzas generar su flujo para cotizarlo para un proyecto o un servicio, o un cliente final»; punto 8.2).
 */
export const MENSAJE_FALTA_DESTINO =
  'Antes di para qué es: un proyecto, un cliente de servicio o un cliente final. Ábrela y usa «Mandar a…».';

/**
 * La lista de Cotizaciones: solo las que no se han mandado a ningún lado. Las que dieron origen a un proyecto también
 * cuentan como mandadas aunque aún no lleven destino (el alta de proyecto desde la cotización no lo escribe).
 */
export const SOLO_SIN_DESTINO = {
  destino: null,
  proyectos: { none: { deletedAt: null } },
} as const;

/** Lo que se necesita saber del cliente de la cotización para decidir su destino sin preguntar. */
export type ClienteDeLaCotizacion = { id: number; nombre: string; soloComercial: boolean };

/**
 * Un cliente nuevo, que solo es comercial (sin Servicios ni proyectos), no tiene a dónde elegir: su destino es él mismo
 * como cliente final. Antes la pantalla mandaba a darlo de alta en otro módulo y la cotización no podía salir (24-12-2026).
 * Con Servicios o proyectos de por medio sí hay que decir para qué es.
 */
export function vaASuClienteFinal(c: ClienteDeLaCotizacion | null | undefined): boolean {
  return c?.soloComercial === true;
}
