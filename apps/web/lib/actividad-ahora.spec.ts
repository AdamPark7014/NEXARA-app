import { describe, expect, it } from "vitest";
import type { MyActivityItem } from "@/lib/my-activities-api";
import { actividadAhora, lineaAhora, subtituloAhora } from "@/lib/actividad-ahora";

const base = (extra: Partial<MyActivityItem>): MyActivityItem =>
  ({ id: 1, anNumber: "AN-120", titulo: "Instalar cámaras", cliente: null, proyecto: null, ...extra }) as MyActivityItem;

describe("tarjeta «Ahora»", () => {
  it("elige la que corre antes que la pausada", () => {
    const pausada = base({ id: 1, enPausa: true });
    const corre = base({ id: 2, enCurso: true });
    expect(actividadAhora([pausada, corre])?.id).toBe(2);
    expect(actividadAhora([pausada])?.id).toBe(1);
    expect(actividadAhora([base({ id: 3 })])).toBeNull();
  });

  it("dice cuánto lleva y cómo va", () => {
    const ahora = Date.parse("2026-12-21T15:37:00Z");
    const a = base({ enCurso: true, sesionAbiertaDesde: "2026-12-21T15:00:00Z", semaforo: "verde" });
    expect(lineaAhora(a, ahora)).toBe("Ahora · 37 min · en tiempo");
    const p = base({ enPausa: true, semaforo: "rojo", minutosAtraso: 20 });
    expect(lineaAhora(p, ahora)).toBe("En pausa · atrasada · 20 min");
  });

  it("subtítulo con cliente y folio", () => {
    expect(subtituloAhora(base({ cliente: "IPADE" }))).toBe("IPADE · AN-120");
    expect(subtituloAhora(base({}))).toBe("AN-120");
  });
});
