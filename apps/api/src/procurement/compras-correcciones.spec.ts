import { BadRequestException } from '@nestjs/common';
import { ProcurementService } from './procurement.service.js';

function crear(prisma: Record<string, unknown>) {
  const servicio = Object.create(ProcurementService.prototype) as ProcurementService & Record<string, unknown>;
  Object.assign(servicio, { prisma });
  return servicio;
}

describe('Compras: errores que antes pasaban callados', () => {
  it('una orden sin artículos, sin cantidad o sin descripción no se crea y dice qué falta', async () => {
    const s = crear({});
    const orden = (items: unknown[]) =>
      s.createPurchaseOrder({ supplierName: 'Proveedor de prueba', orderDate: '2026-12-24', companyId: 1, items: items as never }, 1);
    await expect(orden([])).rejects.toThrow('Agrega al menos un artículo');
    await expect(orden([{ description: ' ', quantity: 1, unitPrice: 5 }])).rejects.toThrow('necesita su descripción');
    await expect(orden([{ description: 'Cable', quantity: 0, unitPrice: 5 }])).rejects.toThrow('Cable: escribe cuántas piezas');
    await expect(orden([{ description: 'Cable', quantity: 2, unitPrice: -1 }])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('el RFC vacío se borra; si no viene, no se toca', async () => {
    const upsert = jest.fn().mockResolvedValue({});
    const s = crear({ supplier: { upsert }, companyProfile: { findFirst: jest.fn().mockResolvedValue({ id: 1 }) } });
    await s.createSupplier({ name: 'Proveedor de prueba', rfc: '' }, 1);
    await s.createSupplier({ name: 'Proveedor de prueba' }, 1);
    expect(upsert.mock.calls[0][0].update.rfc).toBeNull();
    expect(upsert.mock.calls[1][0].update.rfc).toBeUndefined();
  });

  it('guardar solo el precio conserva la nota de la línea', async () => {
    const update = jest.fn().mockResolvedValue({});
    const s = crear({
      purchaseRFQ: { findFirst: jest.fn().mockResolvedValue({ id: 1, companyId: 1, status: 'QUOTED' }) },
      purchaseRFQLine: { findFirst: jest.fn().mockResolvedValue({ id: 2 }), update },
    });
    (s as Record<string, unknown>).getRfq = jest.fn();
    await s.submitRfqQuote(1, 2, { unitPrice: 10 }, 1);
    expect(update.mock.calls[0][0].data).not.toHaveProperty('notes');
    await s.submitRfqQuote(1, 2, { unitPrice: 10, notes: '' }, 1);
    expect(update.mock.calls[1][0].data.notes).toBeNull();
  });

  it('quien no dijo sus días de entrega no gana «entrega más rápida»', async () => {
    const s = crear({});
    const linea = (supplierId: number, leadTimeDays: number | null) => ({ supplierId, supplier: { name: `P${supplierId}` }, unitPrice: 1, quantity: 1, leadTimeDays });
    (s as Record<string, unknown>).getRfq = jest.fn().mockResolvedValue({ lines: [linea(1, null), linea(2, 4)] });
    const metodo = Object.getOwnPropertyNames(ProcurementService.prototype).find((n) => /compar/i.test(n))!;
    const r = await (s as unknown as Record<string, (id: number, c: number) => Promise<{ bestLeadTimeSupplierId: number | null }>>)[metodo](1, 1);
    expect(r.bestLeadTimeSupplierId).toBe(2);
  });
});
