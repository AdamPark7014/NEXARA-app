import { describe, expect, it } from "vitest";
import { conceptoNuevo, conceptosDe, conLaActual, problemaDeConceptos, totalDeConceptos } from "./_conceptos";
import { separarCorreos, textoDeTimbrado, timbradoBloqueado, type ConexionTimbrado } from "./_entrega";
import { estadoComercial, pasaFiltro } from "./_parts";

const conexion = (estado: ConexionTimbrado["estado"]): ConexionTimbrado => ({
  estado,
  mensaje: null,
  ambiente: "pruebas",
  proveedor: "facturama",
  seriesFaltantes: [],
  puedeCrearSeries: false,
});

describe("conceptos de la factura", () => {
  it("al editar conserva todos los conceptos, con descuento y retenciones", () => {
    const c = conceptosDe([
      { description: "A", quantity: "2", unitPrice: "100", taxRate: "16", discount: "10", ivaRetRate: "10.6667" },
      { description: "B", quantity: 1, unitPrice: 50, taxRate: 0 },
    ]);
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ quantity: 2, unitPrice: 100, discount: 10, ivaRetRate: 10.6667 });
    expect(c[1]).toMatchObject({ taxRate: 0, discount: undefined });
  });

  it("suma igual que el servidor: redondea cada renglón al centavo", () => {
    expect(
      totalDeConceptos([
        { ...conceptoNuevo(), quantity: 1, unitPrice: 1000 },
        { ...conceptoNuevo(), quantity: 3, unitPrice: 333.33 },
      ]),
    ).toBe(2319.99);
  });

  it("dice qué falta y en cuál concepto", () => {
    const bueno = { ...conceptoNuevo(), description: "A", unitPrice: 1 };
    expect(problemaDeConceptos([bueno])).toBeNull();
    expect(problemaDeConceptos([bueno, { ...bueno, unitPrice: 0 }])).toContain("concepto 2");
    expect(problemaDeConceptos([{ ...bueno, satProductKey: "801" }])).toContain("8 dígitos");
    expect(problemaDeConceptos([{ ...bueno, discount: bueno.quantity * bueno.unitPrice }])).toContain("descuento");
  });
});

describe("retenciones del concepto", () => {
  const base = [["", "Sin retención"], ["10", "10 %"]];
  it("ofrece las de siempre y conserva la que ya traía el borrador", () => {
    expect(conLaActual(base, 10)).toEqual(base);
    expect(conLaActual(base)).toEqual(base);
    expect(conLaActual(base, 6)).toEqual([...base, ["6", "6 %"]]);
  });
});

describe("timbrado y envío", () => {
  it("solo bloquea cuando de verdad no se puede timbrar", () => {
    expect(timbradoBloqueado(null)).toBe(false);
    expect(timbradoBloqueado(conexion("sin_respuesta"))).toBe(false);
    expect(timbradoBloqueado(conexion("credenciales"))).toBe(true);
    expect(timbradoBloqueado(conexion("faltan_series"))).toBe(true);
  });

  it("avisa que en pruebas no son fiscales", () => {
    expect(textoDeTimbrado(conexion("conectado"))).toContain("no son fiscales");
    expect(textoDeTimbrado({ ...conexion("conectado"), ambiente: "produccion" })).toBe("Timbra con Facturama");
  });

  it("separa correos pegados de cualquier forma, sin repetir", () => {
    expect(separarCorreos("a@x.mx; b@x.mx,\n a@x.mx")).toEqual(["a@x.mx", "b@x.mx"]);
  });
});

describe("lo que abren las cifras de Facturación", () => {
  const f = (o: object) => ({ status: "SENT", totalAmount: 100, paidAmount: 0, ...o });
  it("por cobrar: con saldo, sin borradores, canceladas ni notas", () => {
    expect(pasaFiltro(f({ paidAmount: 40 }), "POR_COBRAR")).toBe(true);
    expect(pasaFiltro(f({ vencida: true }), "POR_COBRAR")).toBe(true);
    expect(pasaFiltro(f({ status: "PAID", paidAmount: "100" }), "POR_COBRAR")).toBe(false);
    for (const o of [{ status: "DRAFT" }, { status: "CANCELLED" }, { esNotaCredito: true }]) expect(pasaFiltro(f(o), "POR_COBRAR")).toBe(false);
  });
  it("cobrado: con algún pago; los estados de siempre siguen igual", () => {
    expect(pasaFiltro(f({ paidAmount: 40 }), "COBRADO")).toBe(true);
    expect(pasaFiltro(f({}), "COBRADO")).toBe(false);
    expect(pasaFiltro(f({ vencida: true }), "OVERDUE")).toBe(true);
    expect(pasaFiltro(f({}), "")).toBe(true);
  });
});

describe("estado comercial", () => {
  it("la nota de crédito no se cobra ni se vence", () => {
    expect(estadoComercial({ status: "CREDITED", esNotaCredito: true })).toBe("NOTA");
    expect(estadoComercial({ status: "SENT", vencida: true })).toBe("OVERDUE");
    expect(estadoComercial({ status: "CANCELLED", esNotaCredito: true })).toBe("CANCELLED");
  });
});
