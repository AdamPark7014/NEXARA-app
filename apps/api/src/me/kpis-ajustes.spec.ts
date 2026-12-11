import { conAjustesDesempeno, metaVigente, pesosVigentes, PESOS_CUMPLIMIENTO, META_RENDIMIENTO, supuestosKpi } from './kpis-equipo';

describe('pesos y metas ajustables de Desempeño (11-12-2026)', () => {
  const ajustes = { pesos: { entregas: 40, forma: 20, estandar: 20, asistencia: 20 }, meta: { campo: 0.5, oficina: 0.65 } };

  it('sin ajustes rigen los aprobados el 29-10', () => {
    expect(pesosVigentes()).toEqual(PESOS_CUMPLIMIENTO);
    expect(metaVigente('campo')).toBe(META_RENDIMIENTO.campo);
  });

  it('dentro de conAjustesDesempeno rigen los de la empresa, también después de un await', async () => {
    await conAjustesDesempeno(ajustes, async () => {
      await new Promise((r) => setTimeout(r, 1));
      expect(pesosVigentes()).toEqual(ajustes.pesos);
      expect(metaVigente('oficina')).toBe(0.65);
      expect(supuestosKpi()[0]).toContain('Confiabilidad 40 %');
    });
    expect(pesosVigentes()).toEqual(PESOS_CUMPLIMIENTO);
  });

  it('con null corre igual, con los aprobados', () => {
    expect(conAjustesDesempeno(null, () => pesosVigentes())).toEqual(PESOS_CUMPLIMIENTO);
  });
});
