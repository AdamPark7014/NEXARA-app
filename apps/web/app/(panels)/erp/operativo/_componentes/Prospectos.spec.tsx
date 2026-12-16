import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok-sesion" }) }));
const ir = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: ir }) }));
const aviso = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/Toast", () => ({ toast: aviso }));
const mandarProspecto = vi.hoisted(() => vi.fn());
vi.mock("@/lib/operativo-api", async (original) => ({ ...(await original<typeof import("@/lib/operativo-api")>()), mandarProspecto }));

import type { ProspectoFila } from "@/lib/operativo-api";
import ListaProspectos from "./Prospectos";

const ANA: ProspectoFila = {
  id: 5,
  nombre: "Ana Ruiz",
  empresa: "TaskUs",
  correo: "ana@taskus.com",
  telefono: "2221234567",
  origen: "contacto-page",
  estado: "NEW",
  mensaje: "Dos cámaras del piso 3 no dan imagen. ¿Pueden venir mañana?",
  creado: "2026-12-15T18:00:00.000Z",
  tomadoPor: null,
  yaEsCliente: [{ vertiente: "servicio", id: 7, nombre: "TaskUs", por: "nombre" }],
};
const RAUL: ProspectoFila = { ...ANA, id: 6, nombre: "Raúl Méndez", empresa: "Ferretería El Clavo", correo: "raul@elclavo.mx", mensaje: "Quiero cotizar 8 cámaras.", yaEsCliente: [] };
const TODO = { proyecto: true, servicio: true };

beforeEach(() => {
  mandarProspecto.mockResolvedValue({ destino: "servicio", id: 41, folio: "TUS-0012", ruta: "/erp/servicios/tickets/41" });
});
afterEach(() => vi.clearAllMocks());

describe("Prospectos en Operativo", () => {
  it("a quien ya es cliente lo marca y ofrece mandarlo directo", () => {
    render(<ListaProspectos filas={[ANA, RAUL]} puedes={TODO} onMandado={vi.fn()} />);
    const fila = screen.getByText("Ana Ruiz · TaskUs").closest("li") as HTMLElement;
    expect(within(fila).getByText("Ya es cliente")).toBeTruthy();
    expect(within(fila).getByText(/mismo nombre/)).toBeTruthy();
    expect(within(fila).getByRole("button", { name: "Mandar a servicio de TaskUs" })).toBeTruthy();
  });

  it("a quien no conocemos lo deja como cliente nuevo, sin botón de mandar", () => {
    render(<ListaProspectos filas={[RAUL]} puedes={TODO} onMandado={vi.fn()} />);
    expect(screen.getByText("Cliente nuevo")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Mandar a/ })).toBeNull();
  });

  it("un cliente de proyecto se manda a proyecto", () => {
    const ivan = { ...ANA, yaEsCliente: [{ vertiente: "proyecto" as const, id: 1, nombre: "IPADE", por: "correo" as const }] };
    render(<ListaProspectos filas={[ivan]} puedes={TODO} onMandado={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Mandar a proyecto de IPADE" })).toBeTruthy();
  });

  it("si no te toca mandarlo, te dice a quién pedírselo en vez de un botón que falla", () => {
    render(<ListaProspectos filas={[ANA]} puedes={{ proyecto: false, servicio: false }} onMandado={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Mandar a/ })).toBeNull();
    expect(screen.getByText("Pide a tu jefe mandarlo a servicio de TaskUs.")).toBeTruthy();
  });

  it("al mandarlo propone el título, levanta el ticket y te lleva a él", async () => {
    const onMandado = vi.fn();
    render(<ListaProspectos filas={[ANA]} puedes={TODO} onMandado={onMandado} />);
    fireEvent.click(screen.getByRole("button", { name: "Mandar a servicio de TaskUs" }));

    const campo = (await screen.findByLabelText(/Qué pide/)) as HTMLInputElement;
    expect(campo.value).toBe("Dos cámaras del piso 3 no dan imagen");
    fireEvent.change(campo, { target: { value: "Dos cámaras sin imagen en piso 3" } });
    fireEvent.click(screen.getByRole("button", { name: "Levantar ticket" }));

    await waitFor(() => expect(mandarProspecto).toHaveBeenCalledWith("tok-sesion", 5, { destino: "servicio", clienteId: 7, titulo: "Dos cámaras sin imagen en piso 3" }));
    await waitFor(() => expect(ir).toHaveBeenCalledWith("/erp/servicios/tickets/41"));
    expect(onMandado).toHaveBeenCalled();
    expect(aviso.success).toHaveBeenCalledWith("Ticket TUS-0012 levantado para TaskUs.");
  });

  it("para proyecto pide el nombre del proyecto y no deja mandar sin él", async () => {
    const ivan = { ...ANA, mensaje: "", yaEsCliente: [{ vertiente: "proyecto" as const, id: 1, nombre: "IPADE", por: "correo" as const }] };
    render(<ListaProspectos filas={[ivan]} puedes={TODO} onMandado={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Mandar a proyecto de IPADE" }));
    await screen.findByLabelText(/Nombre del proyecto/);
    expect((screen.getByRole("button", { name: "Abrir proyecto" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Falta: escribe el nombre del proyecto")).toBeTruthy();
  });

  it("si el servidor lo rechaza, enseña su mensaje y no se va a ningún lado", async () => {
    mandarProspecto.mockRejectedValue(new Error("Ese prospecto ya se atendió."));
    render(<ListaProspectos filas={[ANA]} puedes={TODO} onMandado={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Mandar a servicio de TaskUs" }));
    await screen.findByLabelText(/Qué pide/);
    fireEvent.click(screen.getByRole("button", { name: "Levantar ticket" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Ese prospecto ya se atendió.");
    expect(ir).not.toHaveBeenCalled();
  });
});
