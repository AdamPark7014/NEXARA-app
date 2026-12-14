import { describe, expect, it } from "vitest";
import { duracion } from "./actividades-panel-api";

describe("duración en palabras", () => {
  it("separa horas y minutos", () => {
    expect(duracion(40)).toBe("40 min");
    expect(duracion(60)).toBe("1 h");
    expect(duracion(95)).toBe("1 h 35 min");
    expect(duracion(-3)).toBe("0 min");
  });
});
