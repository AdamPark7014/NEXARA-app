import { describe, expect, it } from "vitest";
import type { TeamBoardUser } from "@/lib/team-board-api";
import { filtrarRenglones, quienAsigno, renglonesDeHoy, renglonesTerminados } from "./actividades-lista";

const u = (id: number, nombre: string, abiertas: unknown[]) =>
  ({ id, nombre, email: `${id}@x.mx`, avatarUrl: null, puesto: null, status: "activo", currentActivity: null, clockInAt: null, workedMinutes: null, activityStartedAt: null, activityElapsedMinutes: null, openActivities: abiertas }) as TeamBoardUser;
const a = (id: number, titulo: string, o: Record<string, unknown> = {}) => ({ id, anNumber: `AN-${id}`, titulo, estatus: "Asignada", evidenceStatus: "", progressPct: 0, coreKind: null, fechaFinalizacion: null, ...o });

describe("Actividades como una sola lista (maqueta 11-12-2026)", () => {
  it("dice quién asignó a quién o si se autoasignó", () => {
    expect(quienAsigno({ id: 1, nombre: "Salvador" }, { id: 1, nombre: "Salvador" })).toBe("Salvador se autoasignó");
    expect(quienAsigno({ id: 2, nombre: "Luis" }, { id: 5, nombre: "Genaro" })).toBe("Luis le asignó a Genaro");
    expect(quienAsigno(null, { id: 5, nombre: "Genaro" })).toBe("Genaro");
  });

  it("atrasadas primero, una vez cada actividad de equipo, con su estado", () => {
    const filas = renglonesDeHoy([
      u(1, "Salvador", [a(10, "Mantenimiento CCTV", { atrasada: true, minutosAtraso: 2 * 1440, asignadoPor: { id: 1, nombre: "Salvador" } })]),
      u(5, "Genaro", [a(11, "Instalación de 8 cámaras", { estatus: "En proceso", inicioRealAt: "2026-12-04T15:10:00.000Z", asignadoPor: { id: 2, nombre: "Luis" } })]),
      u(6, "Antonio", [a(11, "Instalación de 8 cámaras", { estatus: "En proceso" })]),
    ]);
    expect(filas.map((f) => [f.titulo, f.estado])).toEqual([
      ["Mantenimiento CCTV", "Atrasada"],
      ["Instalación de 8 cámaras", "En curso"],
    ]);
    expect(filas[0]!.linea).toBe("Salvador se autoasignó · venció hace 2 días");
    expect(filas[1]!.linea).toMatch(/^Luis le asignó a Genaro y 1 más · en curso desde las 9:10/);
    expect(filas[1]!.href).toBe("/erp/actividades/11");
  });

  it("busca sin acentos y filtra por persona", () => {
    const filas = renglonesDeHoy([u(1, "José", [a(1, "Revisión NVR")]), u(2, "Ana", [a(2, "Cableado")])]);
    expect(filtrarRenglones(filas, "revision", null).map((f) => f.id)).toEqual([1]);
    expect(filtrarRenglones(filas, "", 2).map((f) => f.id)).toEqual([2]);
  });

  it("terminadas: lo más reciente arriba", () => {
    const filas = renglonesTerminados([
      { id: 1, activityId: 7, anNumber: null, titulo: "A", estatus: null, persona: { id: 1, nombre: "Ana", avatarUrl: null, puesto: null }, fecha: "2026-12-04T15:00:00.000Z", detalle: null },
      { id: 2, activityId: 8, anNumber: null, titulo: "B", estatus: null, persona: null, fecha: "2026-12-04T17:00:00.000Z", detalle: null },
    ]);
    expect(filas.map((f) => f.titulo)).toEqual(["B", "A"]);
    expect(filas[1]!.linea).toMatch(/^Ana · terminó a las 9:00/);
  });
});
