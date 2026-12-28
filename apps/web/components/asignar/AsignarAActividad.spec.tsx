import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AsignarAActividad, { admiteRecursos } from "./AsignarAActividad";

/** Desde una actividad se asigna solo lo que la API permite, con la persona y el trabajo ya puestos. */
const actividad = { id: 7, folio: "AN-0007", titulo: "Montar cámaras", fecha: null, responsableId: 25 };
let puede: Record<string, boolean>;
let asignado: unknown[];
let enviados: Array<{ ruta: string; cuerpo: Record<string, unknown> }>;

beforeEach(() => {
  puede = { vehiculo: true, viatico: true, herramienta: true, material: true };
  enviados = [];
  asignado = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const ruta = String(url);
      const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
      if (init?.method === "POST") {
        enviados.push({ ruta, cuerpo: JSON.parse(String(init.body)) });
        return json({ creados: 1, montoTotal: 300, viaticos: [{ id: 9, estatus: "Aprobado" }] });
      }
      const personas = [{ id: 25, nombre: "Pablo Nieto", puesto: "Campo", avatarUrl: null }];
      if (ruta.includes("asignaciones/opciones")) return json({ puede, personas });
      if (ruta.endsWith("asignaciones/actividades/7/recursos")) return json(asignado);
      if (ruta.includes("users/assignable")) return json(personas);
      return json([]);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const abrir = (estatus = "Pendiente") => render(<AsignarAActividad token="t" miId={1} estatus={estatus} actividad={actividad} />);

describe("Asignar a esta actividad", () => {
  it("ofrece solo lo que se puede asignar", async () => {
    puede = { vehiculo: true, viatico: true, herramienta: false, material: false };
    abrir();
    expect(await screen.findByRole("button", { name: "Asignar vehículo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Asignar viático" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Asignar herramienta" })).toBeNull();
  });

  it("a quien no asigna nada, o con la actividad cerrada, no le pinta nada", async () => {
    puede = {};
    const { container } = abrir();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    expect(admiteRecursos("En proceso")).toBe(true);
    for (const e of ["Cancelada", "No cumplida", "Finalizada", "Por validar"]) expect(admiteRecursos(e)).toBe(false);
  });

  it("dice lo que ya tiene, también con la actividad cerrada", async () => {
    asignado = [{ tipo: "viatico", id: 9, titulo: "Comida en sitio", detalle: "Pablo Nieto · $300.00", estado: "Por depositar", tono: "info" }];
    abrir("Finalizada");
    expect(await screen.findByRole("link", { name: "Comida en sitio" })).toHaveAttribute("href", "/erp/finance/viatics?id=9");
    expect(screen.getByText("Por depositar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Asignar viático" })).toBeNull();
  });

  it("el viático sale con la persona y la actividad, sin preguntar a qué se carga", async () => {
    const user = userEvent.setup();
    abrir();
    await user.click(await screen.findByRole("button", { name: "Asignar viático" }));
    await user.type(await screen.findByLabelText(/^Monto por persona/, undefined, { timeout: 8000 }), "300");
    expect(screen.queryByText("A qué se carga")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Confirmar/ }));
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0].ruta).toContain("viatics/assign/lote");
    expect(enviados[0].cuerpo).toMatchObject({ usuarioIds: [25], actividadIds: [7], montoPorPersona: 300 });
    expect(enviados[0].cuerpo.destino).toBeUndefined();
  }, 15_000);
});
