import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Cajon from "./Cajon";
import Capa from "./Capa";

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
});
