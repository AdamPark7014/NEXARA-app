import { describe, expect, it } from "vitest";
import { moduloDeRuta, moduloSinAcceso } from "./modulo-sin-acceso";

describe("módulo sin acceso por la dirección", () => {
  it("reconoce el módulo de la página, también en subrutas", () => {
    expect(moduloDeRuta("/erp/finance/expenses")?.id).toBe("expenses-admin");
    expect(moduloDeRuta("/erp/finance/expenses/12?x=1")?.id).toBe("expenses-admin");
  });

  it("gana el módulo más específico", () => {
    expect(moduloDeRuta("/erp/almacen/herramientas")?.id).toBe("erp-herramientas");
    expect(moduloDeRuta("/erp/almacen")?.id).toBe("erp-almacen");
  });

  it("la pre-nómina es parte de Nómina: quien no lleva Nómina tampoco la abre por la dirección", () => {
    expect(moduloDeRuta("/erp/finance/prenomina")?.id).toBe("employee-payments");
    expect(moduloSinAcceso("/erp/hr/prenomina", ["employee-payments"])?.label).toBe("Nómina");
    expect(moduloSinAcceso("/erp/hr/prenomina", ["hr"])).toBeNull();
  });

  it("solo bloquea lo que la API ocultó", () => {
    expect(moduloSinAcceso("/erp/finance/expenses", ["expenses-admin"])?.label).toBe("Gastos");
    expect(moduloSinAcceso("/erp/finance/expenses", ["employee-payments"])).toBeNull();
    expect(moduloSinAcceso("/erp/finance/expenses", [])).toBeNull();
    expect(moduloSinAcceso("/erp", ["expenses-admin"])).toBeNull();
  });
});
