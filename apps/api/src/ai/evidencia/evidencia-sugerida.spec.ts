import { descripcionCorta, evidenciaPorRegla, limpiarEvidencia } from './evidencia-sugerida';

describe('evidencia a la medida', () => {
  it('quita nombres genéricos, entrada/salida y momentos inválidos', () => {
    const r = limpiarEvidencia({
      suficiente: true,
      faltan: [],
      campos: [
        { nombre: 'Evidencia 1', momentos: ['ANTES'], notas: '' },
        { nombre: 'Foto de entrada al sitio', momentos: ['ANTES'], notas: '' },
        { nombre: 'Inicio del curso', momentos: ['ANTES', 'X' as never], notas: 'Sala con asistentes' },
        { nombre: 'Primeras 2 horas del curso', momentos: ['EN_PROGRESO'], notas: '' },
        { nombre: 'Sin momentos', momentos: [], notas: '' },
      ],
      archivo: null,
    });
    expect(r?.campos.map((c) => c.nombre)).toEqual(['Inicio del curso', 'Primeras 2 horas del curso']);
    expect(r?.campos[0].momentos).toEqual(['ANTES']);
    expect(r?.suficiente).toBe(true);
  });

  it('con preguntas pendientes no es suficiente', () => {
    const r = limpiarEvidencia({ suficiente: true, faltan: ['¿Cuántas horas dura?'], campos: [], archivo: null });
    expect(r?.suficiente).toBe(false);
    expect(r?.faltan).toEqual(['¿Cuántas horas dura?']);
  });

  it('descripción corta', () => {
    expect(descripcionCorta('curso')).toBe(true);
    expect(descripcionCorta('Curso de Hikvision de 5 horas en la oficina de Puebla')).toBe(false);
  });

  it('por regla: escritorio pide capturas y archivo; nunca «Evidencia 1»', () => {
    const r = evidenciaPorRegla('proyectos.planos', 'Planos: bodegas VDM', false);
    expect(r.campos.map((c) => c.nombre)).toEqual(['Inicio: bodegas VDM', 'Avance: bodegas VDM', 'Terminado: bodegas VDM']);
    expect(r.archivo).toBe('El plano o la memoria en archivo');
    const campo = evidenciaPorRegla('proyectos.instalacion', 'Instalar 4 cámaras', true);
    expect(campo.suficiente).toBe(false);
    expect(campo.campos[0].momentos).toEqual(['ANTES', 'EN_PROGRESO', 'DESPUES']);
  });
});
