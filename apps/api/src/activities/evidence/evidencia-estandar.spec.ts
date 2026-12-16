import { camposEstandar, TRAMO_MAX_FABRICA_M } from './evidencia-estandar.js';
import { EvidenciaEstandarService } from './evidencia-estandar.service.js';
import { MAX_CAMPOS } from './evidence-fields.helpers.js';
import { CATALOGO_PARAMETROS } from '../../parametros/catalogo.js';

/**
 * «Evidencia antes y después por cámara; cable y tubería por tramo de máximo 30 m; también NVR y racks»
 * (Adam, lista de verificación del 14-12-2026, punto 3.8).
 */
describe('evidencia estándar por cantidades', () => {
  it('cada cámara lleva su antes y su después', () => {
    const r = camposEstandar({ camaras: 3 });
    expect(r.campos.map((c) => c.nombre)).toEqual(['Cámara 1', 'Cámara 2', 'Cámara 3']);
    expect(r.campos.every((c) => c.momentos.join() === 'ANTES,DESPUES')).toBe(true);
  });

  it('el cable se parte en tramos de máximo 30 m, con sus metros', () => {
    const r = camposEstandar({ cableM: 70 });
    expect(r.campos.map((c) => c.nombre)).toEqual([
      'Cable · tramo 1 (0 a 30 m)',
      'Cable · tramo 2 (30 a 60 m)',
      'Cable · tramo 3 (60 a 70 m)',
    ]);
    expect(r.campos[0].momentos).toEqual(['ANTES', 'DESPUES']);
  });

  it('la tubería igual, y un tramo corto es un solo tramo', () => {
    expect(camposEstandar({ tuberiaM: 12 }).campos.map((c) => c.nombre)).toEqual(['Tubería · tramo 1 (0 a 12 m)']);
    expect(camposEstandar({ tuberiaM: 30 }).campos).toHaveLength(1);
    expect(camposEstandar({ tuberiaM: 31 }).campos).toHaveLength(2);
  });

  it('NVR y racks también, uno por pieza', () => {
    const r = camposEstandar({ nvr: 1, racks: 2 });
    expect(r.campos.map((c) => c.nombre)).toEqual(['NVR 1', 'Rack 1', 'Rack 2']);
  });

  it('el orden es el del trabajo: tubería, cable, cámaras, NVR y racks', () => {
    const r = camposEstandar({ camaras: 1, cableM: 10, tuberiaM: 10, nvr: 1, racks: 1 });
    expect(r.campos.map((c) => c.nombre.split(' ')[0])).toEqual(['Tubería', 'Cable', 'Cámara', 'NVR', 'Rack']);
  });

  it('el tramo máximo se puede cambiar, entre 5 y 100 m; fuera de eso rige el de fábrica', () => {
    expect(TRAMO_MAX_FABRICA_M).toBe(30);
    expect(camposEstandar({ cableM: 60 }, { tramoMaxM: 20 }).campos).toHaveLength(3);
    expect(camposEstandar({ cableM: 60 }, { tramoMaxM: 0 }).campos).toHaveLength(2);
    expect(camposEstandar({ cableM: 60 }, { tramoMaxM: 900 }).campos).toHaveLength(2);
  });

  it('cantidades vacías, negativas o que no son números no generan nada', () => {
    expect(camposEstandar({}).campos).toEqual([]);
    expect(camposEstandar({ camaras: -2, cableM: 'x' as unknown as number, nvr: 0 }).campos).toEqual([]);
  });

  it('si no cabe en una actividad lo dice: cuántos puntos pide y cuántos caben, sin recortar a escondidas', () => {
    const r = camposEstandar({ camaras: 45 });
    expect(r.total).toBe(45);
    expect(r.tope).toBe(MAX_CAMPOS);
    expect(r.cabe).toBe(false);
    expect(r.campos).toHaveLength(MAX_CAMPOS);
    expect(r.aviso).toMatch(/45 puntos.*caben 40.*divide/i);
  });

  it('cuando cabe no hay aviso', () => {
    const r = camposEstandar({ camaras: 10, cableM: 40 });
    expect(r).toMatchObject({ total: 12, cabe: true, aviso: null });
  });
});

describe('el tramo máximo es una regla de la empresa', () => {
  it('está en Parámetros › Evidencias, activo, con 30 m de fábrica', () => {
    const p = CATALOGO_PARAMETROS.find((x) => x.clave === 'evidencias.tramo_max_m');
    expect(p).toMatchObject({ activo: true, grupo: 'Evidencias', tipo: 'entero', porOmision: 30, min: 5, max: 100 });
  });

  it('la propuesta usa el tramo de la empresa', async () => {
    const parametros = { numero: jest.fn().mockResolvedValue(20) };
    const service = new EvidenciaEstandarService(parametros as any);
    const r = await service.proponer({ cableM: 60 }, 7);
    expect(parametros.numero).toHaveBeenCalledWith('evidencias.tramo_max_m', 7);
    expect(r.tramoMaxM).toBe(20);
    expect(r.campos).toHaveLength(3);
  });

  it('sin Parámetros, o si falla, rigen los 30 m de fábrica', async () => {
    const falla = new EvidenciaEstandarService({ numero: jest.fn().mockRejectedValue(new Error('x')) } as any);
    expect((await falla.proponer({ cableM: 60 }, 7)).tramoMaxM).toBe(30);
    const sin = new EvidenciaEstandarService();
    expect((await sin.proponer({ cableM: 60 }, 7)).campos).toHaveLength(2);
  });
});
