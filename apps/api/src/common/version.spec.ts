import { versionActual } from './version';

const COMMIT = '5694cfcdf0a1b2c3d4e5f60718293a4b5c6d7e8f';

describe('versionActual', () => {
  it('con el commit y la hora de construcción devuelve el corto de 8 y la fecha', () => {
    const v = versionActual({ GIT_SHA: COMMIT, BUILD_TIME: '2026-11-28T18:05:00Z' });
    expect(v.sha).toBe(COMMIT);
    expect(v.corto).toBe('5694cfcd');
    expect(v.construidoAt).toBe('2026-11-28T18:05:00Z');
    expect(Number.isNaN(Date.parse(v.arranqueAt))).toBe(false);
  });

  it('sin variables es «desarrollo» y sin fecha', () => {
    expect(versionActual({})).toMatchObject({ sha: 'desarrollo', corto: 'desarrollo', construidoAt: null });
    expect(versionActual({ GIT_SHA: '   ' }).sha).toBe('desarrollo');
  });

  it('el valor por omisión de la imagen se queda como «desconocido»', () => {
    expect(versionActual({ GIT_SHA: 'desconocido', BUILD_TIME: 'desconocido' })).toMatchObject({
      sha: 'desconocido',
      corto: 'desconocido',
      construidoAt: null,
    });
  });

  it('una cadena que no es un commit no se enseña tal cual', () => {
    for (const raro of ['abc; rm -rf /', 'main', 'v1.5.0', '<script>', 'ABCDEF1234567', 'abc 123']) {
      expect(versionActual({ GIT_SHA: raro }).sha).toBe('desconocido');
    }
  });

  it('respeta la marca de árbol con cambios sin commitear', () => {
    const v = versionActual({ GIT_SHA: `${COMMIT}-sucio` });
    expect(v.sha).toBe(`${COMMIT}-sucio`);
    expect(v.corto).toBe('5694cfcd-sucio');
  });

  it('una fecha que no es ISO en UTC no se enseña', () => {
    expect(versionActual({ GIT_SHA: COMMIT, BUILD_TIME: 'ayer' }).construidoAt).toBeNull();
    expect(versionActual({ GIT_SHA: COMMIT, BUILD_TIME: '2026-11-28 18:05' }).construidoAt).toBeNull();
  });

  it('la hora de arranque es la misma en todas las llamadas del proceso', () => {
    expect(versionActual({}).arranqueAt).toBe(versionActual({ GIT_SHA: COMMIT }).arranqueAt);
  });
});
