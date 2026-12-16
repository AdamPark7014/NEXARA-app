import { diasEstipulados, leerReparto, repartoParejo, validarReparto } from './proyecto-reparto';

/**
 * Punto 3.5 (Adam, 13-12-2026): «Van a instalar 40 cámaras, van a tirar 40 metros de tubería, van a tirar 40 metros
 * de cableado, van a tirarlo entre 4 personas y entonces van a hacerlo en 10 días… que dividan el trabajo entre las
 * 4 personas, pero tú puedas customizarlo a darle a cada quien el trabajo que tú creas apto… Puede ser que a cada
 * quien le toquen 10 metros de tubería, 10 metros de cableado y 10 cámaras, o puede ser que a uno le toquen 30
 * cámaras y al otro 10 cámaras y 40 metros de tubería… ¿cuánto te tiene que hacer cada persona por día? Para que el
 * proyecto se complete en los números de días que tenemos estipulados».
 */
const PARTIDAS = [
  { concepto: 'Cámaras', cantidad: 40, horasPorUnidad: 1.5 },
  { concepto: 'Tubería (m)', cantidad: 40, horasPorUnidad: 0.2 },
  { concepto: 'Cable (m)', cantidad: 40, horasPorUnidad: 0.05 },
];
const CUATRO = [
  { userId: 1, nombre: 'Pedro' },
  { userId: 2, nombre: 'Juan' },
  { userId: 3, nombre: 'Oscar' },
  { userId: 4, nombre: 'Genaro' },
];

describe('reparto parejo', () => {
  it('divide cada partida entre todos: 40 cámaras entre 4 son 10 a cada quien', () => {
    expect(repartoParejo(PARTIDAS, [1, 2, 3, 4])).toEqual({
      'Cámaras': { 1: 10, 2: 10, 3: 10, 4: 10 },
      'Tubería (m)': { 1: 10, 2: 10, 3: 10, 4: 10 },
      'Cable (m)': { 1: 10, 2: 10, 3: 10, 4: 10 },
    });
  });

  it('lo que no se divide parejo se lo llevan los primeros, sin partir una cámara', () => {
    expect(repartoParejo([{ concepto: 'Cámaras', cantidad: 10, horasPorUnidad: 1 }], [1, 2, 3])).toEqual({ 'Cámaras': { 1: 4, 2: 3, 3: 3 } });
  });

  it('una cantidad con decimales se reparte a dos decimales y suma exacto', () => {
    const r = repartoParejo([{ concepto: 'Cable (m)', cantidad: 100.5, horasPorUnidad: 0.05 }], [1, 2, 3]);
    expect(r['Cable (m)']).toEqual({ 1: 33.5, 2: 33.5, 3: 33.5 });
    const r2 = repartoParejo([{ concepto: 'Cable (m)', cantidad: 10.25, horasPorUnidad: 0.05 }], [1, 2, 3]);
    expect(Object.values(r2['Cable (m)']).reduce((a, b) => a + b, 0)).toBeCloseTo(10.25, 5);
  });

  it('sin gente no hay nada que repartir', () => {
    expect(repartoParejo(PARTIDAS, [])).toEqual({});
  });
});

describe('leer el reparto', () => {
  it('sin nada guardado propone el parejo y dice cuánto hace cada quien por día', () => {
    const r = leerReparto({ partidas: PARTIDAS, personas: CUATRO, guardado: null, dias: 10, jornada: 8 });

    expect(r.origen).toBe('PAREJO');
    expect(r.completo).toBe(true);
    expect(r.personas).toHaveLength(4);
    expect(r.personas[0]).toEqual({
      userId: 1,
      nombre: 'Pedro',
      partidas: [
        { concepto: 'Cámaras', cantidad: 10, horas: 15, porDia: 1 },
        { concepto: 'Tubería (m)', cantidad: 10, horas: 2, porDia: 1 },
        { concepto: 'Cable (m)', cantidad: 10, horas: 0.5, porDia: 1 },
      ],
      horas: 17.5,
      horasPorDia: 1.8,
      pasaLaJornada: false,
    });
    expect(r.partidas).toEqual([
      { concepto: 'Cámaras', cantidad: 40, repartido: 40, falta: 0 },
      { concepto: 'Tubería (m)', cantidad: 40, repartido: 40, falta: 0 },
      { concepto: 'Cable (m)', cantidad: 40, repartido: 40, falta: 0 },
    ]);
  });

  it('respeta el ajuste del responsable: 30 cámaras a uno y 10 con toda la tubería a otro', () => {
    const guardado = { 'Cámaras': { 1: 30, 2: 10 }, 'Tubería (m)': { 2: 40 }, 'Cable (m)': { 3: 20, 4: 20 } };
    const r = leerReparto({ partidas: PARTIDAS, personas: CUATRO, guardado, dias: 10, jornada: 8 });

    expect(r.origen).toBe('AJUSTADO');
    expect(r.completo).toBe(true);
    expect(r.personas[0].partidas[0]).toEqual({ concepto: 'Cámaras', cantidad: 30, horas: 45, porDia: 3 });
    expect(r.personas[0].horas).toBe(45);
    expect(r.personas[1].partidas.map((p) => p.cantidad)).toEqual([10, 40, 0]);
    expect(r.personas[1].horas).toBe(23);
  });

  it('avisa lo que falta por repartir cuando el ajuste no cubre toda la partida', () => {
    const r = leerReparto({ partidas: PARTIDAS, personas: CUATRO, guardado: { 'Cámaras': { 1: 25 } }, dias: 10, jornada: 8 });

    expect(r.completo).toBe(false);
    expect(r.partidas[0]).toEqual({ concepto: 'Cámaras', cantidad: 40, repartido: 25, falta: 15 });
    // Las partidas que nadie ajustó quedan sin repartir, no se inventan.
    expect(r.partidas[1]).toEqual({ concepto: 'Tubería (m)', cantidad: 40, repartido: 0, falta: 40 });
  });

  it('lo de alguien que ya salió del equipo vuelve a quedar por repartir', () => {
    const guardado = { 'Cámaras': { 1: 20, 9: 20 } };
    const r = leerReparto({ partidas: [PARTIDAS[0]], personas: CUATRO, guardado, dias: 10, jornada: 8 });

    expect(r.partidas[0]).toEqual({ concepto: 'Cámaras', cantidad: 40, repartido: 20, falta: 20 });
    expect(r.personas.map((p) => p.userId)).toEqual([1, 2, 3, 4]);
  });

  it('si el plan bajó y quedó repartido de más, la falta sale negativa', () => {
    const r = leerReparto({ partidas: [{ concepto: 'Cámaras', cantidad: 30, horasPorUnidad: 1.5 }], personas: CUATRO, guardado: { 'Cámaras': { 1: 40 } }, dias: 10, jornada: 8 });

    expect(r.partidas[0].falta).toBe(-10);
    expect(r.completo).toBe(false);
  });

  it('avisa cuando a alguien le toca más de su jornada por día', () => {
    const r = leerReparto({ partidas: [PARTIDAS[0]], personas: CUATRO, guardado: { 'Cámaras': { 1: 40 } }, dias: 5, jornada: 8 });

    // 40 cámaras × 1.5 h = 60 h en 5 días = 12 h al día.
    expect(r.personas[0]).toMatchObject({ horas: 60, horasPorDia: 12, pasaLaJornada: true });
    expect(r.personas[1]).toMatchObject({ horas: 0, horasPorDia: 0, pasaLaJornada: false });
  });

  it('sin días estipulados no inventa cuánto por día', () => {
    const r = leerReparto({ partidas: [PARTIDAS[0]], personas: CUATRO, guardado: null, dias: 0, jornada: 8 });

    expect(r.dias).toBe(0);
    expect(r.personas[0].partidas[0].porDia).toBeNull();
    expect(r.personas[0].horasPorDia).toBeNull();
    expect(r.personas[0].pasaLaJornada).toBe(false);
  });

  it('las partidas sin cantidad o sin rendimiento no entran', () => {
    const r = leerReparto({
      partidas: [...PARTIDAS, { concepto: 'Monitores', cantidad: 0, horasPorUnidad: 1 }],
      personas: CUATRO, guardado: null, dias: 10, jornada: 8,
    });
    expect(r.partidas.map((p) => p.concepto)).toEqual(['Cámaras', 'Tubería (m)', 'Cable (m)']);
  });
});

describe('validar el reparto que manda el responsable', () => {
  const ids = [1, 2, 3, 4];

  it('lo deja como se guarda: por partida y por persona, sin ceros', () => {
    expect(
      validarReparto(PARTIDAS, ids, [
        { userId: 1, concepto: 'Cámaras', cantidad: 30 },
        { userId: 2, concepto: 'Cámaras', cantidad: 10 },
        { userId: 2, concepto: 'Tubería (m)', cantidad: 40 },
        { userId: 3, concepto: 'Cable (m)', cantidad: 0 },
      ]),
    ).toEqual({ ok: true, reparto: { 'Cámaras': { 1: 30, 2: 10 }, 'Tubería (m)': { 2: 40 } } });
  });

  it('no deja repartir más de lo que tiene el plan, y dice cuánto', () => {
    expect(
      validarReparto(PARTIDAS, ids, [
        { userId: 1, concepto: 'Cámaras', cantidad: 30 },
        { userId: 2, concepto: 'Cámaras', cantidad: 15 },
      ]),
    ).toEqual({ ok: false, error: 'Repartiste 45 de «Cámaras» y el plan tiene 40.' });
  });

  it('no acepta a alguien que no es del equipo de campo', () => {
    expect(validarReparto(PARTIDAS, ids, [{ userId: 9, concepto: 'Cámaras', cantidad: 5 }])).toEqual({
      ok: false, error: 'Solo se reparte entre la gente de campo del equipo de este proyecto.',
    });
  });

  it('no acepta una partida que no está en el plan', () => {
    expect(validarReparto(PARTIDAS, ids, [{ userId: 1, concepto: 'Racks', cantidad: 1 }])).toEqual({
      ok: false, error: '«Racks» no está en el plan de este proyecto.',
    });
  });

  it('no acepta cantidades negativas ni basura', () => {
    expect(validarReparto(PARTIDAS, ids, [{ userId: 1, concepto: 'Cámaras', cantidad: -1 }]).ok).toBe(false);
    expect(validarReparto(PARTIDAS, ids, [{ userId: 1, concepto: 'Cámaras', cantidad: Number.NaN }]).ok).toBe(false);
  });

  it('si la misma persona viene dos veces en una partida, vale la última', () => {
    expect(
      validarReparto(PARTIDAS, ids, [
        { userId: 1, concepto: 'Cámaras', cantidad: 30 },
        { userId: 1, concepto: 'Cámaras', cantidad: 12 },
      ]),
    ).toEqual({ ok: true, reparto: { 'Cámaras': { 1: 12 } } });
  });
});

describe('días estipulados del proyecto', () => {
  it('cuenta los días de trabajo entre el inicio y el fin, los dos incluidos', () => {
    // Lunes 14 a viernes 25 de diciembre de 2026, seis días por semana: 6 + 5 = 11.
    expect(diasEstipulados({ inicio: '2026-12-14', fin: '2026-12-25', diasPorSemana: 6, diasDelPlan: 3 })).toBe(11);
    expect(diasEstipulados({ inicio: '2026-12-14', fin: '2026-12-25', diasPorSemana: 5, diasDelPlan: 3 })).toBe(10);
  });

  it('sin fechas completas usa los días que salen del plan', () => {
    expect(diasEstipulados({ inicio: '2026-12-14', fin: null, diasPorSemana: 6, diasDelPlan: 7 })).toBe(7);
    expect(diasEstipulados({ inicio: null, fin: null, diasPorSemana: 6, diasDelPlan: 0 })).toBe(0);
  });

  it('con fechas al revés no devuelve negativos: usa los del plan', () => {
    expect(diasEstipulados({ inicio: '2026-12-25', fin: '2026-12-14', diasPorSemana: 6, diasDelPlan: 4 })).toBe(4);
  });
});
