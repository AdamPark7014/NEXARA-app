import { BOLSA_DE_OBJETOS, iconoPorPalabras, iconoValido } from './icono-canal.js';

describe('ícono del canal (Adam, 18-12-2026)', () => {
  it('sin IA elige por palabras del nombre', () => {
    expect(iconoPorPalabras('Gastos Caja Chica')).toEqual({ icono: '💰', color: 'verde' });
    expect(iconoPorPalabras('Cámaras IPADE').icono).toBe('📹');
    expect(iconoPorPalabras('Vehículos').icono).toBe('🚚');
  });

  it('un nombre sin pistas siempre da el mismo ícono y color, y ya no es el genérico 💬 para todos', () => {
    expect(iconoPorPalabras('Zeta')).toEqual(iconoPorPalabras('Zeta'));
    expect(BOLSA_DE_OBJETOS).toContain(iconoPorPalabras('Zeta').icono);
    expect(iconoPorPalabras('Zeta').icono).not.toBe('💬');
  });

  it('de la IA solo acepta un emoji y un color de la paleta', () => {
    expect(iconoValido({ icono: '📦', color: 'gris' })).toEqual({ icono: '📦', color: 'gris' });
    expect(iconoValido({ icono: 'caja', color: 'gris' })).toBeNull();
    expect(iconoValido({ icono: '📦', color: 'negro' })).toBeNull();
    expect(iconoValido(null)).toBeNull();
  });
});
