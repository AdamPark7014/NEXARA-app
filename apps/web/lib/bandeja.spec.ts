import { describe, expect, it } from "vitest";
import { armarBandeja } from "./bandeja";

describe("bandeja única de Aprobaciones (15-11)", () => {
  it("junta lo que espera la firma y calla lo que no hay", () => {
    const g = armarBandeja({
      revisiones: { pendientes: [{ titulo: "Instalar NVR", paraTi: true, persona: { nombre: "Israel" } }, { titulo: "De otro jefe", paraTi: false }] },
      viaticos: [{ estatus: "Pendiente", montoSolicitado: 220 }, { estatus: "Pagado", montoSolicitado: 500 }],
      semana: { lunes: "2026-11-02", totales: { extrasMinutosPendientes: 3373, descuentosSugeridosTotal: 2571.43, faltasInjustificadas: 7 } },
      solicitudes: { received: [{ status: "ACCEPTED" }] },
      firmas: [],
    });
    expect(g.map((x) => [x.clave, x.cantidad])).toEqual([
      ["evidencias", 1],
      ["viaticos", 1],
      ["extras", 56],
      ["descuentos", 7],
    ]);
    expect(g[0].ejemplos[0]).toEqual({ titulo: "Instalar NVR", detalle: "Israel" });
  });

  it("sin nada pendiente no hay grupos", () => {
    expect(armarBandeja({})).toEqual([]);
  });

  it("incluye bajas por aprobar y para revisar", () => {
    const g = armarBandeja({
      bajasPendientes: [{ id: 1, user: { nombre: "Ana" }, motivo: "RENUNCIA" }],
      bajasVoBo: [{ id: 2, user: { nombre: "Luis" }, justificacion: "Autorizado en junta" }],
    });
    expect(g.map((x) => x.clave)).toEqual(["bajas", "bajasRevisar"]);
    expect(g[0].titulo).toBe("Bajas por aprobar");
    expect(g[1].titulo).toBe("Bajas por confirmar");
  });
});

describe("bajas solo a quien puede verlas (C3, 18-11-2026)", () => {
  it("administrativo (finanzas@) no las pide; rh y dirección sí", async () => {
    const { veBajas } = await import("./bandeja");
    expect(veBajas("administrativo")).toBe(false);
    expect(veBajas("contabilidad")).toBe(false);
    expect(veBajas("rh")).toBe(true);
    expect(veBajas("ceo")).toBe(true);
    // La API solo deja ver bajas a RH y al CEO: los directores de área recibían 403 en cada pantalla.
    expect(veBajas("dir_operaciones")).toBe(false);
    expect(veBajas("dir_admin")).toBe(false);
    expect(veBajas("vendedor", true)).toBe(true);
    expect(veBajas(undefined)).toBe(true);
  });
});
