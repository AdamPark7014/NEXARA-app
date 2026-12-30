import { describe, expect, it } from "vitest";
import type { MyActivityItem } from "@/lib/my-activities-api";
import { elegirAhora, estadoCorto, horaDeCierre, pasoDeEvidencia } from "./AhoraTuActividad";

const act = (id: number, extra: Partial<MyActivityItem> = {}) => ({ id, titulo: `A${id}`, despachador: false, ...extra }) as MyActivityItem;

describe("«Ahora» en Inicio", () => {
  it("toma la que ya corre antes que la primera de la cola", () => {
    const { ahora, despues } = elegirAhora([act(1), act(2, { enCurso: true }), act(3)]);
    expect(ahora?.id).toBe(2);
    expect(despues.map((a) => a.id)).toEqual([1, 3]);
  });

  it("si nada corre, la que dejó en pausa; si no, la primera", () => {
    expect(elegirAhora([act(1), act(2, { enPausa: true })]).ahora?.id).toBe(2);
    expect(elegirAhora([act(4), act(5)]).ahora?.id).toBe(4);
  });

  it("solo dice a qué hora cierra si alguien puso esa hora", () => {
    const inicio = "2026-12-29T16:00:00Z";
    expect(horaDeCierre(act(1, { fechaInicio: inicio, fechaMaxima: "2026-12-29T23:00:00Z" }))).toMatch(/^5:00/);
    expect(horaDeCierre(act(1, { fechaInicio: inicio, fechaMaxima: inicio }))).toBeNull();
    expect(horaDeCierre(act(1, { fechaInicio: inicio, fechaMaxima: "2026-12-30T05:59:00Z" }))).toBeNull();
  });

  it("no cuenta las que solo reparte ni muestra nada sin actividades", () => {
    expect(elegirAhora([act(1, { despachador: true })]).ahora).toBeNull();
    expect(elegirAhora([]).ahora).toBeNull();
  });

  it("dice qué falta de evidencia y el botón lo lleva ahí", () => {
    expect(pasoDeEvidencia(act(1)).boton).toBe("Empezar evidencia");
    expect(pasoDeEvidencia(act(1, { evidenceStatus: "EXIT_PHOTO" })).texto).toBe("Falta la foto de salida");
    expect(pasoDeEvidencia(act(1, { evidenceStatus: "COMPLETED" })).boton).toBe("Ver evidencia");
    expect(pasoDeEvidencia(act(1, { evidenceStatus: "COMPLETED", estatus: "Rechazada" })).boton).toBe("Corregir evidencia");
    expect(pasoDeEvidencia(act(1, { deEscritorio: true })).boton).toBe("Empezar");
    expect(pasoDeEvidencia(act(1, { deEscritorio: true, evidenceStatus: "EXIT_PHOTO" })).boton).toBe("Terminar");
  });

  it("la que ya se envió a revisión deja el lugar a la que sigue", () => {
    const enviada = act(1, { evidenceStatus: "COMPLETED", inicioRealAt: "2026-12-25T15:00:00Z" });
    const r = elegirAhora([enviada, act(2)]);
    expect(r.ahora?.id).toBe(2);
    expect(r.despues.map((a) => a.id)).toEqual([1]);
    // Si es la única, sigue a la vista; y si se la devolvieron, vuelve a ser lo primero.
    expect(elegirAhora([enviada]).ahora?.id).toBe(1);
    expect(elegirAhora([{ ...enviada, estatus: "Rechazada" }, act(2)]).ahora?.id).toBe(1);
  });

  it("el estado corto prefiere «En curso» y luego el semáforo", () => {
    expect(estadoCorto(act(1, { enCurso: true, semaforo: "rojo" })).texto).toBe("En curso");
    expect(estadoCorto(act(1, { semaforo: "rojo", minutosAtraso: 30 })).tono).toBe("rojo");
    expect(estadoCorto(act(1)).texto).toBe("Sin iniciar");
  });
});
