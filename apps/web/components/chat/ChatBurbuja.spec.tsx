import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

// Dos piezas se bajan solo al abrirse: el chat completo y la conversación del asistente. Se distinguen por su ruta.
vi.mock("next/dynamic", () => ({
  default: (cargar: () => unknown) => {
    const esAsistente = String(cargar).includes("AsistenteRapido");
    return (p: { compacta?: boolean; onChat?: () => void }) =>
      esAsistente ? (
        <div data-testid="asistente">
          <button type="button" onClick={p.onChat}>
            ir al chat
          </button>
        </div>
      ) : (
        <div data-testid="chat" data-compacta={String(p.compacta)} />
      );
  },
}));
vi.mock("next/link", () => ({ default: ({ children, ...p }: { children: React.ReactNode; href: string }) => <a {...p}>{children}</a> }));
vi.mock("@/components/asistente/Presencia", () => ({ default: (p: { estado?: string }) => <span data-testid="presencia" data-estado={p.estado ?? "reposo"} /> }));
const estadoAsistente = vi.fn();
vi.mock("@/lib/asistente-chat-api", () => ({ estadoAsistente: (t: string) => estadoAsistente(t) }));

import ChatBurbuja from "./ChatBurbuja";

const ENCENDIDO = { disponible: true, ia: true, privado: true, grupos: true, tope: 20, restantes: 20, administra: false };

beforeEach(() => {
  sessionStorage.clear();
  estadoAsistente.mockReset();
  estadoAsistente.mockResolvedValue({ ...ENCENDIDO, privado: false });
});

describe("chat en burbuja", () => {
  it("arranca cerrada, dice cuántos sin leer y no baja el chat hasta abrir", () => {
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={3} />);
    expect(screen.queryByTestId("chat")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Abrir el chat, 3 sin leer" }));
    expect(screen.getByTestId("chat").getAttribute("data-compacta")).toBe("true");
    expect(screen.getByRole("link", { name: "Abrir el chat en grande" }).getAttribute("href")).toBe("/erp/chat");
  });

  it("se cierra con el botón y con Escape, y vuelve la burbuja", () => {
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir el chat" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar el chat" }));
    expect(screen.getByRole("button", { name: "Abrir el chat" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Abrir el chat" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Abrir el chat" })).toBeTruthy();
  });
});

describe("apertura rápida del Asistente NEXARA (Adam, 16-12-2026)", () => {
  const conAsistente = async () => {
    estadoAsistente.mockResolvedValue(ENCENDIDO);
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={2} />);
    return screen.findByRole("button", { name: "Abrir el Asistente NEXARA" });
  };

  it("con el chat privado encendido, el orbe vive junto a la burbuja y abre su conversación sin bajar el chat", async () => {
    const orbe = await conAsistente();
    expect(screen.getByTestId("presencia")).toBeTruthy();
    fireEvent.click(orbe);
    expect(screen.getByTestId("asistente")).toBeTruthy();
    expect(screen.queryByTestId("chat")).toBeNull();
    expect(screen.getByRole("link", { name: "Abrir el asistente en grande" }).getAttribute("href")).toBe("/erp/chat?asistente=1");
    // Abierto, ni el orbe ni la burbuja estorban encima de la ventana.
    expect(screen.queryByRole("button", { name: "Abrir el Asistente NEXARA" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Abrir el chat/ })).toBeNull();
  });

  it("desde el asistente se pasa al chat del equipo con un toque, y la conversación del asistente no se pierde", async () => {
    fireEvent.click(await conAsistente());
    // El botón dice también cuántos mensajes del equipo hay sin leer.
    fireEvent.click(screen.getByRole("button", { name: "Chat del equipo, 2 sin leer" }));
    expect(screen.getByTestId("chat")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Chat del equipo" }).hidden).toBe(false);
    // Sigue montada (escondida) para volver a ella sin recargarla.
    expect(screen.getByTestId("asistente").closest("section")?.hidden).toBe(true);
  });

  it("«volver» dentro de la conversación también lleva al chat del equipo", async () => {
    fireEvent.click(await conAsistente());
    fireEvent.click(screen.getByRole("button", { name: "ir al chat" }));
    expect(screen.getByRole("region", { name: "Chat del equipo" }).hidden).toBe(false);
  });

  it("se cierra con su botón y con Escape, y el foco vuelve al orbe", async () => {
    fireEvent.click(await conAsistente());
    fireEvent.click(screen.getByRole("button", { name: "Cerrar el asistente" }));
    const orbe = screen.getByRole("button", { name: "Abrir el Asistente NEXARA" });
    expect(document.activeElement).toBe(orbe);
    fireEvent.click(orbe);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Abrir el Asistente NEXARA" })).toBeTruthy();
  });

  it("recuerda en esta pestaña que estaba abierto el asistente", async () => {
    fireEvent.click(await conAsistente());
    expect(sessionStorage.getItem("nx-chat-burbuja-abierta")).toBe("asistente");
  });

  it("al volver a cargar con el asistente abierto, se abre él y no el chat", async () => {
    sessionStorage.setItem("nx-chat-burbuja-abierta", "asistente");
    estadoAsistente.mockResolvedValue(ENCENDIDO);
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    expect(await screen.findByTestId("asistente")).toBeTruthy();
    expect(screen.queryByTestId("chat")).toBeNull();
  });

  it("con el chat privado apagado no hay orbe, y la burbuja del chat sigue igual", async () => {
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    await waitFor(() => expect(estadoAsistente).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Abrir el Asistente NEXARA" })).toBeNull();
    expect(screen.getByRole("button", { name: "Abrir el chat" })).toBeTruthy();
  });

  it("si el estado no llega (red, API anterior), no hay orbe y el chat no se entera", async () => {
    estadoAsistente.mockRejectedValue(new Error("sin red"));
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    await waitFor(() => expect(estadoAsistente).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Abrir el Asistente NEXARA" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Abrir el chat" }));
    expect(screen.getByTestId("chat")).toBeTruthy();
  });

  it("si recordaba al asistente abierto pero ya está apagado, no deja una ventana vacía", async () => {
    sessionStorage.setItem("nx-chat-burbuja-abierta", "asistente");
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    await waitFor(() => expect(estadoAsistente).toHaveBeenCalled());
    expect(screen.queryByTestId("asistente")).toBeNull();
    expect(screen.getByRole("button", { name: "Abrir el chat" })).toBeTruthy();
  });
});
