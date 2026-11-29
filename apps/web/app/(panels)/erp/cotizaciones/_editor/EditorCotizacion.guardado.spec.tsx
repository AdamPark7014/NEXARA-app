import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CotizacionDetalle } from "@/lib/cotizaciones-api";
import { EVENTO_COTIZACION_GUARDADA } from "../[id]/eventos";
import EditorCotizacion from "./EditorCotizacion";

/**
 * El editor autoguarda, y cada guardado tiene que cuidar dos cosas:
 *
 *  1. Avisar al historial (`nexara:cotizacion-guardada`) cuando de verdad se guardó.
 *  2. Edición simultánea: mandar `versionEsperada` (el `updatedAt` desde el que se edita) y encadenarla, de modo que un
 *     guardado propio jamás choque contra el anterior; y, si la API contesta 409 `EDICION_SIMULTANEA`, detener el
 *     autoguardado sin perder lo escrito y dejar elegir «Ver lo nuevo» o «Guardar de todos modos».
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/cotizaciones/7",
  useSearchParams: () => new URLSearchParams(""),
  useParams: () => ({ id: "7" }),
}));

const USUARIO = { id: 1, nombre: "Persona Demo" };
vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: USUARIO, token: "jwt" }),
}));

const TERMINOS = {
  modalidad: "SUMINISTRO",
  titulo: "Términos y condiciones",
  lineas: [],
  partes: [{ clave: "pago", titulo: "Forma de pago", texto: "Se requiere un 50 % de anticipo.", personalizado: false }],
};

/** La versión con que se abre la cotización y la que dejó la otra persona al guardar. */
const VERSION_ABIERTA = "2026-11-29T20:00:00.000Z";
const VERSION_AJENA = "2026-11-29T21:05:00.000Z";
/** Lo que contesta la API en su guardado número `n`: cada uno deja un `updatedAt` más nuevo (también que el de la otra persona). */
const versionDelGuardado = (n: number) => new Date(Date.parse(VERSION_ABIERTA) + n * 90 * 60 * 1000).toISOString();

const DETALLE = {
  id: 7,
  folio: "NEX-PD00000000-0007",
  quoteNumber: "NEX-PD00000000-0007",
  folioBase: "NEX-PD00000000-0007",
  conNomenclatura: true,
  necesitaRefolio: false,
  estado: "BORRADOR",
  estadoEtiqueta: "Borrador",
  bloqueada: false,
  segmento: "COMERCIAL",
  segmentoEtiqueta: "Comercial",
  revision: 1,
  issueDate: "2026-09-18T00:00:00.000Z",
  validUntil: "2026-10-03T00:00:00.000Z",
  clientName: "Cliente Demo",
  salesClientId: 7,
  clientEmail: "compras@example.com",
  clientPhone: "222 000 0000",
  projectName: "Renovación del CCTV",
  scope: "",
  objetivo: "",
  objetivoPartes: { intro: "", beneficios: [], cierre: "" },
  objetivoSugerido: { intro: "", beneficios: [], cierre: "" },
  alcanceBloques: [],
  planos: [],
  depositPercent: 50,
  currency: "MXN",
  subtotal: 200,
  taxTotal: 32,
  total: 232,
  incluyeInstalacion: false,
  terminos: TERMINOS,
  terminosBase: TERMINOS,
  grupos: [],
  totalesPorGrupo: { EQUIPOS: 200, MATERIALES: 0, MANO_DE_OBRA: 0 },
  items: [{ id: 1, name: "Cámara bala 2 MP", unit: "Pieza", qty: 2, unitPrice: 100, discount: 0, tax: 16 }],
  elaboro: { id: 1, nombre: "Persona Demo", clave: "PD00000000", siglas: "PD" },
  participantes: [],
  actividades: [],
  updatedAt: VERSION_ABIERTA,
} as unknown as CotizacionDetalle;

const SIN_VERSION = { ...DETALLE, updatedAt: undefined } as unknown as CotizacionDetalle;

/** El 409 que prepara la API con la regla activa: el código del contrato y quién lo cambió. */
const CONFLICTO = {
  statusCode: 409,
  message: "Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.",
  codigo: "EDICION_SIMULTANEA",
  actual: { updatedAt: VERSION_AJENA, cambiadoPor: { id: 9, nombre: "Beto Ruiz" } },
};

const json = (cuerpo: unknown, status = 200): Response =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

type Llamada = { url: string; method: string; body: Record<string, unknown> | null };
const esGuardado = (l: Llamada) => l.method === "PUT" && /cotizaciones\/7$/.test(l.url);

/**
 * Un servidor de mentira. `guardar` decide cada PUT (recibe su número, desde 1); por omisión contesta 200 con el
 * `updatedAt` de ese guardado. `lectura` es lo que responde el detalle (`GET cotizaciones/core/7`).
 */
function servidor(
  opciones: {
    guardar?: (n: number, llamada: Llamada) => Response | Promise<Response>;
    lectura?: () => unknown;
  } = {},
) {
  const llamadas: Llamada[] = [];
  let guardados = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const url = String(typeof entrada === "string" || entrada instanceof URL ? entrada : entrada.url);
      const llamada: Llamada = {
        url,
        method: (init?.method ?? "GET").toUpperCase(),
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      };
      llamadas.push(llamada);
      // Alta de la cotización nueva: no lleva versión, y contesta la primera.
      if (llamada.method === "POST" && /\/cotizaciones$/.test(url)) {
        return json({ id: 7, quoteNumber: DETALLE.quoteNumber, salesClientId: null, updatedAt: VERSION_ABIERTA }, 201);
      }
      if (esGuardado(llamada)) {
        guardados += 1;
        if (opciones.guardar) return opciones.guardar(guardados, llamada);
        return json({ id: 7, quoteNumber: DETALLE.quoteNumber, salesClientId: 7, updatedAt: versionDelGuardado(guardados) });
      }
      if (/cotizaciones\/core\/7$/.test(url)) return json(opciones.lectura ? opciones.lectura() : DETALLE);
      return json([]);
    }),
  );
  return { llamadas, guardados: () => llamadas.filter(esGuardado) };
}

const campoTitulo = () => screen.getByLabelText("Título del proyecto") as HTMLTextAreaElement;
const escribir = (valor: string) => fireEvent.change(campoTitulo(), { target: { value: valor } });
/** Deja pasar el tiempo (el autoguardado espera 1.2 s sin escribir) y que lo pendiente termine. */
const pasar = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const ESPERA_AUTOGUARDADO = 1300;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("EditorCotizacion · la versión que viaja al guardar", () => {
  it("el primer autoguardado manda el updatedAt con que se abrió, y solo lo que cambió", async () => {
    const api = servidor();
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Renovación del CCTV 2");
    await pasar(ESPERA_AUTOGUARDADO);

    expect(api.guardados()).toHaveLength(1);
    expect(api.guardados()[0].body).toEqual({ projectName: "Renovación del CCTV 2", versionEsperada: VERSION_ABIERTA });
  });

  it("se encadena: cada guardado manda el updatedAt que contestó el anterior, nunca el de la apertura", async () => {
    const api = servidor();
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Uno");
    await pasar(ESPERA_AUTOGUARDADO);
    escribir("Uno dos");
    await pasar(ESPERA_AUTOGUARDADO);
    escribir("Uno dos tres");
    await pasar(ESPERA_AUTOGUARDADO);

    const versiones = api.guardados().map((l) => l.body?.versionEsperada);
    expect(versiones).toEqual([VERSION_ABIERTA, versionDelGuardado(1), versionDelGuardado(2)]);
    // Ningún aviso de choque contra uno mismo.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/Ver lo nuevo/)).not.toBeInTheDocument();
  });

  it("la lectura que sigue a un guardado no cambia la versión: si otra persona guardó justo en medio, el siguiente guardado lo avisará", async () => {
    // Entre el guardado y la lectura que lo sigue, otra persona guardó: el detalle trae un `updatedAt` más nuevo que el del
    // guardado. La versión sigue siendo la del guardado propio; la API verá la diferencia y contestará 409.
    const despuesDeOtraPersona = new Date(Date.parse(versionDelGuardado(1)) + 5000).toISOString();
    const api = servidor({ lectura: () => ({ ...DETALLE, updatedAt: despuesDeOtraPersona }) });
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Uno");
    await pasar(ESPERA_AUTOGUARDADO);
    escribir("Uno dos");
    await pasar(ESPERA_AUTOGUARDADO);

    expect(api.guardados().map((l) => l.body?.versionEsperada)).toEqual([VERSION_ABIERTA, versionDelGuardado(1)]);
  });

  it("lo que se escribe mientras un guardado va en camino sale después, con la versión que contestó el primero", async () => {
    let soltarPrimero: (r: Response) => void = () => undefined;
    const primero = new Promise<Response>((resolver) => (soltarPrimero = resolver));
    const api = servidor({
      guardar: (n) => (n === 1 ? primero : json({ id: 7, quoteNumber: "x", salesClientId: 7, updatedAt: versionDelGuardado(n) })),
    });
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Uno");
    await pasar(ESPERA_AUTOGUARDADO);
    expect(api.guardados()).toHaveLength(1);

    // El primero sigue en camino y la persona sigue escribiendo: no sale un segundo guardado a la vez.
    escribir("Uno dos");
    await pasar(ESPERA_AUTOGUARDADO * 2);
    expect(api.guardados()).toHaveLength(1);

    soltarPrimero(json({ id: 7, quoteNumber: "x", salesClientId: 7, updatedAt: versionDelGuardado(1) }));
    await pasar(ESPERA_AUTOGUARDADO * 2);

    expect(api.guardados().map((l) => l.body?.versionEsperada)).toEqual([VERSION_ABIERTA, versionDelGuardado(1)]);
    expect(api.guardados()[1].body?.projectName).toBe("Uno dos");
    expect(screen.queryByText(/Ver lo nuevo/)).not.toBeInTheDocument();
  });

  it("sin updatedAt no se manda el campo, ni al abrir ni después de guardar", async () => {
    const api = servidor({
      lectura: () => SIN_VERSION,
      guardar: () => json({ id: 7, quoteNumber: "x", salesClientId: 7 }),
    });
    render(<EditorCotizacion inicial={SIN_VERSION} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Uno");
    await pasar(ESPERA_AUTOGUARDADO);
    escribir("Uno dos");
    await pasar(ESPERA_AUTOGUARDADO);

    expect(api.guardados()).toHaveLength(2);
    for (const guardado of api.guardados()) expect(guardado.body).not.toHaveProperty("versionEsperada");
    expect(api.guardados()[0].body).toEqual({ projectName: "Uno" });
  });

  it("si el guardado no devuelve updatedAt, el siguiente no manda una versión vieja (chocaría contra uno mismo)", async () => {
    const api = servidor({
      lectura: () => SIN_VERSION,
      guardar: (n) =>
        n === 1
          ? json({ id: 7, quoteNumber: "x", salesClientId: 7 })
          : json({ id: 7, quoteNumber: "x", salesClientId: 7, updatedAt: versionDelGuardado(n) }),
    });
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Uno");
    await pasar(ESPERA_AUTOGUARDADO);
    escribir("Uno dos");
    await pasar(ESPERA_AUTOGUARDADO);

    expect(api.guardados()[0].body?.versionEsperada).toBe(VERSION_ABIERTA);
    expect(api.guardados()[1].body).not.toHaveProperty("versionEsperada");
  });

  it("una cotización nueva: el alta no lleva versión y los guardados que siguen parten de la que contestó el alta", async () => {
    const api = servidor();
    render(<EditorCotizacion inicial={null} />);

    fireEvent.change(await screen.findByPlaceholderText("Buscar o escribir cliente"), { target: { value: "Plaza Sur" } });
    await pasar(ESPERA_AUTOGUARDADO);
    const altas = api.llamadas.filter((l) => l.method === "POST" && /\/cotizaciones$/.test(l.url));
    expect(altas).toHaveLength(1);
    expect(altas[0].body).not.toHaveProperty("versionEsperada");
    expect(api.guardados()).toHaveLength(0);

    escribir("Cámaras en la bodega");
    await pasar(ESPERA_AUTOGUARDADO);
    expect(api.guardados()).toHaveLength(1);
    expect(api.guardados()[0].body).toEqual({ projectName: "Cámaras en la bodega", versionEsperada: VERSION_ABIERTA });

    escribir("Cámaras en la bodega norte");
    await pasar(ESPERA_AUTOGUARDADO);
    expect(api.guardados()[1].body?.versionEsperada).toBe(versionDelGuardado(1));
  });

  it("retomar una cotización enviada no manda versión, pero la siguiente edición sigue desde la que contestó la API", async () => {
    const ENVIADA = {
      ...DETALLE,
      estado: "ENVIADA",
      estadoEtiqueta: "Enviada",
      bloqueada: true,
      sentAt: "2026-11-28T18:00:00.000Z",
      sentToEmail: "compras@example.com",
      hilo: null,
    } as unknown as CotizacionDetalle;
    let retomada = false;
    const api = servidor({
      lectura: () => (retomada ? { ...DETALLE, updatedAt: versionDelGuardado(1) } : ENVIADA),
      guardar: (n) => {
        retomada = true;
        return json({ id: 7, quoteNumber: "x", salesClientId: 7, updatedAt: versionDelGuardado(n) });
      },
    });
    render(<EditorCotizacion inicial={ENVIADA} />);

    await userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) }).click(
      await screen.findByRole("button", { name: /Crear revisión R2/ }),
    );
    await waitFor(() => expect(api.guardados()).toHaveLength(1));
    expect(api.guardados()[0].body).toEqual({ status: "BORRADOR" });

    escribir("Con la revisión");
    await pasar(ESPERA_AUTOGUARDADO);
    expect(api.guardados()).toHaveLength(2);
    expect(api.guardados()[1].body).toEqual({ projectName: "Con la revisión", versionEsperada: versionDelGuardado(1) });
  });
});

describe("EditorCotizacion · avisa al historial cuando guarda", () => {
  function escuchar() {
    const avisos: Array<{ id?: number | null } | null | undefined> = [];
    const alAvisar = (ev: Event) => avisos.push((ev as CustomEvent).detail);
    window.addEventListener(EVENTO_COTIZACION_GUARDADA, alAvisar);
    return { avisos, dejar: () => window.removeEventListener(EVENTO_COTIZACION_GUARDADA, alAvisar) };
  }

  it("dispara nexara:cotizacion-guardada después de cada guardado, con el id de la cotización", async () => {
    servidor();
    const oyente = escuchar();
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");
    expect(oyente.avisos).toHaveLength(0);

    escribir("Uno");
    await pasar(ESPERA_AUTOGUARDADO);
    expect(oyente.avisos).toEqual([{ id: 7 }]);

    escribir("Uno dos");
    await pasar(ESPERA_AUTOGUARDADO);
    expect(oyente.avisos).toEqual([{ id: 7 }, { id: 7 }]);
    oyente.dejar();
  });

  it("también cuando se guarda con Ctrl+S, sin esperar al autoguardado", async () => {
    servidor();
    const oyente = escuchar();
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Uno");
    await act(async () => {
      fireEvent.keyDown(window, { key: "s", ctrlKey: true });
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(oyente.avisos).toEqual([{ id: 7 }]);
    oyente.dejar();
  });

  it("un guardado que falla no avisa: no dejó nada nuevo en el historial", async () => {
    servidor({ guardar: () => json({ message: "Internal server error" }, 500) });
    const oyente = escuchar();
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Uno");
    await pasar(ESPERA_AUTOGUARDADO);

    expect(await screen.findByText(/No se guardó/)).toBeInTheDocument();
    expect(oyente.avisos).toHaveLength(0);
    oyente.dejar();
  });

  it("un 409 de edición simultánea tampoco avisa: no se guardó nada", async () => {
    servidor({ guardar: () => json(CONFLICTO, 409) });
    const oyente = escuchar();
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Uno");
    await pasar(ESPERA_AUTOGUARDADO);

    expect(await screen.findByText(/cambió este registro/)).toBeInTheDocument();
    expect(oyente.avisos).toHaveLength(0);
    oyente.dejar();
  });
});

describe("EditorCotizacion · otra persona guardó mientras se editaba (409)", () => {
  /** Un guardado que choca: lo escrito queda en pantalla y el aviso sale arriba. */
  async function conChoque(opciones: Parameters<typeof servidor>[0] = {}) {
    const api = servidor({ guardar: (n) => (n === 1 ? json(CONFLICTO, 409) : json({ id: 7, quoteNumber: "x", salesClientId: 7, updatedAt: versionDelGuardado(n) })), ...opciones });
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");
    escribir("Lo que escribí yo");
    await pasar(ESPERA_AUTOGUARDADO);
    const aviso = await screen.findByText(/Beto Ruiz cambió este registro/);
    return { api, aviso };
  }

  it("dice quién y a qué hora (hora de México), y lo escrito se queda", async () => {
    const { aviso } = await conChoque();
    expect(aviso).toHaveTextContent("Beto Ruiz cambió este registro a las 3:05 p. m. mientras lo editabas.");
    expect(screen.getByRole("button", { name: "Ver lo nuevo" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Guardar de todos modos" })).toBeEnabled();
    expect(campoTitulo().value).toBe("Lo que escribí yo");
  });

  it("si ningún nombre firma el cambio, el aviso sale igual y dice «Alguien más» (la pantalla no puede saber si fue un proceso)", async () => {
    // `cambiadoPor: null` es lo que contesta la API cuando el cambio no dejó huella en el historial. Puede ser un
    // proceso del sistema o una persona sin firma: esta pantalla no lo distingue y no lo calla, porque un choque real
    // se pisaría sin aviso. Si un proceso mueve la versión sin que nadie edite, se arregla en la API (no moverla), no aquí.
    const sinNombre = { ...CONFLICTO, actual: { updatedAt: VERSION_AJENA, cambiadoPor: null } };
    const api = servidor({
      guardar: (n) => (n === 1 ? json(sinNombre, 409) : json({ id: 7, quoteNumber: "x", salesClientId: 7, updatedAt: versionDelGuardado(n) })),
    });
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");
    escribir("Lo que escribí yo");
    await pasar(ESPERA_AUTOGUARDADO);

    const aviso = await screen.findByText(/Alguien más cambió este registro a las 3:05/);
    expect(aviso).toHaveTextContent("Alguien más cambió este registro a las 3:05 p. m. mientras lo editabas.");
    expect(screen.getByRole("button", { name: "Ver lo nuevo" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Guardar de todos modos" })).toBeEnabled();
    // Sin pisar a nadie ni perder lo escrito: un solo intento, detenido, y el texto sigue en pantalla.
    escribir("Lo que escribí yo, y más");
    await pasar(ESPERA_AUTOGUARDADO * 2);
    expect(api.guardados()).toHaveLength(1);
    expect(campoTitulo().value).toBe("Lo que escribí yo, y más");
  });

  it("el autoguardado se detiene: seguir escribiendo no manda más guardados", async () => {
    const { api } = await conChoque();
    expect(api.guardados()).toHaveLength(1);
    expect(screen.getByText("En pausa: otra persona cambió esta cotización")).toBeInTheDocument();

    escribir("Lo que escribí yo, y más");
    await pasar(ESPERA_AUTOGUARDADO * 3);

    expect(api.guardados()).toHaveLength(1);
    expect(campoTitulo().value).toBe("Lo que escribí yo, y más");
    // Con el choque sin resolver, «Reintentar» no sirve de nada: el autoguardado sigue detenido.
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("«Guardar de todos modos» manda lo escrito con la versión nueva y el aviso se va", async () => {
    const { api } = await conChoque();
    escribir("Lo que escribí yo, y más");

    fireEvent.click(screen.getByRole("button", { name: "Guardar de todos modos" }));
    await pasar(100);

    await waitFor(() => expect(api.guardados()).toHaveLength(2));
    expect(api.guardados()[1].body).toEqual({ projectName: "Lo que escribí yo, y más", versionEsperada: VERSION_AJENA });
    await waitFor(() => expect(screen.queryByText(/Beto Ruiz cambió este registro/)).not.toBeInTheDocument());
    expect(campoTitulo().value).toBe("Lo que escribí yo, y más");
    expect(screen.getByText("Listo: se guardó lo que escribiste.")).toBeInTheDocument();

    // Y el autoguardado vuelve a la normalidad: el siguiente sigue la versión del guardado que acaba de pasar.
    escribir("Lo que escribí yo, y más, y otra vez");
    await pasar(ESPERA_AUTOGUARDADO);
    expect(api.guardados()).toHaveLength(3);
    expect(api.guardados()[2].body?.versionEsperada).toBe(versionDelGuardado(2));
  });

  it("«Guardar de todos modos» sin la versión nueva (la API no la dijo) manda sin versión", async () => {
    const sinActual = { ...CONFLICTO, actual: { cambiadoPor: { id: 9, nombre: "Beto Ruiz" } } };
    const api = servidor({
      guardar: (n) => (n === 1 ? json(sinActual, 409) : json({ id: 7, quoteNumber: "x", salesClientId: 7, updatedAt: versionDelGuardado(n) })),
    });
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");
    escribir("Lo que escribí yo");
    await pasar(ESPERA_AUTOGUARDADO);
    await screen.findByText(/Beto Ruiz cambió este registro mientras lo editabas/);

    fireEvent.click(screen.getByRole("button", { name: "Guardar de todos modos" }));
    await pasar(100);

    await waitFor(() => expect(api.guardados()).toHaveLength(2));
    expect(api.guardados()[1].body).toEqual({ projectName: "Lo que escribí yo" });
  });

  it("«Ver lo nuevo» pide confirmar; al confirmar se lee lo que guardó la otra persona y se suelta lo escrito", async () => {
    const loNuevo = { ...DETALLE, projectName: "Título que dejó Beto", updatedAt: VERSION_AJENA } as unknown as CotizacionDetalle;
    let yaGuardoBeto = false;
    const { api } = await conChoque({
      lectura: () => (yaGuardoBeto ? loNuevo : DETALLE),
      guardar: (n) => {
        if (n === 1) {
          yaGuardoBeto = true;
          return json(CONFLICTO, 409);
        }
        return json({ id: 7, quoteNumber: "x", salesClientId: 7, updatedAt: versionDelGuardado(n) });
      },
    });
    const usuario = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });

    await usuario.click(screen.getByRole("button", { name: "Ver lo nuevo" }));
    const confirmacion = await screen.findByRole("alertdialog");
    expect(confirmacion).toHaveTextContent("Lo que escribiste en este formulario se pierde");
    // Todavía no se soltó nada.
    expect(campoTitulo().value).toBe("Lo que escribí yo");

    await usuario.click(within(confirmacion).getByRole("button", { name: "Ver lo nuevo" }));

    await waitFor(() => expect(campoTitulo().value).toBe("Título que dejó Beto"));
    expect(screen.queryByText(/Beto Ruiz cambió este registro/)).not.toBeInTheDocument();
    expect(screen.getByText("Listo: ves lo que guardó la otra persona.")).toBeInTheDocument();

    // Lo leído es la base nueva: no hay nada pendiente y el siguiente guardado parte de la versión de lo leído.
    await pasar(ESPERA_AUTOGUARDADO * 2);
    expect(api.guardados()).toHaveLength(1);
    escribir("Título que dejó Beto, con mi cambio");
    await pasar(ESPERA_AUTOGUARDADO);
    expect(api.guardados()).toHaveLength(2);
    expect(api.guardados()[1].body).toEqual({ projectName: "Título que dejó Beto, con mi cambio", versionEsperada: VERSION_AJENA });
  });

  it("si se cancela la confirmación de «Ver lo nuevo», todo se queda como estaba", async () => {
    const { api } = await conChoque();
    const usuario = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });

    await usuario.click(screen.getByRole("button", { name: "Ver lo nuevo" }));
    await usuario.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByText(/Beto Ruiz cambió este registro/)).toBeInTheDocument();
    expect(campoTitulo().value).toBe("Lo que escribí yo");
    expect(api.guardados()).toHaveLength(1);
  });

  it("si no se puede leer lo nuevo, lo escrito y el aviso se quedan", async () => {
    let fallar = false;
    const { api } = await conChoque({
      lectura: () => DETALLE,
      guardar: (n) => {
        if (n === 1) {
          fallar = true;
          return json(CONFLICTO, 409);
        }
        return json({ id: 7, quoteNumber: "x", salesClientId: 7, updatedAt: versionDelGuardado(n) });
      },
    });
    // La lectura del detalle falla a partir de ahora.
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (entrada, init) => {
      const url = String(typeof entrada === "string" || entrada instanceof URL ? entrada : (entrada as Request).url);
      if (fallar && /cotizaciones\/core\/7$/.test(url)) return json({ message: "Internal server error" }, 500);
      return original(entrada, init);
    });
    const usuario = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });

    await usuario.click(screen.getByRole("button", { name: "Ver lo nuevo" }));
    await usuario.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ver lo nuevo" }));

    await waitFor(() => expect(screen.getByText(/Lo que escribiste sigue aquí/)).toBeInTheDocument());
    expect(screen.getByText(/El servidor tuvo un problema/)).toBeInTheDocument();
    expect(screen.getByText(/Beto Ruiz cambió este registro/)).toBeInTheDocument();
    expect(campoTitulo().value).toBe("Lo que escribí yo");
    expect(api.guardados()).toHaveLength(1);
  });

  it("otro 409 (que no es edición simultánea) se trata como siempre: sin aviso de choque", async () => {
    servidor({ guardar: () => json({ statusCode: 409, message: "Ya existe una cotización con ese folio." }, 409) });
    render(<EditorCotizacion inicial={DETALLE} />);
    await screen.findByLabelText("Título del proyecto");

    escribir("Uno");
    await pasar(ESPERA_AUTOGUARDADO);

    expect(await screen.findByText(/No se guardó: Ya existe una cotización con ese folio\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver lo nuevo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar de todos modos" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("un choque no cuenta como guardado: lo escrito sigue pendiente (el navegador avisará al salir)", async () => {
    await conChoque();
    const sinGuardar = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(sinGuardar);
    expect(sinGuardar.defaultPrevented).toBe(true);
  });
});
