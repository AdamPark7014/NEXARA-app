import {
  fotosFaltantes,
  fotosParaIa,
  lecturaGuardada,
  limpiarLecturaIa,
  MAX_FOTOS_IA,
  prerevisar,
  type HechosPrerevision,
} from './prerevision-evidencia.js';

const base = (extra: Partial<HechosPrerevision> = {}): HechosPrerevision => ({
  campos: [
    { nombre: 'Cámara 3', momentos: ['ANTES', 'DESPUES'], subidos: ['ANTES', 'DESPUES'] },
    { nombre: 'Rack', momentos: ['DESPUES'], subidos: ['DESPUES'] },
  ],
  tieneEntrada: true,
  tieneSalida: true,
  fotosLibres: 0,
  enviadaAt: new Date('2026-12-21T19:00:00Z'),
  limite: new Date('2026-12-21T23:00:00Z'),
  ...extra,
});

describe('prerevisar (revisión previa de evidencia)', () => {
  it('completa y a tiempo: «Se ve bien», con lo que sí se revisó', () => {
    const r = prerevisar(base(), null);
    expect(r.estado).toBe('bien');
    expect(r.motivos[0]).toBe('Están las 3 fotos pedidas.');
    expect(r.iaPendiente).toBe(true);
    expect(r.fuente).toBe('regla');
  });

  it('sin salida o con fotos faltantes: «Revísalo» con el motivo', () => {
    const r = prerevisar(base({ tieneSalida: false, campos: [{ nombre: 'Cámara 3', momentos: ['ANTES', 'DESPUES'], subidos: ['ANTES'] }] }), null);
    expect(r.estado).toBe('revisalo');
    expect(r.motivos).toEqual(['Falta la foto de salida.', 'Falta la foto Cámara 3 · después.']);
  });

  it('varias faltantes se resumen', () => {
    const r = prerevisar(
      base({ campos: [{ nombre: 'C1', momentos: ['ANTES', 'DESPUES'], subidos: [] }, { nombre: 'C2', momentos: ['ANTES', 'DESPUES'], subidos: [] }] }),
      null,
    );
    expect(r.motivos[0]).toMatch(/^Faltan 4 fotos: C1 · antes, C1 · después, C2 · antes…$/);
  });

  it('entregada después del límite (con 15 min de holgura) pide revisarla', () => {
    expect(prerevisar(base({ enviadaAt: new Date('2026-12-21T23:10:00Z') }), null).estado).toBe('bien');
    const tarde = prerevisar(base({ enviadaAt: new Date('2026-12-22T01:00:00Z') }), null);
    expect(tarde.estado).toBe('revisalo');
    expect(tarde.motivos[0]).toMatch(/después del límite/);
  });

  it('sin ninguna foto del trabajo', () => {
    expect(prerevisar(base({ campos: [], fotosLibres: 0 }), null).motivos).toContain('No trae fotos del trabajo.');
    expect(prerevisar(base({ campos: [], fotosLibres: 2 }), null).motivos[0]).toBe('Trae 2 fotos del trabajo.');
  });

  it('la IA solo agrega borrosa o no corresponde, y con ella se dice «se ven claras»', () => {
    const ia = limpiarLecturaIa(
      { fotos: [{ borrosa: true, noCorresponde: false, nota: '' }, { borrosa: false, noCorresponde: true, nota: 'Muestra un techo, no el rack' }, {}] },
      ['Cámara 3 · Antes', 'Rack · Después', 'Salida (al terminar)'],
    );
    const r = prerevisar(base(), ia);
    expect(r.estado).toBe('revisalo');
    expect(r.motivos).toEqual(['La foto Cámara 3 · Antes está borrosa.', 'Rack · Después: Muestra un techo, no el rack']);
    expect(r.fuente).toBe('regla+ia');
    const limpia = prerevisar(base(), limpiarLecturaIa({ fotos: [] }, ['A']));
    expect(limpia.motivos[0]).toBe('Están las 3 fotos pedidas y se ven claras.');
    expect(limpia.iaPendiente).toBe(false);
  });

  it('una foto libre nunca sale «no corresponde», y sin falla no se guarda nota', () => {
    const ia = limpiarLecturaIa(
      { fotos: [{ borrosa: false, noCorresponde: true, nota: 'Es una captura de pantalla' }, { borrosa: false, noCorresponde: false, nota: 'Se ve bien' }] },
      ['Foto del trabajo 1', 'Rack · Después'],
    );
    expect(ia.fotos.map((f) => [f.noCorresponde, f.nota])).toEqual([[false, ''], [false, '']]);
    expect(ia.v).toBe(2);
  });

  it('lo guardado raro vale como sin lectura', () => {
    expect(lecturaGuardada(null)).toBeNull();
    expect(lecturaGuardada({ fotos: 'x' })).toBeNull();
    expect(lecturaGuardada({ fotos: [{ etiqueta: 'A', borrosa: true }], at: '2026-12-21', v: 2 })?.fotos[0]).toEqual({ etiqueta: 'A', borrosa: true, noCorresponde: false, nota: '' });
    // La v1 (con la selfie de salida y sin trabajo de oficina) no cuenta: se vuelve a mirar.
    expect(lecturaGuardada({ fotos: [{ etiqueta: 'A', borrosa: true }], at: '2026-12-21' })).toBeNull();
  });

  it('a la IA van máximo 4 fotos del trabajo, nunca la selfie de salida', () => {
    const f = fotosParaIa(
      [{ nombre: 'C1', fotos: [{ momento: 'ANTES', url: '/a1' }, { momento: 'DESPUES', url: '/a2' }] }, { nombre: 'C2', fotos: [{ momento: 'ANTES', url: '/b1' }, { momento: 'DESPUES', url: '/b2' }] }],
      ['/l1'],
    );
    expect(f).toHaveLength(MAX_FOTOS_IA);
    expect(f.map((x) => x.url)).toEqual(['/a1', '/a2', '/b1', '/b2']);
    expect(fotosParaIa([], ['/l1'])).toEqual([{ etiqueta: 'Foto del trabajo 1', url: '/l1' }]);
    expect(fotosFaltantes([{ nombre: 'X', momentos: ['EN_PROGRESO'], subidos: [] }])).toEqual(['X · en progreso']);
  });
});
