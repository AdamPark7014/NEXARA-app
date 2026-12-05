import { describe, expect, it } from "vitest";
import {
  cambiosEntre,
  documentoDesdeDetalle,
  documentoVacio,
  partidaNueva,
  payloadDeDocumento,
  totalesDePartidas,
  type PartidaEditor,
} from "./cotizacion-documento";
import type { CotizacionDetalle, PartidaCotizacion } from "./cotizaciones-api";
import { desgloseDeTotal, indicadoresDe } from "./cotizaciones-detalle";
import { margenModoGuardado } from "./cotizacion-valores";

/**
 * El margen general de la cotización, antes o después del IVA (decisión de Adam, 05-12-2026).
 *
 * `totalesDePartidas` es el espejo en la web de `calculateTotals` de la API (`apps/api/src/cotizaciones/cotizacion-totals.ts`,
 * `conMargenAntesDelIva`): mismos números, mismo redondeo y el centavo sobrante en el mismo lugar. Aquí abajo va una copia
 * de ese cálculo como referencia, para comparar la web contra ella con casos fijos y con miles al azar.
 */

// ─── La referencia: copia de lo que hace la API ──────────────────────────────

type Linea = { qty: number; unitPrice: number; laborHours: number; laborRate: number; discount: number; tax: number };
type SumasApi = { subtotal: number; discountTotal: number; taxTotal: number; total: number; centavoSobrante: number };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** `calculateLine` + `calculateTotals` de la API, sin IEPS ni retención (el editor no los captura). */
function referenciaApi(lineas: Linea[], margen: number | null, conIva: boolean, modo: "ANTES_IVA" | "DESPUES_IVA"): SumasApi {
  const acc = lineas.reduce<SumasApi>(
    (suma, l) => {
      const tax = conIva ? l.tax : 0;
      const productAmount = l.qty * l.unitPrice;
      const laborAmount = l.laborHours * l.laborRate;
      const subtotal = productAmount + laborAmount;
      const discount = subtotal * (l.discount / 100);
      const taxable = subtotal - discount;
      const taxAmount = taxable * (tax / 100);
      return {
        subtotal: suma.subtotal + subtotal,
        discountTotal: suma.discountTotal + discount,
        taxTotal: suma.taxTotal + taxAmount,
        total: suma.total + (taxable + taxAmount + taxable * (0 / 100) - taxable * (0 / 100)),
        centavoSobrante: 0,
      };
    },
    { subtotal: 0, discountTotal: 0, taxTotal: 0, total: 0, centavoSobrante: 0 },
  );
  const pct = margen == null ? null : round2(Math.min(1000, Math.max(-100, margen)));
  if (pct == null || pct === 0) return acc;
  const factor = 1 + pct / 100;
  if (modo === "DESPUES_IVA") return { ...acc, total: round2(acc.total * factor) };
  const escalar = (n: number) => round2(n * factor);
  const total = round2(acc.total * factor);
  let subtotal = escalar(acc.subtotal);
  let taxTotal = escalar(acc.taxTotal);
  const discountTotal = escalar(acc.discountTotal);
  const diferencia = round2(total - (subtotal - discountTotal + taxTotal));
  if (diferencia !== 0) {
    if (taxTotal > 0) taxTotal = round2(taxTotal + diferencia);
    else subtotal = round2(subtotal + diferencia);
  }
  return { subtotal, discountTotal, taxTotal, total, centavoSobrante: diferencia };
}

const centavos = (n: number) => Math.round(n * 100);

const partida = (parcial: Partial<PartidaEditor>) => partidaNueva({ name: "Partida", qty: 1, unitPrice: 0, tax: 16, ...parcial });
const lineaDe = (p: PartidaEditor): Linea => ({
  qty: Number(p.qty || 0),
  unitPrice: Number(p.unitPrice || 0),
  laborHours: Number(p.laborHours || 0),
  laborRate: Number(p.laborRate || 0),
  discount: Number(p.discount || 0),
  tax: Number(p.tax ?? 16),
});

// ─── Los números de la API, a mano ───────────────────────────────────────────

describe("totalesDePartidas · margen antes o después del IVA", () => {
  const dosDeMil = [partida({ name: "Cámara", qty: 2, unitPrice: 1000 })];

  it("2 × $1,000, IVA 16 y margen 20: antes del IVA son 2,400 + 384 = 2,784", () => {
    expect(totalesDePartidas(dosDeMil, 20, true, "ANTES_IVA")).toMatchObject({
      margenModo: "ANTES_IVA",
      subtotal: 2400,
      iva: 384,
      total: 2784,
      baseConIva: 2320,
      margenMonto: 464,
      margenSubtotal: 400,
    });
  });

  it("el mismo caso después del IVA: 2,000 + 320 y el margen se suma al final, total 2,784", () => {
    expect(totalesDePartidas(dosDeMil, 20, true, "DESPUES_IVA")).toMatchObject({
      margenModo: "DESPUES_IVA",
      subtotal: 2000,
      iva: 320,
      total: 2784,
      baseConIva: 2320,
      margenMonto: 464,
      margenSubtotal: 0,
    });
  });

  it("sin modo es la forma de siempre: después del IVA (una cotización vieja calcula como hoy)", () => {
    const sinModo = totalesDePartidas(dosDeMil, 20);
    expect(sinModo).toMatchObject({ margenModo: "DESPUES_IVA", subtotal: 2000, iva: 320, total: 2784, margenSubtotal: 0 });
    expect(totalesDePartidas(dosDeMil, 20, true, null)).toEqual(sinModo);
    expect(totalesDePartidas(dosDeMil, 20, true, undefined)).toEqual(sinModo);
    expect(totalesDePartidas(dosDeMil, 20, true, "otra cosa" as never)).toEqual(sinModo);
  });

  it("con descuento y mano de obra: el descuento también sube con el margen", () => {
    // 3 × 1,500 con 10 % de descuento y 4 h × 250: bruto 5,500, descuento 550, neto 4,950, IVA 792, base 5,742.
    const partidas = [partida({ qty: 3, unitPrice: 1500, discount: 10, laborHours: 4, laborRate: 250 })];
    const antes = totalesDePartidas(partidas, 20, true, "ANTES_IVA");
    expect(antes).toMatchObject({ subtotal: 5940, iva: 950.4, total: 6890.4, baseConIva: 5742, margenSubtotal: 990 });
    const despues = totalesDePartidas(partidas, 20, true, "DESPUES_IVA");
    expect(despues).toMatchObject({ subtotal: 4950, iva: 792, total: 6890.4 });
  });

  it("sin IVA (el cliente no pide factura): todo el margen cae en el subtotal", () => {
    const antes = totalesDePartidas(dosDeMil, 20, false, "ANTES_IVA");
    expect(antes).toMatchObject({ conIva: false, subtotal: 2400, iva: 0, total: 2400, margenSubtotal: 400 });
    expect(totalesDePartidas(dosDeMil, 20, false, "DESPUES_IVA")).toMatchObject({ subtotal: 2000, iva: 0, total: 2400 });
  });

  it("margen negativo: baja el subtotal y el IVA", () => {
    expect(totalesDePartidas(dosDeMil, -10, true, "ANTES_IVA")).toMatchObject({ subtotal: 1800, iva: 288, total: 2088, margenSubtotal: -200 });
    expect(totalesDePartidas(dosDeMil, -10, true, "DESPUES_IVA")).toMatchObject({ subtotal: 2000, iva: 320, total: 2088 });
  });

  it("sin margen (nada, vacío o 0) los dos modos son lo mismo: subtotal + IVA", () => {
    for (const margen of [null, undefined, 0]) {
      for (const modo of ["ANTES_IVA", "DESPUES_IVA"] as const) {
        expect(totalesDePartidas(dosDeMil, margen, true, modo)).toMatchObject({
          subtotal: 2000,
          iva: 320,
          total: 2320,
          margenMonto: 0,
          margenSubtotal: 0,
        });
      }
    }
  });

  it("el centavo que sobra al redondear cae en el IVA, igual que en la API", () => {
    // 2 × 79.20 con 5 % de descuento y margen 12: subtotal 177.41, descuento 8.87 e IVA 26.97 sumarían 195.51, y el total es 195.50.
    const partidas = [partida({ qty: 2, unitPrice: 79.2, discount: 5 })];
    const t = totalesDePartidas(partidas, 12, true, "ANTES_IVA");
    expect(t).toMatchObject({ subtotal: 168.54, iva: 26.96, total: 195.5 });
    expect(centavos(t.subtotal + t.iva)).toBe(centavos(t.total));
  });

  it("sin IVA, el centavo que sobra cae en el subtotal", () => {
    const partidas = [partida({ qty: 3, unitPrice: 158.39, discount: 10 })];
    const t = totalesDePartidas(partidas, 15, false, "ANTES_IVA");
    expect(t).toMatchObject({ iva: 0, subtotal: 491.8, total: 491.8 });
  });

  it("los renglones sin nombre no cuentan, en los dos modos", () => {
    const partidas = [...dosDeMil, partida({ name: "", qty: 5, unitPrice: 999 })];
    expect(totalesDePartidas(partidas, 20, true, "ANTES_IVA").total).toBe(2784);
    expect(totalesDePartidas(partidas, 20, true, "DESPUES_IVA").total).toBe(2784);
  });

  it("los renglones por grupo siguen siendo lo que valen las partidas, sin margen", () => {
    const partidas = [partida({ qty: 1, unitPrice: 1000, grupo: "EQUIPOS" }), partida({ qty: 1, unitPrice: 1000, grupo: "MANO_DE_OBRA" })];
    const t = totalesDePartidas(partidas, 20, true, "ANTES_IVA");
    expect(t.porGrupo).toMatchObject({ EQUIPOS: 1000, MANO_DE_OBRA: 1000 });
    expect(t.subtotal).toBe(2400);
  });
});

// ─── Paridad con la API, al azar ─────────────────────────────────────────────

describe("totalesDePartidas · paridad con la API al azar", () => {
  /** Generador con semilla: la misma tanda en cada corrida. */
  function azar(semilla: number) {
    let s = semilla >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
  }

  function tanda(cuantos: number) {
    const r = azar(20261205);
    const entre = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
    const uno = <T,>(lista: T[]) => lista[Math.floor(r() * lista.length)]!;
    return Array.from({ length: cuantos }, () => {
      const partidas = Array.from({ length: entre(1, 6) }, () =>
        partida({
          qty: entre(1, 12),
          unitPrice: entre(1, 500_000) / 100,
          discount: uno([0, 0, 5, 10, 15, 25]),
          tax: uno([0, 8, 16, 16]),
          laborHours: uno([0, 0, 1.5, 4, 2.25]),
          laborRate: uno([0, 350, 187.5, 99.99]),
        }),
      );
      return { partidas, margen: entre(-3000, 30000) / 100, conIva: r() < 0.85 };
    });
  }

  it("antes del IVA: subtotal, IVA y total son los de la API, y subtotal + IVA = total al centavo", () => {
    let conCentavoSobrante = 0;
    let sinCentavoSobrante = 0;
    for (const { partidas, margen, conIva } of tanda(3000)) {
      const ref = referenciaApi(partidas.map(lineaDe), margen, conIva, "ANTES_IVA");
      const web = totalesDePartidas(partidas, margen, conIva, "ANTES_IVA");
      const contexto = JSON.stringify({ partidas: partidas.map(lineaDe), margen, conIva });
      expect(centavos(web.total), contexto).toBe(centavos(ref.total));
      if (margen !== 0) {
        expect(centavos(web.iva), contexto).toBe(centavos(ref.taxTotal));
        expect(centavos(web.subtotal), contexto).toBe(centavos(ref.subtotal - ref.discountTotal));
      }
      expect(centavos(web.subtotal + web.iva), contexto).toBe(centavos(web.total));
      // Es lo que dice la API que suma el margen al subtotal (sin el margen, las partidas tal como se capturaron).
      const sinMargen = totalesDePartidas(partidas, null, conIva);
      expect(centavos(web.margenSubtotal), contexto).toBe(centavos(web.subtotal - sinMargen.subtotal));
      if (ref.centavoSobrante !== 0) conCentavoSobrante += 1;
      else sinCentavoSobrante += 1;
    }
    // La tanda ejercita las dos ramas: con y sin centavo sobrante que repartir (si un día ya no, esta prueba dejó de probarlo).
    expect(conCentavoSobrante).toBeGreaterThan(20);
    expect(sinCentavoSobrante).toBeGreaterThan(20);
  });

  it("después del IVA: el total es el de la API y el desglose no lleva margen", () => {
    for (const { partidas, margen, conIva } of tanda(3000)) {
      const ref = referenciaApi(partidas.map(lineaDe), margen, conIva, "DESPUES_IVA");
      const web = totalesDePartidas(partidas, margen, conIva, "DESPUES_IVA");
      const contexto = JSON.stringify({ partidas: partidas.map(lineaDe), margen, conIva });
      expect(centavos(web.total), contexto).toBe(centavos(ref.total));
      expect(web.margenSubtotal).toBe(0);
      const sinMargen = totalesDePartidas(partidas, null, conIva);
      expect(web.subtotal).toBe(sinMargen.subtotal);
      expect(web.iva).toBe(sinMargen.iva);
    }
  });

  it("el total es el mismo antes y después del IVA, al centavo", () => {
    for (const { partidas, margen, conIva } of tanda(3000)) {
      const antes = totalesDePartidas(partidas, margen, conIva, "ANTES_IVA").total;
      const despues = totalesDePartidas(partidas, margen, conIva, "DESPUES_IVA").total;
      expect(centavos(antes), JSON.stringify({ margen, conIva })).toBe(centavos(despues));
    }
  });
});

// ─── El documento del editor y lo que se guarda ──────────────────────────────

describe("documento · modo del margen", () => {
  const DETALLE = {
    id: 7,
    folio: "NEX-LJ75100126-0007",
    quoteNumber: "NEX-LJ75100126-0007",
    estado: "BORRADOR",
    estadoEtiqueta: "Borrador",
    bloqueada: false,
    segmento: "COMERCIAL",
    segmentoEtiqueta: "Comercial",
    revision: 1,
    issueDate: "2026-09-18T00:00:00.000Z",
    validUntil: "2026-10-03T00:00:00.000Z",
    clientName: "Plaza Norte",
    projectName: "CCTV",
    depositPercent: 50,
    marginPercent: 20,
    subtotal: 2000,
    taxTotal: 320,
    total: 2784,
    incluyeInstalacion: false,
    terminos: { modalidad: "SUMINISTRO", titulo: "Términos", lineas: [], partes: [] },
    grupos: [],
    totalesPorGrupo: { EQUIPOS: 0, MATERIALES: 0, MANO_DE_OBRA: 0 },
    items: [{ id: 1, name: "Cámara", qty: 2, unitPrice: 1000, unit: "Pieza", tax: 16 }],
    participantes: [],
    actividades: [],
  } as unknown as CotizacionDetalle;

  it("una cotización nueva nace con el margen antes del IVA y lo manda al crearse", () => {
    const doc = documentoVacio("COMERCIAL", new Date(2026, 8, 18));
    expect(doc.marginMode).toBe("ANTES_IVA");
    expect(payloadDeDocumento({ ...doc, clientName: "Hotel" }).marginMode).toBe("ANTES_IVA");
  });

  it("una guardada sin el campo (o con otra cosa) es después del IVA, como siempre", () => {
    expect(documentoDesdeDetalle(DETALLE).marginMode).toBe("DESPUES_IVA");
    expect(documentoDesdeDetalle({ ...DETALLE, marginMode: null } as CotizacionDetalle).marginMode).toBe("DESPUES_IVA");
    expect(documentoDesdeDetalle({ ...DETALLE, marginMode: "raro" } as unknown as CotizacionDetalle).marginMode).toBe("DESPUES_IVA");
    expect(documentoDesdeDetalle({ ...DETALLE, marginMode: "ANTES_IVA" }).marginMode).toBe("ANTES_IVA");
    expect(margenModoGuardado(undefined)).toBe("DESPUES_IVA");
  });

  it("el payload incluye el modo y un guardado que no lo cambió no lo manda", () => {
    const doc = documentoDesdeDetalle(DETALLE);
    const base = payloadDeDocumento(doc);
    expect(base.marginMode).toBe("DESPUES_IVA");
    // Abrir y no tocar nada: ningún cambio.
    expect(cambiosEntre(base, payloadDeDocumento(documentoDesdeDetalle(DETALLE)))).toEqual({});
    // Cambiar otra cosa (el margen, el cliente): el modo no viaja, así la API no lo cambia ni lo borra.
    const otroMargen = payloadDeDocumento({ ...doc, marginPercent: 25, clientName: "Otro" });
    expect(Object.keys(cambiosEntre(base, otroMargen)).sort()).toEqual(["clientName", "marginPercent"]);
    // Cambiar solo el modo: viaja solo el modo.
    expect(cambiosEntre(base, payloadDeDocumento({ ...doc, marginMode: "ANTES_IVA" }))).toEqual({ marginMode: "ANTES_IVA" });
  });

  it("los totales del documento salen con el modo de la cotización", () => {
    const vieja = documentoDesdeDetalle(DETALLE);
    const partidas = vieja.partidas;
    expect(totalesDePartidas(partidas, vieja.marginPercent, vieja.conIva, vieja.marginMode)).toMatchObject({ subtotal: 2000, iva: 320, total: 2784 });
    const nueva = { ...vieja, marginMode: "ANTES_IVA" as const };
    expect(totalesDePartidas(partidas, nueva.marginPercent, nueva.conIva, nueva.marginMode)).toMatchObject({ subtotal: 2400, iva: 384, total: 2784 });
  });
});

// ─── La ficha de una cotización guardada ─────────────────────────────────────

describe("desgloseDeTotal e indicadores · modo del margen", () => {
  const items: PartidaCotizacion[] = [{ id: 1, name: "Cámara", qty: 2, unitPrice: 1000, tax: 16 }];

  it("antes del IVA: el desglose suma al total y dice cuánto margen incluye, sin sumarlo otra vez", () => {
    const d = desgloseDeTotal({ items, conIva: true, marginMode: "ANTES_IVA", marginPercent: 20, subtotal: 2400, taxTotal: 384, total: 2784 });
    expect(d).toMatchObject({
      margenModo: "ANTES_IVA",
      subtotal: 2400,
      iva: 384,
      total: 2784,
      ajuste: null,
      descuento: 0,
      ieps: 0,
      retenciones: 0,
      margenIncluido: { porcentaje: 20, monto: 400 },
    });
  });

  it("antes del IVA con descuento, IEPS y retención: todo cuadra con el total y no queda «Ajuste»", () => {
    // Bruto 5,500 (3 × 1,500 + 4 h × 250) con margen 20: 6,600 − descuento 660 + IVA 950.40 + IEPS 80 − retención 40 = 6,930.40.
    const d = desgloseDeTotal({
      items: [{ id: 1, name: "Cámara", qty: 3, unitPrice: 1500, laborHours: 4, laborRate: 250, discount: 10, tax: 16 }],
      conIva: true,
      marginMode: "ANTES_IVA",
      marginPercent: 20,
      subtotal: 6600,
      discountTotal: 660,
      taxTotal: 950.4,
      iepsTotal: 80,
      retentionTotal: 40,
      total: 6930.4,
    });
    expect(d).toMatchObject({ ajuste: null, descuento: 660, ieps: 80, retenciones: 40, margenIncluido: { porcentaje: 20, monto: 1100 } });
  });

  it("antes del IVA sin margen puesto no hay línea de margen incluido", () => {
    const d = desgloseDeTotal({ items, conIva: true, marginMode: "ANTES_IVA", marginPercent: null, subtotal: 2000, taxTotal: 320, total: 2320 });
    expect(d.margenIncluido).toBeNull();
    expect(d.ajuste).toBeNull();
  });

  it("después del IVA (o sin el dato) es igual que hoy: el margen aparece como «ajuste» y no hay renglones nuevos", () => {
    for (const marginMode of [undefined, null, "DESPUES_IVA"] as const) {
      const d = desgloseDeTotal({ items, conIva: true, marginMode, marginPercent: 20, discountTotal: 100, subtotal: 2000, taxTotal: 320, total: 2784 });
      expect(d).toMatchObject({ margenModo: "DESPUES_IVA", ajuste: 464, descuento: null, ieps: null, retenciones: null, margenIncluido: null });
    }
  });

  it("el indicador de margen dice dónde se aplicó", () => {
    expect(indicadoresDe({ marginPercent: 20, marginMode: "ANTES_IVA" }, null)[0]).toMatchObject({ titulo: "Margen 20 %", texto: "Antes del IVA: sube el subtotal" });
    expect(indicadoresDe({ marginPercent: 20, marginMode: "DESPUES_IVA" }, null)[0]).toMatchObject({ texto: "Sobre el total con IVA" });
    expect(indicadoresDe({ marginPercent: 20 }, null)[0]).toMatchObject({ texto: "Sobre el total con IVA" });
  });
});
