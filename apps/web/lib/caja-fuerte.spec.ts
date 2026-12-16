import { describe, expect, it } from "vitest";
import { iniciales, reloj } from "./caja-fuerte";

describe("caja fuerte", () => {
  it("reloj de la caja abierta", () => {
    expect(reloj(252_000)).toBe("4:12");
    expect(reloj(300_000)).toBe("5:00");
    expect(reloj(-5)).toBe("0:00");
    expect(reloj(400)).toBe("0:01");
  });
  it("iniciales del cliente", () => {
    expect(iniciales("Grupo Tusa")).toBe("GT");
    expect(iniciales("Oxxo")).toBe("OX");
    expect(iniciales("  ")).toBe("");
  });
});
