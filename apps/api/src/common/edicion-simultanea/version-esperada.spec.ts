import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateActivityDto } from '../../activities/dto/update-activity.dto';
import { UpdateCotizacionDto } from '../../cotizaciones/dto/update-cotizacion.dto';
import { ActualizarProyectoProfesionalDto } from '../../projects/dto/proyecto-profesional.dto';

/**
 * El `ValidationPipe` global corre con `whitelist` y `forbidNonWhitelisted` y con conversión implícita
 * (`main.ts`): un campo sin decoradores se rechaza con 400. `versionEsperada` tiene que pasar en las tres ediciones
 * que llevan DTO (el vehículo recibe el cuerpo sin DTO y lo separa en el servicio), y solo si es una fecha.
 */
const OPCIONES = { whitelist: true, forbidNonWhitelisted: true } as const;

function erroresDe<T extends object>(cls: new () => T, cuerpo: Record<string, unknown>) {
  const instancia = plainToInstance(cls, cuerpo, { enableImplicitConversion: true });
  return validateSync(instancia as object, OPCIONES).flatMap((e) => Object.values(e.constraints ?? {}));
}

const DTOS: Array<[string, new () => object, Record<string, unknown>]> = [
  ['actividad', UpdateActivityDto, { titulo: 'Cotizar' }],
  ['proyecto', ActualizarProyectoProfesionalDto, { title: 'Proyecto Norte' }],
  ['cotización', UpdateCotizacionDto, { clientName: 'Toks' }],
];

describe.each(DTOS)('versionEsperada en la edición de %s', (_nombre, Dto, cuerpoBase) => {
  it('es opcional: sin el campo (apps viejas) el cuerpo pasa igual que hoy', () => {
    expect(erroresDe(Dto, cuerpoBase)).toEqual([]);
  });

  it('acepta el updatedAt tal como sale de la API', () => {
    expect(erroresDe(Dto, { ...cuerpoBase, versionEsperada: '2026-11-29T10:05:00.250Z' })).toEqual([]);
    expect(erroresDe(Dto, { ...cuerpoBase, versionEsperada: '2026-11-29T04:05:00-06:00' })).toEqual([]);
  });

  it('acepta null (una pantalla que aún no conoce la versión)', () => {
    expect(erroresDe(Dto, { ...cuerpoBase, versionEsperada: null })).toEqual([]);
  });

  it('rechaza lo que no es una fecha', () => {
    for (const basura of ['ayer', 'x'.repeat(41), '2026-11-29T10:05:00.250Z'.repeat(3)]) {
      expect(erroresDe(Dto, { ...cuerpoBase, versionEsperada: basura }).length).toBeGreaterThan(0);
    }
    expect(erroresDe(Dto, { ...cuerpoBase, versionEsperada: 'ayer' })).toContain('La versión del registro no es una fecha válida.');
  });

  it('no abre la puerta a otros campos', () => {
    expect(erroresDe(Dto, { ...cuerpoBase, versionEsperada: '2026-11-29T10:05:00.250Z', otroCampo: 1 }).length).toBeGreaterThan(0);
  });
});
