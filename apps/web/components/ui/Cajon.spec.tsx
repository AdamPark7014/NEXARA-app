import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Cajon from "./Cajon";
import Capa from "./Capa";
import ConfirmDialog from "./ConfirmDialog";

function Pagina({ uno, dos, aviso }: { uno?: boolean; dos?: boolean; aviso?: boolean }) {
  return (
    <div className="nx-app-shell">
      <main data-testid="pagina">
        <button>Abrir</button>
        {uno ? <Cajon titulo="Uno" onCerrar={vi.fn()}>uno</Cajon> : null}
        {dos ? <Cajon titulo="Dos" onCerrar={vi.fn()}>dos</Cajon> : null}
        {aviso ? <Capa><div data-testid="aviso">¿Seguro?</div></Capa> : null}
      </main>
      <aside data-testid="menu" inert />
      <div data-testid="avisos" role="status" />
    </div>
  );
}

const BORRAR = { title: "¿Borrar?", message: "No se puede deshacer.", danger: true, fn: vi.fn() };

const inerte = (id: string) => screen.getByTestId(id).closest("[inert]") !== null;

describe("Cajon: la página de atrás", () => {
  it("se apaga al abrir y se enciende al cerrar, y el foco vuelve a quien lo abrió", () => {
    const { rerender } = render(<Pagina />);
    screen.getByRole("button", { name: "Abrir" }).focus();
    rerender(<Pagina uno />);
    expect(inerte("pagina")).toBe(true);
    expect(screen.getByRole("dialog").closest("[inert]")).toBeNull();
    expect(inerte("avisos")).toBe(false);
    rerender(<Pagina />);
    expect(inerte("pagina")).toBe(false);
    expect(screen.getByRole("button", { name: "Abrir" })).toHaveFocus();
    // Lo que ya venía apagado se queda como estaba.
    expect(inerte("menu")).toBe(true);
  });

  it("con un campo que toma el foco al abrir, se escribe ahí y al cerrar vuelve a quien lo abrió", () => {
    const pantalla = (abierto: boolean) => (
      <div className="nx-app-shell">
        <button type="button">Abrir</button>
        {abierto ? (
          <Cajon titulo="Nuevo" onCerrar={vi.fn()}>
            <input aria-label="Nombre" autoFocus />
          </Cajon>
        ) : null}
      </div>
    );
    const { rerender } = render(pantalla(false));
    screen.getByRole("button", { name: "Abrir" }).focus();
    rerender(pantalla(true));
    expect(screen.getByLabelText("Nombre")).toHaveFocus();
    rerender(pantalla(false));
    expect(screen.getByRole("button", { name: "Abrir" })).toHaveFocus();
  });

  it("con dos cajones sigue apagada hasta cerrar el último", () => {
    const { rerender } = render(<Pagina uno />);
    rerender(<Pagina uno dos />);
    rerender(<Pagina dos />);
    expect(inerte("pagina")).toBe(true);
    rerender(<Pagina />);
    expect(inerte("pagina")).toBe(false);
  });

  it("una ventana que se abre encima se puede usar", () => {
    const { rerender } = render(<Pagina uno />);
    rerender(<Pagina uno aviso />);
    expect(inerte("pagina")).toBe(true);
    expect(inerte("aviso")).toBe(false);
  });

  it("una confirmación abierta desde el cajón queda encima, y Esc cierra solo la confirmación", () => {
    const cerrarCajon = vi.fn();
    const cerrarAviso = vi.fn();
    const pantalla = (abierto: boolean) => (
      <div className="nx-app-shell">
        <Cajon titulo="Texto" onCerrar={cerrarCajon}>
          <ConfirmDialog state={abierto ? BORRAR : null} onClose={cerrarAviso} />
        </Cajon>
      </div>
    );
    const { rerender } = render(pantalla(false));
    rerender(pantalla(true));
    const aviso = screen.getByRole("alertdialog");
    const cajon = screen.getByRole("dialog");
    // El marco aísla sus capas: adentro quedaría detrás del cajón.
    expect(aviso.closest(".nx-app-shell")).toBeNull();
    expect(aviso.closest("[inert]")).toBeNull();
    expect(cajon.compareDocumentPosition(aviso) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(cerrarAviso).toHaveBeenCalledTimes(1);
    expect(cerrarCajon).not.toHaveBeenCalled();
  });
});
