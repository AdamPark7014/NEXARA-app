import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HrPage from "./page";

const { sesion, ir } = vi.hoisted(() => ({
  sesion: { user: { id: 7, token: "t", roleKey: "rh", nombre: "RH", permissions: ["hr.view", "hr.manage"] } },
  ir: vi.fn(),
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: ir, replace: vi.fn() }),
  usePathname: () => "/erp/hr",
  useSearchParams: () => new URLSearchParams(),
}));

const gente = [
  { id: 1, nombre: "Ana Demo", email: "ana@pruebas.test", employeeNumber: "R6-001", puesto: "Técnica de campo", tipoContrato: null, estadoRRHH: "Activo", department: { id: 3, nombre: "Ingeniería" } },
  { id: 2, nombre: "Beto Demo", email: "beto@pruebas.test", employeeNumber: "R6-002", puesto: "Almacén", tipoContrato: "Planta", estadoRRHH: "Vacaciones", department: { id: 4, nombre: "Almacén general" } },
  { id: 3, nombre: "Caro Demo", email: "caro@pruebas.test", employeeNumber: "R6-003", puesto: "Ventas", tipoContrato: "Honorarios", estadoRRHH: "Activo", department: { id: 3, nombre: "Ingeniería" } },
];

beforeEach(() => {
  ir.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL) => {
    const url = String(entrada);
    const cuerpo = url.includes("hr-staff") ? gente : url.includes("departments") ? [{ id: 3, nombre: "Ingeniería" }] : [];
    return new Response(JSON.stringify(cuerpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("Personas", () => {
  it("las fichas cuentan y filtran, y la que está en cero no sale", async () => {
    render(<HrPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Sin contrato\s*1/ }));
    expect(screen.getByText("Ana Demo")).toBeInTheDocument();
    expect(screen.queryByText("Beto Demo")).toBeNull();
    expect(screen.queryByRole("button", { name: /Con incidencia/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /De vacaciones\s*1/ }));
    expect(screen.getByText("Beto Demo")).toBeInTheDocument();
    expect(screen.queryByText("Ana Demo")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Todas\s*3/ }));
    expect(screen.getByText("Caro Demo")).toBeInTheDocument();
  });

  it("a quien le falta contrato se le dice, y la situación solo cuando no es la normal", async () => {
    render(<HrPage />);
    const ana = (await screen.findByText("Ana Demo")).closest("tr") as HTMLElement;
    expect(within(ana).getByText("Falta")).toBeInTheDocument();
    expect(within(ana).queryByText("Activo")).toBeNull();
    expect(within(screen.getByText("Beto Demo").closest("tr") as HTMLElement).getByText("Vacaciones")).toBeInTheDocument();
  });

  it("tocar el renglón abre la ficha; editar y dar de baja siguen en «···»", async () => {
    render(<HrPage />);
    const ana = (await screen.findByText("Ana Demo")).closest("tr") as HTMLElement;
    fireEvent.click(within(ana).getByText("Técnica de campo"));
    expect(ir).toHaveBeenCalledWith("/erp/hr/1");
    fireEvent.click(within(ana).getByRole("button", { name: "Acciones de Ana Demo" }));
    expect(screen.getByRole("menuitem", { name: "Dar de baja" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar ficha" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Ficha de Ana Demo");
  });

  it("«Más filtros» trae área, situación y contrato; se busca también por número", async () => {
    render(<HrPage />);
    await screen.findByText("Ana Demo");
    fireEvent.click(screen.getByRole("button", { name: /filtros/i }));
    expect(screen.getByRole("group", { name: "Filtros" })).toHaveTextContent("Área");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "R6-003" } });
    expect(await screen.findByText("Caro Demo")).toBeInTheDocument();
    expect(screen.queryByText("Ana Demo")).toBeNull();
  });

  it("un solo «Exportar»; importar y el Excel sin formato quedan en «···»", async () => {
    render(<HrPage />);
    await screen.findByText("Ana Demo");
    fireEvent.click(screen.getByRole("button", { name: "Más opciones de Personas" }));
    expect(screen.getAllByRole("menuitem").map((x) => x.textContent)).toEqual(["Excel sin formato", "Importar Excel de personal", "Actualizar"]);
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    expect(screen.getByRole("dialog", { name: "Exportar Excel" })).toHaveTextContent("Descargar .xlsx");
  });

  it("en el teléfono cada persona es un renglón que abre su ficha", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));
    render(<HrPage />);
    const lista = await screen.findByRole("list", { name: "Plantilla de personal" });
    const ana = within(lista).getByRole("link", { name: /Ana Demo/ });
    expect(ana).toHaveAttribute("href", "/erp/hr/1");
    expect(ana).toHaveTextContent("Sin contrato");
    expect(screen.getByRole("button", { name: /Alta/ })).toBeInTheDocument();
  });
});
