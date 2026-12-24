import { describe, expect, it } from "vitest";
import { puedeAnularse, siguientePaso } from "./medidas-rh";

describe("pasos de una medida disciplinaria", () => {
  it("avanza de uno en uno y pide la hoja solo al firmar", () => {
    const pasos = ["BORRADOR", "NOTIFICADA", "FIRMADA"].map((estado) => siguientePaso({ estado, tipo: "AMONESTACION_ESCRITA" }));
    expect(pasos.map((p) => p?.estado)).toEqual(["NOTIFICADA", "FIRMADA", "CERRADA"]);
    expect(pasos.map((p) => Boolean(p?.pideDocumento))).toEqual([false, true, false]);
  });
  it("lo cerrado o anulado no se mueve, y la suspensión sin reglamento solo se anula", () => {
    expect(siguientePaso({ estado: "CERRADA", tipo: "SUSPENSION" })).toBeNull();
    expect(puedeAnularse("ANULADA")).toBe(false);
    expect(siguientePaso({ estado: "BORRADOR", tipo: "SUSPENSION", avisoReglamento: "Falta" })).toBeNull();
    expect(puedeAnularse("BORRADOR")).toBe(true);
  });
});
