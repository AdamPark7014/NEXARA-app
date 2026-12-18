import { describe, expect, it } from "vitest";
import { cifraDeAsistencia, veAsistenciaDelEquipo } from "./inicio-asistencia";

const p = (userId: number, email: string, entro: boolean) => ({
  userId,
  email,
  attendances: entro ? [{ type: "entrada", timestamp: "2026-12-17T15:00:00Z" }] : [],
});

describe("cifra «asistencia» del Inicio: la misma gente que Asistencias", () => {
  it("cuenta quién entró hoy de su equipo, sin contarse a sí mismo ni a dirección ni a las externas", () => {
    const r = cifraDeAsistencia(
      [
        p(7, "direccion.operaciones@nexara.com.mx", true),
        p(9, "ivan.tapia@nexara.com.mx", true),
        p(12, "joan.sanchez@nexara.com.mx", false),
        p(1, "gerencia@nexara.com.mx", false),
        p(26, "lizeth.antonio@nexara.com.mx", false),
      ],
      7,
    );
    expect(r).toEqual({ presentes: 1, total: 2 });
  });

  it("sin nadie más que él (un técnico), no hay cifra: «1 / 1 asistencia» no dice nada", () => {
    expect(cifraDeAsistencia([p(9, "ivan.tapia@nexara.com.mx", true)], 9)).toBeNull();
  });

  it("solo la piden quienes ven el tablero de asistencias de su gente", () => {
    expect(veAsistenciaDelEquipo({ email: "ivan.tapia@nexara.com.mx", roleKey: "ing_campo" })).toBe(false);
    expect(veAsistenciaDelEquipo({ email: "direccion.operaciones@nexara.com.mx", roleKey: "dir_operaciones" })).toBe(true);
    expect(veAsistenciaDelEquipo({ email: "tere.garcia@nexara.com.mx", roleKey: "rh" })).toBe(true);
    expect(veAsistenciaDelEquipo({ email: "lizeth.antonio@nexara.com.mx", roleKey: "coord_admin" })).toBe(false);
  });
});
