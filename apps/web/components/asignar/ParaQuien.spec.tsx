import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ParaQue, { DESTINO_VACIO } from "./ParaQue";
import { CampoActividad, CampoPersona, useParaQuien } from "./ParaQuien";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";

const api = vi.hoisted(() => ({ fetchOpcionesAsignar: vi.fn(), fetchActividadesDe: vi.fn() }));
vi.mock("@/lib/asignaciones-api", () => api);

const GENTE = { puede: {}, personas: [{ id: 3, nombre: "Persona Uno", puesto: null }, { id: 4, nombre: "Persona Dos", puesto: null }] };

function Hoja() {
  const q = useParaQuien();
  return (
    <>
      <CampoPersona q={q} />
      <CampoActividad q={q} />
    </>
  );
}

function Destino({ pedir }: { pedir: () => Promise<Array<{ id: number; nombre: string }>> }) {
  const servicios = useListaDeApoyo("x", pedir, "los clientes de servicio");
  const proyectos = useListaDeApoyo<{ id: number; title: string }>("x", async () => [], "los proyectos");
  return <ParaQue valor={{ ...DESTINO_VACIO, destino: "SERVICIO" }} onChange={() => undefined} proyectos={proyectos} servicios={servicios} />;
}

describe("asignar: una lista que no cargó no es una lista vacía", () => {
  beforeEach(() => vi.resetAllMocks());

  it("avisa que las personas no cargaron y las trae al reintentar", async () => {
    api.fetchOpcionesAsignar.mockRejectedValueOnce(new Error("Failed to fetch")).mockResolvedValue(GENTE);
    const user = userEvent.setup();
    render(<Hoja />);
    expect(await screen.findByText("No se pudieron cargar las personas")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("option", { name: "Persona Uno" })).toBeInTheDocument();
    expect(screen.queryByText("No se pudieron cargar las personas")).toBeNull();
  });

  it("si fallan las actividades no dice que no tiene, ni enseña las de la persona anterior", async () => {
    api.fetchOpcionesAsignar.mockResolvedValue(GENTE);
    api.fetchActividadesDe.mockImplementation((id: number) =>
      id === 3 ? Promise.resolve([{ id: 90, folio: "A-90", titulo: "Cablear rack", fecha: null, de: null }]) : Promise.reject(new Error("Failed to fetch")),
    );
    const user = userEvent.setup();
    render(<Hoja />);
    await screen.findByRole("option", { name: "Persona Uno" });
    await user.selectOptions(screen.getByLabelText(/^A quién/), "3");
    await screen.findByRole("option", { name: /Cablear rack/ });
    await user.selectOptions(screen.getByLabelText(/^A quién/), "4");
    expect(await screen.findByText("No se pudieron cargar las actividades")).toBeInTheDocument();
    expect(screen.queryByText("No tiene actividades abiertas.")).toBeNull();
    expect(screen.queryByRole("option", { name: /Cablear rack/ })).toBeNull();
  });

  it("«Para qué» no dice que aún no hay clientes si la lista falló", async () => {
    render(<Destino pedir={() => Promise.reject(new Error("Failed to fetch"))} />);
    expect(await screen.findByText("No se pudieron cargar los clientes de servicio")).toBeInTheDocument();
    expect(screen.queryByText(/Aún no hay clientes/)).toBeNull();
  });
});
