import { describe, expect, it } from "vitest";
import { cronologiaDeEtapas, etapasVivas, tieneCronologia } from "./proyecto-cronologia";

const etapa = (id: number, name: string, status: string, plannedDate?: string | null, actualDate?: string | null) => ({
  id,
  name,
  orden: id,
  status: status as never,
  plannedDate: plannedDate ?? null,
  actualDate: actualDate ?? null,
});

const HOY = "2026-12-12";

describe("cronología del proyecto", () => {
  it("la etapa en curso es la actual y las cumplidas van hechas", () => {
    const pasos = cronologiaDeEtapas(
      [
        etapa(1, "Levantamiento", "CUMPLIDO", "2026-11-24T00:00:00.000Z", "2026-11-25T00:00:00.000Z"),
        etapa(2, "Planos", "CUMPLIDO", "2026-11-30T00:00:00.000Z"),
        etapa(3, "Ejecución", "EN_CURSO", "2026-12-15T00:00:00.000Z"),
        etapa(4, "Entrega", "PENDIENTE", "2026-12-18T00:00:00.000Z"),
      ],
      HOY,
    );
    expect(pasos.map((p) => p.state)).toEqual(["done", "done", "current", "pending"]);
    expect(pasos[0].hint).toBe("Cumplida el 25 nov");
    expect(pasos[1].hint).toBe("Cumplida el 30 nov");
    expect(pasos[2].hint).toBe("15 dic");
  });

  it("sin ninguna en curso, la actual es la primera pendiente y la vencida lo dice", () => {
    const pasos = cronologiaDeEtapas(
      [etapa(1, "Levantamiento", "CUMPLIDO", "2026-11-24"), etapa(2, "Planos", "PENDIENTE", "2026-12-06"), etapa(3, "Ejecución", "PENDIENTE", null)],
      HOY,
    );
    expect(pasos.map((p) => p.state)).toEqual(["done", "current", "pending"]);
    expect(pasos[1].hint).toBe("Venció el 6 dic");
    expect(pasos[2].hint).toBe("Sin fecha");
  });

  it("las canceladas no salen, el orden manda y un proyecto cerrado no tiene etapa actual", () => {
    const etapas = [
      { ...etapa(3, "Entrega", "PENDIENTE", "2026-12-20"), orden: 2 },
      { ...etapa(1, "Planos", "CUMPLIDO", "2026-12-01"), orden: 1 },
      etapa(2, "Extra", "CANCELADO", "2026-12-05"),
    ];
    expect(etapasVivas(etapas).map((e) => e.name)).toEqual(["Planos", "Entrega"]);
    expect(cronologiaDeEtapas(etapas, HOY, true).map((p) => p.state)).toEqual(["done", "pending"]);
  });

  it("solo hay cronología con dos a seis etapas vivas", () => {
    const n = (cuantas: number) => Array.from({ length: cuantas }, (_, i) => etapa(i + 1, `Etapa ${i + 1}`, "PENDIENTE"));
    expect(tieneCronologia(n(1))).toBe(false);
    expect(tieneCronologia(n(2))).toBe(true);
    expect(tieneCronologia(n(6))).toBe(true);
    expect(tieneCronologia(n(7))).toBe(false);
    expect(tieneCronologia([...n(1), etapa(9, "Cancelada", "CANCELADO")])).toBe(false);
  });
});
