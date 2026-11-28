import { describe, expect, it } from "vitest";
import { TOPE_ACTIVIDADES, contarActividades, diasDeTrabajo } from "./ProgramarActividades";

describe("Programar actividades · una por día de trabajo", () => {
  it("cuenta lunes a viernes y salta el fin de semana", () => {
    expect(diasDeTrabajo("2026-09-21", "2026-09-25")).toBe(5);
    expect(diasDeTrabajo("2026-09-26", "2026-10-16")).toBe(15);
    expect(diasDeTrabajo("2026-09-25", "2026-09-28")).toBe(2);
    expect(diasDeTrabajo("2026-09-21", "2026-09-21")).toBe(1);
  });

  it("una etapa solo en fin de semana conserva sus días; un rango incompleto o al revés es cero", () => {
    expect(diasDeTrabajo("2026-09-26", "2026-09-27")).toBe(2);
    expect(diasDeTrabajo("", "2026-09-27")).toBe(0);
    expect(diasDeTrabajo("2026-09-27", "2026-09-26")).toBe(0);
  });

  it("el total suma solo las etapas marcadas y multiplica por sitio", () => {
    const filas = [
      { incluir: true, inicio: "2026-09-21", fin: "2026-09-25" },
      { incluir: true, inicio: "2026-09-26", fin: "2026-10-16" },
      { incluir: false, inicio: "2026-10-17", fin: "2026-10-30" },
    ];
    expect(contarActividades(filas, false, null)).toBe(20);
    expect(contarActividades(filas, true, 3)).toBe(60);
    expect(contarActividades(filas, true, null)).toBe(20);
    expect(contarActividades(filas, true, 20)).toBeGreaterThan(TOPE_ACTIVIDADES);
  });
});
