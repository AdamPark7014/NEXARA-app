import { armarDinero } from './dinero';

describe('Dinero (FIN-11)', () => {
  const base = {
    hoy: '2026-12-03', // miércoles
    cuentas: [{ id: 1, nombre: 'BBVA', saldo: 100000, moneda: 'MXN' }, { id: 2, nombre: 'USD', saldo: 5000, moneda: 'USD' }],
    facturas: [
      { tipo: 'COBRAR' as const, pendiente: 50000, vence: '2026-11-20' }, // vencida: entra en la primera semana
      { tipo: 'COBRAR' as const, pendiente: 20000, vence: '2026-12-15' },
      { tipo: 'PAGAR' as const, pendiente: 30000, vence: '2026-12-09' },
    ],
    nominaBorrador: 40000,
    gastosAprobados: 5000,
    viaticosAprobados: 2000,
  };

  it('suma caja en pesos, por cobrar y por pagar con lo comprometido', () => {
    const d = armarDinero(base);
    expect(d.caja.total).toBe(100000);
    expect(d.porCobrar).toBe(70000);
    expect(d.porPagar).toEqual({ proveedores: 30000, nomina: 40000, gastos: 5000, viaticos: 2000, total: 77000 });
    expect(d.capitalDeTrabajo).toBe(93000);
  });

  it('flujo de 13 semanas desde el lunes, con lo vencido y lo comprometido en la primera', () => {
    const d = armarDinero(base);
    expect(d.flujo13).toHaveLength(13);
    expect(d.flujo13[0]).toMatchObject({ desde: '2026-11-30', hasta: '2026-12-06', entra: 50000, sale: 47000, acumulado: 103000 });
    expect(d.flujo13[1]).toMatchObject({ desde: '2026-12-07', sale: 30000, acumulado: 73000 });
    expect(d.flujo13[2]).toMatchObject({ entra: 20000, acumulado: 93000 });
    expect(d.alerta).toBeNull();
  });

  it('avisa la semana en que la caja no alcanza', () => {
    const d = armarDinero({ ...base, cuentas: [{ id: 1, nombre: 'BBVA', saldo: 0, moneda: 'MXN' }] });
    expect(d.alerta).toMatch(/2026-11-30|2026-12-07/);
  });
});
