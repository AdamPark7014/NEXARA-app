import { conceptosDesdeCotizacion, importeAnticipo } from '../accounting/mesa-contable/por-facturar';
import { ventaSinIva } from '../costos/calculos/libro-costos';
import { textoPorHoja } from '../common/pdf/texto-de-pdf.js';
import { formatoDesdeCotizacion } from './cotizacion-formato-nexara';
import { generateCotizacionPdf, type CotizacionPdfPayload } from './cotizacion-pdf';
import { calculateTotals, factorMargen, normalizeItems, type MargenModo } from './cotizacion-totals';
import { borradorSobreGuardada } from './propuesta-vista-previa';
import { CotizacionesService } from './cotizaciones.service';

/**
 * El margen general antes o después del IVA (`Cotizacion.marginMode`, decisión de Adam 05-12-2026), en cada lugar que lo
 * consume: el servicio al editar, el PDF del cliente, el PDF interno, el borrador de la propuesta, la mesa contable y el
 * libro de costos. El cálculo en sí se prueba en `cotizacion-totals.spec.ts` y la vista previa en `totales-vista-previa.spec.ts`.
 */
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const MODOS: MargenModo[] = ['ANTES_IVA', 'DESPUES_IVA'];
const ACTOR = { id: 15, email: 'daniela@nexara.com.mx', roleKey: 'administrativo', nombre: 'Daniela' };

const fila = (extra: Record<string, unknown> = {}) => ({
  id: 1,
  name: 'Cámara IP',
  qty: 2,
  unitPrice: 1000,
  discount: 0,
  tax: 16,
  ieps: 0,
  retention: 0,
  laborHours: 0,
  laborRate: 0,
  ...extra,
});

describe('editar una cotización: el modo del margen', () => {
  const EXISTENTE = {
    id: 50,
    companyId: 7,
    status: 'DRAFT',
    salesClientId: 3,
    clientName: 'BUAP',
    createdById: 15,
    marginPercent: 20,
    conIva: true,
    planos: [],
    opciones: null,
    folioNomenclatura: null,
    items: [fila()] as unknown[],
    updatedAt: new Date('2026-12-05T10:00:00.000Z'),
  };

  function armar(existente: Record<string, unknown>) {
    const cuerpo = { ...EXISTENTE, ...existente };
    const devuelta = () => ({ ...cuerpo, total: 0, items: [], createdBy: null });
    const tx = {
      cotizacion: {
        update: jest.fn().mockResolvedValue(devuelta()),
        findFirstOrThrow: jest.fn().mockResolvedValue(devuelta()),
      },
      cotizacionItem: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }), createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      cotizacion: {
        findFirst: jest.fn().mockResolvedValue({ ...cuerpo }),
        update: jest.fn().mockResolvedValue(devuelta()),
      },
      cotizacionVersion: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    const expediente = { registrar: jest.fn().mockResolvedValue(1), historial: jest.fn().mockResolvedValue({ entradas: [] }) };
    const domainEvents = { requestAutoApproval: jest.fn(), publishEntityLifecycle: jest.fn() };
    const service = new CotizacionesService(
      prisma as never,
      domainEvents as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      expediente as never,
      undefined,
    );
    jest.spyOn(service as never, 'guardarVersion').mockResolvedValue(undefined as never);
    return { service, prisma, tx };
  }
  /** Lo que se escribió en la cotización (en una transacción o suelto). */
  const escrito = (h: ReturnType<typeof armar>) => {
    const llamadas = [...h.tx.cotizacion.update.mock.calls, ...h.prisma.cotizacion.update.mock.calls];
    expect(llamadas).toHaveLength(1);
    return llamadas[0]![0].data as Record<string, unknown>;
  };

  it('un PATCH parcial sin el campo no lo toca ni recalcula nada', async () => {
    const h = armar({ marginMode: 'ANTES_IVA' });
    await h.service.update(50, { note: 'x' } as never, 15, 7, ACTOR);
    expect(escrito(h)).toEqual({ note: 'x' });
  });

  it('marginMode en null cuenta como si no viniera', async () => {
    const h = armar({ marginMode: 'ANTES_IVA' });
    await h.service.update(50, { note: 'x', marginMode: null } as never, 15, 7, ACTOR);
    expect(escrito(h)).toEqual({ note: 'x' });
  });

  it('cambiar solo el modo recalcula con las partidas que ya tiene: el total no se mueve y el desglose sí', async () => {
    const aDespues = armar({ marginMode: 'ANTES_IVA' });
    await aDespues.service.update(50, { marginMode: 'DESPUES_IVA' } as never, 15, 7, ACTOR);
    expect(escrito(aDespues)).toMatchObject({ marginMode: 'DESPUES_IVA', subtotal: 2000, taxTotal: 320, total: 2784 });

    const aAntes = armar({ marginMode: 'DESPUES_IVA' });
    await aAntes.service.update(50, { marginMode: 'ANTES_IVA' } as never, 15, 7, ACTOR);
    expect(escrito(aAntes)).toMatchObject({ marginMode: 'ANTES_IVA', subtotal: 2400, taxTotal: 384, total: 2784 });
  });

  it('una cotización de antes (sin el campo, o en DESPUES_IVA) sigue calculando como siempre al cambiar el margen o las partidas', async () => {
    for (const existente of [{}, { marginMode: null }, { marginMode: 'DESPUES_IVA' }]) {
      const margen = armar(existente);
      await margen.service.update(50, { marginPercent: 30 } as never, 15, 7, ACTOR);
      // 2 × 1,000 + 16 % = 2,320; con 30 % = 3,016. Subtotal e IVA sin margen, igual que antes de esta decisión.
      expect(escrito(margen)).toMatchObject({ subtotal: 2000, taxTotal: 320, total: 3016 });
      expect(escrito(margen)).not.toHaveProperty('marginMode');

      const partidas = armar(existente);
      await partidas.service.update(50, { items: [{ name: 'Cámara IP', qty: 3, unitPrice: 1000 }] } as never, 15, 7, ACTOR);
      expect(escrito(partidas)).toMatchObject({ subtotal: 3000, taxTotal: 480, total: 4176 });
      expect(escrito(partidas)).not.toHaveProperty('marginMode');
    }
  });

  it('una cotización en ANTES_IVA conserva su modo al editar las partidas', async () => {
    const h = armar({ marginMode: 'ANTES_IVA' });
    await h.service.update(50, { items: [{ name: 'Cámara IP', qty: 3, unitPrice: 1000 }] } as never, 15, 7, ACTOR);
    expect(escrito(h)).toMatchObject({ subtotal: 3600, taxTotal: 576, total: 4176 });
  });

  it('cambiar el modo y las partidas en el mismo guardado usa el modo nuevo', async () => {
    const h = armar({ marginMode: 'DESPUES_IVA' });
    await h.service.update(50, { marginMode: 'ANTES_IVA', items: [{ name: 'Cámara IP', qty: 3, unitPrice: 1000 }] } as never, 15, 7, ACTOR);
    expect(escrito(h)).toMatchObject({ marginMode: 'ANTES_IVA', subtotal: 3600, total: 4176 });
  });
});

describe('el borrador de la propuesta (vista previa del PDF)', () => {
  const guardada = (extra: Record<string, unknown> = {}) => ({
    quoteNumber: 'NEX-1',
    marginPercent: 20,
    conIva: true,
    items: [],
    subtotal: 0,
    discountTotal: 0,
    taxTotal: 0,
    iepsTotal: 0,
    retentionTotal: 0,
    total: 0,
    ...extra,
  });
  const dto = { items: [{ name: 'Cámara IP', qty: 2, unitPrice: 1000 }] } as never;

  it('recalcula con el modo guardado; el del borrador, si lo trae, manda', () => {
    expect(borradorSobreGuardada(guardada({ marginMode: 'ANTES_IVA' }), dto)).toMatchObject({ marginMode: 'ANTES_IVA', subtotal: 2400, taxTotal: 384, total: 2784 });
    expect(borradorSobreGuardada(guardada({ marginMode: 'DESPUES_IVA' }), dto)).toMatchObject({ marginMode: 'DESPUES_IVA', subtotal: 2000, taxTotal: 320, total: 2784 });
    expect(borradorSobreGuardada(guardada({ marginMode: 'DESPUES_IVA' }), { ...(dto as object), marginMode: 'ANTES_IVA' } as never)).toMatchObject({ marginMode: 'ANTES_IVA', subtotal: 2400 });
  });

  it('una cotización sin el campo se calcula como siempre', () => {
    expect(borradorSobreGuardada(guardada(), dto)).toMatchObject({ marginMode: 'DESPUES_IVA', subtotal: 2000, taxTotal: 320, total: 2784 });
  });
});

describe('el PDF del cliente imprime lo mismo en los dos modos y cuadra con el total guardado', () => {
  const cotizacion = (items: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) => ({
    quoteNumber: 'NEX-1',
    issueDate: '2026-12-05',
    validUntil: '2026-12-20',
    currency: 'MXN',
    marginPercent: 20,
    items,
    ...extra,
  });

  it('el caso típico: precios con margen, subtotal + IVA = total, y el modo no cambia el papel', () => {
    const q = cotizacion([{ name: 'Poste', qty: 2, unitPrice: 1000, tax: 16, discount: 0 }]);
    const sinCampo = formatoDesdeCotizacion(q);
    for (const marginMode of MODOS) {
      const f = formatoDesdeCotizacion({ ...q, marginMode });
      expect(f).toEqual(sinCampo);
      expect(f.partidas[0]!.precioUnitario).toBe(1200);
      expect(f).toMatchObject({ subtotal: 2400, iva: 384, total: 2784 });
    }
  });

  it('300 cotizaciones al azar: antes del IVA el total impreso es el guardado; en los dos modos subtotal + IVA = total', () => {
    let semilla = 4242;
    const azar = () => {
      semilla = (semilla * 1664525 + 1013904223) % 4294967296;
      return semilla / 4294967296;
    };
    const entre = (a: number, b: number) => a + azar() * (b - a);
    for (let caso = 0; caso < 300; caso++) {
      const items = Array.from({ length: 1 + Math.floor(azar() * 6) }, () => ({
        name: 'Partida',
        qty: 1 + Math.floor(azar() * 12),
        unitPrice: round2(entre(0, 5000)),
        discount: azar() < 0.4 ? Math.floor(entre(0, 30)) : 0,
        tax: [0, 8, 16][Math.floor(azar() * 3)]!,
      }));
      const margen = round2(entre(0, 60));
      const guardadoAntes = calculateTotals(normalizeItems(items as never), margen, { conIva: true, margenModo: 'ANTES_IVA' }).total;
      const antes = formatoDesdeCotizacion(cotizacion(items, { marginPercent: margen, marginMode: 'ANTES_IVA' }));
      const despues = formatoDesdeCotizacion(cotizacion(items, { marginPercent: margen, marginMode: 'DESPUES_IVA' }));
      const mensaje = JSON.stringify({ caso, margen });
      expect(`${mensaje} ${antes.total}`).toBe(`${mensaje} ${guardadoAntes}`);
      expect(`${mensaje} ${round2(antes.subtotal + antes.iva)}`).toBe(`${mensaje} ${antes.total}`);
      expect(`${mensaje} ${round2(despues.subtotal + despues.iva)}`).toBe(`${mensaje} ${despues.total}`);
    }
  });

  it('sin margen o sin IVA el modo tampoco cambia nada', () => {
    const q = cotizacion([{ name: 'Poste', qty: 3, unitPrice: 99.99, tax: 16 }], { marginPercent: null });
    expect(formatoDesdeCotizacion({ ...q, marginMode: 'ANTES_IVA' })).toEqual(formatoDesdeCotizacion(q));
    const sinIva = cotizacion([{ name: 'Poste', qty: 3, unitPrice: 99.99, tax: 16 }], { conIva: false });
    const f = formatoDesdeCotizacion({ ...sinIva, marginMode: 'ANTES_IVA' });
    expect(f.iva).toBe(0);
    expect(f.subtotal).toBe(f.total);
  });
});

describe('el PDF interno: el margen antes del IVA ya va en el subtotal', () => {
  const base = (modo: MargenModo | undefined): CotizacionPdfPayload => {
    const items = [{ name: 'Cámara IP 4 MP', qty: 2, unitCost: 100, unitPrice: 100, discount: 0, tax: 16, ieps: 0, retention: 0, laborHours: 0, laborRate: 0 }];
    const t = calculateTotals(normalizeItems(items as never), 20, { margenModo: modo });
    return {
      quoteNumber: 'NEX-COT-0001',
      issueDate: '2026-12-05',
      validUntil: '2026-12-20',
      status: 'DRAFT',
      clientCompany: 'Cliente de prueba',
      currency: 'MXN',
      depositPercent: 0,
      marginPercent: 20,
      ...(modo ? { marginMode: modo } : {}),
      subtotal: round2(t.subtotal),
      discountTotal: round2(t.discountTotal),
      taxTotal: round2(t.taxTotal),
      total: round2(t.total),
      items: items.map((i) => ({ ...i, lineTotal: 232 })),
    };
  };
  const cuantas = (texto: string, parte: string) => texto.split(parte).length - 1;

  it('antes del IVA: «Subtotal (con margen 20%)», el IVA sobre eso y el margen solo como dato en el desglose interno', async () => {
    const texto = textoPorHoja(await generateCotizacionPdf(base('ANTES_IVA'), { internal: true })).join('\n');
    expect(texto).toContain('Subtotal (con margen 20%)');
    expect(texto).toContain('240.00');
    expect(texto).toContain('38.40');
    expect(texto).toContain('278.40');
    expect(texto).toContain('Margen 20% (antes del IVA)');
    // Ni un renglón de «Margen 20%» que se sume otra vez en el resumen: solo el del desglose interno.
    expect(cuantas(texto, 'Margen 20%')).toBe(1);
  });

  it('después del IVA, o sin el campo: como siempre, el margen es un renglón del resumen y del desglose', async () => {
    for (const modo of ['DESPUES_IVA', undefined] as const) {
      const texto = textoPorHoja(await generateCotizacionPdf(base(modo), { internal: true })).join('\n');
      expect(texto).not.toContain('con margen 20%');
      expect(texto).not.toContain('antes del IVA');
      expect(cuantas(texto, 'Margen 20%')).toBe(2);
      expect(texto).toContain('278.40');
    }
  });
});

describe('la mesa contable: el desglose de la factura cuadra con la cotización en los dos modos', () => {
  const partidas = [
    { name: 'Cámara', qty: 3, unitPrice: 1234.56, laborHours: 0, laborRate: 0, discount: 10, tax: 16, ieps: 0, retention: 0, unit: 'pza' },
    { name: 'Instalación', qty: 1, unitPrice: 0, laborHours: 5, laborRate: 311.11, discount: 0, tax: 16, ieps: 0, retention: 0, unit: 'srv' },
  ];

  it('conceptos × IVA = el total de la cotización (±1 centavo) y el anticipo parte la misma cifra', () => {
    for (const marginMode of MODOS) {
      const totales = calculateTotals(normalizeItems(partidas as never), 20, { margenModo: marginMode });
      const total = round2(totales.total);
      const conceptos = conceptosDesdeCotizacion({ conIva: true, factorMargen: factorMargen(20), partidas });
      const base = conceptos.reduce((s, c) => s + c.quantity * c.unitPrice - c.discount, 0);
      const iva = conceptos.reduce((s, c) => s + (c.quantity * c.unitPrice - c.discount) * (c.ivaRate / 100), 0);
      expect(Math.abs(round2(base + iva) - total)).toBeLessThanOrEqual(0.02);

      const anticipo = importeAnticipo({
        total,
        subtotal: round2(totales.subtotal),
        discountTotal: round2(totales.discountTotal),
        taxTotal: round2(totales.taxTotal),
        depositPercent: 50,
      });
      expect(anticipo.ivaPct).toBe(16);
      expect(anticipo.total).toBe(round2(total * 0.5));
      expect(round2(anticipo.base + anticipo.iva)).toBe(anticipo.total);
    }
  });

  it('el anticipo sale igual con el desglose de un modo o del otro', () => {
    const [antes, despues] = MODOS.map((m) => {
      const t = calculateTotals(normalizeItems(partidas as never), 20, { margenModo: m });
      return importeAnticipo({ total: round2(t.total), subtotal: round2(t.subtotal), discountTotal: round2(t.discountTotal), taxTotal: round2(t.taxTotal), depositPercent: 30 });
    });
    expect(antes).toEqual(despues);
  });
});

describe('el libro de costos: la venta sin IVA no suma el margen dos veces', () => {
  const partidas = [
    { name: 'Cámara', qty: 3, unitPrice: 1234.56, laborHours: 0, laborRate: 0, discount: 10, tax: 16, ieps: 0, retention: 0 },
    { name: 'Instalación', qty: 1, unitPrice: 0, laborHours: 5, laborRate: 311.11, discount: 0, tax: 16, ieps: 0, retention: 0 },
  ];

  it('las dos formas de guardar la cotización dan la misma venta (±1 centavo)', () => {
    const guardada = (marginMode: MargenModo) => {
      const t = calculateTotals(normalizeItems(partidas as never), 20, { margenModo: marginMode });
      return { subtotal: round2(t.subtotal), discountTotal: round2(t.discountTotal), marginPercent: 20, marginMode };
    };
    const antes = ventaSinIva(guardada('ANTES_IVA'));
    const despues = ventaSinIva(guardada('DESPUES_IVA'));
    expect(Math.abs(antes - despues)).toBeLessThan(0.0101);
    // Y es (subtotal − descuento) × 1.20 de las partidas, no ×1.44.
    const sinMargen = calculateTotals(normalizeItems(partidas as never));
    expect(Math.abs(antes - round2((sinMargen.subtotal - sinMargen.discountTotal) * 1.2))).toBeLessThan(0.0101);
  });

  it('la cotización de antes (sin el campo) se calcula como siempre', () => {
    expect(ventaSinIva({ subtotal: 1000, discountTotal: 100, marginPercent: 20 })).toBe(1080);
    expect(ventaSinIva({ subtotal: 1000, discountTotal: 100, marginPercent: 20, marginMode: 'DESPUES_IVA' })).toBe(1080);
    expect(ventaSinIva({ subtotal: 1000, discountTotal: 100, marginPercent: 20, marginMode: null })).toBe(1080);
    expect(ventaSinIva({ subtotal: 1200, discountTotal: 120, marginPercent: 20, marginMode: 'ANTES_IVA' })).toBe(1080);
  });
});
