import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Delegacion, MisDelegaciones } from "@/lib/workflow-api";
import CuandoNoEste from "./CuandoNoEste";
import EnlaceCuandoNoEste from "./EnlaceCuandoNoEste";
import TuFirma from "./TuFirma";

const listar = vi.fn();
const crear = vi.fn();
const cancelar = vi.fn();
const firma = vi.fn();
vi.mock("@/lib/workflow-api", async (original) => ({
  ...(await original<typeof import("@/lib/workflow-api")>()),
  listarMisDelegaciones: (...a: unknown[]) => listar(...a),
  crearDelegacion: (...a: unknown[]) => crear(...a),
  cancelarDelegacion: (...a: unknown[]) => cancelar(...a),
  listarCandidatosDelegacion: async () => [
    { id: 1, nombre: "Luis" },
    { id: 3, nombre: "Sofía Ruiz" },
  ],
  cargarMiFirma: (...a: unknown[]) => firma(...a),
}));
vi.mock("@/components/Toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

const delegacion = (o: Partial<Delegacion> = {}): Delegacion => ({
  id: 101,
  delegador: { id: 1, nombre: "Luis" },
  delegado: { id: 3, nombre: "Sofía Ruiz" },
  desde: "2026-12-07",
  hasta: "2026-12-14",
  motivo: "Viaje a Monterrey",
  estado: "programada",
  canceladaAt: null,
  canceladaPorId: null,
  creadaAt: "2026-12-04T18:00:00.000Z",
  ...o,
});

const mias = (o: Partial<MisDelegaciones> = {}): MisDelegaciones => ({ hoy: "2026-12-04", dadas: [], recibidas: [], ...o });

beforeEach(() => {
  listar.mockReset();
  crear.mockReset();
  cancelar.mockReset();
  firma.mockReset();
});
afterEach(cleanup);

describe("Cuando no esté", () => {
  it("sin delegaciones explica para qué sirve y ofrece delegar", async () => {
    listar.mockResolvedValue(mias());
    render(<CuandoNoEste token="tok" miId={1} />);
    expect(await screen.findByText(/No has delegado tus aprobaciones ni cubres a nadie/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delegar mis aprobaciones" })).toBeEnabled();
  });

  it("separa lo que delegaste de lo que cubres y dice el estado de cada una", async () => {
    listar.mockResolvedValue(
      mias({
        dadas: [delegacion()],
        recibidas: [delegacion({ id: 102, delegador: { id: 5, nombre: "Marta" }, delegado: { id: 1, nombre: "Luis" }, estado: "vigente", desde: "2026-12-01" })],
      }),
    );
    render(<CuandoNoEste token="tok" miId={1} />);
    expect(await screen.findByText("Delegaste a Sofía Ruiz")).toBeInTheDocument();
    expect(screen.getByText("Cubres a Marta")).toBeInTheDocument();
    expect(screen.getByText("Empieza el 7 dic")).toBeInTheDocument();
    expect(screen.getByText("Vigente")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Devolver" })).toBeEnabled();
  });

  it("a quien no firma aprobaciones se lo dice, sin botón ni error, y el enlace no le sale", async () => {
    listar.mockRejectedValue(new Error(JSON.stringify({ statusCode: 403, message: "Tu rol (ing_campo) no puede acceder" })));
    const { container } = render(<EnlaceCuandoNoEste token="tok" />);
    render(<CuandoNoEste token="tok" miId={1} />);
    expect(await screen.findByText(/Tu puesto no firma aprobaciones/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delegar mis aprobaciones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it("a quien sí firma le sale el enlace, también si la red falla", async () => {
    listar.mockResolvedValueOnce(mias());
    render(<EnlaceCuandoNoEste token="tok" />);
    expect(await screen.findByRole("link", { name: "Cuando no esté" })).toBeInTheDocument();
    cleanup();
    listar.mockRejectedValueOnce(new Error("Failed to fetch"));
    render(<EnlaceCuandoNoEste token="tok" />);
    expect(await screen.findByRole("link", { name: "Cuando no esté" })).toBeInTheDocument();
  });

  it("si falla la carga dice el motivo del servidor y deja reintentar", async () => {
    listar.mockRejectedValueOnce(new Error("El servidor tardó demasiado en contestar")).mockResolvedValueOnce(mias());
    render(<CuandoNoEste token="tok" miId={1} />);
    expect(await screen.findByText(/El servidor tardó demasiado/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(/No has delegado tus aprobaciones/)).toBeInTheDocument();
    expect(listar).toHaveBeenCalledTimes(2);
  });

  it("delega: no manda nada sin persona y, con todo, crea la delegación y recarga", async () => {
    listar.mockResolvedValue(mias());
    crear.mockResolvedValue(delegacion());
    render(<CuandoNoEste token="tok" miId={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Delegar mis aprobaciones" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delegar" }));
    expect(await screen.findByText("Elige a quién le delegas tus aprobaciones.")).toBeInTheDocument();
    expect(crear).not.toHaveBeenCalled();

    // Los candidatos los da el servidor (ya sin bajas ni quien no puede aprobar); quien delega no se ofrece a sí mismo.
    const select = await screen.findByRole("combobox");
    await waitFor(() => expect(screen.getByRole("option", { name: /Sofía Ruiz/ })).toBeInTheDocument());
    expect(screen.queryByRole("option", { name: "Luis" })).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Viaje a Monterrey" } });
    fireEvent.click(screen.getByRole("button", { name: "Delegar" }));
    await waitFor(() => expect(crear).toHaveBeenCalledTimes(1));
    expect(crear.mock.calls[0]![1]).toMatchObject({ delegadoId: 3, motivo: "Viaje a Monterrey" });
    await waitFor(() => expect(listar).toHaveBeenCalledTimes(2));
  });

  it("muestra tal cual el error del servidor (traslape) y no cierra el diálogo", async () => {
    listar.mockResolvedValue(mias());
    crear.mockRejectedValue(new Error("Sofía Ruiz estará ausente en esas fechas (ya delegó sus aprobaciones); elige a otra persona."));
    render(<CuandoNoEste token="tok" miId={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Delegar mis aprobaciones" }));
    await waitFor(() => expect(screen.getByRole("option", { name: /Sofía Ruiz/ })).toBeInTheDocument());
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Viaje a Monterrey" } });
    fireEvent.click(screen.getByRole("button", { name: "Delegar" }));
    expect(await screen.findByText(/estará ausente en esas fechas/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("cancelar pide confirmación y luego avisa al servidor", async () => {
    listar.mockResolvedValue(mias({ dadas: [delegacion()] }));
    cancelar.mockResolvedValue(delegacion({ estado: "cancelada" }));
    render(<CuandoNoEste token="tok" miId={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(await screen.findByText(/dejará de recibir tus aprobaciones/)).toBeInTheDocument();
    expect(cancelar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar delegación" }));
    await waitFor(() => expect(cancelar).toHaveBeenCalledWith("tok", 101));
  });
});

describe("Tu firma", () => {
  const semana = (lunes: string, hasta: string, a: number, r: number) => ({
    semana: lunes,
    hasta,
    aprobadas: a,
    rechazadas: r,
    montoAprobado: a * 1000,
    montoRechazado: r * 500,
    sinMonto: 0,
    otraMoneda: 0,
    enNombreDe: 0,
    personasDestrabadas: a > 0 ? 3 : 0,
    esperaPromedioHoras: a > 0 ? 5.2 : null,
  });

  it("dice lo de la semana, las semanas anteriores y que solo cuenta el flujo de aprobaciones", async () => {
    firma.mockResolvedValue({
      desde: "2026-11-23",
      hasta: "2026-12-06",
      fuentes: ["workflow"],
      truncado: false,
      semanas: [semana("2026-11-23", "2026-11-29", 5, 0), semana("2026-11-30", "2026-12-06", 12, 2)],
      totales: semana("2026-11-23", "2026-12-06", 17, 2),
    });
    render(<TuFirma token="tok" />);
    expect(await screen.findByText("Aprobaste 12 y rechazaste 2 · $12,000.00")).toBeInTheDocument();
    expect(screen.getByText("Semana del 30 nov – 6 dic")).toBeInTheDocument();
    expect(screen.getByText("Destrabaste a 3 personas")).toBeInTheDocument();
    expect(screen.getByText("5 aprobadas")).toBeInTheDocument();
    expect(screen.getByText(/Decisiones del flujo de aprobaciones/)).toBeInTheDocument();
  });

  it("sin decisiones lo dice en vez de pintar ceros, y un error se puede reintentar", async () => {
    firma.mockResolvedValueOnce({ desde: "2026-11-23", hasta: "2026-12-06", fuentes: ["workflow"], truncado: false, semanas: [semana("2026-11-30", "2026-12-06", 0, 0)], totales: semana("2026-11-23", "2026-12-06", 0, 0) });
    const { unmount } = render(<TuFirma token="tok" />);
    expect(await screen.findByText(/Todavía no has aprobado ni rechazado nada/)).toBeInTheDocument();
    unmount();

    firma.mockRejectedValueOnce(new Error("El rango abarca 30 semanas; el máximo es 26."));
    render(<TuFirma token="tok" />);
    expect(await screen.findByText(/máximo es 26/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});
