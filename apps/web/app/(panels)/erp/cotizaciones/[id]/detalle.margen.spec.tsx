import React from "react";
import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import CotizacionDetallePage from "./page";

/**
 * La ficha de una cotización guardada, con el margen antes o después del IVA (decisión de Adam, 05-12-2026). Antes del IVA
 * el margen ya va dentro del subtotal y el desglose suma exacto al total; una guardada sin el dato es «después del IVA»
 * y se ve como siempre.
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

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const BASE = {
  id: 7,
  folio: "NEX-LJ75100126-0007",
  quoteNumber: "NEX-LJ75100126-0007",
  conNomenclatura: true,
  necesitaRefolio: false,
  estado: "BORRADOR",
  estadoEtiqueta: "Borrador",
  bloqueada: false,
  segmento: "COMERCIAL",
  segmentoEtiqueta: "Comercial",
  revision: 1,
  issueDate: "2026-12-01T00:00:00.000Z",
  validUntil: "2026-12-19T00:00:00.000Z",
  clientName: "Clínica Santa Elena",
  salesClientId: 7,
  clientEmail: "compras@clinica.mx",
  projectName: "CCTV recepción",
  currency: "MXN",
  conIva: true,
  marginPercent: 20,
  incluyeInstalacion: false,
  terminos: { modalidad: "SUMINISTRO", titulo: "Términos", lineas: [], partes: [] },
  grupos: [],
  totalesPorGrupo: { EQUIPOS: 0, MATERIALES: 0, MANO_DE_OBRA: 0 },
  // Bruto 5,500 (3 × 1,500 + 4 h × 250), descuento 10 % = 550, neto 4,950, IVA 792: base 5,742.
  items: [{ id: 1, name: "Cámara IP bala 4 MP", unit: "Pieza", qty: 3, unitPrice: 1500, laborHours: 4, laborRate: 250, discount: 10, tax: 16 }],
  elaboro: { id: 1, nombre: "Mariana López", clave: "ML", siglas: "ML" },
  participantes: [],
  actividades: [],
};

/** Guardada antes del IVA: todo ya × 1.20 (6,600 − 660 + 950.40 = 6,890.40). */
const ANTES_IVA = { ...BASE, marginMode: "ANTES_IVA", subtotal: 6600, discountTotal: 660, taxTotal: 950.4, iepsTotal: 0, retentionTotal: 0, total: 6890.4 };

/** Guardada como siempre: subtotal e IVA sin margen (5,500 − 550 + 792 = 5,742) y el total ya con margen. */
const DESPUES_IVA = { ...BASE, subtotal: 5500, discountTotal: 550, taxTotal: 792, total: 6890.4 };

function servidor(detalle: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: RequestInfo | URL) => {
      const url = String(entrada);
      if (url.includes("cotizaciones/core/7")) return json(detalle);
      if (url.includes("expediente")) return json({ entradas: [], total: 0, puedeNota: true });
      return json({ message: "no esperado" }, 404);
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

/** El desglose de abajo: cada renglón es una pareja rótulo (dt) y cifra (dd). */
function desglose(): Record<string, string> {
  const lista = screen.getByText("Subtotal", { selector: "dt" }).closest("dl")!;
  const renglones: Record<string, string> = {};
  for (const dt of within(lista).getAllByText(/./, { selector: "dt" })) renglones[dt.textContent ?? ""] = dt.nextElementSibling?.textContent ?? "";
  return renglones;
}

describe("ficha de cotización · margen antes o después del IVA", () => {
  it("antes del IVA: subtotal con el margen, descuento, IVA y total que suman exacto, y una línea de cuánto margen incluye", async () => {
    servidor(ANTES_IVA);
    render(<CotizacionDetallePage />);
    await screen.findByRole("heading", { level: 1, name: /NEX-LJ75100126-0007/ });

    expect(desglose()).toEqual({
      Subtotal: "$6,600.00",
      "Incluye margen 20 %": "$1,100.00",
      Descuento: "−$660.00",
      "IVA 16 %": "$950.40",
      Total: "$6,890.40",
    });
    // 6,600 − 660 + 950.40 = 6,890.40: nada de «Ajuste» ni de un renglón de margen que se sume otra vez.
    expect(screen.queryByText("Ajuste")).not.toBeInTheDocument();
    expect(screen.getByText("Antes del IVA: sube el subtotal")).toBeInTheDocument();
  });

  it("antes del IVA, con IEPS y retenciones guardados, también salen en el desglose", async () => {
    servidor({ ...ANTES_IVA, iepsTotal: 80, retentionTotal: 40, total: 6930.4 });
    render(<CotizacionDetallePage />);
    await screen.findByRole("heading", { level: 1, name: /NEX-LJ75100126-0007/ });

    expect(desglose()).toMatchObject({ IEPS: "$80.00", Retenciones: "−$40.00", Total: "$6,930.40" });
    expect(screen.queryByText("Ajuste")).not.toBeInTheDocument();
  });

  it("una guardada sin el dato (de antes) se ve como siempre: subtotal e IVA sin margen y la diferencia como «Ajuste»", async () => {
    servidor(DESPUES_IVA);
    render(<CotizacionDetallePage />);
    await screen.findByRole("heading", { level: 1, name: /NEX-LJ75100126-0007/ });

    const renglones = desglose();
    expect(renglones).toMatchObject({ Subtotal: "$5,500.00", "IVA 16 %": "$792.00", Total: "$6,890.40" });
    expect(renglones).toHaveProperty("Ajuste");
    expect(renglones).not.toHaveProperty("Incluye margen 20 %");
    expect(renglones).not.toHaveProperty("Descuento");
    expect(screen.getByText("Sobre el total con IVA")).toBeInTheDocument();
  });

  it("el total de la ficha es el mismo en los dos modos", async () => {
    for (const detalle of [ANTES_IVA, DESPUES_IVA]) {
      servidor(detalle);
      const { unmount } = render(<CotizacionDetallePage />);
      await screen.findByRole("heading", { level: 1, name: /NEX-LJ75100126-0007/ });
      expect(screen.getByText("Total de la cotización").parentElement).toHaveTextContent("$6,890.40");
      unmount();
    }
  });
});
