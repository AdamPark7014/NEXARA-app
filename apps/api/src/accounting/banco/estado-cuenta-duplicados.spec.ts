import { huellaMovimiento, saldoFinalDelArchivo, separarDuplicados } from './estado-cuenta-parsers';

describe('estado de cuenta sin duplicados (FIN-04)', () => {
  const spei = { date: '2026-12-02', amount: 11600, isDebit: false, reference: 'SPEI123', description: 'SPEI RECIBIDO CLIENTE' };

  it('el mismo movimiento ya guardado no se mete otra vez', () => {
    const r = separarDuplicados([spei], [{ ...spei, date: new Date('2026-12-02T12:00:00Z'), amount: 11600 }]);
    expect(r.nuevos).toHaveLength(0);
    expect(r.duplicados).toHaveLength(1);
  });

  it('dos movimientos iguales en el mismo archivo son legítimos (dos comisiones)', () => {
    const r = separarDuplicados([spei, { ...spei }], []);
    expect(r.nuevos).toHaveLength(2);
  });

  it('se cuenta por huella: una ya guardada y dos en el archivo, entra una', () => {
    const r = separarDuplicados([spei, { ...spei }], [spei]);
    expect(r.nuevos).toHaveLength(1);
    expect(r.duplicados).toHaveLength(1);
  });

  it('saldo final: el del día más reciente, en archivos de los dos órdenes', () => {
    const asc = [{ date: '2026-12-01', balance: 100 }, { date: '2026-12-02', balance: 150 }, { date: '2026-12-02', balance: 140 }];
    expect(saldoFinalDelArchivo(asc)).toBe(140);
    const desc = [{ date: '2026-12-02', balance: 140 }, { date: '2026-12-02', balance: 150 }, { date: '2026-12-01', balance: 100 }];
    expect(saldoFinalDelArchivo(desc)).toBe(140);
    expect(saldoFinalDelArchivo([{ date: '2026-12-01' }])).toBeNull();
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
