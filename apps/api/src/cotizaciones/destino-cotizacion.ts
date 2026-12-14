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

/**
 * La lista de Cotizaciones: solo las que no se han mandado a ningún lado. Las que dieron origen a un proyecto también
 * cuentan como mandadas aunque aún no lleven destino (el alta de proyecto desde la cotización no lo escribe).
 */
export const SOLO_SIN_DESTINO = {
  destino: null,
  proyectos: { none: { deletedAt: null } },
} as const;
