import { describe, expect, it, vi } from "vitest";
import { atarLimpieza, FUENTES_AUDIO } from "./fuente-audio";

const pista = () => ({ stop: vi.fn() }) as unknown as MediaStreamTrack & { stop: ReturnType<typeof vi.fn> };

describe("qué se graba en una reunión", () => {
  it("ofrece micrófono, llamada y los dos", () => {
    expect(FUENTES_AUDIO.map((f) => f.etiqueta)).toEqual(["Mi micrófono", "La llamada", "Los dos"]);
  });

  it("al detener la pista grabada se sueltan micrófono, pantalla y la mezcla", () => {
    const mezcla = pista();
    const propia = mezcla.stop;
    const audio = pista();
    const video = pista();
    const ctx = { close: vi.fn().mockResolvedValue(undefined) };
    atarLimpieza(mezcla, [audio, video], ctx);
    mezcla.stop();
    expect(propia).toHaveBeenCalledOnce();
    expect(audio.stop).toHaveBeenCalledOnce();
    expect(video.stop).toHaveBeenCalledOnce();
    expect(ctx.close).toHaveBeenCalledOnce();
  });
});
