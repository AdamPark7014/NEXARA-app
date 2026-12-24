import 'reflect-metadata';
import { ControlNominaService } from '../employee-payments/control-nomina.service.js';
import { pagadosSinCubrir } from './destino-gasto.js';
import { depositoConNomina, porDepositar, reembolsosCerrados } from './pagado-por-nomina.js';
import { PanelGastosService } from './panel-gastos.service.js';
import { ViaticosService } from './viaticos.service.js';

/** 24-12-2026: un viático autorizado entraba a la nómina por sus tickets y después se podía depositar completo otra vez. */
const detalle = (...t: Array<[number, number]>) => ({
  viaticosDetalle: [...t.map(([id, monto]) => ({ id, concepto: 'Reembolso · COMIDA', monto })), { id: 900, concepto: 'Gasolina', monto: 50 }],
});
const semana = (estado: string, snapshot: unknown, pagoId: number | null = 70) => ({ pagoId, snapshot, semana: { estado } });

describe('reembolsosCerrados', () => {
  const pagos = (s: string) => new Map([[70, s]]);
  it('cuenta los tickets de una semana cerrada, no los viáticos viejos', () => {
    expect([...reembolsosCerrados([semana('CERRADA', detalle([1, 600]))], pagos('Borrador'))]).toEqual([[1, 600]]);
  });
  it('una semana reabierta solo cuenta si su pago ya salió', () => {
    expect(reembolsosCerrados([semana('BORRADOR', detalle([1, 600]))], pagos('Borrador')).size).toBe(0);
    expect(reembolsosCerrados([semana('BORRADOR', detalle([1, 600]))], pagos('Pagado')).size).toBe(1);
  });
  it('sin pago o con el pago anulado no se le ha devuelto nada', () => {
    expect(reembolsosCerrados([semana('CERRADA', detalle([1, 600]), null)], pagos('Pagado')).size).toBe(0);
    expect(reembolsosCerrados([semana('CERRADA', detalle([1, 600]))], pagos('Anulado')).size).toBe(0);
    expect(reembolsosCerrados([semana('CERRADA', null)], pagos('Pagado')).size).toBe(0);
  });
  it('lo que falta por depositar nunca es negativo ni pierde centavos', () => {
    expect(porDepositar(1000.3, 600.1)).toBe(400.2);
    expect(porDepositar(500, 600)).toBe(0);
  });
});

function armar(porNomina: Array<[number, number]>) {
  const v: any = {
    id: 50, usuarioId: 3, companyId: 7, estatus: 'Aprobado', montoSolicitado: 1200, montoAprobado: 1000, montoComprobado: null,
    approvalTrail: [], journalEntryId: null, contabilidadRef: null, fechaSolicitud: new Date('2026-12-10T15:00:00Z'), motivo: 'Viaje', destino: 'OPERATIVO',
    User: { id: 3, nombre: 'Iván' }, tickets: [],
  };
  const prisma: any = {
    viatico: {
      findFirst: jest.fn(async () => ({ ...v })),
      findUnique: jest.fn(async () => ({ ...v })),
      findMany: jest.fn(async () => [{ ...v }]),
      updateMany: jest.fn(async ({ data }: any) => {
        for (const [k, x] of Object.entries(data)) if (x !== undefined) v[k] = x;
        return { count: 1 };
      }),
    },
    viaticoTicket: { findMany: jest.fn(async () => porNomina.map(([id]) => ({ id, viaticoId: 50, usuarioId: 3 }))) },
    nominaPagoPeriodo: { findMany: jest.fn(async () => []), count: jest.fn(async () => 0) },
    nominaSemanaFila: { findMany: jest.fn(async () => [semana('CERRADA', detalle(...porNomina))]) },
    employeePayment: { findMany: jest.fn(async () => [{ id: 70, status: 'Pagado' }]) },
  };
  const poliza = jest.fn(async (_: any) => ({ id: 9, entryNumber: 'POL-9' }));
  const avisa = { notifyViaticReview: jest.fn(async () => undefined) };
  const s = new ViaticosService(prisma, avisa as any, { subscribe: jest.fn() } as any, { postOperationalDisbursement: poliza } as any, { log: jest.fn(async () => undefined) } as any);
  return { s, v, prisma, poliza, avisa };
}

describe('markPagado · lo que la nómina ya devolvió', () => {
  it('sin nada en nómina se paga completo, como siempre', async () => {
    const { s, v, poliza } = armar([]);
    await s.markPagado(50, 8, 7, { comprobanteUrl: '/uploads/viatics/a.jpg' });
    expect(poliza.mock.calls[0]![0]).toMatchObject({ amount: 1000 });
    expect(v).toMatchObject({ estatus: 'Pagado', approvalTrail: [] });
  });

  it('con parte en nómina no acepta el pago completo y dice cuánto depositar', async () => {
    const { s, v, poliza } = armar([[1, 600]]);
    await expect(s.markPagado(50, 8, 7, { comprobanteUrl: '/uploads/viatics/a.jpg' })).rejects.toThrow(/\$600\.00.*deposita solo \$400\.00/);
    expect(poliza).not.toHaveBeenCalled();
    expect(v.estatus).toBe('Aprobado');
  });

  it('con el resto exacto se paga: la póliza sale por el resto y queda anotado', async () => {
    const { s, v, poliza, avisa } = armar([[1, 600]]);
    await s.markPagado(50, 8, 7, { comprobanteUrl: '/uploads/viatics/a.jpg', monto: 400 });
    expect(poliza.mock.calls[0]![0]).toMatchObject({ amount: 400 });
    expect(depositoConNomina(v.approvalTrail)).toEqual({ monto: 400, porNomina: [{ id: 1, monto: 600 }] });
    expect(avisa.notifyViaticReview).toHaveBeenCalledWith(3, 50, 'paid', 400);
  });

  it('si la nómina ya devolvió todo se cierra sin depósito, sin póliza y sin avisar de un dinero que no llegó', async () => {
    const { s, v, poliza, avisa } = armar([[1, 600], [2, 400]]);
    await s.markPagado(50, 8, 7, { comprobanteUrl: null });
    expect(v.estatus).toBe('Pagado');
    expect(poliza).not.toHaveBeenCalled();
    expect(avisa.notifyViaticReview).not.toHaveBeenCalled();
  });

  it('si hay que depositar, sin comprobante no se registra', async () => {
    const { s } = armar([]);
    await expect(s.markPagado(50, 8, 7, { comprobanteUrl: null })).rejects.toThrow('Sube el comprobante');
  });

  it('el panel y el detalle dicen cuánto falta depositar', async () => {
    const { s, prisma } = armar([[1, 600]]);
    const p = await new PanelGastosService(prisma).panel(7, {});
    expect(p.filas[0]).toMatchObject({ monto: 1000, pagadoPorNomina: 600, porDepositar: 400, desglose: 'Por nómina ya se le pagaron $600.00 · Deposita $400.00' });
    expect(p.resumen.montoPorPagar).toBe(400);
    expect(await s.findOne(50, { id: 8, isSuperAdmin: true }, 7)).toMatchObject({ pagadoPorNomina: 600, porDepositar: 400 });
  });
});

describe('la nómina después de ese depósito', () => {
  const v = {
    id: 50, estatus: 'Pagado', montoAprobado: 1000, montoSolicitado: 1000,
    approvalTrail: [{ action: 'deposito', monto: 400, porNomina: [{ id: 1, monto: 600 }] }],
  };
  const t = (id: number, monto: number, dia: string) => ({ id, monto, fechaHora: new Date(`2026-12-${dia}T18:00:00Z`), usuarioId: 3, tipo: 'COMIDA', estado: 'APROBADO', notas: null, viaticoId: 50, viatico: v });
  const todos = [t(1, 600, '08'), t(2, 500, '15')];
  const semanaDe = (gte: string, lte: string) => {
    const findMany = jest.fn(async ({ where }: any) => todos.filter((x) => (where.viaticoId ? true : x.fechaHora >= where.fechaHora.gte && x.fechaHora <= where.fechaHora.lte)));
    const s = new ControlNominaService({ viaticoTicket: { findMany } } as any, {} as any, {} as any, {} as any);
    return (s as any).ticketsPorReembolsar(7, { in: [3] }, { gte: new Date(gte), lte: new Date(lte) }) as Promise<any[]>;
  };
  it('la semana donde ya se reembolsó no cambia si se vuelve a calcular', async () => {
    expect((await semanaDe('2026-12-07', '2026-12-14')).map((x) => [x.id, x.monto])).toEqual([[1, 600]]);
  });
  it('un ticket nuevo se mide contra lo que sí se depositó', async () => {
    expect((await semanaDe('2026-12-14', '2026-12-21')).map((x) => [x.id, x.monto])).toEqual([[2, 100]]);
  });
  it('si el pago se reabrió después, ese depósito ya no cuenta', () => {
    expect(depositoConNomina([...v.approvalTrail, { action: 'revert' }])).toBeNull();
  });
});

describe('pagadosSinCubrir', () => {
  it('trae los que van a medias, y deja fuera los ya cubiertos', async () => {
    const f = (id: number, montoComprobado: number | null) => ({ id, montoComprobado, montoAprobado: 1000, montoSolicitado: 1200 });
    const findMany = jest.fn(async () => [f(1, null), f(2, 500), f(3, 1000)]);
    expect(await pagadosSinCubrir({ viatico: { findMany } }, 7)).toEqual([1, 2]);
  });
});
