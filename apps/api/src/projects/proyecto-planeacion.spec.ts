import {
  REGLAS_PLANEACION_FABRICA, fechaEsperada, horasDeJornadaEntre, impactoDeCambiarPersonas, jornadaDe, partidasSugeridas, planear, reglasPlaneacionDesde, rendimiento,
} from './proyecto-planeacion';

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
    expect(rendimiento(100, 125)).toEqual({ estado: 'DEFICIENTE', desviacionPct: 25, usadoPct: 125 });
    expect(rendimiento(0, 5).estado).toBe('SIN_PLAN');
  });

  describe('el veredicto no se adelanta al trabajo', () => {
    // Visto en la revisión del 16-12-2026: un proyecto recién planeado, con 0 h trabajadas, decía «Eficiente (-100 %)».
    it('sin horas trabajadas no hay veredicto, esté vivo o terminado', () => {
      expect(rendimiento(96, 0)).toEqual({ estado: 'SIN_HORAS', desviacionPct: null, usadoPct: 0 });
      expect(rendimiento(96, 0, undefined, { terminado: false })).toEqual({ estado: 'SIN_HORAS', desviacionPct: null, usadoPct: 0 });
    });

    it('con el proyecto vivo, llevar menos horas que el plan es ir en curso, no ser eficiente', () => {
      expect(rendimiento(100, 30, undefined, { terminado: false })).toEqual({ estado: 'EN_CURSO', desviacionPct: null, usadoPct: 30 });
      // Dentro de la holgura todavía puede pasarse: tampoco es «en tiempo» hasta que termina.
      expect(rendimiento(100, 105, undefined, { terminado: false })).toEqual({ estado: 'EN_CURSO', desviacionPct: null, usadoPct: 105 });
    });

    it('con el proyecto vivo, pasarse de la holgura ya es deficiente: eso no lo arregla terminar', () => {
      expect(rendimiento(100, 125, undefined, { terminado: false })).toEqual({ estado: 'DEFICIENTE', desviacionPct: 25, usadoPct: 125 });
    });

    it('terminado, se juzga completo como siempre', () => {
      expect(rendimiento(100, 85, undefined, { terminado: true })).toEqual({ estado: 'EFICIENTE', desviacionPct: -15, usadoPct: 85 });
      expect(rendimiento(100, 92).estado).toBe('EN_TIEMPO');
    });
  });

  it('quitar gente atrasa la entrega', () => {
    expect(impactoDeCambiarPersonas(160, 4, 2)).toBe(5);
    expect(impactoDeCambiarPersonas(160, 2, 4)).toBe(-5);
  });

  describe('con las reglas de Parámetros › Proyectos', () => {
    const reglas = reglasPlaneacionDesde({ jornadaH: 9, jornadaMaximaH: 10, diasSemana: 5, holguraPct: 20 });

    it('sin reglas guardadas rigen las de fábrica: 8 h, tope de 12 h, 6 días y ±10 %', () => {
      expect(reglasPlaneacionDesde()).toEqual(REGLAS_PLANEACION_FABRICA);
      expect(REGLAS_PLANEACION_FABRICA).toEqual({ jornadaNormalH: 8, jornadaMaximaH: 12, diasPorSemana: 6, holgura: 0.1 });
    });

    it('acota basura y nunca deja la jornada normal arriba de la máxima', () => {
      expect(reglasPlaneacionDesde({ jornadaH: NaN, jornadaMaximaH: 99, diasSemana: 0, holguraPct: -5 })).toEqual({
        jornadaNormalH: 8, jornadaMaximaH: 12, diasPorSemana: 1, holgura: 0,
      });
      expect(reglasPlaneacionDesde({ jornadaH: 12, jornadaMaximaH: 9 }).jornadaNormalH).toBe(9);
    });

    it('la jornada por omisión y su tope salen de las reglas', () => {
      expect(jornadaDe(undefined, reglas)).toBe(9);
      expect(jornadaDe(24, reglas)).toBe(10);
      expect(horasDeJornadaEntre(5, undefined, reglas)).toBe(45);
    });

    it('planea con los días por semana y la holgura de la empresa', () => {
      const plan = planear({ partidas: [{ concepto: 'Cámaras', cantidad: 60, horasPorUnidad: 1.5 }], personas: 1 }, reglas);
      expect(plan.jornada).toBe(9);
      expect(plan.diasDeTrabajo).toBe(10);
      expect(plan.semanasDeTrabajo).toBe(2);
      expect([plan.horasMinimas, plan.horasMaximas]).toEqual([72, 108]);
    });

    it('lo que el proyecto pactó manda sobre los días por semana de la empresa', () => {
      const plan = planear({ partidas: [{ concepto: 'x', cantidad: 63, horasPorUnidad: 1 }], personas: 1, diasPorSemana: 7 }, reglas);
      expect(plan.semanasDeTrabajo).toBe(1);
    });

    it('con holgura de 20 %, 15 % arriba sigue en tiempo', () => {
      expect(rendimiento(100, 115, reglas).estado).toBe('EN_TIEMPO');
      expect(rendimiento(100, 115).estado).toBe('DEFICIENTE');
      expect(rendimiento(100, 75, reglas).estado).toBe('EFICIENTE');
    });

    it('el atraso por quitar gente usa la jornada de la empresa', () => {
      expect(impactoDeCambiarPersonas(180, 4, 2, undefined, reglas)).toBe(5);
    });
  });

  describe('partidas sugeridas', () => {
    it('sin rendimientos guardados propone los de arranque', () => {
      expect(partidasSugeridas().map((p) => [p.concepto, p.horasPorUnidad])).toEqual([
        ['Cámaras', 1.5], ['Tubería (metros)', 0.2], ['Cable (metros)', 0.05], ['Monitores', 1], ['NVR y racks', 4],
      ]);
    });

    it('usa los rendimientos de la empresa y descarta los que no sirven', () => {
      const s = partidasSugeridas({ camara: 2, tuberiaM: 0.25, cableM: 0, monitor: NaN, nvrRack: 6 });
      expect(s.map((p) => p.horasPorUnidad)).toEqual([2, 0.25, 0.05, 1, 6]);
      expect(s.every((p) => p.cantidad === 0)).toBe(true);
    });
  });
});

describe('fechaEsperada (3.11): la fecha esperada se alarga o se acorta con los ajustes', () => {
  // 2026-12-14 es lunes.
  const base = { horasRestantes: 80, personas: 2, horasPorDia: 8, diasPorSemana: 5, desde: '2026-12-14', finPlaneado: '2026-12-18' };

  it('80 horas entre 2 personas de 8 h son 5 días de trabajo: de lunes termina el viernes, en fecha', () => {
    expect(fechaEsperada(base)).toEqual({
      estado: 'EN_FECHA',
      fecha: '2026-12-18',
      diasDeTrabajoRestantes: 5,
      finPlaneado: '2026-12-18',
      diferenciaDias: 0,
    });
  });

  it('con una persona menos se alarga: 10 días de trabajo brincan el fin de semana', () => {
    const r = fechaEsperada({ ...base, personas: 1 });
    expect(r).toMatchObject({ estado: 'SE_ALARGA', fecha: '2026-12-25', diasDeTrabajoRestantes: 10, diferenciaDias: 7 });
  });

  it('con más gente se acorta', () => {
    const r = fechaEsperada({ ...base, personas: 4 });
    expect(r).toMatchObject({ estado: 'SE_ACORTA', fecha: '2026-12-16', diasDeTrabajoRestantes: 3, diferenciaDias: -2 });
  });

  it('trabajando sábados (6 días por semana) el sábado cuenta y el domingo no', () => {
    // De viernes 18: viernes, sábado, lunes.
    const r = fechaEsperada({ ...base, horasRestantes: 48, desde: '2026-12-18', diasPorSemana: 6, finPlaneado: null });
    expect(r.fecha).toBe('2026-12-21');
  });

  it('si hoy cae en día que no se trabaja, empieza a contar el siguiente día de trabajo', () => {
    // Sábado 19 con semana de lunes a viernes: un día de trabajo es el lunes 21.
    expect(fechaEsperada({ ...base, horasRestantes: 8, desde: '2026-12-19' }).fecha).toBe('2026-12-21');
  });

  it('la jornada pactada del proyecto cuenta: con 10 h por día se termina antes', () => {
    expect(fechaEsperada({ ...base, horasPorDia: 10 })).toMatchObject({ fecha: '2026-12-17', estado: 'SE_ACORTA', diferenciaDias: -1 });
  });

  it('sin fin planeado da la fecha, pero no dice si se alarga', () => {
    expect(fechaEsperada({ ...base, finPlaneado: null })).toMatchObject({ estado: 'SIN_FECHA', fecha: '2026-12-18', diferenciaDias: null });
  });

  it('sin horas por hacer no inventa una fecha', () => {
    expect(fechaEsperada({ ...base, horasRestantes: 0 })).toEqual({
      estado: 'SIN_PENDIENTE',
      fecha: null,
      diasDeTrabajoRestantes: 0,
      finPlaneado: '2026-12-18',
      diferenciaDias: null,
    });
  });

  it('sin nadie en el plan cuenta como una persona, no divide entre cero', () => {
    expect(fechaEsperada({ ...base, personas: 0 }).diasDeTrabajoRestantes).toBe(10);
  });
});
