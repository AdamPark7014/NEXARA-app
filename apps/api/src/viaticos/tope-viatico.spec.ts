import { fueraDePolitica, topeDeViatico } from './tope-viatico.js';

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
