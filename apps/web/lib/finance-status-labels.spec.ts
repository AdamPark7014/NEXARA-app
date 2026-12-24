import { describe, expect, it } from "vitest";
import { satFormaPagoLabel } from "./finance-status-labels";

describe("satFormaPagoLabel", () => {
  it("lee la clave como la guarda la base («FP03») y como la escribe el SAT («03»)", () => {
    expect(satFormaPagoLabel("FP03")).toBe("03 · Transferencia electrónica");
    expect(satFormaPagoLabel("03")).toBe("03 · Transferencia electrónica");
    expect(satFormaPagoLabel("1")).toBe("01 · Efectivo");
    expect(satFormaPagoLabel("FP99")).toBe("99 · Por definir");
  });

  it("lo que no conoce lo deja como llegó, y lo vacío es una raya", () => {
    expect(satFormaPagoLabel("77")).toBe("77");
    expect(satFormaPagoLabel(null)).toBe("—");
  });
});
