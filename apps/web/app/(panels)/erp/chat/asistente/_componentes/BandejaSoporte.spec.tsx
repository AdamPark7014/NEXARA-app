import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { CasoSoporte } from "@/lib/asistente-chat-api";

const api = vi.hoisted(() => ({ casosSoporte: vi.fn(), marcarCaso: vi.fn() }));
vi.mock("@/lib/asistente-chat-api", () => api);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock("@/components/Toast", () => ({ toast }));

import BandejaSoporte from "./BandejaSoporte";

const caso = (over: Partial<CasoSoporte>): CasoSoporte => ({
  id: 12,
  tipo: "falla",
  tema: "asistencia",
  veredicto: "falla-servidor",
  texto: "Registré mi entrada y no aparece",
  respuesta: "Tienes razón: la plataforma falló a las 09:03.",
  resumen: "El servidor respondió 500 a las 09:03 en asistencia.",
  evidencia: {
    dia: "2026-12-16",
    registros: [],
    intentos: [{ hora: "09:03", metodo: "POST", ruta: "/api/attendance/check-in", ok: false, httpStatus: 500, codigo: null, mensaje: null, interno: "PrismaClientKnownRequestError P2002" }],
    rechazos: [],
    general: { errores: 4, personas: 3 },
    otrosReportes: 2,
  },
  detalle: null,
  insistio: false,
  avisado: true,
  estado: "nuevo",
  nota: null,
  createdAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  atendidoAt: null,
  persona: { id: 18, nombre: "Mariana Estrada Robles", puesto: "Coordinadora de Operaciones" },
  paraClaude: "Caso de soporte #12 de NEXARA (asistencia · falla-servidor)",
  ...over,
});

const CASOS = [
  caso({}),
  caso({ id: 13, veredicto: "sin-rastro", avisado: false, insistio: true, detalle: "Fue a las 8:55 desde mi Android", texto: "Subí mi evidencia y se borró", tema: "evidencia", persona: { id: 19, nombre: "Rubén Ayala", puesto: null }, paraClaude: "Caso de soporte #13", evidencia: null }),
  caso({ id: 14, tipo: "sugerencia", veredicto: "mejora", tema: "otro", texto: "Que la app recuerde el último proyecto", resumen: "Idea de mejora", evidencia: null, paraClaude: "Sugerencia #14" }),
  caso({ id: 9, estado: "atendido", veredicto: "rechazado", nota: "Ya corregido", atendidoAt: new Date().toISOString(), paraClaude: "Caso de soporte #9" }),
];

const tarjeta = (id: number) => screen.getByRole("article", { name: new RegExp(`Caso ${id}\\b`) });
const escribir = vi.fn();

beforeEach(() => {
  api.casosSoporte.mockReset();
  api.marcarCaso.mockReset();
  Object.values(toast).forEach((f) => f.mockReset());
  escribir.mockReset();
  escribir.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: escribir } });
  api.casosSoporte.mockResolvedValue({ casos: CASOS, nuevos: 3 });
  api.marcarCaso.mockImplementation(async (_t: string, id: number, estado: string) => ({ id, estado, nota: null, atendidoAt: null }));
});
afterEach(() => vi.useRealTimers());

describe("bandeja de soporte del asistente", () => {
  it("abre en «Por atender» con quién reportó, qué escribió y qué encontró el asistente", async () => {
    render(<BandejaSoporte token="t" />);
    const t = await screen.findByRole("article", { name: /Caso 12\b/ });
    expect(within(t).getByText("Falla de la plataforma")).toBeInTheDocument();
    expect(within(t).getByText("Mariana Estrada Robles")).toBeInTheDocument();
    expect(within(t).getByText(/Registré mi entrada y no aparece/)).toBeInTheDocument();
    expect(within(t).getByText(/El servidor respondió 500/)).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: /Caso 9\b/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Por atender\s*3/ })).toHaveAttribute("aria-pressed", "true");
    expect(api.casosSoporte).toHaveBeenCalledWith("t");
  });

  it("los chips separan fallas de sugerencias sin volver a pedir nada", async () => {
    render(<BandejaSoporte token="t" />);
    await screen.findByRole("article", { name: /Caso 12\b/ });
    fireEvent.click(screen.getByRole("button", { name: /Sugerencias/ }));
    expect(screen.getByRole("article", { name: /Caso 14\b/ })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: /Caso 12\b/ })).toBeNull();
    expect(api.casosSoporte).toHaveBeenCalledTimes(1);
  });

  it("«Copiar para Claude» pone el caso en el portapapeles y lo confirma en el mismo botón", async () => {
    render(<BandejaSoporte token="t" />);
    await screen.findByRole("article", { name: /Caso 12\b/ });
    fireEvent.click(within(tarjeta(12)).getByRole("button", { name: "Copiar para Claude" }));
    await waitFor(() => expect(escribir).toHaveBeenCalledWith("Caso de soporte #12 de NEXARA (asistencia · falla-servidor)"));
    expect(await within(tarjeta(12)).findByRole("button", { name: "Copiado" })).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/Caso 12 copiado/));
  });

  it("si el navegador no deja copiar, enseña el texto listo para seleccionarlo en vez de fallar callado", async () => {
    escribir.mockRejectedValue(new Error("denegado"));
    render(<BandejaSoporte token="t" />);
    await screen.findByRole("article", { name: /Caso 12\b/ });
    fireEvent.click(within(tarjeta(12)).getByRole("button", { name: "Copiar para Claude" }));
    const caja = await within(tarjeta(12)).findByRole("textbox", { name: "Texto del caso 12 para copiar" });
    expect((caja as HTMLTextAreaElement).value).toBe("Caso de soporte #12 de NEXARA (asistencia · falla-servidor)");
    expect(within(tarjeta(12)).getByText(/No se pudo copiar solo/)).toBeInTheDocument();
  });

  it("marcar atendido lo saca de «Por atender», avisa cuántos quedan y se puede deshacer", async () => {
    const onCuenta = vi.fn();
    render(<BandejaSoporte token="t" onCuenta={onCuenta} />);
    await screen.findByRole("article", { name: /Caso 12\b/ });
    fireEvent.click(within(tarjeta(12)).getByRole("button", { name: "Marcar atendido" }));
    await waitFor(() => expect(screen.queryByRole("article", { name: /Caso 12\b/ })).toBeNull());
    expect(api.marcarCaso).toHaveBeenCalledWith("t", 12, "atendido", undefined);
    // La tarjeta sale al momento; la cuenta y el aviso llegan cuando responde el servidor (en CI con carga, después).
    await waitFor(() => expect(onCuenta).toHaveBeenLastCalledWith(2));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/Caso 12 atendido/) })));
    const aviso = toast.success.mock.calls.at(-1)?.[0] as { message: string; onUndo: () => void };
    expect(aviso.message).toMatch(/Caso 12 atendido/);

    act(() => aviso.onUndo());
    expect(await screen.findByRole("article", { name: /Caso 12\b/ })).toBeInTheDocument();
    await waitFor(() => expect(api.marcarCaso).toHaveBeenLastCalledWith("t", 12, "nuevo", undefined));
    await waitFor(() => expect(onCuenta).toHaveBeenLastCalledWith(3));
  });

  it("si marcar falla, el caso se queda donde estaba y se dice por qué", async () => {
    api.marcarCaso.mockRejectedValue(new Error("Sin conexión"));
    render(<BandejaSoporte token="t" />);
    await screen.findByRole("article", { name: /Caso 12\b/ });
    fireEvent.click(within(tarjeta(12)).getByRole("button", { name: "Descartar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo guardar.*Sin conexión/);
    expect(tarjeta(12)).toBeInTheDocument();
  });

  it("un caso atendido se puede regresar a por atender, y enseña su nota", async () => {
    render(<BandejaSoporte token="t" />);
    await screen.findByRole("article", { name: /Caso 12\b/ });
    fireEvent.click(screen.getByRole("button", { name: /Atendidos/ }));
    expect(within(tarjeta(9)).getByText(/Ya corregido/)).toBeInTheDocument();
    fireEvent.click(within(tarjeta(9)).getByRole("button", { name: "Regresar a por atender" }));
    await waitFor(() => expect(api.marcarCaso).toHaveBeenCalledWith("t", 9, "nuevo", undefined));
  });

  it("el detalle enseña lo que hay en los registros: intentos, errores generales y otros reportes", async () => {
    render(<BandejaSoporte token="t" />);
    await screen.findByRole("article", { name: /Caso 12\b/ });
    const boton = within(tarjeta(12)).getByRole("button", { name: "Ver lo que encontró" });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(boton);
    expect(boton).toHaveAttribute("aria-expanded", "true");
    const t = tarjeta(12);
    expect(within(t).getByText("POST /api/attendance/check-in")).toBeInTheDocument();
    expect(within(t).getByText("500 · Error del servidor")).toBeInTheDocument();
    expect(within(t).getByText(/4 errores de 3 personas/)).toBeInTheDocument();
    expect(within(t).getByText(/2 personas más reportaron algo parecido/)).toBeInTheDocument();
    expect(within(t).getByText(/Tienes razón: la plataforma falló/)).toBeInTheDocument();
  });

  it("quien insistió se nota desde la tarjeta y su detalle se lee al abrirla", async () => {
    render(<BandejaSoporte token="t" />);
    await screen.findByRole("article", { name: /Caso 13\b/ });
    expect(within(tarjeta(13)).getByText("Insistió")).toBeInTheDocument();
    fireEvent.click(within(tarjeta(13)).getByRole("button", { name: "Ver lo que encontró" }));
    expect(within(tarjeta(13)).getByText(/Fue a las 8:55 desde mi Android/)).toBeInTheDocument();
  });

  it("una idea de mejora no repite que es sugerencia, y su detalle es lo que le contestó el asistente", async () => {
    api.casosSoporte.mockResolvedValue({
      casos: [caso({ id: 14, tipo: "sugerencia", veredicto: "mejora", tema: "otro", texto: "Que la app recuerde el último proyecto", resumen: "Sugerencia del personal para valorar.", respuesta: "Gracias, quedó anotada tu sugerencia.", evidencia: null })],
      nuevos: 1,
    });
    render(<BandejaSoporte token="t" />);
    await screen.findByRole("article", { name: /Caso 14\b/ });
    expect(within(tarjeta(14)).getByText("Idea de mejora")).toBeInTheDocument();
    expect(within(tarjeta(14)).queryByText("Sugerencia del personal para valorar.")).toBeNull();
    expect(within(tarjeta(14)).queryByRole("button", { name: "Ver lo que encontró" })).toBeNull();
    fireEvent.click(within(tarjeta(14)).getByRole("button", { name: "Ver lo que le contestó" }));
    expect(within(tarjeta(14)).getByText(/quedó anotada tu sugerencia/)).toBeInTheDocument();
    expect(within(tarjeta(14)).getByRole("button", { name: "Ocultar lo que le contestó" })).toHaveAttribute("aria-expanded", "true");
  });

  it("a quien pide quitar un control sí se le ve el motivo en la tarjeta", async () => {
    api.casosSoporte.mockResolvedValue({
      casos: [caso({ id: 15, tipo: "sugerencia", veredicto: "quita-control", tema: "otro", texto: "Quiten la geolocalización", resumen: "Pide quitar la ubicación. Se le explicó por qué existe; no se pasa como mejora.", evidencia: null })],
      nuevos: 1,
    });
    render(<BandejaSoporte token="t" />);
    await screen.findByRole("article", { name: /Caso 15\b/ });
    expect(within(tarjeta(15)).getByText(/Pide quitar la ubicación/)).toBeInTheDocument();
  });

  it("llegar desde el aviso (?caso=9) abre ese caso aunque ya esté atendido", async () => {
    render(<BandejaSoporte token="t" casoInicial={9} />);
    const t = await screen.findByRole("article", { name: /Caso 9\b/ });
    expect(screen.getByRole("button", { name: /Atendidos/ })).toHaveAttribute("aria-pressed", "true");
    expect(await within(t).findByRole("button", { name: "Ocultar lo que encontró" })).toHaveAttribute("aria-expanded", "true");
  });

  it("si el caso del aviso ya no está en la bandeja, lo dice en vez de quedarse en blanco", async () => {
    render(<BandejaSoporte token="t" casoInicial={777} />);
    await screen.findByRole("article", { name: /Caso 12\b/ });
    expect(await screen.findByText(/El caso 777 ya no está en la bandeja/)).toBeInTheDocument();
  });

  it("si la bandeja no carga, lo dice y deja reintentar", async () => {
    api.casosSoporte.mockRejectedValueOnce(new Error("HTTP 500"));
    render(<BandejaSoporte token="t" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo cargar la bandeja/);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("article", { name: /Caso 12\b/ })).toBeInTheDocument();
  });

  it("sin nada por atender lo dice con calma y explica qué llegará aquí", async () => {
    api.casosSoporte.mockResolvedValue({ casos: [], nuevos: 0 });
    render(<BandejaSoporte token="t" />);
    expect(await screen.findByText("Nada por atender")).toBeInTheDocument();
    expect(screen.getByText(/aparece aquí con lo que encontró en los registros/)).toBeInTheDocument();
  });
});
