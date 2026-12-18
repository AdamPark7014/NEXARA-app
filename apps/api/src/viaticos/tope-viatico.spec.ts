import { fueraDePolitica, topeDeViatico, montosEnNumero } from './tope-viatico.js';

describe('topes de viáticos (18-12-2026)', () => {
  it('comida $80 por día y hotel $600 por noche', () => {
    expect(topeDeViatico('ALIMENTACION')).toBe(80);
    expect(topeDeViatico('HOSPEDAJE', 3)).toBe(1800);
    expect(topeDeViatico('COMBUSTIBLE')).toBeNull();
  });

  it('pasarse lo marca fuera de política; igual o menos, no', () => {
    expect(fueraDePolitica('ALIMENTACION', 80)).toBe(false);
    expect(fueraDePolitica('ALIMENTACION', 80.5)).toBe(true);
    expect(fueraDePolitica('HOSPEDAJE', 1200, 2)).toBe(false);
    expect(fueraDePolitica('HOSPEDAJE', 1201, 2)).toBe(true);
    expect(fueraDePolitica('CASETA', 99999)).toBe(false);
  });

  it('días raros cuentan como uno', () => {
    expect(topeDeViatico('ALIMENTACION', 'x')).toBe(80);
    expect(topeDeViatico('ALIMENTACION', 0)).toBe(80);
    expect(topeDeViatico('ALIMENTACION', 500)).toBe(80);
  });
});

describe('montosEnNumero', () => {
  it('manda los importes como número aunque Prisma los dé como texto (la app de iPhone enseñaba $0.00)', () => {
    const r = montosEnNumero({ id: 2, montoSolicitado: '1000.00', montoAprobado: null, repartos: [{ id: 1, monto: '250.5' }] } as any);
    expect(r.montoSolicitado).toBe(1000);
    expect(r.montoAprobado).toBeNull();
    expect(r.repartos[0].monto).toBe(250.5);
  });
});
