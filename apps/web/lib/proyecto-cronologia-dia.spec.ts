import { describe, expect, it } from "vitest";
import { cronologiaPorDia, ventanaDeDias, type ActividadDelDia } from "./proyecto-cronologia-dia";

const david = { id: 1, nombre: "David Morales" };
const ivan = { id: 2, nombre: "Iván Camargo" };

function act(p: Partial<ActividadDelDia> & { id: number }): ActividadDelDia {
  return { titulo: `Actividad ${p.id}`, estatus: "Pendiente", ...p };
}

describe("cronologiaPorDia", () => {
  it("agrupa por día de México, numera los días y cuenta lo cerrado de cada uno", () => {
    const c = cronologiaPorDia(
      [
        // 16-dic 23:30 en México es 17-dic 05:30 UTC: cuenta para el 16.
        act({ id: 1, titulo: "Cámaras 1 a 5", fechaInicio: "2026-12-17T05:30:00.000Z", estatus: "Finalizada", responsable: david }),
        act({ id: 2, titulo: "Cámaras 6 a 10", fechaInicio: "2026-12-16T16:00:00.000Z", estatus: "En proceso", responsable: ivan }),
        act({ id: 3, titulo: "Cámaras 11 a 20", fechaInicio: "2026-12-17T15:00:00.000Z", responsable: ivan }),
      ],
      "2026-12-16",
    );
    expect(c.dias.map((d) => [d.fecha, d.numero, d.hechas, d.total])).toEqual([
      ["2026-12-16", 1, 1, 2],
      ["2026-12-17", 2, 0, 1],
    ]);
    expect(c.dias[0].titulos).toBe("Cámaras 1 a 5 · Cámaras 6 a 10");
    expect(c.dias[0].personas.map((p) => p.nombre)).toEqual(["David Morales", "Iván Camargo"]);
    expect(c.avance).toEqual({ hechas: 1, porAprobar: 0, total: 3, porcentaje: 33 });
  });

  it("dice Hoy, Mañana o el día de la semana, y el estado de cada día", () => {
    const c = cronologiaPorDia(
      [
        act({ id: 1, fechaInicio: "2026-12-14T16:00:00.000Z", estatus: "Finalizada" }),
        act({ id: 2, fechaInicio: "2026-12-15T16:00:00.000Z", estatus: "Pendiente" }),
        act({ id: 3, fechaInicio: "2026-12-16T16:00:00.000Z", estatus: "En proceso" }),
        act({ id: 4, fechaInicio: "2026-12-17T16:00:00.000Z" }),
        act({ id: 5, fechaInicio: "2026-12-18T16:00:00.000Z" }),
      ],
      "2026-12-16",
    );
    expect(c.dias.map((d) => d.cuando)).toEqual(["Lun 14", "Mar 15", "Hoy · mié 16", "Mañana · jue 17", "Vie 18"]);
    expect(c.dias.map((d) => d.estado)).toEqual(["hecho", "atrasado", "en_curso", "programado", "programado"]);
  });

  it("deja fuera las canceladas y las que no tienen fecha", () => {
    const c = cronologiaPorDia(
      [
        act({ id: 1, fechaInicio: "2026-12-16T16:00:00.000Z", estatus: "Cancelada" }),
        act({ id: 2 }),
        act({ id: 3, periodoInicio: "2026-12-16T00:00:00.000Z" }),
      ],
      "2026-12-16",
    );
    expect(c.dias).toHaveLength(1);
    expect(c.dias[0].total).toBe(1);
    expect(c.sinFecha).toBe(1);
    expect(c.avance).toEqual({ hechas: 0, porAprobar: 0, total: 1, porcentaje: 0 });
  });

  it("lo entregado que espera aprobación no va atrasado", () => {
    const c = cronologiaPorDia([act({ id: 1, periodoInicio: "2026-12-15T00:00:00.000Z", estatus: "Por Validar" })], "2026-12-16");
    expect(c.dias[0].estado).toBe("por_aprobar");
    expect(c.avance.porAprobar).toBe(1);
  });

  it("sin actividades no hay porcentaje", () => {
    expect(cronologiaPorDia([], "2026-12-16")).toEqual({ dias: [], sinFecha: 0, avance: { hechas: 0, porAprobar: 0, total: 0, porcentaje: null } });
  });
});

describe("títulos y ventana de días", () => {
  it("quita del título el nombre del proyecto que ya está en la cabecera", () => {
    const c = cronologiaPorDia(
      [act({ id: 1, titulo: "CCTV bodega — Cableado · día 1 de 3", fechaInicio: "2026-12-16T16:00:00.000Z" })],
      "2026-12-16",
      { proyecto: "CCTV bodega" },
    );
    expect(c.dias[0].titulos).toBe("Cableado · día 1 de 3");
  });

  it("con muchos días enseña los atrasados y los que siguen desde hoy", () => {
    const fechas = ["2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22"];
    const c = cronologiaPorDia(
      fechas.map((f, i) => act({ id: i + 1, fechaInicio: `${f}T16:00:00.000Z`, estatus: f === "2026-12-11" ? "Pendiente" : f < "2026-12-16" ? "Finalizada" : "Pendiente" })),
      "2026-12-16",
    );
    expect(ventanaDeDias(c.dias, "2026-12-16", 4).map((d) => d.fecha)).toEqual(["2026-12-11", "2026-12-16", "2026-12-17", "2026-12-18"]);
    expect(ventanaDeDias(c.dias.slice(0, 3), "2026-12-16", 4)).toHaveLength(3);
  });
});
