import { describe, expect, it } from "vitest";
import { paraCerrar, type EntradaParaCerrar } from "./proyecto-para-cerrar";

const josue = { id: 7, nombre: "Josué Cervantes" };

function entrada(p: Partial<EntradaParaCerrar> = {}): EntradaParaCerrar {
  return {
    requirements: [],
    documents: [],
    resumen: { avance: { total: 0, cerradas: 0, abiertas: 0 } },
    ...p,
  };
}

describe("paraCerrar", () => {
  it("junta los requerimientos, el trabajo cerrado y el acta, y cuenta lo listo", () => {
    const r = paraCerrar(
      entrada({
        requirements: [
          { id: 1, titulo: "Planos de ubicación firmados", status: "CUMPLIDO", responsable: josue, completedAt: "2026-12-12T18:00:00.000Z" },
          { id: 2, titulo: "Capacitación al cliente", status: "PENDIENTE", dueDate: "2026-12-18T00:00:00.000Z" },
          { id: 3, titulo: "Lo que ya no aplica", status: "NO_APLICA" },
        ],
        resumen: { avance: { total: 24, cerradas: 4, abiertas: 20 } },
      }),
    );
    expect(r.items.map((i) => [i.titulo, i.hecho, i.detalle, i.ir])).toEqual([
      ["Planos de ubicación firmados", true, "Josué Cervantes · 12 dic", "requerimientos"],
      ["Capacitación al cliente", false, "Para el 18 dic", "requerimientos"],
      ["Todas las actividades cerradas", false, "Van 4 de 24", "actividades"],
      ["Acta de entrega firmada", false, "Súbela en Documentos", "documentos"],
    ]);
    expect(r.listos).toBe(1);
    expect(r.total).toBe(4);
    expect(r.texto).toBe("1 de 4 · no se puede cerrar con pendientes");
  });

  it("con todo listo lo dice, y reconoce el acta por su tipo o su nombre", () => {
    const r = paraCerrar(
      entrada({
        documents: [{ kind: "OTRO", nombre: "Acta de entrega IPADE.pdf", createdAt: "2026-12-18T20:00:00.000Z" }],
        resumen: { avance: { total: 3, cerradas: 3, abiertas: 0 } },
      }),
    );
    expect(r.items.map((i) => [i.titulo, i.hecho, i.detalle])).toEqual([
      ["Todas las actividades cerradas", true, "Las 3 cerradas"],
      ["Acta de entrega firmada", true, "Subida el 18 dic"],
    ]);
    expect(r.texto).toBe("Todo listo para cerrar");
  });

  it("sin actividades el trabajo no cuenta como cerrado", () => {
    const r = paraCerrar(entrada({ documents: [{ kind: "ACTA", nombre: "x.pdf", createdAt: "2026-12-18T20:00:00.000Z" }] }));
    expect(r.items[0]).toMatchObject({ hecho: false, detalle: "Todavía no hay actividades" });
  });
});
