import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const estadoAsistente = vi.fn();
const abrirDirecto = vi.fn();
vi.mock("@/lib/asistente-chat-api", () => ({
  estadoAsistente: (t: string) => estadoAsistente(t),
  abrirDirecto: (t: string, id: number) => abrirDirecto(t, id),
}));
vi.mock("./AsistenteChat", () => ({
  default: (p: { estado: { restantes?: number } | null; onVolver?: () => void; onAbrirDm: (id: number) => void; onRespondio?: () => void }) => (
    <div data-testid="conversacion" data-restantes={String(p.estado?.restantes ?? "")}>
      {p.onVolver ? (
        <button type="button" onClick={p.onVolver}>
          volver
        </button>
      ) : null}
      <button type="button" onClick={() => p.onAbrirDm(7)}>
        preguntarle a Luis
      </button>
      <button type="button" onClick={() => p.onRespondio?.()}>
        respondió
      </button>
    </div>
  ),
}));

import AsistenteRapido from "./AsistenteRapido";

const ESTADO = { disponible: true, ia: true, privado: true, grupos: true, tope: 20, restantes: 18, administra: false };

beforeEach(() => {
  push.mockReset();
  estadoAsistente.mockReset();
  abrirDirecto.mockReset();
  estadoAsistente.mockResolvedValue({ ...ESTADO, restantes: 17 });
});

describe("la conversación del asistente abierta desde el orbe", () => {
  it("arranca con el estado que ya traía la burbuja, sin esperar otra consulta", () => {
    render(<AsistenteRapido token="t" estadoInicial={ESTADO} onChat={() => undefined} onCerrar={() => undefined} />);
    expect(screen.getByTestId("conversacion").getAttribute("data-restantes")).toBe("18");
    expect(estadoAsistente).not.toHaveBeenCalled();
  });

  it("tras cada respuesta refresca cuántas preguntas abiertas quedan", async () => {
    render(<AsistenteRapido token="t" estadoInicial={ESTADO} onChat={() => undefined} onCerrar={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "respondió" }));
    await waitFor(() => expect(screen.getByTestId("conversacion").getAttribute("data-restantes")).toBe("17"));
  });

  it("no repite el «volver»: al chat del equipo se va por la barra de la ventana, un solo camino", () => {
    render(<AsistenteRapido token="t" estadoInicial={ESTADO} onChat={() => undefined} onCerrar={() => undefined} />);
    expect(screen.queryByRole("button", { name: "volver" })).toBeNull();
  });

  it("«Preguntarle a…» abre el mensaje directo con esa persona en el chat y cierra la ventana", async () => {
    abrirDirecto.mockResolvedValue({ id: 31 });
    const onCerrar = vi.fn();
    render(<AsistenteRapido token="t" estadoInicial={ESTADO} onChat={() => undefined} onCerrar={onCerrar} />);
    fireEvent.click(screen.getByRole("button", { name: "preguntarle a Luis" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/erp/chat?channel=31"));
    expect(abrirDirecto).toHaveBeenCalledWith("t", 7);
    expect(onCerrar).toHaveBeenCalled();
  });

  it("si el directo no se pudo abrir, deja a la persona en el chat del equipo en vez de no hacer nada", async () => {
    abrirDirecto.mockRejectedValue(new Error("sin red"));
    const onChat = vi.fn();
    render(<AsistenteRapido token="t" estadoInicial={ESTADO} onChat={onChat} onCerrar={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "preguntarle a Luis" }));
    await waitFor(() => expect(onChat).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
  });
});
