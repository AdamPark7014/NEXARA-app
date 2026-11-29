import React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ViaticosPage from "./page";

/**
 * El Historial del viático y el enlace `?id=` de la bandeja de aprobaciones.
 *
 * El viático se abre en un panel («Revisar viático») dentro de la lista. Ahí, al final y sin estorbar las acciones de
 * autorizar o pagar, va el Historial, pero solo si la API deja verlo: hoy los viáticos son lista roja y solo los
 * administradores lo ven; a los demás no se les enseña nada, ni un «no puedes verlo».
 *
 * La bandeja de aprobaciones enlaza con `?id=` y la pantalla solo leía `?highlight=`: ahora `?id=` sube ese viático
 * al principio y, si la persona puede resolver y el viático sigue pendiente, abre su panel.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/finance/viatics",
  useSearchParams: () => new URLSearchParams(""),
}));

// El mismo objeto en cada render: la página recarga cuando cambia `user`.
const sesion = vi.hoisted(() => {
  const admin = { id: 1, nombre: "Adam Pozos", email: "adam@nexara.mx", token: "jwt", isSuperAdmin: true };
  return {
    admin,
    actual: { user: admin, token: "jwt", isContextReady: true } as { user: Record<string, unknown>; token: string; isContextReady: boolean },
  };
});
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion.actual }));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const PENDIENTE = {
  id: 7,
  motivo: "Casetas Puebla",
  montoSolicitado: 400,
  estatus: "Pendiente",
  categoria: "CASETA",
  fechaSolicitud: "2026-11-26T12:00:00.000Z",
  usuario: { id: 12, nombre: "Beto Ruiz" },
};
const APROBADO = {
  id: 8,
  motivo: "Gasolina Tehuacán",
  montoSolicitado: 900,
  estatus: "Aprobado",
  categoria: "COMBUSTIBLE",
  fechaSolicitud: "2026-11-25T12:00:00.000Z",
  usuario: { id: 12, nombre: "Beto Ruiz" },
};
const PAGADO = {
  id: 9,
  motivo: "Hospedaje Veracruz",
  montoSolicitado: 1500,
  estatus: "Pagado",
  categoria: "HOSPEDAJE",
  fechaSolicitud: "2026-11-24T12:00:00.000Z",
  usuario: { id: 13, nombre: "Carla Díaz" },
};

const EXPEDIENTE = {
  tipo: "Viatico",
  registroId: 7,
  puedeComentar: true,
  entradas: [
    {
      id: 501,
      at: "2026-11-27T15:30:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 12, nombre: "Beto Ruiz" },
      titulo: "cambió el monto",
      campos: [{ campo: "montoSolicitado", etiqueta: "Monto solicitado", antes: "$350.00", despues: "$400.00" }],
      nota: null,
      motor: null,
    },
  ],
};

type Servidor = {
  urls: string[];
  /** Lo que se le ha preguntado al historial de cada tipo: `?limite=1` es la pregunta; `?limite=100`, la lista. */
  expediente: string[];
  listaDeViaticos: () => number;
};

function servidor(
  expediente: (url: string) => Response | Promise<Response> = () => json(EXPEDIENTE),
  viaticos: unknown[] = [PENDIENTE, APROBADO, PAGADO],
): Servidor {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      // El historial primero: sus rutas no comparten nombre con `viatics`, pero así no hay confusión posible.
      if (url.includes("/expediente/")) return expediente(url);
      if (url.includes("ventas/proyectos")) return json([]);
      if (url.includes("vehicles/inventory")) return json([]);
      if (url.includes("/viatics")) return json(viaticos);
      return json({ message: `no esperado: ${url}` }, 500);
    }),
  );
  return {
    urls,
    get expediente() {
      return urls.filter((u) => u.includes("/expediente/"));
    },
    listaDeViaticos: () => urls.filter((u) => /\/viatics(\?|$)/.test(u)).length,
  };
}

/** Pone la URL de la pantalla como la dejaría un enlace; la pantalla la lee al montar. */
function abrirConEnlace(query: string) {
  window.history.replaceState({}, "", `/erp/finance/viatics${query}`);
}

/** Los folios de la tabla, de arriba abajo. */
function folios(): string[] {
  const tabla = screen.getByRole("region", { name: "Solicitudes de viáticos" });
  return within(tabla)
    .getAllByRole("row")
    .map((fila) => /V-\d{4}/.exec(fila.textContent ?? "")?.[0])
    .filter((f): f is string => Boolean(f));
}

const PREGUNTA = "/api/expediente/Viatico/7?limite=1";
const LISTA = "/api/expediente/Viatico/7?limite=100";

beforeEach(() => {
  vi.unstubAllGlobals();
  sesion.actual = { user: sesion.admin, token: "jwt", isContextReady: true };
  abrirConEnlace("");
});

afterEach(() => {
  abrirConEnlace("");
});

describe("viáticos · Historial en el panel de revisión", () => {
  it("al revisar un viático, el Historial va al final del panel, debajo de las acciones, y muestra el antes y el después", async () => {
    const api = servidor();
    const user = userEvent.setup();
    abrirConEnlace("?tab=todos");
    render(<ViaticosPage />);

    await user.click(await screen.findByRole("button", { name: /^Autorizar V-0007/ }));
    const panel = await screen.findByRole("dialog", { name: "Revisar viático" });

    // Primero se hace la pregunta de una entrada; la lista completa se pide cuando el bloque ya se está pintando.
    const historial = await within(panel).findByRole("heading", { level: 2, name: "Historial" });
    expect(api.expediente[0]).toContain(PREGUNTA);
    const tarjeta = historial.closest("section")!;
    expect(await within(tarjeta).findByText("Monto solicitado")).toBeInTheDocument();
    expect(within(tarjeta).getByText("$350.00")).toHaveTextContent("Antes: $350.00");
    expect(within(tarjeta).getByText("$400.00")).toHaveTextContent("Después: $400.00");
    expect(api.expediente.some((u) => u.includes(LISTA))).toBe(true);

    // Al final del panel: después de los comentarios y de las acciones de resolver, y fuera del pie.
    const comentarios = within(panel).getByLabelText(/Comentarios/);
    expect(comentarios.compareDocumentPosition(historial) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const resolver = within(panel).getByRole("group", { name: "Resolución" });
    expect(resolver.compareDocumentPosition(historial) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Las acciones de autorizar siguen enteras.
    expect(within(panel).getByRole("button", { name: "Aprobar" })).toBeEnabled();
    expect(within(panel).getByRole("button", { name: "Cancelar" })).toBeEnabled();
    expect(within(panel).getByRole("button", { name: /Rechazar/ })).toBeInTheDocument();
  });

  it("mientras la API no contesta no se enseña nada; cuando contesta que sí, aparece", async () => {
    let contestar: (r: Response) => void = () => undefined;
    const respuesta = new Promise<Response>((resolver) => {
      contestar = resolver;
    });
    const api = servidor((url) => (url.endsWith("limite=1") ? respuesta : json(EXPEDIENTE)));
    const user = userEvent.setup();
    abrirConEnlace("?tab=todos");
    render(<ViaticosPage />);

    await user.click(await screen.findByRole("button", { name: /^Autorizar V-0007/ }));
    const panel = await screen.findByRole("dialog", { name: "Revisar viático" });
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
    abrirConEnlace("?tab=todos");
    render(<ViaticosPage />);

    await user.click(await screen.findByRole("button", { name: /^Autorizar V-0007/ }));
    const panel = await screen.findByRole("dialog", { name: "Revisar viático" });
    await waitFor(() => expect(api.expediente.some((u) => u.includes(PREGUNTA))).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(within(panel).queryByRole("heading", { name: "Historial" })).not.toBeInTheDocument();
    expect(screen.queryByText(/No puedes ver este historial/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No tienes permiso/)).not.toBeInTheDocument();
    // Solo se hizo la pregunta: la lista completa no se pidió.
    expect(api.expediente).toHaveLength(1);
    // Y el panel sigue siendo el de siempre.
    expect(within(panel).getByRole("button", { name: "Aprobar" })).toBeEnabled();
  });

  it("si no se puede saber (el servidor falla), el bloque sale y deja reintentar", async () => {
    servidor(() => json({ message: "boom" }, 500));
    const user = userEvent.setup();
    abrirConEnlace("?tab=todos");
    render(<ViaticosPage />);

    await user.click(await screen.findByRole("button", { name: /^Autorizar V-0007/ }));
    const panel = await screen.findByRole("dialog", { name: "Revisar viático" });

    expect(await within(panel).findByText("No se pudo traer el historial")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("al cerrar el panel y abrir otro viático, pregunta por el nuevo y no hereda la respuesta", async () => {
    const api = servidor((url) => (url.includes("/Viatico/7") ? json(EXPEDIENTE) : json({ message: "no" }, 404)), [
      PENDIENTE,
      { ...PENDIENTE, id: 10, motivo: "Casetas Atlixco" },
    ]);
    const user = userEvent.setup();
    abrirConEnlace("?tab=todos");
    render(<ViaticosPage />);

    await user.click(await screen.findByRole("button", { name: /^Autorizar V-0007/ }));
    let panel = await screen.findByRole("dialog", { name: "Revisar viático" });
    await within(panel).findByRole("heading", { level: 2, name: "Historial" });
    await user.click(within(panel).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(await screen.findByRole("button", { name: /^Autorizar V-0010/ }));
    panel = await screen.findByRole("dialog", { name: "Revisar viático" });
    await waitFor(() => expect(api.expediente.some((u) => u.includes("/Viatico/10?limite=1"))).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(within(panel).queryByRole("heading", { name: "Historial" })).not.toBeInTheDocument();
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
    abrirConEnlace("?tab=todos");
    render(<ViaticosPage />);

    await user.click(await screen.findByRole("button", { name: /^Autorizar V-0007/ }));
    let panel = await screen.findByRole("dialog", { name: "Revisar viático" });
    await within(panel).findByRole("heading", { level: 2, name: "Historial" });
    await user.click(within(panel).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(await screen.findByRole("button", { name: /^Autorizar V-0007/ }));
    panel = await screen.findByRole("dialog", { name: "Revisar viático" });
    await waitFor(() => expect(api.expediente.filter((u) => u.endsWith("limite=1"))).toHaveLength(2));
    expect(within(panel).queryByRole("heading", { name: "Historial" })).not.toBeInTheDocument();

    await act(async () => contestar(json(EXPEDIENTE)));
    expect(await within(panel).findByRole("heading", { level: 2, name: "Historial" })).toBeInTheDocument();
  });

  it("sin abrir ningún panel no se le pregunta nada al historial", async () => {
    const api = servidor();
    abrirConEnlace("?tab=todos");
    render(<ViaticosPage />);

    await screen.findByRole("button", { name: /^Autorizar V-0007/ });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(api.expediente).toHaveLength(0);
  });
});

describe("viáticos · el enlace ?id= de la bandeja de aprobaciones", () => {
  it("?id= abre el panel de revisión de ese viático en cuanto llega la lista", async () => {
    const api = servidor();
    abrirConEnlace("?id=7&tab=todos");
    render(<ViaticosPage />);

    const panel = await screen.findByRole("dialog", { name: "Revisar viático" });
    expect(within(panel).getByText("Casetas Puebla")).toBeInTheDocument();
    expect(within(panel).getByText(/V-0007/)).toBeInTheDocument();
    // Es el mismo panel de «Autorizar»: con la resolución en «Aprobar» y sin nada escrito.
    expect(within(panel).getByRole("button", { name: "✓ Aprobar" })).toHaveAttribute("aria-pressed", "true");
    expect(await within(panel).findByRole("heading", { level: 2, name: "Historial" })).toBeInTheDocument();
    expect(api.expediente[0]).toContain(PREGUNTA);
  });

  it("el viático del enlace sube al principio de la lista", async () => {
    servidor();
    abrirConEnlace("?id=9&tab=todos");
    render(<ViaticosPage />);

    await screen.findByRole("region", { name: "Solicitudes de viáticos" });
    await waitFor(() => expect(folios()).toEqual(["V-0009", "V-0007", "V-0008"]));
  });

  it("?id= de un viático ya autorizado no abre panel (no hay qué resolver): solo sube al principio", async () => {
    const api = servidor();
    abrirConEnlace("?id=8&tab=todos");
    render(<ViaticosPage />);

    await waitFor(() => expect(folios()).toEqual(["V-0008", "V-0007", "V-0009"]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.expediente).toHaveLength(0);
  });

  it("?highlight= sigue igual: sube el viático y no abre ningún panel", async () => {
    servidor();
    abrirConEnlace("?highlight=9&tab=todos");
    render(<ViaticosPage />);

    await waitFor(() => expect(folios()).toEqual(["V-0009", "V-0007", "V-0008"]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("con los dos en el enlace, ?id= va primero, ?highlight= después, y se abre el de ?id=", async () => {
    servidor();
    abrirConEnlace("?id=7&highlight=9&tab=todos");
    render(<ViaticosPage />);

    const panel = await screen.findByRole("dialog", { name: "Revisar viático" });
    expect(within(panel).getByText("Casetas Puebla")).toBeInTheDocument();
    await waitFor(() => expect(folios()).toEqual(["V-0007", "V-0009", "V-0008"]));
  });

  it("se abre una sola vez: cerrar el panel y recargar la lista no lo vuelve a abrir", async () => {
    const api = servidor();
    const user = userEvent.setup();
    abrirConEnlace("?id=7&tab=todos");
    render(<ViaticosPage />);

    const panel = await screen.findByRole("dialog", { name: "Revisar viático" });
    await user.click(within(panel).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const antes = api.listaDeViaticos();
    await user.click(screen.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(api.listaDeViaticos()).toBeGreaterThan(antes));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([["abc"], ["0"], ["-4"], ["7.5"], [""]])("un ?id=%s que no es un número de viático se ignora", async (valor) => {
    servidor();
    abrirConEnlace(`?id=${valor}&tab=todos`);
    render(<ViaticosPage />);

    await waitFor(() => expect(folios()).toEqual(["V-0007", "V-0008", "V-0009"]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("?id= de un viático que no está en la lista de la persona no abre nada ni rompe la pantalla", async () => {
    servidor();
    abrirConEnlace("?id=999&tab=todos");
    render(<ViaticosPage />);

    await waitFor(() => expect(folios()).toEqual(["V-0007", "V-0008", "V-0009"]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("quien no puede resolver viáticos no recibe el panel de revisión, aunque el viático sea suyo y esté pendiente", async () => {
    const api = servidor(undefined, [{ ...PENDIENTE, usuario: { id: 50, nombre: "Ing. de Soporte" } }]);
    sesion.actual = {
      user: { id: 50, nombre: "Ing. de Soporte", email: "soporte@nexara.mx", token: "jwt", roleKey: "ing_soporte" },
      token: "jwt",
      isContextReady: true,
    };
    abrirConEnlace("?id=7&tab=todos");
    render(<ViaticosPage />);

    await waitFor(() => expect(folios()).toEqual(["V-0007"]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Autorizar/ })).not.toBeInTheDocument();
    expect(api.expediente).toHaveLength(0);
  });
});
