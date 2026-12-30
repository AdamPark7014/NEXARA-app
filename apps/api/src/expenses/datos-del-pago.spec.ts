import { leerDatosDelPago } from './datos-del-pago';
import { ExpensesService } from './expenses.service';

const AHORA = new Date('2026-12-31T02:00:00.000Z'); // 30 de diciembre, 20:00 en México

describe('leerDatosDelPago', () => {
  it('sin cuerpo o vacío no pide nada: las apps anteriores siguen marcando pagado', () => {
    expect(leerDatosDelPago(undefined, AHORA)).toEqual({});
    expect(leerDatosDelPago({ fechaPago: ' ', formaPago: '', referenciaPago: '' }, AHORA)).toEqual({});
  });

  it('guarda el día, la forma y la referencia', () => {
    expect(leerDatosDelPago({ fechaPago: '2026-12-30', formaPago: 'transferencia', referenciaPago: ' 8841 ' }, AHORA)).toEqual({
      fechaPago: '2026-12-30',
      formaPago: 'TRANSFERENCIA',
      referenciaPago: '8841',
    });
  });

  it('el día es el de la empresa: mañana no vale aunque en UTC ya sea mañana', () => {
    expect(() => leerDatosDelPago({ fechaPago: '2026-12-31' }, AHORA)).toThrow('futura');
  });

  it('niega lo que no se entiende', () => {
    expect(() => leerDatosDelPago({ fechaPago: '2026-02-30' }, AHORA)).toThrow('no se entiende');
    expect(() => leerDatosDelPago({ fechaPago: '30/12/2026' }, AHORA)).toThrow('no se entiende');
    expect(() => leerDatosDelPago({ formaPago: 'BITCOIN' }, AHORA)).toThrow('no existe');
    expect(() => leerDatosDelPago({ referenciaPago: 'x'.repeat(61) }, AHORA)).toThrow('60');
  });
});

describe('marcar pagado un gasto', () => {
  function armar(extra: Record<string, unknown> = {}) {
    let fila: any = {
      id: 8, companyId: 1, isAdministrative: true, deletedAt: null, estatusPago: 'Aprobado', montoSolicitado: 1500,
      fechaGasto: new Date('2026-12-20T18:00:00.000Z'), fechaSolicitud: new Date('2026-12-20T18:00:00.000Z'), journalEntryId: null, ...extra,
    };
    const expense = {
      findFirst: jest.fn(async () => ({ ...fila })),
      updateMany: jest.fn(async ({ data }: any) => {
        fila = { ...fila, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) };
        return { count: 1 };
      }),
    };
    const accounting = { postOperationalDisbursement: jest.fn(async (_: any) => ({ id: 30, entryNumber: 'JE-1' })) };
    const servicio = Object.assign(Object.create(ExpensesService.prototype), {
      prisma: { expense }, accounting, audit: { log: jest.fn(async () => undefined) }, anotarCambio: jest.fn(), avisar: jest.fn(),
    }) as ExpensesService;
    return { servicio, accounting, fila: () => fila };
  }

  it('queda quién, cuándo y con qué, y la póliza sale con el día del pago', async () => {
    const t = armar();
    await t.servicio.markPagado(8, 12, 1, undefined, { fechaPago: '2026-12-28', formaPago: 'EFECTIVO', referenciaPago: 'Caja 2' });
    expect(t.fila()).toMatchObject({ estatusPago: 'Pagado', pagadoPorId: 12, formaPago: 'EFECTIVO', referenciaPago: 'Caja 2' });
    expect(t.fila().fechaPago.toISOString()).toBe('2026-12-28T00:00:00.000Z');
    expect(t.accounting.postOperationalDisbursement.mock.calls[0]![0].date).toBe('2026-12-28');
  });

  it('una app anterior no manda nada: se guarda el día en que se marcó y la póliza conserva la fecha del gasto', async () => {
    const t = armar();
    await t.servicio.markPagado(8, 12, 1);
    expect(t.fila().fechaPago).toBeInstanceOf(Date);
    expect(t.fila().formaPago).toBeNull();
    expect(t.accounting.postOperationalDisbursement.mock.calls[0]![0].date).toEqual(new Date('2026-12-20T18:00:00.000Z'));
  });

  it('un segundo toque no cambia quién lo pagó ni cuándo', async () => {
    const pagado = { estatusPago: 'Pagado', journalEntryId: 30, pagadoPorId: 12, fechaPago: new Date('2026-12-28T00:00:00.000Z'), formaPago: 'EFECTIVO' };
    const t = armar(pagado);
    await t.servicio.markPagado(8, 44, 1, undefined, { formaPago: 'CHEQUE' });
    expect(t.fila()).toMatchObject(pagado);
  });
});
