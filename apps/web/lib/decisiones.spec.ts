import { describe, expect, it } from "vitest";
import { rutaDecision } from "./decisiones";
import { gruposDeDecision } from "./bandeja";

describe("Lo que me toca decidir", () => {
  it("cada grupo decide con la ruta de su módulo; rechazar lleva motivo", () => {
    expect(rutaDecision("gastos", 4, "aprobar")).toEqual({ path: "expenses/4/approve", method: "PATCH", body: { action: "approve", note: undefined } });
    expect(rutaDecision("vehiculos", 5, "rechazar", "Sin unidad")).toMatchObject({ path: "vehicles/5/approve", body: { action: "reject", note: "Sin unidad" } });
    expect(rutaDecision("herramientas", 6, "rechazar", "No hay")).toEqual({ path: "tool-requests/6/reject", method: "POST", body: { adminNotes: "No hay" } });
    expect(rutaDecision("cotizaciones", 7, "aprobar")).toBeNull();
  });

  it("pasa los grupos a la bandeja con su resumen y sin vacíos", () => {
    const g = gruposDeDecision([
      { clave: "gastos", titulo: "Gastos por autorizar", cantidad: 2, importe: 1500, href: "/x", elementos: [] },
      { clave: "vehiculos", titulo: "Préstamos", cantidad: 0, importe: null, href: "/y", elementos: [] },
      { clave: "cotizaciones", titulo: "Cotizaciones por revisar", cantidad: 1, importe: null, href: "/z", elementos: [] },
    ]);
    expect(g.map((x) => x.clave)).toEqual(["gastos", "cotizaciones"]);
    expect(g[0].resumen).toMatch(/2 esperan tu autorización/);
    expect(g[0].resumen).toMatch(/1,500/);
    expect(g[1].resumen).toMatch(/revisar una cotización/);
    expect(gruposDeDecision(null)).toEqual([]);
  });
});
