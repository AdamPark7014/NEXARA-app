import { describe, expect, it } from "vitest";
import {
  alturasDeSemanas,
  chipDeDelegacion,
  detalleDeFirma,
  diaCorto,
  diasDeDelegacion,
  errorDelegacion,
  fraseDeFirma,
  hoyMx,
  rangoCorto,
  sePuedeCancelar,
  semanasConDecisiones,
  sumarDias,
  textoCubres,
  textoEnNombreDe,
} from "./delegaciones-reglas";

describe("fechas de una delegación", () => {
  it("dice los días como se leen en México", () => {
    expect(diaCorto("2026-12-14")).toBe("14 dic");
    expect(rangoCorto("2026-12-07", "2026-12-14")).toBe("7 – 14 dic");
    expect(rangoCorto("2026-11-28", "2026-12-04")).toBe("28 nov – 4 dic");
    expect(rangoCorto("2026-12-30", "2027-01-03")).toBe("30 dic 2026 – 3 ene 2027");
    expect(rangoCorto("2026-12-07", "2026-12-07")).toBe("7 dic");
    expect(diaCorto("no es fecha")).toBe("no es fecha");
  });

  it("hoy es el día de México aunque ya sea mañana en UTC", () => {
    expect(hoyMx(new Date("2026-12-05T03:30:00.000Z"))).toBe("2026-12-04");
    expect(sumarDias("2026-12-28", 7)).toBe("2027-01-04");
    expect(diasDeDelegacion("2026-12-07", "2026-12-14")).toBe(8);
  });
});

describe("marcas de lo que llega por delegación", () => {
  it("«Cubres a Luis · hasta el 14 dic» solo cuando hay delegación", () => {
    expect(textoCubres({ id: 1, nombre: "Luis", delegacionId: 101, hasta: "2026-12-14" })).toBe("Cubres a Luis · hasta el 14 dic");
    expect(textoCubres(null)).toBeNull();
    expect(textoCubres(undefined)).toBeNull();
  });

  it("«Aprobó Sofía en nombre de Luis», y «Rechazó» si fue un rechazo", () => {
    const base = { decidedBy: { id: 3, nombre: "Sofía" }, enNombreDe: { id: 1, nombre: "Luis" } };
    expect(textoEnNombreDe({ status: "APPROVED", ...base })).toBe("Aprobó Sofía en nombre de Luis");
    expect(textoEnNombreDe({ status: "REJECTED", ...base })).toBe("Rechazó Sofía en nombre de Luis");
    expect(textoEnNombreDe({ status: "APPROVED", decidedBy: { id: 3, nombre: "Sofía" }, enNombreDe: null })).toBeNull();
  });

  it("el chip dice si está vigente, cuándo empieza o que ya terminó, y solo lo vivo se cancela", () => {
    expect(chipDeDelegacion({ estado: "vigente", desde: "2026-12-01" })).toEqual({ texto: "Vigente", tono: "ok" });
    expect(chipDeDelegacion({ estado: "programada", desde: "2026-12-07" })).toEqual({ texto: "Empieza el 7 dic", tono: "info" });
    expect(chipDeDelegacion({ estado: "vencida", desde: "2026-11-01" }).texto).toBe("Terminó");
    expect(chipDeDelegacion({ estado: "cancelada", desde: "2026-11-01" }).texto).toBe("Cancelada");
    expect(sePuedeCancelar({ estado: "vigente" })).toBe(true);
    expect(sePuedeCancelar({ estado: "programada" })).toBe(true);
    expect(sePuedeCancelar({ estado: "vencida" })).toBe(false);
    expect(sePuedeCancelar({ estado: "cancelada" })).toBe(false);
  });
});

describe("errores de captura (con las palabras del servidor)", () => {
  const hoy = "2026-12-04";
  const bien = { delegadoId: 3, desde: "2026-12-07", hasta: "2026-12-14", motivo: "Viaje a Monterrey" };

  it("deja pasar lo bien capturado, también empezando hoy", () => {
    expect(errorDelegacion(bien, hoy)).toBeNull();
    expect(errorDelegacion({ ...bien, desde: "2026-12-04" }, hoy)).toBeNull();
  });

  it("dice qué falta, en orden", () => {
    expect(errorDelegacion({ ...bien, delegadoId: null }, hoy)).toBe("Elige a quién le delegas tus aprobaciones.");
    expect(errorDelegacion({ ...bien, desde: "" }, hoy)).toBe("Indica desde y hasta con una fecha válida (AAAA-MM-DD).");
    expect(errorDelegacion({ ...bien, desde: "2026-12-03" }, hoy)).toBe("La delegación no puede empezar en el pasado.");
    expect(errorDelegacion({ ...bien, hasta: "2026-12-06" }, hoy)).toBe("La fecha final no puede ser anterior a la inicial.");
    expect(errorDelegacion({ ...bien, hasta: "2027-03-30" }, hoy)).toBe("Una delegación dura máximo 90 días; renuévala al terminar.");
    expect(errorDelegacion({ ...bien, motivo: "  ab " }, hoy)).toBe("Escribe el motivo (de 3 a 300 caracteres).");
    expect(errorDelegacion({ ...bien, hasta: "2027-03-05" }, hoy)).toBeNull(); // 89 días
  });
});

describe("tu firma", () => {
  const semana = { aprobadas: 12, rechazadas: 2, montoAprobado: 184500.5, montoRechazado: 9300, personasDestrabadas: 7, esperaPromedioHoras: 5.2, enNombreDe: 4, sinMonto: 3, otraMoneda: 0 };

  it("la frase de la semana", () => {
    expect(fraseDeFirma(semana)).toBe("Aprobaste 12 y rechazaste 2 · $184,500.50");
    expect(fraseDeFirma({ aprobadas: 1, rechazadas: 0, montoAprobado: 0 })).toBe("Aprobaste 1");
    expect(fraseDeFirma({ aprobadas: 0, rechazadas: 0, montoAprobado: 0 })).toBe("Sin decisiones");
  });

  it("las líneas de apoyo salen solo con datos", () => {
    expect(detalleDeFirma(semana)).toEqual([
      "Destrabaste a 7 personas",
      "Esperaban 5.2 h en promedio",
      "4 en nombre de otras personas",
    ]);
    expect(detalleDeFirma({ personasDestrabadas: 0, esperaPromedioHoras: null, enNombreDe: 0, sinMonto: 0, otraMoneda: 0 })).toEqual([]);
    expect(detalleDeFirma({ personasDestrabadas: 1, esperaPromedioHoras: 0.4, enNombreDe: 1, sinMonto: 0, otraMoneda: 2 })).toEqual([
      "Destrabaste a 1 persona",
      "Esperaban menos de 1 h en promedio",
      "1 en nombre de otra persona",
      "2 en otra moneda (no suman)",
    ]);
  });

  it("las barras se miden contra la mejor semana y las vacías no cuentan", () => {
    const semanas = [
      { semana: "2026-11-16", hasta: "2026-11-22", ...semana, aprobadas: 0, rechazadas: 0 },
      { semana: "2026-11-23", hasta: "2026-11-29", ...semana, aprobadas: 5, rechazadas: 0 },
      { semana: "2026-11-30", hasta: "2026-12-06", ...semana, aprobadas: 8, rechazadas: 2 },
    ];
    expect(alturasDeSemanas(semanas)).toEqual([0, 0.5, 1]);
    expect(semanasConDecisiones({ semanas })).toHaveLength(2);
    expect(alturasDeSemanas([])).toEqual([]);
  });
});
