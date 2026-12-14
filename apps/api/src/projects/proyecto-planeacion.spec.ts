import { horasDeJornadaEntre, impactoDeCambiarPersonas, jornadaDe, planear, rendimiento } from './proyecto-planeacion';

describe('planeación del proyecto por horas', () => {
  it('cinco días no son 120 horas: solo cuenta la jornada', () => {
    expect(horasDeJornadaEntre(5)).toBe(40);
    expect(horasDeJornadaEntre(5, 10)).toBe(50);
    expect(jornadaDe(24)).toBe(12);
    expect(jornadaDe(undefined)).toBe(8);
  });

  it('reparte cantidades entre personas y jornada', () => {
    const plan = planear({
      partidas: [
        { concepto: 'Cámaras', cantidad: 40, horasPorUnidad: 1.5 },
        { concepto: 'Tubería (m)', cantidad: 300, horasPorUnidad: 0.2 },
        { concepto: 'Sin dato', cantidad: 0, horasPorUnidad: 1 },
      ],
      personas: 4,
      horasPorDia: 10,
      foraneo: true,
      turno: 'NOCHE',
    });
    expect(plan.horasPersona).toBe(120);
    expect(plan.horasPorPersona).toBe(30);
    expect(plan.diasDeTrabajo).toBe(3);
    expect(plan.partidas).toHaveLength(2);
    expect(plan.requiere).toContain('hospedaje');
    expect([plan.horasMinimas, plan.horasMaximas]).toEqual([108, 132]);
  });

  it('un proyecto local no pide hospedaje ni casetas', () => {
    expect(planear({ partidas: [{ concepto: 'x', cantidad: 1, horasPorUnidad: 1 }], personas: 1 }).requiere).toEqual(['comidas']);
  });

  it('holgura de 10 %: eficiente, en tiempo o deficiente', () => {
    expect(rendimiento(100, 85).estado).toBe('EFICIENTE');
    expect(rendimiento(100, 92).estado).toBe('EN_TIEMPO');
    expect(rendimiento(100, 110).estado).toBe('EN_TIEMPO');
    expect(rendimiento(100, 125)).toEqual({ estado: 'DEFICIENTE', desviacionPct: 25 });
    expect(rendimiento(0, 5).estado).toBe('SIN_PLAN');
  });

  it('quitar gente atrasa la entrega', () => {
    expect(impactoDeCambiarPersonas(160, 4, 2)).toBe(5);
    expect(impactoDeCambiarPersonas(160, 2, 4)).toBe(-5);
  });
});
