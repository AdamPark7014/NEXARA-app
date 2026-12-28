import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { InvoicesController } from '../accounting/invoices.controller';
import { PERMISSIONS } from '../common/permissions.js';
import { RbacGuard } from '../common/rbac.guard';
import { checkUrlAccess } from '../common/rbac/url-matrix';

/**
 * Adam (24-12-2026): «Mónica y todos administrativos deben poder facturar».
 * Reemplaza la regla del 13-12-2026 (10.7, solo la contadora).
 */
describe('Quién factura', () => {
  const service = new AuthService({} as any, {} as any);
  const perms = (email: string, roleKey: string) => service.resolveUserPermissions({ email, roleKey } as any, false);

  beforeAll(() => {
    // La sesión (JWT) no es lo que se prueba aquí: solo los permisos.
    jest.spyOn(Object.getPrototypeOf(RbacGuard.prototype), 'canActivate').mockResolvedValue(true);
  });
  afterAll(() => {
    jest.restoreAllMocks();
  });

  /** Ruta real de cada método: el guard revisa la matriz de URLs y además el permiso del controlador. */
  const RUTAS = {
    stamp: ['POST', '/api/accounting/invoices/42/stamp'],
    financialDashboard: ['GET', '/api/accounting/invoices/financial-dashboard'],
    financeInsights: ['GET', '/api/accounting/invoices/insights'],
    descargaMasivaStatus: ['GET', '/api/accounting/invoices/sat/descarga-masiva'],
    solicitarDescargaMasiva: ['POST', '/api/accounting/invoices/sat/descarga-masiva/solicitudes'],
  } as const;

  /** ¿El guard deja a esta persona llamar a este método del controlador real? */
  async function pasa(email: string, roleKey: string, metodo: keyof typeof RUTAS): Promise<boolean> {
    const [method, url] = RUTAS[metodo];
    const request = { user: { id: 1, email, roleKey, permissions: perms(email, roleKey) }, method, url, originalUrl: url };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => InvoicesController.prototype[metodo],
      getClass: () => InvoicesController,
    } as unknown as ExecutionContext;
    try {
      return (await new RbacGuard(new Reflector()).canActivate(ctx)) === true;
    } catch (error) {
      if (error instanceof ForbiddenException) return false;
      throw error;
    }
  }

  it.each([
    ['contadora (Mesa contable por correo)', 'finanzas@nexara.com.mx', 'administrativo'],
    ['administrativo', 'alguien@ejemplo.test', 'administrativo'],
    ['dirección administrativa', 'alguien@ejemplo.test', 'dir_admin'],
    ['contabilidad', 'alguien@ejemplo.test', 'contabilidad'],
  ])('%s ve, crea y timbra facturas', async (_quien, email, rol) => {
    const p = perms(email, rol);
    expect(p).toContain(PERMISSIONS.INVOICING_VIEW);
    expect(p).toContain(PERMISSIONS.INVOICING_MANAGE);
    expect(await pasa(email, rol, 'stamp')).toBe(true);
  });

  it('dirección conserva sus permisos de facturación', () => {
    const p = perms('alguien@ejemplo.test', 'ceo');
    expect(p).toContain(PERMISSIONS.INVOICING_VIEW);
    expect(p).toContain(PERMISSIONS.INVOICING_MANAGE);
  });

  it.each(['coord_admin', 'rh', 'dir_operaciones', 'coord_operaciones', 'tecnico'])('%s no ve ni hace facturas', async (rol) => {
    const p = perms('alguien@ejemplo.test', rol);
    expect(p).not.toContain(PERMISSIONS.INVOICING_VIEW);
    expect(p).not.toContain(PERMISSIONS.INVOICING_MANAGE);
    expect(await pasa('alguien@ejemplo.test', rol, 'stamp')).toBe(false);
  });

  it('las rutas de administrativo llegan a la factura completa: listado, alta, timbrado y cobro', () => {
    const abre = (url: string, m: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET') => checkUrlAccess('administrativo', url, m).allowed;
    expect(abre('/erp/invoicing')).toBe(true);
    expect(abre('/erp/invoicing/42')).toBe(true);
    expect(abre('/api/accounting/invoices')).toBe(true);
    expect(abre('/api/accounting/invoices', 'POST')).toBe(true);
    expect(abre('/api/accounting/invoices/42/stamp', 'POST')).toBe(true);
    expect(abre('/api/accounting/invoices/42/payments', 'POST')).toBe(true);
    // Descarta su borrador; el servicio no deja borrar una timbrada ni con pagos.
    expect(abre('/api/accounting/invoices/42', 'DELETE')).toBe(true);
  });

  it('facturar no abre el dinero de la empresa: ni resumen financiero, ni descarga del SAT, ni pólizas, ni bancos', async () => {
    const p = perms('alguien@ejemplo.test', 'administrativo');
    for (const permiso of [PERMISSIONS.ACCOUNTING_VIEW, PERMISSIONS.BANKING_VIEW]) {
      expect(p).not.toContain(permiso);
    }
    for (const metodo of ['financialDashboard', 'financeInsights', 'descargaMasivaStatus', 'solicitarDescargaMasiva'] as const) {
      expect(await pasa('alguien@ejemplo.test', 'administrativo', metodo)).toBe(false);
      expect(await pasa('finanzas@nexara.com.mx', 'administrativo', metodo)).toBe(true);
    }
  });

  it('coordinación administrativa tampoco llega a la descarga masiva del SAT', async () => {
    expect(await pasa('alguien@ejemplo.test', 'coord_admin', 'descargaMasivaStatus')).toBe(false);
    expect(await pasa('alguien@ejemplo.test', 'coord_admin', 'solicitarDescargaMasiva')).toBe(false);
  });

  it('coordinación administrativa paga viáticos sin ver la contabilidad (Adam, 28-12-2026)', () => {
    const suyos = perms('alguien@ejemplo.test', 'coord_admin');
    expect(suyos).toContain(PERMISSIONS.VIATICS_PAY);
    expect(suyos).not.toContain(PERMISSIONS.CONTABILIDAD_VIEW);
    expect(suyos).not.toContain(PERMISSIONS.CONTABILIDAD_MANAGE);
  });
});
