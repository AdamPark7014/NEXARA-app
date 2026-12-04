import { huellaMovimiento, separarDuplicados } from './estado-cuenta-parsers';

describe('estado de cuenta sin duplicados (FIN-04)', () => {
  const spei = { date: '2026-12-02', amount: 11600, isDebit: false, reference: 'SPEI123', description: 'SPEI RECIBIDO CLIENTE' };

  it('el mismo movimiento ya guardado no se mete otra vez', () => {
    const r = separarDuplicados([spei], [{ ...spei, date: new Date('2026-12-02T12:00:00Z'), amount: 11600 }]);
    expect(r.nuevos).toHaveLength(0);
    expect(r.duplicados).toHaveLength(1);
  });

  it('repetido dentro del mismo archivo cuenta una vez', () => {
    const r = separarDuplicados([spei, { ...spei }], []);
    expect(r.nuevos).toHaveLength(1);
    expect(r.duplicados).toHaveLength(1);
  });

  it('otro día, otro importe u otro sentido es otro movimiento', () => {
    const r = separarDuplicados(
      [{ ...spei, date: '2026-12-03' }, { ...spei, amount: 11601 }, { ...spei, isDebit: true }],
      [spei],
    );
    expect(r.nuevos).toHaveLength(3);
  });

  it('sin referencia se compara la descripción sin espacios de más', () => {
    expect(huellaMovimiento({ ...spei, reference: null, description: 'Pago  luz' })).toBe(
      huellaMovimiento({ ...spei, reference: '', description: 'PAGO LUZ' }),
    );
  });
});
