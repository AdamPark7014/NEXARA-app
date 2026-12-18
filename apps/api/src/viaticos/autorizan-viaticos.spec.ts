import {
  CADENA_ASIGNADO_POR_ADMIN,
  asignoYQuiereAprobar,
  direccionCierra,
  esAsignadoPorAdministracion,
  rolesParaAvisar,
} from './autorizan-viaticos.js';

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

  it('lo que asignó la administración lo cierra dirección desde el principio', () => {
    expect(direccionCierra('ceo', 0, true)).toBe(true);
  });

  it('lo que asigna Liz lo autoriza David y luego dirección (Adam, 18-12-2026)', () => {
    expect(CADENA_ASIGNADO_POR_ADMIN.map((p) => p.role)).toEqual(['coord_operaciones', 'ceo']);
    expect(esAsignadoPorAdministracion({ origen: 'ASIGNACION', asignadoPorId: 68 }, 'coord_admin')).toBe(true);
    expect(esAsignadoPorAdministracion({ origen: 'ASIGNACION', asignadoPorId: 2 }, 'coord_operaciones')).toBe(false);
    expect(esAsignadoPorAdministracion({ origen: 'SOLICITUD', asignadoPorId: null }, 'coord_admin')).toBe(false);
  });

  it('quien asignó el viático no lo aprueba; dirección sí', () => {
    const asignado = { origen: 'ASIGNACION', asignadoPorId: 68 };
    expect(asignoYQuiereAprobar(asignado, { id: 68 }, 'coord_admin')).toBe(true);
    expect(asignoYQuiereAprobar(asignado, { id: 2 }, 'coord_admin')).toBe(false);
    expect(asignoYQuiereAprobar(asignado, { id: 68 }, 'ceo')).toBe(false);
    expect(asignoYQuiereAprobar({ origen: 'SOLICITUD', asignadoPorId: null }, { id: 68 }, 'coord_admin')).toBe(false);
  });
});
