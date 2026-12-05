import {
  calculateLine,
  calculateTotals,
  factorMargen,
  MARGEN_MODO_HEREDADA,
  MARGEN_MODO_NUEVA,
  MARGEN_MODOS,
  margenModoDeEntrada,
  margenModoGuardado,
  maxDiscountPercent,
  normalizeItems,
  porcentajeMargen,
  totalConMargen,
  type MargenModo,
  type NormalizedCotizacionItem,
} from './cotizacion-totals.js';

const item = (overrides: Partial<NormalizedCotizacionItem> = {}): NormalizedCotizacionItem => ({
  productId: null,
  category: 'Otros',
  name: 'Concepto',
  description: null,
  scope: null,
  brand: null,
  model: null,
  sku: null,
  partNumber: null,
  batchReference: null,
  unit: 'pieza',
  qty: 1,
  unitPrice: 0,
  discount: 0,
  tax: 0,
  ieps: 0,
  retention: 0,
  laborHours: 0,
  laborRate: 0,
  warrantyMonths: 0,
  deliveryTime: null,
  countryOrigin: null,
  notes: null,
  unitCost: null,
  supplierId: null,
  supplierSku: null,
  productCtId: null,
  supplierCode: null,
  supplierWarehouseCode: null,
  marginPercent: null,
  stockSnapshot: null,
  leadTimeDays: null,
  scoreReason: null,
  optimizationMode: null,
  ...overrides,
});

describe('normalizeItems: lo pegado que no cabe en su columna', () => {
  const ficha = 'Unidad de estado sólido '.repeat(10).trim();

  it('recorta el modelo y pasa lo completo a la descripción: el guardado no truena', () => {
    const [item] = normalizeItems([{ name: 'SSD', model: ficha, unitPrice: 10, qty: 1 } as any]);
    expect(item!.model!.length).toBeLessThanOrEqual(120);
    expect(item!.description).toBe(ficha);
  });

  it('no repite lo que ya está en la descripción y conserva la que había', () => {
    const [yaEsta] = normalizeItems([{ name: 'SSD', model: ficha, description: ficha, unitPrice: 10, qty: 1 } as any]);
    expect(yaEsta!.description).toBe(ficha);
    const [otra] = normalizeItems([{ name: 'SSD', model: ficha, description: 'NVMe', unitPrice: 10, qty: 1 } as any]);
    expect(otra!.description).toBe(`NVMe\n${ficha}`);
  });

  it('el resto de las columnas cortas tampoco se pasa', () => {
    const largo = 'x'.repeat(300);
    const [item] = normalizeItems([
      { name: 'A', brand: largo, sku: largo, partNumber: largo, unit: largo, category: largo, deliveryTime: largo, countryOrigin: largo, paqueteClave: largo, unitPrice: 1, qty: 1 } as any,
    ]);
    expect(item!.brand!.length).toBe(120);
    expect(item!.sku!.length).toBe(120);
    expect(item!.partNumber!.length).toBe(120);
    expect(item!.unit.length).toBe(40);
    expect(item!.category!.length).toBe(120);
    expect(item!.deliveryTime!.length).toBe(120);
    expect(item!.countryOrigin!.length).toBe(80);
    expect(item!.paqueteClave!.length).toBe(60);
  });

  it('un modelo corto no cambia nada', () => {
    const [item] = normalizeItems([{ name: 'A', model: 'DS-2CD', unitPrice: 1, qty: 1 } as any]);
    expect(item).toMatchObject({ model: 'DS-2CD', description: null });
  });
});

describe('normalizeItems', () => {
  it('rechaza una cotización sin conceptos', () => {
    expect(() => normalizeItems([])).toThrow();
    expect(() => normalizeItems(undefined)).toThrow();
    expect(() => normalizeItems(null)).toThrow();
  });

  it('acota los porcentajes a [0, 100]', () => {
    // Un payload manipulado no debe poder generar importes negativos ni
    // descuentos superiores al total.
    const [row] = normalizeItems([
      { discount: 250, tax: -30, ieps: 1000, retention: -5, unitPrice: 100 },
    ]);
    expect(row.discount).toBe(100);
    expect(row.tax).toBe(0);
    expect(row.ieps).toBe(100);
    expect(row.retention).toBe(0);
  });

  it('fuerza una cantidad mínima de 1', () => {
    expect(normalizeItems([{ qty: 0 }])[0].qty).toBe(1);
    expect(normalizeItems([{ qty: -8 }])[0].qty).toBe(1);
    expect(normalizeItems([{ qty: 'no es número' }])[0].qty).toBe(1);
  });

  it('convierte importes no numéricos en 0 en lugar de NaN', () => {
    const [row] = normalizeItems([{ unitPrice: 'abc' }]);
    expect(row.unitPrice).toBe(0);
    expect(Number.isNaN(row.unitPrice)).toBe(false);
  });

  it('aplica los valores por defecto de texto', () => {
    const [row] = normalizeItems([{ name: '   ', category: '', unit: undefined }]);
    expect(row.name).toBe('Concepto');
    expect(row.category).toBe('Otros');
    expect(row.unit).toBe('pieza');
  });

  it('no permite mano de obra negativa', () => {
    const [row] = normalizeItems([{ laborHours: -4, laborRate: -100 }]);
    expect(row.laborHours).toBe(0);
    expect(row.laborRate).toBe(0);
  });

  it('con costo y margen propio, el precio sale de ahí: costo × (1 + margen/100)', () => {
    const [fila] = normalizeItems([
      { name: 'Switch', qty: 2, unitCost: 100, unitPrice: 999, marginPercent: 50 },
    ]);
    expect(fila.unitPrice).toBe(150);
    expect(fila.unitCost).toBe(100);
    expect(fila.marginPercent).toBe(50);
  });

  it('con margen 0 en la partida, el precio queda igual al costo (0 sí cuenta, no es "sin margen")', () => {
    const [fila] = normalizeItems([
      { name: 'Switch', qty: 2, unitCost: 100, unitPrice: 999, marginPercent: 0 },
    ]);
    expect(fila.unitPrice).toBe(100);
  });

  it('sin margen propio (o sin costo), el precio capturado se respeta tal cual', () => {
    const sinMargen = normalizeItems([
      { name: 'Switch', qty: 2, unitCost: 100, unitPrice: 100 },
    ])[0];
    expect(sinMargen.unitPrice).toBe(100);

    const sinCosto = normalizeItems([
      { name: 'Switch', qty: 2, unitPrice: 100, marginPercent: 50 },
    ])[0];
    expect(sinCosto.unitPrice).toBe(100);
  });

  it('el margen de la partida es aparte del margen de la cotización: ese sigue yendo sobre el total', () => {
    const [fila] = normalizeItems([
      { name: 'Switch', qty: 2, unitCost: 100, unitPrice: 999, marginPercent: 50 },
    ]);
    // El precio de la partida (150) no cambia por el margen general de la cotización:
    // ese se aplica aparte, sobre el total ya con IVA (ver calculateTotals).
    expect(fila.unitPrice).toBe(150);
  });

  it('20 se queda en 20: ni el Decimal ni la coma decimal lo vuelven 204', () => {
    expect(porcentajeMargen(20)).toBe(20);
    expect(porcentajeMargen('20')).toBe(20);
    expect(porcentajeMargen('20.00')).toBe(20);
    expect(porcentajeMargen('20%')).toBe(20);
    expect(porcentajeMargen('20,4')).toBe(20.4);
    expect(porcentajeMargen('20.')).toBe(20);
    // decimal.js: 20.4 = { e: 1, d: [2040000] }. Leer el coeficiente a pelo da 204.
    expect(porcentajeMargen({ s: 1, e: 1, d: [2040000] })).toBe(20.4);
    expect(porcentajeMargen({ s: 1, e: 1, d: [20] })).toBe(20);
    expect(porcentajeMargen(0.2)).toBe(0.2);
    expect(factorMargen(20)).toBe(1.2);
    expect(factorMargen(null)).toBe(1);
  });

  it('el total final es el subtotal con IVA por 1.20 cuando el margen es 20', () => {
    expect(totalConMargen(116, 20)).toBe(139.2);
    const totals = calculateTotals([item({ qty: 1, unitPrice: 100, tax: 16 })], 20);
    expect(totals.subtotal).toBe(100);
    expect(totals.taxTotal).toBe(16);
    expect(totals.total).toBe(139.2);
  });
});

describe('calculateTotals', () => {
  it('suma una línea simple sin impuestos', () => {
    const totals = calculateTotals([item({ qty: 3, unitPrice: 100 })]);
    expect(totals.subtotal).toBe(300);
    expect(totals.total).toBe(300);
  });

  it('aplica el descuento antes de los impuestos', () => {
    // 1000 - 10% = 900 de base; IVA 16% sobre 900 = 144
    const totals = calculateTotals([item({ qty: 1, unitPrice: 1000, discount: 10, tax: 16 })]);
    expect(totals.subtotal).toBe(1000);
    expect(totals.discountTotal).toBe(100);
    expect(totals.taxTotal).toBe(144);
    expect(totals.total).toBe(1044);
  });

  it('resta la retención del total', () => {
    // Base 1000; IVA 16% = 160; retención 10% = 100 → 1060
    const totals = calculateTotals([item({ qty: 1, unitPrice: 1000, tax: 16, retention: 10 })]);
    expect(totals.taxTotal).toBe(160);
    expect(totals.retentionTotal).toBe(100);
    expect(totals.total).toBe(1060);
  });

  it('acumula IEPS sobre la base descontada', () => {
    // Base 800; IEPS 8% = 64
    const totals = calculateTotals([item({ qty: 2, unitPrice: 500, discount: 20, ieps: 8 })]);
    expect(totals.subtotal).toBe(1000);
    expect(totals.iepsTotal).toBe(64);
    expect(totals.total).toBe(864);
  });

  it('suma varias líneas con impuestos distintos', () => {
    const totals = calculateTotals([
      item({ qty: 1, unitPrice: 1000, tax: 16 }),
      item({ qty: 2, unitPrice: 250, tax: 0 }),
    ]);
    expect(totals.subtotal).toBe(1500);
    expect(totals.taxTotal).toBe(160);
    expect(totals.total).toBe(1660);
  });

  it('con 100% de descuento el total es 0, nunca negativo', () => {
    const totals = calculateTotals([item({ qty: 5, unitPrice: 200, discount: 100, tax: 16 })]);
    expect(totals.total).toBe(0);
  });

  it('devuelve ceros sin conceptos', () => {
    expect(calculateTotals([])).toEqual({
      subtotal: 0,
      laborTotal: 0,
      discountTotal: 0,
      taxTotal: 0,
      iepsTotal: 0,
      retentionTotal: 0,
      total: 0,
    });
  });

  it('factura la mano de obra junto al producto', () => {
    // Decisión de negocio confirmada: la mano de obra SE COBRA. Antes se
    // imprimía en el PDF como línea informativa pero no entraba en ningún
    // total, de modo que el cliente veía el desglose y no se le cobraba.
    const totals = calculateTotals([
      item({ qty: 1, unitPrice: 1000, laborHours: 10, laborRate: 500 }),
    ]);
    expect(totals.laborTotal).toBe(5000);
    expect(totals.subtotal).toBe(6000);
    expect(totals.total).toBe(6000);
  });

  it('el descuento y el IVA alcanzan también a la mano de obra', () => {
    // Base 1000 producto + 1000 MO = 2000; -10% = 1800; IVA 16% = 288.
    const totals = calculateTotals([
      item({ qty: 1, unitPrice: 1000, laborHours: 4, laborRate: 250, discount: 10, tax: 16 }),
    ]);
    expect(totals.subtotal).toBe(2000);
    expect(totals.laborTotal).toBe(1000);
    expect(totals.discountTotal).toBe(200);
    expect(totals.taxTotal).toBe(288);
    expect(totals.total).toBe(2088);
  });

  it('cobra una línea que es solo mano de obra', () => {
    // Servicio puro: sin producto, pero con horas facturables.
    const totals = calculateTotals([
      item({ qty: 1, unitPrice: 0, laborHours: 8, laborRate: 400, tax: 16 }),
    ]);
    expect(totals.subtotal).toBe(3200);
    expect(totals.total).toBe(3712);
  });

  it('acumula la mano de obra de varias líneas', () => {
    const totals = calculateTotals([
      item({ qty: 1, unitPrice: 100, laborHours: 2, laborRate: 300 }),
      item({ qty: 1, unitPrice: 100, laborHours: 3, laborRate: 200 }),
    ]);
    expect(totals.laborTotal).toBe(1200);
    expect(totals.subtotal).toBe(1400);
  });
});

describe('calculateLine', () => {
  it('separa producto y mano de obra en el desglose', () => {
    const line = calculateLine(item({ qty: 2, unitPrice: 500, laborHours: 3, laborRate: 200 }));
    expect(line.productAmount).toBe(1000);
    expect(line.laborAmount).toBe(600);
    expect(line.subtotal).toBe(1600);
  });

  it('es la misma fuente que usan los totales', () => {
    // El lineTotal guardado por linea y los totales de la cotizacion salen de
    // aqui: antes el calculo estaba duplicado y podian descuadrar.
    const row = item({ qty: 2, unitPrice: 500, laborHours: 3, laborRate: 200, discount: 5, tax: 16 });
    expect(calculateLine(row).total).toBeCloseTo(calculateTotals([row]).total, 10);
  });
});

describe('normalizeItems', () => {
  it('no recorta el título ni la descripción, y conserva saltos de línea', () => {
    const name = `Disco duro ${'con características '.repeat(30)}`.trim();
    const description = '• Subcategoría: unidad de estado sólido\n• Dimensiones: 2.5 pulgadas\n• Interfaz: SAS';
    const [row] = normalizeItems([{ name, description, qty: 1, unitPrice: 10 }]);
    expect(name.length).toBeGreaterThan(200);
    expect(row?.name).toBe(name);
    expect(row?.description).toBe(description);
  });
});

describe('maxDiscountPercent', () => {
  it('devuelve el descuento mayor entre las líneas', () => {
    expect(maxDiscountPercent([{ discount: 5 }, { discount: 22 }, { discount: 10 }])).toBe(22);
  });

  it('devuelve 0 sin conceptos', () => {
    expect(maxDiscountPercent([])).toBe(0);
  });

  it('trata valores no numéricos como 0', () => {
    expect(maxDiscountPercent([{ discount: NaN }, { discount: 3 }])).toBe(3);
  });
});

describe('cotización sin factura (sin IVA)', () => {
  const partidas = [
    item({ qty: 2, unitPrice: 1000, tax: 16 }),
    item({ qty: 1, unitPrice: 0, laborHours: 4, laborRate: 250, tax: 16, retention: 4 }),
  ];

  it('con IVA, como siempre', () => {
    expect(calculateTotals(partidas)).toMatchObject({ subtotal: 3000, taxTotal: 480, retentionTotal: 40, total: 3440 });
  });

  it('sin factura no suma IVA ni retenciones, y el margen va sobre ese total', () => {
    expect(calculateTotals(partidas, null, { conIva: false })).toMatchObject({
      subtotal: 3000,
      taxTotal: 0,
      retentionTotal: 0,
      total: 3000,
    });
    expect(calculateTotals(partidas, 20, { conIva: false }).total).toBe(3600);
    expect(calculateLine(partidas[0], { conIva: false }).total).toBe(2000);
  });

  it('la partida conserva su tasa para cuando se vuelva a encender', () => {
    calculateTotals(partidas, null, { conIva: false });
    expect(partidas[0].tax).toBe(16);
  });
});

describe('el margen general antes o después del IVA', () => {
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const ANTES = { margenModo: 'ANTES_IVA' } as const;
  const DESPUES = { margenModo: 'DESPUES_IVA' } as const;
  /** subtotal − descuento + IVA + IEPS − retención: lo que el cliente suma con una calculadora. */
  const sumaDelDesglose = (t: ReturnType<typeof calculateTotals>) =>
    round2(t.subtotal - t.discountTotal + t.taxTotal + t.iepsTotal - t.retentionTotal);

  it('el caso típico (todo con IVA 16 %, sin IEPS ni retención): el mismo total en los dos modos', () => {
    const partidas = [item({ qty: 2, unitPrice: 1000, tax: 16 })];
    const antes = calculateTotals(partidas, 20, ANTES);
    const despues = calculateTotals(partidas, 20, DESPUES);
    expect(antes.total).toBe(2784);
    expect(despues.total).toBe(2784);
    // Antes del IVA: el margen sube el subtotal y el IVA se calcula sobre eso (16 % de 2,400).
    expect(antes).toMatchObject({ subtotal: 2400, discountTotal: 0, taxTotal: 384, iepsTotal: 0, retentionTotal: 0, total: 2784 });
    expect(sumaDelDesglose(antes)).toBe(antes.total);
    // Después del IVA: subtotal e IVA sin margen, como siempre.
    expect(despues).toMatchObject({ subtotal: 2000, taxTotal: 320, total: 2784 });
  });

  it('una cotización vieja, sin el campo, calcula exactamente como hoy', () => {
    const partidas = [
      item({ qty: 2, unitPrice: 1000, tax: 16 }),
      item({ qty: 1, unitPrice: 333.33, discount: 10, tax: 16, ieps: 8, retention: 4 }),
    ];
    const comoHoy = calculateTotals(partidas, 20);
    expect(calculateTotals(partidas, 20, {})).toEqual(comoHoy);
    expect(calculateTotals(partidas, 20, { conIva: true })).toEqual(comoHoy);
    expect(calculateTotals(partidas, 20, { margenModo: null })).toEqual(comoHoy);
    expect(calculateTotals(partidas, 20, DESPUES)).toEqual(comoHoy);
    // Y es el número de siempre: base sin margen × 1.20, subtotal e IVA sin margen.
    const base = calculateTotals(partidas);
    expect(comoHoy).toEqual({ ...base, total: round2(base.total * 1.2) });
  });

  it('el modo guardado que no sea ANTES_IVA (nada, null, otra cosa) es la forma de siempre', () => {
    expect(MARGEN_MODO_HEREDADA).toBe('DESPUES_IVA');
    expect(MARGEN_MODO_NUEVA).toBe('ANTES_IVA');
    expect(MARGEN_MODOS).toEqual(['ANTES_IVA', 'DESPUES_IVA']);
    for (const v of [undefined, null, '', 'DESPUES_IVA', 'antes_iva', 'otro', 1, {}]) expect(margenModoGuardado(v)).toBe('DESPUES_IVA');
    expect(margenModoGuardado('ANTES_IVA')).toBe('ANTES_IVA');
  });

  it('lo que entra en un DTO: sin campo se queda sin campo (un PATCH parcial no lo borra); el texto en cualquier caja', () => {
    expect(margenModoDeEntrada(undefined)).toBeUndefined();
    expect(margenModoDeEntrada(null)).toBeUndefined();
    expect(margenModoDeEntrada('')).toBeUndefined();
    expect(margenModoDeEntrada('  antes_iva ')).toBe('ANTES_IVA');
    expect(margenModoDeEntrada('Despues_IVA')).toBe('DESPUES_IVA');
    // Lo desconocido pasa tal cual para que la validación lo rechace.
    expect(margenModoDeEntrada('mitad')).toBe('MITAD');
    expect(margenModoDeEntrada(7)).toBe(7);
  });

  it('con descuento, IEPS y retención: el total es el mismo y el desglose cuadra', () => {
    const partidas = [
      item({ qty: 2, unitPrice: 500, discount: 20, ieps: 8, tax: 16 }),
      item({ qty: 1, unitPrice: 1000, tax: 16, retention: 10 }),
      item({ qty: 1, unitPrice: 0, laborHours: 3, laborRate: 250, tax: 16, discount: 5 }),
    ];
    const sinMargen = calculateTotals(partidas);
    const antes = calculateTotals(partidas, 20, ANTES);
    const despues = calculateTotals(partidas, 20, DESPUES);
    expect(antes.total).toBe(despues.total);
    expect(antes.total).toBe(round2(sinMargen.total * 1.2));
    expect(sumaDelDesglose(antes)).toBe(antes.total);
    // Cada componente lleva el margen: es lo que se imprime y se factura.
    expect(antes.discountTotal).toBe(round2(sinMargen.discountTotal * 1.2));
    expect(antes.iepsTotal).toBe(round2(sinMargen.iepsTotal * 1.2));
    expect(antes.retentionTotal).toBe(round2(sinMargen.retentionTotal * 1.2));
    expect(antes.laborTotal).toBe(round2(sinMargen.laborTotal * 1.2));
    // Después del IVA nada de eso lleva margen.
    expect(despues.discountTotal).toBe(sinMargen.discountTotal);
    expect(despues.retentionTotal).toBe(sinMargen.retentionTotal);
  });

  it('sin IVA (el cliente no pide factura): sin IVA ni retención en los dos modos y el desglose cuadra', () => {
    const partidas = [item({ qty: 2, unitPrice: 1000, tax: 16, retention: 4 }), item({ qty: 3, unitPrice: 33.33, tax: 16, discount: 15 })];
    const antes = calculateTotals(partidas, 20, { conIva: false, margenModo: 'ANTES_IVA' });
    const despues = calculateTotals(partidas, 20, { conIva: false, margenModo: 'DESPUES_IVA' });
    expect(antes.taxTotal).toBe(0);
    expect(antes.retentionTotal).toBe(0);
    expect(antes.total).toBe(despues.total);
    expect(sumaDelDesglose(antes)).toBe(antes.total);
    expect(antes.subtotal).toBeGreaterThan(despues.subtotal);
  });

  it('sin margen (nada, null o 0) los dos modos son la suma de las líneas, sin tocar nada', () => {
    const partidas = [item({ qty: 3, unitPrice: 99.99, tax: 16, discount: 10 })];
    const plano = calculateTotals(partidas);
    for (const margen of [undefined, null, 0]) {
      expect(calculateTotals(partidas, margen, ANTES)).toEqual(plano);
      expect(calculateTotals(partidas, margen, DESPUES)).toEqual(plano);
    }
  });

  it('margen negativo (descuento general): también cuadra', () => {
    const partidas = [item({ qty: 2, unitPrice: 1000, tax: 16, retention: 10, ieps: 3 })];
    const antes = calculateTotals(partidas, -5, ANTES);
    expect(antes.total).toBe(calculateTotals(partidas, -5, DESPUES).total);
    expect(sumaDelDesglose(antes)).toBe(antes.total);
    expect(antes.subtotal).toBe(1900);
  });

  it('el centavo de redondeo cae en el IVA y el total sigue siendo el de siempre', () => {
    // 3 × 33.33 y 7 × 19.99 con IVA 16 % y margen 17.5 %: cada componente redondeado no suma el total al centavo.
    const partidas = [item({ qty: 3, unitPrice: 33.33, tax: 16 }), item({ qty: 7, unitPrice: 19.99, tax: 16 })];
    const antes = calculateTotals(partidas, 17.5, ANTES);
    expect(antes.total).toBe(totalConMargen(calculateTotals(partidas).total, 17.5));
    expect(sumaDelDesglose(antes)).toBe(antes.total);
    const iva = calculateTotals(partidas).taxTotal * 1.175;
    expect(Math.abs(antes.taxTotal - iva)).toBeLessThan(0.02);
  });

  it('sin IVA y con redondeo difícil, el centavo cae en el subtotal y el desglose cuadra', () => {
    for (let n = 1; n < 40; n++) {
      const partidas = [item({ qty: n, unitPrice: 10.07 + n / 100, tax: 0 }), item({ qty: 1, unitPrice: 0.37 * n, tax: 0, discount: 7 })];
      const antes = calculateTotals(partidas, 12.5, ANTES);
      expect(sumaDelDesglose(antes)).toBe(antes.total);
      expect(antes.total).toBe(totalConMargen(calculateTotals(partidas).total, 12.5));
    }
  });

  it('1,000 cotizaciones al azar: mismo total que siempre, desglose al centavo, componentes a centavos', () => {
    let semilla = 20261205;
    const azar = () => {
      semilla = (semilla * 1664525 + 1013904223) % 4294967296;
      return semilla / 4294967296;
    };
    const entre = (a: number, b: number) => a + azar() * (b - a);
    const tasa = () => [0, 8, 16][Math.floor(azar() * 3)]!;
    for (let caso = 0; caso < 1000; caso++) {
      const partidas = Array.from({ length: 1 + Math.floor(azar() * 6) }, () =>
        item({
          qty: 1 + Math.floor(azar() * 12),
          unitPrice: round2(entre(0, 5000)),
          laborHours: azar() < 0.3 ? round2(entre(0, 9)) : 0,
          laborRate: azar() < 0.3 ? round2(entre(0, 600)) : 0,
          discount: azar() < 0.4 ? Math.floor(entre(0, 30)) : 0,
          tax: tasa(),
          ieps: azar() < 0.15 ? 8 : 0,
          retention: azar() < 0.2 ? Math.floor(entre(1, 11)) : 0,
        }),
      );
      const margen = round2(entre(-20, 60));
      const conIva = azar() < 0.8;
      const antes = calculateTotals(partidas, margen, { conIva, margenModo: 'ANTES_IVA' });
      const despues = calculateTotals(partidas, margen, { conIva, margenModo: 'DESPUES_IVA' });
      const mensaje = JSON.stringify({ caso, margen, conIva });
      expect(`${mensaje} ${antes.total}`).toBe(`${mensaje} ${despues.total}`);
      expect(`${mensaje} ${sumaDelDesglose(antes)}`).toBe(`${mensaje} ${antes.total}`);
      for (const valor of Object.values(antes)) expect(round2(valor)).toBe(valor);
    }
  });

  it('caso hallado al azar: un IVA de un centavo no queda en -0.01 por el reparto del centavo (cae en el subtotal)', () => {
    const partidas = [item({ qty: 1, unitPrice: 0.04, discount: 8, tax: 16, retention: 9 })];
    const antes = calculateTotals(partidas, 13.61, ANTES);
    expect(antes.taxTotal).toBeGreaterThanOrEqual(0);
    expect(antes.total).toBe(calculateTotals(partidas, 13.61, DESPUES).total);
    expect(sumaDelDesglose(antes)).toBe(antes.total);
  });

  it('con montos de centavos el IVA nunca queda negativo por el reparto del centavo y el desglose cuadra', () => {
    for (let centavos = 1; centavos <= 60; centavos++) {
      for (const margen of [5, 12.5, 17.5, 20, 33.3, 49.99, -10, -33.3]) {
        const partidas = [item({ qty: 1, unitPrice: centavos / 100, tax: 16 }), item({ qty: 1, unitPrice: (61 - centavos) / 100, tax: 16 })];
        const antes = calculateTotals(partidas, margen, ANTES);
        const mensaje = JSON.stringify({ centavos, margen });
        expect(`${mensaje} ${antes.taxTotal >= 0}`).toBe(`${mensaje} true`);
        expect(`${mensaje} ${sumaDelDesglose(antes)}`).toBe(`${mensaje} ${antes.total}`);
        expect(`${mensaje} ${antes.total}`).toBe(`${mensaje} ${calculateTotals(partidas, margen, DESPUES).total}`);
      }
    }
  });

  it('el modo no cambia el precio ni el total de cada partida: el margen es de la cotización, no de la línea', () => {
    const una = item({ qty: 2, unitPrice: 1000, tax: 16 });
    expect(calculateLine(una, { margenModo: 'ANTES_IVA' })).toEqual(calculateLine(una));
    expect(calculateLine(una, { margenModo: 'DESPUES_IVA' })).toEqual(calculateLine(una));
  });

  it('tipos: los dos modos son los únicos válidos', () => {
    const modos: MargenModo[] = ['ANTES_IVA', 'DESPUES_IVA'];
    expect(modos).toEqual([...MARGEN_MODOS]);
  });
});
