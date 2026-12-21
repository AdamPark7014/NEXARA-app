import { camposDeEquipo, camposDeEvidenciaPorEquipo, esPorEquipo, unirConCamposPorEquipo } from './mantenimiento-por-equipo.js';
import { tipoPorClave } from '../tipos-actividad.js';

describe('mantenimiento e inventario por equipo', () => {
  it('los dos tipos existen en Servicios, piden equipos y van a sitio', () => {
    for (const clave of ['servicios.mantenimiento', 'servicios.inventario']) {
      const t = tipoPorClave(clave)!;
      expect(t.area).toBe('servicios');
      expect(t.pide).toEqual(expect.arrayContaining(['clienteServicio', 'equipos']));
      expect(t.lugar).toBe('campo');
      expect(esPorEquipo(clave)).toBe(true);
    }
    expect(esPorEquipo('servicios.preventivo')).toBe(false);
  });

  it('cada cámara pide antes y después con lo que se revisa', () => {
    const campos = camposDeEvidenciaPorEquipo([{ nombre: 'Cámara domo', familia: 'camaras', cantidad: 3 }, { nombre: 'NVR', familia: 'grabacion', cantidad: 1 }], 'servicios.mantenimiento');
    expect(campos.map((c) => c.nombre)).toEqual(['Cámara domo 1', 'Cámara domo 2', 'Cámara domo 3', 'NVR']);
    expect(campos[0].momentos).toEqual(['ANTES', 'DESPUES']);
    expect(campos[0].notas).toContain('limpieza de lente');
    expect(campos[3].notas).toContain('discos');
  });

  it('el inventario pide la etiqueta con la serie y marca y modelo', () => {
    const [c] = camposDeEvidenciaPorEquipo([{ nombre: 'Switch', familia: 'red', cantidad: 1 }], 'servicios.inventario');
    expect(c.notas).toContain('etiqueta con la serie');
    const datos = camposDeEquipo('red', 'servicios.inventario').map((x) => x.clave);
    expect(datos.slice(0, 2)).toEqual(['marca', 'modelo']);
    expect(datos).toEqual(expect.arrayContaining(['serie', 'estado', 'diagnostico', 'trabajo']));
    expect(camposDeEquipo('red', 'servicios.preventivo').map((x) => x.clave)).not.toContain('estado');
  });

  it('con más de 40 unidades agrupa por equipo y no repite nombres', () => {
    const campos = camposDeEvidenciaPorEquipo(
      [{ nombre: 'Cámara bala', familia: 'camaras', cantidad: 60 }, { nombre: 'Cámara bala', familia: 'camaras', cantidad: 2 }, { nombre: 'UPS', familia: 'energia', cantidad: 1 }],
      'servicios.inventario',
    );
    expect(campos.map((c) => c.nombre)).toEqual(['Cámara bala (1 a 60)', 'Cámara bala (1 a 2)', 'UPS']);
  });

  it('otros tipos no generan nada', () => {
    expect(camposDeEvidenciaPorEquipo([{ nombre: 'NVR', familia: 'grabacion', cantidad: 1 }], 'servicios.correctivo')).toEqual([]);
  });
});

describe('unirConCamposPorEquipo', () => {
  it('cambia los puntos que mandó la app por los generados y deja los propios primero', () => {
    const r = unirConCamposPorEquipo(
      [
        { id: null, nombre: 'Rack general', momentos: ['DESPUES'], notas: null, orden: 0 },
        { id: null, nombre: 'Cámara domo 1', momentos: ['ANTES', 'DESPUES'], notas: null, orden: 1 },
      ],
      [{ nombre: 'Cámara domo', familia: 'camaras', cantidad: 2 }],
      'servicios.mantenimiento',
    );
    expect(r.map((c) => c.nombre)).toEqual(['Rack general', 'Cámara domo 1', 'Cámara domo 2']);
    expect(r[1].notas).toContain('enfoque');
    expect(r.map((c) => c.orden)).toEqual([0, 1, 2]);
  });

  it('en otro tipo no toca nada', () => {
    const campos = [{ nombre: 'Cámara domo 1', momentos: ['ANTES'], notas: null, orden: 0 }];
    expect(unirConCamposPorEquipo(campos, [{ nombre: 'Cámara domo', familia: 'camaras', cantidad: 1 }], 'servicios.preventivo')).toBe(campos);
  });
});
