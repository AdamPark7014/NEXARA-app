import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cuandoFue,
  diasDe,
  errorDeFechas,
  fechasDe,
  fechasLegibles,
  filtrarReportes,
  nombreDelArchivo,
  pedirReporte,
  periodoDicho,
  type FichaReporte,
} from "./reportes";

const HOY = "2026-12-24";

describe("los periodos de un toque", () => {
  it("van del primer día a hoy, y el mes anterior completo", () => {
    expect(fechasDe("semana", HOY)).toEqual({ desde: "2026-12-21", hasta: HOY });
    expect(fechasDe("mes", HOY)).toEqual({ desde: "2026-12-01", hasta: HOY });
    expect(fechasDe("anterior", HOY)).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
    expect(fechasDe("trimestre", HOY)).toEqual({ desde: "2026-10-01", hasta: HOY });
    expect(fechasDe("anio", HOY)).toEqual({ desde: "2026-01-01", hasta: HOY });
  });

  it("cruzan bien el año y el domingo sigue en su semana", () => {
    expect(fechasDe("anterior", "2027-01-08")).toEqual({ desde: "2026-12-01", hasta: "2026-12-31" });
    expect(fechasDe("trimestre", "2027-01-08")).toEqual({ desde: "2026-11-01", hasta: "2027-01-08" });
    expect(fechasDe("semana", "2026-12-27").desde).toBe("2026-12-21");
  });

  it("el último trimestre siempre cabe en los reportes con fotos", () => {
    for (let m = 0; m < 24; m++) {
      const finDeMes = new Date(Date.UTC(2027, m + 1, 0)).toISOString().slice(0, 10);
      expect(diasDe(fechasDe("trimestre", finDeMes))).toBeLessThanOrEqual(93);
    }
  });

  it("unas fechas escritas a mano se revisan antes de pedir", () => {
    expect(errorDeFechas({ desde: "", hasta: HOY })?.campo).toBe("desde");
    expect(errorDeFechas({ desde: HOY, hasta: "2026-12-01" })?.campo).toBe("hasta");
    expect(errorDeFechas({ desde: "2025-01-01", hasta: HOY })?.mensaje).toBe("El periodo puede ser de hasta un año.");
    expect(errorDeFechas({ desde: "2026-01-01", hasta: "2026-12-31" })).toBeNull();
  });
});

describe("cómo se dicen", () => {
  it("las fechas, con el año solo cuando no es este", () => {
    expect(fechasLegibles({ desde: "2026-12-01", hasta: HOY }, HOY)).toBe("1 al 24 dic");
    expect(fechasLegibles({ desde: "2026-11-03", hasta: "2026-12-05" }, HOY)).toBe("3 nov al 5 dic");
    expect(fechasLegibles({ desde: "2025-12-20", hasta: "2026-01-05" }, HOY)).toBe("20 dic 2025 al 5 ene");
    expect(fechasLegibles({ desde: "2025-02-01", hasta: "2025-02-28" }, HOY)).toBe("1 al 28 feb 2025");
    expect(fechasLegibles({ desde: HOY, hasta: HOY }, HOY)).toBe("24 dic");
  });

  it("un mes entero por su nombre y un año entero por su número", () => {
    expect(periodoDicho("2026-11-01", "2026-11-30", HOY)).toBe("noviembre");
    expect(periodoDicho("2025-02-01", "2025-02-28", HOY)).toBe("febrero 2025");
    expect(periodoDicho("2025-01-01", "2025-12-31", HOY)).toBe("2025");
    expect(periodoDicho("2026-12-01", HOY, HOY)).toBe("1 al 24 dic");
    expect(periodoDicho(null, null, HOY)).toBeNull();
  });

  it("cuándo se descargó, con la hora de México", () => {
    const ahora = new Date("2026-12-24T20:00:00Z");
    expect(cuandoFue("2026-12-24T17:20:00Z", ahora)).toBe("11:20");
    // Las 03:00 UTC del 24 todavía son el 23 en México.
    expect(cuandoFue("2026-12-24T03:00:00Z", ahora)).toBe("ayer");
    expect(cuandoFue("2026-12-14T17:00:00Z", ahora)).toBe("14 dic");
    expect(cuandoFue("no es fecha", ahora)).toBe("");
  });
});

describe("buscar", () => {
  const r = (titulo: string, descripcion: string, formatos: FichaReporte["formatos"] = ["xlsx"]) => ({ clave: "viaticos", titulo, descripcion, formatos, conPeriodo: true }) as FichaReporte;
  const todos = [r("Viáticos", "Lo pedido y lo comprobado."), r("Vehículos", "Uso, kilómetros y gasolina."), r("Proyectos", "Avance y cierre.", ["xlsx", "pdf"])];
  it("no se fija en acentos ni mayúsculas, y también encuentra por lo que trae o por el formato", () => {
    expect(filtrarReportes(todos, "VIATICO").map((x) => x.titulo)).toEqual(["Viáticos"]);
    expect(filtrarReportes(todos, "kilometros").map((x) => x.titulo)).toEqual(["Vehículos"]);
    expect(filtrarReportes(todos, "pdf").map((x) => x.titulo)).toEqual(["Proyectos"]);
    expect(filtrarReportes(todos, "  ")).toHaveLength(3);
  });
});

describe("la descarga", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("pide las fechas y el formato, y se queda con el nombre que puso el servidor", async () => {
    const f = vi.fn().mockResolvedValue(new Response("x", { status: 200, headers: { "Content-Disposition": 'attachment; filename="asistencia-2026-12-01-a-2026-12-24.xlsx"' } }));
    vi.stubGlobal("fetch", f);
    const { nombre } = await pedirReporte("t", "asistencia", "xlsx", { desde: "2026-12-01", hasta: HOY });
    expect(String(f.mock.calls[0][0])).toContain("exports/reportes/asistencia?desde=2026-12-01&hasta=2026-12-24&formato=xlsx");
    expect(nombre).toBe("asistencia-2026-12-01-a-2026-12-24.xlsx");
  });

  it("si falla deja el mensaje del servidor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"message":"No hay nada en ese periodo."}', { status: 404 })));
    await expect(pedirReporte("t", "viaticos", "pdf", null)).rejects.toThrow("No hay nada en ese periodo.");
  });

  it("sin nombre del servidor usa uno que se entienda", () => {
    expect(nombreDelArchivo(null, "clientes.xlsx")).toBe("clientes.xlsx");
    expect(nombreDelArchivo("attachment; filename*=UTF-8''vi%C3%A1ticos.xlsx", "x")).toBe("viáticos.xlsx");
  });
});
