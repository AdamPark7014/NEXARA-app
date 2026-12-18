import { papelEnProyecto } from './mi-papel.js';

/**
 * Adam, 18-12-2026: «que un proyecto solo vea lo que tiene que ver». Quien lleva el proyecto (responsable, quien lo
 * cotizó o lo vendió) y la dirección lo gestionan y ven su dinero; los demás (Liz, Luis, el equipo) lo ven sin
 * botones y sin dinero, solo con su parte. La contadora ve el dinero, sin gestionarlo.
 */
describe('papelEnProyecto', () => {
  const p = { responsableId: 5, vendorId: 7, cotizacion: { createdById: 8 }, cotizacionesLigadas: [{ createdById: 9 }] };

  it('el responsable, quien vendió y quien cotizó gestionan y ven el dinero', () => {
    for (const id of [5, 7, 8, 9]) expect(papelEnProyecto({ id, roleKey: 'coord_operaciones' }, p)).toEqual({ gestiona: true, veDinero: true });
  });

  it('la dirección gestiona todos', () => {
    expect(papelEnProyecto({ id: 1, isSuperAdmin: true }, p)).toEqual({ gestiona: true, veDinero: true });
    expect(papelEnProyecto({ id: 2, roleKey: 'ceo' }, p)).toEqual({ gestiona: true, veDinero: true });
  });

  it('Liz y el equipo lo ven sin gestionarlo ni ver su dinero', () => {
    expect(papelEnProyecto({ id: 30, roleKey: 'coord_admin', email: 'lizeth.antonio@nexara.com.mx' }, p)).toEqual({ gestiona: false, veDinero: false });
    expect(papelEnProyecto({ id: 32, roleKey: 'ing_campo' }, p)).toEqual({ gestiona: false, veDinero: false });
  });

  it('Luis gestiona todos los proyectos y ve el dinero solo de los que lleva (18-12)', () => {
    expect(papelEnProyecto({ id: 31, roleKey: 'dir_operaciones' }, p)).toEqual({ gestiona: true, veDinero: false });
    expect(papelEnProyecto({ id: 5, roleKey: 'dir_operaciones' }, p)).toEqual({ gestiona: true, veDinero: true });
  });

  it('la contadora ve el dinero sin gestionarlo', () => {
    expect(papelEnProyecto({ id: 24, roleKey: 'contabilidad' }, p)).toEqual({ gestiona: false, veDinero: true });
  });
});
