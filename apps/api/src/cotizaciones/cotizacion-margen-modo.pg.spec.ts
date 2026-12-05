/**
 * El margen antes o después del IVA contra un Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`):
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:55777/molde npx jest --runInBand src/cotizaciones/cotizacion-margen-modo.pg
 *
 * La URL apunta a una base YA MIGRADA y desechable (ver `common/piloto/base-desechable.ts`). Aquí se comprueba lo que
 * la base de mentira no puede: que la migración deje el modo en DESPUES_IVA para lo que ya existía (la columna nace con
 * ese valor), que el servicio pueda escribir los dos valores, y que la regla R21 del vigilante («el total de toda
 * cotización es la suma de sus partidas con margen») no marque como rota una cotización que guardó el margen antes del
 * IVA —pero sí una que quedó descuadrada— en ninguno de los dos modos.
 */
import { conBaseDesechable } from '../common/piloto/base-desechable';
import { REGLAS_VIGILANTE } from '../common/vigilante/reglas-vigilante';
import { calculateLine, calculateTotals, normalizeItems, type MargenModo } from './cotizacion-totals';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const R21 = REGLAS_VIGILANTE.find((r) => r.id === 'R21')!;

conBaseDesechable('margen antes o después del IVA contra Postgres real', (base) => {
  let consecutivo = 0;

  async function empresa() {
    return base.prisma.companyProfile.create({ data: { legalName: 'Empresa de prueba', rfc: 'XAXX010101000' } });
  }

  /** Guarda una cotización como lo hace `CotizacionesService.create`. `modo` ausente = una fila de antes (el default de la base). */
  async function guardar(
    companyId: number,
    partidas: Array<Record<string, unknown>>,
    margen: number | null,
    modo: MargenModo | undefined,
    extra: { conIva?: boolean; estropear?: Record<string, number> } = {},
  ) {
    const conIva = extra.conIva !== false;
    const items = normalizeItems(partidas as never);
    const t = calculateTotals(items, margen, { conIva, margenModo: modo });
    consecutivo += 1;
    const creada = await base.prisma.cotizacion.create({
      data: {
        quoteNumber: `PRUEBA-${consecutivo}`,
        issueDate: new Date('2026-12-05T12:00:00Z'),
        companyId,
        marginPercent: margen,
        ...(modo ? { marginMode: modo } : {}),
        conIva,
        subtotal: round2(t.subtotal),
        discountTotal: round2(t.discountTotal),
        taxTotal: round2(t.taxTotal),
        iepsTotal: round2(t.iepsTotal),
        retentionTotal: round2(t.retentionTotal),
        total: round2(t.total),
        ...(extra.estropear ?? {}),
        items: { create: items.map((i) => ({ ...i, lineTotal: round2(calculateLine(i, { conIva }).total) })) as never },
      },
    });
    return creada;
  }

  const rotas = async () => (await base.prisma.$queryRawUnsafe<Array<{ id: number }>>(R21.sql)).map((f) => f.id);

  it('una fila que no dice su modo (como las que ya había) queda en DESPUES_IVA, y el servicio puede escribir los dos', async () => {
    const { id: companyId } = await empresa();
    const vieja = await guardar(companyId, [{ name: 'Cámara', qty: 2, unitPrice: 1000, tax: 16 }], 20, undefined);
    expect(vieja.marginMode).toBe('DESPUES_IVA');
    expect(Number(vieja.subtotal)).toBe(2000);
    const nueva = await guardar(companyId, [{ name: 'Cámara', qty: 2, unitPrice: 1000, tax: 16 }], 20, 'ANTES_IVA');
    expect(nueva.marginMode).toBe('ANTES_IVA');
    expect(Number(nueva.subtotal)).toBe(2400);
    expect(Number(nueva.total)).toBe(Number(vieja.total));
    const cambiada = await base.prisma.cotizacion.update({ where: { id: vieja.id }, data: { marginMode: 'ANTES_IVA' } });
    expect(cambiada.marginMode).toBe('ANTES_IVA');
    await expect(base.prisma.$executeRawUnsafe(`update cotizaciones set "marginMode" = 'MITAD' where id = ${vieja.id}`)).rejects.toThrow();
  });

  it('R21 no marca una cotización bien guardada, en ningún modo, con descuento, IEPS, retención, mano de obra ni sin IVA', async () => {
    const { id: companyId } = await empresa();
    const partidas = [
      { name: 'Cámara', qty: 3, unitPrice: 1234.56, discount: 10, tax: 16, ieps: 8 },
      { name: 'Instalación', qty: 1, unitPrice: 0, laborHours: 5, laborRate: 311.11, tax: 16, retention: 6 },
    ];
    for (const modo of [undefined, 'DESPUES_IVA', 'ANTES_IVA'] as const) {
      await guardar(companyId, partidas, 20, modo);
      await guardar(companyId, partidas, 17.5, modo, { conIva: false });
      await guardar(companyId, partidas, null, modo);
      await guardar(companyId, partidas, -5, modo);
    }
    expect(await rotas()).toEqual([]);
  });

  it('R21 aguanta el redondeo de 300 cotizaciones al azar guardadas antes del IVA (el centavo cae en IVA o subtotal)', async () => {
    const { id: companyId } = await empresa();
    let semilla = 99;
    const azar = () => {
      semilla = (semilla * 1664525 + 1013904223) % 4294967296;
      return semilla / 4294967296;
    };
    const entre = (a: number, b: number) => a + azar() * (b - a);
    for (let caso = 0; caso < 300; caso++) {
      const partidas = Array.from({ length: 1 + Math.floor(azar() * 6) }, () => ({
        name: 'Partida',
        qty: 1 + Math.floor(azar() * 12),
        unitPrice: round2(entre(0, 5000)),
        discount: azar() < 0.4 ? Math.floor(entre(0, 30)) : 0,
        tax: [0, 8, 16][Math.floor(azar() * 3)],
        ieps: azar() < 0.15 ? 8 : 0,
        retention: azar() < 0.2 ? Math.floor(entre(1, 11)) : 0,
      }));
      await guardar(companyId, partidas, round2(entre(-20, 60)), 'ANTES_IVA', { conIva: azar() < 0.8 });
    }
    expect(await rotas()).toEqual([]);
  });

  it('R21 sí marca lo descuadrado: un total movido, o el margen aplicado dos veces al subtotal', async () => {
    const { id: companyId } = await empresa();
    const partidas = [{ name: 'Cámara', qty: 2, unitPrice: 1000, tax: 16 }];
    const bien = await guardar(companyId, partidas, 20, 'ANTES_IVA');
    const totalMovido = await guardar(companyId, partidas, 20, 'ANTES_IVA', { estropear: { total: 2000 } });
    // Antes del IVA con el subtotal sin margen (lo que pasaría si alguien guardara con el modo equivocado).
    const subtotalSinMargen = await guardar(companyId, partidas, 20, 'ANTES_IVA', { estropear: { subtotal: 2000, taxTotal: 320 } });
    // Después del IVA con el subtotal ya multiplicado.
    const dobleMargen = await guardar(companyId, partidas, 20, 'DESPUES_IVA', { estropear: { subtotal: 2400, taxTotal: 384 } });
    const marcadas = await rotas();
    expect(marcadas).not.toContain(bien.id);
    expect(marcadas.sort()).toEqual([totalMovido.id, subtotalSinMargen.id, dobleMargen.id].sort());
  });
});
