import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  estadoAsistente: vi.fn(),
  interpretar: vi.fn(),
  crearActividad: vi.fn(),
  sumarAlEquipo: vi.fn(),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ token: "tok", user: { id: 2, email: "jefe@nexara.com.mx" } }),
}));
vi.mock("@/lib/asistente-ia-api", async (original) => ({
  ...(await original<typeof import("@/lib/asistente-ia-api")>()),
  estadoAsistente: api.estadoAsistente,
  interpretar: api.interpretar,
  crearActividad: api.crearActividad,
  sumarAlEquipo: api.sumarAlEquipo,
}));

import AtajoEscrito from "./AtajoEscrito";

const ANA = { id: 10, nombre: "Ana Ruiz", email: "ana.ruiz@nexara.com.mx", horaEntrada: "08:00" };

const propuesta = (extra: Record<string, unknown> = {}) => ({
  tipo: "tarea",
  tipoEtiqueta: "Tarea · Instalación",
  razonTipo: "",
  resumen: "Instalar 6 cámaras en Toks Angelópolis",
  titulo: "Instalar 6 cámaras en Toks Angelópolis",
  textoResponsable: "Ana",
  responsable: { id: 10, nombre: "Ana Ruiz" },
  responsableCandidatos: [],
  textoCliente: null,
  cliente: null,
  clienteCandidatos: [],
  sucursal: null,
  proyecto: null,
  proyectoCandidatos: [],
  fechaInicio: null,
  agenda: { dia: "2026-12-21", hora: "08:00", hasta: null, horaDicha: false, horaPorEntrada: true },
  duracionMin: 180,
  faltantes: [],
  avisos: [],
  payload: {
    titulo: "Instalar 6 cámaras en Toks Angelópolis",
    responsableId: 10,
    coreKind: "tarea",
    ticketTypeCustom: "Instalación",
    tiempoEstimadoMin: 180,
  },
  ...extra,
});

const respuesta = (propuestas: unknown[], aclaracion: string | null = null) => ({ propuestas, aclaracion, uso: null });

beforeEach(() => {
  api.estadoAsistente.mockReset().mockResolvedValue({ disponible: true });
  api.interpretar.mockReset();
  api.crearActividad.mockReset().mockResolvedValue({ id: 501, anNumber: "AN-0501" });
  api.sumarAlEquipo.mockReset().mockResolvedValue({});
});

async function escribir(persona: typeof ANA | null = ANA, onCreadas?: () => void) {
  render(<AtajoEscrito persona={persona} onCreadas={onCreadas} />);
  const campo = await screen.findByRole("textbox", { name: "Escribe el atajo" });
  const u = userEvent.setup();
  await u.type(campo, "instalar 6 cámaras en Toks Angelópolis el lunes");
  return u;
}

describe("Escribe el atajo", () => {
  it("quien no puede usar la IA no ve el campo", async () => {
    api.estadoAsistente.mockResolvedValue({ disponible: false });
    const { container } = render(<AtajoEscrito persona={ANA} />);
    await waitFor(() => expect(api.estadoAsistente).toHaveBeenCalled());
    await waitFor(() => expect(container.firstChild).toBeNull());
  });

  it("sin persona elegida lo dice y no llama a la IA", async () => {
    const u = await escribir(null);
    await u.click(screen.getByRole("button", { name: "Interpretar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Elige primero a quién se la asignas");
    expect(api.interpretar).not.toHaveBeenCalled();
  });

  it("un texto muy corto pide más detalle", async () => {
    render(<AtajoEscrito persona={ANA} />);
    const u = userEvent.setup();
    await u.type(await screen.findByRole("textbox", { name: "Escribe el atajo" }), "hola");
    await u.click(screen.getByRole("button", { name: "Interpretar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Escribe qué quieres asignar");
    expect(api.interpretar).not.toHaveBeenCalled();
  });

  it("interpreta para la persona elegida, enseña «Entendí» y aplica una sola vez", async () => {
    api.interpretar.mockResolvedValue(respuesta([propuesta()]));
    const alCrear = vi.fn();
    const u = await escribir(ANA, alCrear);
    await u.click(screen.getByRole("button", { name: "Interpretar" }));

    expect(api.interpretar).toHaveBeenCalledWith("tok", "Que Ana Ruiz: instalar 6 cámaras en Toks Angelópolis el lunes");
    expect(await screen.findByText("Entendí:")).toBeTruthy();
    expect(screen.getByText("Instalar 6 cámaras en Toks Angelópolis")).toBeTruthy();

    const aplicar = screen.getByRole("button", { name: "Aplicar" });
    await u.dblClick(aplicar);
    expect(await screen.findByText(/Listo: 1 actividad para Ana Ruiz/)).toBeTruthy();
    expect(api.crearActividad).toHaveBeenCalledTimes(1);
    expect(api.crearActividad.mock.calls[0][1]).toMatchObject({ responsableId: 10, tiempoEstimadoMin: 180, ticketTypeCustom: "Instalación" });
    expect(api.sumarAlEquipo).toHaveBeenCalledWith("tok", 501, expect.objectContaining({ userId: 10, rol: "LEAD" }));
    expect(screen.getByRole("link", { name: /Abrir la actividad/ })).toHaveAttribute("href", "/erp/actividades/501");
    expect(screen.queryByRole("button", { name: /Aplicar|Reintentar/ })).toBeNull();
    expect(alCrear).toHaveBeenCalledTimes(1);
  });

  it("lo que necesita revisión no se crea y manda a «Asignar con IA»", async () => {
    api.interpretar.mockResolvedValue(respuesta([propuesta({ duda: "¿De qué es el curso?" })]));
    const u = await escribir();
    await u.click(screen.getByRole("button", { name: "Interpretar" }));
    expect(await screen.findByText(/Falta revisar: La IA pregunta: ¿De qué es el curso\?/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir en Asignar con IA" })).toHaveAttribute("href", "/erp/pizarra");
    expect(screen.queryByRole("button", { name: /Aplicar/ })).toBeNull();
    expect(api.crearActividad).not.toHaveBeenCalled();
  });

  it("aplica las que están listas y deja las demás en revisión", async () => {
    api.interpretar.mockResolvedValue(
      respuesta([propuesta(), propuesta({ titulo: "Curso", resumen: "Curso", clienteNuevo: "Toks" })]),
    );
    const u = await escribir();
    await u.click(screen.getByRole("button", { name: "Interpretar" }));
    await u.click(await screen.findByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(api.crearActividad).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Falta dar de alta al cliente «Toks»/)).toBeTruthy();
  });

  it("si una falla lo dice y «Reintentar» solo repite la que faltó", async () => {
    api.interpretar.mockResolvedValue(respuesta([propuesta(), propuesta({ titulo: "Otra", resumen: "Otra actividad" })]));
    api.crearActividad
      .mockResolvedValueOnce({ id: 501, anNumber: "AN-0501" })
      .mockRejectedValueOnce(new Error(JSON.stringify({ message: "Sin permiso para esa persona" })))
      .mockResolvedValueOnce({ id: 502, anNumber: "AN-0502" });
    const u = await escribir();
    await u.click(screen.getByRole("button", { name: "Interpretar" }));
    await u.click(await screen.findByRole("button", { name: "Aplicar 2 actividades" }));
    expect(await screen.findByText(/No se pudo crear: Sin permiso para esa persona/)).toBeTruthy();
    await u.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(api.crearActividad).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByText(/Listo: 2 actividades para Ana Ruiz/)).toBeTruthy());
  });

  it("si la IA no responde, lo dice en palabras sencillas", async () => {
    api.interpretar.mockRejectedValue(new Error("La IA tardó demasiado en contestar."));
    const u = await escribir();
    await u.click(screen.getByRole("button", { name: "Interpretar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("La IA tardó demasiado en contestar.");
  });

  it("si no entendió nada, enseña su aclaración", async () => {
    api.interpretar.mockResolvedValue(respuesta([], "¿Qué quieres que haga Ana?"));
    const u = await escribir();
    await u.click(screen.getByRole("button", { name: "Interpretar" }));
    expect(await screen.findByText("¿Qué quieres que haga Ana?")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Aplicar/ })).toBeNull();
  });

  it("al cambiar de persona lo entendido ya no se aplica", async () => {
    api.interpretar.mockResolvedValue(respuesta([propuesta()]));
    const { rerender } = render(<AtajoEscrito persona={ANA} />);
    const u = userEvent.setup();
    await u.type(await screen.findByRole("textbox", { name: "Escribe el atajo" }), "instalar 6 cámaras en Toks Angelópolis");
    await u.click(screen.getByRole("button", { name: "Interpretar" }));
    await screen.findByText("Entendí:");
    rerender(<AtajoEscrito persona={{ ...ANA, id: 11, nombre: "Beto Díaz" }} />);
    expect(await screen.findByText(/Cambiaste de persona: vuelve a interpretar/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Aplicar/ })).toBeNull();
    expect(api.crearActividad).not.toHaveBeenCalled();
  });
});
