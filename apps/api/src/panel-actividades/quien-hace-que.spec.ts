import { claseDe, fraseDe, panel, vertienteDe, type ActividadEnCurso } from './quien-hace-que';

const act = (x: Partial<ActividadEnCurso>): ActividadEnCurso => ({
  id: 1, titulo: 'Instalar cámaras', coreKind: 'obra', cotizacionId: null, projectId: null, proyecto: null, cliente: null, tiempoEstimadoMin: null, ...x,
});

describe('quién hace qué', () => {
  it('dice la frase como la pidió Adam', () => {
    expect(fraseDe('Daniela Pérez', act({ cotizacionId: 9, projectId: 4, proyecto: 'IPADE' }))).toBe('Daniela está haciendo una cotización del proyecto IPADE');
    expect(fraseDe('Luis', act({ cliente: 'La Comer' }))).toBe('Luis está en «Instalar cámaras» de La Comer');
  });

  it('separa vertiente y campo de administrativa', () => {
    expect(vertienteDe(act({ projectId: 3 }))).toBe('PROYECTO');
    expect(vertienteDe(act({ coreKind: 'servicio' }))).toBe('SERVICIO');
    expect(vertienteDe(act({ coreKind: 'tarea' }))).toBe('OPERATIVO');
    expect(claseDe(act({}))).toBe('campo');
    expect(claseDe(act({ coreKind: 'tarea' }))).toBe('administrativa');
  });

  it('suma el tiempo de hoy y avisa si ya se pasó del estimado con la holgura de 10 %', () => {
    const ahora = new Date('2026-12-14T18:00:00Z');
    const r = panel(
      [{ userId: 1, activityId: 1, startedAt: new Date('2026-12-14T17:00:00Z') }, { userId: 2, activityId: 99, startedAt: ahora }],
      new Map([[1, act({ tiempoEstimadoMin: 90 })]]),
      new Map([[1, 'Iván']]),
      new Map([['1:1', 45]]),
      ahora,
    );
    expect(r.enCurso).toHaveLength(1);
    expect(r.enCurso[0]).toMatchObject({ minutos: 105, pasada: true, clase: 'campo', vertiente: 'OPERATIVO' });
    expect(r.cuenta).toEqual({ personas: 1, campo: 1, administrativas: 0 });
  });
});
