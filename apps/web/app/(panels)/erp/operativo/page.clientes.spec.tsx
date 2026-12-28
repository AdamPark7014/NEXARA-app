import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { api, push, aviso, sesion } = vi.hoisted(() => ({
  sesion: { user: { id: 4, roleKey: "dir_operaciones" } },
  push: vi.fn(),
  aviso: { success: vi.fn(), error: vi.fn() },
  api: {
    resumenOperativo: vi.fn(),
    listarClientesFinales: vi.fn(),
    obtenerClienteFinal: vi.fn(),
    parecidosDeClienteFinal: vi.fn(),
    crearClienteFinal: vi.fn(),
    archivarClienteFinal: vi.fn(),
    crearActividadOperativa: vi.fn(),
    listarAsignables: vi.fn(),
  },
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "t", user: sesion.user }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/Toast", () => ({ toast: aviso }));
vi.mock("@/lib/operativo-api", async (real) => ({ ...(await real<typeof import("@/lib/operativo-api")>()), ...api }));

import OperativoPage from "./page";

const fila = (id: number, nombre: string, d = {}) => ({ id, nombre, contacto: null, telefono: null, correo: null, archivadoAt: null, updatedAt: "2026-12-20T00:00:00Z", ventas: 0, cotizaciones: 0, ultimo: null, ...d });
const ficha = (id: number, nombre: string, d = {}) => ({ ...fila(id, nombre), rfc: null, notas: null, createdAt: "2026-10-02T00:00:00Z", actividades: [], cotizaciones: [], documentos: [], ...d });
const MENDEZ = fila(2, "Consultorio Dra. Méndez", { contacto: "Martha", ventas: 1, ultimo: { que: "venta", fecha: "2026-12-12T18:00:00Z", estado: "Finalizada" } });
const ESTRELLA = fila(3, "Papelería La Estrella");
const VIEJO = fila(8, "Abarrotes Lupita", { archivadoAt: "2026-12-01T00:00:00Z" });

const abrir = (extra = "") => {
  window.history.replaceState(null, "", `/erp/operativo?area=comercial&vista=clientes${extra}`);
  render(<OperativoPage />);
};
const panel = () => screen.findByRole("complementary", { name: "El cliente elegido" });

beforeEach(() => {
  sesion.user = { id: 4, roleKey: "dir_operaciones" };
  Object.values(api).forEach((f) => f.mockReset());
  api.resumenOperativo.mockResolvedValue({ comercialAbiertas: 0, tareasAbiertas: 0, clientesFinales: 2, clientesArchivados: 1, prospectos: 0 });
  api.listarClientesFinales.mockImplementation(async (_t: string, f: { archivados?: boolean }) => (f?.archivados ? [VIEJO] : [MENDEZ, ESTRELLA]));
  api.obtenerClienteFinal.mockImplementation(async (_t: string, id: number) => {
    const f = [MENDEZ, ESTRELLA, VIEJO].find((c) => c.id === id)!;
    return ficha(id, f.nombre, { archivadoAt: f.archivadoAt });
  });
  api.listarAsignables.mockResolvedValue([{ id: 9, nombre: "Rubén" }]);
});
afterEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("Comercial › Clientes finales", () => {
  it("dice lo último con cada uno y abre al lado el que se toca", async () => {
    abrir();
    expect(await screen.findByText("Martha · última venta 12 dic")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /Papelería La Estrella/ }));
    expect(await within(await panel()).findByRole("heading", { name: "Papelería La Estrella" })).toBeInTheDocument();
  });

  it("un enlace a un cliente archivado lo encuentra entre los archivados", async () => {
    abrir("&cliente=8");
    expect(await within(await panel()).findByRole("heading", { name: "Abarrotes Lupita" })).toBeInTheDocument();
    expect(within(await panel()).getByRole("button", { name: "Reactivar" })).toBeEnabled();
  });

  it("si ya existe, avisa antes de duplicarlo y deja usar ese", async () => {
    api.parecidosDeClienteFinal.mockResolvedValue([{ id: 3, nombre: "Papelería La Estrella", contacto: null, archivado: false, porque: "Es el mismo nombre", seguro: true }]);
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Nuevo cliente final" }));
    const d = screen.getByRole("dialog");
    fireEvent.change(within(d).getByLabelText(/Nombre o razón/), { target: { value: "papeleria la estrella" } });
    fireEvent.click(within(d).getByRole("button", { name: "Guardar cliente" }));
    fireEvent.click(await within(d).findByRole("button", { name: "Usar Papelería La Estrella" }));
    expect(await within(await panel()).findByRole("heading", { name: "Papelería La Estrella" })).toBeInTheDocument();
    expect(api.crearClienteFinal).not.toHaveBeenCalled();
  });

  it("archivar se puede deshacer", async () => {
    abrir();
    fireEvent.click(await within(await panel()).findByRole("button", { name: "Archivar" }));
    await waitFor(() => expect(aviso.success).toHaveBeenCalled());
    expect(api.archivarClienteFinal).toHaveBeenLastCalledWith("t", 2, true);
    aviso.success.mock.calls[0][0].onUndo();
    await waitFor(() => expect(api.archivarClienteFinal).toHaveBeenLastCalledWith("t", 2, false));
  });

  it("nueva venta: ya trae al cliente y, si quien captura no lleva actividades, pide elegir a alguien", async () => {
    abrir();
    fireEvent.click(await within(await panel()).findByRole("button", { name: "Nueva venta" }));
    const d = screen.getByRole("dialog");
    fireEvent.change(within(d).getByLabelText(/Qué se vende/), { target: { value: "Monitor" } });
    expect(within(d).getByLabelText(/Cliente final/)).toHaveValue("2");
    expect(await within(d).findByText("Falta: elige quién la lleva")).toBeInTheDocument();
    fireEvent.change(within(d).getByLabelText(/Quién la lleva/), { target: { value: "9" } });
    api.crearActividadOperativa.mockResolvedValue({ id: 1, folio: "AN-1" });
    fireEvent.click(within(d).getByRole("button", { name: "Crear venta" }));
    await waitFor(() => expect(api.crearActividadOperativa).toHaveBeenCalledWith("t", expect.objectContaining({ clienteFinalId: 2, responsableId: 9 })));
  });

  it("nueva venta de quien solo agrega lo suyo (Adam, 28-12-2026): no pregunta quién la lleva y queda a su nombre", async () => {
    sesion.user = { id: 4, roleKey: "coord_admin" };
    abrir();
    fireEvent.click(await within(await panel()).findByRole("button", { name: "Nueva venta" }));
    const d = screen.getByRole("dialog");
    fireEvent.change(within(d).getByLabelText(/Qué se vende/), { target: { value: "Monitor" } });
    expect(within(d).queryByLabelText(/Quién la lleva/)).toBeNull();
    api.crearActividadOperativa.mockResolvedValue({ id: 1, folio: "AN-1" });
    fireEvent.click(within(d).getByRole("button", { name: "Crear venta" }));
    await waitFor(() => expect(api.crearActividadOperativa).toHaveBeenCalledWith("t", expect.objectContaining({ responsableId: 4 })));
    expect(api.listarAsignables).not.toHaveBeenCalled();
  });
});
