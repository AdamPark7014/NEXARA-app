import React from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ConfirmDialog from "./ConfirmDialog";
import Modal from "./Modal";

describe("los diálogos salen de la página", () => {
  let marco: HTMLElement | null = null;
  afterEach(() => marco?.remove());

  it("dentro de la plataforma van al marco, no dentro de <main>: ahí la barra de abajo tapaba «Guardar»", () => {
    marco = document.createElement("div");
    marco.className = "nx-app-shell";
    const main = marco.appendChild(document.createElement("main"));
    document.body.append(marco);
    render(
      <>
        <Modal open onClose={vi.fn()} title="Nueva reunión" footer={<button type="button">Convocar</button>}>
          <p>Contenido</p>
        </Modal>
        <ConfirmDialog
          state={{ title: "Cancelar la reunión", message: "Les llega el aviso.", confirmLabel: "Cancelar la reunión", cancelLabel: "No, dejarla", fn: vi.fn() }}
          onClose={vi.fn()}
        />
      </>,
      { container: main },
    );
    for (const d of [screen.getByRole("dialog"), screen.getByRole("alertdialog")]) {
      expect(marco.contains(d)).toBe(true);
      expect(main.contains(d)).toBe(false);
    }
    expect(screen.getByRole("button", { name: "No, dejarla" })).toBeTruthy();
  });

  it("fuera del marco se queda donde está", () => {
    const { container } = render(
      <Modal open onClose={vi.fn()} title="Aviso">
        <p>Contenido</p>
      </Modal>,
    );
    expect(container.contains(screen.getByRole("dialog"))).toBe(true);
  });
});
