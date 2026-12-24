import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { api, getResumen, quien } = vi.hoisted(() => ({
  api: { cargarHoy: vi.fn() },
  getResumen: vi.fn(),
  quien: { user: { token: "t", roleKey: "contabilidad", email: "", permissions: [] as string[] } },
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: quien.user, token: "t", isContextReady: true }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/erp/contabilidad" }));
vi.mock("@/lib/contabilidad-hoy", async (real) => ({ ...(await real<typeof import("@/lib/contabilidad-hoy")>()), ...api }));
vi.mock("@/lib/mesa-contable", async (real) => ({
  ...(await real<typeof import("@/lib/mesa-contable")>()),
  getResumen,
}));

import ContabilidadHoyPage from "./page";

const MESA = ["contabilidad.view", "contabilidad.manage", "accounting.view", "invoicing.view", "invoicing.manage", "banking.view"];
const TODO = { facturar: true, verBanco: true, cuadrar: true, cerrar: true, nomina: true };
const pendiente = (d: object) => ({ clave: "x", tipo: "COBRO", titulo: "x", detalle: "", importe: null, moneda: "MXN", accion: "Ver", href: "/x", urgente: true, ...d });
const PENDIENTES = [
  pendiente({ clave: "COBRAR:1", titulo: "IPADE · factura F-1182", detalle: "Venció hace 6 días", importe: 186000, accion: "Cobrar", href: "/erp/contabilidad/cuentas-por-cobrar?factura=1&registrar=1" }),
  pendiente({ clave: "NOMINA:1", tipo: "NOMINA", titulo: "Nómina de la 2.ª quincena de diciembre", importe: 238600, accion: "Revisar", href: "/erp/contabilidad/pre-nomina" }),
];
const atajo = (clave: string, titulo: string, detalle: string) => ({ clave, titulo, detalle, href: `/erp/contabilidad/${clave}` });
const hoy = (d: object = {}) => ({
  hoy: "2026-12-24",
  periodo: { from: "2026-12-01", to: "2026-12-24" },
  cifras: {
    banco: { total: 612400, otras: [], cuentas: 1 },
    meDeben: { total: 1283000, otras: [{ moneda: "USD", total: 5000 }], facturas: 3, vencido: 186000 },
    deboPagar: { total: 284900, otras: [], facturas: 5, vencido: 0 },
    nomina: { borradores: 1, importe: 238600 },
    porFacturar: 6,
    borradores: 2,
  },
  pendientes: PENDIENTES,
  atajos: [atajo("cobrar", "Cobrar", "3 facturas por cobrar"), atajo("banco", "Cuadrar banco", "14 sin cuadrar"), atajo("facturas", "Facturas", "6 por facturar")],
  mes: { entro: 1912000, salio: 1404500, quedo: 507500, desglose: [{ clave: "proveedores", etiqueta: "Proveedores", importe: 1000000 }, { clave: "gastos", etiqueta: "Gastos", importe: 404500 }], sinNomina: false },
  arranque: { cuentas: true, periodo: true, banco: true },
  acceso: TODO,
  ...d,
});
const VACIO = {
  pendientes: [],
  cifras: { banco: { total: 0, otras: [], cuentas: 0 }, meDeben: { total: 0, otras: [], facturas: 0, vencido: 0 }, deboPagar: { total: 0, otras: [], facturas: 0, vencido: 0 }, nomina: null, porFacturar: 0, borradores: 0 },
  mes: { entro: 0, salio: 0, quedo: 0, desglose: [], sinNomina: false },
};

const abrir = (q = "") => {
  window.history.replaceState(null, "", `/erp/contabilidad${q}`);
  return render(<ContabilidadHoyPage />);
};

describe("Contabilidad · ¿Qué hay que hacer hoy?", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    quien.user = { token: "t", roleKey: "contabilidad", email: "", permissions: MESA };
    api.cargarHoy.mockReset().mockResolvedValue(hoy());
    getResumen.mockResolvedValue({ porFacturar: 6, pagosPendientes: 2 });
  });

  it("pone lo urgente con su importe y el botón que lo resuelve", async () => {
    abrir();
    const cobrar = await screen.findByRole("link", { name: "Cobrar: IPADE · factura F-1182" });
    expect(cobrar).toHaveAttribute("href", "/erp/contabilidad/cuentas-por-cobrar?factura=1&registrar=1");
    expect(screen.getByText("$186,000")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Lo que no puede esperar\s*2 cosas/ })).toBeInTheDocument();
    expect(screen.getByText("Contabilidad · Diciembre")).toBeInTheDocument();
  });

  it("dice las cifras sin sumar dólares a los pesos", async () => {
    abrir();
    expect(await screen.findByText("$1.28 M")).toBeInTheDocument();
    expect(screen.getByText("y US$5,000")).toBeInTheDocument();
    expect(screen.getByText("nómina en borrador")).toBeInTheDocument();
    expect(screen.getByText(/Diciembre hasta hoy\. Lo de cada proyecto/)).toBeInTheDocument();
    expect(screen.getByText(/Salió en proveedores \$1,000,000, gastos \$404,500/)).toBeInTheDocument();
  });

  it("a quien no ve sueldos no le asoma la nómina por ningún lado", async () => {
    api.cargarHoy.mockResolvedValue(
      hoy({ pendientes: [PENDIENTES[0]], acceso: { ...TODO, nomina: false }, cifras: { ...hoy().cifras, nomina: null }, mes: { ...hoy().mes, sinNomina: true } }),
    );
    abrir();
    expect(await screen.findByText("por facturar")).toBeInTheDocument();
    expect(screen.queryByText(/nómina/i)).toBeNull();
    expect(screen.queryByRole("link", { name: "Pago al personal" })).toBeNull();
    expect(await screen.findByText(/No incluye los pagos al personal/)).toBeInTheDocument();
  });

  it("lo que no está en los atajos queda a la mano, con su contador", async () => {
    abrir();
    const demas = await screen.findByRole("region", { name: "Todo lo demás" });
    expect(await within(demas).findByRole("link", { name: /Por facturar 6 pendientes/ })).toHaveAttribute("href", "/erp/contabilidad/por-facturar");
    expect(within(demas).getByRole("link", { name: "Pago al personal" })).toBeInTheDocument();
    expect(within(demas).queryByRole("link", { name: "Cuadrar banco" })).toBeNull();
  });

  it("cambia de periodo y lo recuerda en la dirección", async () => {
    abrir();
    await screen.findByText("$1.28 M");
    fireEvent.click(screen.getByRole("button", { name: "Cambiar el periodo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "El mes pasado" }));
    await waitFor(() => expect(api.cargarHoy).toHaveBeenLastCalledWith("t", { from: "2026-11-01", to: "2026-11-30" }));
    await waitFor(() => expect(window.location.search).toContain("desde=2026-11-01"));
  });

  it("otras fechas: al revés no se aplican y dice cuál corregir", async () => {
    abrir();
    await screen.findByText("$1.28 M");
    fireEvent.click(screen.getByRole("button", { name: "Cambiar el periodo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Otras fechas" }));
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Ver esas fechas" }));
    expect(screen.getByText(/va antes que la inicial/)).toBeInTheDocument();
    expect(api.cargarHoy).toHaveBeenCalledTimes(1);
  });

  it("sin nada registrado enseña por dónde empezar en vez de cuatro ceros", async () => {
    api.cargarHoy.mockResolvedValue(hoy({ ...VACIO, arranque: { cuentas: true, periodo: false, banco: false } }));
    abrir();
    expect(await screen.findByText("Abrir el mes en curso")).toBeInTheDocument();
    expect(screen.queryByText("me deben")).toBeNull();
  });

  it("al corriente lo dice", async () => {
    api.cargarHoy.mockResolvedValue(hoy({ pendientes: [] }));
    abrir();
    expect(await screen.findByText("Nada urgente")).toBeInTheDocument();
  });

  it("si falla lo dice y deja reintentar", async () => {
    api.cargarHoy.mockRejectedValueOnce(new Error("Se cayó"));
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("$1.28 M")).toBeInTheDocument();
  });
});
