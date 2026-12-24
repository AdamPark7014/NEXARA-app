import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ToolRequestForm from "./ToolRequestForm";

/**
 * «Herramientas: el personal pide con propósito (proyecto, servicio)» (Adam, lista del 14-12-2026, punto 10.5).
 * El formulario no deja enviar sin decir para qué es, y manda la liga de su destino.
 */

const useUser = vi.hoisted(() => vi.fn());
vi.mock("./UserContext", () => ({ useUser }));
vi.mock("@/lib/realtime-socket", () => ({
  createRealtimeSocket: () => ({ on: vi.fn(), disconnect: vi.fn() }),
}));

const HERRAMIENTA = {
  id: 42,
  toolName: "Ponchadora RJ45",
  model: "PRO-2",
  serialNumber: "SN-42",
  status: "AVAILABLE",
  panoramicPhotoUrl: "/uploads/tools/a.jpg",
  serialPhotoUrl: "/uploads/tools/b.jpg",
};

function json(cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), { status: 200 });
}

let enviados: Array<Record<string, unknown>>;
let encontradas: unknown[];

beforeEach(() => {
  enviados = [];
  encontradas = [HERRAMIENTA];
  useUser.mockReturnValue({ user: { id: 3, token: "jwt-3" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const ruta = String(url);
      if (ruta.includes("tool-requests/inventory/search")) return json(encontradas);
      if (ruta.includes("tool-requests/mis-actividades")) return json([]);
      if (ruta.includes("tool-requests/destinos")) {
        return json({
          destinos: [],
          proyectos: [{ id: 9, title: "IPADE · Renovación CCTV" }],
          servicios: [{ id: 4, nombre: "TASK US" }],
        });
      }
      if (init?.method === "POST") {
        enviados.push(JSON.parse(String(init.body)));
        return json({ id: 1 });
      }
      return json({});
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function llenarLoDemas(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByPlaceholderText("Busca por nombre, modelo o serie"), "ponch");
  await user.click(await screen.findByRole("button", { name: /Ponchadora RJ45/ }));
  await user.type(screen.getByPlaceholderText("Describe el motivo…"), "Alta de cámaras en sitio");
  await user.type(screen.getByLabelText(/^Inicio/), "2026-12-20");
  await user.type(screen.getByLabelText(/^Devolución esperada/), "2026-12-22");
}

describe("pedir herramienta con propósito", () => {
  it("sin decir para qué es no envía y lo marca en su campo", async () => {
    const user = userEvent.setup();
    render(<ToolRequestForm />);
    await llenarLoDemas(user);

    await user.click(screen.getByRole("button", { name: "Solicitar herramienta" }));

    expect(await screen.findByText("Elige para qué es: proyecto, servicio u operativo")).toBeInTheDocument();
    expect(enviados).toHaveLength(0);
  });

  it("para un proyecto pide cuál y lo manda con su liga", async () => {
    const user = userEvent.setup();
    render(<ToolRequestForm />);
    await llenarLoDemas(user);

    await user.selectOptions(screen.getByLabelText(/Para qué es/), "PROYECTO");
    await user.click(screen.getByRole("button", { name: "Solicitar herramienta" }));
    // El mismo texto es la opción vacía del selector: aquí se busca el aviso del campo.
    expect(await screen.findByText("Elige el proyecto", { selector: ":not(option)" })).toBeInTheDocument();
    expect(enviados).toHaveLength(0);

    await user.selectOptions(screen.getByLabelText(/^Proyecto/), "9");
    await user.click(screen.getByRole("button", { name: "Solicitar herramienta" }));

    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({
      inventoryItemId: 42,
      destino: "PROYECTO",
      proyectoId: 9,
      servicioClienteId: null,
    });
  });

  it("operativo no pide más y se envía sin liga", async () => {
    const user = userEvent.setup();
    render(<ToolRequestForm />);
    await llenarLoDemas(user);

    await user.selectOptions(screen.getByLabelText(/Para qué es/), "OPERATIVO");
    expect(screen.queryByLabelText(/^Proyecto/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Cliente de servicio/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Solicitar herramienta" }));

    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({ destino: "OPERATIVO", proyectoId: null, servicioClienteId: null });
  });
});

describe("buscar la herramienta que se va a pedir", () => {
  it("la que ya pidió alguien más se ve, pero no se puede elegir", async () => {
    encontradas = [{ ...HERRAMIENTA, yaPedida: true }];
    const user = userEvent.setup();
    render(<ToolRequestForm />);
    await user.type(screen.getByPlaceholderText("Busca por nombre, modelo o serie"), "ponch");
    const opcion = await screen.findByRole("button", { name: /Ponchadora RJ45/ });
    expect(opcion).toBeDisabled();
    expect(opcion).toHaveTextContent("Ya la pidieron");
  });

  it("si nada coincide lo dice, en vez de quedarse en blanco", async () => {
    encontradas = [];
    const user = userEvent.setup();
    render(<ToolRequestForm />);
    await user.type(screen.getByPlaceholderText("Busca por nombre, modelo o serie"), "grúa");
    expect(await screen.findByText(/No hay ninguna disponible con «grúa»/)).toBeInTheDocument();
  });
});
