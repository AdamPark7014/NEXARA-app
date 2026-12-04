import { describe, expect, it, vi } from "vitest";
import { aptasPara, correrEnSerie, frasePositiva, motivoDeOmision } from "./cotizaciones-masivo";

const f = (id: number, estado: "BORRADOR" | "ENVIADA" | "APROBADA" | "RECHAZADA" | "VENCIDA") => ({ id, folio: `NEX-${id}`, estado });

describe("a qué filas aplica cada acción masiva (la misma regla que la API)", () => {
  it("pasar a un compañero y descartar: solo borradores", () => {
    expect(motivoDeOmision("pasar", { estado: "BORRADOR" })).toBeNull();
    expect(motivoDeOmision("pasar", { estado: "ENVIADA" })).toMatch(/ya salió al cliente/i);
    expect(motivoDeOmision("descartar", { estado: "APROBADA" })).toMatch(/solo se descartan los borradores/i);
    expect(motivoDeOmision("descartar", { estado: "BORRADOR" })).toBeNull();
  });

  it("marcar revisada: todo menos lo ganado", () => {
    expect(motivoDeOmision("revisar", { estado: "BORRADOR" })).toBeNull();
    expect(motivoDeOmision("revisar", { estado: "ENVIADA" })).toBeNull();
    expect(motivoDeOmision("revisar", { estado: "APROBADA" })).toBe("Ya está ganada");
  });

  it("separa las aptas de las que se quedan fuera, con su porqué", () => {
    const { aptas, omitidas } = aptasPara("pasar", [f(1, "BORRADOR"), f(2, "ENVIADA"), f(3, "BORRADOR")]);
    expect(aptas.map((x) => x.id)).toEqual([1, 3]);
    expect(omitidas).toHaveLength(1);
    expect(omitidas[0]!.fila.id).toBe(2);
  });
});

describe("correrEnSerie", () => {
  it("corre una por una y en orden, y dice cuáles fallaron y por qué", async () => {
    const orden: number[] = [];
    const accion = vi.fn(async (fila: { id: number }) => {
      orden.push(fila.id);
      if (fila.id === 2) throw new Error("Ya salió al cliente");
    });
    const avance = vi.fn();
    const r = await correrEnSerie([f(1, "BORRADOR"), f(2, "BORRADOR"), f(3, "BORRADOR")], accion, (e) => (e as Error).message, avance);
    expect(orden).toEqual([1, 2, 3]);
    expect(r.hechas.map((x) => x.id)).toEqual([1, 3]);
    expect(r.fallidas).toEqual([{ fila: f(2, "BORRADOR"), mensaje: "Ya salió al cliente" }]);
    expect(avance.mock.calls).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it("nunca corre dos a la vez", async () => {
    let enCurso = 0;
    let maximo = 0;
    await correrEnSerie(
      [f(1, "BORRADOR"), f(2, "BORRADOR"), f(3, "BORRADOR")],
      async () => {
        enCurso += 1;
        maximo = Math.max(maximo, enCurso);
        await new Promise((r) => setTimeout(r, 5));
        enCurso -= 1;
      },
      String,
    );
    expect(maximo).toBe(1);
  });

  it("sin filas no hace nada", async () => {
    const accion = vi.fn();
    expect(await correrEnSerie([], accion, String)).toEqual({ hechas: [], fallidas: [] });
    expect(accion).not.toHaveBeenCalled();
  });
});

describe("frasePositiva", () => {
  it("una o varias", () => {
    expect(frasePositiva("descartar", 1)).toBe("Quedó descartada.");
    expect(frasePositiva("revisar", 3)).toBe("3 cotizaciones revisadas.");
    expect(frasePositiva("pasar", 2)).toBe("2 cotizaciones pasadas a tu compañero.");
  });
});
