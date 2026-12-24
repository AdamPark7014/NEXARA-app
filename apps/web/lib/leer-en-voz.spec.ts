import { afterEach, describe, expect, it, vi } from "vitest";
import { callar, enFrases, leerEnVoz, puedeLeerEnVoz } from "./leer-en-voz";

describe("escuchar la minuta", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("parte el texto en frases y las muy largas en pedazos, sin cortar palabras", () => {
    expect(enFrases("Va bien.  Falta el rack: llega el lunes.")).toEqual(["Va bien.", "Falta el rack:", "llega el lunes."]);
    const larga = Array(60).fill("palabra").join(" ");
    const partes = enFrases(larga);
    expect(partes.every((p) => p.length <= 180 && p.split(" ").every((x) => x === "palabra"))).toBe(true);
    expect(partes.join(" ")).toBe(larga);
  });

  it("sin voz en el aparato no truena y avisa que terminó", () => {
    const fin = vi.fn();
    expect(puedeLeerEnVoz()).toBe(false);
    leerEnVoz("Hola.", fin);
    callar();
    expect(fin).toHaveBeenCalledOnce();
  });

  it("usa una voz en español del aparato y termina con la última frase", () => {
    const dichas: Array<{ text: string; voice?: { name: string }; onend?: () => void }> = [];
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        constructor(public text: string) {}
      },
    );
    vi.stubGlobal("speechSynthesis", {
      cancel: vi.fn(),
      speak: (u: (typeof dichas)[number]) => dichas.push(u),
      getVoices: () => [
        { name: "Red", lang: "es-MX", localService: false },
        { name: "España", lang: "es-ES", localService: true },
        { name: "México", lang: "es-MX", localService: true },
        { name: "Inglés", lang: "en-US", localService: true },
      ],
    });
    const fin = vi.fn();
    leerEnVoz("Uno. Dos.", fin);
    expect(dichas.map((d) => [d.text, d.voice?.name])).toEqual([
      ["Uno.", "México"],
      ["Dos.", "México"],
    ]);
    expect(dichas[0].onend).toBeUndefined();
    dichas[1].onend?.();
    expect(fin).toHaveBeenCalledOnce();
  });
});
