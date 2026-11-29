import React from "react";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EVENTO_COTIZACION_GUARDADA, ESPERA_REFRESCO_HISTORIAL_MS } from "./eventos";
import CotizacionDetallePage from "./page";

/**
 * El historial de una cotización va debajo del editor: no estorba lo que se edita y no se pide
 * hasta que la cotización ya cargó.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/cotizaciones/7",
  useSearchParams: () => new URLSearchParams(""),
  useParams: () => ({ id: "7" }),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 1, nombre: "Luis Joel Aguilar" }, token: "jwt" }),
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const TERMINOS = {
  modalidad: "SUMINISTRO",
  titulo: "Términos y condiciones",
  lineas: [],
  partes: [{ clave: "pago", titulo: "Forma de pago", texto: "Se requiere un 50 % de anticipo.", personalizado: false }],
};

const DETALLE = {
  id: 7,
  folio: "NEX-LJ75100126-0007",
  quoteNumber: "NEX-LJ75100126-0007",
  folioBase: "NEX-LJ75100126-0007",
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
  clientName: "Plaza Norte",
  salesClientId: 7,
  clientEmail: "compras@plazanorte.mx",
  clientPhone: "222 123 4567",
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
  elaboro: { id: 1, nombre: "Luis Joel Aguilar", clave: "LJ75100126", siglas: "LJ" },
  participantes: [
    { userId: 1, nombre: "Luis Joel Aguilar", clave: "LJ75100126", siglas: "LJ", rol: "ELABORO", rolEtiqueta: "Elaboró", at: "2026-09-18T00:00:00.000Z" },
  ],
  actividades: [],
};

const EXPEDIENTE = {
  tipo: "Cotizacion",
  registroId: 7,
  puedeComentar: true,
  entradas: [
    {
      id: 91,
      at: "2026-11-27T14:02:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 1, nombre: "Luis Joel Aguilar" },
      titulo: "cambió el anticipo",
      campos: [{ campo: "depositPercent", etiqueta: "Anticipo", antes: "30 %", despues: "50 %" }],
      nota: null,
      motor: null,
    },
  ],
};

function servidor(expediente: () => Response = () => json(EXPEDIENTE)) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: RequestInfo | URL) => {
      const url = String(entrada);
      urls.push(url);
      if (url.includes("expediente/Cotizacion/")) return expediente();
      if (url.includes("cotizaciones/core/7")) return json(DETALLE);
      if (url.includes("cotizaciones/companeros")) return json([]);
      if (url.includes("cotizaciones/plantillas")) return json([]);
      if (url.includes("cotizaciones/paquetes")) return json([]);
      if (url.includes("cotizaciones/7/versiones")) return json([]);
      return json({ message: "no esperado" }, 404);
    }),
  );
  return urls;
}

describe("cotización · historial", () => {
  it("muestra el historial debajo del editor, con el antes y el después", async () => {
    const urls = servidor();
    render(<CotizacionDetallePage />);

    // El editor primero; el historial, después de él.
    const editor = await screen.findByRole("heading", { name: /01\. Alcance ejecutivo/ });
    const encabezado = await screen.findByRole("heading", { level: 2, name: "Historial" });
    expect(editor.compareDocumentPosition(encabezado) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const tarjeta = encabezado.closest("section")!;
    expect(await within(tarjeta).findByText("Anticipo")).toBeInTheDocument();
    expect(within(tarjeta).getByText("30 %")).toHaveTextContent("Antes: 30 %");
    expect(within(tarjeta).getByText("50 %")).toHaveTextContent("Después: 50 %");
    expect(within(tarjeta).getByRole("button", { name: "Agregar" })).toBeInTheDocument();
    expect(urls.some((u) => u.includes("/api/expediente/Cotizacion/7?limite=100"))).toBe(true);
  });

  it("si la API no deja ver el historial, el editor sigue entero", async () => {
    servidor(() => json({ message: "No tienes permiso para ver este historial." }, 403));
    render(<CotizacionDetallePage />);

    expect(await screen.findByText("No puedes ver este historial")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /01\. Alcance ejecutivo/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Enviar por correo/ })).toBeInTheDocument();
  });
});

/**
 * El historial se lee al abrir la cotización. Cuando el editor avisa que guardó (`EVENTO_COTIZACION_GUARDADA`,
 * ver `./eventos`), la página lo vuelve a pedir, una sola vez cuando pasan unos segundos sin otro aviso.
 * Sin estas pruebas el historial se quedaba con la versión de cuando se abrió.
 */
describe("cotización · el historial se actualiza cuando el editor guarda", () => {
  const NUEVA = {
    id: 92,
    at: "2026-11-29T09:30:00.000Z",
    clase: "cambio",
    origen: "web",
    autor: { id: 1, nombre: "Luis Joel Aguilar" },
    titulo: "cambió el anticipo",
    campos: [{ campo: "depositPercent", etiqueta: "Anticipo", antes: "50 %", despues: "60 %" }],
    nota: null,
    motor: null,
  };

  const pedidos = (urls: string[]) => urls.filter((u) => u.includes("/api/expediente/Cotizacion/7")).length;
  const tarjeta = () => screen.getByRole("heading", { level: 2, name: "Historial" }).closest("section")!;
  const avisarGuardado = (id?: number) =>
    act(() => {
      window.dispatchEvent(new CustomEvent(EVENTO_COTIZACION_GUARDADA, { detail: id === undefined ? undefined : { id } }));
    });
  const pasar = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  /** La primera vez, el historial de siempre; de la segunda en adelante, con el cambio que se acaba de guardar. */
  function servidorQueCambia() {
    let llamadas = 0;
    return servidor(() => {
      llamadas += 1;
      return json(llamadas === 1 ? EXPEDIENTE : { ...EXPEDIENTE, entradas: [NUEVA, ...EXPEDIENTE.entradas] });
    });
  }

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("vuelve a pedir el historial y muestra el cambio recién guardado", async () => {
    const urls = servidorQueCambia();
    render(<CotizacionDetallePage />);
    expect(await within((await screen.findByRole("heading", { level: 2, name: "Historial" })).closest("section")!).findByText("30 %")).toBeInTheDocument();
    expect(pedidos(urls)).toBe(1);
    expect(within(tarjeta()).queryByText("60 %")).not.toBeInTheDocument();

    await avisarGuardado(7);
    // Todavía no: se espera a que pasen unos segundos sin otro guardado.
    await pasar(ESPERA_REFRESCO_HISTORIAL_MS - 100);
    expect(pedidos(urls)).toBe(1);

    await pasar(200);
    expect(await within(tarjeta()).findByText("60 %")).toHaveTextContent("Después: 60 %");
    expect(pedidos(urls)).toBe(2);
    // El editor no se tocó: sigue entero.
    expect(screen.getByRole("heading", { name: /01\. Alcance ejecutivo/ })).toBeInTheDocument();
  });

  it("varios guardados seguidos piden el historial una sola vez", async () => {
    const urls = servidorQueCambia();
    render(<CotizacionDetallePage />);
    await within((await screen.findByRole("heading", { level: 2, name: "Historial" })).closest("section")!).findByText("30 %");

    await avisarGuardado(7);
    await pasar(1500);
    await avisarGuardado(7);
    await pasar(1500);
    // Pasaron 3 s desde el primero, pero el segundo reinició la espera.
    expect(pedidos(urls)).toBe(1);

    await pasar(ESPERA_REFRESCO_HISTORIAL_MS);
    expect(await within(tarjeta()).findByText("60 %")).toBeInTheDocument();
    expect(pedidos(urls)).toBe(2);
  });

  it("un aviso sin id vale para la cotización abierta; el de otra cotización se ignora", async () => {
    const urls = servidorQueCambia();
    render(<CotizacionDetallePage />);
    await within((await screen.findByRole("heading", { level: 2, name: "Historial" })).closest("section")!).findByText("30 %");

    await avisarGuardado(99);
    await pasar(ESPERA_REFRESCO_HISTORIAL_MS * 2);
    expect(pedidos(urls)).toBe(1);

    await avisarGuardado();
    await pasar(ESPERA_REFRESCO_HISTORIAL_MS + 100);
    expect(await within(tarjeta()).findByText("60 %")).toBeInTheDocument();
    expect(pedidos(urls)).toBe(2);
  });

  it("sin aviso del editor, el historial no se vuelve a pedir; al salir de la página tampoco", async () => {
    const urls = servidorQueCambia();
    const { unmount } = render(<CotizacionDetallePage />);
    await within((await screen.findByRole("heading", { level: 2, name: "Historial" })).closest("section")!).findByText("30 %");

    await pasar(ESPERA_REFRESCO_HISTORIAL_MS * 3);
    expect(pedidos(urls)).toBe(1);

    await avisarGuardado(7);
    unmount();
    await pasar(ESPERA_REFRESCO_HISTORIAL_MS * 2);
    expect(pedidos(urls)).toBe(1);
  });
});
