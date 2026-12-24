import { GRABACION_VIVA_MS, cumplidoPorActividad, duracionMin, enCurso, estadoMinuta, medioDe, type GrabacionDeFila, type LlamadaDeFila } from './tablero.js';

const AHORA = new Date('2026-12-24T16:00:00Z');
const haceMin = (n: number) => new Date(AHORA.getTime() - n * 60_000);
const grab = (over: Partial<NonNullable<GrabacionDeFila>> = {}): GrabacionDeFila => ({
  estado: 'LISTA',
  acuerdosConfirmadosAt: null,
  repartirAt: null,
  iniciadaAt: haceMin(60),
  ...over,
});
const llam = (over: Partial<NonNullable<LlamadaDeFila>> = {}): LlamadaDeFila => ({
  id: 1,
  origen: 'REUNION',
  estado: 'TERMINADA',
  contestadaAt: haceMin(40),
  terminadaAt: haceMin(6),
  ...over,
});

describe('en qué va la minuta', () => {
  it('sin grabación ni notas no hay; con notas la escribió alguien', () => {
    expect(estadoMinuta({ notas: null, grabacion: null }, null, AHORA)).toBeNull();
    expect(estadoMinuta({ notas: '  ', grabacion: null }, null, AHORA)).toBeNull();
    expect(estadoMinuta({ notas: 'Se acordó…', grabacion: null }, null, AHORA)).toBe('A_MANO');
  });

  it('grabando solo mientras llegan partes; si se cortó, falta concluir', () => {
    const g = grab({ estado: 'GRABANDO' });
    expect(estadoMinuta({ notas: null, grabacion: g }, haceMin(1), AHORA)).toBe('GRABANDO');
    expect(estadoMinuta({ notas: null, grabacion: g }, haceMin(20), AHORA)).toBe('SIN_CONCLUIR');
    const recien = grab({ estado: 'GRABANDO', iniciadaAt: new Date(AHORA.getTime() - GRABACION_VIVA_MS + 1000) });
    expect(estadoMinuta({ notas: null, grabacion: recien }, null, AHORA)).toBe('GRABANDO');
  });

  it('de escribirse a aprobada, pasando por los segundos en que se puede deshacer', () => {
    const de = (g: GrabacionDeFila) => estadoMinuta({ notas: 'x', grabacion: g }, null, AHORA);
    expect(de(grab({ estado: 'CONCLUYENDO' }))).toBe('ESCRIBIENDO');
    expect(de(grab())).toBe('POR_APROBAR');
    expect(de(grab({ repartirAt: haceMin(-0.1) }))).toBe('REPARTIENDO');
    expect(de(grab({ repartirAt: haceMin(1), acuerdosConfirmadosAt: haceMin(1) }))).toBe('APROBADA');
    expect(de(grab({ estado: 'ERROR' }))).toBe('ERROR');
  });
});

describe('por dónde fue y cuánto duró', () => {
  it('una llamada no es una junta; una junta con videollamada sí es video', () => {
    expect(medioDe({ videollamada: false, llamada: llam({ origen: 'INTERNA' }) })).toBe('LLAMADA');
    expect(medioDe({ videollamada: false, llamada: llam({ origen: 'CLIENTE' }) })).toBe('LLAMADA');
    expect(medioDe({ videollamada: true, llamada: null })).toBe('VIDEO');
    expect(medioDe({ videollamada: false, llamada: null })).toBe('PERSONA');
  });

  it('cuenta la llamada; si no hubo, lo grabado; si no se sabe, nada', () => {
    expect(duracionMin({ llamada: llam() }, 5 * 60_000)).toBe(34);
    expect(duracionMin({ llamada: null }, 5 * 60_000)).toBe(5);
    expect(duracionMin({ llamada: null }, 4000)).toBe(1);
    expect(duracionMin({ llamada: llam({ estado: 'EN_CURSO', terminadaAt: null }) }, null)).toBeNull();
  });

  it('está en curso si la llamada sigue abierta o se graba', () => {
    expect(enCurso({ llamada: llam({ estado: 'EN_CURSO' }) }, null)).toBe(true);
    expect(enCurso({ llamada: llam() }, 'POR_APROBAR')).toBe(false);
    expect(enCurso({ llamada: null }, 'GRABANDO')).toBe(true);
  });
});

it('un acuerdo abierto cuya actividad ya se terminó no sigue pendiente', () => {
  expect(cumplidoPorActividad({ estado: 'PENDIENTE', activity: { estatus: 'Finalizada' } })).toBe(true);
  expect(cumplidoPorActividad({ estado: 'PENDIENTE', activity: { estatus: 'En proceso' } })).toBe(false);
  expect(cumplidoPorActividad({ estado: 'PENDIENTE', activity: null })).toBe(false);
  expect(cumplidoPorActividad({ estado: 'CANCELADO', activity: { estatus: 'Finalizada' } })).toBe(false);
});
