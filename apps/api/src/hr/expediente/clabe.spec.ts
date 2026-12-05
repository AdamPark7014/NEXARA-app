import { validarClabe } from './clabe';

describe('CLABE (FIN-10)', () => {
  it('acepta una CLABE válida y reconoce el banco', () => {
    // 002 Banamex, plaza 180, cuenta 01234567891, control 9 (calculado con pesos 3-7-1).
    const r = validarClabe('002 180 01234567891 9');
    expect(r).toEqual({ ok: true, clabe: '002180012345678919', banco: 'Banamex' });
  });

  it('rechaza longitud y dígito de control equivocados', () => {
    expect(validarClabe('12345').ok).toBe(false);
    expect(validarClabe('002180012345678916').ok).toBe(false);
  });
});
