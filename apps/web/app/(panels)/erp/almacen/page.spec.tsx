import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";
import AlmacenPage from "./page";

/**
 * La portada de almacén: abre en el Resumen y desde ahí se entra a cada vista. Aquí se prueba el enrutado de pestañas
 * y qué botones salen según los permisos; lo que pinta cada una tiene su propia prueba.
 */

/** La portada lee `?tab=` de `window.location` al montar. */
function ponerUrl(query: string) {
  window.history.replaceState(null, "", `/erp/almacen${query ? `?${query}` : ""}`);
}

const navegar = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navegar, usePathname: () => "/erp/almacen" }));

const MUEVE = { id: 1, nombre: "Ada Lovelace", token: "jwt", permissions: [PERMISSIONS.STOCK_MANAGE, PERMISSIONS.CATALOG_MANAGE] as string[] };
const CONSULTA = { id: 2, nombre: "Grace Hopper", token: "jwt", permissions: [] as string[] };
let usuario = MUEVE;
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: usuario }) }));

const leerResumen = vi.hoisted(() => vi.fn());
const listarPedidos = vi.hoisted(() => vi.fn());
vi.mock("@/lib/almacen-resumen-api", async (original) => ({ ...(await original<object>()), leerResumenAlmacen: leerResumen }));
vi.mock("@/lib/pedidos-compra-api", async (original) => ({ ...(await original<object>()), listarMisPedidos: listarPedidos }));
vi.mock("./_piezas/Resumen", () => ({ default: ({ datos }: { datos: unknown }) => <div data-testid="resumen" data-listo={datos ? "si" : "no"} /> }));
vi.mock("@/components/almacen/PedidosCompraPanel", () => ({ default: () => <div data-testid="panel-pedidos" /> }));

vi.mock("../warehouse/VistaAlmacen", () => ({
  VistaAlmacen: ({ embedded }: { embedded?: { views: readonly string[]; vista?: string; busqueda?: string } }) => (
    <div data-testid="almacen-stock" data-vista={embedded?.vista} data-busqueda={embedded?.busqueda}>
      {(embedded?.views ?? []).join(",")}
    </div>
  ),
}));

vi.mock("@/components/almacen/ReabastecimientoPanel", () => ({
  default: () => <div data-testid="panel-reabastecimiento" />,
}));
vi.mock("@/components/almacen/ScannerAlmacenPanel", () => ({
  default: () => <div data-testid="panel-scanner" />,
}));
vi.mock("@/components/almacen/BusquedaRapidaInventario", () => ({
  default: ({
    tipoInicial,
    autoFocus,
    tablaDebajo,
    onTexto,
  }: {
    tipoInicial?: string;
    autoFocus?: boolean;
    tablaDebajo?: boolean;
    onTexto?: (texto: string) => void;
  }) => (
    <div
      data-testid="busqueda-rapida"
      data-tipo={tipoInicial}
      data-foco={autoFocus ? "si" : "no"}
      data-tabla={tablaDebajo ? "si" : "no"}
    >
      <input aria-label="Caja de búsqueda" onChange={(e) => onTexto?.(e.target.value)} />
    </div>
  ),
}));

const RESUMEN = {
  hoy: "2026-12-16",
  articulos: 212,
  porReponer: 6,
  valor: 482000,
  movimientosDeHoy: { total: 14 },
  conteo: { abiertos: 1 },
  herramientas: { total: 86 },
};

beforeEach(() => {
  usuario = MUEVE;
  navegar.push.mockReset();
  navegar.replace.mockReset();
  leerResumen.mockReset().mockResolvedValue(RESUMEN);
  listarPedidos.mockReset().mockResolvedValue({ puedePedir: false, pedidos: [] });
});

/** Pinta y espera a que lleguen las cuentas de las pestañas. */
async function abrir(query = "") {
  ponerUrl(query);
  render(<AlmacenPage />);
  await screen.findByRole("tab", { name: /Inventario 212/ });
}
const pestana = (nombre: RegExp) => screen.getByRole("tab", { name: nombre });

describe("portada de almacén", () => {
  it("abre en el Resumen, con las pestañas en su orden y sus cuentas", async () => {
    await abrir();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Resumen",
      "Inventario212",
      "Movimientos14",
      "Herramientas86",
      "Material",
      "Conteos1",
      "Reabastecimiento6",
      "Lotes",
      "Valuación",
      "Análisis",
    ]);
    expect(screen.getByTestId("resumen")).toHaveAttribute("data-listo", "si");
  });

  it("cada pestaña de stock manda en la misma vista de almacén", async () => {
    await abrir();
    await userEvent.click(pestana(/^Movimientos/));
    expect(screen.getByTestId("almacen-stock")).toHaveAttribute("data-vista", "movimientos");
    await userEvent.click(pestana(/^Lotes/));
    expect(screen.getByTestId("almacen-stock")).toHaveAttribute("data-vista", "lotes");
  });

  it("un enlace con ?tab= cae en esa pestaña, y uno que no existe no rompe la portada", async () => {
    ponerUrl("tab=valuacion");
    const { unmount } = render(<AlmacenPage />);
    expect(screen.getByTestId("almacen-stock")).toHaveAttribute("data-vista", "valuacion");
    unmount();
    await abrir("tab=inventado");
    expect(screen.getByTestId("resumen")).toBeInTheDocument();
  });

  it("un aviso con el artículo o el movimiento, sin pestaña, abre donde está", async () => {
    ponerUrl("producto=7");
    const { unmount } = render(<AlmacenPage />);
    expect(screen.getByTestId("almacen-stock")).toHaveAttribute("data-vista", "inventario");
    unmount();
    await abrir("movementId=9");
    expect(screen.getByTestId("almacen-stock")).toHaveAttribute("data-vista", "movimientos");
  });

  it("lo que se escribe en el buscador de arriba llega a la tabla de inventario", async () => {
    await abrir("tab=inventario");
    await userEvent.type(screen.getByRole("textbox", { name: "Caja de búsqueda" }), "cincho");
    expect(screen.getByTestId("almacen-stock")).toHaveAttribute("data-busqueda", "cincho");
  });

  it("reabastecimiento no monta la vista de almacén, y su aviso cae ahí", async () => {
    await abrir("tab=reabastecimiento&productId=3");
    expect(screen.getByTestId("panel-reabastecimiento")).toBeInTheDocument();
    expect(screen.queryByTestId("almacen-stock")).not.toBeInTheDocument();
  });

  it("«Escanear» abre el lector sin caja de búsqueda que le robe las lecturas", async () => {
    await abrir("tab=inventario");
    expect(screen.getByTestId("busqueda-rapida")).toHaveAttribute("data-foco", "si");
    await userEvent.click(screen.getByRole("button", { name: "Escanear" }));
    expect(screen.getByTestId("panel-scanner")).toBeInTheDocument();
    expect(screen.queryByTestId("busqueda-rapida")).not.toBeInTheDocument();
  });

  // Adam, 13-12-2026: herramientas y kits tienen su módulo; Almacén ya no los repite.
  it("Herramientas lleva a su módulo, no pinta una copia", async () => {
    await abrir();
    await userEvent.click(pestana(/^Herramientas/));
    expect(navegar.push).toHaveBeenCalledWith("/erp/almacen/herramientas");
    expect(screen.queryByRole("tab", { name: "Kits" })).not.toBeInTheDocument();
  });

  it("un aviso viejo de herramientas o de kits se va a su módulo con lo que traía", async () => {
    await abrir("tab=herramientas&highlight=7");
    expect(navegar.replace).toHaveBeenCalledWith("/erp/almacen/herramientas?tab=requests&highlight=7");
  });
});

describe("qué botones salen según los permisos", () => {
  it("quien mueve almacén tiene «Escanear» y «Entrada o salida»", async () => {
    await abrir();
    expect(screen.getByRole("button", { name: "Escanear" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entrada o salida" })).toBeInTheDocument();
  });

  it("quien solo consulta no ve botones que contestan error, ni la valuación si no ve precios", async () => {
    usuario = CONSULTA;
    leerResumen.mockResolvedValue({ ...RESUMEN, valor: null, herramientas: null });
    await abrir();
    expect(screen.queryByRole("button", { name: "Escanear" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Entrada o salida" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Valuación" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Herramientas/ })).not.toBeInTheDocument();
  });

  it("«Pedir compra» sale solo a quien la API se lo abre", async () => {
    listarPedidos.mockResolvedValue({ puedePedir: true, pedidos: [] });
    await abrir();
    await userEvent.click(await screen.findByRole("tab", { name: "Pedir compra" }));
    expect(screen.getByTestId("panel-pedidos")).toBeInTheDocument();
  });

  it("si el resumen no carga lo dice y deja reintentar", async () => {
    leerResumen.mockRejectedValueOnce(new Error("Sin conexión"));
    ponerUrl("");
    render(<AlmacenPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByTestId("resumen")).toHaveAttribute("data-listo", "si");
  });
});
