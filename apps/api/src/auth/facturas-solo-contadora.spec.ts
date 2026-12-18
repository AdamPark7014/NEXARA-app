import { AuthService } from './auth.service';
import { PERMISSIONS } from '../common/permissions.js';

/** 10.7 (Adam, 13-12-2026): «En temas de facturas, que lo tenga la contadora y ya». */
describe('Facturas solo la contadora (y dirección)', () => {
  const service = new AuthService({} as any, {} as any);
  const perms = (email: string, roleKey: string) => service.resolveUserPermissions({ email, roleKey } as any, false);

  it('la contadora (Mesa contable por correo) factura', () => {
    const p = perms('finanzas@nexara.com.mx', 'administrativo');
    expect(p).toContain(PERMISSIONS.INVOICING_VIEW);
    expect(p).toContain(PERMISSIONS.INVOICING_MANAGE);
  });

  it('dirección factura', () => {
    expect(perms('direccion@ejemplo.test', 'ceo')).toContain(PERMISSIONS.INVOICING_MANAGE);
  });

  it.each(['coord_admin', 'dir_admin', 'rh', 'dir_operaciones', 'administrativo'])('%s no ve ni hace facturas', (rol) => {
    const p = perms('alguien@ejemplo.test', rol);
    expect(p).not.toContain(PERMISSIONS.INVOICING_VIEW);
    expect(p).not.toContain(PERMISSIONS.INVOICING_MANAGE);
  });

  it('administración conserva su contabilidad (viáticos, gastos)', () => {
    expect(perms('alguien@ejemplo.test', 'coord_admin')).toContain(PERMISSIONS.CONTABILIDAD_VIEW);
  });
});
