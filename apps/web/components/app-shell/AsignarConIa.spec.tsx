import React from "react";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const estado = vi.fn();
vi.mock("@/lib/asistente-ia-api", () => ({ estadoAsistente: (...a: unknown[]) => estado(...a) }));
vi.mock("@/components/pizarra/AsistenteIA", () => ({
  default: ({ enPanel, dictarAlAbrir }: { enPanel?: boolean; dictarAlAbrir?: boolean }) => (
    <div data-testid="asistente" data-en-panel={String(Boolean(enPanel))} data-dictar={String(Boolean(dictarAlAbrir))} />
  ),
}));

import AsignarConIa from "./AsignarConIa";
import { useAlcanceAsignar } from "./useAsignarDisponible";

describe("«Asignar con IA» en cajón", () => {
  it("trae su título, el asistente sin marco y dictando si lo abrió el micrófono", () => {
    render(<AsignarConIa open dictar onClose={() => undefined} formularioHref="/erp/mis-actividades/nueva" />);
    expect(screen.getByRole("dialog", { name: "Asignar con IA" })).toBeInTheDocument();
    expect(screen.getByText(/Tú revisas antes de crear nada/)).toBeInTheDocument();
    expect(screen.getByTestId("asistente")).toHaveAttribute("data-en-panel", "true");
    expect(screen.getByTestId("asistente")).toHaveAttribute("data-dictar", "true");
    expect(screen.getByRole("link", { name: "Formulario completo" })).toHaveAttribute("href", "/erp/mis-actividades/nueva");
  });

  it("para quien solo se autoasigna el cajón se llama «Asignarme con IA» y habla de lo que va a hacer", () => {
    render(<AsignarConIa open dictar={false} paraMi onClose={() => undefined} formularioHref="/erp/mis-actividades/nueva" />);
    expect(screen.getByRole("dialog", { name: "Asignarme con IA" })).toBeInTheDocument();
    expect(screen.getByText(/Dicta o escribe lo que vas a hacer/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Formulario completo" })).toBeInTheDocument();
  });

  it("se cierra con Esc y con el botón; cerrado no pinta nada", async () => {
    const alCerrar = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<AsignarConIa open dictar={false} onClose={alCerrar} />);
    await user.keyboard("{Escape}");
    expect(alCerrar).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(alCerrar).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole("link", { name: "Formulario completo" })).not.toBeInTheDocument();
    rerender(<AsignarConIa open={false} dictar={false} onClose={alCerrar} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("useAlcanceAsignar · quien reparte a su equipo", () => {
  it("solo aparece si la API dice que esta persona puede usarlo ahora (con la IA caída no hay botón que abra un cajón vacío)", async () => {
    estado.mockResolvedValueOnce({ disponible: true });
    const si = renderHook(() => useAlcanceAsignar("t", true));
    await waitFor(() => expect(si.result.current).toBe("equipo"));

    estado.mockResolvedValueOnce({ disponible: false });
    const no = renderHook(() => useAlcanceAsignar("t", true));
    await waitFor(() => expect(estado).toHaveBeenCalledTimes(2));
    expect(no.result.current).toBeNull();

    estado.mockResolvedValueOnce({ disponible: false, mensaje: "La IA no está activa hoy." });
    const frase = renderHook(() => useAlcanceAsignar("t", true));
    await waitFor(() => expect(estado).toHaveBeenCalledTimes(3));
    expect(frase.result.current).toBeNull();
  });
});

/** Fila 3.17: quien no tiene gente a cargo recibe `paraMi` con `disponible: false` y también ve el botón, para autoasignarse. */
describe("useAlcanceAsignar", () => {
  it("dice si reparte a su equipo, si solo se autoasigna o si no le toca", async () => {
    estado.mockClear();
    estado.mockResolvedValueOnce({ disponible: true });
    const mando = renderHook(() => useAlcanceAsignar("t", true));
    await waitFor(() => expect(mando.result.current).toBe("equipo"));

    estado.mockResolvedValueOnce({ disponible: false, paraMi: true });
    const tecnico = renderHook(() => useAlcanceAsignar("t", true));
    await waitFor(() => expect(tecnico.result.current).toBe("propio"));

    estado.mockResolvedValueOnce({ disponible: false });
    const nadie = renderHook(() => useAlcanceAsignar("t", true));
    await waitFor(() => expect(estado).toHaveBeenCalledTimes(3));
    expect(nadie.result.current).toBeNull();
  });

  it("sin sesión o fuera de Core no pregunta; si la API falla, no aparece", async () => {
    estado.mockClear();
    expect(renderHook(() => useAlcanceAsignar(null, true)).result.current).toBeNull();
    expect(renderHook(() => useAlcanceAsignar("t", false)).result.current).toBeNull();
    expect(estado).not.toHaveBeenCalled();
    estado.mockRejectedValueOnce(new Error("HTTP 500"));
    const cae = renderHook(() => useAlcanceAsignar("t", true));
    await waitFor(() => expect(estado).toHaveBeenCalledTimes(1));
    expect(cae.result.current).toBeNull();
  });

  it("si la conexión falla al abrir, el botón aparece solo cuando vuelve, sin recargar", async () => {
    estado.mockClear();
    estado.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    estado.mockResolvedValueOnce({ disponible: false, paraMi: true });
    const { result } = renderHook(() => useAlcanceAsignar("t", true));
    await waitFor(() => expect(estado).toHaveBeenCalledTimes(1));
    await new Promise((ok) => setTimeout(ok, 0));
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(result.current).toBe("propio"));
  });
});
