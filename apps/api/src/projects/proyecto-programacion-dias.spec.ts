import { cubreDia, diasDeEtapa, planearDias, serieDeEtapa } from './proyecto-programacion-dias';

describe('programar por día', () => {
  it('una etapa de dos semanas son 10 días de trabajo', () => {
    const dias = diasDeEtapa({ inicio: '2026-09-21', fin: '2026-10-02' });
    expect(dias).toHaveLength(10);
    expect(dias[0]).toBe('2026-09-21');
    expect(dias[9]).toBe('2026-10-02');
  });

  it('de viernes a lunes salta el fin de semana', () => {
    expect(diasDeEtapa({ inicio: '2026-09-25', fin: '2026-09-28' })).toEqual(['2026-09-25', '2026-09-28']);
  });

  it('una etapa solo en fin de semana conserva sus días', () => {
    expect(diasDeEtapa({ inicio: '2026-09-26', fin: '2026-09-27' })).toEqual(['2026-09-26', '2026-09-27']);
  });

  it('el título lleva «día i de n», cabe en 200 y la serie es estable y corta', () => {
    const largo = 'x'.repeat(260);
    const plan = planearDias({ periodo: { inicio: '2026-09-21', fin: '2026-10-02' }, titulo: largo, proyectoId: 7, hitoId: 102, sitio: 3 });
    expect(plan).toHaveLength(10);
    expect(plan[9]).toMatchObject({ fecha: '2026-10-02', dia: 10, total: 10, serieClave: 'proy-7-e102-s3' });
    expect(plan[9]!.titulo.endsWith(' · día 10 de 10')).toBe(true);
    expect(plan.every((d) => d.titulo.length <= 200)).toBe(true);
    expect(serieDeEtapa(123456789, 987654321, 250).length).toBeLessThanOrEqual(40);
    expect(serieDeEtapa(7, 102, null)).toBe('proy-7-e102');
  });

  it('un solo día: sin sufijo y sin serie', () => {
    expect(planearDias({ periodo: { inicio: '2026-09-21', fin: '2026-09-21' }, titulo: ' Entrega ', proyectoId: 7, hitoId: 1, sitio: null })).toEqual([
      { fecha: '2026-09-21', dia: 1, total: 1, titulo: 'Entrega', serieClave: null },
    ]);
  });

  it('una actividad vieja de varios días cubre cada día de su periodo; una sin periodo, todos', () => {
    const vieja = { periodoInicio: new Date('2026-09-21T00:00:00Z'), periodoFin: new Date('2026-09-23T00:00:00Z') };
    expect([cubreDia(vieja, '2026-09-21'), cubreDia(vieja, '2026-09-23'), cubreDia(vieja, '2026-09-24')]).toEqual([true, true, false]);
    expect(cubreDia({ periodo: null }, '2026-09-24')).toBe(true);
    expect(cubreDia({ periodo: { inicio: '2026-09-24', fin: '2026-09-24' } }, '2026-09-25')).toBe(false);
  });
});

// La creación real pasa por `completarTiempos` y `validarUnSoloDia`: aquí se comprueba que lo que manda la
// programación (un día, 420 min fijos) no vuelve a dar el 422 que tenía rota esta pantalla.
import { completarTiempos } from '../activities/tiempo-entrega';
import { MINUTOS_JORNADA_NETOS, validarUnSoloDia } from '../activities/actividad-un-solo-dia';

describe('lo que manda la programación pasa la regla de un solo día', () => {
  const base = {
    titulo: 'CCTV Plaza Norte — Instalación de 40 cámaras con cableado completo · día 3 de 15',
    periodoInicio: '2026-12-09',
    periodoFin: '2026-12-09',
    tiempoEstimadoMin: MINUTOS_JORNADA_NETOS,
    tiempoEstandarMin: MINUTOS_JORNADA_NETOS,
    estandarDesglose: [{ concepto: 'Jornada del proyecto', minutos: MINUTOS_JORNADA_NETOS }],
  };
  for (const [caso, ids] of [['asignada a otra persona', { creadoPorId: 3, responsableId: 5 }], ['autoasignada', { creadoPorId: 3, responsableId: 3 }]] as const) {
    it(caso, () => {
      const dto = { ...base, ...ids } as never;
      const { cambios, error } = completarTiempos(dto, { lectura: {} as never, ahora: new Date('2026-11-28T19:00:00Z'), tiempoFijoMin: MINUTOS_JORNADA_NETOS });
      expect(error).toBeUndefined();
      const final = { ...(dto as object), ...cambios } as Record<string, unknown>;
      expect(final.tiempoEstimadoMin).toBeLessThanOrEqual(MINUTOS_JORNADA_NETOS);
      expect(validarUnSoloDia(final as never)).toEqual({ ok: true });
    });
  }
});
