import {
  desglosarPorDias,
  esDiaCalendarioLaborable,
  etiquetaSerie,
  fechasLaborablesEnRango,
  MENSAJE_UN_SOLO_DIA,
  MINUTOS_JORNADA_NETOS,
  repartirCamposPorDia,
  validarUnSoloDia,
} from './actividad-un-solo-dia.js';

describe('validarUnSoloDia', () => {
  it('acepta periodo del mismo dia', () => {
    expect(validarUnSoloDia({ periodoInicio: '2026-11-20', periodoFin: '2026-11-20' })).toEqual({ ok: true });
  });
  it('rechaza periodo de varios dias', () => {
    expect(validarUnSoloDia({ periodoInicio: '2026-11-16', periodoFin: '2026-11-20' })).toEqual({
      ok: false,
      error: 'Esta actividad abarca varios días y cada actividad es de un solo día. Crea una actividad por cada día.',
      codigo: 'ACTIVIDAD_VARIOS_DIAS',
    });
  });
  it('pide los dos extremos del periodo', () => {
    expect(validarUnSoloDia({ periodoInicio: '2026-11-20' })).toEqual({ ok: false, error: 'El periodo necesita día de inicio y día de fin' });
  });
  it('rechaza fechaMaxima en otro dia que fechaInicio', () => {
    expect(validarUnSoloDia({ fechaInicio: '2026-11-20T10:00:00-06:00', fechaMaxima: '2026-11-21T18:00:00-06:00' })).toEqual({
      ok: false,
      error: 'El inicio y la hora de entrega caen en días distintos. Pon los dos en el mismo día.',
      codigo: 'ACTIVIDAD_DIAS_DISTINTOS',
    });
  });
  it('rechaza tiempo planeado mayor a la jornada', () => {
    expect(MINUTOS_JORNADA_NETOS).toBe(420);
    expect(validarUnSoloDia({ tiempoEstimadoMin: MINUTOS_JORNADA_NETOS + 1 })).toEqual({
      ok: false,
      error:
        'El tiempo estimado (7 h 1 min) es más de lo que cabe en un día de trabajo (7 h). Baja el tiempo o crea otra actividad para el resto.',
      codigo: 'ACTIVIDAD_TIEMPO_EXCEDE_DIA',
    });
    expect(validarUnSoloDia({ tiempoEstimadoMin: 540 })).toMatchObject({ ok: false, codigo: 'ACTIVIDAD_TIEMPO_EXCEDE_DIA' });
    expect((validarUnSoloDia({ tiempoEstimadoMin: 540 }) as { error: string }).error).toContain('(9 h)');
  });
  it('acepta la que entrega a las 18:00 de México (00:00 UTC del día siguiente)', () => {
    // Caso real 26-11: autoasignación de 10:00 a 18:00; la entrega llega como 2026-11-27T00:00Z.
    expect(
      validarUnSoloDia({
        fechaInicio: '2026-11-26T16:00:00.000Z',
        fechaMaxima: '2026-11-27T00:00:00.000Z',
        fechaEntregaEsperada: '2026-11-27T00:00:00.000Z',
        tiempoEstimadoMin: 420,
      }),
    ).toEqual({ ok: true });
    expect(validarUnSoloDia({ fechaInicio: new Date('2026-11-26T16:00:00.000Z'), fechaMaxima: new Date('2026-11-27T01:30:00.000Z') })).toEqual({ ok: true });
  });
  it('sigue rechazando la que de verdad pasa al otro día en México', () => {
    expect(validarUnSoloDia({ fechaInicio: '2026-11-26T16:00:00.000Z', fechaMaxima: '2026-11-27T16:00:00.000Z' })).toMatchObject({
      ok: false,
      codigo: 'ACTIVIDAD_DIAS_DISTINTOS',
    });
  });
  it('los errores de formato del periodo no llevan código de la regla', () => {
    expect(validarUnSoloDia({ periodoInicio: '2026-11-20' })).not.toHaveProperty('codigo');
  });
  it('la regla general sigue disponible como texto de ayuda', () => {
    expect(MENSAJE_UN_SOLO_DIA).toContain('un solo día');
  });
  it('sin fechas ni tiempo pasa', () => {
    expect(validarUnSoloDia({})).toEqual({ ok: true });
  });
});

describe('esDiaCalendarioLaborable', () => {
  it('lunes si; sabado y domingo no', () => {
    expect(esDiaCalendarioLaborable('2026-11-16')).toBe(true);
    expect(esDiaCalendarioLaborable('2026-11-21')).toBe(false);
    expect(esDiaCalendarioLaborable('2026-11-22')).toBe(false);
  });
});

describe('desglosarPorDias', () => {
  it('5 dias desde viernes saltando fin de semana', () => {
    const dias = desglosarPorDias({ trabajo: 'Instalación IPADE', desde: '2026-11-20', diasLaborables: 5, cantidadTotal: 50, unidad: 'cámaras', tiempoTotalMin: 38 * 60 });
    expect(dias.map((d) => d.fecha)).toEqual(['2026-11-20', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26']);
    expect(dias.map((d) => d.cantidad)).toEqual([10, 10, 10, 10, 10]);
    expect(dias[0]).toMatchObject({ titulo: 'Instalación IPADE · día 1 de 5', alcance: '10 cámaras hoy', dia: 1, total: 5 });
    expect(dias.every((d) => d.tiempoEstimadoMin <= MINUTOS_JORNADA_NETOS)).toBe(true);
    expect(dias.reduce((s, d) => s + d.tiempoEstimadoMin, 0)).toBe(Math.min(38 * 60, MINUTOS_JORNADA_NETOS * 5));
  });
  it('el resto de la cantidad queda en el ultimo dia', () => {
    const dias = desglosarPorDias({ trabajo: 'Instalación', desde: '2026-11-16', diasLaborables: 5, cantidadTotal: 52, unidad: 'cámaras' });
    expect(dias.map((d) => d.cantidad)).toEqual([10, 10, 10, 10, 12]);
  });
});

describe('etiquetaSerie', () => {
  it('arma Dia N de M', () => {
    expect(etiquetaSerie(3, 5)).toBe('Día 3 de 5');
  });
});

describe('fechasLaborablesEnRango', () => {
  it('salta fin de semana', () => {
    expect(fechasLaborablesEnRango('2026-11-20', '2026-11-26')).toEqual([
      '2026-11-20',
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
    ]);
  });
});

describe('repartirCamposPorDia', () => {
  it('reparte Camara 1..50 en 5 dias de 10', () => {
    const campos = Array.from({ length: 50 }, (_, i) => ({ nombre: `Cámara ${i + 1}` }));
    const grupos = repartirCamposPorDia(campos, [10, 10, 10, 10, 10]);
    expect(grupos.map((g) => g.length)).toEqual([10, 10, 10, 10, 10]);
    expect(grupos[0]![0]!.nombre).toBe('Cámara 1');
    expect(grupos[4]![0]!.nombre).toBe('Cámara 41');
  });
});

/** Un solo estándar (Adam, 15-12-2026): los tramos de cable y tubería también se reparten entre los días. */
describe('repartirCamposPorDia con tramos', () => {
  const c = (nombre: string) => ({ nombre });

  it('los tramos se reparten parejo entre los días, en orden, y van antes que los equipos de ese día', () => {
    const campos = [
      c('Tubería · tramo 1 (0 a 30 m)'), c('Tubería · tramo 2 (30 a 60 m)'), c('Tubería · tramo 3 (60 a 90 m)'), c('Tubería · tramo 4 (90 a 100 m)'),
      c('Cámara 1'), c('Cámara 2'), c('Cámara 3'), c('Cámara 4'),
    ];
    const grupos = repartirCamposPorDia(campos, [2, 2]).map((g) => g.map((x) => x.nombre));
    expect(grupos).toEqual([
      ['Tubería · tramo 1 (0 a 30 m)', 'Tubería · tramo 2 (30 a 60 m)', 'Cámara 1', 'Cámara 2'],
      ['Tubería · tramo 3 (60 a 90 m)', 'Tubería · tramo 4 (90 a 100 m)', 'Cámara 3', 'Cámara 4'],
    ]);
  });

  it('si los tramos no se dividen parejo, los primeros días llevan uno más', () => {
    const campos = [c('Cable · tramo 1 (0 a 30 m)'), c('Cable · tramo 2 (30 a 60 m)'), c('Cable · tramo 3 (60 a 70 m)')];
    expect(repartirCamposPorDia(campos, [0, 0]).map((g) => g.length)).toEqual([2, 1]);
  });
});
