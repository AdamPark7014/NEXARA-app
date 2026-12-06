import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CotizacionesService } from './cotizaciones.service.js';
import { CreateCotizacionDto } from './dto/create-cotizacion.dto.js';
import { UpdateCotizacionDto } from './dto/update-cotizacion.dto.js';
import { VistaPreviaTotalesDto } from './dto/vista-previa-totales.dto.js';
import { VISTA_PREVIA_MAX_PARTIDAS, vistaPreviaDeTotales } from './totales-vista-previa.js';
import { VALORES_POR_OMISION_COTIZACION, valoresPorOmisionCotizacion } from './cotizacion-valores.js';
import { MARGEN_POR_OMISION } from './cotizar-frase.js';
import { condicionesPorOmision } from './personalizacion.js';

const partida = (extra: Record<string, unknown> = {}) => ({ name: 'Cámara', qty: 2, unitPrice: 1000, discount: 0, tax: 16, ...extra });

/** El servicio real, con la base de mentira de `cliente-sin-alta.spec.ts`: lo que `create` escribe es la verdad. */
function guardador() {
  const prisma = {
    cotizacion: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 50, ...data })),
    },
    salesClient: { findFirst: jest.fn().mockResolvedValue(null) },
    cotizacionItem: { deleteMany: jest.fn(), createMany: jest.fn() },
    $transaction: jest.fn().mockImplementation((fn: any) => fn(prisma)),
  } as any;
  const service = new CotizacionesService(
    prisma,
    { requestAutoApproval: jest.fn(), publishEntityLifecycle: jest.fn() } as any,
    {} as any,
    {} as any,
    { createClient: jest.fn() } as any,
    {} as any,
    { siguienteFolio: jest.fn().mockResolvedValue({ folio: 'COT-1', nomenclatura: 'COT', consecutivo: 1 }), registrarParticipante: jest.fn() } as any,
  );
  return { service, prisma };
}

type Cuerpo = { items: unknown[]; marginPercent?: number | null; depositPercent?: number; conIva?: boolean; marginMode?: 'ANTES_IVA' | 'DESPUES_IVA' };

/** Lo que guarda `create` con esos mismos datos. */
async function loGuardado(cuerpo: Cuerpo) {
  const { service, prisma } = guardador();
  await service.create({ clientName: 'Cliente', clienteSinAlta: true, ...cuerpo } as any, 15, 7, { id: 15, roleKey: 'administrativo' });
  return prisma.cotizacion.create.mock.calls[0][0].data;
}

const ESCENARIOS: Array<[string, Cuerpo]> = [
  ['una partida con IVA', { items: [partida()] }],
  ['con margen general de 20 y anticipo de 50', { items: [partida(), partida({ qty: 3, unitPrice: 333.33 })], marginPercent: 20, depositPercent: 50 }],
  ['con descuento por partida', { items: [partida({ discount: 15 }), partida({ discount: 5, unitPrice: 99.99 })], marginPercent: 10 }],
  ['sin IVA (el cliente no pide factura)', { items: [partida({ retention: 4, tax: 16 })], conIva: false, marginPercent: 20 }],
  ['con IEPS, retención y mano de obra', { items: [partida({ ieps: 8, retention: 10.67, laborHours: 3.5, laborRate: 450 })], marginPercent: 17.5, depositPercent: 30 }],
  ['con costo y margen por partida', { items: [partida({ unitCost: 700, marginPercent: 35, unitPrice: 0 }), partida({ unitCost: 50, unitPrice: 10 })], marginPercent: 20 }],
  ['con margen negativo y anticipo de 100', { items: [partida({ unitPrice: 123.45 })], marginPercent: -5, depositPercent: 100 }],
  ['redondeo difícil: centavos que se acumulan', { items: [partida({ qty: 7, unitPrice: 19.99 }), partida({ qty: 3, unitPrice: 0.1 }), partida({ qty: 11, unitPrice: 33.33, tax: 8 })], marginPercent: 12.5, depositPercent: 33 }],
  ['tasas escritas como texto', { items: [partida({ qty: '4', unitPrice: '250.50', tax: '16', discount: '10' })], marginPercent: 20 }],
  ['sin partidas (borrador vacío)', { items: [], marginPercent: 20, depositPercent: 50 }],
];

// Sin el campo (como mandan las apps viejas), antes del IVA (lo nuevo) y después del IVA (lo de siempre).
const MODOS: Array<[string, Pick<Cuerpo, 'marginMode'>]> = [
  ['sin marginMode', {}],
  ['antes del IVA', { marginMode: 'ANTES_IVA' }],
  ['después del IVA', { marginMode: 'DESPUES_IVA' }],
];

describe('la vista previa de totales es el mismo cálculo que al guardar', () => {
  const casos = ESCENARIOS.flatMap(([nombre, cuerpo]) => MODOS.map(([modo, extra]): [string, Cuerpo] => [`${nombre} · ${modo}`, { ...cuerpo, ...extra }]));
  it.each(casos)('%s', async (_nombre, cuerpo) => {
    const vista = vistaPreviaDeTotales(cuerpo);
    const guardado = await loGuardado(cuerpo);
    expect(vista.marginMode).toBe(guardado.marginMode);
    expect(vista.subtotal).toBe(Number(guardado.subtotal));
    expect(vista.discountTotal).toBe(Number(guardado.discountTotal));
    expect(vista.taxTotal).toBe(Number(guardado.taxTotal));
    expect(vista.iepsTotal).toBe(Number(guardado.iepsTotal));
    expect(vista.retentionTotal).toBe(Number(guardado.retentionTotal));
    expect(vista.total).toBe(Number(guardado.total));
    expect(vista.marginPercent).toBe(guardado.marginPercent);
    expect(vista.conIva).toBe(guardado.conIva);
    expect(vista.depositPercent).toBe(guardado.depositPercent);
    expect(vista.items).toEqual(
      guardado.items.create.map((i: any) => ({ unitPrice: Number(i.unitPrice), lineTotal: Number(i.lineTotal) })),
    );
  });

  it('sin marginMode (app vieja) se guarda como siempre, después del IVA; con valor se respeta (06-12-2026)', async () => {
    expect((await loGuardado({ items: [partida()], marginPercent: 20 })).marginMode).toBe('DESPUES_IVA');
    expect((await loGuardado({ items: [partida()], marginPercent: 20, marginMode: 'DESPUES_IVA' })).marginMode).toBe('DESPUES_IVA');
    expect((await loGuardado({ items: [partida()], marginPercent: 20, marginMode: 'ANTES_IVA' })).marginMode).toBe('ANTES_IVA');
  });

  it('en los dos modos el total guardado es el mismo; antes del IVA subtotal − descuento + impuestos − retención = total', async () => {
    for (const [, cuerpo] of ESCENARIOS) {
      const antes = await loGuardado({ ...cuerpo, marginMode: 'ANTES_IVA' });
      const despues = await loGuardado({ ...cuerpo, marginMode: 'DESPUES_IVA' });
      expect(Number(antes.total)).toBe(Number(despues.total));
      const suma = Number(antes.subtotal) - Number(antes.discountTotal) + Number(antes.taxTotal) + Number(antes.iepsTotal) - Number(antes.retentionTotal);
      expect(Math.round(suma * 100) / 100).toBe(Number(antes.total));
    }
  });
});

describe('vistaPreviaDeTotales', () => {
  it('desglosa un caso a mano: 2 × $1,000 con IVA, margen 20 y anticipo 50, el margen después del IVA (como siempre)', () => {
    const r = vistaPreviaDeTotales({ items: [partida()], marginPercent: 20, depositPercent: 50, marginMode: 'DESPUES_IVA' });
    expect(r).toEqual({
      conIva: true,
      marginMode: 'DESPUES_IVA',
      subtotal: 2000,
      discountTotal: 0,
      taxTotal: 320,
      iepsTotal: 0,
      retentionTotal: 0,
      baseConImpuestos: 2320,
      marginPercent: 20,
      marginAmount: 464,
      marginSubtotalAmount: 0,
      total: 2784,
      depositPercent: 50,
      depositAmount: 1392,
      balanceAmount: 1392,
      items: [{ unitPrice: 1000, lineTotal: 2320 }],
    });
  });

  it('el mismo caso con el margen antes del IVA (lo que manda la web y la app nueva): el total no se mueve y el desglose suma', () => {
    const r = vistaPreviaDeTotales({ items: [partida()], marginPercent: 20, depositPercent: 50, marginMode: 'ANTES_IVA' });
    expect(r).toEqual({
      conIva: true,
      marginMode: 'ANTES_IVA',
      subtotal: 2400,
      discountTotal: 0,
      taxTotal: 384,
      iepsTotal: 0,
      retentionTotal: 0,
      baseConImpuestos: 2320,
      marginPercent: 20,
      // Lo que el margen suma al total (con su IVA) sigue siendo 464: las apps que ya lo leen no cambian de sentido.
      marginAmount: 464,
      // Y lo que sube el subtotal, antes de impuestos.
      marginSubtotalAmount: 400,
      total: 2784,
      depositPercent: 50,
      depositAmount: 1392,
      balanceAmount: 1392,
      items: [{ unitPrice: 1000, lineTotal: 2320 }],
    });
    expect(r.subtotal - r.discountTotal + r.taxTotal + r.iepsTotal - r.retentionTotal).toBe(r.total);
  });

  it('con IEPS, retención, descuento y sin IVA el desglose antes del IVA también suma al total', () => {
    const cuerpo = { items: [partida({ ieps: 8, retention: 10, discount: 15, laborHours: 2, laborRate: 300 })], marginPercent: 17.5 };
    for (const conIva of [true, false]) {
      const r = vistaPreviaDeTotales({ ...cuerpo, conIva, marginMode: 'ANTES_IVA' });
      const otro = vistaPreviaDeTotales({ ...cuerpo, conIva, marginMode: 'DESPUES_IVA' });
      expect(r.total).toBe(otro.total);
      expect(Math.round((r.subtotal - r.discountTotal + r.taxTotal + r.iepsTotal - r.retentionTotal) * 100) / 100).toBe(r.total);
      expect(r.marginAmount).toBe(otro.marginAmount);
    }
  });

  it('sin margen no hay nada que repartir: los dos modos dan lo mismo', () => {
    const a = vistaPreviaDeTotales({ items: [partida()], marginMode: 'ANTES_IVA' });
    const d = vistaPreviaDeTotales({ items: [partida()], marginMode: 'DESPUES_IVA' });
    expect({ ...a, marginMode: 'X' }).toEqual({ ...d, marginMode: 'X' });
    expect(a).toMatchObject({ subtotal: 2000, taxTotal: 320, total: 2320, marginAmount: 0, marginSubtotalAmount: 0 });
  });

  it('sin margen ni anticipo se calcula como guardaría: total = base y anticipo en cero', () => {
    const r = vistaPreviaDeTotales({ items: [partida()] });
    expect(r).toMatchObject({ marginPercent: null, marginAmount: 0, total: 2320, baseConImpuestos: 2320, depositPercent: 0, depositAmount: 0, balanceAmount: 2320, marginMode: 'DESPUES_IVA' });
  });

  it('el anticipo es el que imprime el PDF: total × % redondeado a centavos', () => {
    const r = vistaPreviaDeTotales({ items: [partida({ qty: 3, unitPrice: 33.33 })], depositPercent: 33 });
    expect(r.depositAmount).toBe(Math.round(r.total * 33) / 100);
    expect(r.depositAmount + r.balanceAmount).toBeCloseTo(r.total, 2);
  });

  it('sin IVA no hay IVA ni retención', () => {
    const r = vistaPreviaDeTotales({ items: [partida({ retention: 10 })], conIva: false });
    expect(r).toMatchObject({ conIva: false, taxTotal: 0, retentionTotal: 0, total: 2000 });
  });

  it('un valor raro en una partida no revienta: se ignora o se normaliza como al guardar', () => {
    const r = vistaPreviaDeTotales({
      items: [null, 'texto', { qty: { x: 1 }, unitPrice: true, name: 42, tax: 'abc' }, { qty: 0, unitPrice: 100, tax: 16 }],
    });
    // Partida con cantidad mínima 1; lo que no es número cuenta como 0 y el IVA ilegible vuelve al 16 % de siempre.
    expect(r.items).toHaveLength(4);
    expect(r.items[3]).toEqual({ unitPrice: 100, lineTotal: 116 });
    expect(Number.isFinite(r.total)).toBe(true);
  });

  it('no escribe en ninguna parte: solo devuelve números', () => {
    expect(JSON.parse(JSON.stringify(vistaPreviaDeTotales({ items: [partida()] })))).toBeTruthy();
  });
});

describe('VistaPreviaTotalesDto', () => {
  const validar = (plano: Record<string, unknown>) =>
    validateSync(plainToInstance(VistaPreviaTotalesDto, plano, { enableImplicitConversion: true }), { whitelist: true, forbidNonWhitelisted: true });

  it('acepta el cuerpo normal, vacío o con el margen como texto', () => {
    expect(validar({ items: [partida()], marginPercent: 20, depositPercent: 50, conIva: true })).toHaveLength(0);
    expect(validar({})).toHaveLength(0);
    expect(validar({ marginPercent: '20,5' })).toHaveLength(0);
    expect(validar({ marginPercent: null })).toHaveLength(0);
    expect(plainToInstance(VistaPreviaTotalesDto, { marginPercent: '20,5' }).marginPercent).toBe(20.5);
  });
  it('marginMode: acepta los dos modos (en cualquier caja), null o vacío (como si no viniera); rechaza lo demás', () => {
    expect(validar({ marginMode: 'ANTES_IVA' })).toHaveLength(0);
    expect(validar({ marginMode: 'DESPUES_IVA' })).toHaveLength(0);
    expect(validar({ marginMode: 'antes_iva' })).toHaveLength(0);
    expect(validar({ marginMode: null })).toHaveLength(0);
    expect(validar({ marginMode: '' })).toHaveLength(0);
    expect(plainToInstance(VistaPreviaTotalesDto, { marginMode: ' despues_iva ' }).marginMode).toBe('DESPUES_IVA');
    expect(plainToInstance(VistaPreviaTotalesDto, { marginMode: null }).marginMode).toBeUndefined();
    for (const malo of ['MITAD', 'antes', 7, true, {}]) expect(validar({ marginMode: malo }).length).toBeGreaterThan(0);
  });
  it('los DTO de guardar (alta y edición) validan marginMode igual', () => {
    for (const Dto of [CreateCotizacionDto, UpdateCotizacionDto]) {
      const v = (plano: Record<string, unknown>) =>
        validateSync(plainToInstance(Dto, { items: [], ...plano }, { enableImplicitConversion: true }), { whitelist: true, forbidNonWhitelisted: true });
      expect(v({ marginMode: 'ANTES_IVA' })).toHaveLength(0);
      expect(v({ marginMode: 'despues_iva' })).toHaveLength(0);
      expect(v({ marginMode: null })).toHaveLength(0);
      expect(v({ marginMode: 'MITAD' }).length).toBeGreaterThan(0);
      // Un PATCH parcial sin el campo lo deja sin definir: no lo borra.
      expect(plainToInstance(Dto, { note: 'x' }).marginMode).toBeUndefined();
      expect(plainToInstance(Dto, { marginMode: null }).marginMode).toBeUndefined();
    }
  });
  it('rechaza lo que guardar también rechazaría', () => {
    const rechazados = [
      { depositPercent: 'mucho' },
      { depositPercent: 101 },
      { depositPercent: -1 },
      { depositPercent: 50.5 },
      { items: 'no' },
      { otraCosa: 1 },
    ].filter((cuerpo) => validar(cuerpo).length === 0);
    // Lo que debería rechazarse y pasó: ninguno.
    expect(rechazados).toEqual([]);
  });
  it('el margen fuera de rango se acota como al guardar (-100 a 1000), no se rechaza', () => {
    expect(plainToInstance(VistaPreviaTotalesDto, { marginPercent: 1001 }).marginPercent).toBe(1000);
    expect(plainToInstance(VistaPreviaTotalesDto, { marginPercent: -101 }).marginPercent).toBe(-100);
    expect(validar({ marginPercent: 1001 })).toHaveLength(0);
  });
  it(`tope de ${VISTA_PREVIA_MAX_PARTIDAS} partidas`, () => {
    expect(validar({ items: Array.from({ length: VISTA_PREVIA_MAX_PARTIDAS }, () => partida()) })).toHaveLength(0);
    expect(validar({ items: Array.from({ length: VISTA_PREVIA_MAX_PARTIDAS + 1 }, () => partida()) }).length).toBeGreaterThan(0);
  });
});

describe('valores por omisión de una cotización nueva', () => {
  it('son los de siempre de la web (margen 20, anticipo 50, vigencia 15 días, IVA 16) y el margen antes del IVA', () => {
    expect(valoresPorOmisionCotizacion()).toEqual({ marginPercent: 20, marginMode: 'ANTES_IVA', depositPercent: 50, validityDays: 15, taxPercent: 16, conIva: true, currency: 'MXN' });
  });
  it('lo que entrega no se puede alterar desde fuera', () => {
    const copia = valoresPorOmisionCotizacion();
    copia.marginPercent = 99;
    expect(valoresPorOmisionCotizacion().marginPercent).toBe(20);
    expect(Object.isFrozen(VALORES_POR_OMISION_COTIZACION)).toBe(true);
  });
  it('«Cotizar con IA» y las condiciones por segmento usan los mismos números (no los repiten)', () => {
    expect(MARGEN_POR_OMISION).toBe(VALORES_POR_OMISION_COTIZACION.marginPercent);
    for (const segmento of ['COMERCIAL', 'OBRA']) {
      expect(condicionesPorOmision(segmento)).toMatchObject({ anticipoPct: 50, vigenciaDias: 15 });
    }
    expect(condicionesPorOmision('LICITACION')).toMatchObject({ anticipoPct: 0, vigenciaDias: 30 });
  });
});

describe('compatibilidad con apps viejas (06-12-2026)', () => {
  it('sin marginMode la vista previa responde como antes: subtotal sin margen y marginAmount aparte', () => {
    const r = vistaPreviaDeTotales({ items: [partida()], marginPercent: 20 });
    expect(r).toMatchObject({ marginMode: 'DESPUES_IVA', subtotal: 2000, taxTotal: 320, marginAmount: 464, marginSubtotalAmount: 0, total: 2784 });
    // Lo que suma una app vieja en pantalla (subtotal + IVA + margen) cuadra con el total.
    expect(r.subtotal + r.taxTotal + r.marginAmount).toBe(r.total);
  });
});
