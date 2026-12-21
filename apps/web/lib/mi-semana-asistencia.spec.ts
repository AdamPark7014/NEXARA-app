import { describe, expect, it } from "vitest";
import { filasHoy, filasSemana, type RangoPropio } from "@/lib/mi-semana-asistencia";

const hoy = new Date(2026, 11, 23, 15, 0); // miércoles
const local = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();

const rango: RangoPropio = {
  totalMinutes: 2 * 60 * 8 + 300,
  days: [
    { date: "2026-12-21", totalMinutes: 480 },
    { date: "2026-12-22", totalMinutes: 480 },
    { date: "2026-12-23", totalMinutes: 300, isOpen: true },
  ],
  attendances: [
    { id: 1, type: "entrada", timestamp: local(21, 8, 0) },
    { id: 2, type: "salida", timestamp: local(21, 16, 0) },
    { id: 3, type: "entrada", timestamp: local(22, 9, 0) },
    { id: 4, type: "salida", timestamp: local(22, 17, 0) },
    { id: 5, type: "entrada", timestamp: local(23, 10, 0) },
  ],
};

describe("Mi asistencia en lista", () => {
  it("hoy: entrada y jornada abierta", () => {
    const f = filasHoy(rango, hoy);
    expect(f[0]).toMatchObject({ titulo: "Entrada", tenue: false });
    expect(f[1]).toMatchObject({ titulo: "Salida", valor: "En jornada", tenue: true });
  });

  it("sin checar hoy", () => {
    expect(filasHoy({ totalMinutes: 0, days: [], attendances: [] }, hoy)[0].valor).toBe("Sin checar");
  });

  it("semana: horas, días y promedio", () => {
    const f = filasSemana(rango, hoy);
    expect(f[0].valor).toBe("21 h");
    expect(f[1].valor).toBe("3 de 3");
    expect(f[2].tenue).toBe(false);
  });
});
