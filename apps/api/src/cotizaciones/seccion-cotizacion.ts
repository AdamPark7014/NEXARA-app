/**
 * De qué sección es cada cotización (Adam, 30-12-2026): «en cada destino deben venir las propias y en el módulo de puras
 * cotizaciones es de todas, divididas».
 *
 * El área se puede decir antes de tener a dónde mandarla: David cotiza obra desde el primer borrador, cuando el proyecto
 * todavía no existe. Por eso va aparte de `destino`, que sí exige un proyecto o un cliente. Módulo puro.
 */
import { DESTINOS_COTIZACION, type DestinoCotizacion } from './destino-cotizacion.js';

export type SeccionCotizacion = DestinoCotizacion | 'SIN_DESTINO';

export function areaValida(valor: unknown): DestinoCotizacion | null {
  const v = String(valor ?? '').trim().toUpperCase() as DestinoCotizacion;
  return DESTINOS_COTIZACION.includes(v) ? v : null;
}

/**
 * Con qué área nace según quien la hace: «normalmente Daniela lleva suministros y David proyectos… y Luis servicios». Va por
 * puesto, no por nombre; se cambia en cada cotización. Los demás puestos la dicen ellos.
 */
const AREA_POR_PUESTO: Readonly<Record<string, DestinoCotizacion>> = {
  coord_operaciones: 'PROYECTO',
  administrativo: 'OPERATIVO',
  dir_operaciones: 'SERVICIO',
};

export function areaDeQuienCotiza(roleKey: string | null | undefined): DestinoCotizacion | null {
  return AREA_POR_PUESTO[String(roleKey ?? '').trim().toLowerCase()] ?? null;
}

type ParaSeccion = { area?: unknown; destino?: unknown; proyectoId?: number | null; proyectos?: ReadonlyArray<unknown> | null };

/** Ya vive en un proyecto: es de Proyectos, diga lo que diga su área. */
export function yaEsDeUnProyecto(c: ParaSeccion): boolean {
  return Boolean(c.proyectoId || c.proyectos?.length);
}

/** El proyecto manda; si no, lo que se dijo a mano o por su autor; si no, a dónde se mandó. */
export function seccionDe(c: ParaSeccion): SeccionCotizacion {
  return yaEsDeUnProyecto(c) ? 'PROYECTO' : (areaValida(c.area) ?? areaValida(c.destino) ?? 'SIN_DESTINO');
}
