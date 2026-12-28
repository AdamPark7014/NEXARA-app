import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import FichaPersonaProvider from "./FichaPersona";
import { PersonaTocable } from "./PersonaTocable";

const push = vi.fn();
const erpFetch = vi.fn();
const abrirDirecto = vi.fn();
let usuario: Record<string, unknown> = {};
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/erp/proyectos" }));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: usuario }) }));
vi.mock("@/components/llamadas/LlamadasProvider", () => ({ useLlamadas: () => null }));
vi.mock("@/lib/asistente-chat-api", () => ({ abrirDirecto: (...a: unknown[]) => abrirDirecto(...a) }));
vi.mock("@/lib/erp-api", async (original) => ({ ...(await original<object>()), erpFetch: (...a: unknown[]) => erpFetch(...a) }));

const arbol = [{ id: 1, nombre: "Dirección", managerId: null, children: [{ id: 7, nombre: "Ana Ruiz", managerId: 1, puesto: "Técnica", children: [] }] }];
const pintar = (enFila = vi.fn()) =>
  render(
    <FichaPersonaProvider>
      <div onClick={enFila}>
        <PersonaTocable id={7} nombre="Ana Ruiz">
          Ana Ruiz
        </PersonaTocable>
      </div>
    </FichaPersonaProvider>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Ficha de persona", () => {
  it("se abre al tocar a la persona, sin abrir también la fila, y enseña puesto y jefe", async () => {
    usuario = { id: 3, token: "t", roleKey: "ing_campo", email: "t@x.mx" };
    erpFetch.mockResolvedValue(arbol);
    const enFila = vi.fn();
    pintar(enFila);
    fireEvent.click(screen.getByRole("button", { name: "Ver la ficha de Ana Ruiz" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(await screen.findByText("Técnica")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dirección" })).toBeTruthy();
    expect(enFila).not.toHaveBeenCalled();
    expect(screen.queryByText("Su expediente")).toBeNull();
  });

  it("«Escribirle» abre su conversación", async () => {
    usuario = { id: 3, token: "t", roleKey: "ing_campo", email: "t@x.mx" };
    erpFetch.mockResolvedValue(arbol);
    abrirDirecto.mockResolvedValue({ id: 88 });
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Ver la ficha de Ana Ruiz" }));
    fireEvent.click(screen.getByRole("button", { name: /Escribirle/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/erp/chat?channel=88"));
    expect(abrirDirecto).toHaveBeenCalledWith("t", 7);
  });

  it("sin organigrama la ficha sirve igual", async () => {
    usuario = { id: 3, token: "t", roleKey: "ing_campo", email: "t@x.mx" };
    erpFetch.mockRejectedValue(new Error("sin red"));
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Ver la ficha de Ana Ruiz" }));
    await waitFor(() => expect(screen.queryByText("Cargando sus datos…")).toBeNull());
    expect(screen.getByRole("button", { name: /Escribirle/ })).toBeTruthy();
  });

  it("para un cliente la persona no es tocable", () => {
    usuario = { id: 9, token: "t", roleKey: "cliente", email: "c@x.mx" };
    pintar();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Ana Ruiz")).toBeTruthy();
  });
});
