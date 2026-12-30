import { areaDeQuienCotiza, areaValida, seccionDe } from './seccion-cotizacion.js';

describe('sección de una cotización', () => {
  it('sin nada escrito, no tiene destino', () => {
    expect(seccionDe({})).toBe('SIN_DESTINO');
    expect(seccionDe({ area: 'OTRA', destino: null, proyectos: [] })).toBe('SIN_DESTINO');
  });

  it('el área manda sobre el destino: la obra de David con un cliente final sigue en Proyectos', () => {
    expect(seccionDe({ destino: 'OPERATIVO' })).toBe('OPERATIVO');
    expect(seccionDe({ destino: 'OPERATIVO', area: 'PROYECTO' })).toBe('PROYECTO');
  });

  it('la que ya vive en un proyecto es de Proyectos aunque su área diga otra cosa', () => {
    expect(seccionDe({ area: 'OPERATIVO', proyectoId: 4 })).toBe('PROYECTO');
    expect(seccionDe({ area: 'SERVICIO', proyectos: [{ id: 1 }] })).toBe('PROYECTO');
  });

  it('cada puesto empieza en lo suyo; los demás, en ninguna', () => {
    expect(areaDeQuienCotiza('coord_operaciones')).toBe('PROYECTO');
    expect(areaDeQuienCotiza('administrativo')).toBe('OPERATIVO');
    expect(areaDeQuienCotiza('dir_operaciones')).toBe('SERVICIO');
    expect(areaDeQuienCotiza('ceo')).toBeNull();
    expect(areaDeQuienCotiza(null)).toBeNull();
    expect(areaValida('servicio')).toBe('SERVICIO');
  });
});
