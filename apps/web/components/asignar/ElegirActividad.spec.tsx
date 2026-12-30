import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ElegirActividad, { type ActividadElegida } from "./ElegirActividad";

const api = vi.hoisted(() => ({ buscarActividades: vi.fn(), fetchOpcionesAsignar: vi.fn() }));
const almacen = vi.hoisted(() => ({ listarMisActividadesParaHerramienta: vi.fn() }));
const equipo = vi.hoisted(() => ({ createPeerRequest: vi.fn() }));
vi.mock("@/lib/asignaciones-api", () => api);
vi.mock("@/lib/peer-requests-api", () => equipo);
vi.mock("@/lib/almacen-api", () => almacen);

const ACT = { id: 90, folio: "AN-90", titulo: "Montar cámaras", fecha: null, de: "Torre Sur", proyectoId: 3, responsable: "Pablo Nieto" };

function Hoja({ proponer = false }: { proponer?: boolean }) {
  const [elegidas, setElegidas] = useState<ActividadElegida[]>([]);
  return <ElegirActividad token="t" proponer={proponer} elegidas={elegidas} onChange={setElegidas} />;
}

/** Adam, 28-12-2026: todo viático y vehículo va ligado a una actividad; si no está, se le pide al superior. */
describe("Elegir la actividad de un gasto", () => {
  beforeEach(() => vi.resetAllMocks());

  it("busca en la API y enseña lo que sirve para reconocerla", async () => {
    api.buscarActividades.mockResolvedValue([ACT]);
    const user = userEvent.setup();
    render(<Hoja />);
    await user.type(screen.getByLabelText("Buscar actividades"), "torre");
    await waitFor(() => expect(api.buscarActividades).toHaveBeenLastCalledWith("torre", false));
    await user.click(await screen.findByRole("button", { name: /Montar cámaras.*Torre Sur · Pablo Nieto · AN-90/ }));
    expect(screen.getByRole("button", { name: "Quitar Montar cámaras" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Buscar actividades")).toBeNull();
  });

  it("propone la única que trae corriendo, y con dos no adivina", async () => {
    api.buscarActividades.mockResolvedValue([ACT]);
    const mia = { id: 7, anNumber: "AN-7", titulo: "Configurar el grabador", enCurso: true };
    almacen.listarMisActividadesParaHerramienta.mockResolvedValue([mia, { ...mia, id: 8, enCurso: false }]);
    const { unmount } = render(<Hoja proponer />);
    expect(await screen.findByRole("button", { name: "Quitar Configurar el grabador" })).toBeInTheDocument();
    unmount();
    almacen.listarMisActividadesParaHerramienta.mockResolvedValue([mia, { ...mia, id: 8 }]);
    render(<Hoja proponer />);
    await screen.findByRole("button", { name: /Montar cámaras/ });
    expect(screen.queryByRole("button", { name: /^Quitar/ })).toBeNull();
  });

  it("sin ninguna corriendo, propone la que sugiere el servidor", async () => {
    api.buscarActividades.mockResolvedValue([ACT]);
    const mia = { id: 7, anNumber: "AN-7", titulo: "Configurar el grabador", enCurso: false };
    almacen.listarMisActividadesParaHerramienta.mockResolvedValue([{ ...mia, id: 8, titulo: "Otra" }, { ...mia, sugerida: true }]);
    render(<Hoja proponer />);
    expect(await screen.findByRole("button", { name: "Quitar Configurar el grabador" })).toBeInTheDocument();
  });

  it("si no está, la solicita a quien la crea", async () => {
    api.buscarActividades.mockResolvedValue([]);
    api.fetchOpcionesAsignar.mockResolvedValue({ puede: {}, personas: [], solicitarA: { id: 8, nombre: "David Ruiz" } });
    equipo.createPeerRequest.mockResolvedValue({});
    const user = userEvent.setup();
    render(<Hoja />);
    await user.click(await screen.findByRole("button", { name: "¿No está? Solicítala" }));
    await user.type(screen.getByLabelText(/^Qué trabajo es/), "Visita a Plaza Norte");
    await user.click(await screen.findByRole("button", { name: "Solicitar a David Ruiz" }));
    expect(equipo.createPeerRequest).toHaveBeenCalledWith("t", expect.objectContaining({ toUserId: 8, title: "Crear actividad: Visita a Plaza Norte" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Se la pedimos a David Ruiz");
  });

  it("si la lista falla lo dice y deja reintentar", async () => {
    api.buscarActividades.mockRejectedValueOnce(new Error("Failed to fetch")).mockResolvedValue([ACT]);
    const user = userEvent.setup();
    render(<Hoja />);
    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("button", { name: /Montar cámaras/ })).toBeInTheDocument();
  });
});
