import { describe, expect, it } from "vitest";
import { dineroDeTarjeta, errorDelRango, importeEn, nombreDelRango, otrasMonedas, puedeCuadrarBanco, puedeRegistrarPagos, rangoDe } from "./contabilidad-hoy";

const HOY = "2026-12-24";

describe("portada de Contabilidad · periodos", () => {
  it("arma los periodos de siempre, también al cruzar de año", () => {
    expect(rangoDe("mes", HOY)).toEqual({ from: "2026-12-01", to: HOY });
    expect(rangoDe("anterior", HOY)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(rangoDe("anterior", "2027-01-05")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(rangoDe("anio", HOY)).toEqual({ from: "2026-01-01", to: HOY });
  });

  it("los dice como se dicen", () => {
    expect(nombreDelRango(rangoDe("mes", HOY), HOY)).toEqual({ nombre: "Diciembre", enCurso: true });
    expect(nombreDelRango(rangoDe("anterior", HOY), HOY)).toEqual({ nombre: "Noviembre", enCurso: false });
    expect(nombreDelRango({ from: "2025-12-01", to: "2025-12-31" }, HOY).nombre).toBe("Diciembre de 2025");
    expect(nombreDelRango({ from: "2026-12-01", to: "2026-12-31" }, "2026-12-31")).toEqual({ nombre: "Diciembre", enCurso: false });
    expect(nombreDelRango(rangoDe("anio", HOY), HOY)).toEqual({ nombre: "2026", enCurso: true });
    expect(nombreDelRango({ from: "2026-12-03", to: "2026-12-10" }, HOY).nombre).toBe("Del 3 al 10 dic");
    expect(nombreDelRango({ from: "2026-11-28", to: "2026-12-10" }, HOY).nombre).toBe("Del 28 nov al 10 dic");
    expect(nombreDelRango({ from: "2025-12-28", to: "2026-01-10" }, HOY).nombre).toBe("Del 28 dic 2025 al 10 ene 2026");
    expect(nombreDelRango({ from: HOY, to: HOY }, HOY).nombre).toBe("El 24 dic");
  });

  it("dice qué fecha corregir", () => {
    expect(errorDelRango({ from: "", to: HOY })?.campo).toBe("from");
    expect(errorDelRango({ from: HOY, to: "2026-12-01" })?.mensaje).toContain("va antes");
    expect(errorDelRango({ from: "2026-12-01", to: HOY })).toBeNull();
  });
});

describe("portada de Contabilidad · dinero", () => {
  it("abrevia desde el millón y no suma monedas", () => {
    expect(dineroDeTarjeta(612400)).toBe("$612,400");
    expect(dineroDeTarjeta(1_283_000)).toBe("$1.28 M");
    expect(dineroDeTarjeta(-1_500_000)).toBe("−$1.5 M");
    expect(importeEn(5000, "USD")).toBe("US$5,000");
    expect(importeEn(92000.5, "MXN")).toBe("$92,000.50");
    expect(otrasMonedas({ total: 1, otras: [{ moneda: "USD", total: 5000 }] })).toBe("y US$5,000");
    expect(otrasMonedas({ total: 1, otras: [] })).toBeNull();
  });
});

describe("quién registra y quién cuadra", () => {
  it("la Mesa concedida por correo trae los dos; administración solo registra", () => {
    expect(puedeRegistrarPagos({ email: "finanzas@nexara.com.mx", permissions: [] })).toBe(true);
    expect(puedeCuadrarBanco({ email: "finanzas@nexara.com.mx", permissions: [] })).toBe(true);
    expect(puedeRegistrarPagos({ permissions: ["invoicing.manage"] })).toBe(true);
    expect(puedeCuadrarBanco({ permissions: ["invoicing.manage", "banking.view"] })).toBe(false);
  });
});
