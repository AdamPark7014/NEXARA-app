import { direccionCierra, rolesParaAvisar } from './autorizan-viaticos.js';

describe('quién se entera y quién autoriza viáticos (18-12-2026)', () => {
  it('avisa a dirección, project manager y gerente operativo, sin repetir al siguiente paso', () => {
    expect(rolesParaAvisar('coord_operaciones')).toEqual(['ceo', 'gerente_operativo']);
    expect(rolesParaAvisar(null)).toEqual(['ceo', 'coord_operaciones', 'gerente_operativo']);
  });

  it('dirección puede cerrar después de la revisión de Liz, no antes', () => {
    expect(direccionCierra('ceo', 0)).toBe(false);
    expect(direccionCierra('ceo', 1)).toBe(true);
    expect(direccionCierra('coord_operaciones', 1)).toBe(false);
  });
});
