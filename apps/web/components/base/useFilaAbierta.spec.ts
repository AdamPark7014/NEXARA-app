import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useFilaAbierta } from "./useFilaAbierta";

const f = (...ids: number[]) => ids.map((id) => ({ id }));
type P = { todas: Array<{ id: number }>; visibles: Array<{ id: number }>; elegida: number | null; filtro: string; activo?: boolean; siSaleDeLaLista?: "sigue" | "suelta" };
const montar = (p: P) => renderHook((x: P) => useFilaAbierta({ activo: true, ...x }), { initialProps: p });

describe("useFilaAbierta", () => {
  it("abre la primera; con una elegida, esa; sin lugar, ninguna", () => {
    const h = montar({ todas: f(1, 2), visibles: f(1, 2), elegida: null, filtro: "" });
    expect(h.result.current.abierta?.id).toBe(1);
    h.rerender({ todas: f(1, 2), visibles: f(1, 2), elegida: 2, filtro: "" });
    expect(h.result.current.abierta?.id).toBe(2);
    h.rerender({ todas: f(1, 2), visibles: f(1, 2), elegida: 2, filtro: "", activo: false });
    expect(h.result.current.abierta).toBeNull();
  });

  it("la que se acaba de cambiar no se mueve aunque la lista se reacomode o el filtro ya no la incluya", () => {
    const h = montar({ todas: f(1, 2), visibles: f(1, 2), elegida: null, filtro: "borrador" });
    act(() => h.result.current.retener({ id: 1 }));
    h.rerender({ todas: f(2, 1), visibles: f(2, 1), elegida: null, filtro: "borrador" });
    expect(h.result.current.abierta?.id).toBe(1);
    h.rerender({ todas: f(2), visibles: f(2), elegida: null, filtro: "borrador" });
    expect(h.result.current.abierta?.id).toBe(1);
  });

  it("se suelta al elegir otra, al cambiar de filtro o si la borraron", () => {
    const base: P = { todas: f(1, 2), visibles: f(2), elegida: null, filtro: "a", siSaleDeLaLista: "suelta" };
    const h = montar(base);
    act(() => h.result.current.retener({ id: 1 }));
    expect(h.result.current.abierta?.id).toBe(1);
    h.rerender({ ...base, filtro: "b" });
    expect(h.result.current.abierta?.id).toBe(2);
    h.rerender({ ...base, elegida: 2 });
    expect(h.result.current.abierta?.id).toBe(2);
    h.rerender({ ...base, todas: f(2) });
    expect(h.result.current.abierta?.id).toBe(2);
  });
});
