import 'reflect-metadata';
import { EXCEPTION_FILTERS_METADATA } from '@nestjs/common/constants';
import { ActivitiesController } from '../../activities/activities.controller';
import { CotizacionesController } from '../../cotizaciones/cotizaciones.controller';
import { ProyectosProfesionalController } from '../../projects/proyectos-profesional.controller';
import { VehiclesController } from '../../vehicles/vehicles.controller';
import { FiltroEdicionSimultanea } from './filtro-edicion-simultanea';

/**
 * El 409 de edición simultánea solo llega completo al cliente si la ruta lleva `FiltroEdicionSimultanea` (el filtro
 * global se come `actual`). Si alguien quita el decorador o cambia el nombre de la ruta, esto lo avisa.
 */
const RUTAS: Array<[string, Function, string]> = [
  ['PATCH /activities/:id', ActivitiesController, 'update'],
  ['PATCH /proyectos/:id', ProyectosProfesionalController, 'actualizar'],
  ['PUT /cotizaciones/:id', CotizacionesController, 'update'],
  ['PATCH /vehicles/inventory/:id', VehiclesController, 'updateInventory'],
];

describe('edición simultánea · las cuatro rutas de edición llevan su filtro', () => {
  it.each(RUTAS)('%s', (_ruta, controlador, metodo) => {
    const manejador = controlador.prototype[metodo];
    expect(typeof manejador).toBe('function');
    const filtros: unknown[] = Reflect.getMetadata(EXCEPTION_FILTERS_METADATA, manejador) ?? [];
    expect(filtros).toContain(FiltroEdicionSimultanea);
  });
});
