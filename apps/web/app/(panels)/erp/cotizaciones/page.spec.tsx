import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CotizacionesPage from "./page";
import ModuloCotizaciones from "./_componentes/ModuloCotizaciones";

/**
 * La lista en tarjetas con el detalle al lado (maqueta del 24-12-2026): el folio se lee, se filtra con facetas, fichas
 * de estado y cifras, y la cotización elegida dice en qué paso va y qué sigue. Sin `matchMedia` (jsdom) la página se
 * comporta como en la computadora: con panel.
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

const RESUMEN = {
  mes: { cuantas: 2, montos: [{ moneda: "MXN", total: 486200 }] },
  margenMedio: 18.4,
  meta: 20,
  minimo: 10,
  borradoresViejos: 1,
  diasBorradorViejo: 15,
  esperanSeguimiento: { trabajo: 1, mandadas: 0 },
  diasSeguimiento: 3,
  soloMias: false,
};

/** Lo que contesta `core/:id` para una fila de la lista. */
function detalleDe(f: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    ...f,
    quoteNumber: f.folio,
    clientName: f.clienteNombre,
    clientEmail: "compras@cliente.mx",
    bloqueada: f.estado !== "BORRADOR",
    validUntil: dentroDe(20),
    subtotal: 1000,
    tax: 160,
    salesClientId: 11,
    items: [{ name: "Cámara bala", qty: 2, unitPrice: 500, unit: "pieza" }],
    hilo: null,
    margen: null,
    autorizacion: { motivo: null, estado: null },
    laVen: { restringida: false, personas: [] },
    ...extra,
  };
}

type Llamada = { url: string; metodo: string; cuerpo: unknown };

/** Una API que contesta cada ruta de la página y deja ver qué se le pidió. */
function api({
  lista = FILAS as unknown,
  resumen = RESUMEN as unknown,
  detalle = {} as Record<string, unknown>,
  otras = {} as Record<string, () => Response>,
} = {}) {
  const llamadas: Llamada[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: unknown, init?: RequestInit) => {
      const url = String(entrada);
      const deHoy = (typeof lista === "function" ? lista() : lista) as unknown[];
      llamadas.push({ url, metodo: init?.method ?? "GET", cuerpo: init?.body ? JSON.parse(String(init.body)) : null });
      for (const [fragmento, responder] of Object.entries(otras)) if (new RegExp(fragmento).test(url)) return responder();
      if (url.includes("cotizaciones/companeros")) return json([{ id: 9, nombre: "Ana Karen Ruiz", email: "ana@x.mx", puesto: "Ventas" }]);
      if (init?.method === "POST") return json({ id: 1 });
      if (url.includes("cotizaciones/resumen")) return json(resumen);
      if (url.includes("costos-de-hoy")) return json([]);
      const id = Number(url.match(/cotizaciones\/core\/(\d+)/)?.[1]);
      if (id) return json(detalleDe((deHoy as Array<{ id: number }>).find((f) => f.id === id) ?? { id }, detalle));
      return json(deHoy);
    }),
  );
  return { llamadas };
}

/** La lista de la izquierda, sin lo que repite el panel. */
const laLista = () => screen.findByRole("list", { name: "Cotizaciones" });
async function tarjeta(cliente: string): Promise<HTMLElement> {
  return (await within(await laLista()).findByText(cliente)).closest("li")!;
}
const enLista = (cliente: string) => within(screen.getByRole("list", { name: "Cotizaciones" })).queryByText(cliente);
const panel = () => screen.getByRole("complementary", { name: "La cotización elegida" });

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/erp/cotizaciones");
  push.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lista de cotizaciones", () => {
  it("cada tarjeta lleva su folio explicado, quién la hizo, su margen, su monto y su estado", async () => {
    const { llamadas } = api({ lista: [{ ...FILAS[0], margen: 24.8 }, { ...FILAS[1], margen: null }] });
    render(<CotizacionesPage />);

    const plaza = await tarjeta("Plaza Norte");
    expect(llamadas.some((l) => l.url.endsWith("cotizaciones/todas"))).toBe(true);
    expect(within(plaza).getByRole("link")).toHaveAttribute("href", "/erp/cotizaciones/7");
    expect(within(plaza).getByText("Enviada")).toBeInTheDocument();
    expect(within(plaza).getByText("Renovación del CCTV")).toBeInTheDocument();
    expect(within(plaza).getByText("$89,181")).toBeInTheDocument();
    expect(within(plaza).getByText(/24\.8 %/)).toBeInTheDocument();
    expect(plaza.querySelector("[title*='su #7 · revisión 2']")).not.toBeNull();
    expect(plaza.querySelector("[title='La hizo Luis Joel Aguilar']")).not.toBeNull();
    // Sin costo capturado no se inventa un margen.
    expect(within(await tarjeta("Hotel Centro")).getByText(/sin medir/i)).toBeInTheDocument();
  });

  it("el borrador viejo se marca en su tarjeta y arriba", async () => {
    api();
    render(<CotizacionesPage />);
    expect(within(await tarjeta("Hotel Centro")).getByText("Folio viejo, sin nomenclatura")).toBeInTheDocument();
    expect(screen.getByText(/1 borrador con folio viejo/)).toBeInTheDocument();
  });

  it("la explicación del folio vive en la ⓘ y usa una cotización real", async () => {
    api();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    const texto = "Luis Joel Aguilar (LJ75100126) · su cotización #7 · intervinieron JA, CE · revisión 2";
    expect(screen.queryByText(texto)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "¿Cómo se lee un folio?" }));
    expect(screen.getByText(texto)).toBeInTheDocument();
  });

  it("las fichas dicen cuántas hay por estado y filtran; un estado sin cotizaciones no estorba", async () => {
    api();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    const fichas = screen.getByRole("group", { name: "Filtrar por estado" });
    expect(within(fichas).getByRole("button", { name: /Todas\s*2/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(fichas).getByRole("button", { name: /Borrador\s*1/ })).toBeInTheDocument();
    expect(within(fichas).queryByRole("button", { name: /Vencida/ })).not.toBeInTheDocument();

    await user.click(within(fichas).getByRole("button", { name: /Enviada\s*1/ }));
    expect(enLista("Plaza Norte")).toBeInTheDocument();
    expect(enLista("Hotel Centro")).not.toBeInTheDocument();
  });

  it("filtra por tipo, responsable y periodo con «Filtros», y cada faceta se quita sola", async () => {
    api({ lista: [fila(8, { clienteNombre: "Reciente", createdAt: hace(2), issueDate: hace(2) }), ...FILAS] });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Reciente");

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(within(screen.getByRole("radiogroup", { name: "Tipo" })).getByRole("radio", { name: "Comercial" }));
    expect(enLista("Plaza Norte")).not.toBeInTheDocument();
    expect(enLista("Hotel Centro")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filtros (1)" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Quitar el filtro Tipo: Comercial" }));
    expect(enLista("Plaza Norte")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    const ana = () => within(screen.getByRole("group", { name: "Responsable" })).getByRole("checkbox", { name: "Ana Karen Ruiz" });
    await user.click(ana());
    expect(enLista("Hotel Centro")).toBeInTheDocument();
    expect(enLista("Reciente")).not.toBeInTheDocument();
    await user.click(ana());

    await user.click(within(screen.getByRole("radiogroup", { name: "Periodo" })).getByRole("radio", { name: "Últimos 7 días" }));
    expect(enLista("Reciente")).toBeInTheDocument();
    expect(enLista("Plaza Norte")).not.toBeInTheDocument();
  });

  it("«Vista» agrupa por semana con su subtotal, cada grupo se pliega, y también ordena", async () => {
    api({ lista: [fila(8, { clienteNombre: "Reciente", total: 500, createdAt: hace(0), issueDate: hace(0) }), ...FILAS] });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Reciente");
    // De entrada, sin agrupar.
    expect(screen.queryByRole("button", { name: /Esta semana/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Vista" }));
    await user.click(screen.getByRole("menuitemradio", { name: "Semana" }));
    const semana = screen.getByRole("button", { name: /Esta semana · 1/ });
    expect(within(semana.parentElement!).getByText("$500.00")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Antes · 2/ }));
    expect(enLista("Plaza Norte")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Antes · 2/ }));

    await user.click(screen.getByRole("button", { name: "Vista" }));
    await user.click(screen.getByRole("menuitemradio", { name: "Sin agrupar" }));
    await user.click(screen.getByRole("button", { name: "Vista" }));
    await user.click(screen.getByRole("menuitemradio", { name: "Mayor importe" }));
    const orden = within(screen.getByRole("list", { name: "Cotizaciones" })).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(orden).toEqual(["/erp/cotizaciones/7", "/erp/cotizaciones/3", "/erp/cotizaciones/8"]);
  });

  it("el seguimiento sale de las fechas reales: por vencer lleva aviso", async () => {
    api({
      lista: [
        fila(9, { clienteNombre: "Por vencer", sentAt: hace(1), validUntil: dentroDe(2) }),
        fila(10, { clienteNombre: "Con calma", sentAt: hace(1), validUntil: dentroDe(20) }),
      ],
    });
    render(<CotizacionesPage />);
    const porVencer = within(await tarjeta("Por vencer")).getByText(/^Vence (en \d días|mañana)/);
    expect(porVencer).toHaveAttribute("data-aviso");
    expect(within(await tarjeta("Con calma")).getByText(/^Enviada ayer/)).not.toHaveAttribute("data-aviso");
  });

  it("el pie suma la vista, con el importe exacto; con monedas distintas no se inventa la suma", async () => {
    api();
    const { unmount } = render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    expect(screen.getByText("$90,380.70", { selector: "b" })).toBeInTheDocument();
    unmount();

    api({ lista: [FILAS[0], fila(8, { currency: "USD", total: 10, clienteNombre: "Cliente en dólares" })] });
    render(<CotizacionesPage />);
    await tarjeta("Cliente en dólares");
    expect(screen.getByText("2 cotizaciones")).toBeInTheDocument();
  });

  it("los avisos de Hoy llegan con el filtro puesto", async () => {
    window.history.replaceState({}, "", "/erp/cotizaciones?estado=ENVIADA");
    api();
    render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    await waitFor(() => expect(enLista("Hotel Centro")).not.toBeInTheDocument());
  });

  it("busca también por quién intervino; si no queda nada, ofrece quitar los filtros", async () => {
    api();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    const buscar = screen.getByLabelText("Buscar cotizaciones");
    await user.type(buscar, "christian");
    expect(enLista("Plaza Norte")).toBeInTheDocument();
    expect(enLista("Hotel Centro")).not.toBeInTheDocument();
    await user.type(buscar, "zzzz");
    expect(screen.getByText("Nada con estos filtros")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(await tarjeta("Hotel Centro")).toBeInTheDocument();
  });

  it("sin cotizaciones enseña qué es y cómo empezar", async () => {
    api({ lista: [], resumen: { ...RESUMEN, mes: { cuantas: 0, montos: [] }, esperanSeguimiento: { trabajo: 0, mandadas: 0 } } });
    render(<CotizacionesPage />);
    expect(await screen.findByText("Todavía no hay cotizaciones")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Crear la primera" })).toHaveAttribute("href", "/erp/cotizaciones/nueva");
    // El primario vive en el vacío: no hay dos botones iguales.
    expect(screen.queryByRole("link", { name: /Nueva cotización/ })).not.toBeInTheDocument();
  });

  it("trae las de todas las áreas, divididas por sección, y cada pestaña deja solo las suyas", async () => {
    api({
      lista: [
        ...FILAS,
        fila(30, { clienteNombre: "IPADE", seccion: "PROYECTO", mandadaA: { tipo: "PROYECTO", id: 4, nombre: "Renovación CCTV" } }),
        fila(31, { clienteNombre: "Hotel Atlixco", seccion: "SERVICIO" }),
      ],
    });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    expect(within(await tarjeta("IPADE")).getByText("En el proyecto Renovación CCTV")).toBeInTheDocument();
    expect(enLista("Hotel Atlixco")).toBeInTheDocument();
    expect(enLista("Hotel Centro")).toBeInTheDocument();
    const secciones = within(screen.getByRole("tablist", { name: "Secciones de Cotizaciones" }));
    await user.click(secciones.getByText("Proyectos"));
    expect(enLista("IPADE")).toBeInTheDocument();
    expect(enLista("Hotel Atlixco")).not.toBeInTheDocument();
    expect(enLista("Hotel Centro")).not.toBeInTheDocument();
    await user.click(secciones.getByText("Comercial"));
    expect(screen.getByText("Nada en Comercial")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver todas" }));
    expect(await tarjeta("Hotel Centro")).toBeInTheDocument();
  });

  it("dentro de una sala solo salen las suyas, y la nueva nace ahí", async () => {
    api({ lista: [...FILAS, fila(30, { clienteNombre: "IPADE", seccion: "PROYECTO" }), fila(31, { clienteNombre: "Hotel Atlixco", seccion: "SERVICIO" })] });
    render(<ModuloCotizaciones sala="SERVICIO" />);
    const suya = await tarjeta("Hotel Atlixco");
    expect(enLista("IPADE")).not.toBeInTheDocument();
    expect(enLista("Hotel Centro")).not.toBeInTheDocument();
    expect(within(suya).getByRole("link").getAttribute("href")).toContain(encodeURIComponent("/erp/servicios/cotizaciones"));
    expect(screen.getByRole("link", { name: /Nueva cotización/ })).toHaveAttribute("href", "/erp/cotizaciones/nueva?area=SERVICIO");
    expect(screen.queryByRole("tablist", { name: "Secciones de Cotizaciones" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Resumen de cotizaciones")).not.toBeInTheDocument();
  });

  it("se cambia de sección desde el detalle", async () => {
    const { llamadas } = api({ lista: [fila(30, { clienteNombre: "IPADE", seccion: "PROYECTO" })] });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("IPADE");
    await user.click(await within(panel()).findByRole("button", { name: /cambiar de sección/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Servicios" }));
    await waitFor(() => expect(llamadas.find((l) => l.url.endsWith("cotizaciones/30/area"))).toMatchObject({ metodo: "POST", cuerpo: { area: "SERVICIO" } }));
  });

  it("si falla al cargar, dice por qué y reintenta", async () => {
    let falla = true;
    api({ otras: { "cotizaciones/todas$": () => (falla ? json({ message: "El servidor no respondió" }, 500) : json(FILAS)) } });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("El servidor no respondió");
    falla = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await tarjeta("Plaza Norte")).toBeInTheDocument();
  });

  it("si solo fallan las cifras, la lista se ve igual", async () => {
    api({ otras: { "cotizaciones/resumen": () => json({ message: "x" }, 500) } });
    render(<CotizacionesPage />);
    expect(await tarjeta("Plaza Norte")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sin permiso lo dice claro, sin ofrecer reintentar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "Forbidden" }, 403)));
    render(<CotizacionesPage />);
    expect(await screen.findByText("No tienes permiso para ver las cotizaciones")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("deja el orden en que se vio la lista, para el «3 de 10» de la ficha", async () => {
    api();
    render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    await waitFor(() => expect(JSON.parse(window.sessionStorage.getItem("nexara.cotizaciones.orden") ?? "[]")).toEqual([7, 3]));
  });

  it("«Importar de mi Excel» lleva a una nueva con el archivo por elegir", async () => {
    api();
    render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    expect(screen.getByRole("link", { name: "Importar de mi Excel" })).toHaveAttribute("href", "/erp/cotizaciones/nueva?importar=1");
  });
});

describe("las cifras de arriba", () => {
  it("dicen lo del mes, el margen contra la meta y lo que espera a alguien", async () => {
    api();
    render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    const cifras = screen.getByLabelText("Resumen de cotizaciones");
    expect(await within(cifras).findByText("$486 mil")).toBeInTheDocument();
    expect(within(cifras).getByText("18.4 %")).toBeInTheDocument();
    expect(within(cifras).getByText("de margen · meta 20 %")).toBeInTheDocument();
  });

  it("tocar «esperan seguimiento» deja solo esas, y volver a tocarla las regresa todas", async () => {
    api();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Hotel Centro");
    const cifra = await screen.findByRole("button", { name: /^esperan seguimiento\s*1$/ });
    await user.click(cifra);
    expect(enLista("Plaza Norte")).toBeInTheDocument();
    expect(enLista("Hotel Centro")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar el filtro Pendientes: Esperan seguimiento" })).toBeInTheDocument();
    await user.click(cifra);
    expect(enLista("Hotel Centro")).toBeInTheDocument();
  });

  it("«esperan seguimiento» incluye las que ya están en su destino", async () => {
    api({
      resumen: { ...RESUMEN, esperanSeguimiento: { trabajo: 0, mandadas: 2 } },
      lista: [FILAS[1], fila(30, { clienteNombre: "IPADE", sentAt: hace(8), seccion: "OPERATIVO", mandadaA: { tipo: "OPERATIVO", id: 4, nombre: "IPADE" } })],
    });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Hotel Centro");
    await user.click(await screen.findByRole("button", { name: /^esperan seguimiento\s*2$/ }));
    expect(within(await tarjeta("IPADE")).getByText("En el cliente final IPADE")).toBeInTheDocument();
    expect(enLista("Hotel Centro")).not.toBeInTheDocument();
  });

  it("avisa de lo ganado sin proyecto y lo enseña", async () => {
    api({
      lista: [
        ...FILAS,
        fila(8, { estado: "APROBADA", estadoEtiqueta: "Ganada", clienteNombre: "Cliente A", proyectoId: null, aceptadaAt: hace(1), total: 1000 }),
        fila(9, { estado: "APROBADA", estadoEtiqueta: "Ganada", clienteNombre: "Cliente B", proyectoId: 4, aceptadaAt: hace(1), total: 5 }),
      ],
    });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    const aviso = screen.getByText(/1 ganada todavía sin proyecto: \$1,000\.00/);
    expect(aviso).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver" }));
    expect(within(await tarjeta("Cliente A")).getByText("Falta crear el proyecto")).toBeInTheDocument();
    expect(enLista("Cliente B")).not.toBeInTheDocument();
  });
});

describe("la cotización elegida, al lado", () => {
  // Se busca y se comprueba a la vez: el encabezado se pinta con la fila y otro igual lo reemplaza al llegar el detalle,
  // así que un nodo guardado un instante antes ya no está en la página (la prueba fallaba a ratos por eso).
  const conPanel = (texto: string | RegExp) => waitFor(() => expect(within(panel()).getByText(texto)).toBeInTheDocument());

  it("abre la primera; tocar otra tarjeta la cambia sin salir de la página", async () => {
    api();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await conPanel("Plaza Norte · Renovación del CCTV");
    const hotel = within(await tarjeta("Hotel Centro")).getByRole("link");
    await user.click(hotel);
    await conPanel("Hotel Centro");
    expect(hotel).toHaveAttribute("aria-current", "true");
    await conPanel("Cámara bala");
    expect(push).not.toHaveBeenCalled();
  });

  it("la que se abrió sola se queda al lado después de una acción, aunque la lista se reacomode", async () => {
    let filas = [FILAS[1]!];
    const margen = { porcentaje: 8, meta: 20, minimo: 10, falta: 1500, sinCosto: 0, flojo: null };
    let firma: Record<string, unknown> = { motivo: "margen", estado: "por_pedir" };
    api({
      lista: () => filas,
      otras: {
        "pedir-aprobacion": () => {
          firma = { motivo: "margen", estado: "pendiente" };
          filas = [{ ...FILAS[1]!, id: 40, folio: "2026-040", clienteNombre: "Torre Sur" }, FILAS[1]!];
          return json(firma);
        },
        "cotizaciones/core/3": () => json(detalleDe(FILAS[1]!, { margen, autorizacion: firma })),
      },
    });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await conPanel(/^Hotel Centro/);
    await user.click(await screen.findByRole("button", { name: "Pedir aprobación" }));
    await tarjeta("Torre Sur");
    await conPanel(/^Hotel Centro/);
    expect(within(panel()).queryByText(/^Torre Sur/)).not.toBeInTheDocument();
  });

  it("una enviada se contesta desde ahí: la ganamos o la perdimos", async () => {
    api({ lista: [FILAS[0]] });
    render(<CotizacionesPage />);
    await conPanel("Cámara bala");
    expect(within(panel()).getByRole("button", { name: "La ganamos" })).toBeInTheDocument();
    expect(within(panel()).getByRole("button", { name: "La perdimos" })).toBeInTheDocument();
    expect(within(panel()).queryByRole("button", { name: "Pedir aprobación" })).not.toBeInTheDocument();
  });

  it("con margen debajo del mínimo pide la firma de dirección; al pedirla, espera", async () => {
    let firma: Record<string, unknown> = { motivo: "margen", estado: "por_pedir" };
    const margen = { porcentaje: 8, meta: 20, minimo: 10, falta: 1500, sinCosto: 0, flojo: { grupo: "MANO_OBRA", etiqueta: "Mano de obra", porcentaje: 0 } };
    const { llamadas } = api({
      otras: {
        "pedir-aprobacion": () => {
          firma = { motivo: "margen", estado: "pendiente" };
          return json(firma);
        },
        "cotizaciones/core/3": () => json(detalleDe(FILAS[1]!, { margen, autorizacion: firma })),
      },
      lista: [FILAS[1]],
    });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    const pasos = await screen.findByRole("list", { name: "Pasos" });
    expect(within(pasos).getAllByRole("listitem").map((li) => li.textContent?.replace(/^\d/, ""))).toEqual(["Borrador", "Aprobación", "Enviada", "Ganada"]);
    expect(within(panel()).getByText(/la autoriza dirección antes de enviarse/)).toBeInTheDocument();
    expect(within(panel()).getByText(/Lo que más lo baja es «Mano de obra»/)).toBeInTheDocument();

    await user.click(within(panel()).getByRole("button", { name: "Pedir aprobación" }));
    expect(await within(panel()).findByRole("button", { name: "La tiene dirección" })).toBeDisabled();
    expect(llamadas.filter((l) => l.url.includes("cotizaciones/3/pedir-aprobacion") && l.metodo === "POST")).toHaveLength(1);
  });

  it("si no se pudo pedir, lo dice y se puede volver a intentar", async () => {
    api({
      lista: [FILAS[1]],
      detalle: { autorizacion: { motivo: "monto", estado: "por_pedir" } },
      otras: { "pedir-aprobacion": () => json({ message: "Sin conexión con dirección" }, 500) },
    });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await conPanel("Cámara bala");
    await user.click(within(panel()).getByRole("button", { name: "Pedir aprobación" }));
    expect(await within(panel()).findByRole("alert")).toHaveTextContent("Sin conexión con dirección");
    expect(within(panel()).getByRole("button", { name: "Pedir aprobación" })).toBeEnabled();
  });

  it("si el detalle no abre, la lista sigue y se reintenta ahí mismo", async () => {
    let falla = true;
    api({ lista: [FILAS[0]], otras: { "cotizaciones/core/7": () => (falla ? json({ message: "No respondió" }, 500) : json(detalleDe(FILAS[0]!))) } });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    expect(await within(await screen.findByRole("complementary", { name: "La cotización elegida" })).findByRole("alert")).toHaveTextContent("No respondió");
    expect(enLista("Plaza Norte")).toBeInTheDocument();
    falla = false;
    await user.click(within(panel()).getByRole("button", { name: "Reintentar" }));
    await conPanel("Cámara bala");
  });
});

describe("marcar varias", () => {
  const LISTA = [
    fila(21, { clienteNombre: "Borrador Uno", estado: "BORRADOR", estadoEtiqueta: "Borrador", sentAt: null, total: 100, createdAt: hace(0) }),
    fila(22, { clienteNombre: "Borrador Dos", estado: "BORRADOR", estadoEtiqueta: "Borrador", sentAt: null, total: 250.5, createdAt: hace(0) }),
    fila(23, { clienteNombre: "Ya enviada", estado: "ENVIADA", total: 40, createdAt: hace(0), sentAt: hace(1) }),
  ];

  /** Abre la página ya marcando, con las casillas a la vista. */
  async function marcando(otras: Record<string, () => Response> = {}) {
    const { llamadas } = api({ lista: LISTA, otras });
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Borrador Uno");
    await user.click(screen.getByRole("button", { name: "Vista" }));
    await user.click(screen.getByRole("menuitem", { name: /Marcar varias/ }));
    return { llamadas, user };
  }

  it("sale la barra con cuántas son y cuánto suman, y solo las acciones que la API sabe hacer", async () => {
    const { user } = await marcando();
    expect(screen.queryByRole("toolbar", { name: /marcadas/ })).not.toBeInTheDocument();
    // Marcando, el detalle se guarda: se está trabajando sobre varias.
    expect(screen.queryByRole("complementary", { name: "La cotización elegida" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Seleccionar NEX-LJ75100126-0021" }));
    await user.click(screen.getByRole("checkbox", { name: "Seleccionar NEX-LJ75100126-0022" }));
    const barra = screen.getByRole("toolbar", { name: /marcadas/ });
    expect(within(barra).getByText("2 seleccionadas")).toBeInTheDocument();
    expect(within(barra).getByText("$350.50")).toBeInTheDocument();
    expect(within(barra).getByRole("button", { name: /Pasar a un compañero/ })).toBeInTheDocument();
    expect(within(barra).getByRole("button", { name: /Marcar revisadas/ })).toBeInTheDocument();
    expect(within(barra).getByRole("button", { name: /Descartar/ })).toBeInTheDocument();
    expect(within(barra).queryByRole("button", { name: /Duplicar|Archivar|Enviar$/ })).not.toBeInTheDocument();

    await user.click(within(barra).getByRole("button", { name: "Quitar selección" }));
    expect(screen.queryByRole("toolbar", { name: /marcadas/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Terminar" }));
    expect(screen.queryByRole("checkbox", { name: /Seleccionar/ })).not.toBeInTheDocument();
    expect(await screen.findByRole("complementary", { name: "La cotización elegida" })).toBeInTheDocument();
  });

  it("pasar a un compañero: a los borradores sí, a la enviada no (y dice por qué), una por una", async () => {
    const { llamadas, user } = await marcando();
    await user.click(screen.getByRole("button", { name: "Marcar todas" }));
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
    const { llamadas, user } = await marcando({
      "cotizaciones/21/revisar": () => json({ message: "La cotización ya fue enviada" }, 400),
    });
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
    const { llamadas, user } = await marcando();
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

describe("en el teléfono", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: /max-width: 600px/.test(q), addEventListener: () => undefined, removeEventListener: () => undefined }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("el estado se elige en Filtros y Archivo e Importar van en el menú de la lista", async () => {
    api();
    const user = userEvent.setup();
    render(<CotizacionesPage />);
    await tarjeta("Plaza Norte");
    expect(screen.queryByRole("group", { name: "Filtrar por estado" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Vista y más" }));
    expect(screen.getByRole("menuitem", { name: "Archivo" })).toHaveAttribute("href", "/erp/cotizaciones/archivo");
    expect(screen.getByRole("menuitem", { name: "Importar de mi Excel" })).toHaveAttribute("href", "/erp/cotizaciones/nueva?importar=1");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    const estados = screen.getByRole("radiogroup", { name: "Estado" });
    await user.click(within(estados).getByRole("radio", { name: /^Borrador/ }));
    expect(enLista("Plaza Norte")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quitar el filtro Estado: Borrador" }));
    expect(enLista("Plaza Norte")).toBeInTheDocument();
  });
});
