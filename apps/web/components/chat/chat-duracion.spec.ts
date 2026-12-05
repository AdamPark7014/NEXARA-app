import { describe, expect, it } from "vitest";
import { DURACION_MAX_MS, duracionDeMensaje, duracionDeNombre, duracionValida } from "./chat-duracion";

describe("duración de una nota de voz", () => {
  it("acepta lo que el servidor acepta: enteros de 1 ms a una hora", () => {
    expect(duracionValida(7300)).toBe(7300);
    expect(duracionValida("7300")).toBe(7300);
    expect(duracionValida(DURACION_MAX_MS)).toBe(DURACION_MAX_MS);
    for (const malo of [0, -5, DURACION_MAX_MS + 1, 7.5, Number.NaN, "", "abc", null, undefined]) expect(duracionValida(malo)).toBeNull();
  });

  it("las notas viejas traen la duración en el nombre", () => {
    expect(duracionDeNombre("nota-de-voz-1733300000000-7s.m4a")).toBe(7000);
    expect(duracionDeNombre("Nota-De-Voz-1733300000000-65s.m4a")).toBe(65000);
    expect(duracionDeNombre("audio-de-juan.m4a")).toBeNull();
    expect(duracionDeNombre(null)).toBeNull();
  });

  it("manda la de la API y, si no vino, la del nombre", () => {
    expect(duracionDeMensaje({ duracionMs: 7300, attachmentName: "nota-de-voz-1733300000000-9s.m4a" })).toBe(7300);
    expect(duracionDeMensaje({ duracionMs: null, attachmentName: "nota-de-voz-1733300000000-9s.m4a" })).toBe(9000);
    expect(duracionDeMensaje({ duracionMs: null, attachmentName: "reporte.pdf" })).toBeNull();
    expect(duracionDeMensaje({})).toBeNull();
  });
});
