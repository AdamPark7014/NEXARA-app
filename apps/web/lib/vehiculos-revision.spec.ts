import { describe, expect, it } from "vitest";
import { aMontoOpcional, siguienteEstatus, tonoSeveridad } from "./vehiculos-revision";

describe("vehiculos-revision", () => {
  it("avanza abierta → en reparación → cerrada", () => {
    expect(siguienteEstatus("ABIERTA")).toBe("EN_REPARACION");
    expect(siguienteEstatus("EN_REPARACION")).toBe("CERRADA");
    expect(siguienteEstatus("CERRADA")).toBeNull();
  });
  it("lee montos con signo, comas y espacios", () => {
    expect(aMontoOpcional("$1,250.505")).toBe(1250.51);
    expect(aMontoOpcional(" 800 ")).toBe(800);
    expect(aMontoOpcional("")).toBeNull();
    expect(aMontoOpcional("-5")).toBeNull();
    expect(aMontoOpcional("abc")).toBeNull();
  });
  it("da tono por severidad", () => {
    expect(tonoSeveridad("grave")).toBe("danger");
    expect(tonoSeveridad("media")).toBe("warning");
    expect(tonoSeveridad("leve")).toBe("neutral");
  });
});
