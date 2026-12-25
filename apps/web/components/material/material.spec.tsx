import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accionesDe, cantidadDe, comoVaRenglon, type RenglonMaterial, type SolicitudMaterial } from "@/lib/material-api";
import FormularioMaterial from "./FormularioMaterial";
import Material from "./Material";

vi.mock("@/lib/realtime-socket", () => ({ createRealtimeSocket: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));

const renglon = (d: Partial<RenglonMaterial> = {}): RenglonMaterial => ({ id: 1, productId: 5, nombre: "Cable UTP", sku: "UTP", unidad: "m", imagenUrl: null, pedida: 80, apartada: null, usada: null, devuelta: null, ...d });
const solicitud = (d: Partial<SolicitudMaterial> = {}): SolicitudMaterial => ({
  id: 9, estatus: "PENDIENTE", usuario: { id: 25, nombre: "Pablo Nieto", avatarUrl: null }, asignadoPor: null, motivoRechazo: null, creadoAt: "", entregadoAt: null, comprobadoAt: null,
  paraCuando: null, nota: null, actividad: null, para: "Operativo", entregaFotos: [], comprobacionFotos: [], comprobacionNota: null, items: [renglon()], ...d,
});

let enviados: Array<{ ruta: string; cuerpo: unknown }>;
let lista: SolicitudMaterial[];
beforeEach(() => {
  enviados = [];
  lista = [];
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const ruta = String(url);
      const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
      if (init?.method === "POST") {
        enviados.push({ ruta, cuerpo: init.body instanceof FormData ? Object.fromEntries(init.body.entries()) : JSON.parse(String(init.body)) });
        return json(solicitud());
      }
      if (ruta.includes("material/catalogo")) {
        return json([
          { productId: 5, nombre: "Cable UTP", sku: "UTP", unidad: "m", imagenUrl: null, disponible: 50 },
          { productId: 6, nombre: "Conector RJ45", sku: "RJ", unidad: "pz", imagenUrl: null, disponible: 0 },
        ]);
      }
      if (ruta.includes("stock/material")) return json(lista);
      if (ruta.includes("tool-requests/destinos")) return json({ proyectos: [{ id: 9, title: "IPADE" }], servicios: [] });
      if (ruta.includes("asignaciones/opciones")) return json({ puede: {}, personas: [{ id: 25, nombre: "Pablo Nieto", puesto: null, avatarUrl: null }] });
      return json([]);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("reglas de pantalla del material", () => {
  it("solo los metros llevan fracción", () => {
    expect(cantidadDe("12,5", "m")).toBe(12.5);
    expect(cantidadDe("1.5", "pz")).toBeNull();
    expect(cantidadDe("-3", "pz")).toBeNull();
    expect(cantidadDe("", "pz")).toBeNull();
  });
  it("cada quien ve solo el paso que sigue", () => {
    const x = solicitud();
    expect(accionesDe(x, { id: 10, opera: true })).toEqual(["aprobar", "rechazar"]);
    expect(accionesDe(x, { id: 25, opera: true })).toEqual(["cancelar"]);
    expect(accionesDe({ ...x, estatus: "APARTADO" }, { id: 25, opera: false })).toEqual([]);
    expect(accionesDe({ ...x, estatus: "ENTREGADO" }, { id: 25, opera: false })).toEqual(["comprobar"]);
    expect(accionesDe({ ...x, estatus: "POR_DEVOLVER" }, { id: 10, opera: true })).toEqual(["recibir"]);
  });
  it("cuenta cómo va cada renglón", () => {
    expect(comoVaRenglon(renglon())).toBe("80 m");
    expect(comoVaRenglon(renglon({ apartada: 60 }))).toBe("60 m de 80 m");
    expect(comoVaRenglon(renglon({ apartada: 60, usada: 50 }))).toContain("usó 50 m, regresa 10 m");
    expect(comoVaRenglon(renglon({ apartada: 60, usada: 50, devuelta: 10 }))).toContain("regresó 10 m");
    expect(comoVaRenglon(renglon({ apartada: 0 }))).toContain("no se surtió");
  });
});

describe("pedir y asignar material", () => {
  const abrir = (modo: "pedir" | "asignar") => render(<FormularioMaterial modo={modo} token="t" onCerrar={vi.fn()} onListo={vi.fn()} />);

  it("al pedir se puede rebasar lo que hay, y lo avisa", async () => {
    const user = userEvent.setup();
    abrir("pedir");
    await user.click(screen.getByLabelText(/^Material/));
    await user.click(await screen.findByRole("button", { name: /Cable UTP/ }));
    expect(screen.getByText("Escribe cuánto de Cable UTP.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Cantidad de Cable UTP"), "80");
    expect(screen.getByText(/De Cable UTP hay 50 m/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Operativo" }));
    await user.click(screen.getByRole("button", { name: "Enviar solicitud" }));
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0].cuerpo).toMatchObject({ items: [{ productId: 5, cantidad: 80 }], destino: "OPERATIVO" });
  });

  it("al asignar no se aparta lo que no hay", async () => {
    const user = userEvent.setup();
    abrir("asignar");
    await user.selectOptions(await screen.findByLabelText(/^A quién/), await screen.findByRole("option", { name: /Pablo/ }));
    await user.click(screen.getByLabelText(/^Material/));
    expect(await screen.findByRole("button", { name: /Conector RJ45/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Cable UTP/ }));
    await user.type(screen.getByLabelText("Cantidad de Cable UTP"), "80");
    expect(screen.getByText("Cable UTP: solo hay 50 m.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Asignar" })).toBeDisabled();
  });
});

describe("atender y comprobar", () => {
  it("quien opera aprueba menos de lo pedido", async () => {
    lista = [solicitud({ disponibles: { "5": 60 } })];
    const user = userEvent.setup();
    render(<Material token="t" miId={10} opera pide resaltada={null} onPedir={vi.fn()} onAsignar={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "Aprobar material de Pablo Nieto" }));
    const campo = within(screen.getByRole("dialog")).getByLabelText("Cantidad de Cable UTP");
    expect(campo).toHaveValue("60");
    await user.clear(campo);
    await user.type(campo, "40.5");
    await user.click(screen.getByRole("button", { name: "Aprobar y apartar" }));
    await waitFor(() => expect(enviados[0]?.cuerpo).toMatchObject({ items: [{ id: 1, cantidad: 40.5 }] }));
    expect(enviados[0].ruta).toContain("stock/material/9/aprobar");
  });

  it("la persona comprueba con foto y dice cuánto usó", async () => {
    lista = [solicitud({ estatus: "ENTREGADO", items: [renglon({ apartada: 60 })], asignadoPor: { id: 1, nombre: "Hugo Paredes", avatarUrl: null } })];
    const user = userEvent.setup();
    const { container } = render(<Material token="t" miId={25} opera={false} pide onPedir={vi.fn()} onAsignar={vi.fn()} />);
    expect(await screen.findByText("Te lo asignó Hugo Paredes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Comprobar material de Pablo Nieto" }));
    const dialogo = screen.getByRole("dialog");
    const listo = within(dialogo).getByRole("button", { name: "Comprobar" });
    expect(listo).toBeDisabled();
    await user.upload((document.querySelector('input[type="file"]') ?? container) as HTMLInputElement, new File(["x"], "f.jpg", { type: "image/jpeg" }));
    await user.clear(within(dialogo).getByLabelText("Cantidad de Cable UTP"));
    await user.type(within(dialogo).getByLabelText("Cantidad de Cable UTP"), "50");
    await user.click(listo);
    await waitFor(() => expect(enviados[0]?.cuerpo).toMatchObject({ items: '[{"id":1,"cantidad":50}]' }));
  });
});
