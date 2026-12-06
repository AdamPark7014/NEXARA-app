import 'reflect-metadata';
import { GLOBAL_MODULE_METADATA, OPTIONAL_DEPS_METADATA, PARAMTYPES_METADATA } from '@nestjs/common/constants';
import { ActivitiesService } from '../../activities/activities.service';
import { CotizacionesService } from '../../cotizaciones/cotizaciones.service';
import { ProyectosProfesionalService } from '../../projects/proyectos-profesional.service';
import { VehiclesService } from '../../vehicles/vehicles.service';
import { ExpedienteService } from '../expediente/expediente.service';
import { ReglasNuevasModule, ReglasNuevasService } from '../reglas-nuevas/reglas-nuevas.service';

/**
 * El cableado de Nest, sin armar toda la API: los cuatro servicios piden la regla `edicion_simultanea` (y el
 * expediente) con `@Optional()`. Si una importación circular dejara el tipo vacío, Nest no avisaría y `versionEsperada`
 * quedaría ignorada en producción sin que ninguna otra prueba lo note. Que Nest resuelva todo el grafo lo cubre
 * `arranque-di.spec.ts`.
 */
const SERVICIOS: Array<[string, Function]> = [
  ['actividades', ActivitiesService],
  ['proyectos', ProyectosProfesionalService],
  ['cotizaciones', CotizacionesService],
  ['vehículos', VehiclesService],
];

describe('edición simultánea · cableado de los cuatro servicios', () => {
  it.each(SERVICIOS)('%s pide ReglasNuevasService y ExpedienteService como opcionales', (_nombre, Servicio) => {
    const tipos: unknown[] = Reflect.getMetadata(PARAMTYPES_METADATA, Servicio) ?? [];
    const opcionales: number[] = Reflect.getMetadata(OPTIONAL_DEPS_METADATA, Servicio) ?? [];
    for (const Dependencia of [ReglasNuevasService, ExpedienteService]) {
      const indice = tipos.indexOf(Dependencia);
      expect([Dependencia.name, indice >= 0]).toEqual([Dependencia.name, true]);
      expect([Dependencia.name, opcionales.includes(indice)]).toEqual([Dependencia.name, true]);
    }
  });

  it('la regla se pidió al final de cada constructor: después de ella solo van dependencias opcionales nuevas', () => {
    // Nada de lo que ya existía cambia de lugar. Vehículos pide después, también opcional, quién firma
    // (`ReglasAprobacionService`, 06-12-2026).
    for (const [, Servicio] of SERVICIOS) {
      const tipos: unknown[] = Reflect.getMetadata(PARAMTYPES_METADATA, Servicio) ?? [];
      const opcionales: number[] = Reflect.getMetadata(OPTIONAL_DEPS_METADATA, Servicio) ?? [];
      const indice = tipos.indexOf(ReglasNuevasService);
      expect(indice).toBeGreaterThanOrEqual(0);
      for (let i = indice + 1; i < tipos.length; i++) expect([Servicio.name, i, opcionales.includes(i)]).toEqual([Servicio.name, i, true]);
    }
  });

  it('ReglasNuevasModule es global: ningún módulo tiene que importarlo', () => {
    expect(Reflect.getMetadata(GLOBAL_MODULE_METADATA, ReglasNuevasModule)).toBe(true);
  });
});
