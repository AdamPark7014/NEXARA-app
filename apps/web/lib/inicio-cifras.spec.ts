import { describe, expect, it } from "vitest";
import { cifrasDeOperativo, cifrasDeProyectos, cifrasDeServicios, evidenciasQueTeTocan } from "./inicio-cifras";

const proyecto = (status: string, extra: { enRiesgo?: boolean; salud?: string; porcentaje?: number | null } = {}) => ({
  status,
  resumen: { enRiesgo: extra.enRiesgo ?? false, salud: extra.salud ?? "EN_TIEMPO", avance: { porcentaje: extra.porcentaje ?? 10 } },
});

describe("cifrasDeProyectos", () => {
  it("una ficha incompleta sin fecha de entrega también es obra sin fecha", () => {
    const fila = { status: "ACTIVE", resumen: { salud: "INCOMPLETO" } };
    expect(cifrasDeProyectos([fila, { ...fila, endDate: "2027-01-15" }]).sinFecha).toBe(1);
  });

  it("cuenta en obra, por cerrar (90 % o más) y en riesgo, solo de los activos", () => {
    const c = cifrasDeProyectos([
      proyecto("ACTIVE"),
      proyecto("ACTIVE", { porcentaje: 95 }),
      proyecto("ACTIVE", { enRiesgo: true }),
      proyecto("ACTIVE", { salud: "RETRASADO" }),
      proyecto("PLANNED", { enRiesgo: true }),
      proyecto("COMPLETED", { porcentaje: 100 }),
    ]);
    expect(c).toEqual({ enObra: 4, porCerrar: 1, enRiesgo: 2, programados: 1, sinFecha: 0 });
  });
});

describe("cifrasDeOperativo", () => {
  it("cuenta las abiertas una sola vez aunque las lleven varios, las tardes y por tipo", () => {
    const c = cifrasDeOperativo({
      users: [
        {
          openActivities: [
            { id: 1, deQueEs: "PROYECTO", atrasada: true },
            { id: 2, deQueEs: "TRASLADO" },
          ],
        },
        { openActivities: [{ id: 1, deQueEs: "PROYECTO", atrasada: true }, { id: 3, deQueEs: "TAREA" }] },
        { openActivities: [{ id: 4 }] },
      ],
    });
    expect(c).toEqual({
      actividades: 4,
      vanTarde: 1,
      // La que va tarde es de un proyecto: no se cuenta en el cuadro de Operativo.
      vanTardeInternas: 0,
      porTipo: { PROYECTO: 1, SERVICIO: 0, COMERCIAL: 0, TRASLADO: 1, TAREA: 2 }, trasladosInternos: 1,
    });
  });

  it("en Operativo solo cuentan los traslados sin proyecto ni cliente (18-12-2026)", () => {
    const c = cifrasDeOperativo({
      users: [
        {
          openActivities: [
            { id: 1, deQueEs: "TRASLADO", vertiente: "PROYECTO" },
            { id: 2, deQueEs: "TRASLADO", vertiente: "OPERATIVO" },
            { id: 3, deQueEs: "TRASLADO", vertiente: "SERVICIO" },
          ],
        },
      ],
    });
    expect(c?.porTipo.TRASLADO).toBe(3);
    expect(c?.trasladosInternos).toBe(1);
  });

  it("sin pizarra no inventa ceros", () => {
    expect(cifrasDeOperativo(null)).toBeNull();
  });
});

describe("cifrasDeServicios", () => {
  it("cuenta clientes, tickets abiertos y anteriores", () => {
    expect(
      cifrasDeServicios({ archivados: 2, clientes: [{ abiertos: 3 }, { abiertos: 0 }] }),
    ).toEqual({ clientes: 2, ticketsAbiertos: 3, anteriores: 2 });
  });

  it("sin panel no inventa ceros", () => {
    expect(cifrasDeServicios(null)).toBeNull();
  });
});

describe("evidencias por revisar", () => {
  it("cuenta solo las que te tocan: ni las propias ni las de otros jefes", () => {
    expect(evidenciasQueTeTocan({ pendientes: [{ paraTi: true }, { paraTi: false }, {}] })).toBe(2);
    expect(evidenciasQueTeTocan({ pendientes: [] })).toBe(0);
  });

  it("si no llegó la lista no inventa un cero", () => {
    expect(evidenciasQueTeTocan(null)).toBeNull();
  });
});
