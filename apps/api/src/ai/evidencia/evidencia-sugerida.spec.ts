import {
  camposDeRespaldo,
  claveDeEvidencia,
  descripcionCorta,
  evidenciaPorRegla,
  limpiarEvidencia,
  olvidarEvidencias,
  recordarEvidencia,
} from './evidencia-sugerida';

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

describe('red al crear: lo que la IA ya propuso para ese texto', () => {
  const propuesta = {
    suficiente: true,
    faltan: [],
    campos: [{ nombre: 'Servidor en oficina', momentos: ['DESPUES' as const], notas: '' }],
    archivo: null,
  };
  const titulo = 'Traslado a oficina';
  const indicaciones = 'Recoger servidor y regresar a oficina nexara';

  beforeEach(() => olvidarEvidencias());

  it('el mismo texto recupera los campos aunque cambie una mayúscula o un espacio', () => {
    recordarEvidencia(claveDeEvidencia(1, 'proyectos.traslado', titulo, indicaciones), propuesta, 1_000);
    const r = camposDeRespaldo(1, { tipoClave: 'proyectos.traslado', titulo, indicaciones: ' Recoger servidor y regresar a oficina  Nexara. ' }, 2_000);
    expect(r.map((c) => c.nombre)).toEqual(['Servidor en oficina']);
  });

  it('otra empresa, otro tipo, otro texto o pasadas 6 h: nada', () => {
    recordarEvidencia(claveDeEvidencia(1, 'proyectos.traslado', titulo, indicaciones), propuesta, 1_000);
    expect(camposDeRespaldo(2, { tipoClave: 'proyectos.traslado', titulo, indicaciones }, 2_000)).toEqual([]);
    expect(camposDeRespaldo(1, { tipoClave: 'operativo.oficina', titulo, indicaciones }, 2_000)).toEqual([]);
    expect(camposDeRespaldo(1, { tipoClave: 'proyectos.traslado', titulo, indicaciones: 'Recoger dos servidores y regresar a oficina' }, 2_000)).toEqual([]);
    expect(camposDeRespaldo(1, { tipoClave: 'proyectos.traslado', titulo, indicaciones }, 1_000 + 7 * 3600_000)).toEqual([]);
  });

  it('sin descripción no busca', () => {
    expect(camposDeRespaldo(1, { tipoClave: null, titulo, indicaciones: '' })).toEqual([]);
  });
});
