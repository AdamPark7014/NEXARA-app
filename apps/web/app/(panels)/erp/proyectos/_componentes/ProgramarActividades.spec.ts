import { describe, expect, it } from "vitest";
import { TOPE_ACTIVIDADES, contarActividades, diasDeTrabajo, diasPasados } from "./ProgramarActividades";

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

describe("Programar actividades · los días que ya pasaron no se crean", () => {
  it("con «hoy» no cuenta los días anteriores; hoy mismo sí cuenta", () => {
    // 21 al 25 de septiembre de 2026 es lunes a viernes.
    expect(diasDeTrabajo("2026-09-21", "2026-09-25", "2026-09-23")).toBe(3);
    expect(diasPasados("2026-09-21", "2026-09-25", "2026-09-23")).toBe(2);
    // Sin «hoy» se cuenta todo, como antes.
    expect(diasDeTrabajo("2026-09-21", "2026-09-25")).toBe(5);
    expect(diasPasados("2026-09-21", "2026-09-25")).toBe(0);
    // Todo pasado, o todo futuro.
    expect(diasDeTrabajo("2026-09-21", "2026-09-25", "2026-10-01")).toBe(0);
    expect(diasPasados("2026-09-21", "2026-09-25", "2026-10-01")).toBe(5);
    expect(diasDeTrabajo("2026-09-21", "2026-09-25", "2026-09-01")).toBe(5);
    expect(diasPasados("2026-09-21", "2026-09-25", "2026-09-01")).toBe(0);
  });

  it("una etapa solo en fin de semana conserva sus días de calendario, y también se recortan por «hoy»", () => {
    expect(diasDeTrabajo("2026-09-26", "2026-09-27", "2026-09-27")).toBe(1);
    expect(diasPasados("2026-09-26", "2026-09-27", "2026-09-27")).toBe(1);
  });

  it("un rango incompleto o inválido sigue siendo cero, con o sin «hoy»", () => {
    expect(diasDeTrabajo("", "2026-09-27", "2026-09-01")).toBe(0);
    expect(diasDeTrabajo("2026-09-27", "2026-09-26", "2026-09-01")).toBe(0);
    expect(diasPasados("2026-09-27", "2026-09-26", "2026-10-01")).toBe(0);
  });

  it("el total del botón y el tope se cuentan sin los días pasados, igual que el servidor", () => {
    const filas = [
      { incluir: true, inicio: "2026-09-26", fin: "2026-10-16" },
      { incluir: false, inicio: "2026-10-17", fin: "2026-10-30" },
    ];
    // 15 días de trabajo × 20 sitios = 300 (pasa el tope); desde el lunes 05-10 quedan 10 × 20 = 200 (cabe justo).
    expect(contarActividades(filas, true, 20)).toBe(300);
    expect(contarActividades(filas, true, 20, "2026-10-05")).toBe(200);
    expect(contarActividades(filas, true, 20, "2026-10-05")).not.toBeGreaterThan(TOPE_ACTIVIDADES);
    expect(contarActividades(filas, false, null, "2026-10-17")).toBe(0);
  });
});
