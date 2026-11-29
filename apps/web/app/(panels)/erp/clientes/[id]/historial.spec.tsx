import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ClienteDetallePage from "./page";

/**
 * La pestaña Historial de un cliente: el expediente del cliente de operación (`ServiceClient`),
 * no el del padrón. El id que se pide es el `serviceClientId` de la ficha, nunca el id del padrón.
 *
 * Quién la ve lo decide la API: al abrir la ficha se le pregunta con una sola entrada (`limite=1`) y la
 * pestaña solo sale si contesta que sí. Hay roles que abren la ficha del padrón y a los que la API les
 * niega este historial (la matriz de URL no les deja abrir `/api/service-clients/:id`: coordinación de
 * operaciones, administración, contabilidad…); a ellos no se les muestra una pestaña muerta.
 */

vi.mock("next/navigation", () => {
  const router = { replace: vi.fn(), push: vi.fn() };
  const params = { id: "5" };
  return {
    useRouter: () => router,
    useParams: () => params,
    usePathname: () => "/erp/clientes/5",
  };
});

// El mismo objeto en cada render: la página recarga cuando cambia `user`.
vi.mock("@/components/UserContext", () => {
  const sesion = {
    user: { id: 10, nombre: "David Morales", email: "operaciones@nexara.com.mx", roleKey: "coord_operaciones" },
    token: "jwt",
  };
  return { useUser: () => sesion };
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const EXPEDIENTE = {
  tipo: "ServiceClient",
  registroId: 80,
  puedeComentar: true,
  entradas: [
    {
      id: 71,
      at: "2026-11-27T14:02:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 10, nombre: "David Morales" },
      titulo: "cambió el correo de contacto",
      campos: [{ campo: "contactEmail", etiqueta: "Correo de contacto", antes: "compras@plaza.mx", despues: "pagos@plaza.mx" }],
      nota: null,
      motor: null,
    },
  ],
};

/** Lo que pide la ficha al abrirse para saber si muestra la pestaña: una sola entrada. */
const SONDEO = "/api/expediente/ServiceClient/80?limite=1";
/** Lo que pide el historial cuando se abre la pestaña. */
const LISTA = "/api/expediente/ServiceClient/80?limite=100";

function servidor(cambiosCliente: Record<string, unknown> = {}, expediente: (url: string) => Response = () => json(EXPEDIENTE)) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("ventas/clientes/permisos")) {
        return json({ puedeAgregar: true, puedeEditar: true, puedeDesactivar: false, puedeEliminar: false });
      }
      if (url.includes("expediente/ServiceClient/")) return expediente(url);
      if (/\/proyectos\?/.test(url)) return json([]);
      if (url.includes("ventas/clientes/5")) {
        return json({
          id: 5,
          name: "Plaza Dorada",
          legalName: "Plaza Dorada SA de CV",
          taxId: "PDO010101AB1",
          status: "Activo",
          serviceClientId: 80,
          tipo: "PROYECTO",
          sectors: [{ id: 1, sector: "PROYECTO" }],
          ...cambiosCliente,
        });
      }
      return json({ message: `no esperado: ${url}` }, 500);
    }),
  );
  return urls;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("cliente · pestaña Historial", () => {
  it("abre el historial del cliente de operación con su antes y su después", async () => {
    const urls = servidor();
    const user = userEvent.setup();
    render(<ClienteDetallePage />);

    // La pestaña sale cuando la API dijo que sí. Hasta abrirla solo se hizo la pregunta de una entrada:
    // la lista completa se pide cuando se abre.
    await screen.findByRole("heading", { name: "Proyectos" });
    const pestana = await screen.findByRole("tab", { name: "Historial" });
    expect(urls.filter((u) => u.includes("expediente"))).toEqual([expect.stringContaining(SONDEO)]);

    await user.click(pestana);
    expect(screen.getByRole("tab", { name: "Historial" })).toHaveAttribute("aria-selected", "true");

    const tarjeta = (await screen.findByRole("heading", { level: 2, name: "Historial" })).closest("section")!;
    expect(await within(tarjeta).findByText("Correo de contacto")).toBeInTheDocument();
    expect(within(tarjeta).getByText("compras@plaza.mx")).toHaveTextContent("Antes: compras@plaza.mx");
    expect(within(tarjeta).getByText("pagos@plaza.mx")).toHaveTextContent("Después: pagos@plaza.mx");
    expect(within(tarjeta).getByRole("button", { name: "Agregar" })).toBeInTheDocument();

    // Pide el cliente de operación (80), no el del padrón (5).
    expect(urls.some((u) => u.includes(LISTA))).toBe(true);
    expect(urls.some((u) => u.includes("expediente/ServiceClient/5"))).toBe(false);

    // Los proyectos siguen en su pestaña.
    await user.click(screen.getByRole("tab", { name: /Proyectos/ }));
    expect(await screen.findByRole("heading", { name: "Proyectos" })).toBeInTheDocument();
  });

  // El caso real: quien entra con el rol de coordinación de operaciones (el de esta sesión) abre la ficha del padrón,
  // pero la matriz de URL no le deja abrir al cliente de operación y la API contesta 404 («no visible»); sin permiso
  // contesta 403. Con cualquiera de las dos, y con 400 (ese tipo no tiene historial), la pestaña no sale.
  it.each([
    [404, "no es visible para su rol"],
    [403, "sin permiso"],
    [400, "ese tipo no tiene historial"],
  ])("si la API contesta %i (%s), no hay pestaña Historial y la ficha sigue entera", async (estado) => {
    const urls = servidor({}, () => json({ message: "No encontramos ese registro." }, estado));
    render(<ClienteDetallePage />);

    await screen.findByRole("heading", { name: "Proyectos" });
    // Se hizo la pregunta (y solo esa) y la respuesta fue no.
    await waitFor(() => expect(urls.some((u) => u.includes(SONDEO))).toBe(true));
    await waitFor(() => expect(urls.filter((u) => u.includes("expediente"))).toHaveLength(1));
    expect(screen.queryByRole("tab", { name: "Historial" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Datos fiscales/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Proyectos/ })).toBeInTheDocument();
    expect(urls.some((u) => u.includes(LISTA))).toBe(false);
  });

  it("mientras la API no contesta no hay pestaña, y cuando contesta que sí aparece", async () => {
    let contestar: (r: Response) => void = () => undefined;
    const respuesta = new Promise<Response>((resolver) => {
      contestar = resolver;
    });
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("ventas/clientes/permisos")) return json({ puedeAgregar: true, puedeEditar: true, puedeDesactivar: false, puedeEliminar: false });
        if (url.includes("expediente/ServiceClient/")) return respuesta;
        if (/\/proyectos\?/.test(url)) return json([]);
        if (url.includes("ventas/clientes/5")) return json({ id: 5, name: "Plaza Dorada", status: "Activo", serviceClientId: 80, tipo: "PROYECTO", sectors: [{ id: 1, sector: "PROYECTO" }] });
        return json({ message: `no esperado: ${url}` }, 500);
      }),
    );
    render(<ClienteDetallePage />);

    await screen.findByRole("heading", { name: "Proyectos" });
    await waitFor(() => expect(urls.some((u) => u.includes(SONDEO))).toBe(true));
    expect(screen.queryByRole("tab", { name: "Historial" })).not.toBeInTheDocument();

    contestar(json(EXPEDIENTE));
    expect(await screen.findByRole("tab", { name: "Historial" })).toBeInTheDocument();
  });

  it("si no se puede saber (el servidor falla), la pestaña sale y dentro se puede reintentar", async () => {
    servidor({}, () => json({ message: "boom" }, 500));
    const user = userEvent.setup();
    render(<ClienteDetallePage />);

    await user.click(await screen.findByRole("tab", { name: "Historial" }));

    expect(await screen.findByText("No se pudo traer el historial")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Datos fiscales/ })).toBeInTheDocument();
  });

  it("si la API contestó que sí y luego niega la lista, lo dice sin romper la ficha", async () => {
    servidor({}, (url) => (url.endsWith("limite=1") ? json(EXPEDIENTE) : json({ message: "No tienes permiso para ver este historial." }, 403)));
    const user = userEvent.setup();
    render(<ClienteDetallePage />);

    await user.click(await screen.findByRole("tab", { name: "Historial" }));

    expect(await screen.findByText("No puedes ver este historial")).toBeInTheDocument();
    // La ficha y sus pestañas siguen ahí.
    expect(screen.getByRole("tab", { name: /Datos fiscales/ })).toBeInTheDocument();
  });

  it("un cliente sin cliente de operación no tiene pestaña Historial ni pide nada", async () => {
    const urls = servidor({ serviceClientId: null, tipo: "COMERCIAL", sectors: [{ id: 2, sector: "COMERCIAL" }] });
    render(<ClienteDetallePage />);

    await screen.findByRole("heading", { name: "Proyectos" });
    expect(screen.getByRole("tab", { name: /Datos fiscales/ })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Historial" })).not.toBeInTheDocument();
    expect(urls.some((u) => u.includes("expediente"))).toBe(false);
  });
});
