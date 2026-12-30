import { conBaseDesechable } from '../../common/piloto/base-desechable';
import { CsdService } from '../../pac/csd.service.js';
import { FacturamaSimulado } from '../../pac/facturama-simulado.testing.js';
import { PacService } from '../../pac/pac.service.js';
import { AccountingService } from '../accounting.service.js';
import { FacturasEntregaService } from './facturas-entrega.service.js';

/**
 * El recorrido completo de una factura contra Postgres y un Facturama simulado por HTTP. Se salta sin
 * `NEXARA_PRUEBAS_URL` (ver `common/piloto/base-desechable.ts`). No timbra nada real: el servidor es de esta máquina.
 */
const HOY = new Date().toISOString().slice(0, 10);

conBaseDesechable('facturas con Facturama simulado', (base) => {
  const envPrevio = { ...process.env };
  let sim: FacturamaSimulado;
  let sat: { queryCfdiStatus: jest.Mock; isEfirmaConfigured: () => boolean };
  let s: AccountingService;
  let entrega: FacturasEntregaService;
  let empresa: number;
  let usuario: number;
  let cliente: number;

  beforeEach(async () => {
    sim = new FacturamaSimulado();
    process.env.PAC_PROVIDER = 'facturama';
    process.env.PAC_FALLBACK_TO_MOCK = '0';
    process.env.FACTURAMA_USER = 'usuario';
    process.env.FACTURAMA_PASSWORD = 'secreto';
    process.env.FACTURAMA_BASE_URL = await sim.abrir();
    delete process.env.BREVO_API_KEY;
    const pac = new PacService(new CsdService());
    sat = { isEfirmaConfigured: () => false, queryCfdiStatus: jest.fn(async () => ({ estado: 'Vigente', estatusCancelacion: 'En proceso' })) };
    const p: any = base.prisma;
    // Avisos y eventos: aquí no importan, solo que no estorben.
    const callado: any = new Proxy({}, { get: () => async () => undefined });
    let n = 0;
    const folio: any = { next: async () => `F-2026-${String(++n).padStart(4, '0')}` };
    s = new AccountingService(p, callado, pac, sat as any, folio, callado);
    entrega = new FacturasEntregaService(p, s, pac);
    empresa = (
      await base.prisma.companyProfile.create({
        data: { legalName: 'NEW ENGINEERING', rfc: 'NEE240925V73', fiscalRegime: '601', fiscalPostalCode: '72775', isPrimary: true },
      })
    ).id;
    const rol = await base.prisma.role.upsert({ where: { nombre: 'administrativo' }, update: {}, create: { nombre: 'administrativo' } });
    const area = await base.prisma.department.create({ data: { nombre: 'Administración', companyId: empresa } });
    usuario = (
      await base.prisma.user.create({
        data: { email: 'factura@ejemplo.test', passwordHash: 'x', nombre: 'Prueba', roleId: rol.id, departmentId: area.id },
      })
    ).id;
    await (s as any).ensureDefaultAccounts(empresa);
    cliente = (
      await base.prisma.salesClient.create({
        data: { name: 'Universidad', billingEmail: 'cliente@ejemplo.test', companyId: empresa } as any,
      })
    ).id;
  });
  afterEach(async () => {
    await sim.cerrar();
    process.env = { ...envPrevio };
  });

  /** La póliza se registra después de contestar: hay que esperarla antes de borrar la base. */
  const polizasListas = async () => {
    for (let i = 0; i < 60; i++) {
      const timbradas = await base.prisma.invoice.count({ where: { cfdiUuid: { not: null } } });
      if ((await base.prisma.journalEntry.count({ where: { reference: { startsWith: 'INV-STAMP-' } } })) >= timbradas) return;
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  /** Va dentro de la prueba y no en `afterEach`: la copia de la base se borra antes de los de este archivo. */
  const caso = (titulo: string, cuerpo: () => Promise<void>) =>
    it(titulo, async () => {
      try {
        await cuerpo();
      } finally {
        await polizasListas();
      }
    });
  const crear = (extra: any = {}) =>
    s.createInvoice(
      {
        type: 'ACCOUNTS_RECEIVABLE',
        issueDate: HOY,
        dueDate: HOY,
        clientId: cliente,
        cfdiUsage: 'G03',
        satPaymentForm: 'FP99',
        satPaymentMethod: 'PPD',
        emisorRfc: 'NEE240925V73',
        emisorName: 'NEW ENGINEERING',
        emisorRegime: 'R601',
        receptorRfc: 'URE180429TM6',
        receptorName: 'UNIVERSIDAD ROBOTICA ESPAÑOLA',
        receptorRegime: 'R601',
        receptorZipCode: '86991',
        companyId: empresa,
        items: [{ description: 'Instalación', quantity: 1, unitPrice: 1000, taxRate: 16, satProductKey: '72151605', satUnitKey: 'E48' }],
        ...extra,
      },
      usuario,
    );
  const leer = (id: number) => base.prisma.invoice.findUniqueOrThrow({ where: { id }, include: { payments: true } });

  caso('timbra, entrega PDF y XML, y la ficha no lleva el XML adentro', async () => {
    const f = await crear();
    const t: any = await s.stampInvoice(f.id, usuario, empresa);
    expect(t.cfdiUuid).toBe(sim.cfdis[0].Complement.TaxStamp.Uuid);
    expect(t.cfdiFolio).toBe(sim.cfdis[0].Folio);
    expect(((await s.getInvoicePdf(f.id, empresa)) as any).body.toString()).toContain('%PDF');
    const ficha: any = await s.getInvoiceFicha(f.id, empresa);
    expect(ficha).toMatchObject({ tieneXml: true, tienePdf: true, correoSugerido: 'cliente@ejemplo.test' });
    expect(ficha.cfdiXml).toBeUndefined();
    // Se perdió el XML al guardar: se vuelve a bajar.
    await base.prisma.invoice.update({ where: { id: f.id }, data: { cfdiXml: null } });
    expect((await s.getInvoiceXml(f.id, empresa)).body).toContain('TimbreFiscalDigital');
  });

  caso('se corta la red al timbrar: recupera el comprobante y no emite otro', async () => {
    sim.cortarAlTimbrar = true;
    const f = await crear();
    const t: any = await s.stampInvoice(f.id, usuario, empresa);
    expect(t.cfdiUuid).toBeTruthy();
    expect(sim.cfdis).toHaveLength(1);
  });

  caso('quedó a medias: a los minutos se retoma y no se duplica', async () => {
    const f = await crear();
    await s.stampInvoice(f.id, usuario, empresa);
    // Como si el servidor se hubiera reiniciado justo antes de guardar.
    await base.prisma.invoice.update({
      where: { id: f.id },
      data: { cfdiUuid: null, cfdiXml: null, pacDocumentId: null, status: 'STAMPING' },
    });
    await expect(s.stampInvoice(f.id, usuario, empresa)).rejects.toThrow(/en curso/);
    await base.prisma.$executeRaw`UPDATE invoices SET "updatedAt" = now() - interval '10 minutes' WHERE id = ${f.id}`;
    const t: any = await s.stampInvoice(f.id, usuario, empresa);
    expect(t.cfdiUuid).toBe(sim.cfdis[0].Complement.TaxStamp.Uuid);
    expect(sim.cfdis).toHaveLength(1);
  });

  caso('nota de crédito parcial, cobro y complemento: los saldos cuadran', async () => {
    const f = await crear();
    await s.stampInvoice(f.id, usuario, empresa);
    const nc = await s.createCreditNote(f.id, { amount: 116 }, usuario, empresa);
    expect((await leer(f.id)).status).toBe('SENT'); // el borrador todavía no acredita nada
    await s.stampInvoice(nc.id, usuario, empresa);
    expect(sim.cfdis[1].pedido).toMatchObject({ CfdiType: 'E', PaymentMethod: 'PUE', PaymentForm: '15', Relations: { Type: '01' } });
    expect(await leer(f.id)).toMatchObject({ status: 'PARTIALLY_PAID' });
    expect(Number((await leer(f.id)).paidAmount)).toBe(116);
    await expect(s.createCreditNote(f.id, { amount: 1100 }, usuario, empresa)).rejects.toThrow(/1044\.00/);
    await crear(); // un borrador no es facturado
    expect(await s.getInvoicesResumen(empresa)).toEqual({
      facturas: 1, facturado: 1044, cobrado: 0, porCobrar: 1044, porTimbrar: 1, canceladas: 0, vencidas: 0, vencido: 0, otrasMonedas: [],
    });

    // Una en dólares va aparte: no engorda los pesos.
    const usd = await crear();
    await base.prisma.invoice.update({ where: { id: usd.id }, data: { currency: 'USD', status: 'SENT' } });
    expect(await s.getInvoicesResumen(empresa)).toMatchObject({
      facturas: 2, facturado: 1044, porCobrar: 1044, otrasMonedas: [{ moneda: 'USD', porCobrar: 1160 }],
    });
    await base.prisma.invoice.update({ where: { id: usd.id }, data: { status: 'DRAFT' } });

    await s.registerPayment({ invoiceId: f.id, amount: 1044, paymentDate: HOY, satPaymentForm: 'FP03' }, usuario, empresa);
    const pagada = await leer(f.id);
    expect(pagada.status).toBe('PAID');
    const pago = pagada.payments[0]; // el complemento sale solo al registrar el cobro de una PPD
    expect(sim.cfdis[2].pedido.Complemento.Payments[0].RelatedDocuments[0]).toMatchObject({
      PreviousBalanceAmount: 1044,
      AmountPaid: 1044,
      ImpSaldoInsoluto: 0,
    });
    expect((await s.getComplementXml(pago.id, empresa)).body).toContain('TimbreFiscalDigital');
    expect((await s.getComplementPdf(pago.id, empresa)).body.toString()).toContain('%PDF');

    // La póliza de la nota es la de la factura al revés.
    await polizasListas();
    const renglones = await base.prisma.journalEntryLine.findMany({
      where: { journalEntry: { reference: `INV-STAMP-${nc.id}` } },
    });
    expect(renglones.map((r) => [Number(r.debit), Number(r.credit)]).sort()).toEqual([[0, 116], [100, 0], [16, 0]]);

    // Orden de cancelación: complemento, nota, factura.
    await expect(s.cancelInvoice(f.id, { cancelReason: '02' }, usuario, empresa)).rejects.toThrow(/complemento/);
    await s.cancelPaymentComplement(pago.id, {}, empresa);
    expect((await leer(f.id)).payments[0]).toMatchObject({ cfdiPaymentUuid: null, cfdiXml: null });
    await expect(s.cancelInvoice(f.id, { cancelReason: '02' }, usuario, empresa)).rejects.toThrow(/nota de crédito/);
    await s.cancelInvoice(nc.id, { cancelReason: '02' }, usuario, empresa);
    expect(Number((await leer(f.id)).paidAmount)).toBe(1044);
    await s.cancelInvoice(f.id, { cancelReason: '02' }, usuario, empresa);
    expect((await leer(f.id)).status).toBe('CANCELLED');
  });

  caso('un complemento cancelado se puede volver a timbrar', async () => {
    const f = await crear();
    await s.stampInvoice(f.id, usuario, empresa);
    await s.registerPayment({ invoiceId: f.id, amount: 1160, paymentDate: HOY, satPaymentForm: 'FP03' }, usuario, empresa);
    const pago = (await leer(f.id)).payments[0];
    const primero = pago.cfdiPaymentUuid;
    expect(primero).toBeTruthy();
    await s.cancelPaymentComplement(pago.id, {}, empresa);
    await s.stampPaymentComplement(pago.id, usuario, empresa);
    const otra = (await leer(f.id)).payments[0];
    expect(otra.cfdiPaymentUuid).not.toBe(primero);
    expect(otra.cfdiCancelledUuid).toBe(primero);
  });

  caso('complemento de una factura con dos tasas y retención', async () => {
    const claves = { satProductKey: '72151605', satUnitKey: 'E48', quantity: 1 };
    const f = await crear({
      items: [
        { ...claves, description: 'Servicio', unitPrice: 1000, taxRate: 16, isrRetRate: 10, ivaRetRate: 10.6667 },
        { ...claves, description: 'Libro', unitPrice: 300, taxRate: 0 },
      ],
    });
    await s.stampInvoice(f.id, usuario, empresa);
    await s.registerPayment({ invoiceId: f.id, amount: 500, paymentDate: HOY, satPaymentForm: 'FP03' }, usuario, empresa);
    const impuestos = sim.cfdis[1].pedido.Complemento.Payments[0].RelatedDocuments[0].Taxes;
    expect(impuestos.map((t: any) => [t.Name, t.IsRetention])).toEqual([
      ['IVA', false],
      ['IVA', false],
      ['IVA', true],
      ['ISR', true],
    ]);
  });

  caso('cancelación que espera al cliente: aceptada, y en otra rechazada', async () => {
    sim.cancelarConAceptacion = true;
    const f = await crear();
    await s.stampInvoice(f.id, usuario, empresa);
    const r: any = await s.cancelInvoice(f.id, { cancelReason: '02' }, usuario, empresa);
    expect(r).toMatchObject({ cancelacionPendiente: true, isCancelled: false });
    expect(await s.refreshCancellation(f.id, usuario, empresa)).toMatchObject({ resultado: 'en_espera' });
    sim.cfdis[0].Status = 'canceled';
    expect(await s.refreshCancellation(f.id, usuario, empresa)).toEqual({ resultado: 'cancelada' });
    expect(await leer(f.id)).toMatchObject({ status: 'CANCELLED', isCancelled: true, cancelRequestedAt: null });

    const g = await crear();
    await s.stampInvoice(g.id, usuario, empresa);
    await s.cancelInvoice(g.id, { cancelReason: '02' }, usuario, empresa);
    sat.queryCfdiStatus.mockResolvedValue({ estado: 'Vigente', estatusCancelacion: 'Solicitud rechazada' });
    expect(await s.refreshCancellation(g.id, usuario, empresa)).toEqual({ resultado: 'rechazada' });
    expect(await leer(g.id)).toMatchObject({ isCancelled: false, cancelRequestedAt: null });
  });

  caso('serie sin dar de alta: la crea y luego timbra; con contraseña mala lo dice y la factura sigue en borrador', async () => {
    sim.series.delete('P');
    expect(await entrega.conexion(empresa, true)).toMatchObject({ estado: 'faltan_series', seriesFaltantes: ['P'] });
    expect(await entrega.crearSeries(empresa)).toMatchObject({ estado: 'conectado' });
    sim.clave = 'usuario:cambio';
    expect((await entrega.conexion(empresa, true)).estado).toBe('credenciales');
    const f = await crear();
    await expect(s.stampInvoice(f.id, usuario, empresa)).rejects.toThrow();
    expect((await leer(f.id)).status).toBe('DRAFT');
  });

  caso('editar el borrador conserva descuento y retenciones', async () => {
    const f = await crear({
      items: [{ description: 'Flete', quantity: 1, unitPrice: 1000, discount: 100, taxRate: 16, ivaRetRate: 4, satProductKey: '78101800', satUnitKey: 'E48' }],
    });
    await s.updateInvoiceDraft(
      f.id,
      { items: [{ description: 'Flete', quantity: 2, unitPrice: 1000, taxRate: 16, satProductKey: '78101800', satUnitKey: 'E48' }] },
      usuario,
      empresa,
    );
    expect(Number((await leer(f.id)).totalAmount)).toBe(2128); // 1900 + 304 − 76
  });

  caso('sin correo configurado no dice que se envió', async () => {
    const f = await crear();
    await expect(entrega.enviarFactura(f.id, {}, usuario, empresa)).rejects.toThrow(/timbrar/);
    await s.stampInvoice(f.id, usuario, empresa);
    await expect(entrega.enviarFactura(f.id, {}, usuario, empresa)).rejects.toThrow(/no está configurado/);
    expect((await leer(f.id)).emailSentAt).toBeNull();
  });
});
