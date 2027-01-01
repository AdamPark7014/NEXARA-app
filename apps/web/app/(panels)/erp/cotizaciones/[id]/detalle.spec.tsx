import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import CotizacionDetallePage from "./page";

/**
 * La ficha de una cotización (dirección visual v2): folio · cliente y estado, etapas reales, el botón que sigue según el
 * estado, datos para decidir, partidas y totales; los estados de carga, error y sin permiso. Nada inventado.
 */

const empujar = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: empujar }),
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
  atencion: "Dra. Lucía Herrera",
  projectName: "CCTV recepción",
  currency: "MXN",
  conIva: true,
  subtotal: 12000,
  taxTotal: 1920,
  total: 13920,
  incluyeInstalacion: false,
  terminos: { modalidad: "SUMINISTRO", titulo: "Términos", lineas: [], partes: [{ clave: "pago", titulo: "Forma de pago", texto: "50 % anticipo, 50 % entrega", personalizado: false }] },
  grupos: [],
  totalesPorGrupo: { EQUIPOS: 12000, MATERIALES: 0, MANO_DE_OBRA: 0 },
  items: [
    { id: 1, name: "Cámara IP bala 4 MP", unit: "Pieza", qty: 6, unitPrice: 1500, discount: 0, tax: 16 },
    { id: 2, name: "Grabador NVR de 8 canales", unit: "Pieza", qty: 1, unitPrice: 3000, discount: 0, tax: 16 },
  ],
  elaboro: { id: 1, nombre: "Mariana López", clave: "ML", siglas: "ML" },
  participantes: [],
  actividades: [],
};

function servidor(detalle: Record<string, unknown>, respuesta?: () => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: RequestInfo | URL) => {
      const url = String(entrada);
      if (url.includes("cotizaciones/core/7")) return respuesta ? respuesta() : json(detalle);
      if (url.includes("expediente")) return json({ entradas: [], total: 0, puedeNota: true });
      return json({ message: "no esperado" }, 404);
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  empujar.mockClear();
});

describe("ficha de cotización v2", () => {
  it("borrador completo: folio · cliente, estado, etapas, total, datos reales y «Enviar al cliente» como primario", async () => {
    servidor(BASE);
    render(<CotizacionDetallePage />);
    expect(await screen.findByRole("heading", { level: 1, name: /NEX-LJ75100126-0007\s*·\s*Clínica Santa Elena/ })).toBeInTheDocument();
    expect(screen.getAllByText("Borrador").length).toBeGreaterThan(0);

    const etapas = within(screen.getByRole("list", { name: "Etapas" })).getAllByRole("listitem");
    expect(etapas.map((e) => e.textContent)).toEqual(["Borrador", "Enviada", "Ganada", "Proyecto", "Facturada"]);
    expect(etapas[0]).toHaveAttribute("aria-current", "step");

    expect(screen.getByText("Total de la cotización")).toBeInTheDocument();
    expect(screen.getAllByText("$13,920.00").length).toBeGreaterThan(0);
    expect(screen.getByText("Hasta el 19 de diciembre")).toBeInTheDocument();
    expect(screen.getByText("50 % anticipo, 50 % entrega")).toBeInTheDocument();
    expect(screen.getByText("Dra. Lucía Herrera")).toBeInTheDocument();
    expect(screen.getByText("Cámara IP bala 4 MP")).toBeInTheDocument();
    expect(screen.getByText("IVA 16 %")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Enviar al cliente" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    // Lo que la API no trae no se pinta.
    expect(screen.queryByText(/Cliente al corriente/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Meta de la empresa/)).not.toBeInTheDocument();
  });

  it("sin destino, «Enviar» pregunta para qué es con su cliente puesto y sigue con el correo", async () => {
    let falta = true;
    const mandados: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
        const url = String(entrada);
        if (url.includes("cotizaciones/7/destino")) {
          mandados.push(JSON.parse(String(init?.body)));
          falta = false;
          return json({ id: 7, destino: "OPERATIVO", clienteFinalId: 3 });
        }
        if (url.includes("cotizaciones/core/7")) return json({ ...BASE, seccion: "OPERATIVO", faltaDestino: falta });
        if (url.includes("expediente")) return json({ entradas: [], total: 0, puedeNota: true });
        if (url.includes("opciones")) return json({ proyectos: [{ id: 2, titulo: "Red de datos", cliente: "Clínica Santa Elena", terminado: false }], clientesFinales: [], clientes: [], tipos: [] });
        return json({ message: "no esperado" }, 404);
      }),
    );
    render(<CotizacionDetallePage />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Enviar al cliente" }))[0]!);
    const pregunta = await screen.findByRole("dialog", { name: "Antes de enviarla, ¿para qué es?" });
    await waitFor(() => expect(within(pregunta).getByRole("combobox")).toHaveDisplayValue("Clínica Santa Elena"));
    await userEvent.click(within(pregunta).getByRole("button", { name: "Seguir" }));
    const correo = await screen.findByRole("dialog", { name: "Enviar por correo" });
    expect(within(correo).getByRole("button", { name: "Enviar" })).toBeEnabled();
    expect(mandados).toEqual([expect.objectContaining({ destino: "OPERATIVO", suCliente: true })]);
    expect(empujar).not.toHaveBeenCalled();
  });

  it("borrador al que le falta el cliente: lo siguiente es editar y se dice qué falta", async () => {
    servidor({ ...BASE, clientName: "", salesClientId: null });
    render(<CotizacionDetallePage />);
    expect(await screen.findByText(/Para enviarla: pon el cliente\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar al cliente" })).toBeDisabled();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Editar" }));
    expect(empujar).toHaveBeenCalledWith(expect.stringContaining("/erp/cotizaciones/7?editar=1"));
  });

  it("con un cliente escrito pero sin vincular, el aviso lo nombra y la tarjeta lo marca", async () => {
    servidor({ ...BASE, clientName: "Clínica Santa Elena", salesClientId: null });
    render(<CotizacionDetallePage />);
    expect(await screen.findByText(/vincula «Clínica Santa Elena» a un cliente de Clientes/)).toBeInTheDocument();
    expect(screen.getByText("Sin vincular")).toBeInTheDocument();
  });

  it("el folio con la clave de RH en ceros se lee corto y conserva el entero en el título", async () => {
    servidor({ ...BASE, folio: "NEX-RA00000000-0001", quoteNumber: "NEX-RA00000000-0001" });
    render(<CotizacionDetallePage />);
    const folio = await screen.findByText("NEX-RA-0001");
    expect(folio).toHaveAttribute("title", "NEX-RA00000000-0001");
  });

  it("enviada: lo que falta es la respuesta del cliente (la ganamos / la perdimos)", async () => {
    servidor({ ...BASE, estado: "ENVIADA", estadoEtiqueta: "Enviada", bloqueada: true, sentAt: new Date().toISOString() });
    render(<CotizacionDetallePage />);
    expect(await screen.findByRole("button", { name: "La ganamos" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "La perdimos" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar al cliente" })).not.toBeInTheDocument();
    const etapas = within(screen.getByRole("list", { name: "Etapas" })).getAllByRole("listitem");
    expect(etapas[1]).toHaveAttribute("aria-current", "step");
  });

  it("perdida: dice el motivo que quedó y se retoma como borrador", async () => {
    servidor({ ...BASE, estado: "RECHAZADA", estadoEtiqueta: "Rechazada", bloqueada: true, sentAt: "2026-12-01T10:00:00.000Z", rejectedReason: "Eligió otro proveedor por precio.", rejectedByName: "Mariana López" });
    render(<CotizacionDetallePage />);
    expect(await screen.findByText(/Eligió otro proveedor por precio\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retomar como borrador" })).toBeInTheDocument();
  });

  it("mientras llega, un esqueleto con la forma de la ficha", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    render(<CotizacionDetallePage />);
    expect(screen.getByRole("status", { name: "Cargando la cotización" })).toBeInTheDocument();
  });

  it("sin permiso (403): lo dice claro, sin «Reintentar»", async () => {
    servidor(BASE, () => json({ statusCode: 403, message: "Forbidden resource" }, 403));
    render(<CotizacionDetallePage />);
    expect(await screen.findByText("No tienes permiso para ver esta cotización")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("error del servidor: muestra el mensaje de la API y deja reintentar", async () => {
    let intentos = 0;
    servidor(BASE, () => {
      intentos += 1;
      return intentos === 1 ? json({ message: "La base de datos no contestó." }, 500) : json(BASE);
    });
    render(<CotizacionDetallePage />);
    expect(await screen.findByText(/La base de datos no contestó\./)).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument());
  });
});
