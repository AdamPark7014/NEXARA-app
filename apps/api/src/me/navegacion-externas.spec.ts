import { recortarExternas } from './navegacion-externas.js';

const nav = () => ({
  webModuleIds: ['asistencias', 'attendance', 'lunch-breaks', 'pizarra', 'gestion-viaticos'],
  moduleKeys: ['asistencias', 'attendance', 'lunch-breaks', 'my-lunch-breaks', 'pizarra', 'gestion-viaticos'],
  hiddenModuleIds: [] as string[],
});

describe('menú de las externas (Adam, 17-12-2026)', () => {
  it('Liz: sin asistencias ni comidas; sí sus viáticos y vehículos', () => {
    const r = recortarExternas(nav(), { email: 'lizeth.antonio@nexara.com.mx', roleKey: 'coord_admin' });
    expect(r.webModuleIds).toEqual(['pizarra', 'gestion-viaticos']);
    expect(r.moduleKeys).toEqual(['pizarra', 'gestion-viaticos']);
    expect(r.hiddenModuleIds).toEqual(expect.arrayContaining(['asistencias', 'my-lunch-breaks']));
  });

  it('Tere: supervisa la asistencia de todos, pero no registra su comida', () => {
    const r = recortarExternas(nav(), { email: 'tere.garcia@nexara.com.mx', roleKey: 'rh' });
    expect(r.webModuleIds).toContain('asistencias');
    expect(r.moduleKeys).not.toContain('my-lunch-breaks');
  });

  it('a los demás no les quita nada', () => {
    expect(recortarExternas(nav(), { email: 'ivan@nexara.com.mx', roleKey: 'ing_campo' })).toEqual(nav());
  });
});
