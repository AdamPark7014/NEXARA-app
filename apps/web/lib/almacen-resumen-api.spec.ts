import { describe, expect, it } from "vitest";
import {
  cantidadPorPedir,
  conUnidad,
  descripcionDePedido,
  diaCercano,
  elDia,
  formularioDeFaltantes,
  textoDeVuelta,
  tonoDeExistencia,
  type FilaBajoMinimo,
} from "@/lib/almacen-resumen-api";

const HOY = "2026-12-16";
const faltante = (over: Partial<FilaBajoMinimo> = {}): FilaBajoMinimo => ({
  stockLevelId: 1,
  productId: 7,
  sku: "CAB-6",
  producto: "Cable UTP Cat 6",
  unidad: "caja",
  lugar: "Bodega central",
  existencia: 2,
  minimo: 5,
  sugerido: 8,
  agotado: false,
  pedido: null,
  ...over,
});

describe("los días, contra el que dice el servidor", () => {
  it("cerca se dice con palabras o con el día; lejos, con la fecha", () => {
    expect(["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2027-01-08"].map((d) => diaCercano(d, HOY))).toEqual(["ayer", "hoy", "mañana", "vie 18", "8 ene"]);
  });

  it("dentro de una frase lleva artículo solo cuando es una fecha", () => {
    expect(["2026-12-16", "2026-12-18", "2027-01-08"].map((d) => elDia(d, HOY))).toEqual(["hoy", "el vie 18", "el 8 ene"]);
  });

  it("cuándo vuelve una herramienta", () => {
    expect(textoDeVuelta({ tarde: 1, vuelve: "2026-12-15" }, HOY)).toEqual({ texto: "1 día tarde", tono: "danger" });
    expect(textoDeVuelta({ tarde: 0, vuelve: HOY }, HOY)).toEqual({ texto: "Vuelve hoy", tono: "info" });
    expect(textoDeVuelta({ tarde: 0, vuelve: "2026-12-18" }, HOY)).toEqual({ texto: "Vuelve vie 18", tono: "neutral" });
  });
});

describe("cantidades", () => {
  it("las palabras llevan plural y las abreviaturas no", () => {
    expect(conUnidad(1, "caja")).toBe("1 caja");
    expect(conUnidad(2, "caja")).toBe("2 cajas");
    expect(conUnidad(140, "pz")).toBe("140 pz");
  });

  it("rojo si queda menos de lo justo; ámbar si todavía aguanta", () => {
    expect(tonoDeExistencia({ existencia: 2, minimo: 5 })).toBe("danger");
    expect(tonoDeExistencia({ existencia: 4, minimo: 5 })).toBe("warning");
    expect(tonoDeExistencia({ existencia: 0, minimo: 0 })).toBe("danger");
  });
});

describe("pedir a Compras lo que falta", () => {
  it("pide lo sugerido y, si no hay sugerencia, lo que falta para el mínimo", () => {
    expect(cantidadPorPedir(faltante())).toBe(8);
    expect(cantidadPorPedir(faltante({ sugerido: 0 }))).toBe(3);
    expect(cantidadPorPedir(faltante({ sugerido: 0, existencia: 5 }))).toBe(1);
  });

  it("el SKU sobrevive aunque el nombre sea larguísimo: con él se reconoce lo ya pedido", () => {
    const texto = descripcionDePedido({ producto: "x".repeat(400), sku: "CAB-6" });
    expect(texto).toHaveLength(300);
    expect(texto.endsWith(" (CAB-6)")).toBe(true);
  });

  it("deja el formulario lleno, urgente si algo ya se agotó, y con tope de renglones", () => {
    const uno = formularioDeFaltantes([faltante()]);
    expect(uno).toMatchObject({ para: "Reponer Cable UTP Cat 6", urgente: false, renglones: [{ material: "Cable UTP Cat 6 (CAB-6)", cantidad: "8" }] });
    const muchos = formularioDeFaltantes(Array.from({ length: 60 }, (_, i) => faltante({ stockLevelId: i, agotado: i === 3 })));
    expect(muchos.renglones).toHaveLength(50);
    expect(muchos).toMatchObject({ para: "Reponer 50 artículos de almacén", urgente: true });
  });
});
