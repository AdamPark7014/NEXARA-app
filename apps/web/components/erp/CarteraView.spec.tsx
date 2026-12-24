import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { erpFetch, quien, avisos } = vi.hoisted(() => ({
  erpFetch: vi.fn(),
  quien: { user: { token: "t", email: "", permissions: [] as string[] } },
  avisos: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: quien.user, token: "t", isContextReady: true }) }));
vi.mock("@/lib/erp-api", async (real) => ({ ...(await real<typeof import("@/lib/erp-api")>()), erpFetch }));
vi.mock("@/components/Toast", () => ({ toast: avisos }));
vi.mock("@/components/mesa-contable/MesaPagina", () => ({
  MesaPagina: ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
    <div>
      <h1>{titulo}</h1>
      {children}
    </div>
  ),
}));

import CarteraView from "./CarteraView";

const contraparte = { tipo: "cliente", id: 4, nombre: "IPADE", rfc: null };
const obra = { id: "obra-8", clave: "obra-8", nombre: "Biblioteca", origen: "obra" };
const fila = { id: 11, folio: "F-1182", uuid: null, contraparte, proyecto: obra, emision: "2026-11-18", vencimiento: "2026-12-18", diasVencido: 6, aging: "vencido", monto: 186000, pagado: 0, pendiente: 186000, moneda: "MXN", estado: "vencida", estadoEtiqueta: "Vencida", estadoTono: "bad", cancelada: false, tieneXml: false, tienePdf: false };
const tramo = { monto: 0, documentos: 0 };
const lista = {
  kind: "cxc",
  filtros: { contrapartes: [{ id: 4, nombre: "IPADE" }], proyectos: [{ id: "obra-8", nombre: "Biblioteca" }] },
  totales: { documentos: 1, total: 186000, pagado: 0, pendiente: 186000, vencido: 186000, otras: [{ moneda: "USD", pendiente: 5000 }] },
  aging: { vencido: { monto: 186000, documentos: 1 }, hoy: tramo, proximos7: tramo, proximos30: tramo, mas30: tramo, sinFecha: tramo },
  agingEtiquetas: { vencido: "Vencido", hoy: "Hoy", proximos7: "7 días", proximos30: "30 días", mas30: "Más de 30", sinFecha: "Sin fecha" },
  rows: [fila],
  meta: { total: 1, page: 1, limit: 200, totalPages: 1, truncado: false },
};
const pago = { id: 70, fecha: "2026-12-20", monto: 86000, metodo: "SPEI", referencia: null, claveRastreo: null, banco: null, notas: null, complementoUuid: null, registradoPor: "Contabilidad" };
const detalle = (d: { factura?: object; pagos?: object[]; saldo?: object } = {}) => ({
  kind: "cxc",
  factura: { id: 11, folio: "F-1182", uuid: null, emision: "2026-11-18", vencimiento: "2026-12-18", diasVencido: 6, moneda: "MXN", subtotal: 160344.83, impuestos: 25655.17, estado: "vencida", estadoEtiqueta: "Vencida", estadoTono: "bad", cancelada: false, motivoCancelacion: null, formaPago: "FP03", metodoPago: "PUE", usoCfdi: "G03", notas: null, match: null, ...d.factura },
  contraparte,
  proyecto: obra,
  conceptos: [],
  pagos: d.pagos ?? [],
  saldo: { total: 186000, pagado: 0, pendiente: 186000, porcentajePagado: 0, ...d.saldo },
  documentos: [],
  historial: [],
});
const contestar = (rutas: Record<string, unknown>) =>
  erpFetch.mockImplementation(async (ruta: string, _t: string, init?: RequestInit) => {
    const clave = `${init?.method ?? "GET"} ${ruta.split("?")[0]}`;
    if (!(clave in rutas)) throw new Error(`sin respuesta para ${clave}`);
    return rutas[clave];
  });
const abrir = (q = "") => {
  window.history.replaceState(null, "", `/erp/contabilidad/cuentas-por-cobrar${q}`);
  return render(<CarteraView kind="cxc" title="Por cobrar" subtitle="" emptyTitle="Nada" emptyDescription="" />);
};
const LISTA = "GET accounting/workspace/cxc";
const FICHA = "GET accounting/workspace/cxc/11";
const llamadas = (metodo: string) => erpFetch.mock.calls.filter((c) => (c[2]?.method ?? "GET") === metodo);

describe("Por cobrar y por pagar", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    quien.user = { token: "t", email: "", permissions: ["invoicing.view", "invoicing.manage"] };
    erpFetch.mockReset();
    avisos.success.mockReset();
    avisos.error.mockReset();
    contestar({ [LISTA]: lista, [FICHA]: detalle() });
  });

  it("«Cobrar» de la portada abre el registro con el saldo completo y limpia la dirección", async () => {
    abrir("?factura=11&registrar=1");
    expect(await screen.findByRole("dialog", { name: "Registrar cobro" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("186000.00")).toBeInTheDocument();
    expect(window.location.search).not.toMatch(/factura|registrar/);
  });

  it("sin permiso para cobrar, el enlace solo enseña la factura", async () => {
    quien.user = { token: "t", email: "", permissions: ["invoicing.view"] };
    contestar({ [LISTA]: lista, [FICHA]: detalle({ pagos: [pago] }) });
    abrir("?factura=11&registrar=1");
    expect(await screen.findByText("03 · Transferencia electrónica")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Registrar cobro" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Registrar cobro/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Deshacer/ })).toBeNull();
  });

  it("los dólares van aparte y el proyecto en obra se lee en la lista", async () => {
    abrir();
    expect((await screen.findAllByText(/además US\$5,000/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Biblioteca").length).toBeGreaterThan(0);
  });

  it("el filtro que trae la dirección se aplica desde la primera carga que cuenta", async () => {
    abrir("?estado=vencidas&proyecto=obra-8");
    await waitFor(() => expect(erpFetch.mock.calls.some((c) => String(c[0]).includes("estado=vencidas") && String(c[0]).includes("proyecto=obra-8"))).toBe(true));
  });

  it("un cobro registrado por error se quita con su motivo", async () => {
    contestar({
      [LISTA]: lista,
      [FICHA]: detalle({ pagos: [pago], saldo: { pagado: 86000, pendiente: 100000, porcentajePagado: 46 } }),
      "POST accounting/invoices/payments/70/deshacer": { pagoId: 70, facturaId: 11, folio: "F-1182", importe: 86000, esCobro: true },
    });
    abrir("?factura=11");
    fireEvent.click(await screen.findByRole("button", { name: /Deshacer/ }));
    const dialogo = await screen.findByRole("dialog", { name: "Deshacer este cobro" });
    fireEvent.change(within(dialogo).getByRole("textbox"), { target: { value: "Era de otra factura" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(avisos.success).toHaveBeenCalledWith(expect.stringContaining("$86,000.00 de F-1182")));
    expect(JSON.parse(String(llamadas("POST")[0][2]?.body))).toEqual({ motivo: "Era de otra factura" });
  });

  it("con el complemento de pago ya timbrado no se ofrece quitarlo", async () => {
    contestar({ [LISTA]: lista, [FICHA]: detalle({ pagos: [{ ...pago, complementoUuid: "AAA-1" }] }) });
    abrir("?factura=11");
    expect(await screen.findByText(/Pagos aplicados \(1\)/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Deshacer/ })).toBeNull();
  });
});
