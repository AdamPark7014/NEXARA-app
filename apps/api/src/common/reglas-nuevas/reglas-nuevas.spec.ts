import { CLAVES_REGLA, REGLAS, decidirRegla, diasDeAprendizaje, interpretarModoRegla, modoEfectivo, ventanaVencida } from './reglas-nuevas';
import { ReglasNuevasService } from './reglas-nuevas.service';

const CERO = { evaluadas: 0, choques: 0, aplicadas: 0 };

describe('reglas nuevas · piezas puras', () => {
  it('todas nacen en aprendizaje', () => {
    expect(CLAVES_REGLA.length).toBeGreaterThanOrEqual(4);
    for (const clave of CLAVES_REGLA) expect(REGLAS[clave].defecto).toBe('aprendizaje');
  });

  it('un valor ilegible nunca es «activa»: rige el de fábrica', () => {
    expect(interpretarModoRegla(' Activa ')).toBe('activa');
    expect(interpretarModoRegla('APAGADA')).toBe('apagada');
    for (const basura of ['', 'si', 'true', 'activar', null, 7, undefined]) {
      expect(interpretarModoRegla(basura)).toBeNull();
      expect(modoEfectivo('idempotencia_checada', basura, null)).toBe('aprendizaje');
    }
  });

  it('el botón rojo apaga aunque la regla esté activa', () => {
    expect(modoEfectivo('idempotencia_comida', 'activa', 'true')).toBe('apagada');
    expect(modoEfectivo('idempotencia_comida', 'activa', 'false')).toBe('activa');
  });

  it('aprendizaje cuenta y no actúa; activa actúa solo si chocaría; apagada ni cuenta', () => {
    expect(decidirRegla('aprendizaje', true, CERO)).toEqual({ aplicar: false, conteo: { evaluadas: 1, choques: 1, aplicadas: 0 } });
    expect(decidirRegla('aprendizaje', false, CERO)).toEqual({ aplicar: false, conteo: { evaluadas: 1, choques: 0, aplicadas: 0 } });
    expect(decidirRegla('activa', true, CERO)).toEqual({ aplicar: true, conteo: { evaluadas: 1, choques: 1, aplicadas: 1 } });
    expect(decidirRegla('activa', false, CERO)).toEqual({ aplicar: false, conteo: { evaluadas: 1, choques: 0, aplicadas: 0 } });
    expect(decidirRegla('apagada', true, CERO)).toEqual({ aplicar: false, conteo: CERO });
  });

  it('días y ventana', () => {
    expect(diasDeAprendizaje('idempotencia_checada', '10')).toBe(10);
    expect(diasDeAprendizaje('idempotencia_checada', '0')).toBe(7);
    expect(diasDeAprendizaje('idempotencia_checada', 'muchos')).toBe(7);
    expect(ventanaVencida('2026-12-01', 3, '2026-12-03')).toBe(false);
    expect(ventanaVencida('2026-12-01', 3, '2026-12-04')).toBe(true);
    expect(ventanaVencida(null, 3, '2026-12-04')).toBe(false);
    expect(ventanaVencida('ayer', 3, '2026-12-04')).toBe(false);
  });
});

describe('ReglasNuevasService', () => {
  const T0 = Date.parse('2026-12-01T18:00:00Z');
  const armar = (filas: Array<{ key: string; value: string }>) => {
    const findMany = jest.fn(async () => filas);
    return { svc: new ReglasNuevasService({ systemSetting: { findMany } } as never), findMany };
  };

  it('sin filas: aprendizaje, cuenta por regla y no aplica', async () => {
    const { svc, findMany } = armar([]);
    expect(await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'aprendizaje' });
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: false }, T0 + 1000);
    await svc.decidir('idempotencia_evidencia', { companyId: 2, chocaria: true }, T0 + 2000);
    expect(findMany).toHaveBeenCalledTimes(1);
    const r = await svc.resumen(T0 + 3000);
    const regla = r.reglas.find((x) => x.clave === 'idempotencia_evidencia')!;
    expect(regla).toMatchObject({ modo: 'aprendizaje', dias: 3, listoParaDecidir: false, total: { evaluadas: 3, choques: 2, aplicadas: 0 } });
    expect(r.reglas.find((x) => x.clave === 'idempotencia_checada')!.total).toEqual(CERO);
  });

  it('activa aplica; la fila más reciente gana; con ventana vencida avisa que ya se puede decidir', async () => {
    const { svc } = armar([
      { key: 'reglas.idempotencia_comida.modo', value: 'apagada' },
      { key: 'reglas.idempotencia_comida.modo', value: 'activa' },
      { key: 'reglas.idempotencia_checada.desde', value: '2026-11-20' },
    ]);
    expect(await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0)).toEqual({ aplicar: true, modo: 'activa' });
    const r = await svc.resumen(T0);
    expect(r.reglas.find((x) => x.clave === 'idempotencia_checada')).toMatchObject({ modo: 'aprendizaje', listoParaDecidir: true });
    expect(r.reglas.find((x) => x.clave === 'idempotencia_comida')).toMatchObject({ modo: 'activa', listoParaDecidir: false, total: { aplicadas: 1 } });
  });

  it('botón rojo y base caída: apagada, sin lanzar', async () => {
    const rojo = armar([{ key: 'reglas.todas.apagadas', value: 'true' }, { key: 'reglas.idempotencia_comida.modo', value: 'activa' }]);
    expect(await rojo.svc.decidir('idempotencia_comida', { chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'apagada' });
    expect((await rojo.svc.resumen(T0)).todasApagadas).toBe(true);

    const caida = armar([]);
    caida.findMany.mockRejectedValue(new Error('base caída'));
    expect(await caida.svc.decidir('idempotencia_comida', { chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'apagada' });
    // No se insiste hasta pasados 30 s.
    await caida.svc.decidir('idempotencia_comida', { chocaria: true }, T0 + 5_000);
    expect(caida.findMany).toHaveBeenCalledTimes(1);
  });

  it('si la base falla después de haber leído, rige lo último conocido', async () => {
    const { svc, findMany } = armar([{ key: 'reglas.idempotencia_comida.modo', value: 'activa' }]);
    expect((await svc.decidir('idempotencia_comida', { chocaria: true }, T0)).modo).toBe('activa');
    findMany.mockRejectedValue(new Error('base caída'));
    expect((await svc.decidir('idempotencia_comida', { chocaria: true }, T0 + 31_000)).modo).toBe('activa');
  });
});
