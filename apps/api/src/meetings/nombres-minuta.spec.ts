import { mismaPersona, nombresSinSustento, quitarNombres, seDijo } from './nombres-minuta';

describe('nombres con sustento en la transcripción', () => {
  it('un nombre cuenta si se dijo, por apodo o como suena', () => {
    expect(seDijo('Christian Mora Díaz', 'gracias Chris', 'bueno, gracias Chris, ahorita lo veo')).toBe(true);
    expect(seDijo('Christian Mora Díaz', 'gracias Cristian', 'Gracias, Cristian.')).toBe(true);
  });

  it('no cuenta si las palabras no están o no lo nombran', () => {
    expect(seDijo('Christian Mora Díaz', 'gracias Christian', 'gracias, ahorita lo veo')).toBe(false);
    expect(seDijo('Christian Mora Díaz', 'yo autorizo los pagos', 'yo autorizo los pagos')).toBe(false);
    expect(seDijo('Christian Mora Díaz', '', 'lo que sea')).toBe(false);
  });

  it('reconoce el nombre corto de alguien y no lo confunde con otro', () => {
    expect(mismaPersona('Christian', 'Christian Mora Díaz')).toBe(true);
    expect(mismaPersona('Christian Soto', 'Christian Mora Díaz')).toBe(false);
  });

  it('con dos Luis, el que no estuvo no arrastra al que sí', () => {
    const personas = ['Luis Aguilar Paz', 'Luis Mora Díaz'];
    expect(nombresSinSustento('Luis revisa el rack', personas, ['Luis Aguilar Paz'])).toEqual([]);
    expect(nombresSinSustento('Luis Mora revisa el rack', personas, ['Luis Aguilar Paz'])).toEqual(['Luis Mora Díaz']);
  });

  it('quita el nombre sin tocar palabras que lo contienen', () => {
    expect(quitarNombres('Paz pidió paz y Pazos', ['Paz Ruiz Gil'], 'Grupo Tox')).toBe('Grupo Tox pidió paz y Pazos');
    expect(quitarNombres('Paz Ruiz Gil autoriza', ['Paz Ruiz Gil'], null)).toBe('Una persona del equipo autoriza');
  });
});
