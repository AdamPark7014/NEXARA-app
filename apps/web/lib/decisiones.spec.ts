import { describe, expect, it } from "vitest";
import { accionDe, leerDecisiones, rutaDecision, sinAlerta, type ComoSeDecide, type GrupoDecision } from "./decisiones";
import { armarBandeja, gruposDeDecision, juntarBandeja } from "./bandeja";

const VIATICOS: ComoSeDecide = {
  aprobar: { metodo: "PATCH", ruta: "viatics/{id}/approve", cuerpo: { action: "approve" } },
  rechazar: { metodo: "PATCH", ruta: "viatics/{id}/approve", cuerpo: { action: "reject" }, campoMotivo: "note" },
};

describe("Lo que me toca decidir", () => {
  it("cada grupo decide con la ruta que manda la API; rechazar lleva motivo", () => {
    expect(rutaDecision({ clave: "viaticos", decision: VIATICOS }, 9, "aprobar")).toEqual({ path: "viatics/9/approve", method: "PATCH", body: { action: "approve" } });
    expect(rutaDecision({ clave: "viaticos", decision: VIATICOS }, 9, "rechazar", "No procede")).toEqual({ path: "viatics/9/approve", method: "PATCH", body: { action: "reject", note: "No procede" } });
  });

  it("con una API que aún no manda la ruta, los de siempre siguen decidiéndose", () => {
    expect(rutaDecision({ clave: "gastos" }, 4, "aprobar")).toEqual({ path: "expenses/4/approve", method: "PATCH", body: { action: "approve" } });
    expect(rutaDecision({ clave: "vehiculos" }, 5, "rechazar", "Sin unidad")).toMatchObject({ path: "vehicles/5/approve", body: { action: "reject", note: "Sin unidad" } });
    expect(rutaDecision({ clave: "herramientas" }, 6, "rechazar", "No hay")).toEqual({ path: "tool-requests/6/reject", method: "POST", body: { adminNotes: "No hay" } });
    expect(rutaDecision({ clave: "cotizaciones" }, 7, "aprobar")).toBeNull();
    expect(accionDe({ clave: "gastos" })).toBe("Aprobar");
    expect(accionDe({ clave: "viaticos", accion: "Autorizar" })).toBe("Aprobar");
    expect(accionDe({ clave: "solicitudes", accion: "Aceptar" })).toBe("Aceptar");
  });

  it("una ruta que no es de la API no se llama", () => {
    for (const ruta of ["https://otro.sitio/{id}", "//otro/{id}", "/viatics/{id}", "viatics/../users/{id}", "viatics/approve", "viatics/{id}?x=1"]) {
      const paso = { metodo: "POST" as const, ruta };
      expect(rutaDecision({ clave: "viaticos", decision: { aprobar: paso, rechazar: paso } }, 1, "aprobar")).toBeNull();
    }
    expect(rutaDecision({ clave: "viaticos", decision: VIATICOS }, 1.5, "aprobar")).toBeNull();
  });

  it("pasa los grupos a la bandeja con su resumen y sin vacíos", () => {
    const g = gruposDeDecision([
      { clave: "gastos", titulo: "Gastos por autorizar", cantidad: 2, importe: 1500, href: "/x", elementos: [] },
      { clave: "vehiculos", titulo: "Préstamos", cantidad: 0, importe: null, href: "/y", elementos: [] },
      { clave: "cotizaciones", titulo: "Cotizaciones por revisar", cantidad: 1, importe: null, href: "/z", elementos: [] },
    ]);
    expect(g.map((x) => x.clave)).toEqual(["gastos", "cotizaciones"]);
    expect(g[0].resumen).toBe("Suman $1,500");
    expect(g[1].resumen).toBe("Te pidieron revisarla antes de enviarla");
    expect(gruposDeDecision(null)).toEqual([]);
  });

  it("Aprobaciones no cuenta dos veces lo que la API ya junta, ni enseña viáticos que esperan a otro", () => {
    const deModulos = armarBandeja({
      viaticos: [{ estatus: "Pendiente", montoSolicitado: 100 }],
      solicitudes: { received: [{ status: "PENDING", title: "Ayuda" }] },
      revisiones: { pendientes: [{ titulo: "Fotos" }] },
    });
    const grupo = (clave: GrupoDecision["clave"], cantidad: number): GrupoDecision => ({ clave, titulo: clave, cantidad, importe: null, href: "/x", elementos: [] });
    const cubre: GrupoDecision["clave"][] = ["viaticos", "solicitudes", "evidencias", "firmas"];
    const juntos = juntarBandeja({ grupos: [grupo("solicitudes", 1), grupo("evidencias", 1), grupo("firmas", 2)], cubre }, deModulos);
    // Sin viáticos: la API dice que hoy no le toca ninguno. Evidencias y firmas conservan su propia lista.
    expect(juntos.map((g) => [g.clave, g.cantidad])).toEqual([["solicitudes", 1], ["evidencias", 1]]);
    // API vieja (sin `cubre`) o caída: todo como antes.
    expect(juntarBandeja({ grupos: [grupo("gastos", 1)] }, deModulos).map((g) => g.clave)).toEqual(["gastos", "evidencias", "viaticos", "solicitudes"]);
    expect(juntarBandeja(null, deModulos)).toHaveLength(3);
    expect(leerDecisiones(null)).toEqual({ grupos: [], cubre: [] });
  });

  it("la alerta va aparte y no se repite en el detalle", () => {
    expect(sinAlerta("Ocupado: lo tiene Ana · 27 dic", "Ocupado: lo tiene Ana")).toBe("27 dic");
    expect(sinAlerta("10 ene · Sin turno · Cita", "Sin turno")).toBe("10 ene · Cita");
    expect(sinAlerta("Sin turno", "Sin turno")).toBe("");
    expect(sinAlerta("27 dic", null)).toBe("27 dic");
  });

  it("de la lista de viáticos solo cuentan los que esta persona firma ahora", () => {
    const g = armarBandeja({
      viaticos: [
        { estatus: "Pendiente", montoSolicitado: 100, puedeDecidir: { aprobar: true } },
        { estatus: "Pendiente", montoSolicitado: 200, puedeDecidir: { aprobar: false } },
        { estatus: "Pendiente", montoSolicitado: 300 },
      ],
    });
    expect(g[0]).toMatchObject({ clave: "viaticos", cantidad: 2, importe: 400 });
  });
});
