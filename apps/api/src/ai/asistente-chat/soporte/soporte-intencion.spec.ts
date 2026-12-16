import { detectarReporte, detectarSugerencia, esSeguimiento, minutoDicho } from './soporte-intencion';

describe('detectarReporte', () => {
  it('reconoce los dos ejemplos de Adam', () => {
    expect(detectarReporte('Oye, registré mi entrada, pero no se vio en la plataforma')).toMatchObject({
      tema: 'asistencia',
      marca: 'entrada',
      diasAtras: 0,
    });
    expect(detectarReporte('mi app se trabó y mi evidencia no sé qué')).toMatchObject({ tema: 'evidencia' });
  });

  it.each([
    ['No me deja checar mi salida', 'asistencia', 'salida'],
    ['ayer subí las fotos de la actividad y no se guardaron', 'evidencia', null],
    ['La app me marca error al finalizar la actividad', 'actividad', null],
    ['no me aparece mi solicitud de viáticos', 'viaticos', null],
    ['se me cerró la aplicación', 'app', null],
    ['la plataforma está fallando', 'app', null],
    ['Guardé la cotización pero no se guardó', 'cotizacion', null],
  ])('«%s» es un reporte de %s', (texto, tema, marca) => {
    expect(detectarReporte(texto)).toMatchObject({ tema, marca });
  });

  it('entiende de qué día habla', () => {
    expect(detectarReporte('ayer registré mi entrada y no aparece')?.diasAtras).toBe(1);
    expect(detectarReporte('antier no se guardó mi salida')?.diasAtras).toBe(2);
  });

  it('toma la hora que dice la persona', () => {
    expect(detectarReporte('registré mi entrada a las 8:50 y no se vio')?.minutoDicho).toBe(8 * 60 + 50);
  });

  it.each([
    '¿Cómo subo evidencias?',
    '¿Quién no ha checado?',
    'Mis pendientes de hoy',
    '¿Qué pasa si no se guarda mi salida?',
    '¿Cómo pido viáticos?',
    'a qué hora entré',
    'hola',
  ])('«%s» no es un reporte', (texto) => {
    expect(detectarReporte(texto)).toBeNull();
  });
});

describe('minutoDicho', () => {
  it.each([
    ['a las 8:50', 530],
    ['como a las 9 de la mañana', 540],
    ['a las 3 de la tarde', 15 * 60],
    ['a las 7 pm', 19 * 60],
    ['fue 08:05', 485],
    ['a las 12 pm', 12 * 60],
  ])('«%s» → %d', (texto, minuto) => {
    expect(minutoDicho(texto)).toBe(minuto);
  });

  it('sin hora devuelve null', () => {
    expect(minutoDicho('en la mañana, tengo 2 fotos')).toBeNull();
  });
});

describe('detectarSugerencia', () => {
  it('el NO de Adam: quitar la geolocalización es quitar un control', () => {
    expect(detectarSugerencia('quita la geolocalización')?.control?.id).toBe('geolocalizacion');
    expect(detectarSugerencia('Sugiero que ya no pida ubicación para checar')?.control?.id).toBe('geolocalizacion');
  });

  it.each([
    ['deberían quitar las fotos de evidencia', 'evidencias'],
    ['propongo que la selfie de entrada sea opcional', 'foto-asistencia'],
    ['sería bueno que las actividades ya no se cierren solas', 'cierre-automatico'],
    ['me gustaría que eliminaran la aprobación del supervisor', 'revision'],
    ['sugiero quitar los retardos', 'asistencia'],
  ])('«%s» quiere quitar %s', (texto, id) => {
    expect(detectarSugerencia(texto)?.control?.id).toBe(id);
  });

  it('una mejora que ayuda a trabajar no toca ningún control', () => {
    expect(detectarSugerencia('Sugiero que la app muestre la ruta en camión entre un sitio y otro')).toEqual({ control: null });
    expect(detectarSugerencia('sería bueno que avisara cuando la evidencia ya se subió')).toEqual({ control: null });
    expect(detectarSugerencia('estaría bien poder dictar la hoja de servicio')).toEqual({ control: null });
  });

  it('hablar de un control sin pedir quitarlo es una mejora', () => {
    expect(detectarSugerencia('sugiero que la ubicación tarde menos en cargar')).toEqual({ control: null });
  });

  it.each(['¿Cómo subo evidencias?', 'registré mi entrada pero no se vio', 'Mis pendientes', 'gracias'])(
    '«%s» no es una sugerencia',
    (texto) => {
      expect(detectarSugerencia(texto)).toBeNull();
    },
  );
});

describe('esSeguimiento', () => {
  it.each(['sí la registré, a las 8:50', 'insisto, sí lo hice', 'fue a las 9 desde mi Samsung', 'tengo captura', 'como a las 8'])(
    '«%s» sigue un reporte anterior',
    (texto) => {
      expect(esSeguimiento(texto)).toBe(true);
    },
  );

  it.each(['gracias', 'mis pendientes de hoy', '¿cómo pido viáticos?', 'ok'])('«%s» no', (texto) => {
    expect(esSeguimiento(texto)).toBe(false);
  });
});
