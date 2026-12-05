import { armarDispersion } from './dispersion';

describe('dispersión de nómina (FIN-10)', () => {
  it('solo entra quien tiene saldo y CLABE; los demás se listan aparte', () => {
    const r = armarDispersion(
      [
        { userId: 1, nombre: 'Ana, Pérez', clabe: '002180012345678919', banco: 'Banamex', saldo: 2500 },
        { userId: 2, nombre: 'Beto', clabe: null, banco: null, saldo: 1800 },
        { userId: 3, nombre: 'Caro', clabe: '012180012345678912', banco: 'BBVA', saldo: 0 },
      ],
      'Nómina semana 49',
    );
    expect(r.personas).toBe(1);
    expect(r.total).toBe(2500);
    expect(r.sinClabe).toEqual([{ userId: 2, nombre: 'Beto', saldo: 1800 }]);
    expect(r.csv.split('\r\n')[1]).toBe('"Ana, Pérez",002180012345678919,Banamex,2500.00,Nómina semana 49');
  });
});
