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

  it('a los demás no les quita nada', () => {
    expect(recortarExternas(nav(), { email: 'ivan@nexara.com.mx', roleKey: 'ing_campo' })).toEqual(nav());
  });
});
