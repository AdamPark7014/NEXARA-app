import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const api = vi.hoisted(() => ({ estadoAsistente: vi.fn(), textosAsistente: vi.fn() }));
vi.mock("@/lib/asistente-chat-api", () => api);
const hijos = vi.hoisted(() => ({ onCuenta: null as null | ((n: number) => void) }));
vi.mock("./BandejaSoporte", () => ({
  default: (p: { casoInicial?: number | null; onCuenta?: (n: number) => void }) => {
    hijos.onCuenta = p.onCuenta ?? null;
    return <div data-testid="bandeja" data-caso={String(p.casoInicial ?? "")} />;
  },
}));
vi.mock("./TextosEmpresa", () => ({
  default: (p: { ambitos: string[]; tope: number; textosIniciales: unknown[] }) => (
    <div data-testid="textos" data-ambitos={p.ambitos.join(",")} data-cuantos={p.textosIniciales.length} />
  ),
}));
vi.mock("./PreguntasSitio", () => ({ default: () => <div data-testid="sitio" /> }));

import PantallaAsistente from "./PantallaAsistente";

const ESTADO = { disponible: true, ia: true, privado: true, grupos: true, tope: 20, restantes: 20, administra: true };
const TEXTOS = { ambitos: ["PERSONAL", "CLIENTES"], tope: 60, textos: [{ id: 1 }, { id: 2 }] };
const pestana = (nombre: RegExp) => screen.getByRole("tab", { name: nombre });

beforeEach(() => {
  api.estadoAsistente.mockReset();
  api.textosAsistente.mockReset();
  api.estadoAsistente.mockResolvedValue({ ...ESTADO, soporte: { nuevos: 3 } });
  api.textosAsistente.mockResolvedValue(TEXTOS);
});

describe("pantalla del Asistente NEXARA para dirección y Recursos Humanos", () => {
  it("dirección ve soporte primero, con cuántos casos esperan, y las otras dos secciones", async () => {
    render(<PantallaAsistente token="t" />);
    expect(await screen.findByTestId("bandeja")).toBeInTheDocument();
    expect(pestana(/Soporte\s*3/)).toHaveAttribute("aria-selected", "true");
    fireEvent.click(pestana(/Lo que sabe/));
    expect(screen.getByTestId("textos")).toHaveAttribute("data-ambitos", "PERSONAL,CLIENTES");
    expect(screen.getByTestId("textos")).toHaveAttribute("data-cuantos", "2");
    fireEvent.click(pestana(/Preguntas del sitio/));
    expect(screen.getByTestId("sitio")).toBeInTheDocument();
  });

  it("el contador de la pestaña baja cuando se atiende un caso", async () => {
    render(<PantallaAsistente token="t" />);
    await screen.findByTestId("bandeja");
    act(() => hijos.onCuenta?.(2));
    expect(pestana(/Soporte\s*2/)).toBeInTheDocument();
  });

  it("Recursos Humanos entra directo a los textos del personal, sin pestañas que no le tocan", async () => {
    api.estadoAsistente.mockResolvedValue(ESTADO);
    api.textosAsistente.mockResolvedValue({ ambitos: ["PERSONAL"], tope: 60, textos: [] });
    render(<PantallaAsistente token="t" />);
    expect(await screen.findByTestId("textos")).toHaveAttribute("data-ambitos", "PERSONAL");
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByTestId("bandeja")).toBeNull();
  });

  it("llegar desde un aviso abre soporte con ese caso, aunque se pida otra pestaña", async () => {
    render(<PantallaAsistente token="t" casoInicial={12} tabInicial="textos" />);
    expect(await screen.findByTestId("bandeja")).toHaveAttribute("data-caso", "12");
  });

  it("el enlace «Lo que sabe el asistente» (?tab=textos) abre esa sección", async () => {
    render(<PantallaAsistente token="t" tabInicial="textos" />);
    expect(await screen.findByTestId("textos")).toBeInTheDocument();
    expect(pestana(/Lo que sabe/)).toHaveAttribute("aria-selected", "true");
  });

  it("quien no es de dirección ni de RH ve por qué no hay nada aquí y cómo volver al chat", async () => {
    api.estadoAsistente.mockResolvedValue({ ...ESTADO, administra: false });
    api.textosAsistente.mockRejectedValue(new Error("Los textos del asistente los escriben dirección y Recursos Humanos."));
    render(<PantallaAsistente token="t" />);
    expect(await screen.findByText("Esta pantalla es de dirección y Recursos Humanos")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver al chat" })).toHaveAttribute("href", "/erp/chat?asistente=1");
    expect(api.textosAsistente).not.toHaveBeenCalled();
  });

  it("si no carga, lo dice y deja reintentar", async () => {
    api.estadoAsistente.mockRejectedValueOnce(new Error("HTTP 500"));
    render(<PantallaAsistente token="t" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo abrir/);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByTestId("bandeja")).toBeInTheDocument();
  });

  it("sin sesión todavía no pide nada", () => {
    render(<PantallaAsistente token="" />);
    expect(api.estadoAsistente).not.toHaveBeenCalled();
  });
});
