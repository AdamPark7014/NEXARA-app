import { FACTURA_NO_SALIO, correoDeFactura } from './correo-factura.js';
import { FacturasEntregaService } from './facturas-entrega.service.js';
import { calcularConceptos, conceptosDeNotaCredito } from './conceptos.js';
import { impuestosDelPago } from './impuestos-del-pago.js';

describe('conceptos de una factura', () => {
  it('redondea por concepto, resta el descuento y las retenciones', () => {
    const r = calcularConceptos([
      { description: 'Flete', quantity: 1, unitPrice: 1000, discount: 100, taxRate: 16, ivaRetRate: 10.6667, isrRetRate: 10 },
    ]);
    expect(r).toMatchObject({ subtotal: 1000, taxAmount: 144, totalAmount: 858 });
    expect(r.items[0]).toMatchObject({ base: 900, iva: 144, ivaRet: 96, isrRet: 90 });
  });
});

describe('conceptos de una nota de crédito', () => {
  const original = {
    invoiceNumber: 'F-1',
    totalAmount: 2240,
    items: [
      { description: 'Cámara', quantity: 1, unitPrice: 1000, taxRate: 16, total: 1160, satProductKey: '46171610', satUnitKey: 'H87' },
      { description: 'Libro', quantity: 1, unitPrice: 1080, taxRate: 0, total: 1080, satProductKey: '55101500', satUnitKey: 'H87' },
    ],
  };

  it('completa: los mismos conceptos y el mismo total', () => {
    const r = conceptosDeNotaCredito(original, {}, 2240);
    expect(r.totalAmount).toBe(2240);
    expect(r.items.map((i) => i.satProductKey)).toEqual(['46171610', '55101500']);
  });

  it('por importe: el monto es con IVA y se reparte entre las tasas de la factura', () => {
    const r = conceptosDeNotaCredito(original, { amount: 224 }, 2240);
    expect(r.totalAmount).toBe(224);
    expect(r.items.map((i) => [i.tasa, i.total])).toEqual([
      [16, 116],
      [0, 108],
    ]);
    expect(r.items.every((i) => i.satProductKey === '84111506')).toBe(true);
  });

  it('por importe con retenciones: pide los conceptos', () => {
    const conRet = { ...original, items: [{ ...original.items[0], isrRetAmount: 100 }] };
    expect(() => conceptosDeNotaCredito(conRet, { amount: 50 }, 2240)).toThrow(/retenciones/);
  });
});

describe('impuestos del complemento de pago', () => {
  it('reparte cada tasa y las retenciones en proporción a lo pagado', () => {
    const conceptos = [
      { quantity: 1, unitPrice: 1000, taxRate: 16, taxBase: 1000, isrRetAmount: 100 },
      { quantity: 1, unitPrice: 500, taxRate: 0, taxBase: 500 },
    ];
    // Total 1560; se paga la mitad.
    expect(impuestosDelPago(conceptos, 780, 1560)).toEqual([
      { nombre: 'IVA', tasa: 0.16, base: 500, importe: 80, retencion: false },
      { nombre: 'IVA', tasa: 0, base: 250, importe: 0, retencion: false },
      { nombre: 'ISR', tasa: 0.1, base: 500, importe: 50, retencion: true },
    ]);
  });
});

describe('correo de la factura', () => {
  it('escapa lo que escribe una persona y dice qué es', () => {
    const c = correoDeFactura({
      que: 'complemento', cliente: 'ACME <b>', folio: 'F-1', uuid: 'U', total: '$1.00 MXN', mensaje: '<script>x</script>',
    });
    expect(c.subject).toBe('Complemento de pago F-1');
    expect(c.html).not.toMatch(/<script>|ACME <b>/);
    expect(c.text).toContain('Folio fiscal: U');
  });

  it('ningún aviso de falla menciona llaves ni variables', () => {
    for (const t of Object.values(FACTURA_NO_SALIO)) expect(t).not.toMatch(/brevo|api[_ -]?key|_[A-Z]/i);
  });
});

describe('conexión con el proveedor de timbrado', () => {
  const servicio = (conexion: any, cp = '72775') => {
    const accounting: any = {
      getPacInfo: () => ({ provider: 'facturama', configured: true, productionWarning: null, ambiente: 'produccion' }),
      getInvoiceIssuerProfile: async () => ({ emisorZipCode: cp }),
    };
    const pac: any = { conexion: jest.fn(async () => conexion), crearSerie: jest.fn() };
    return { s: new FacturasEntregaService({} as any, accounting, pac), pac };
  };
  const sucursal = (series: string[]) => ({
    estado: 'conectado', sucursales: [{ id: 'b1', nombre: 'Matriz', codigoPostal: '72775', series }],
  });

  it('credenciales rechazadas: dice qué revisar sin enseñar nada interno', async () => {
    const r = await servicio({ estado: 'credenciales', sucursales: [] }).s.conexion(1);
    expect(r.estado).toBe('credenciales');
    expect(r.mensaje).toMatch(/portal/);
    expect(JSON.stringify(r)).not.toMatch(/FACTURAMA_|401/);
  });

  it('avisa la serie que falta y al crearla solo pide esa', async () => {
    const { s, pac } = servicio(sucursal(['A']));
    expect(await s.conexion(1)).toMatchObject({ estado: 'faltan_series', seriesFaltantes: ['P'], puedeCrearSeries: true });
    await s.crearSeries(1);
    expect(pac.crearSerie.mock.calls).toEqual([['b1', 'P', 'Complementos de pago de Core']]);
  });

  it('sin sucursal con el código postal fiscal', async () => {
    expect((await servicio(sucursal(['A', 'P']), '06600').s.conexion(1)).estado).toBe('falta_sucursal');
  });

  it('todo listo', async () => {
    expect(await servicio(sucursal(['A', 'P'])).s.conexion(1)).toMatchObject({ estado: 'conectado', mensaje: null });
  });
});
