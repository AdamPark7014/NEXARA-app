import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MandarA from "./MandarA";

const api = vi.hoisted(() => ({ mandar: vi.fn() }));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "jwt" }) }));
vi.mock("@/lib/documentos-api", () => ({
  opcionesDocumento: async () => ({
    proyectos: [
      { id: 1, titulo: "Colegio Montebello", cliente: null, terminado: false },
      { id: 2, titulo: "Red de datos", cliente: "Clínica Santa Elena", terminado: false },
    ],
    clientesFinales: [
      { id: 7, nombre: "Colegio  Montebéllo" },
      { id: 8, nombre: "Hotel Sol" },
      { id: 9, nombre: "Hotel Sol" },
    ],
  }),
  opcionesServicio: async () => null,
}));
vi.mock("@/lib/cotizacion-destino-api", async (real) => ({ ...(await real<object>()), mandarCotizacion: api.mandar }));

const abrir = (cliente: string, inicial = "OPERATIVO") =>
  render(<MandarA id={5} folio="COT-5" inicial={inicial} cliente={[null, cliente]} onCerrar={() => undefined} onMandada={() => undefined} />);

describe("Mandar a…", () => {
  beforeEach(() => api.mandar.mockReset().mockResolvedValue({}));

  it("el cliente que ya trae la cotización va elegido", async () => {
    abrir("colegio montebello");
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue("7"));
    await userEvent.click(screen.getByRole("button", { name: "Mandar" }));
    expect(api.mandar).toHaveBeenCalledWith("jwt", 5, expect.objectContaining({ destino: "OPERATIVO", clienteFinalId: 7 }));
  });

  it("si su cliente no está dado de alta, va elegido y se da de alta al mandarla", async () => {
    abrir("Plaza Norte");
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveDisplayValue("Plaza Norte (nuevo)"));
    await userEvent.click(screen.getByRole("button", { name: "Mandar" }));
    expect(api.mandar).toHaveBeenCalledWith("jwt", 5, expect.objectContaining({ destino: "OPERATIVO", clienteFinalId: null, suCliente: true }));
  });

  it("si ya es cliente de un proyecto no dice nuevo ni va elegido, pero se puede elegir", async () => {
    abrir("clinica santa elena");
    await userEvent.selectOptions(await screen.findByRole("combobox"), await screen.findByRole("option", { name: "clinica santa elena" }));
    await userEvent.click(screen.getByRole("button", { name: "Mandar" }));
    expect(api.mandar).toHaveBeenCalledWith("jwt", 5, expect.objectContaining({ suCliente: true }));
    expect(screen.queryByRole("option", { name: /nuevo/ })).toBeNull();
  });

  it("con dos del mismo nombre o un proyecto, se pregunta", async () => {
    abrir("Hotel Sol");
    await screen.findByRole("option", { name: "Elige cliente final" });
    expect(screen.getByRole("button", { name: "Mandar" })).toBeDisabled();
  });

  it("el proyecto siempre se elige", async () => {
    abrir("Colegio Montebello", "PROYECTO");
    await screen.findByRole("option", { name: "Colegio Montebello" });
    expect(screen.getByRole("button", { name: "Mandar" })).toBeDisabled();
  });
});
