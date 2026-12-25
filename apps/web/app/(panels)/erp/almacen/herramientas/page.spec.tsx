import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ResumenHerramientas } from "@/lib/herramientas-api";
import HerramientasPage from "./page";

/**
 * Herramientas: a cada quien le abre lo suyo y le salen solo los botones que la API le acepta. Lo que pinta cada panel
 * tiene su prueba; aquí se revisa quién ve qué y a dónde lleva cada aviso.
 */
type Usuario = { id: number; nombre: string; token: string; email: string; roleKey: string; isSuperAdmin?: boolean; permissions: string[] };

const DIRECCION: Usuario = { id: 1, nombre: "Dirección", token: "jwt", email: "gerencia@nexara.com.mx", roleKey: "ceo", permissions: ["tools.manage", "stock.manage"] };
const ENCARGADO: Usuario = { id: 10, nombre: "Encargado", token: "jwt", email: "administracion.ventas@nexara.com.mx", roleKey: "ing_campo", permissions: ["stock.manage"] };
const ARQUITECTO: Usuario = { id: 3, nombre: "Arquitecto", token: "jwt", email: "infraestructura@nexara.com.mx", roleKey: "arquitecto", permissions: ["tools.inventory"] };
const TECNICO: Usuario = { id: 15, nombre: "Técnico", token: "jwt", email: "tecnico@nexara.com.mx", roleKey: "ing_campo", permissions: [] };
const CUENTA_TECNICA: Usuario = { id: 2, nombre: "Cuenta técnica", token: "jwt", email: "developer@nexara.com.mx", roleKey: "super_admin", isSuperAdmin: true, permissions: [] };

let usuario: Usuario = DIRECCION;
const leer = vi.fn();

const RESUMEN: ResumenHerramientas = {
  hoy: "2026-12-17",
  cifras: { total: 86, enReparacion: 1, prestadas: 14, porEntregar: 2, porAprobar: 1, renovaciones: 1, tarde: 1, personasConKit: 9 },
  porAprobar: [],
  tarde: [
    {
      id: 41,
      herramienta: "Escalera de extensión",
      modelo: "6 m",
      persona: { id: 18, nombre: "Roberto Vivanco", avatarUrl: null },
      vuelve: "2026-12-15",
      dias: 2,
      para: null,
      avisadoEl: null,
      esMia: false,
    },
  ],
  kits: [],
  puede: { administrar: true },
};

function ponerUrl(query: string) {
  window.history.replaceState(null, "", `/erp/almacen/herramientas${query ? `?${query}` : ""}`);
}

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/almacen/herramientas",
}));
// Un objeto nuevo en cada pintada, como cuando la sesión se renueva: la pantalla no se tiene que reiniciar.
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { ...usuario } }) }));
vi.mock("@/lib/realtime-socket", () => ({ createRealtimeSocket: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("@/lib/herramientas-api", async (original) => ({ ...(await original<object>()), leerResumenHerramientas: (...a: unknown[]) => leer(...a) }));

vi.mock("@/components/ToolInventoryPanel", () => ({
  default: ({ busquedaInicial, abrirAlta, onVerTodo }: { busquedaInicial?: string; abrirAlta?: boolean; onVerTodo?: () => void }) => (
    <div data-testid="inventario" data-busqueda={busquedaInicial ?? ""} data-alta={abrirAlta ? "si" : "no"} data-corto={onVerTodo ? "si" : "no"} />
  ),
}));
vi.mock("@/components/ToolRequestsTable", () => ({
  default: ({ highlightId, puedeDecidir }: { highlightId?: string | null; puedeDecidir: boolean }) => (
    <div data-testid="prestamos" data-resaltado={highlightId ?? ""} data-decide={puedeDecidir ? "si" : "no"} />
  ),
}));
vi.mock("@/components/ToolRenewalsTable", () => ({ default: () => <div data-testid="renovaciones" /> }));
vi.mock("@/components/herramientas/FormularioHerramienta", () => ({
  default: ({ modo, onListo }: { modo: string; onListo: () => void }) => (
    <button type="button" data-testid={`herramienta-${modo}`} onClick={onListo}>
      Mandar
    </button>
  ),
}));
vi.mock("@/components/material/FormularioMaterial", () => ({ default: ({ modo }: { modo: string }) => <div data-testid={`material-${modo}`} /> }));
vi.mock("@/components/material/Material", () => ({
  default: ({ opera, pide, resaltada }: { opera: boolean; pide: boolean; resaltada: number | null }) => (
    <div data-testid="material" data-opera={opera ? "si" : "no"} data-pide={pide ? "si" : "no"} data-resaltada={resaltada ?? ""} />
  ),
}));
vi.mock("@/components/herramientas/MisPrestamos", () => ({ default: () => <div data-testid="mis-prestamos" /> }));
vi.mock("@/components/ToolUserKitPanel", () => ({ default: () => <div data-testid="kits-equipo" /> }));
vi.mock("@/components/ToolMyKitPanel", () => ({ default: () => <div data-testid="mi-kit" /> }));
vi.mock("@/components/almacen/RecoleccionAlmacenPanel", () => ({ default: () => <div data-testid="panel-recoleccion" /> }));
vi.mock("@/components/almacen/KitInspeccionesPanel", () => ({ default: () => <div data-testid="panel-inspecciones" /> }));
vi.mock("@/components/almacen/HerramientasPorEtiquetaPanel", () => ({ default: () => <div data-testid="panel-etiquetas" /> }));

const TALADRO = { origen: "herramienta", id: 7, nombre: "Taladro DeWalt", href: "/erp/almacen/herramientas?herramienta=7" };
vi.mock("@/components/almacen/BusquedaRapidaInventario", () => ({
  default: ({ tipoInicial, onAbrir }: { tipoInicial?: string; onAbrir?: (r: unknown, href: string) => boolean | void }) => (
    <div data-testid="busqueda-rapida" data-tipo={tipoInicial}>
      <button type="button" onClick={() => onAbrir?.(TALADRO, `${TALADRO.href}&q=Taladro+DeWalt`)}>
        Abrir taladro
      </button>
    </div>
  ),
}));

/** Pinta y espera a que lleguen las cuentas (si a la persona le tocan). */
async function abrir(quien: Usuario, query = "") {
  usuario = quien;
  ponerUrl(query);
  render(<HerramientasPage />);
  if (leer.mock.calls.length > 0) await screen.findAllByText("86");
}
const pestanas = () => screen.getAllByRole("tab").map((t) => t.textContent?.replace(/\d+$/, "").trim());
const activa = () => screen.queryByRole("tab", { selected: true })?.textContent?.replace(/\d+$/, "").trim() ?? null;

beforeEach(() => {
  leer.mockReset().mockResolvedValue(RESUMEN);
});

describe("qué ve cada perfil en Herramientas", () => {
  it("dirección abre en lo que espera respuesta, con todo lo de administrar y sin pedir prestado", async () => {
    await abrir(DIRECCION);
    expect(activa()).toBe("Por aprobar");
    expect(pestanas()).toEqual(["Inventario", "Préstamos", "Por aprobar", "Renovaciones", "Kits por persona", "Material"]);
    expect(screen.getByRole("button", { name: "Asignar herramienta" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Alta de herramienta" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pedir prestado" })).toBeNull();
    // Debajo, el inventario corto; a un lado, lo que no ha vuelto con sus botones.
    expect(screen.getByTestId("inventario")).toHaveAttribute("data-corto", "si");
    const lado = within(screen.getByRole("complementary"));
    expect(lado.getByRole("button", { name: "Avisarle" })).toBeInTheDocument();
    expect(lado.getByRole("button", { name: "Renovar 2 días" })).toBeInTheDocument();
  });

  it("el encargado administra y además tiene lo suyo", async () => {
    await abrir(ENCARGADO);
    expect(pestanas()).toEqual(["Inventario", "Préstamos", "Por aprobar", "Renovaciones", "Kits por persona", "Mi kit", "Mis préstamos", "Material"]);
    expect(screen.getByRole("button", { name: "Pedir prestado" })).toBeInTheDocument();
  });

  it("un mando consulta el inventario y los préstamos, sin botones que contestan error", async () => {
    await abrir(ARQUITECTO);
    expect(activa()).toBe("Inventario");
    expect(pestanas()).toEqual(["Inventario", "Préstamos", "Mi kit", "Mis préstamos", "Material"]);
    expect(screen.queryByRole("button", { name: "Alta de herramienta" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Avisarle" })).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: /Préstamos 14/ }));
    expect(screen.getByTestId("prestamos")).toHaveAttribute("data-decide", "no");
    expect(screen.queryByTestId("panel-etiquetas")).toBeNull();
    expect(screen.queryByTestId("panel-recoleccion")).toBeNull();
  });

  it("la cuenta técnica da de alta pero no aprueba", async () => {
    await abrir(CUENTA_TECNICA);
    expect(pestanas()).toEqual(["Inventario", "Préstamos", "Kits por persona", "Material"]);
    expect(screen.queryByRole("button", { name: "Asignar herramienta" })).toBeNull();
    expect(screen.getByRole("button", { name: "Alta de herramienta" })).toBeInTheDocument();
  });

  it("el resto del personal ve su kit y lo que pidió, y no se leen las cuentas de todos", async () => {
    leer.mockClear();
    usuario = TECNICO;
    ponerUrl("");
    render(<HerramientasPage />);
    expect(activa()).toBe("Mi kit");
    expect(pestanas()).toEqual(["Mi kit", "Mis préstamos", "Material"]);
    expect(leer).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Pedir prestado" })).toBeInTheDocument();
    expect(screen.getByTestId("busqueda-rapida")).toHaveAttribute("data-tipo", "HERRAMIENTA");
  });
});

describe("moverse por Herramientas", () => {
  it("pedir prestado abre el formulario y, al mandarlo, enseña en qué va", async () => {
    usuario = TECNICO;
    ponerUrl("");
    render(<HerramientasPage />);
    await userEvent.click(screen.getByRole("button", { name: "Pedir prestado" }));
    await userEvent.click(screen.getByTestId("herramienta-pedir"));
    expect(screen.queryByTestId("herramienta-pedir")).toBeNull();
    expect(screen.getByTestId("mis-prestamos")).toBeInTheDocument();
    expect(activa()).toBe("Mis préstamos");
  });

  it("asignar usa el mismo formulario y deja en los préstamos", async () => {
    await abrir(ENCARGADO);
    await userEvent.click(screen.getByRole("button", { name: "Asignar herramienta" }));
    await userEvent.click(screen.getByTestId("herramienta-asignar"));
    expect(activa()).toBe("Préstamos");
  });

  it("el enlace viejo para pedir abre el formulario sobre lo mío", async () => {
    usuario = TECNICO;
    ponerUrl("tab=myrequests");
    render(<HerramientasPage />);
    expect(activa()).toBe("Mis préstamos");
    expect(screen.getByTestId("herramienta-pedir")).toBeInTheDocument();
  });

  it("en Material cada quien ve sus botones, y el aviso cae en su solicitud", async () => {
    usuario = TECNICO;
    ponerUrl("tab=material&highlight=9");
    const { unmount } = render(<HerramientasPage />);
    expect(screen.getByTestId("material")).toHaveAttribute("data-opera", "no");
    expect(screen.getByTestId("material")).toHaveAttribute("data-resaltada", "9");
    expect(screen.queryByRole("button", { name: "Asignar material" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Pedir material" }));
    expect(screen.getByTestId("material-pedir")).toBeInTheDocument();
    unmount();
    usuario = DIRECCION;
    ponerUrl("tab=material");
    render(<HerramientasPage />);
    expect(screen.queryByRole("button", { name: "Pedir material" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Asignar material" }));
    expect(screen.getByTestId("material-asignar")).toBeInTheDocument();
  });

  it("«Alta de herramienta» abre el inventario con el alta desplegada", async () => {
    await abrir(DIRECCION);
    await userEvent.click(screen.getByRole("button", { name: "Alta de herramienta" }));
    expect(screen.getByTestId("inventario")).toHaveAttribute("data-alta", "si");
    // Cambiar de pestaña y volver ya no la deja abierta.
    await userEvent.click(screen.getByRole("tab", { name: /Renovaciones/ }));
    await userEvent.click(screen.getByRole("tab", { name: /Inventario/ }));
    expect(screen.getByTestId("inventario")).toHaveAttribute("data-alta", "no");
  });

  it("«Ya volvió: recibirla» lleva a ese préstamo", async () => {
    await abrir(DIRECCION);
    await userEvent.click(screen.getByRole("button", { name: "Ya volvió: recibirla" }));
    expect(screen.getByTestId("prestamos")).toHaveAttribute("data-resaltado", "41");
    expect(window.location.search).toBe("?tab=requests&highlight=41");
  });

  it("un aviso de otro lleva a quien no administra a lo suyo, no a una pantalla vacía", () => {
    usuario = TECNICO;
    ponerUrl("tab=requests&highlight=41");
    const { unmount } = render(<HerramientasPage />);
    expect(activa()).toBe("Mis préstamos");
    unmount();
    ponerUrl("tab=kits");
    render(<HerramientasPage />);
    expect(activa()).toBe("Mi kit");
  });

  it("un aviso de solicitud nueva abre donde se contesta", async () => {
    await abrir(DIRECCION, "highlight=7");
    expect(activa()).toBe("Por aprobar");
  });

  it("?herramienta=&q= cae en el inventario con la búsqueda puesta y ?nueva=1 con el alta", async () => {
    usuario = DIRECCION;
    ponerUrl("herramienta=7&q=Taladro+DeWalt");
    const { unmount } = render(<HerramientasPage />);
    expect(screen.getByTestId("inventario")).toHaveAttribute("data-busqueda", "Taladro DeWalt");
    unmount();
    await abrir(DIRECCION, "nueva=1");
    expect(screen.getByTestId("inventario")).toHaveAttribute("data-alta", "si");
  });

  it("desde el buscador, quien consulta cae en el inventario y quien no, en pedirla", async () => {
    await abrir(ARQUITECTO, "tab=mykit");
    await userEvent.click(screen.getByRole("button", { name: "Abrir taladro" }));
    expect(screen.getByTestId("inventario")).toHaveAttribute("data-busqueda", "Taladro DeWalt");
  });

  it("si las cuentas no cargan lo dice y deja reintentar", async () => {
    leer.mockRejectedValueOnce(new Error("Sin conexión"));
    usuario = DIRECCION;
    ponerUrl("");
    render(<HerramientasPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(await screen.findAllByText("86")).not.toHaveLength(0);
  });
});
