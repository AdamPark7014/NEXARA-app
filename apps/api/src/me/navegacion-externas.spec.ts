import { recortarExternas } from './navegacion-externas.js';

const nav = () => ({
  webModuleIds: ['asistencias', 'attendance', 'lunch-breaks', 'pizarra', 'ops-my-activities', 'ops-activities', 'gestion-viaticos', 'erp-vehiculos'],
  moduleKeys: ['asistencias', 'attendance', 'lunch-breaks', 'my-lunch-breaks', 'pizarra', 'ops-my-evidences', 'gestion-viaticos'],
  hiddenModuleIds: [] as string[],
});

describe('menú de las externas (Adam, 17-12-2026)', () => {
  it('Liz: sin asistencias, comidas ni actividades (18-12: «tampoco tiene que meter cosas de actividades»); sí sus viáticos y vehículos', () => {
    const r = recortarExternas(nav(), { email: 'lizeth.antonio@nexara.com.mx', roleKey: 'coord_admin' });
    expect(r.webModuleIds).toEqual(['gestion-viaticos', 'erp-vehiculos']);
    expect(r.moduleKeys).toEqual(['gestion-viaticos']);
    expect(r.hiddenModuleIds).toEqual(expect.arrayContaining(['asistencias', 'my-lunch-breaks']));
  });

  it('Tere: supervisa la asistencia de todos, pero no registra su comida', () => {
    const r = recortarExternas(nav(), { email: 'tere.garcia@nexara.com.mx', roleKey: 'rh' });
    expect(r.webModuleIds).toContain('asistencias');
    expect(r.webModuleIds).toContain('pizarra');
    expect(r.moduleKeys).not.toContain('my-lunch-breaks');
  });

  // Adam, 18-12-2026: Tere «no ve precios ni cotizaciones», y las externas no hacen salidas propias. Su menú (web y
  // apps) traía Cotizaciones, Ventas y el tablero ejecutivo, y Vehículos/Viáticos propios que al abrir decían 403.
  it('Tere: sin cotizaciones, ventas ni tablero ejecutivo; sin vehículos ni viáticos propios; conserva Nómina y RH', () => {
    const conDinero = {
      webModuleIds: ['crm-quotes', 'crm-opportunities', 'crm-pipeline', 'executive', 'erp-vehiculos', 'ops-my-vehicles', 'ops-vehicles', 'ops-my-viatics', 'ops-viatics', 'viatics-admin', 'employee-payments', 'hr', 'pizarra'],
      moduleKeys: ['cotizaciones', 'ventas', 'gestion-vendedores', 'executive', 'erp-vehiculos', 'my-vehicles', 'vehicles', 'my-viatics', 'viatics', 'employee-payments', 'hr', 'pizarra'],
      hiddenModuleIds: [] as string[],
    };
    const r = recortarExternas(conDinero, { email: 'tere.garcia@nexara.com.mx', roleKey: 'rh' });
    expect(r.webModuleIds).toEqual(['employee-payments', 'hr', 'pizarra']);
    expect(r.moduleKeys).toEqual(['employee-payments', 'hr', 'pizarra']);
    expect(r.hiddenModuleIds).toEqual(expect.arrayContaining(['crm-quotes', 'cotizaciones', 'erp-vehiculos', 'my-viatics']));
  });

  it('Liz conserva sus viáticos y vehículos (Adam, 18-12: puede pedir viáticos para ella)', () => {
    const r = recortarExternas(
      { webModuleIds: ['erp-vehiculos', 'ops-my-viatics', 'viatics-admin'], moduleKeys: ['my-viatics', 'vehicles'], hiddenModuleIds: [] },
      { email: 'lizeth.antonio@nexara.com.mx', roleKey: 'coord_admin' },
    );
    expect(r.webModuleIds).toEqual(['erp-vehiculos', 'ops-my-viatics', 'viatics-admin']);
    expect(r.moduleKeys).toEqual(['my-viatics', 'vehicles']);
  });

  // Adam, 18-12-2026 (tarjeta del menú de Liz → «Quitar solo Cotizaciones»): conserva Proyectos.
  it('Liz: sin Cotizaciones, con Proyectos', () => {
    const r = recortarExternas(
      { webModuleIds: ['crm-quotes', 'erp-cotizaciones', 'erp-proyectos', 'gestion-viaticos'], moduleKeys: ['cotizaciones', 'erp-proyectos'], hiddenModuleIds: [] },
      { email: 'lizeth.antonio@nexara.com.mx', roleKey: 'coord_admin' },
    );
    expect(r.webModuleIds).toEqual(['erp-proyectos', 'gestion-viaticos']);
    expect(r.moduleKeys).toEqual(['erp-proyectos']);
    expect(r.hiddenModuleIds).toEqual(expect.arrayContaining(['erp-cotizaciones', 'cotizaciones']));
  });

  it('a los demás no les quita nada', () => {
    expect(recortarExternas(nav(), { email: 'ivan@nexara.com.mx', roleKey: 'ing_campo' })).toEqual(nav());
  });
});
