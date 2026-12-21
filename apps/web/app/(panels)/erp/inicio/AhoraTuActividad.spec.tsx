import { describe, expect, it } from "vitest";
import type { MyActivityItem } from "@/lib/my-activities-api";
import { elegirAhora, estadoCorto, pasoDeEvidencia } from "./AhoraTuActividad";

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

  it("no cuenta las que solo reparte ni muestra nada sin actividades", () => {
    expect(elegirAhora([act(1, { despachador: true })]).ahora).toBeNull();
    expect(elegirAhora([]).ahora).toBeNull();
  });

  it("dice qué falta de evidencia y el botón lo lleva ahí", () => {
    expect(pasoDeEvidencia(null).boton).toBe("Empezar evidencia");
    expect(pasoDeEvidencia("EXIT_PHOTO").texto).toBe("Falta la foto de salida");
    expect(pasoDeEvidencia("COMPLETED").boton).toBe("Ver evidencia");
  });

  it("el estado corto prefiere «En curso» y luego el semáforo", () => {
    expect(estadoCorto(act(1, { enCurso: true, semaforo: "rojo" })).texto).toBe("En curso");
    expect(estadoCorto(act(1, { semaforo: "rojo", minutosAtraso: 30 })).tono).toBe("rojo");
    expect(estadoCorto(act(1)).texto).toBe("Sin iniciar");
  });
});
