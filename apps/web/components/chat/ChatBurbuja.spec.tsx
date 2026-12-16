import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

// Dos piezas se bajan solo al abrirse: el chat completo y la conversación del asistente. Se distinguen por su ruta.
vi.mock("next/dynamic", () => ({
  default: (cargar: () => unknown) => {
    const esAsistente = String(cargar).includes("AsistenteRapido");
    return (p: { compacta?: boolean; onChat?: () => void; onAsistente?: () => void }) =>
      esAsistente ? (
        <div data-testid="asistente">
          <button type="button" onClick={p.onChat}>
            ir al chat
          </button>
        </div>
      ) : (
        <div data-testid="chat" data-compacta={String(p.compacta)}>
          {p.onAsistente ? (
            <button type="button" onClick={p.onAsistente}>
              fila del asistente
            </button>
          ) : null}
        </div>
      );
  },
}));
vi.mock("next/link", () => ({ default: ({ children, ...p }: { children: React.ReactNode; href: string }) => <a {...p}>{children}</a> }));
vi.mock("@/components/asistente/Presencia", () => ({ default: (p: { estado?: string }) => <span data-testid="presencia" data-estado={p.estado ?? "reposo"} /> }));
const estadoAsistente = vi.fn();
vi.mock("@/lib/asistente-chat-api", () => ({ estadoAsistente: (t: string) => estadoAsistente(t) }));

import ChatBurbuja from "./ChatBurbuja";

const ENCENDIDO = { disponible: true, ia: true, privado: true, grupos: true, tope: 20, restantes: 20, administra: false };
const BURBUJA = /^Abrir el Asistente NEXARA y tus chats/;

beforeEach(() => {
  sessionStorage.clear();
  estadoAsistente.mockReset();
  estadoAsistente.mockResolvedValue({ ...ENCENDIDO, privado: false });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sin el asistente encendido: la burbuja es el chat de siempre", () => {
  it("arranca cerrada, dice cuántos sin leer y no baja el chat hasta abrir", async () => {
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={3} />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir el chat, 3 sin leer" }));
    expect(screen.getByTestId("chat").getAttribute("data-compacta")).toBe("true");
    expect(screen.getByRole("link", { name: "Abrir el chat en grande" }).getAttribute("href")).toBe("/erp/chat");
    // Sin asistente no hay pestañas ni fila que lleve a él.
    expect(screen.queryByRole("button", { name: "Asistente" })).toBeNull();
    expect(screen.queryByRole("button", { name: "fila del asistente" })).toBeNull();
  });

  it("se cierra con el botón y con Escape, y vuelve la burbuja", async () => {
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir el chat" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar el chat" }));
    expect(screen.getByRole("button", { name: "Abrir el chat" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Abrir el chat" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Abrir el chat" })).toBeTruthy();
  });

  it("si el estado no llega (red, API anterior), la burbuja del chat funciona igual", async () => {
    estadoAsistente.mockRejectedValue(new Error("sin red"));
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir el chat" }));
    expect(screen.getByTestId("chat")).toBeTruthy();
    expect(screen.queryByRole("button", { name: BURBUJA })).toBeNull();
  });

  it("si el estado tarda, a los 3 s aparece la burbuja del chat (nunca se queda sin chat)", async () => {
    vi.useFakeTimers();
    estadoAsistente.mockReturnValue(new Promise(() => undefined));
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    // Mientras no se sabe, no se enseña una burbuja que luego cambie de cara.
    expect(screen.queryByRole("button", { name: "Abrir el chat" })).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("button", { name: "Abrir el chat" })).toBeTruthy();
  });

  it("si recordaba al asistente abierto pero ya está apagado, no deja una ventana vacía", async () => {
    sessionStorage.setItem("nx-chat-burbuja-abierta", "asistente");
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    await waitFor(() => expect(estadoAsistente).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Abrir el chat" })).toBeTruthy();
    expect(screen.queryByTestId("asistente")).toBeNull();
  });
});

describe("una sola burbuja: el asistente primero y tus chats dentro (Adam, 16-12-2026)", () => {
  const conAsistente = async (sinLeer = 2) => {
    estadoAsistente.mockResolvedValue(ENCENDIDO);
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={sinLeer} />);
    return screen.findByRole("button", { name: BURBUJA });
  };

  it("hay una sola burbuja, con el orbe y los no leídos del chat; la del chat ya no está", async () => {
    const burbuja = await conAsistente();
    expect(burbuja.getAttribute("aria-label")).toBe("Abrir el Asistente NEXARA y tus chats, 2 sin leer");
    expect(screen.getByTestId("presencia")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Abrir el chat/ })).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("abre en el asistente, sin bajar el chat", async () => {
    fireEvent.click(await conAsistente());
    expect(screen.getByTestId("asistente")).toBeTruthy();
    expect(screen.queryByTestId("chat")).toBeNull();
    expect(screen.getByRole("button", { name: "Asistente" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Chats, 2 sin leer" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("link", { name: "Abrir en grande" }).getAttribute("href")).toBe("/erp/chat?asistente=1");
    // Abierta, la burbuja no estorba encima de la ventana.
    expect(screen.queryByRole("button", { name: BURBUJA })).toBeNull();
  });

  it("«Chats» abre tus conversaciones como siempre, y el asistente no se pierde", async () => {
    fireEvent.click(await conAsistente());
    fireEvent.click(screen.getByRole("button", { name: "Chats, 2 sin leer" }));
    expect(screen.getByTestId("chat").getAttribute("data-compacta")).toBe("true");
    expect(screen.getByTestId("chat").closest("[hidden]")).toBeNull();
    expect(screen.getByTestId("asistente").closest("[hidden]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Chats, 2 sin leer" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("link", { name: "Abrir en grande" }).getAttribute("href")).toBe("/erp/chat");
    // Y se vuelve al asistente con su pestaña.
    fireEvent.click(screen.getByRole("button", { name: "Asistente" }));
    expect(screen.getByTestId("asistente").closest("[hidden]")).toBeNull();
  });

  it("la fila del asistente dentro de «Chats» lleva a su pestaña, no a otra copia", async () => {
    fireEvent.click(await conAsistente());
    fireEvent.click(screen.getByRole("button", { name: "Chats, 2 sin leer" }));
    fireEvent.click(screen.getByRole("button", { name: "fila del asistente" }));
    expect(screen.getByTestId("asistente").closest("[hidden]")).toBeNull();
  });

  it("«volver» dentro de la conversación del asistente lleva a «Chats»", async () => {
    fireEvent.click(await conAsistente());
    fireEvent.click(screen.getByRole("button", { name: "ir al chat" }));
    expect(screen.getByTestId("chat").closest("[hidden]")).toBeNull();
  });

  it("se cierra con su botón y con Escape, el foco vuelve a la burbuja, y vuelve a abrir en el asistente", async () => {
    fireEvent.click(await conAsistente());
    fireEvent.click(screen.getByRole("button", { name: "Chats, 2 sin leer" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    const burbuja = screen.getByRole("button", { name: BURBUJA });
    expect(document.activeElement).toBe(burbuja);
    fireEvent.click(burbuja);
    expect(screen.getByTestId("asistente").closest("[hidden]")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: BURBUJA })).toBeTruthy();
  });

  it("al volver a cargar la página sigue donde estaba (asistente o chats)", async () => {
    sessionStorage.setItem("nx-chat-burbuja-abierta", "1");
    estadoAsistente.mockResolvedValue(ENCENDIDO);
    const uno = render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    expect(await screen.findByTestId("chat")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chats" }).getAttribute("aria-pressed")).toBe("true");
    uno.unmount();

    sessionStorage.setItem("nx-chat-burbuja-abierta", "asistente");
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    expect(await screen.findByTestId("asistente")).toBeTruthy();
    expect(screen.queryByTestId("chat")).toBeNull();
  });

  it("en otra página de la misma pestaña la burbuja ya sale con el orbe, sin esperar a la API", async () => {
    await conAsistente();
    estadoAsistente.mockReturnValue(new Promise(() => undefined));
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    expect(screen.getAllByRole("button", { name: BURBUJA })).toHaveLength(2);
  });
});
