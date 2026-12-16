import { describe, expect, it } from "vitest";
import { contarCasos, cuandoFue, filtrarCasos, lineaDeIntento, veredictoDe } from "./asistente-soporte-vista";
import type { CasoSoporte } from "./asistente-chat-api";

const caso = (over: Partial<CasoSoporte>): CasoSoporte => ({
  id: 1,
  tipo: "falla",
  tema: "asistencia",
  veredicto: "sin-rastro",
  texto: "Registré mi entrada y no aparece",
  respuesta: "No encuentro ese registro.",
  resumen: "Sin registro ni intento en el servidor.",
  evidencia: null,
  detalle: null,
  insistio: false,
  avisado: false,
  estado: "nuevo",
  nota: null,
  createdAt: "2026-12-16T15:00:00.000Z",
  atendidoAt: null,
  persona: { id: 18, nombre: "Mariana Estrada", puesto: "Coordinadora" },
  paraClaude: "Caso de soporte #1",
  ...over,
});

describe("cómo se lee un caso de soporte", () => {
  it("cada veredicto tiene nombre claro y tono: la falla real es la única en rojo", () => {
    expect(veredictoDe("falla-servidor")).toMatchObject({ etiqueta: "Falla de la plataforma", tono: "danger" });
    expect(veredictoDe("sin-rastro")).toMatchObject({ etiqueta: "Sin rastro en el servidor", tono: "warning" });
    expect(veredictoDe("rechazado")).toMatchObject({ etiqueta: "Lo detuvo una regla", tono: "info" });
    expect(veredictoDe("registrado")).toMatchObject({ etiqueta: "Sí quedó registrado", tono: "success" });
    expect(veredictoDe("mejora")).toMatchObject({ etiqueta: "Idea de mejora", tono: "brand" });
    expect(veredictoDe("quita-control")).toMatchObject({ etiqueta: "Pide quitar un control", tono: "neutral" });
  });

  it("un veredicto que la pantalla no conoce (API más nueva) se enseña tal cual, sin romperse", () => {
    expect(veredictoDe("otro-nuevo")).toMatchObject({ etiqueta: "otro-nuevo", tono: "neutral" });
  });

  it("filtra por estado y por tipo", () => {
    const casos = [
      caso({ id: 1 }),
      caso({ id: 2, estado: "atendido" }),
      caso({ id: 3, tipo: "sugerencia", veredicto: "mejora" }),
      caso({ id: 4, tipo: "sugerencia", veredicto: "quita-control", estado: "descartado" }),
    ];
    expect(filtrarCasos(casos, "nuevo", "todo").map((c) => c.id)).toEqual([1, 3]);
    expect(filtrarCasos(casos, "nuevo", "falla").map((c) => c.id)).toEqual([1]);
    expect(filtrarCasos(casos, "nuevo", "sugerencia").map((c) => c.id)).toEqual([3]);
    expect(filtrarCasos(casos, "descartado", "todo").map((c) => c.id)).toEqual([4]);
  });

  it("cuenta por estado y, dentro del estado elegido, por tipo", () => {
    const casos = [caso({ id: 1 }), caso({ id: 2, estado: "atendido" }), caso({ id: 3, tipo: "sugerencia" })];
    expect(contarCasos(casos, "nuevo")).toEqual({ nuevo: 2, atendido: 1, descartado: 0, todo: 2, falla: 1, sugerencia: 1 });
  });

  it("dice cuándo fue en hora de México: minutos, hoy, ayer o la fecha", () => {
    const ahora = new Date("2026-12-16T15:30:00.000Z"); // 09:30 en México
    expect(cuandoFue("2026-12-16T15:29:40.000Z", ahora)).toBe("hace un momento");
    expect(cuandoFue("2026-12-16T15:18:00.000Z", ahora)).toBe("hace 12 min");
    expect(cuandoFue("2026-12-16T13:05:00.000Z", ahora)).toBe("hoy 07:05");
    expect(cuandoFue("2026-12-15T22:40:00.000Z", ahora)).toBe("ayer 16:40");
    expect(cuandoFue("2026-12-10T22:40:00.000Z", ahora)).toBe("10 dic 16:40");
  });

  it("un intento se lee de corrido: hora, qué pidió y qué le contestó el servidor", () => {
    expect(lineaDeIntento({ hora: "09:01", metodo: "POST", ruta: "/api/attendance/check-in", ok: true, httpStatus: 201, codigo: null, mensaje: null })).toEqual({
      hora: "09:01",
      pidio: "POST /api/attendance/check-in",
      resultado: "Aceptado",
      ok: true,
    });
    expect(
      lineaDeIntento({ hora: "09:02", metodo: "POST", ruta: "/api/attendance/check-in", ok: false, httpStatus: 400, codigo: "FOTO", mensaje: "La foto es obligatoria" }),
    ).toEqual({ hora: "09:02", pidio: "POST /api/attendance/check-in", resultado: "400 · La foto es obligatoria", ok: false });
    expect(lineaDeIntento({ hora: "09:03", metodo: "POST", ruta: "/api/evidences", ok: false, httpStatus: 500, codigo: null, mensaje: null })).toMatchObject({
      resultado: "500 · Error del servidor",
    });
  });
});
