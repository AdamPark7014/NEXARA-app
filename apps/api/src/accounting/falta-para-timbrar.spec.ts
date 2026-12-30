import { AccountingService } from './accounting.service.js';
import { faltaParaTimbrar } from './falta-para-timbrar.js';

/** Lo que frena el timbrado es lo mismo que se enseña antes de intentarlo, y un borrador no se cobra. */
describe('lo que le falta a una factura para timbrarse', () => {
  const completa = {
    receptorRfc: 'XAXX010101000', receptorZipCode: '72000', receptorRegime: 'R601', emisorRfc: 'XAXX010101000', emisorRegime: 'R601', cfdiUsage: 'G03',
    items: [{ satProductKey: '72151605', satUnitKey: 'E48' }],
  };

  it('completa, nada', () => {
    expect(faltaParaTimbrar(completa, '72000')).toEqual([]);
  });

  it('sin datos del cliente ni conceptos, lo dice todo', () => {
    const falta = faltaParaTimbrar({ ...completa, receptorRfc: null, receptorZipCode: null, items: [] }, null);
    expect(falta.map((f) => f.split(' (')[0])).toEqual(['RFC del receptor', 'CP fiscal del receptor', 'al menos un concepto', 'CP fiscal del emisor']);
  });

  it('un concepto sin claves del SAT también frena', () => {
    expect(faltaParaTimbrar({ ...completa, items: [{ satProductKey: null, satUnitKey: 'E48' }] }, '72000')[0]).toContain('1 concepto');
  });
});

describe('cobrar un borrador', () => {
  const servicio = (factura: object) => {
    const tx: any = { $executeRaw: jest.fn(), invoice: { findFirst: jest.fn().mockResolvedValue(factura), updateMany: jest.fn() }, payment: { create: jest.fn() } };
    const s: any = Object.create(AccountingService.prototype);
    s.prisma = { $transaction: (f: any) => f(tx) };
    s.assertDateNotInClosedPeriod = jest.fn();
    return { s, tx };
  };

  it('no se puede: saldría de borrador y ya no habría cómo timbrarlo', async () => {
    const { s, tx } = servicio({ id: 1, type: 'ACCOUNTS_RECEIVABLE', status: 'DRAFT', cfdiUuid: null, paidAmount: 0, totalAmount: 100 });
    await expect(s.registerPayment({ invoiceId: 1, amount: 100, paymentDate: '2026-12-30' }, 9, 1)).rejects.toThrow('Primero timbra la factura');
    expect(tx.payment.create).not.toHaveBeenCalled();
  });
});
