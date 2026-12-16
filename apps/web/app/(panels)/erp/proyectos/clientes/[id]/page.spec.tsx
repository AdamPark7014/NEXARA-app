import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import FichaClienteDeProyecto from "./page";

/**
 * La ficha del cliente de proyecto vive dentro de Proyectos (punto 2.3: «Clientes de proyecto viven en Proyectos»).
 * Es la misma ficha del padrón, no una segunda: aquí regresa a los clientes de proyecto, dice si el cliente es actual o
 * anterior y por qué, y «archivar» (Adam, 13-12-2026: «ya cortamos contratos, se archiva») lo hace quien ya podía
 * desactivarlo en el padrón.
 */

vi.mock("next/navigation", () => {
  const router = { replace: vi.fn(), push: vi.fn() };
  const params = { id: "5" };
  return {
    useRouter: () => router,
    useParams: () => params,
    usePathname: () => "/erp/proyectos/clientes/5",
  };
});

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

const RESUMEN = {
  salud: "TERMINADO",
  etiqueta: "Terminado",
  enRiesgo: false,
  diasDeRetraso: 0,
  diasRestantes: null,
  hitosVencidos: 0,
  motivo: "",
  avance: { total: 10, cerradas: 10, finalizadas: 10, abiertas: 0, porcentaje: 100, origen: "actividades" },
  requerimientos: { total: 0, cumplidos: 0, pendientes: 0, porcentaje: null },
  estadoEtiqueta: "Terminado",
};

const PROYECTO = {
  id: 7,
  title: "CCTV Plaza Dorada",
  status: "COMPLETED",
  clientId: 80,
  vendorId: 10,
  startDate: "2026-09-01T00:00:00.000Z",
  endDate: "2026-11-30T00:00:00.000Z",
  responsable: { id: 10, nombre: "David Morales" },
  resumen: RESUMEN,
};

type Llamada = { url: string; method: string };

function servidor(opts: { situacion?: unknown; puedeDesactivar?: boolean; falla?: boolean } = {}) {
  const llamadas: Llamada[] = [];
  let estado = "Activo";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const l: Llamada = { url: String(input), method: (init?.method ?? "GET").toUpperCase() };
      llamadas.push(l);
      const cliente = {
        id: 5,
        name: "Plaza Dorada",
        legalName: "Plaza Dorada SA de CV",
        taxId: "PDO010101AB1",
        status: estado,
        serviceClientId: 80,
        tipo: "PROYECTO",
        sectors: [{ id: 1, sector: "PROYECTO" }],
      };
      if (l.url.includes("ventas/clientes/permisos")) {
        return json({ puedeAgregar: true, puedeEditar: true, puedeDesactivar: Boolean(opts.puedeDesactivar), puedeEliminar: false });
      }
      if (l.url.includes("proyectos/clientes/situacion")) {
        return opts.situacion === undefined ? json({ message: "falló" }, 500) : json(opts.situacion);
      }
      if (l.method === "POST" && l.url.includes("ventas/clientes/5/desactivar")) {
        estado = "Inactivo";
        return json({ ...cliente, status: estado });
      }
      if (l.method === "POST" && l.url.includes("ventas/clientes/5/reactivar")) {
        estado = "Activo";
        return json({ ...cliente, status: estado });
      }
      if (/\/proyectos\?/.test(l.url)) return json([PROYECTO]);
      if (l.url.includes("ventas/clientes/5")) return opts.falla ? json({ message: "No tienes acceso a este cliente" }, 403) : json(cliente);
      return json({ message: `no esperado: ${l.method} ${l.url}` }, 500);
    }),
  );
  return llamadas;
}

const ANTERIOR = [{ salesClientId: 5, serviceClientId: 80, grupo: "ANTERIOR", motivo: "PROYECTOS_TERMINADOS", texto: "Su proyecto ya terminó" }];
const ACTUAL = [{ salesClientId: 5, serviceClientId: 80, grupo: "ACTUAL", motivo: null, texto: null }];

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("ficha del cliente dentro de Proyectos", () => {
  it("regresa a los clientes de proyecto, y sus proyectos regresan a esta ficha", async () => {
    servidor({ situacion: ACTUAL });
    render(<FichaClienteDeProyecto />);

    const proyecto = await screen.findByRole("link", { name: "CCTV Plaza Dorada" });
    expect(proyecto).toHaveAttribute("href", "/erp/proyectos/7?volver=%2Ferp%2Fproyectos%2Fclientes%2F5");
    expect(screen.getByRole("link", { name: "Clientes de proyecto" })).toHaveAttribute("href", "/erp/proyectos?vista=clientes");
    expect(screen.queryByRole("link", { name: "Clientes" })).not.toBeInTheDocument();
  });

  it("de un cliente anterior dice por qué lo es y cómo vuelve a actuales", async () => {
    servidor({ situacion: ANTERIOR });
    render(<FichaClienteDeProyecto />);
    await screen.findByRole("link", { name: "CCTV Plaza Dorada" });

    const aviso = await screen.findByText(/^Cliente anterior: su proyecto ya terminó\./);
    expect(aviso).toHaveTextContent("Vuelve a actuales al abrirle otro proyecto o armarle otra cotización.");
    expect(screen.getByText("Anterior")).toBeInTheDocument();
  });

  it("de un cliente actual no dice nada de más", async () => {
    servidor({ situacion: ACTUAL });
    render(<FichaClienteDeProyecto />);
    await screen.findByRole("link", { name: "CCTV Plaza Dorada" });

    await waitFor(() => expect(screen.getByText("Activo")).toBeInTheDocument());
    expect(screen.queryByText(/^Cliente anterior/)).not.toBeInTheDocument();
  });

  it("si la situación no llega, la ficha abre igual", async () => {
    servidor();
    render(<FichaClienteDeProyecto />);

    expect(await screen.findByRole("link", { name: "CCTV Plaza Dorada" })).toBeInTheDocument();
    expect(screen.getByText("Activo")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("quien puede, lo archiva y lo reactiva desde aquí", async () => {
    const llamadas = servidor({ situacion: ACTUAL, puedeDesactivar: true });
    const user = userEvent.setup();
    render(<FichaClienteDeProyecto />);
    await screen.findByRole("link", { name: "CCTV Plaza Dorada" });

    await user.click(await screen.findByRole("button", { name: "Archivar" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Archivar cliente")).toBeInTheDocument();
    expect(within(dialogo).getByText(/pasa a clientes anteriores/)).toBeInTheDocument();
    await user.click(within(dialogo).getByRole("button", { name: "Archivar" }));

    await waitFor(() => expect(llamadas.some((l) => l.method === "POST" && l.url.includes("ventas/clientes/5/desactivar"))).toBe(true));
    expect(await screen.findByText("Archivado")).toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Reactivar" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Reactivar" }));
    await waitFor(() => expect(llamadas.some((l) => l.method === "POST" && l.url.includes("ventas/clientes/5/reactivar"))).toBe(true));
    expect(await screen.findByText("Activo")).toBeInTheDocument();
  });

  it("sin ese permiso no hay botón de archivar", async () => {
    servidor({ situacion: ACTUAL });
    render(<FichaClienteDeProyecto />);
    await screen.findByRole("link", { name: "CCTV Plaza Dorada" });

    expect(screen.queryByRole("button", { name: "Archivar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desactivar" })).not.toBeInTheDocument();
  });

  it("si el cliente no abre, el regreso también es a los clientes de proyecto", async () => {
    servidor({ falla: true });
    render(<FichaClienteDeProyecto />);

    expect(await screen.findByText("No pudimos abrir el cliente")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a clientes de proyecto" })).toHaveAttribute("href", "/erp/proyectos?vista=clientes");
  });
});
