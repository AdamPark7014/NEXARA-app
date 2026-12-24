import { describe, expect, it } from "vitest";
import { cuandoLaPidio, dondeEsta, ordenDeInventario, periodoDelPrestamo, sePuedeAvisar, sumarDias, textoDelKit, type Poseedor } from "@/lib/herramientas-api";

const HOY = "2026-12-16";
const trae = (over: Partial<Poseedor> = {}): Poseedor => ({
  persona: { id: 16, nombre: "Israel Ramos", avatarUrl: null },
  tipo: "PRESTAMO",
  prestamoId: 5,
  vuelve: "2026-12-18",
  tarde: 0,
  para: null,
  ...over,
});

describe("cuándo se pide y cuándo se pidió", () => {
  it("el periodo se lee como frase", () => {
    expect(periodoDelPrestamo("2026-12-17", "2026-12-18", "2026-12-14")).toBe("Del jue 17 al vie 18");
    expect(periodoDelPrestamo("2026-12-18", "2026-12-18", HOY)).toBe("El vie 18");
    expect(periodoDelPrestamo(HOY, HOY, HOY)).toBe("Hoy");
    expect(periodoDelPrestamo(HOY, "2026-12-18", HOY)).toBe("De hoy al vie 18");
    expect(periodoDelPrestamo(HOY, "2026-12-17", HOY)).toBe("De hoy a mañana");
  });

  it("lo de hoy dice la hora; lo de antes, el día", () => {
    expect(cuandoLaPidio("2026-12-16T15:12:00.000Z", HOY)).toMatch(/^pedida 9:12/);
    // 23:30 del 15 en México ya es 16 en UTC.
    expect(cuandoLaPidio("2026-12-16T05:30:00.000Z", HOY)).toBe("pedida ayer");
    expect(cuandoLaPidio("2026-12-14T18:00:00.000Z", HOY)).toBe("pedida el lun 14");
  });

  it("sumar días cruza el mes sin perder uno", () => {
    expect(sumarDias("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("se le avisa a alguien una vez por hora", () => {
    const ahora = new Date("2026-12-16T18:00:00.000Z");
    expect(sePuedeAvisar(null, ahora)).toBe(true);
    expect(sePuedeAvisar("2026-12-16T17:30:00.000Z", ahora)).toBe(false);
    expect(sePuedeAvisar("2026-12-16T16:59:00.000Z", ahora)).toBe(true);
  });
});

describe("dónde anda cada una", () => {
  it("lo que debía volver manda sobre lo demás", () => {
    expect(dondeEsta("ASSIGNED", trae({ tarde: 2, vuelve: "2026-12-14" }), HOY)).toMatchObject({ texto: "No ha vuelto", tono: "danger" });
    expect(dondeEsta("ASSIGNED", trae(), HOY).texto).toBe("Vuelve vie 18");
    expect(dondeEsta("AVAILABLE", null, HOY).texto).toBe("Disponible");
  });

  it("en la lista: primero lo que no ha vuelto, luego lo prestado, luego lo que está en almacén", () => {
    const orden = [ordenDeInventario("AVAILABLE", null), ordenDeInventario("ASSIGNED", trae()), ordenDeInventario("ASSIGNED", trae({ tarde: 1 }))];
    expect(orden[2]).toBeLessThan(orden[1]);
    expect(orden[1]).toBeLessThan(orden[0]);
  });
});

it("el kit dice lo que le falta", () => {
  expect(textoDelKit({ clase: "REPORTES", cuantos: 1 }, HOY).texto).toBe("1 reporte");
  expect(textoDelKit({ clase: "REVISION_VENCIDA", dia: "2026-12-01" }, HOY)).toMatchObject({ texto: "Revisión vencida", tono: "danger" });
  expect(textoDelKit({ clase: "REVISION_PROXIMA", dia: "2026-12-20" }, HOY).texto).toBe("Revisión dom 20");
  expect(textoDelKit({ clase: "COMPLETO" }, HOY).tono).toBe("success");
});
