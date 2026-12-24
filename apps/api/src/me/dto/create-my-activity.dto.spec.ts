import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateMyActivityDto } from './create-my-activity.dto.js';
import { esActividadDeCotizacion } from '../../cotizaciones/actividad-de-cotizacion.js';

/** Lo que mandan Android e iOS en «Crear, iniciar y cotizar». */
const DE_LA_APP = {
  titulo: 'Cotización cámaras para bodega',
  descripcion: 'Hacer la cotización y enviársela al cliente.',
  coreKind: 'comercial',
  activityType: 'INTERNAL',
  fechaInicio: '2026-12-24T16:00:00.000Z',
};

describe('autoasignarse la actividad de una cotización', () => {
  it('no exige responsable ni creador: los pone la sesión', async () => {
    expect(await validate(plainToInstance(CreateMyActivityDto, DE_LA_APP))).toEqual([]);
  });

  it('lo demás se sigue validando', async () => {
    const errores = await validate(plainToInstance(CreateMyActivityDto, { ...DE_LA_APP, titulo: undefined }));
    expect(errores.map((e) => e.property)).toContain('titulo');
  });

  it('reconoce la actividad de una cotización y no otra', () => {
    expect(esActividadDeCotizacion(DE_LA_APP)).toBe(true);
    expect(esActividadDeCotizacion({ ...DE_LA_APP, titulo: 'Visita a cliente' })).toBe(false);
    expect(esActividadDeCotizacion({ ...DE_LA_APP, coreKind: 'tarea' })).toBe(false);
  });
});
