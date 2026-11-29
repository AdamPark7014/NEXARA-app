import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ActivityDetailPage from "./page";
import * as Shell from "@/components/ops/ActivityDetailShell";

/**
 * Edición simultánea (ola 4, motor 3), en la ficha de la actividad: al guardar la edición, la web manda la
 * versión que cargó (`updatedAt`); si la API contesta 409 `EDICION_SIMULTANEA`, lo escrito se queda y sale
 * el aviso con «Ver lo nuevo» (confirma antes) y «Guardar de todos modos» (manda la versión nueva).
 *
 * La cabecera y las pestañas (`ActivityDetailShell`) y los bloques de abajo se sustituyen: aquí solo importa
 * el formulario «Editar actividad», que es el de verdad.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 1, nombre: "Ada Lovelace", isSuperAdmin: true, token: "jwt" }, token: "jwt" }),
}));

// El contexto de la ficha: la prueba pone su propio proveedor y cuenta las recargas.
vi.mock("@/components/ops/ActivityDetailShell", async () => {
  const react = await import("react");
  const Contexto = react.createContext<unknown>(null);
  return {
    __Contexto: Contexto,
    useActivityDetail: () => react.useContext(Contexto),
    quienMira: () => ({ miFila: null, despacho: false, mostrarIniciar: false }),
  };
});

vi.mock("@/lib/evidencia-campos", async (importarOriginal) => ({
  ...(await importarOriginal<typeof import("@/lib/evidencia-campos")>()),
  obtenerCamposEvidencia: async () => [],
}));

// Los bloques que no son el formulario de edición.
const { nada } = vi.hoisted(() => ({ nada: () => ({ default: () => null }) }));
vi.mock("@/components/costos/PreguntaProyecto", nada);
vi.mock("@/components/ops/EquipoEvidencias", () => ({ default: () => null, Visor: () => null }));
vi.mock("@/components/ops/EvidenciaPorCampos", nada);
vi.mock("@/components/ops/HerramientasChecklist", nada);
vi.mock("@/components/erp/CotizacionDeActividad", nada);
vi.mock("@/components/erp/ArchivosDeActividad", nada);
vi.mock("@/components/erp/actividad/ResumenActividad", nada);
vi.mock("@/components/erp/actividad/ComoSeHace", nada);
vi.mock("@/components/erp/RevisionConIA", nada);
vi.mock("@/components/erp/CotizacionAbiertaTarjeta", nada);
vi.mock("@/components/ops/ActivityIssuesPanel", nada);
vi.mock("@/components/ops/AvisoIncumplimiento", nada);
vi.mock("@/components/pizarra/SesionActividad", () => ({ SesionPropia: () => null }));
// Las acciones de la cabecera: lo único que importa es que pinten el botón «Editar» que les llega.
vi.mock("@/components/ops/ActivitySuperiorActions", () => ({
  default: ({ extra }: { extra?: React.ReactNode }) => <div>{extra}</div>,
}));

const VERSION_CARGADA = "2026-11-29T20:00:00.000Z";
const VERSION_AJENA = "2026-11-29T21:05:00.000Z";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function actividad(cambios: Record<string, unknown> = {}) {
  return {
    id: 5,
    anNumber: "AN-0005",
    titulo: "Revisión de cámaras",
    estatus: "Asignada",
    prioridad: "MEDIA",
    descripcion: "Texto de antes.",
    indicaciones: "Llevar escalera.",
    coreKind: "servicio",
    client: { name: "Plaza Norte" },
    updatedAt: VERSION_CARGADA,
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

function servidor(guardar: (n: number) => Response) {
  const llamadas: Llamada[] = [];
  let guardados = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const llamada: Llamada = {
        url: String(input),
        method: (init?.method ?? "GET").toUpperCase(),
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      };
      llamadas.push(llamada);
      if (llamada.method === "PATCH" && llamada.url.endsWith("activities/5")) return guardar(guardados++);
      return json({ message: `Sin respuesta de prueba para ${llamada.method} ${llamada.url}` }, 500);
    }),
  );
  return { parches: () => llamadas.filter((l) => l.method === "PATCH") };
}

/** La ficha de mentira: cada «recargar» trae la siguiente versión de la actividad. */
function renderFicha(versiones: unknown[]) {
  const Contexto = (Shell as unknown as { __Contexto: React.Context<unknown> }).__Contexto;
  const recargas = vi.fn();
  function Marco() {
    const [indice, setIndice] = React.useState(0);
    const reload = React.useCallback(async () => {
      recargas();
      setIndice((i) => Math.min(i + 1, versiones.length - 1));
    }, []);
    return (
      <Contexto.Provider
        value={{
          id: 5,
          activity: versiones[indice],
          loading: false,
          error: null,
          reload,
          core: true,
          hrefs: { detail: "/erp/actividades/5", evidences: "/erp/actividades/5/evidencias", back: "/erp/actividades" },
          actionsSlot: null,
        }}
      >
        <ActivityDetailPage />
      </Contexto.Provider>
    );
  }
  render(<Marco />);
  return { recargas };
}

async function abrirYEscribir(texto: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Editar" }));
  const campo = screen.getByLabelText("Descripción");
  await user.clear(campo);
  await user.type(campo, texto);
  return user;
}

describe("edición simultánea: edición de una actividad", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("al guardar manda la versión que se cargó (updatedAt tal cual) junto con lo editado", async () => {
    const api = servidor(() => json(actividad({ descripcion: "Texto nuevo." })));
    renderFicha([actividad(), actividad({ descripcion: "Texto nuevo.", updatedAt: "2026-11-29T20:30:00.000Z" })]);
    const user = await abrirYEscribir("Texto nuevo.");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(screen.queryByText("Editar actividad")).not.toBeInTheDocument());
    expect(api.parches()).toHaveLength(1);
    expect(api.parches()[0].body).toMatchObject({ descripcion: "Texto nuevo.", estatus: "Asignada", versionEsperada: VERSION_CARGADA });
  });

  it("si la actividad cargada no trae updatedAt, el guardado queda como hoy: sin versionEsperada", async () => {
    const sinVersion = actividad();
    delete (sinVersion as Record<string, unknown>).updatedAt;
    const api = servidor(() => json(sinVersion));
    renderFicha([sinVersion]);
    const user = await abrirYEscribir("Texto nuevo.");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(api.parches()).toHaveLength(1));
    expect(api.parches()[0].body).not.toHaveProperty("versionEsperada");
    expect(api.parches()[0].body).toMatchObject({ descripcion: "Texto nuevo." });
  });

  it("409 de edición simultánea: sale el aviso y el formulario se queda con lo escrito", async () => {
    const api = servidor(() => json(CONFLICTO, 409));
    const { recargas } = renderFicha([actividad()]);
    const user = await abrirYEscribir("Texto nuevo.");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Beto Ruiz cambió este registro a las 3:05 p. m. mientras lo editabas.")).toBeInTheDocument();
    expect(screen.getByLabelText("Descripción")).toHaveValue("Texto nuevo.");
    expect(screen.getByText("Editar actividad")).toBeInTheDocument();
    // No se mezcla con el error genérico y no se recarga nada por su cuenta.
    expect(screen.queryByText("Otra persona cambió este registro.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
    expect(recargas).not.toHaveBeenCalled();
    expect(api.parches()).toHaveLength(1);
  });

  it("un 409 de otra cosa se trata como siempre: el error de la API, sin aviso de edición", async () => {
    servidor(() => json({ statusCode: 409, message: "La actividad ya está cerrada." }, 409));
    renderFicha([actividad()]);
    const user = await abrirYEscribir("Texto nuevo.");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("La actividad ya está cerrada.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar de todos modos" })).not.toBeInTheDocument();
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
  });

  it("«Guardar de todos modos» reenvía lo mismo con la versión nueva y, si sale bien, cierra el formulario", async () => {
    const api = servidor((n) => (n === 0 ? json(CONFLICTO, 409) : json(actividad({ descripcion: "Texto nuevo." }))));
    renderFicha([actividad(), actividad({ descripcion: "Texto nuevo." })]);
    const user = await abrirYEscribir("Texto nuevo.");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(await screen.findByRole("button", { name: "Guardar de todos modos" }));

    await waitFor(() => expect(screen.queryByText("Editar actividad")).not.toBeInTheDocument());
    expect(api.parches()).toHaveLength(2);
    expect(api.parches()[0].body).toMatchObject({ descripcion: "Texto nuevo.", versionEsperada: VERSION_CARGADA });
    expect(api.parches()[1].body).toMatchObject({ descripcion: "Texto nuevo.", versionEsperada: VERSION_AJENA });
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
  });

  it("«Ver lo nuevo» antes confirma que se pierde lo escrito; si se cancela, no se recarga nada", async () => {
    servidor(() => json(CONFLICTO, 409));
    const { recargas } = renderFicha([actividad()]);
    const user = await abrirYEscribir("Texto nuevo.");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));

    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Lo que escribiste en este formulario se pierde. ¿Ver lo nuevo?")).toBeInTheDocument();
    await user.click(within(dialogo).getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Descripción")).toHaveValue("Texto nuevo.");
    expect(screen.getByText(/mientras lo editabas/)).toBeInTheDocument();
    expect(recargas).not.toHaveBeenCalled();
  });

  it("«Ver lo nuevo» confirmado recarga la actividad, cierra el formulario y suelta lo escrito", async () => {
    const api = servidor(() => json(CONFLICTO, 409));
    const { recargas } = renderFicha([actividad(), actividad({ descripcion: "Lo dejó Beto.", updatedAt: VERSION_AJENA })]);
    const user = await abrirYEscribir("Texto nuevo.");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ver lo nuevo" }));

    await waitFor(() => expect(recargas).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText("Editar actividad")).not.toBeInTheDocument());
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
    expect(api.parches()).toHaveLength(1);

    // La siguiente edición parte de lo nuevo y de la versión nueva.
    await user.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByLabelText("Descripción")).toHaveValue("Lo dejó Beto.");
  });

  it("cancelar la edición quita el aviso", async () => {
    servidor(() => json(CONFLICTO, 409));
    renderFicha([actividad()]);
    const user = await abrirYEscribir("Texto nuevo.");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText(/mientras lo editabas/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
    expect(screen.queryByText("Editar actividad")).not.toBeInTheDocument();
  });
});
