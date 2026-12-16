import { URL_MATRIX, VENTAS_URL_RULES } from '../common/rbac/url-matrix.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import { deriveModuleKeysFromPaths } from '../me/navigation-module-map.js';
import { reglasDeVentasPara } from './crm-reglas.js';

describe('Ventas en el menú', () => {
  it('la ruta /erp/ventas enciende el módulo «erp-ventas» en la web', () => {
    expect(deriveModuleKeysFromPaths(['/erp/ventas', '/erp/ventas/**']).webModuleIds).toContain('erp-ventas');
  });

  it('vendedor y coordinación de ventas lo traen por su puesto', () => {
    for (const rol of [ROLES.VENDEDOR, ROLES.COORD_VENTAS]) {
      expect(URL_MATRIX[rol].map((r) => r.path)).toEqual(expect.arrayContaining(['/erp/ventas', '/erp/ventas/**']));
    }
  });

  it('alguien de campo con «También vende» recibe las rutas de Ventas; sin el acceso, no', () => {
    expect(reglasDeVentasPara({ id: 9, roleKey: 'ing_campo', accesos: ['ventas.vender'] })).toEqual(VENTAS_URL_RULES);
    expect(reglasDeVentasPara({ id: 9, roleKey: 'ing_campo', accesos: [] })).toEqual([]);
    expect(reglasDeVentasPara(null)).toEqual([]);
  });

  it('quien ya lo trae por su puesto no lo recibe dos veces', () => {
    expect(reglasDeVentasPara({ id: 4, roleKey: 'vendedor', accesos: ['ventas.vender'] })).toEqual([]);
  });

  it('dirección lo recibe aunque su lista de rutas no lo nombre', () => {
    expect(reglasDeVentasPara({ id: 1, roleKey: 'dir_admin' })).toEqual(VENTAS_URL_RULES);
  });
});
