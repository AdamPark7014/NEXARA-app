import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProyectoDetallePage from "./page";

/**
 * Edición simultánea (ola 4, motor 3), en el detalle del proyecto: al guardar, la web manda la versión
 * que cargó (`updatedAt`); si la API contesta 409 `EDICION_SIMULTANEA`, lo escrito NO se pierde y sale un
 * aviso con dos salidas: «Ver lo nuevo» (confirma antes) y «Guardar de todos modos» (manda la versión nueva).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useParams: () => ({ id: "7" }),
  usePathname: () => "/erp/proyectos/7",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 1, nombre: "Ada Lovelace", email: "ada@nexara.mx" }, token: "jwt" }),
}));

const ADA = { id: 1, nombre: "Ada Lovelace", email: "ada@nexara.mx" };

/** La versión que la persona cargó y la que dejó la otra persona al guardar. */
const VERSION_CARGADA = "2026-11-29T20:00:00.000Z";
const VERSION_AJENA = "2026-11-29T21:05:00.000Z";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function proyecto(cambios: Record<string, unknown> = {}) {
  return {
    id: 7,
    title: "Videovigilancia Plaza Norte",
    description: "Cámaras en accesos y estacionamiento.",
    objective: "Ver todas las entradas desde la oficina central.",
    scopeSummary: null,
    projectType: "INSTALACION_CCTV",
    siteCount: 2,
    status: "ACTIVE",
    vendorId: 1,
    responsableId: 1,
    clientId: 50,
    startDate: "2026-09-01T00:00:00.000Z",
    endDate: "2026-10-30T00:00:00.000Z",
    actualStartDate: "2026-09-02T00:00:00.000Z",
    actualEndDate: null,
    budgetAmount: 250000,
    currency: "MXN",
    cotizacionId: null,
    cancelReason: null,
    updatedAt: VERSION_CARGADA,
    vendor: ADA,
    responsable: ADA,
    client: { id: 50, name: "Plaza Norte", contactEmail: null, contactPhone: null },
    salesProject: null,
    cotizacion: null,
    milestones: [],
    scopeItems: [],
    requirements: [],
    members: [{ id: 1, userId: 1, role: "RESPONSABLE", rolEtiqueta: "Responsable", user: ADA }],
    documents: [],
    activities: [],
    resumen: {
      salud: "EN_TIEMPO",
      etiqueta: "En tiempo",
      enRiesgo: false,
      diasDeRetraso: 0,
      diasRestantes: 43,
      hitosVencidos: 0,
      motivo: "Todo en orden.",
      avance: { total: 0, cerradas: 0, finalizadas: 0, abiertas: 0, porcentaje: 0, origen: "hitos" },
      requerimientos: { total: 0, cumplidos: 0, pendientes: 0, porcentaje: null },
      estadoEtiqueta: "En curso",
    },
    ...cambios,
  };
}

/** El 409 que prepara la API: el código del contrato y quién lo cambió. */
const CONFLICTO = {
  statusCode: 409,
  message: "Otra persona cambió este registro.",
  codigo: "EDICION_SIMULTANEA",
  actual: { updatedAt: VERSION_AJENA, cambiadoPor: { id: 9, nombre: "Beto Ruiz" } },
};

type Llamada = { url: string; method: string; body: Record<string, unknown> | null };

/**
 * Un servidor de mentira: `lecturas` es lo que responde cada GET del proyecto (la última se repite),
 * `guardar` decide cada PATCH de la cabecera y `estado` cada PATCH del cambio de estado.
 */
function servidor(opciones: {
  lecturas?: unknown[];
  guardar?: (n: number, l: Llamada) => Response;
  estado?: (n: number, l: Llamada) => Response;
}) {
  const lecturas = opciones.lecturas ?? [proyecto()];
  const llamadas: Llamada[] = [];
  let gets = 0;
  let patches = 0;
  let estados = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const llamada: Llamada = {
        url: String(input),
        method: (init?.method ?? "GET").toUpperCase(),
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      };
      llamadas.push(llamada);
      if (llamada.url.endsWith("proyectos/7") && llamada.method === "GET") {
        return json(lecturas[Math.min(gets++, lecturas.length - 1)]);
      }
      if (llamada.url.endsWith("proyectos/7") && llamada.method === "PATCH") {
        return (opciones.guardar ?? (() => json(proyecto())))(patches++, llamada);
      }
      if (llamada.url.endsWith("proyectos/7/estado") && llamada.method === "PATCH") {
        return (opciones.estado ?? (() => json(proyecto())))(estados++, llamada);
      }
      if (llamada.method === "GET") return json([]);
      return json({ message: `Sin respuesta de prueba para ${llamada.method} ${llamada.url}` }, 500);
    }),
  );
  return {
    llamadas,
    parches: () => llamadas.filter((l) => l.method === "PATCH"),
    /** Solo los guardados de la cabecera (PATCH proyectos/7), sin el cambio de estado. */
    cabecera: () => llamadas.filter((l) => l.method === "PATCH" && l.url.endsWith("proyectos/7")),
    // Solo las lecturas del proyecto: «Dinero del proyecto» del Resumen lee `/costos/proyectos/7` aparte.
    lecturas: () => llamadas.filter((l) => l.method === "GET" && l.url.endsWith("proyectos/7") && !l.url.includes("/costos/")),
  };
}

async function abrirEdicionYEscribir(nombre: string) {
  const user = userEvent.setup();
  render(<ProyectoDetallePage />);
  await user.click(await screen.findByRole("button", { name: "Editar datos" }));
  const campo = screen.getByLabelText(/Nombre del proyecto/);
  await user.clear(campo);
  await user.type(campo, nombre);
  return user;
}

describe("edición simultánea: cabecera del proyecto", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("al guardar manda la versión que se cargó (updatedAt tal cual) junto con lo que cambió", async () => {
    const api = servidor({ guardar: () => json(proyecto({ title: "Plaza Norte, fase 2", updatedAt: "2026-11-29T20:30:00.000Z" })) });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Datos del proyecto guardados."));
    expect(api.parches()).toHaveLength(1);
    expect(api.parches()[0].body).toEqual({ title: "Plaza Norte, fase 2", versionEsperada: VERSION_CARGADA });
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
  });

  it("si el proyecto cargado no trae updatedAt, el guardado queda como hoy: sin versionEsperada", async () => {
    const { updatedAt: _fuera, ...sinVersion } = proyecto();
    const api = servidor({ lecturas: [sinVersion], guardar: () => json({ ...sinVersion, title: "Plaza Norte, fase 2" }) });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Datos del proyecto guardados."));
    expect(api.parches()[0].body).toEqual({ title: "Plaza Norte, fase 2" });
  });

  it("409 de edición simultánea: sale el aviso con quién y a qué hora, y lo escrito se queda", async () => {
    const api = servidor({ guardar: () => json(CONFLICTO, 409) });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Beto Ruiz cambió este registro a las 3:05 p. m. mientras lo editabas.")).toBeInTheDocument();
    // El formulario sigue abierto y con lo que se escribió.
    expect(screen.getByLabelText(/Nombre del proyecto/)).toHaveValue("Plaza Norte, fase 2");
    expect(screen.getByRole("button", { name: "Ver lo nuevo" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Guardar de todos modos" })).toBeEnabled();
    // No se mezcla con el error genérico ni con el éxito.
    expect(screen.queryByText("Otra persona cambió este registro.")).not.toBeInTheDocument();
    expect(screen.queryByText("Datos del proyecto guardados.")).not.toBeInTheDocument();
    expect(api.parches()).toHaveLength(1);
  });

  it("sin nombre en la respuesta dice «Alguien más»", async () => {
    servidor({ guardar: () => json({ ...CONFLICTO, actual: { updatedAt: VERSION_AJENA, cambiadoPor: null } }, 409) });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Alguien más cambió este registro a las 3:05 p. m. mientras lo editabas.")).toBeInTheDocument();
  });

  it("un 409 de otra cosa se trata como siempre: el error de la API, sin aviso de edición", async () => {
    servidor({ guardar: () => json({ statusCode: 409, message: "Ya existe un proyecto con ese nombre." }, 409) });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Ya existe un proyecto con ese nombre.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar de todos modos" })).not.toBeInTheDocument();
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
  });

  it("«Guardar de todos modos» reenvía lo mismo con la versión nueva y, si sale bien, cierra el aviso", async () => {
    const api = servidor({
      guardar: (n) =>
        n === 0
          ? json(CONFLICTO, 409)
          : json(proyecto({ title: "Plaza Norte, fase 2", updatedAt: "2026-11-29T21:10:00.000Z" })),
    });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(await screen.findByRole("button", { name: "Guardar de todos modos" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Datos del proyecto guardados."));
    expect(api.parches()).toHaveLength(2);
    expect(api.parches()[0].body).toEqual({ title: "Plaza Norte, fase 2", versionEsperada: VERSION_CARGADA });
    expect(api.parches()[1].body).toEqual({ title: "Plaza Norte, fase 2", versionEsperada: VERSION_AJENA });
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Nombre del proyecto/)).not.toBeInTheDocument();
  });

  it("si alguien lo cambia otra vez antes de que se reenvíe, el aviso vuelve con la hora nueva", async () => {
    servidor({
      guardar: (n) =>
        n === 0
          ? json(CONFLICTO, 409)
          : json({ ...CONFLICTO, actual: { updatedAt: "2026-11-29T21:15:00.000Z", cambiadoPor: { id: 4, nombre: "Carla Díaz" } } }, 409),
    });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(await screen.findByRole("button", { name: "Guardar de todos modos" }));

    expect(await screen.findByText("Carla Díaz cambió este registro a las 3:15 p. m. mientras lo editabas.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Nombre del proyecto/)).toHaveValue("Plaza Norte, fase 2");
  });

  it("«Ver lo nuevo» antes confirma que se pierde lo escrito; si se cancela, no se recarga nada", async () => {
    const api = servidor({ guardar: () => json(CONFLICTO, 409) });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));

    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Lo que escribiste en este formulario se pierde. ¿Ver lo nuevo?")).toBeInTheDocument();
    await user.click(within(dialogo).getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Nombre del proyecto/)).toHaveValue("Plaza Norte, fase 2");
    expect(screen.getByText(/mientras lo editabas/)).toBeInTheDocument();
    expect(api.lecturas()).toHaveLength(1);
  });

  it("«Ver lo nuevo» confirmado recarga el proyecto, suelta lo escrito y cierra el aviso", async () => {
    const api = servidor({
      lecturas: [proyecto(), proyecto({ title: "Plaza Norte (lo cambió Beto)", updatedAt: VERSION_AJENA })],
      guardar: () => json(CONFLICTO, 409),
    });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ver lo nuevo" }));

    expect(await screen.findByRole("heading", { name: "Plaza Norte (lo cambió Beto)" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText(/Nombre del proyecto/)).not.toBeInTheDocument());
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
    expect(api.lecturas()).toHaveLength(2);
    expect(api.parches()).toHaveLength(1);

    // Y la siguiente edición ya parte de la versión nueva.
    await user.click(screen.getByRole("button", { name: "Editar datos" }));
    expect(screen.getByLabelText(/Nombre del proyecto/)).toHaveValue("Plaza Norte (lo cambió Beto)");
  });

  it("si «Ver lo nuevo» no puede leer el proyecto, lo escrito y el aviso se quedan", async () => {
    let lecturas = 0;
    servidor({ guardar: () => json(CONFLICTO, 409) });
    const base = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith("proyectos/7") && (init?.method ?? "GET") === "GET" && ++lecturas > 1) {
          return json({ message: "El servidor tuvo un problema." }, 500);
        }
        return base(input, init);
      }),
    );
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ver lo nuevo" }));

    await waitFor(() => expect(screen.getByText(/No se pudo actualizar el proyecto/)).toBeInTheDocument());
    expect(screen.getByLabelText(/Nombre del proyecto/)).toHaveValue("Plaza Norte, fase 2");
    expect(screen.getByText(/mientras lo editabas/)).toBeInTheDocument();
  });

  it("cancelar la edición quita el aviso", async () => {
    servidor({ guardar: () => json(CONFLICTO, 409) });
    const user = await abrirEdicionYEscribir("Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText(/mientras lo editabas/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Nombre del proyecto/)).not.toBeInTheDocument();
  });
});

describe("edición simultánea: ficha que se completa", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  const sinFicha = (cambios: Record<string, unknown> = {}) =>
    proyecto({
      title: "Plaza",
      ...cambios,
      resumen: {
        ...proyecto().resumen,
        completitud: {
          completo: false,
          nivel: "FICHA",
          fichaOk: false,
          planOk: false,
          listoOk: false,
          faltantes: [{ clave: "nombre_descriptivo", etiqueta: "Nombre descriptivo", ayuda: "Di qué se hace y dónde." }],
        },
      },
    });

  it("lleva la versión, avisa del 409 con lo escrito intacto y «de todos modos» manda la nueva", async () => {
    const api = servidor({
      lecturas: [sinFicha()],
      guardar: (n) => (n === 0 ? json(CONFLICTO, 409) : json(sinFicha({ title: "Videovigilancia Plaza Norte", updatedAt: "2026-11-29T21:10:00.000Z" }))),
    });
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    const campo = await screen.findByLabelText(/Nombre descriptivo/);
    await user.clear(campo);
    await user.type(campo, "Videovigilancia Plaza Norte");
    await user.click(screen.getByRole("button", { name: "Guardar ficha" }));

    expect(await screen.findByText("Beto Ruiz cambió este registro a las 3:05 p. m. mientras lo editabas.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Nombre descriptivo/)).toHaveValue("Videovigilancia Plaza Norte");
    expect(api.parches()[0].body).toEqual({ title: "Videovigilancia Plaza Norte", versionEsperada: VERSION_CARGADA });

    await user.click(screen.getByRole("button", { name: "Guardar de todos modos" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Ficha guardada."));
    expect(api.parches()[1].body).toEqual({ title: "Videovigilancia Plaza Norte", versionEsperada: VERSION_AJENA });
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
  });

  it("«Ver lo nuevo» trae lo que dejó la otra persona aunque los campos de la ficha no hayan cambiado", async () => {
    servidor({
      // La otra persona cambió otra cosa (el presupuesto): el título del servidor sigue siendo «Plaza».
      lecturas: [sinFicha(), sinFicha({ budgetAmount: 300000, updatedAt: VERSION_AJENA })],
      guardar: () => json(CONFLICTO, 409),
    });
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    const campo = await screen.findByLabelText(/Nombre descriptivo/);
    await user.clear(campo);
    await user.type(campo, "Otro nombre que se va a perder");
    await user.click(screen.getByRole("button", { name: "Guardar ficha" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ver lo nuevo" }));

    await waitFor(() => expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument());
    expect(screen.getByLabelText(/Nombre descriptivo/)).toHaveValue("Plaza");
  });
});

describe("edición simultánea: la versión se fija al abrir «Editar datos»", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  /** Ada abre la edición, cambia solo la descripción y luego pone el proyecto en pausa desde la cabecera. */
  async function editarDescripcionYPausar() {
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);
    await user.click(await screen.findByRole("button", { name: "Editar datos" }));
    const descripcion = screen.getByLabelText("Descripción");
    await user.clear(descripcion);
    await user.type(descripcion, "Cámaras y control de acceso.");
    await user.click(await screen.findByRole("button", { name: "Más acciones del proyecto" }));
    await user.click(screen.getByRole("menuitem", { name: "Poner en pausa" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Poner en pausa" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Proyecto en pausa."));
    return user;
  }

  it("si otra persona cambió algo y luego Ada cambia el estado, el guardado va con la versión del inicio y no revierte lo ajeno", async () => {
    const VERSION_DEL_ESTADO = "2026-11-29T21:20:00.000Z";
    const api = servidor({
      // Beto cambió el objetivo (versión ajena). Al pausar, la respuesta ya trae lo de Beto y una versión más nueva.
      estado: () => json(proyecto({ status: "ON_HOLD", objective: "Objetivo nuevo de Beto", updatedAt: VERSION_DEL_ESTADO })),
      guardar: () => json(CONFLICTO, 409),
    });
    const user = await editarDescripcionYPausar();
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Beto Ruiz cambió este registro a las 3:05 p. m. mientras lo editabas.")).toBeInTheDocument();
    // Solo viaja lo que Ada cambió (no el objetivo viejo que sigue en su formulario) y con la versión que cargó.
    expect(api.cabecera()).toHaveLength(1);
    expect(api.cabecera()[0].body).toEqual({ description: "Cámaras y control de acceso.", versionEsperada: VERSION_CARGADA });
    expect(screen.getByLabelText("Descripción")).toHaveValue("Cámaras y control de acceso.");
  });

  it("«Guardar de todos modos» tampoco revierte lo ajeno: manda la versión nueva y solo lo que Ada cambió", async () => {
    const api = servidor({
      estado: () => json(proyecto({ status: "ON_HOLD", objective: "Objetivo nuevo de Beto", updatedAt: "2026-11-29T21:20:00.000Z" })),
      guardar: (n) => (n === 0 ? json(CONFLICTO, 409) : json(proyecto({ status: "ON_HOLD", updatedAt: "2026-11-29T21:30:00.000Z" }))),
    });
    const user = await editarDescripcionYPausar();
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(await screen.findByRole("button", { name: "Guardar de todos modos" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Datos del proyecto guardados."));
    expect(api.cabecera()).toHaveLength(2);
    expect(api.cabecera()[1].body).toEqual({ description: "Cámaras y control de acceso.", versionEsperada: VERSION_AJENA });
  });

  it("si lo único que cambió fue el estado (lo hizo Ada), la versión avanza y no hay choque consigo misma", async () => {
    const VERSION_DEL_ESTADO = "2026-11-29T21:20:00.000Z";
    const api = servidor({
      // El estado no es un campo del formulario: el proyecto nuevo trae lo mismo y una versión más nueva.
      estado: () => json(proyecto({ status: "ON_HOLD", updatedAt: VERSION_DEL_ESTADO })),
      guardar: (_n, l) =>
        l.body?.versionEsperada === VERSION_DEL_ESTADO
          ? json(proyecto({ status: "ON_HOLD", description: "Cámaras y control de acceso.", updatedAt: "2026-11-29T21:25:00.000Z" }))
          : json(CONFLICTO, 409),
    });
    const user = await editarDescripcionYPausar();
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Datos del proyecto guardados."));
    expect(api.cabecera()).toHaveLength(1);
    expect(api.cabecera()[0].body).toEqual({ description: "Cámaras y control de acceso.", versionEsperada: VERSION_DEL_ESTADO });
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
  });

  it("cada vez que se abre la edición parte de la versión que tiene el proyecto en ese momento", async () => {
    const api = servidor({
      estado: () => json(proyecto({ status: "ON_HOLD", updatedAt: "2026-11-29T21:20:00.000Z" })),
      guardar: () => json(proyecto({ status: "ON_HOLD", title: "Plaza Norte, fase 2", updatedAt: "2026-11-29T21:40:00.000Z" })),
    });
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);
    // Primero se pone en pausa sin abrir la edición: el proyecto ya está en la versión del estado.
    await user.click(await screen.findByRole("button", { name: "Más acciones del proyecto" }));
    await user.click(screen.getByRole("menuitem", { name: "Poner en pausa" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Poner en pausa" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Proyecto en pausa."));

    await user.click(screen.getByRole("button", { name: "Editar datos" }));
    const campo = screen.getByLabelText(/Nombre del proyecto/);
    await user.clear(campo);
    await user.type(campo, "Plaza Norte, fase 2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Datos del proyecto guardados."));
    expect(api.cabecera()[0].body).toEqual({ title: "Plaza Norte, fase 2", versionEsperada: "2026-11-29T21:20:00.000Z" });
  });
});

describe("edición simultánea: «Hacer responsable» en la pestaña Equipo", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  const BETO = { id: 9, nombre: "Beto Ruiz", email: "beto@nexara.mx" };
  const miembro = (id: number, user: typeof ADA, role: string, rolEtiqueta: string) => ({ id, userId: user.id, role, rolEtiqueta, user });

  it("guarda sin versionEsperada: esa pestaña no tiene aviso de conflicto, y con versión vieja daría un error sin salida", async () => {
    const api = servidor({
      lecturas: [proyecto({ members: [miembro(1, ADA, "RESPONSABLE", "Responsable"), miembro(2, BETO, "INGENIERO", "Ingeniero")] })],
      // Como haría la API con la regla activa: cualquier versión que no sea la actual (aquí, ninguna lo es) da 409.
      guardar: (_n, l) =>
        l.body && "versionEsperada" in l.body
          ? json(CONFLICTO, 409)
          : json(
              proyecto({
                responsableId: 9,
                responsable: BETO,
                updatedAt: "2026-11-29T21:50:00.000Z",
                members: [miembro(1, ADA, "COORDINADOR", "Coordinador"), miembro(2, BETO, "RESPONSABLE", "Responsable")],
              }),
            ),
    });
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    await user.click(await screen.findByRole("tab", { name: /^Trabajo$/ }));
    await user.click(await screen.findByRole("button", { name: /^Equipo/ }));
    await user.click(await screen.findByRole("button", { name: "Hacer responsable" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Hacer responsable" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Beto Ruiz es ahora el responsable."));
    expect(api.cabecera()).toHaveLength(1);
    expect(api.cabecera()[0].body).toEqual({ responsableId: 9 });
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
  });
});
