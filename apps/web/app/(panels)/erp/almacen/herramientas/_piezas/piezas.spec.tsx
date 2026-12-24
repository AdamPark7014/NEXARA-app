import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HerramientaTarde, ResumenHerramientas, SolicitudDeHerramienta } from "@/lib/herramientas-api";

const api = vi.hoisted(() => ({ aprobar: vi.fn(), rechazar: vi.fn(), mover: vi.fn(), recordar: vi.fn() }));
const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock("@/components/Toast", () => ({ toast: avisos }));
vi.mock("@/lib/tool-requests-api", async (o) => ({ ...(await o<object>()), approveToolRequest: api.aprobar, rejectToolRequest: api.rechazar }));
vi.mock("@/lib/herramientas-api", async (o) => ({ ...(await o<object>()), moverDevolucion: api.mover, recordarDevolucion: api.recordar }));

import Lateral from "./Lateral";
import PorAprobar from "./PorAprobar";

const HOY = "2026-12-16";
const ISRAEL = { id: 16, nombre: "Israel Ramos", avatarUrl: null };

const pedida = (over: Partial<SolicitudDeHerramienta> = {}): SolicitudDeHerramienta => ({
  id: 7,
  herramienta: "Rotomartillo",
  modelo: "GBH 2-26",
  serie: "3611B67",
  foto: null,
  persona: ISRAEL,
  motivo: "Canalización del andén",
  desde: "2026-12-17",
  hasta: "2026-12-18",
  pedidaEl: "2026-12-16T15:12:00.000Z",
  para: { tipo: "PROYECTO", nombre: "Bodega norte" },
  estorbo: null,
  esMia: false,
  ...over,
});
const tarde = (over: Partial<HerramientaTarde> = {}): HerramientaTarde => ({
  id: 41,
  herramienta: "Escalera",
  modelo: "6 m",
  persona: { id: 18, nombre: "Roberto Vivanco", avatarUrl: null },
  vuelve: "2026-12-14",
  dias: 2,
  para: { tipo: "PROYECTO", nombre: "IPADE" },
  avisadoEl: null,
  esMia: false,
  ...over,
});
const resumen = (over: Partial<ResumenHerramientas> = {}): ResumenHerramientas => ({
  hoy: HOY,
  cifras: { total: 86, enReparacion: 1, prestadas: 14, porEntregar: 0, porAprobar: 0, renovaciones: 0, tarde: 1, personasConKit: 0 },
  porAprobar: [],
  tarde: [],
  kits: [],
  puede: { administrar: true },
  ...over,
});

beforeEach(() => {
  [...Object.values(api), ...Object.values(avisos)].forEach((f) => f.mockReset());
  api.aprobar.mockResolvedValue({});
  api.rechazar.mockResolvedValue({});
  api.recordar.mockResolvedValue({ ok: true, avisado: null });
  api.mover.mockImplementation(async (_t: string, id: number, dia: string) => ({ id, vuelve: dia }));
});

describe("solicitudes por aprobar", () => {
  const pintar = (solicitudes: SolicitudDeHerramienta[]) => {
    const onCambio = vi.fn();
    render(<PorAprobar token="jwt" hoy={HOY} solicitudes={solicitudes} resaltada={null} onCambio={onCambio} />);
    return onCambio;
  };

  it("dice quién, qué, cuándo, para qué y qué estorba; un toque la aprueba", async () => {
    const onCambio = pintar([pedida({ estorbo: "La trae Carolina Juárez hasta el 17 dic" })]);
    const tarjeta = screen.getByRole("article");
    expect(tarjeta).toHaveTextContent("Israel Ramos pide Rotomartillo");
    expect(tarjeta).toHaveTextContent("De mañana al vie 18");
    expect(tarjeta).toHaveTextContent("Bodega norte");
    expect(tarjeta).toHaveTextContent("La trae Carolina Juárez hasta el 17 dic");
    await userEvent.click(screen.getByRole("button", { name: /^Aprobar/ }));
    await waitFor(() => expect(api.aprobar).toHaveBeenCalledWith("jwt", 7));
    expect(onCambio).toHaveBeenCalled();
  });

  it("dos toques seguidos no la aprueban dos veces", async () => {
    let soltar: (v: unknown) => void = () => undefined;
    api.aprobar.mockReturnValue(new Promise((r) => (soltar = r)));
    pintar([pedida()]);
    await userEvent.dblClick(screen.getByRole("button", { name: /^Aprobar/ }));
    expect(api.aprobar).toHaveBeenCalledTimes(1);
    soltar({});
    await waitFor(() => expect(avisos.success).toHaveBeenCalled());
  });

  it("si la API dice que no, se ve su motivo y la solicitud se queda", async () => {
    api.aprobar.mockRejectedValue(new Error("Ya no está disponible"));
    const onCambio = pintar([pedida()]);
    await userEvent.click(screen.getByRole("button", { name: /^Aprobar/ }));
    await waitFor(() => expect(avisos.error).toHaveBeenCalledWith("Ya no está disponible"));
    expect(onCambio).not.toHaveBeenCalled();
  });

  it("la propia no trae botones: la aprueba dirección", () => {
    pintar([pedida({ esMia: true })]);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/la aprueba dirección/i)).toBeInTheDocument();
  });

  it("«Otra fecha» mueve la devolución sin rechazar", async () => {
    pintar([pedida()]);
    await userEvent.click(screen.getByRole("button", { name: /^Otra fecha/ }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Guardar fecha" }));
    await waitFor(() => expect(api.mover).toHaveBeenCalledWith("jwt", 7, "2026-12-18"));
  });

  it("sin nada pendiente lo dice", () => {
    pintar([]);
    expect(screen.getByText("Nadie espera respuesta.")).toBeInTheDocument();
  });
});

describe("a un lado: lo que no ha vuelto y los kits", () => {
  const pintar = (datos: ResumenHerramientas, puedeDecidir = true) => {
    const f = { onCambio: vi.fn(), onVerPrestamo: vi.fn(), onOtraFecha: vi.fn(), onVerKits: puedeDecidir ? vi.fn() : undefined };
    render(<Lateral token="jwt" datos={datos} puedeDecidir={puedeDecidir} {...f} />);
    return f;
  };

  it("avisa y renueva dos días desde hoy, no desde la fecha vencida", async () => {
    const f = pintar(resumen({ tarde: [tarde()] }));
    expect(screen.getByText(/debía regresar el lun 14/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Avisarle" }));
    await waitFor(() => expect(api.recordar).toHaveBeenCalledWith("jwt", 41));
    await userEvent.click(await screen.findByRole("button", { name: "Renovar 2 días" }));
    await waitFor(() => expect(api.mover).toHaveBeenCalledWith("jwt", 41, "2026-12-18"));
    expect(f.onCambio).toHaveBeenCalledTimes(2);
  });

  it("a quien se le acaba de avisar no se le insiste", () => {
    pintar(resumen({ tarde: [tarde({ avisadoEl: new Date().toISOString() })] }));
    expect(screen.getByRole("button", { name: "Ya se le avisó" })).toBeDisabled();
  });

  it("con varias tarde se elige cuál atender", async () => {
    pintar(resumen({ tarde: [tarde(), tarde({ id: 42, herramienta: "Taladro", persona: ISRAEL, dias: 1, vuelve: "2026-12-15" })] }));
    await userEvent.click(within(screen.getByRole("list", { name: "También van tarde" })).getByRole("button"));
    expect(screen.getByRole("heading", { name: "Taladro no ha vuelto" })).toBeInTheDocument();
  });

  it("quien solo consulta lo lee sin botones que contestan error", () => {
    pintar(resumen({ tarde: [tarde()] }), false);
    expect(screen.queryByRole("button", { name: "Avisarle" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Renovar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /kit/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Ver el préstamo" })).toBeInTheDocument();
  });

  it("sin atrasos lo dice", () => {
    pintar(resumen());
    expect(screen.getByText("Todo lo prestado va a tiempo.")).toBeInTheDocument();
  });
});
