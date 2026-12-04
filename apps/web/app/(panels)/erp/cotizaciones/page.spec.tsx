import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CotizacionesPage from "./page";

/**
 * La lista densa (dirección v2): el folio se lee (de quién, qué número, quién intervino, revisión), se filtra con
 * facetas y fichas de estado, se agrupa y se contesta desde la fila. Todo sale de lo que trae `cotizaciones/core`.
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push }),
  usePathname: () => "/erp/cotizaciones",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 1, nombre: "Luis Joel Aguilar" }, token: "jwt" }),
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const DIA = 24 * 60 * 60 * 1000;
const hace = (dias: number) => new Date(Date.now() - dias * DIA).toISOString();
const dentroDe = (dias: number) => new Date(Date.now() + dias * DIA).toISOString();

const LUIS = { id: 1, nombre: "Luis Joel Aguilar", clave: "LJ75100126", siglas: "LJ" };

const FILAS = [
  {
    id: 7,
    folio: "NEX-LJ75100126-0007-JA.CE-R2",
    conNomenclatura: true,
    necesitaRefolio: false,
    clienteNombre: "Plaza Norte",
    projectName: "Renovación del CCTV",
    segmento: "OBRA",
    segmentoEtiqueta: "Obra",
    estado: "ENVIADA",
    estadoEtiqueta: "Enviada",
    total: 89180.7,
    currency: "MXN",
    issueDate: "2026-09-10T00:00:00.000Z",
    createdAt: "2026-09-10T18:00:00.000Z",
    sentAt: "2026-09-12T00:00:00.000Z",
    revision: 2,
    elaboro: LUIS,
    intervinieron: [
      { userId: 1, nombre: "Luis Joel Aguilar", siglas: "LJ", rol: "ELABORO" },
      { userId: 2, nombre: "Jorge Alberto Méndez", siglas: "JA", rol: "REVISO" },
      { userId: 3, nombre: "Christian Eduardo Del Pozo", siglas: "CE", rol: "ENVIO" },
    ],
  },
  {
    id: 3,
    folio: "NXR-2026-763366",
    conNomenclatura: false,
    necesitaRefolio: true,
    clienteNombre: "Hotel Centro",
    segmento: "COMERCIAL",
    segmentoEtiqueta: "Comercial",
    estado: "BORRADOR",
    estadoEtiqueta: "Borrador",
    total: 1200,
    issueDate: "2026-08-01T00:00:00.000Z",
    createdAt: "2026-08-01T18:00:00.000Z",
    revision: 1,
    elaboro: { id: 4, nombre: "Ana Karen Ruiz", clave: "AK92030000", siglas: "AK" },
    intervinieron: [],
  },
];

function fila(id: number, extra: Record<string, unknown>) {
  return { ...FILAS[0], id, folio: `NEX-LJ75100126-${String(id).padStart(4, "0")}`, intervinieron: [], ...extra };
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/erp/cotizaciones");
  push.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lista de cotizaciones", () => {
  it("cada fila lleva su folio explicado, quién la hizo, su estado y su monto", async () => {
    const fetchMock = vi.fn(async () => json(FILAS));
    vi.stubGlobal("fetch", fetchMock);
    render(<CotizacionesPage />);

    // Cada cotización es un renglón de la tabla; el folio y el cliente son el enlace a su ficha.
    const fila = (await screen.findByText("Plaza Norte")).closest("tr")!;
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("cotizaciones/core");
    expect(within(fila).getAllByRole("link")[0]).toHaveAttribute("href", "/erp/cotizaciones/7");
    expect(within(fila).getByText("Enviada")).toBeInTheDocument();
    expect(within(fila).getByText("Renovación del CCTV")).toBeInTheDocument();
    expect(within(fila).getByText(/89,180\.70/)).toBeInTheDocument();
    // El folio en palabras y quién intervino viven en el título de sus celdas (la fila queda limpia).
    expect(fila.querySelector("td[title*='su #7 · revisión 2']")).not.toBeNull();
    const responsable = within(fila).getByText("Luis Joel Aguilar").closest("td")!;
    expect(responsable).toHaveAttribute("title", expect.stringContaining("Jorge Alberto Méndez · Revisó"));
    expect(responsable).toHaveAttribute("title", expect.stringContaining("Christian Eduardo Del Pozo · Envió"));
  });

  it("el borrador viejo se marca y muestra al menos a quien lo hizo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    render(<CotizacionesPage />);
    const fila = (await screen.findByText("Hotel Centro")).closest("tr")!;
    expect(within(fila).getByText("Sin nomenclatura")).toBeInTheDocument();
    expect(within(fila).getByText("Ana Karen Ruiz")).toBeInTheDocument();
    expect(within(fila).getByText("AK")).toBeInTheDocument();
    expect(screen.getByText(/1 borrador con folio viejo/)).toBeInTheDocument();
  });

  it("la explicación del folio vive en la ⓘ y usa una cotización real", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");
    // La página no lleva el texto: solo el icono.
    expect(
      screen.queryByText("Luis Joel Aguilar (LJ75100126) · su cotización #7 · intervinieron JA, CE · revisión 2"),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "¿Cómo se lee un folio?" }));
    expect(
      screen.getByText("Luis Joel Aguilar (LJ75100126) · su cotización #7 · intervinieron JA, CE · revisión 2"),
    ).toBeInTheDocument();
  });

  it("el encabezado cuenta las cotizaciones y dice cuántas hay por estado en las fichas", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");
    expect(screen.getByText("2 en total")).toBeInTheDocument();
    const fichas = screen.getByRole("group", { name: "Filtrar por estado" });
    expect(within(fichas).getByRole("button", { name: /Todas\s*2/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(fichas).getByRole("button", { name: /Borrador\s*1/ })).toBeInTheDocument();
    expect(within(fichas).getByRole("button", { name: /Enviada\s*1/ })).toBeInTheDocument();
    // Un estado sin cotizaciones no estorba.
    expect(within(fichas).queryByRole("button", { name: /Vencida/ })).not.toBeInTheDocument();
  });

  it("filtra por estado con las fichas y por tipo con «Filtros», y cada faceta se quita sola", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");

    // Tipo desde el panel de filtros: aparece como faceta en la barra y el botón cuenta 1.
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(within(screen.getByRole("radiogroup", { name: "Tipo" })).getByRole("radio", { name: "Comercial" }));
    expect(screen.queryByText("Plaza Norte")).not.toBeInTheDocument();
    expect(screen.getByText("Hotel Centro")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filtros (1)" })).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Quitar el filtro Tipo: Comercial" }));
    expect(screen.getByText("Plaza Norte")).toBeInTheDocument();

    // El estado, desde las fichas.
    const fichas = screen.getByRole("group", { name: "Filtrar por estado" });
    await user.click(within(fichas).getByRole("button", { name: /Enviada/ }));
    expect(screen.getByText("Plaza Norte")).toBeInTheDocument();
    expect(screen.queryByText("Hotel Centro")).not.toBeInTheDocument();
  });

  it("filtra por responsable y por periodo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json([fila(8, { clienteNombre: "Reciente", createdAt: hace(2), issueDate: hace(2) }), ...FILAS])),
    );
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Reciente");

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(within(screen.getByRole("group", { name: "Responsable" })).getByRole("checkbox", { name: "Ana Karen Ruiz" }));
    expect(screen.getByText("Hotel Centro")).toBeInTheDocument();
    expect(screen.queryByText("Plaza Norte")).not.toBeInTheDocument();
    expect(screen.queryByText("Reciente")).not.toBeInTheDocument();
    await user.click(within(screen.getByRole("group", { name: "Responsable" })).getByRole("checkbox", { name: "Ana Karen Ruiz" }));

    await user.click(within(screen.getByRole("radiogroup", { name: "Periodo" })).getByRole("radio", { name: "Últimos 7 días" }));
    expect(screen.getByText("Reciente")).toBeInTheDocument();
    expect(screen.queryByText("Plaza Norte")).not.toBeInTheDocument();
  });

  it("agrupa por semana (con subtotal por grupo) y se puede cambiar a cliente o dejar sin agrupar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json([fila(8, { clienteNombre: "Reciente", total: 500, createdAt: hace(0), issueDate: hace(0) }), ...FILAS])),
    );
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Reciente");

    expect(screen.getByRole("button", { name: /Antes · 2/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Esta semana · 1/ })).toBeInTheDocument();
    // Cada grupo trae su subtotal en su encabezado.
    expect(within(screen.getByRole("button", { name: /Esta semana · 1/ }).parentElement!).getByText("$500.00")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Agrupar: Semana/ }));
    await user.click(screen.getByRole("menuitemradio", { name: "Cliente" }));
    expect(screen.getByRole("button", { name: /Hotel Centro · 1/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Agrupar: Cliente/ }));
    await user.click(screen.getByRole("menuitemradio", { name: "Sin agrupar" }));
    expect(screen.queryByRole("button", { name: /· 1$/ })).not.toBeInTheDocument();
    expect(screen.getByText("Hotel Centro")).toBeInTheDocument();
  });

  it("un grupo se pliega y se despliega", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");
    await user.click(screen.getByRole("button", { name: /Antes · 2/ }));
    expect(screen.queryByText("Plaza Norte")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Antes · 2/ }));
    expect(screen.getByText("Plaza Norte")).toBeInTheDocument();
  });

  it("el seguimiento sale de las fechas reales: por vencer lleva ámbar y el filo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json([
          fila(9, { clienteNombre: "Por vencer", sentAt: hace(1), validUntil: dentroDe(2) }),
          fila(10, { clienteNombre: "Con calma", sentAt: hace(1), validUntil: dentroDe(20) }),
          FILAS[1],
        ]),
      ),
    );
    render(<CotizacionesPage />);
    const porVencer = (await screen.findByText("Por vencer")).closest("tr")!;
    expect(within(porVencer).getByText(/^Vence (en \d días|mañana)/)).toBeInTheDocument();
    expect(porVencer.className).toMatch(/atencion/);
    const calma = screen.getByText("Con calma").closest("tr")!;
    expect(within(calma).getByText(/^Enviada ayer/)).toBeInTheDocument();
    expect(calma.className).not.toMatch(/atencion/);
    expect(within(screen.getByText("Hotel Centro").closest("tr")!).getByText("Sin enviar")).toBeInTheDocument();
  });

  it("Por cerrar: se contesta desde el menú de la fila, con cómo salió y cuánto lleva esperando", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([{ ...FILAS[0], enviadaPor: "WHATSAPP", sentAt: hace(6) }, FILAS[1]])));
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    const fila = (await screen.findByText("Plaza Norte")).closest("tr")!;

    expect(within(fila).getByText("Enviada hace 6 días")).toHaveAttribute("title", expect.stringContaining("Salió por WhatsApp"));
    await user.click(within(fila).getByRole("button", { name: /Más acciones de NEX-LJ75100126-0007/ }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "La ganamos" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "La perdimos" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Descargar PDF" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Abrir" })).toHaveAttribute("href", "/erp/cotizaciones/7");

    // Un borrador no se «gana» ni se «pierde» desde la fila.
    await user.keyboard("{Escape}");
    await user.click(within(screen.getByText("Hotel Centro").closest("tr")!).getByRole("button", { name: /Más acciones/ }));
    expect(screen.queryByRole("menuitem", { name: "La ganamos" })).not.toBeInTheDocument();
  });

  it("las dos cifras de arriba dicen lo que falta y filtran; la suma solo si todas traen importe", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json([
          ...FILAS,
          fila(8, { estado: "APROBADA", estadoEtiqueta: "Ganada", clienteNombre: "Cliente A", proyectoId: null, aceptadaAt: hace(1), total: 1000 }),
          fila(9, { estado: "APROBADA", estadoEtiqueta: "Ganada", clienteNombre: "Cliente B", proyectoId: 4, aceptadaAt: hace(1), total: 5 }),
        ]),
      ),
    );
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");

    const cifras = screen.getByLabelText("Resumen de cotizaciones");
    expect(within(cifras).getByText("Por cerrar · 1 enviada")).toBeInTheDocument();
    expect(within(cifras).getByText("$89,180.70")).toBeInTheDocument();
    expect(within(cifras).getByText("Ganadas · 1 por iniciar")).toBeInTheDocument();
    expect(within(cifras).getByText("$1,000.00")).toBeInTheDocument();

    await user.click(within(cifras).getByText("Ganadas · 1 por iniciar"));
    expect(screen.getByText("Cliente A")).toBeInTheDocument();
    expect(screen.queryByText("Cliente B")).not.toBeInTheDocument();
    const filaA = screen.getByText("Cliente A").closest("tr")!;
    expect(within(filaA).getByText("Falta crear el proyecto")).toBeInTheDocument();
    await user.click(within(filaA).getByRole("button", { name: /Más acciones/ }));
    expect(screen.getByRole("menuitem", { name: "Crear proyecto" })).toBeInTheDocument();
    // La faceta quedó puesta y se quita.
    expect(screen.getByRole("button", { name: "Quitar el filtro Ganadas: Sin proyecto" })).toBeInTheDocument();
  });

  it("con monedas distintas no se inventa la suma", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([FILAS[0], fila(8, { currency: "USD", estado: "ENVIADA", total: 10, clienteNombre: "Cliente en dólares" })])));
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");
    const cifras = screen.getByLabelText("Resumen de cotizaciones");
    expect(within(cifras).getByText("Por cerrar · 2 enviadas")).toBeInTheDocument();
    // En lugar de la suma, la cuenta.
    expect(within(cifras).queryByText(/\$/)).not.toBeInTheDocument();
    // Ni en el pie: la cuenta de la vista sale, el total no.
    expect(screen.getByText(/2 cotizaciones · Total de la vista/)).toBeInTheDocument();
    expect(screen.queryByText(/\$/, { selector: "b" })).not.toBeInTheDocument();
  });

  it("el pie suma la vista y el monto se ordena desde su encabezado", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");
    expect(screen.getByText(/2 cotizaciones · Total de la vista/)).toBeInTheDocument();
    expect(screen.getByText("$90,380.70", { selector: "b" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Monto \(MXN\)/ }));
    expect(screen.getByRole("columnheader", { name: /Monto/ })).toHaveAttribute("aria-sort", "descending");
    // Sin agrupar no hay más que mirar el orden de las filas.
    await user.click(screen.getByRole("button", { name: /Agrupar: Semana/ }));
    await user.click(screen.getByRole("menuitemradio", { name: "Sin agrupar" }));
    const filas = screen.getAllByRole("row").slice(1);
    expect(within(filas[0]!).getByText("Plaza Norte")).toBeInTheDocument();
  });

  it("al hacer clic en la fila se abre la cotización", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    const fila = (await screen.findByText("Hotel Centro")).closest("tr")!;
    await user.click(within(fila).getByText("Ana Karen Ruiz"));
    expect(push).toHaveBeenCalledWith("/erp/cotizaciones/3");
  });

  it("los avisos de Hoy llegan con el filtro puesto", async () => {
    window.history.replaceState({}, "", "/erp/cotizaciones?estado=ENVIADA");
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");
    await waitFor(() => expect(screen.queryByText("Hotel Centro")).not.toBeInTheDocument());
  });

  it("busca también por quién intervino", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");
    await user.type(screen.getByLabelText("Buscar cotizaciones"), "christian");
    expect(screen.getByText("Plaza Norte")).toBeInTheDocument();
    expect(screen.queryByText("Hotel Centro")).not.toBeInTheDocument();
  });

  it("con filtros que no dejan nada, ofrece quitarlos", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");
    await user.type(screen.getByLabelText("Buscar cotizaciones"), "zzzz");
    expect(screen.getByText("Nada con estos filtros")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(screen.getByText("Plaza Norte")).toBeInTheDocument();
  });

  it("sin cotizaciones enseña qué es y cómo empezar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([])));
    render(<CotizacionesPage />);
    expect(await screen.findByText("Todavía no hay cotizaciones")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Crear la primera" })).toHaveAttribute("href", "/erp/cotizaciones/nueva");
    // El primario vive en el vacío: no hay dos botones iguales.
    expect(screen.queryByRole("link", { name: /Nueva cotización/ })).not.toBeInTheDocument();
  });

  it("si falla al cargar, dice por qué y reintenta", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ message: "El servidor no respondió" }, 500))
      .mockResolvedValue(json(FILAS));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("El servidor no respondió");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Plaza Norte")).toBeInTheDocument();
  });

  it("sin permiso lo dice claro, sin ofrecer reintentar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "Forbidden" }, 403)));
    render(<CotizacionesPage />);
    expect(await screen.findByText("No tienes permiso para ver las cotizaciones")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("deja el orden en que se vio la lista, para el «3 de 10» de la ficha", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    render(<CotizacionesPage />);
    await screen.findByText("Plaza Norte");
    await waitFor(() => expect(JSON.parse(window.sessionStorage.getItem("nexara.cotizaciones.orden") ?? "[]")).toEqual([7, 3]));
  });
});

describe("selección y acciones sobre varias filas", () => {
  const LISTA = [
    fila(21, { clienteNombre: "Borrador Uno", estado: "BORRADOR", estadoEtiqueta: "Borrador", sentAt: null, total: 100, createdAt: hace(0) }),
    fila(22, { clienteNombre: "Borrador Dos", estado: "BORRADOR", estadoEtiqueta: "Borrador", sentAt: null, total: 250.5, createdAt: hace(0) }),
    fila(23, { clienteNombre: "Ya enviada", estado: "ENVIADA", total: 40, createdAt: hace(0), sentAt: hace(1) }),
  ];

  /** Una API que contesta lo de siempre y deja ver a qué endpoints de acción se llamó. */
  function apiConAcciones(respuestas: Record<string, () => Response> = {}) {
    const llamadas: Array<{ url: string; metodo: string; cuerpo: unknown }> = [];
    const fetchMock = vi.fn(async (entrada: unknown, init?: RequestInit) => {
      const url = String(entrada);
      const metodo = init?.method ?? "GET";
      llamadas.push({ url, metodo, cuerpo: init?.body ? JSON.parse(String(init.body)) : null });
      if (url.includes("cotizaciones/companeros")) return json([{ id: 9, nombre: "Ana Karen Ruiz", email: "ana@x.mx", puesto: "Ventas" }]);
      for (const [fragmento, responder] of Object.entries(respuestas)) if (url.includes(fragmento)) return responder();
      if (metodo === "POST") return json({ id: 1 });
      return json(LISTA);
    });
    vi.stubGlobal("fetch", fetchMock);
    return { llamadas };
  }

  it("al marcar filas aparece la barra con cuántas son y cuánto suman", async () => {
    apiConAcciones();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Borrador Uno");
    expect(screen.queryByRole("toolbar", { name: /marcadas/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Seleccionar NEX-LJ75100126-0021" }));
    await user.click(screen.getByRole("checkbox", { name: "Seleccionar NEX-LJ75100126-0022" }));
    const barra = screen.getByRole("toolbar", { name: /marcadas/ });
    expect(within(barra).getByText("2 seleccionadas")).toBeInTheDocument();
    expect(within(barra).getByText("$350.50")).toBeInTheDocument();
    // Solo las acciones que la API sabe hacer.
    expect(within(barra).getByRole("button", { name: /Pasar a un compañero/ })).toBeInTheDocument();
    expect(within(barra).getByRole("button", { name: /Marcar revisadas/ })).toBeInTheDocument();
    expect(within(barra).getByRole("button", { name: /Descartar/ })).toBeInTheDocument();
    expect(within(barra).queryByRole("button", { name: /Duplicar|Archivar|Enviar$/ })).not.toBeInTheDocument();

    await user.click(within(barra).getByRole("button", { name: "Quitar selección" }));
    expect(screen.queryByRole("toolbar", { name: /marcadas/ })).not.toBeInTheDocument();
  });

  it("la casilla de la cabecera marca todas las de la vista", async () => {
    apiConAcciones();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Borrador Uno");
    await user.click(screen.getByRole("checkbox", { name: "Seleccionar todas" }));
    expect(within(screen.getByRole("toolbar", { name: /marcadas/ })).getByText("3 seleccionadas")).toBeInTheDocument();
  });

  it("pasar a un compañero: a los borradores sí, a la enviada no (y dice por qué), una por una", async () => {
    const { llamadas } = apiConAcciones();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Borrador Uno");
    await user.click(screen.getByRole("checkbox", { name: "Seleccionar todas" }));
    await user.click(screen.getByRole("button", { name: /Pasar a un compañero/ }));

    const dialogo = await screen.findByRole("dialog", { name: "Pasar a un compañero" });
    expect(within(dialogo).getByText("Se aplica a 2 cotizaciones:")).toBeInTheDocument();
    expect(within(dialogo).getByText(/1 se queda fuera/)).toBeInTheDocument();
    expect(within(dialogo).getByText(/Ya salió al cliente/)).toBeInTheDocument();

    // Sin elegir a quién, no se puede.
    expect(within(dialogo).getByRole("button", { name: "Pasar 2" })).toBeDisabled();
    await waitFor(() => expect(within(dialogo).getByRole("option", { name: /Ana Karen Ruiz/ })).toBeInTheDocument());
    await user.selectOptions(within(dialogo).getByRole("combobox"), "9");
    await user.click(within(dialogo).getByRole("button", { name: "Pasar 2" }));

    expect(await within(dialogo).findByText("2 cotizaciones pasadas a tu compañero.")).toBeInTheDocument();
    const asignaciones = llamadas.filter((l) => l.url.includes("/asignar"));
    expect(asignaciones.map((l) => l.url.match(/cotizaciones\/(\d+)\/asignar/)?.[1])).toEqual(["22", "21"]);
    expect(asignaciones[0]!.cuerpo).toMatchObject({ destinatarioId: 9 });
  });

  it("si una falla, lo dice con el mensaje de la API y las demás siguen", async () => {
    const { llamadas } = apiConAcciones({
      "cotizaciones/21/revisar": () => json({ message: "La cotización ya fue enviada" }, 400),
    });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Borrador Uno");
    await user.click(screen.getByRole("checkbox", { name: "Seleccionar NEX-LJ75100126-0021" }));
    await user.click(screen.getByRole("checkbox", { name: "Seleccionar NEX-LJ75100126-0022" }));
    await user.click(screen.getByRole("button", { name: /Marcar revisadas/ }));
    const dialogo = await screen.findByRole("dialog", { name: "Marcar como revisadas" });
    await user.click(within(dialogo).getByRole("button", { name: "Marcar revisadas" }));

    expect(await within(dialogo).findByText("Quedaste registrado como «Revisó».")).toBeInTheDocument();
    expect(within(dialogo).getByRole("alert")).toHaveTextContent("1 no se pudo");
    expect(within(dialogo).getByRole("alert")).toHaveTextContent("NEX-LJ75100126-0021");
    expect(within(dialogo).getByRole("alert")).toHaveTextContent("La cotización ya fue enviada");
    expect(llamadas.filter((l) => l.url.includes("/revisar")).map((l) => l.url.match(/cotizaciones\/(\d+)\//)?.[1])).toEqual(["22", "21"]);
  });

  it("descartar pide el motivo (5 letras) y solo toca borradores", async () => {
    const { llamadas } = apiConAcciones();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await screen.findByText("Borrador Uno");
    await user.click(screen.getByRole("checkbox", { name: "Seleccionar NEX-LJ75100126-0021" }));
    await user.click(screen.getByRole("button", { name: /^Descartar/ }));
    const dialogo = await screen.findByRole("dialog", { name: "Descartar borradores" });
    const confirmar = within(dialogo).getByRole("button", { name: "Descartar" });
    expect(confirmar).toBeDisabled();
    await user.type(within(dialogo).getByRole("textbox"), "ya no lo necesita");
    await user.click(confirmar);
    expect(await within(dialogo).findByText("Quedó descartada.")).toBeInTheDocument();
    const rechazo = llamadas.find((l) => l.url.includes("/rechazar"));
    expect(rechazo?.cuerpo).toEqual({ motivo: "ya no lo necesita" });
  });
});
