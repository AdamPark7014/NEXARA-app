import { describe, expect, it } from "vitest";
import {
  anchoDeBarra,
  cuandoSeTrabajo,
  detalleDeCandidato,
  filtrarCandidatos,
  fraccionATexto,
  nombreDeMes,
  ordenarCandidatos,
  pctDeAvance,
  quienLaTrabajo,
  rutaProyectoDesdeCotizacion,
  textoAFraccion,
  tonoDeAvance,
  tonoDeMargen,
  type Candidato,
} from "./costos";

describe("real contra cotizado", () => {
  it("el mismo color que el mockup: verde, ámbar y rojo", () => {
    expect(tonoDeAvance(8000, 8000)).toBe("ok");
    expect(tonoDeAvance(146300, 142000)).toBe("atencion");
    expect(tonoDeAvance(52100, 38400)).toBe("mal");
  });

  it("sin cotizado no hay comparación", () => {
    expect(tonoDeAvance(100, null)).toBe("neutro");
    expect(tonoDeAvance(100, 0)).toBe("neutro");
    expect(pctDeAvance(100, null)).toBeNull();
  });

  it("el 100 % queda a dos tercios de la barra y el exceso se topa", () => {
    expect(anchoDeBarra(8000, 8000)).toBeCloseTo(66.67, 1);
    expect(anchoDeBarra(52100, 38400)).toBeCloseTo(90.45, 1);
    expect(anchoDeBarra(9200, 6000)).toBe(100);
    expect(pctDeAvance(52100, 38400)).toBe(136);
  });

  it("margen", () => {
    expect(tonoDeMargen(16.6)).toBe("ok");
    expect(tonoDeMargen(6.9)).toBe("atencion");
    expect(tonoDeMargen(-1.2)).toBe("mal");
    expect(tonoDeMargen(null)).toBe("neutro");
  });
});

describe("porcentajes en campos", () => {
  it("fracción a texto y de regreso", () => {
    expect(fraccionATexto(0.25)).toBe("25");
    expect(fraccionATexto(0.015)).toBe("1.5");
    expect(fraccionATexto(null)).toBe("");
    expect(textoAFraccion("25")).toBe(0.25);
    expect(textoAFraccion("1,5")).toBe(0.015);
  });

  it("lo inválido no se convierte en cero", () => {
    expect(textoAFraccion("")).toBeNull();
    expect(textoAFraccion("abc")).toBeNull();
    expect(textoAFraccion("-3")).toBeNull();
  });
});

describe("bandeja", () => {
  const HOY = new Date("2026-12-24T18:00:00Z");
  const fila = { inicio: "2026-12-15T15:00:00.000Z", fin: "2026-12-15T18:00:00.000Z", dia: "2026-12-15", ultimoDia: "2026-12-15", dias: 1 };

  it("dice cuándo se trabajó con la hora de México", () => {
    expect(cuandoSeTrabajo(fila, HOY)).toBe("15 dic · 9:00 a 12:00");
    expect(cuandoSeTrabajo({ ...fila, inicio: "2026-12-15T20:30:00.000Z", fin: "2026-12-16T06:15:00.000Z" }, HOY)).toBe("15 dic · 14:30 a 0:15");
    expect(cuandoSeTrabajo({ ...fila, ultimoDia: "2026-12-18", dias: 3 }, HOY)).toBe("15 al 18 dic · 3 días");
    expect(cuandoSeTrabajo({ ...fila, dia: "2026-11-30", ultimoDia: "2026-12-02", dias: 2 }, HOY)).toBe("30 nov al 2 dic · 2 días");
    expect(cuandoSeTrabajo({ ...fila, dia: "2025-12-15", ultimoDia: "2025-12-15" }, HOY)).toBe("15 dic 2025 · 9:00 a 12:00");
  });

  it("dice quién la trabajó", () => {
    const ana = { id: 1, nombre: "Ana Ruiz", avatarUrl: null };
    expect(quienLaTrabajo({ gente: [ana], personas: 1 })).toBe("Ana Ruiz");
    expect(quienLaTrabajo({ gente: [ana], personas: 3 })).toBe("Ana Ruiz y 2 más");
    expect(quienLaTrabajo({ gente: [], personas: 2 })).toBe("2 personas");
  });

  it("nombra el mes, con el año si es de otro", () => {
    expect(nombreDeMes({ anio: 2026, mes: 12 }, HOY)).toBe("diciembre");
    expect(nombreDeMes({ anio: 2025, mes: 12 }, HOY)).toBe("diciembre de 2025");
    expect(nombreDeMes(null, HOY)).toBeNull();
  });

  it("cada destino dice qué es, y la cotización en qué va", () => {
    expect(detalleDeCandidato({ tipo: "PROYECTO", cliente: "IPADE" })).toBe("Proyecto · IPADE");
    expect(detalleDeCandidato({ tipo: "COTIZACION", estado: "APPROVED", cliente: null })).toBe("Cotización aceptada");
    expect(detalleDeCandidato({ tipo: "COTIZACION", estado: null, cliente: "IPADE" })).toBe("Cotización · IPADE");
  });

  it("primero lo sugerido, luego lo de su cliente y después lo demás", () => {
    const lista: Candidato[] = [
      { tipo: "PROYECTO", id: 1, nombre: "Uno", cliente: "Otro" },
      { tipo: "PROYECTO", id: 2, nombre: "Dos", cliente: "Bodegas Luna" },
      { tipo: "COTIZACION", id: 1, nombre: "Tres", cliente: null },
    ];
    const orden = (elegido: Parameters<typeof ordenarCandidatos>[1], cliente: string | null) =>
      ordenarCandidatos(lista, elegido, cliente).map((c) => c.nombre);
    expect(orden({ tipo: "COTIZACION", id: 1 }, "Bodegas Luna · Puebla")).toEqual(["Tres", "Dos", "Uno"]);
    expect(orden({ tipo: "INTERNA", id: null }, null)).toEqual(["Uno", "Dos", "Tres"]);
  });

  const lista: Candidato[] = [
    { tipo: "PROYECTO", id: 1, nombre: "CCTV Bodega Norte", cliente: "Bodegas Luna" },
    { tipo: "COTIZACION", id: 2, nombre: "NEX-0042 · Acceso", cliente: "Colegio Andrés" },
  ];

  it("busca por nombre o cliente, sin acentos", () => {
    expect(filtrarCandidatos(lista, "luna").map((c) => c.id)).toEqual([1]);
    expect(filtrarCandidatos(lista, "andres").map((c) => c.id)).toEqual([2]);
    expect(filtrarCandidatos(lista, "")).toHaveLength(2);
    expect(filtrarCandidatos(lista, "nada")).toHaveLength(0);
  });

  it("la ruta del alta de proyecto lleva cotización y cliente", () => {
    expect(rutaProyectoDesdeCotizacion(42, 7)).toBe("/erp/proyectos/nuevo?cotizacionId=42&clienteId=7");
    expect(rutaProyectoDesdeCotizacion(42)).toBe("/erp/proyectos/nuevo?cotizacionId=42");
  });
});
