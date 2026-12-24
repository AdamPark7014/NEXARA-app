import { ForbiddenException } from '@nestjs/common';
import { BillingController } from './billing.controller.js';
import { CompanyApiKeysController } from './company-api-keys.controller.js';

/** Quien administra la configuración por otra razón (coordinación, administración) no maneja llaves ni el plan. */
describe('llaves de acceso y plan: solo dirección', () => {
  const coordinacion = { id: 4, roleKey: 'coord_admin', permissions: ['company.settings.manage'] };
  const direccion = { id: 2, roleKey: 'ceo', permissions: ['company.settings.manage'] };

  it('coordinación no lista, crea ni revoca llaves', async () => {
    const service = { list: jest.fn(), create: jest.fn(), revoke: jest.fn(), listCatalog: jest.fn() };
    const c = new CompanyApiKeysController(service as never, {} as never);
    expect(() => c.catalog(coordinacion)).toThrow(ForbiddenException);
    await expect(c.list(2, coordinacion)).rejects.toThrow(ForbiddenException);
    await expect(c.create(2, coordinacion, { name: 'x', scopes: ['scim'] })).rejects.toThrow('Las llaves de acceso las maneja Dirección.');
    expect(() => c.revoke(2, coordinacion, 1)).toThrow(ForbiddenException);
    for (const f of Object.values(service)) expect(f).not.toHaveBeenCalled();
    c.catalog(direccion);
    expect(service.listCatalog).toHaveBeenCalled();
  });

  it('coordinación no ve ni paga el plan', () => {
    const billing = { getPlan: jest.fn(), createCheckoutSession: jest.fn(), createPortalSession: jest.fn() };
    const c = new BillingController(billing as never);
    expect(() => c.get(2, coordinacion)).toThrow(ForbiddenException);
    expect(() => c.checkout(2, coordinacion, 5)).toThrow(ForbiddenException);
    expect(() => c.portal(2, coordinacion)).toThrow(ForbiddenException);
    for (const f of Object.values(billing)) expect(f).not.toHaveBeenCalled();
    c.get(2, direccion);
    expect(billing.getPlan).toHaveBeenCalledWith(2);
  });
});
