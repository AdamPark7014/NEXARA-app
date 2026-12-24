import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const setInvitadosExternos = vi.fn();
vi.mock("@/lib/meetings-api", () => ({ setInvitadosExternos: (...a: unknown[]) => setInvitadosExternos(...a) }));

import InvitadosExternos from "./InvitadosExternos";

describe("invitados de fuera en una reunión", () => {
  it("agrega a Arturo de ARTA Producciones y guarda la lista completa", async () => {
    const guardada = [{ nombre: "Arturo Pérez", empresa: "ARTA Producciones", puesto: null, correo: null }];
    setInvitadosExternos.mockResolvedValue(guardada);
    const onCambio = vi.fn();
    render(<InvitadosExternos token="jwt" meetingId={9} invitados={[]} onCambio={onCambio} />);

    await userEvent.click(screen.getByRole("button", { name: "Agregar invitado" }));
    await userEvent.type(screen.getByLabelText("Nombre"), "Arturo Pérez");
    await userEvent.type(screen.getByLabelText(/^Empresa/), "ARTA Producciones");
    await userEvent.click(screen.getByRole("button", { name: /^Agregar$/ }));

    expect(setInvitadosExternos).toHaveBeenCalledWith("jwt", 9, guardada);
    expect(onCambio).toHaveBeenCalledWith(guardada);
  });

  it("quita a un invitado", async () => {
    setInvitadosExternos.mockResolvedValue([]);
    const onCambio = vi.fn();
    render(
      <InvitadosExternos
        token="jwt"
        meetingId={9}
        invitados={[{ nombre: "Lucía", empresa: "IPADE", puesto: null, correo: null }]}
        onCambio={onCambio}
      />,
    );
    expect(screen.getByText("IPADE")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Quitar a Lucía" }));
    expect(setInvitadosExternos).toHaveBeenLastCalledWith("jwt", 9, []);
  });
});
