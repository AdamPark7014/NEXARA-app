import {
  SISTEMAS,
  esOtroSistema,
  leerSistema,
  nombreOtroSistema,
  sistemaVisible,
  validarNombreOtroSistema,
} from './sistemas-actividad.js';

describe('«Sistema» de la actividad (Adam, 20-12-2026)', () => {
  it('el catálogo trae los ocho sistemas', () => {
    expect(SISTEMAS).toEqual([
      'Cámaras (CCTV)',
      'Control de acceso',
      'Red y cableado',
      'Alarma e intrusión',
      'Detección de incendio',
      'Videoportero e interfon',
      'Audio y voceo',
      'Energía y UPS',
    ]);
  });

  it('vacío o sin decir no es error: no se guarda nada', () => {
    expect(leerSistema(undefined)).toEqual({ ok: true, valor: null });
    expect(leerSistema(null)).toEqual({ ok: true, valor: null });
    expect(leerSistema('   ')).toEqual({ ok: true, valor: null });
  });

  it('uno del catálogo se guarda con su nombre oficial, sin importar acentos ni mayúsculas', () => {
    for (const s of SISTEMAS) expect(leerSistema(s)).toEqual({ ok: true, valor: s });
    expect(leerSistema('camaras (cctv)')).toEqual({ ok: true, valor: 'Cámaras (CCTV)' });
    expect(leerSistema('  ENERGIA Y UPS ')).toEqual({ ok: true, valor: 'Energía y UPS' });
    expect(leerSistema('CCTV')).toEqual({ ok: true, valor: 'Cámaras (CCTV)' });
    expect(leerSistema('Otro: control de acceso')).toEqual({ ok: true, valor: 'Control de acceso' });
  });

  it('«Otro: texto» guarda el texto limpio, de 3 a 60 caracteres', () => {
    expect(leerSistema('Otro: Cercas   eléctricas ')).toEqual({ ok: true, valor: 'Otro: Cercas eléctricas' });
    expect(leerSistema('otro:Pantallas LED')).toEqual({ ok: true, valor: 'Otro: Pantallas LED' });
    expect(leerSistema('Otro: ab')).toEqual({ ok: false, error: 'Escribe al menos 3 caracteres del sistema' });
    expect(leerSistema(`Otro: ${'x'.repeat(61)}`)).toEqual({ ok: false, error: 'El sistema no puede pasar de 60 caracteres' });
    expect(leerSistema(`Otro: ${'x'.repeat(60)}`).ok).toBe(true);
  });

  it('«Otro» a secas pide el texto', () => {
    expect(leerSistema('Otro')).toMatchObject({ ok: false });
    expect(leerSistema('Otro…')).toMatchObject({ ok: false });
    expect(leerSistema('Otro:')).toMatchObject({ ok: false });
  });

  it('un texto suelto que no es del catálogo queda como «Otro»; lo que no es texto, no', () => {
    expect(leerSistema('Cercas eléctricas')).toEqual({ ok: true, valor: 'Otro: Cercas eléctricas' });
    expect(leerSistema(42)).toEqual({ ok: false, error: 'El sistema debe ser texto' });
  });

  it('lo normalizado cabe en la columna (80)', () => {
    const r = leerSistema(`Otro: ${'y'.repeat(60)}`);
    expect(r.ok && r.valor!.length).toBeLessThanOrEqual(80);
  });

  it('para mostrarlo se quita el «Otro:»', () => {
    expect(sistemaVisible('Otro: Cercas eléctricas')).toBe('Cercas eléctricas');
    expect(sistemaVisible('Control de acceso')).toBe('Control de acceso');
    expect(sistemaVisible(null)).toBe('');
    expect(nombreOtroSistema('Otro: Audio')).toBe('Audio');
    expect(esOtroSistema('Otro: x')).toBe(true);
    expect(esOtroSistema('Red y cableado')).toBe(false);
    expect(validarNombreOtroSistema('Cercas')).toBeNull();
  });
});
