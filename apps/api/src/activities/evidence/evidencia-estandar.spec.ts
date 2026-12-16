import { camposEstandar, TRAMO_MAX_FABRICA_M } from './evidencia-estandar.js';
import { EvidenciaEstandarService } from './evidencia-estandar.service.js';
import { MAX_CAMPOS } from './evidence-fields.helpers.js';
import { CATALOGO_PARAMETROS } from '../../parametros/catalogo.js';
import { camposDeElementos } from '../../ai/asistente/elementos.js';

/**
 * «Evidencia antes y después por cámara; cable y tubería por tramo de máximo 30 m; también NVR y racks»
 * (Adam, lista de verificación del 14-12-2026, punto 3.8).
 */
describe('evidencia estándar por cantidades', () => {
  const nombres = (r: { campos: { nombre: string }[] }) => r.campos.map((c) => c.nombre);
  /** Lo que el estándar agrega al final de una instalación (igual que en «Asignar con IA»). */
  const sinCierre = (r: { campos: { nombre: string }[] }) => nombres(r).filter((n) => n !== 'Pruebas y entrega' && n !== 'Grabador (NVR)');

  it('cada cámara lleva su antes, su durante y su después, como en «Asignar con IA»', () => {
    const r = camposEstandar({ camaras: 3 });
    expect(sinCierre(r)).toEqual(['Cámara 1', 'Cámara 2', 'Cámara 3']);
    expect(r.campos.slice(0, 3).every((c) => c.momentos.join() === 'ANTES,EN_PROGRESO,DESPUES')).toBe(true);
    expect(r.campos[0].notas).toMatch(/punto de montaje/i);
  });

  it('es el mismo estándar que arma «Asignar con IA» para una instalación con esas cantidades', () => {
    const porCantidades = camposEstandar({ camaras: 2, cableM: 70, tuberiaM: 40, nvr: 1, racks: 1 }).campos;
    const porIa = camposDeElementos(
      {
        elementos: [
          { nombre: 'Tubería', cantidad: 40, unidad: 'm' },
          { nombre: 'Cable', cantidad: 70, unidad: 'm' },
          { nombre: 'Cámara', cantidad: 2 },
          { nombre: 'NVR', cantidad: 1 },
          { nombre: 'Rack', cantidad: 1 },
        ],
      },
      'proyecto',
      null,
    );
    expect(porCantidades).toEqual(porIa);
  });

  it('el cable se parte en tramos de máximo 30 m, con sus metros', () => {
    const r = camposEstandar({ cableM: 70 });
    expect(sinCierre(r)).toEqual(['Cable · tramo 1 (0 a 30 m)', 'Cable · tramo 2 (30 a 60 m)', 'Cable · tramo 3 (60 a 70 m)']);
    expect(r.campos[0].notas).toMatch(/Antes:.*Después:/);
  });

  it('la tubería igual, y un tramo corto es un solo tramo', () => {
    expect(sinCierre(camposEstandar({ tuberiaM: 12 }))).toEqual(['Tubería · tramo 1 (0 a 12 m)']);
    expect(sinCierre(camposEstandar({ tuberiaM: 30 }))).toHaveLength(1);
    expect(sinCierre(camposEstandar({ tuberiaM: 31 }))).toHaveLength(2);
  });

  it('NVR y racks también, uno por pieza', () => {
    expect(sinCierre(camposEstandar({ nvr: 1, racks: 2 }))).toEqual(['NVR', 'Rack 1', 'Rack 2']);
  });

  it('el orden es el del trabajo: tubería, cable, cámaras, NVR y racks, y al final pruebas y entrega', () => {
    const r = camposEstandar({ camaras: 1, cableM: 10, tuberiaM: 10, nvr: 1, racks: 1 });
    expect(nombres(r).map((n) => n.split(' ')[0])).toEqual(['Tubería', 'Cable', 'Cámara', 'NVR', 'Rack', 'Pruebas']);
  });

  it('el tramo máximo se puede cambiar, entre 5 y 100 m; fuera de eso rige el de fábrica', () => {
    expect(TRAMO_MAX_FABRICA_M).toBe(30);
    expect(sinCierre(camposEstandar({ cableM: 60 }, { tramoMaxM: 20 }))).toHaveLength(3);
    expect(sinCierre(camposEstandar({ cableM: 60 }, { tramoMaxM: 0 }))).toHaveLength(2);
    expect(sinCierre(camposEstandar({ cableM: 60 }, { tramoMaxM: 900 }))).toHaveLength(2);
  });

  it('cantidades vacías, negativas o que no son números no generan nada', () => {
    expect(camposEstandar({}).campos).toEqual([]);
    expect(camposEstandar({ camaras: -2, cableM: 'x' as unknown as number, nvr: 0 }).campos).toEqual([]);
  });

  it('si no cabe en una actividad lo dice: cuántos puntos pide y cuántos caben, sin recortar a escondidas', () => {
    const r = camposEstandar({ camaras: 45 });
    expect(r.total).toBeGreaterThanOrEqual(45);
    expect(r.tope).toBe(MAX_CAMPOS);
    expect(r.cabe).toBe(false);
    expect(r.campos.length).toBeLessThanOrEqual(MAX_CAMPOS);
    expect(r.aviso).toMatch(/4\d puntos.*caben 40.*divide/i);
  });

  it('cuando cabe no hay aviso', () => {
    const r = camposEstandar({ camaras: 10, cableM: 40 });
    expect(r).toMatchObject({ cabe: true, aviso: null });
    expect(r.total).toBe(r.campos.length);
  });
});

describe('los momentos son los del tipo de actividad', () => {
  it('en un mantenimiento se pide antes y después, sin cierre de instalación', () => {
    const r = camposEstandar({ cableM: 20, camaras: 1 }, { tipo: 'tarea', subtipo: 'Mantenimiento preventivo' });
    expect(r.campos.map((c) => c.nombre)).toEqual(['Cable · tramo 1 (0 a 20 m)', 'Cámara']);
    expect(r.campos.every((c) => c.momentos.join() === 'ANTES,DESPUES')).toBe(true);
  });

  it('un tipo que no documenta equipos (administrativa, junta) se toma como instalación: se pidieron cantidades', () => {
    const r = camposEstandar({ camaras: 1 }, { tipo: 'comercial' });
    expect(r.campos[0]).toMatchObject({ nombre: 'Cámara', momentos: ['ANTES', 'EN_PROGRESO', 'DESPUES'] });
  });

  it('el servicio pasa el tipo y el subtipo que manda la pantalla', async () => {
    const service = new EvidenciaEstandarService();
    const r = await service.proponer({ camaras: 1, tipo: 'servicio', subtipo: 'CORRECTIVO' }, 7);
    expect(r.campos).toEqual([expect.objectContaining({ nombre: 'Cámara', momentos: ['ANTES', 'DESPUES'] })]);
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
    expect(r.campos.filter((c) => /tramo/.test(c.nombre))).toHaveLength(3);
  });

  it('sin Parámetros, o si falla, rigen los 30 m de fábrica', async () => {
    const falla = new EvidenciaEstandarService({ numero: jest.fn().mockRejectedValue(new Error('x')) } as any);
    expect((await falla.proponer({ cableM: 60 }, 7)).tramoMaxM).toBe(30);
    const sin = new EvidenciaEstandarService();
    expect((await sin.proponer({ cableM: 60 }, 7)).campos.filter((c) => /tramo/.test(c.nombre))).toHaveLength(2);
  });
});
