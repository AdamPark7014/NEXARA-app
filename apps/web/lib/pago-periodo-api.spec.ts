import { describe, expect, it } from "vitest";
import { asistenciaCorta, faltaParaPagar, loQueFalta, mover, rangoDe, tocarRango, totalElegido, type Asistencia } from "./pago-periodo-api";

const cero: Asistencia = {
  diasEsperados: 0, diasTrabajados: 0, faltasInjustificadas: 0, faltasJustificadas: 0, vacaciones: 0, permisos: 0, retardos: 0, minutosTarde: 0,
  salidasAntes: 0, minutosAntes: 0, minutosEsperados: 0, minutosTrabajados: 0, minutosPermiso: 0, minutosFaltantes: 0, minutosExtraAprobados: 0, minutosExtraPendientes: 0,
};

describe("periodos", () => {
  it("semana, quincena y mes", () => {
    expect(rangoDe("semana", "2026-12-24")).toEqual({ desde: "2026-12-21", hasta: "2026-12-27" });
    expect(rangoDe("quincena", "2026-12-15")).toEqual({ desde: "2026-12-01", hasta: "2026-12-15" });
    expect(rangoDe("quincena", "2027-02-16")).toEqual({ desde: "2027-02-16", hasta: "2027-02-28" });
    expect(rangoDe("mes", "2026-11-30")).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
  });
  it("mover va al de al lado, también entre años y con fechas libres", () => {
    expect(mover("quincena", { desde: "2027-01-01", hasta: "2027-01-15" }, -1)).toEqual({ desde: "2026-12-16", hasta: "2026-12-31" });
    expect(mover("fechas", { desde: "2026-12-03", hasta: "2026-12-05" }, 1)).toEqual({ desde: "2026-12-06", hasta: "2026-12-08" });
  });
  it("de lo pagado a medias dice qué días faltan", () => {
    const r = { desde: "2026-12-14", hasta: "2026-12-20" };
    expect(loQueFalta(r, { desde: "2026-12-01", hasta: "2026-12-15" })).toEqual({ desde: "2026-12-16", hasta: "2026-12-20" });
    expect(loQueFalta(r, { desde: "2026-12-18", hasta: "2026-12-31" })).toEqual({ desde: "2026-12-14", hasta: "2026-12-17" });
    expect(loQueFalta(r, { desde: "2026-12-01", hasta: "2026-12-31" })).toBeNull();
  });
  it("el calendario cierra el rango en cualquier orden y vuelve a empezar", () => {
    const uno = tocarRango({ desde: "2026-12-01", hasta: "2026-12-05" }, "2026-12-10");
    expect(uno).toEqual({ desde: "2026-12-10", hasta: null });
    expect(tocarRango(uno, "2026-12-03")).toEqual({ desde: "2026-12-03", hasta: "2026-12-10" });
  });
});

describe("la cuenta", () => {
  it("dice solo lo que hay", () => {
    expect(asistenciaCorta({ ...cero, diasEsperados: 11, diasTrabajados: 9, faltasInjustificadas: 2, retardos: 1 })).toBe("9 de 11 días · 2 faltas · 1 retardo");
  });
  it("resta lo elegido y suma el ajuste sin perder centavos", () => {
    const p = { total: 7577.04, sugeridos: [{ fecha: "2026-12-03", concepto: "", monto: 507.14 }, { fecha: "2026-12-10", concepto: "", monto: 507.14 }] };
    expect(totalElegido(p, ["2026-12-03", "2026-12-10"], 0)).toBe(6562.76);
    expect(totalElegido(p, [], -77.04)).toBe(7500);
  });
  it("pide comprobante salvo en efectivo", () => {
    const base = { total: 100, conComprobante: false, fecha: "2026-12-24", hoy: "2026-12-24", ajuste: null };
    expect(faltaParaPagar({ ...base, forma: "deposito" })).toMatch(/comprobante/);
    expect(faltaParaPagar({ ...base, forma: "efectivo" })).toBeNull();
    expect(faltaParaPagar({ ...base, forma: "efectivo", ajuste: { monto: 50, motivo: "" } })).toMatch(/motivo/);
  });
});
