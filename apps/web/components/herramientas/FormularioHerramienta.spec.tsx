import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FormularioHerramienta from "./FormularioHerramienta";

/** Pedir y asignar son el mismo formulario: asignar solo agrega a quién y deja llevar varias. */
const pieza = (id: number, toolName: string, extra = {}) => ({ id, toolName, model: "PRO-2", serialNumber: `SN-${id}`, status: "AVAILABLE", panoramicPhotoUrl: "/a.jpg", serialPhotoUrl: "/b.jpg", ...extra });

let enviados: Array<{ ruta: string; cuerpo: Record<string, unknown> }>;
let encontradas: unknown[];
let mias: unknown[];

beforeEach(() => {
  enviados = [];
  encontradas = [pieza(42, "Ponchadora RJ45"), pieza(43, "Probador de red")];
  mias = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const ruta = String(url);
      const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
      if (init?.method === "POST") {
        enviados.push({ ruta, cuerpo: JSON.parse(String(init.body)) });
        return json({ ids: [1, 2], persona: "Pablo Nieto", pickupCode: "ABC123" });
      }
      if (ruta.includes("inventory/search")) return json(encontradas);
      if (ruta.includes("mis-actividades")) return json(mias);
      if (ruta.includes("tool-requests/destinos")) return json({ proyectos: [{ id: 9, title: "IPADE" }], servicios: [{ id: 4, nombre: "TASK US" }] });
      if (ruta.includes("asignaciones/opciones")) return json({ puede: {}, personas: [{ id: 25, nombre: "Pablo Nieto", puesto: "Campo", avatarUrl: null }] });
      if (ruta.includes("asignaciones/personas/25/actividades")) return json([{ id: 7, folio: "AN-7", titulo: "Montar cámaras", fecha: null, de: null, proyectoId: 9 }]);
      return json({});
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

async function elegir(user: ReturnType<typeof userEvent.setup>, nombre: string) {
  await user.type(screen.getByLabelText(/^Herramienta/), "red");
  await user.click(await screen.findByRole("button", { name: new RegExp(nombre) }));
}
const abrir = (modo: "pedir" | "asignar", onListo = vi.fn()) => {
  render(<FormularioHerramienta modo={modo} token="t" miId={3} onCerrar={vi.fn()} onListo={onListo} />);
  return onListo;
};

describe("pedir herramienta", () => {
  it("dice qué falta y no deja enviar sin para qué ni motivo", async () => {
    const user = userEvent.setup();
    const listo = abrir("pedir");
    const enviar = screen.getByRole("button", { name: "Enviar solicitud" });
    expect(enviar).toBeDisabled();
    expect(screen.getByText("Elige la herramienta.")).toBeInTheDocument();
    await elegir(user, "Ponchadora");
    expect(screen.getByText("Elige el proyecto o la actividad.")).toBeInTheDocument();
    await user.selectOptions(await screen.findByLabelText(/^Proyecto/), "9");
    expect(screen.getByText("Cuenta qué vas a hacer con ella.")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Qué vas a hacer con ella/), "Alta de cámaras en sitio");
    await user.click(enviar);
    await waitFor(() => expect(listo).toHaveBeenCalled());
    expect(enviados[0].cuerpo).toMatchObject({ usuarioId: 3, inventoryItemId: 42, destino: "PROYECTO", proyectoId: 9, reason: "Alta de cámaras en sitio" });
  });

  it("con actividad no pregunta para qué ni pide motivo", async () => {
    mias = [{ id: 7, anNumber: "AN-7", titulo: "Montar cámaras", estatus: "PENDIENTE", fechaMaxima: null, client: null }];
    const user = userEvent.setup();
    abrir("pedir");
    await elegir(user, "Ponchadora");
    await user.selectOptions(await screen.findByLabelText(/^Actividad/), "7");
    expect(screen.queryByLabelText(/^Proyecto/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Enviar solicitud" }));
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0].cuerpo).toMatchObject({ activityId: 7 });
    expect(enviados[0].cuerpo).not.toHaveProperty("destino");
  });

  it("la que ya pidió alguien se ve, pero no se elige; y si no hay, lo dice", async () => {
    encontradas = [pieza(42, "Ponchadora RJ45", { yaPedida: true })];
    const user = userEvent.setup();
    abrir("pedir");
    await user.type(screen.getByLabelText(/^Herramienta/), "ponch");
    const opcion = await screen.findByRole("button", { name: /Ponchadora RJ45/ });
    expect(opcion).toBeDisabled();
    expect(opcion).toHaveTextContent("Ya la pidieron");
    encontradas = [];
    await user.type(screen.getByLabelText(/^Herramienta/), "xx");
    expect(await screen.findByText("No hay nada disponible con «ponchxx».")).toBeInTheDocument();
  });
});

describe("asignar herramienta", () => {
  it("pregunta a quién, deja llevar varias y las carga a su actividad", async () => {
    const user = userEvent.setup();
    const listo = abrir("asignar");
    await user.selectOptions(await screen.findByLabelText(/^A quién/), await screen.findByRole("option", { name: /Pablo Nieto/ }));
    await elegir(user, "Ponchadora");
    await elegir(user, "Probador");
    await user.selectOptions(screen.getByLabelText(/^Actividad/), await screen.findByRole("option", { name: /Montar cámaras/ }));
    await user.click(screen.getByRole("button", { name: "Asignar" }));
    await waitFor(() => expect(listo).toHaveBeenCalled());
    expect(enviados[0].ruta).toContain("tool-requests/asignar");
    expect(enviados[0].cuerpo).toMatchObject({ usuarioId: 25, inventoryItemIds: [42, 43], actividadId: 7 });
  });
});
