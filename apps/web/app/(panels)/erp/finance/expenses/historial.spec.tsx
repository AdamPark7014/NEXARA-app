import React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ExpensesPage from "./page";

/**
 * El Historial del gasto.
 *
 * Esta pantalla no tiene una ficha del gasto: el único panel con un gasto abierto es el de «Editar gasto» (solo para los
 * pendientes); autorizar, pagar y rechazar son acciones del renglón. Ahí, al final del panel y sin tocar el pie con
 * «Guardar», va el Historial, pero solo si la API deja verlo (hoy los gastos son lista roja: solo administradores).
 * A quien no lo puede ver no se le enseña nada, ni un «no puedes verlo». «Registrar gasto» (uno nuevo) no tiene historial.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/finance/expenses",
  useSearchParams: () => new URLSearchParams(""),
}));

// El mismo objeto en cada render: la página recarga cuando cambia `user`.
const sesion = vi.hoisted(() => {
  const user = { id: 1, nombre: "Adam Pozos", email: "adam@nexara.mx", token: "jwt", isSuperAdmin: true };
  return { actual: { user, token: "jwt", isContextReady: true } };
});
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion.actual }));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const GASTO = {
  id: 3,
  concepto: "Renta oficina",
  montoSolicitado: 12000,
  estatusPago: "Pendiente",
  categoria: "Servicios",
  fechaGasto: "2026-11-20",
  usuario: { id: 1, nombre: "Adam Pozos" },
};
const GASTO_PAGADO = { ...GASTO, id: 4, concepto: "Internet", estatusPago: "Pagado" };

const EXPEDIENTE = {
  tipo: "Expense",
  registroId: 3,
  puedeComentar: true,
  entradas: [
    {
      id: 88,
      at: "2026-11-27T16:10:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 1, nombre: "Adam Pozos" },
      titulo: "cambió el monto",
      campos: [{ campo: "montoSolicitado", etiqueta: "Monto", antes: "$11,500.00", despues: "$12,000.00" }],
      nota: null,
      motor: null,
    },
  ],
};

function servidor(expediente: (url: string) => Response | Promise<Response> = () => json(EXPEDIENTE)) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/expediente/")) return expediente(url);
      if (/\/expenses(\?|$)/.test(url)) return json([GASTO, GASTO_PAGADO]);
      return json({ message: `no esperado: ${url}` }, 500);
    }),
  );
  return {
    urls,
    get expediente() {
      return urls.filter((u) => u.includes("/expediente/"));
    },
  };
}

const PREGUNTA = "/api/expediente/Expense/3?limite=1";
const LISTA = "/api/expediente/Expense/3?limite=100";

beforeEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/erp/finance/expenses");
});

async function abrirEdicion(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Editar Renta oficina" }));
  return screen.findByRole("dialog", { name: "Editar gasto" });
}

describe("gastos · Historial en el panel del gasto", () => {
  it("al editar un gasto, el Historial va al final del panel y muestra el antes y el después", async () => {
    const api = servidor();
    const user = userEvent.setup();
    render(<ExpensesPage />);

    const panel = await abrirEdicion(user);
    const historial = await within(panel).findByRole("heading", { level: 2, name: "Historial" });
    expect(api.expediente[0]).toContain(PREGUNTA);
    const tarjeta = historial.closest("section")!;
    expect(await within(tarjeta).findByText("$11,500.00")).toHaveTextContent("Antes: $11,500.00");
    expect(within(tarjeta).getByText("$12,000.00")).toHaveTextContent("Después: $12,000.00");
    expect(api.expediente.some((u) => u.includes(LISTA))).toBe(true);

    // Al final: después de los campos del gasto, y el pie con «Guardar» sigue entero.
    const concepto = within(panel).getByLabelText(/Concepto/);
    expect(concepto.compareDocumentPosition(historial) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Guardar" })).toBeEnabled();
    expect(within(panel).getByRole("button", { name: "Cancelar" })).toBeEnabled();
  });

  it("mientras la API no contesta no se enseña nada; cuando contesta que sí, aparece", async () => {
    let contestar: (r: Response) => void = () => undefined;
    const respuesta = new Promise<Response>((resolver) => {
      contestar = resolver;
    });
    const api = servidor((url) => (url.endsWith("limite=1") ? respuesta : json(EXPEDIENTE)));
    const user = userEvent.setup();
    render(<ExpensesPage />);

    const panel = await abrirEdicion(user);
    await waitFor(() => expect(api.expediente.some((u) => u.includes(PREGUNTA))).toBe(true));
    expect(within(panel).queryByRole("heading", { name: "Historial" })).not.toBeInTheDocument();

    await act(async () => contestar(json(EXPEDIENTE)));
    expect(await within(panel).findByRole("heading", { level: 2, name: "Historial" })).toBeInTheDocument();
  });

  it.each([
    [403, "sin permiso"],
    [404, "no es visible para su rol"],
    [400, "ese tipo no tiene historial"],
  ])("si la API contesta %i (%s), el panel no enseña nada: ni el historial ni un «no puedes verlo»", async (estado) => {
    const api = servidor(() => json({ message: "No tienes permiso para ver este historial." }, estado));
    const user = userEvent.setup();
    render(<ExpensesPage />);

    const panel = await abrirEdicion(user);
    await waitFor(() => expect(api.expediente.some((u) => u.includes(PREGUNTA))).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(within(panel).queryByRole("heading", { name: "Historial" })).not.toBeInTheDocument();
    expect(screen.queryByText(/No puedes ver este historial/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No tienes permiso/)).not.toBeInTheDocument();
    expect(api.expediente).toHaveLength(1);
    expect(within(panel).getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("si no se puede saber (el servidor falla), el bloque sale y deja reintentar", async () => {
    servidor(() => json({ message: "boom" }, 500));
    const user = userEvent.setup();
    render(<ExpensesPage />);

    const panel = await abrirEdicion(user);
    expect(await within(panel).findByText("No se pudo traer el historial")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("un gasto nuevo («Registrar gasto») no tiene historial ni le pregunta nada a la API", async () => {
    const api = servidor();
    const user = userEvent.setup();
    render(<ExpensesPage />);

    await user.click((await screen.findAllByRole("button", { name: "Registrar gasto" }))[0]!);
    const panel = await screen.findByRole("dialog", { name: "Registrar gasto" });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(within(panel).queryByRole("heading", { name: "Historial" })).not.toBeInTheDocument();
    expect(api.expediente).toHaveLength(0);
  });

  it("al cerrar la edición y abrir un gasto nuevo, el historial del anterior no se queda", async () => {
    const api = servidor();
    const user = userEvent.setup();
    render(<ExpensesPage />);

    const panel = await abrirEdicion(user);
    await within(panel).findByRole("heading", { level: 2, name: "Historial" });
    await user.click(within(panel).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click((await screen.findAllByRole("button", { name: "Registrar gasto" }))[0]!);
    const nuevo = await screen.findByRole("dialog", { name: "Registrar gasto" });
    expect(within(nuevo).queryByRole("heading", { name: "Historial" })).not.toBeInTheDocument();
    // Solo se preguntó por el gasto que se abrió para editar.
    expect(api.expediente.filter((u) => u.endsWith("limite=1"))).toHaveLength(1);
  });

  it("cada vez que se abre el panel se verifica de nuevo: la respuesta de la vez anterior no se hereda", async () => {
    let contestar: (r: Response) => void = () => undefined;
    const segunda = new Promise<Response>((resolver) => {
      contestar = resolver;
    });
    let preguntas = 0;
    const api = servidor((url) => {
      if (!url.endsWith("limite=1")) return json(EXPEDIENTE);
      preguntas += 1;
      return preguntas === 1 ? json(EXPEDIENTE) : segunda;
    });
    const user = userEvent.setup();
    render(<ExpensesPage />);

    let panel = await abrirEdicion(user);
    await within(panel).findByRole("heading", { level: 2, name: "Historial" });
    await user.click(within(panel).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    panel = await abrirEdicion(user);
    await waitFor(() => expect(api.expediente.filter((u) => u.endsWith("limite=1"))).toHaveLength(2));
    expect(within(panel).queryByRole("heading", { name: "Historial" })).not.toBeInTheDocument();

    await act(async () => contestar(json(EXPEDIENTE)));
    expect(await within(panel).findByRole("heading", { level: 2, name: "Historial" })).toBeInTheDocument();
  });

  it("sin abrir ningún panel no se le pregunta nada al historial", async () => {
    const api = servidor();
    render(<ExpensesPage />);

    await screen.findByRole("button", { name: "Editar Renta oficina" });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(api.expediente).toHaveLength(0);
  });
});
