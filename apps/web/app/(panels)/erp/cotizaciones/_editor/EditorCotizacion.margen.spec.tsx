import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CotizacionDetalle } from "@/lib/cotizaciones-api";
import EditorCotizacion from "./EditorCotizacion";

/**
 * El margen general, antes o después del IVA (decisión de Adam, 05-12-2026): el control junto al porcentaje, el desglose de
 * los totales, y lo que viaja al guardar. Las cotizaciones nuevas nacen «antes del IVA»; una guardada sin el dato es «después
 * del IVA», como siempre, y quien la maneja puede cambiarlo.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/cotizaciones/7",
  useSearchParams: () => new URLSearchParams(""),
  useParams: () => ({ id: "7" }),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 1, nombre: "Persona Demo" }, token: "jwt" }),
}));

const TERMINOS = {
  modalidad: "SUMINISTRO",
  titulo: "Términos y condiciones",
  lineas: [],
  partes: [{ clave: "pago", titulo: "Forma de pago", texto: "Se requiere un 50 % de anticipo.", personalizado: false }],
};

const VERSION_ABIERTA = "2026-11-29T20:00:00.000Z";
const versionDelGuardado = (n: number) => new Date(Date.parse(VERSION_ABIERTA) + n * 90 * 60 * 1000).toISOString();

/** 2 × $100 con IVA 16 y margen 20: 232 de base, 278.40 de total. Sin `marginMode`: una cotización de antes de que existiera. */
const VIEJA = {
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
  marginPercent: 20,
  currency: "MXN",
  subtotal: 200,
  taxTotal: 32,
  total: 278.4,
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

/** La misma cotización guardada ya con el margen antes del IVA: subtotal 240, IVA 38.40, total 278.40. */
const ANTES = { ...VIEJA, marginMode: "ANTES_IVA", subtotal: 240, taxTotal: 38.4 } as unknown as CotizacionDetalle;

const json = (cuerpo: unknown, status = 200): Response =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

type Llamada = { url: string; method: string; body: Record<string, unknown> | null };
const esGuardado = (l: Llamada) => l.method === "PUT" && /cotizaciones\/7$/.test(l.url);

function servidor(valoresPorOmision: unknown = []) {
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
      if (llamada.method === "POST" && /\/cotizaciones$/.test(url)) {
        return json({ id: 7, quoteNumber: VIEJA.quoteNumber, salesClientId: null, updatedAt: VERSION_ABIERTA }, 201);
      }
      if (esGuardado(llamada)) {
        guardados += 1;
        return json({ id: 7, quoteNumber: VIEJA.quoteNumber, salesClientId: 7, updatedAt: versionDelGuardado(guardados) });
      }
      if (/cotizaciones\/valores-por-omision/.test(url)) return json(valoresPorOmision);
      if (/cotizaciones\/core\/7$/.test(url)) return json(VIEJA);
      return json([]);
    }),
  );
  return { llamadas, guardados: () => llamadas.filter(esGuardado) };
}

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

const antes = () => screen.getByRole("radio", { name: "Margen antes del IVA" });
const despues = () => screen.getByRole("radio", { name: "Margen después del IVA" });
const totales = () => within(screen.getByLabelText("Totales"));
const total = () => screen.getByTestId("total-cotizacion");

describe("EditorCotizacion · margen antes o después del IVA", () => {
  it("una cotización de antes (sin el dato) se abre «después del IVA»: el desglose y el total son los de siempre", async () => {
    servidor();
    render(<EditorCotizacion inicial={VIEJA} />);
    await screen.findByLabelText("Porcentaje de margen");

    expect(screen.getByRole("radiogroup", { name: "Dónde se aplica el margen" })).toBeInTheDocument();
    expect(despues()).toBeChecked();
    expect(antes()).not.toBeChecked();
    expect(screen.getByText("Subtotal e IVA van sin margen; el margen se suma al final.")).toBeInTheDocument();

    expect(totales().getByText("Margen 20%")).toBeInTheDocument();
    expect(totales().queryByText(/Incluye margen/)).not.toBeInTheDocument();
    expect(total()).toHaveTextContent("278.40");
    // Subtotal e IVA van sin margen.
    expect(totales().getByText("Subtotal").nextSibling).toHaveTextContent("$200.00");
    expect(totales().getByText("IVA").nextSibling).toHaveTextContent("$32.00");
  });

  it("una guardada «antes del IVA» enseña el subtotal con el margen y una línea tenue de cuánto incluye; el total no cambia", async () => {
    servidor();
    render(<EditorCotizacion inicial={ANTES} />);
    await screen.findByLabelText("Porcentaje de margen");

    expect(antes()).toBeChecked();
    expect(screen.getByText("El margen sube el subtotal y el IVA se calcula sobre eso.")).toBeInTheDocument();
    expect(totales().getByText("Subtotal").nextSibling).toHaveTextContent("$240.00");
    expect(totales().getByText("IVA").nextSibling).toHaveTextContent("$38.40");
    // El margen ya va dentro: no hay renglón de «Margen» que se sume otra vez, solo lo que incluye.
    expect(totales().queryByText("Margen 20%")).not.toBeInTheDocument();
    const incluye = totales().getByText("Incluye margen 20 %");
    expect(incluye.nextSibling).toHaveTextContent("$40.00");
    expect(total()).toHaveTextContent("278.40");
  });

  it("cambiar el modo en una cotización existente cambia el desglose (no el total) y se guarda solo ese campo", async () => {
    const api = servidor();
    render(<EditorCotizacion inicial={VIEJA} />);
    await screen.findByLabelText("Porcentaje de margen");

    fireEvent.click(antes());

    expect(antes()).toBeChecked();
    expect(despues()).not.toBeChecked();
    expect(screen.getByText("El margen sube el subtotal y el IVA se calcula sobre eso.")).toBeInTheDocument();
    expect(totales().getByText("Subtotal").nextSibling).toHaveTextContent("$240.00");
    expect(totales().getByText("IVA").nextSibling).toHaveTextContent("$38.40");
    expect(totales().getByText("Incluye margen 20 %").nextSibling).toHaveTextContent("$40.00");
    expect(totales().queryByText("Margen 20%")).not.toBeInTheDocument();
    expect(total()).toHaveTextContent("278.40");

    await pasar(ESPERA_AUTOGUARDADO);
    expect(api.guardados()).toHaveLength(1);
    expect(api.guardados()[0].body).toEqual({ marginMode: "ANTES_IVA", versionEsperada: VERSION_ABIERTA });

    // Y de vuelta: queda como estaba y el guardado también lo dice.
    fireEvent.click(despues());
    expect(totales().getByText("Margen 20%")).toBeInTheDocument();
    expect(total()).toHaveTextContent("278.40");
    await pasar(ESPERA_AUTOGUARDADO);
    expect(api.guardados()[1].body).toEqual({ marginMode: "DESPUES_IVA", versionEsperada: versionDelGuardado(1) });
  });

  it("cambiar el porcentaje con el modo ya puesto no vuelve a mandar el modo", async () => {
    const api = servidor();
    render(<EditorCotizacion inicial={ANTES} />);
    const margen = await screen.findByLabelText("Porcentaje de margen");

    fireEvent.change(margen, { target: { value: "10" } });
    // 2 × 100 con 10 % antes del IVA: 220 + 35.20 = 255.20.
    expect(totales().getByText("Subtotal").nextSibling).toHaveTextContent("$220.00");
    expect(totales().getByText("IVA").nextSibling).toHaveTextContent("$35.20");
    expect(total()).toHaveTextContent("255.20");
    await pasar(ESPERA_AUTOGUARDADO);

    expect(api.guardados()[0].body).toEqual({ marginPercent: 10, versionEsperada: VERSION_ABIERTA });
  });

  it("editar otra cosa en una cotización de antes no le pone el modo (la API conserva el guardado)", async () => {
    const api = servidor();
    render(<EditorCotizacion inicial={VIEJA} />);
    fireEvent.change(await screen.findByLabelText("Título del proyecto"), { target: { value: "Renovación del CCTV 2" } });
    await pasar(ESPERA_AUTOGUARDADO);

    expect(api.guardados()[0].body).toEqual({ projectName: "Renovación del CCTV 2", versionEsperada: VERSION_ABIERTA });
  });

  it("con el teclado: las flechas cambian de opción en el grupo y la opción elegida es la que tiene el foco", async () => {
    servidor();
    render(<EditorCotizacion inicial={VIEJA} />);
    await screen.findByLabelText("Porcentaje de margen");
    await pasar(100);

    // Solo la elegida entra en el orden de Tab.
    expect(despues()).toHaveAttribute("tabindex", "0");
    expect(antes()).toHaveAttribute("tabindex", "-1");
    act(() => despues().focus());
    fireEvent.keyDown(despues(), { key: "ArrowLeft" });

    expect(antes()).toBeChecked();
    expect(antes()).toHaveFocus();
    expect(screen.getByRole("radiogroup", { name: "Dónde se aplica el margen" })).toHaveAccessibleDescription(
      "El margen sube el subtotal y el IVA se calcula sobre eso.",
    );
  });

  it("una cotización bloqueada se lee pero no se cambia", async () => {
    servidor();
    render(<EditorCotizacion inicial={{ ...ANTES, estado: "ENVIADA", estadoEtiqueta: "Enviada", bloqueada: true, sentAt: "2026-11-28T18:00:00.000Z", hilo: null } as unknown as CotizacionDetalle} />);
    await screen.findByLabelText("Porcentaje de margen");

    expect(antes()).toBeChecked();
    expect(antes()).toBeDisabled();
    expect(despues()).toBeDisabled();
  });

  it("una cotización nueva nace «antes del IVA» y lo manda al crearse", async () => {
    const api = servidor();
    render(<EditorCotizacion inicial={null} />);

    expect(await screen.findByRole("radio", { name: "Margen antes del IVA" })).toBeChecked();
    expect(despues()).not.toBeChecked();

    fireEvent.change(await screen.findByPlaceholderText("Buscar o escribir cliente"), { target: { value: "Plaza Sur" } });
    await pasar(ESPERA_AUTOGUARDADO);
    const altas = api.llamadas.filter((l) => l.method === "POST" && /\/cotizaciones$/.test(l.url));
    expect(altas).toHaveLength(1);
    expect(altas[0].body).toMatchObject({ marginMode: "ANTES_IVA", marginPercent: 20 });
  });

  it("si la API de valores por omisión dice otro modo, la nueva nace con ese", async () => {
    servidor({ marginPercent: 20, marginMode: "DESPUES_IVA", depositPercent: 50, validityDays: 15 });
    render(<EditorCotizacion inicial={null} />);
    await screen.findByLabelText("Porcentaje de margen");
    await pasar(50);

    expect(despues()).toBeChecked();
  });
});
