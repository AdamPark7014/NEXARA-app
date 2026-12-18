import { describe, expect, it } from "vitest";
import { horasCortas, tonoAtencion } from "./atencion-solicitudes";

describe("atención a solicitudes", () => {
  it("horas legibles", () => {
    expect(horasCortas(0.4)).toBe("24 min");
    expect(horasCortas(3.5)).toBe("3 h 30 min");
    expect(horasCortas(2)).toBe("2 h");
    expect(horasCortas(30)).toBe("1 d 6 h");
    expect(horasCortas(null)).toBe("—");
  });

  it("tono: verde si casi todo a tiempo y nada vencido; rojo si hay vencidas o va mal", () => {
    expect(tonoAtencion({ dentroDeMetaPct: 95, pendientesFueraDeMeta: 0 })).toBe("success");
    expect(tonoAtencion({ dentroDeMetaPct: 75, pendientesFueraDeMeta: 0 })).toBe("warning");
    expect(tonoAtencion({ dentroDeMetaPct: 95, pendientesFueraDeMeta: 2 })).toBe("danger");
    expect(tonoAtencion({ dentroDeMetaPct: 50, pendientesFueraDeMeta: 0 })).toBe("danger");
    expect(tonoAtencion({ dentroDeMetaPct: null, pendientesFueraDeMeta: 0 })).toBe("neutral");
  });
});
