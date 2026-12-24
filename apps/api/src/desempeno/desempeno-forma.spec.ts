import { formaDe, lecturaDeForma, rangoAnterior, resumirForma, type ActividadConForma, type FormaActividad } from './desempeno-forma';

const LIMITE = new Date('2026-12-15T05:59:59Z');
const a = (x: Partial<Parameters<typeof formaDe>[0]> = {}) =>
  formaDe({ noCumplida: false, limite: LIMITE, entregadaAt: new Date('2026-12-14T23:00:00Z'), evidencia: { status: 'COMPLETED', eficienciaScore: 4 }, ...x });
const acto = (dia: string, forma: Partial<FormaActividad>): ActividadConForma =>
  ({ id: 1, dia, forma: { forma: 'cumplida', motivos: [], detalle: null, evidencia: 'completa', estrellas: null, ...forma } }) as ActividadConForma;
const mala = (dia: string, motivo: FormaActividad['motivos'][number] = 'cierre') => acto(dia, { forma: 'no_cumplida', motivos: [motivo] });

describe('en tiempo y forma', () => {
  it('cuenta si se entregó en su día y con su evidencia', () => {
    expect(a()).toEqual({ forma: 'cumplida', motivos: [], detalle: null, evidencia: 'completa', estrellas: 4 });
    // Un tipo que no pide evidencia no se castiga por no traerla.
    expect(a({ evidencia: null })).toMatchObject({ forma: 'cumplida', evidencia: 'no_aplica', estrellas: null });
  });

  it('dice por qué no cuenta', () => {
    expect(a({ entregadaAt: new Date('2026-12-15T08:00:00Z') })).toMatchObject({ forma: 'observada', motivos: ['tarde'], detalle: '2 h después' });
    expect(a({ entregadaAt: new Date('2026-12-17T06:00:00Z') }).detalle).toBe('2 días después');
    expect(a({ evidencia: { status: 'EXIT_PHOTO', completedAt: null } }).motivos).toEqual(['evidencia']);
    expect(a({ evidencia: { status: 'COMPLETED', reviewStatus: 'REJECTED' } }).motivos).toEqual(['devuelta']);
    expect(a({ noCumplida: true, incumplimiento: { origen: 'CIERRE_JORNADA', causa: 'SIN_ENTREGA' } })).toMatchObject({ forma: 'no_cumplida', motivos: ['cierre'], detalle: null, estrellas: null });
    expect(a({ noCumplida: true, incumplimiento: { origen: 'MANUAL', causa: 'MATERIAL' } })).toMatchObject({ motivos: ['registrada'], detalle: 'Falta de material, herramienta o equipo' });
    // De antes de que se registraran las causas.
    expect(a({ noCumplida: true, incumplimiento: null }).motivos).toEqual(['cierre']);
  });

  it('el resumen no inventa porcentajes sin datos', () => {
    expect(resumirForma([])).toEqual({ total: 0, hechas: 0, enForma: 0, enFormaPct: null, evidenciaPct: null, estrellas: null, calificadas: 0, noCumplidas: 0 });
    expect(resumirForma([acto('2026-12-14', { estrellas: 5 }), acto('2026-12-14', { estrellas: 4 }), acto('2026-12-14', { estrellas: 4 })])).toMatchObject({ enFormaPct: 100, estrellas: 4.3, calificadas: 3 });
  });

  it('el periodo anterior: siete días o el mes calendario', () => {
    expect(rangoAnterior({ desde: '2026-12-14', hasta: '2026-12-20' })).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
    expect(rangoAnterior({ desde: '2026-12-01', hasta: '2026-12-31' })).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(rangoAnterior({ desde: '2027-01-01', hasta: '2027-01-31' })).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
  });

  it('la lectura señala el día malo, reconoce lo bueno y calla con una falla suelta', () => {
    expect(lecturaDeForma([])).toBeNull();
    expect(lecturaDeForma([acto('2026-12-14', {}), acto('2026-12-15', {})])).toBe('Entregó todo a tiempo y con su evidencia.');
    expect(lecturaDeForma([mala('2026-12-14'), acto('2026-12-15', {})])).toBeNull();
    expect(lecturaDeForma([mala('2026-12-17'), mala('2026-12-18'), mala('2026-12-18')])).toBe('2 de las 3 se juntaron el viernes 18. Antes de calificar, vale preguntar qué pasó.');
    expect(lecturaDeForma([mala('2026-12-14'), mala('2026-12-15')])).toContain('2 en días distintos');
    expect(lecturaDeForma([mala('2026-12-14', 'registrada'), mala('2026-12-15')])).toContain('quedó anotada una causa');
  });
});
