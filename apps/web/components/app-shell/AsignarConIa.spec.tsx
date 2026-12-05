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
import { useAsignarDisponible } from "./useAsignarDisponible";

describe("«Asignar con IA» en cajón", () => {
  it("trae su título, el asistente sin marco y dictando si lo abrió el micrófono", () => {
    render(<AsignarConIa open dictar onClose={() => undefined} formularioHref="/erp/mis-actividades/nueva" />);
    expect(screen.getByRole("dialog", { name: "Asignar con IA" })).toBeInTheDocument();
    expect(screen.getByText(/Tú revisas antes de crear nada/)).toBeInTheDocument();
    expect(screen.getByTestId("asistente")).toHaveAttribute("data-en-panel", "true");
    expect(screen.getByTestId("asistente")).toHaveAttribute("data-dictar", "true");
    expect(screen.getByRole("link", { name: "Formulario completo" })).toHaveAttribute("href", "/erp/mis-actividades/nueva");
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

describe("useAsignarDisponible", () => {
  it("solo aparece si la API dice que esta persona puede usarlo ahora (con la IA caída no hay botón que abra un cajón vacío)", async () => {
    estado.mockResolvedValueOnce({ disponible: true });
    const si = renderHook(() => useAsignarDisponible("t", true));
    await waitFor(() => expect(si.result.current).toBe(true));

    estado.mockResolvedValueOnce({ disponible: false });
    const no = renderHook(() => useAsignarDisponible("t", true));
    await waitFor(() => expect(estado).toHaveBeenCalledTimes(2));
    expect(no.result.current).toBe(false);

    estado.mockResolvedValueOnce({ disponible: false, mensaje: "La IA no está activa hoy." });
    const frase = renderHook(() => useAsignarDisponible("t", true));
    await waitFor(() => expect(estado).toHaveBeenCalledTimes(3));
    expect(frase.result.current).toBe(false);
  });

  it("sin sesión o fuera de Core no pregunta nada; si la API falla, no aparece", async () => {
    estado.mockClear();
    const fuera = renderHook(() => useAsignarDisponible("t", false));
    const sinToken = renderHook(() => useAsignarDisponible(null, true));
    expect(estado).not.toHaveBeenCalled();
    expect(fuera.result.current).toBe(false);
    expect(sinToken.result.current).toBe(false);
    estado.mockRejectedValueOnce(new Error("HTTP 500"));
    const cae = renderHook(() => useAsignarDisponible("t", true));
    await waitFor(() => expect(estado).toHaveBeenCalledTimes(1));
    expect(cae.result.current).toBe(false);
  });
});
