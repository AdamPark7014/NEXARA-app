import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "./recibos-nomina";
import { EVENTO_RECIBOS, avisarCambioDeRecibos, useRecibosPendientes } from "./use-recibos-pendientes";

vi.mock("./recibos-nomina", async () => {
  const real = await vi.importActual<typeof api>("./recibos-nomina");
  return { ...real, misRecibos: vi.fn() };
});
const m = vi.mocked(api);

beforeEach(() => {
  m.misRecibos.mockResolvedValue({ items: [], pendientes: 2 });
});
afterEach(() => vi.clearAllMocks());

describe("useRecibosPendientes (contador del menú de la cuenta)", () => {
  it("lee cuántos recibos esperan la firma", async () => {
    const { result } = renderHook(() => useRecibosPendientes("tok"));
    expect(result.current).toBe(0);
    await waitFor(() => expect(result.current).toBe(2));
    expect(m.misRecibos).toHaveBeenCalledWith("tok");
  });

  it("sin sesión o sin permiso para verlo ni siquiera pregunta", async () => {
    const sinToken = renderHook(() => useRecibosPendientes(null));
    const inactivo = renderHook(() => useRecibosPendientes("tok", false));
    await act(async () => undefined);
    expect(m.misRecibos).not.toHaveBeenCalled();
    expect(sinToken.result.current).toBe(0);
    expect(inactivo.result.current).toBe(0);
  });

  it("si el API falla el contador se queda en cero, sin romper el menú", async () => {
    m.misRecibos.mockRejectedValue(new Error("HTTP 500"));
    const { result } = renderHook(() => useRecibosPendientes("tok"));
    await act(async () => undefined);
    expect(result.current).toBe(0);
  });

  it("cuando una pantalla avisa que firmaron o llegó uno, vuelve a leer", async () => {
    const { result } = renderHook(() => useRecibosPendientes("tok"));
    await waitFor(() => expect(result.current).toBe(2));
    m.misRecibos.mockResolvedValue({ items: [], pendientes: 1 });
    act(() => avisarCambioDeRecibos());
    await waitFor(() => expect(result.current).toBe(1));
  });

  it("el aviso es un evento de la ventana y al desmontar se deja de escuchar", async () => {
    const { result, unmount } = renderHook(() => useRecibosPendientes("tok"));
    await waitFor(() => expect(result.current).toBe(2));
    unmount();
    const lecturas = m.misRecibos.mock.calls.length;
    window.dispatchEvent(new Event(EVENTO_RECIBOS));
    await act(async () => undefined);
    expect(m.misRecibos.mock.calls.length).toBe(lecturas);
  });

  it("nunca baja de cero aunque el API mande basura", async () => {
    m.misRecibos.mockResolvedValue({ items: [], pendientes: -3 });
    const { result } = renderHook(() => useRecibosPendientes("tok"));
    await act(async () => undefined);
    expect(result.current).toBe(0);
  });
});
