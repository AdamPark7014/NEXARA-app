import React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ClienteDetallePage from "./page";

/**
 * La pestaña Historial de la ficha de un cliente no parpadea cuando la sesión renueva su token.
 *
 * Antes, el efecto que le pregunta a la API si se puede ver el historial volvía a «desconocido» en cada cambio de
 * token, aunque el cliente fuera el mismo: la pestaña desaparecía y reaparecía y, si la persona estaba dentro de
 * ella, la mandaba a «Proyectos» y le borraba la nota a medias. Ahora solo se pregunta de nuevo si cambia el cliente.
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

// La sesión se puede cambiar entre renders. El objeto `user` es siempre el mismo: la página recarga cuando cambia.
const sesion = vi.hoisted(() => {
  const user = { id: 10, nombre: "David Morales", email: "operaciones@nexara.com.mx", roleKey: "coord_operaciones" };
  return { user, actual: { user, token: "jwt-1" } as { user: typeof user; token: string } };
});
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion.actual }));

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

function servidor() {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("ventas/clientes/permisos")) {
        return json({ puedeAgregar: true, puedeEditar: true, puedeDesactivar: false, puedeEliminar: false });
      }
      if (url.includes("expediente/ServiceClient/")) return json(EXPEDIENTE);
      if (/\/proyectos\?/.test(url)) return json([]);
      if (url.includes("ventas/clientes/5")) {
        return json({
          id: 5,
          name: "Plaza Dorada",
          status: "Activo",
          serviceClientId: 80,
          tipo: "PROYECTO",
          sectors: [{ id: 1, sector: "PROYECTO" }],
        });
      }
      return json({ message: `no esperado: ${url}` }, 500);
    }),
  );
  return urls;
}

const sondeos = (urls: string[]) => urls.filter((u) => u.includes("expediente/ServiceClient/80?limite=1"));

beforeEach(() => {
  vi.unstubAllGlobals();
  sesion.actual = { user: sesion.user, token: "jwt-1" };
});

describe("cliente · pestaña Historial y renovación del token", () => {
  it("si el token se renueva, la pestaña no desaparece ni se vuelve a preguntar", async () => {
    const urls = servidor();
    const { rerender } = render(<ClienteDetallePage />);

    await screen.findByRole("tab", { name: "Historial" });
    expect(sondeos(urls)).toHaveLength(1);

    // La sesión extiende su vida: otro token, la misma persona y el mismo cliente.
    sesion.actual = { user: sesion.user, token: "jwt-2" };
    rerender(<ClienteDetallePage />);

    // En el mismo instante del cambio, sin esperar a nada: la pestaña sigue ahí.
    expect(screen.getByRole("tab", { name: "Historial" })).toBeInTheDocument();

    // Y se queda mientras la página se recarga con el token nuevo.
    await waitFor(() => expect(urls.filter((u) => u.includes("ventas/clientes/5")).length).toBeGreaterThanOrEqual(2));
    expect(screen.getByRole("tab", { name: "Historial" })).toBeInTheDocument();
    expect(sondeos(urls)).toHaveLength(1);
  });

  it("quien está dentro de la pestaña sigue ahí, con su nota a medias, cuando el token se renueva", async () => {
    servidor();
    const user = userEvent.setup();
    const { rerender } = render(<ClienteDetallePage />);

    await user.click(await screen.findByRole("tab", { name: "Historial" }));
    const tarjeta = (await screen.findByRole("heading", { level: 2, name: "Historial" })).closest("section")!;
    await within(tarjeta).findByText("Correo de contacto");
    const campo = within(tarjeta).getByLabelText("Nota para el historial");
    await user.type(campo, "Llamar el lunes");

    sesion.actual = { user: sesion.user, token: "jwt-2" };
    await act(async () => rerender(<ClienteDetallePage />));

    // Sigue en Historial (no la mandó a Proyectos) y la nota no se borró.
    expect(screen.getByRole("tab", { name: "Historial" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Nota para el historial")).toHaveValue("Llamar el lunes");
  });
});
