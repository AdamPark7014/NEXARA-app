import { asignaAlgo, ligaEntreTodas, puedeAsignar } from './acceso-asignar';

const P = (...permissions: string[]) => permissions;

describe('quién asigna sin solicitud', () => {
  it('dirección asigna los cuatro', () => {
    expect(puedeAsignar({ id: 1, isSuperAdmin: true, email: 'gerencia@nexara.com.mx' })).toEqual({ vehiculo: true, viatico: true, herramienta: true, material: true });
  });

  it('Liz asigna vehículos y viáticos', () => {
    const p = puedeAsignar({ id: 2, roleKey: 'coord_admin', email: 'lizeth.antonio@nexara.com.mx', permissions: P('vehicles.review', 'viatics.manage', 'stock.manage') });
    expect(p).toMatchObject({ vehiculo: true, viatico: true, herramienta: false });
  });

  it('Iván asigna herramienta y material aunque su rol sea de campo', () => {
    const p = puedeAsignar({ id: 3, roleKey: 'ing_campo', email: 'administracion.ventas@nexara.com.mx', permissions: P('tools.manage', 'stock.manage') });
    expect(p).toEqual({ vehiculo: false, viatico: false, herramienta: true, material: true });
  });

  it('busca entre todas las actividades para cargar un gasto quien reparte trabajo, no el personal de campo', () => {
    expect(ligaEntreTodas({ id: 5, roleKey: 'enc_soporte', email: 's@prueba.test', permissions: P('activities.manage') })).toBe(true);
    expect(ligaEntreTodas({ id: 4, roleKey: 'ing_campo', email: 'c@prueba.test', permissions: P('viatics.create') })).toBe(false);
  });

  it('el personal de campo no asigna nada, ni con el permiso suelto', () => {
    const p = puedeAsignar({ id: 4, roleKey: 'ing_campo', email: 'campo@nexara.com.mx', permissions: P('vehicles.request', 'tools.request', 'stock.manage') });
    expect(asignaAlgo(p)).toBe(false);
    expect(asignaAlgo(puedeAsignar(null))).toBe(false);
  });
});
