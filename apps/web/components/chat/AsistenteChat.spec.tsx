import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  conversacionAsistente: vi.fn(),
  preguntarAsistente: vi.fn(),
  borrarConversacionAsistente: vi.fn(),
  crearActividadPropuesta: vi.fn(),
}));

vi.mock("@/lib/asistente-chat-api", async (original) => ({
  ...(await original<typeof import("@/lib/asistente-chat-api")>()),
  ...api,
}));

import AsistenteChat from "./AsistenteChat";
import type { EstadoAsistenteChat, MensajeAsistente, RespuestaAsistenteChat } from "@/lib/asistente-chat-api";

const estado: EstadoAsistenteChat = { disponible: true, ia: true, privado: true, grupos: true, tope: 20, restantes: 18, administra: false };

const guardado = (id: number, rol: MensajeAsistente["rol"], texto: string, extra: Partial<MensajeAsistente> = {}): MensajeAsistente => ({
  id,
  rol,
  texto,
  fuente: rol === "asistente" ? "codigo" : null,
  intencion: null,
  canalId: null,
  createdAt: "2026-12-16T15:00:00.000Z",
  ...extra,
});

const respuesta = (extra: Partial<RespuestaAsistenteChat> = {}): RespuestaAsistenteChat => ({
  intencion: "pendientes",
  fuente: "codigo",
  texto: "Tienes 2 actividades para hoy.",
  sugerencias: ["¿Cuáles vencen hoy?"],
  accion: null,
  id: 91,
  ...extra,
});

function pintar(over: Partial<React.ComponentProps<typeof AsistenteChat>> = {}) {
  const props: React.ComponentProps<typeof AsistenteChat> = {
    token: "tkn",
    estado,
    onVolver: vi.fn(),
    onAbrirDm: vi.fn(),
    ...over,
  };
  return { props, ...render(<AsistenteChat {...props} />) };
}

const redactor = () => screen.getByRole("textbox", { name: "Pregunta para el Asistente NEXARA" });
const presencia = (dentro: HTMLElement) => dentro.querySelector("[data-presencia]");
/** La cabecera de la conversación (dentro de una sección no es el `banner` de la página). */
const cabecera = () => document.querySelector("[data-asistente-chat] header") as HTMLElement;

function escribirYEnviar(texto: string) {
  fireEvent.change(redactor(), { target: { value: texto } });
  fireEvent.keyDown(redactor(), { key: "Enter" });
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.conversacionAsistente.mockResolvedValue({ mensajes: [], hayMas: false });
  Element.prototype.scrollTo = function scrollTo() {};
});

describe("AsistenteChat · conversación privada con el Asistente NEXARA", () => {
  it("sin mensajes recibe con la presencia viva, dice que es privada y propone por dónde empezar", async () => {
    pintar();

    expect(within(cabecera()).getByRole("heading", { level: 2, name: /Asistente NEXARA/ })).toBeInTheDocument();
    expect(within(cabecera()).getByText("Solo tú ves esta conversación")).toBeInTheDocument();
    expect(presencia(cabecera())).not.toBeNull();

    const bienvenida = await screen.findByTestId("asistente-bienvenida");
    expect(presencia(bienvenida)).toHaveAttribute("data-estado", "reposo");
    expect(within(bienvenida).getByRole("button", { name: "¿Qué tengo pendiente hoy?" })).toBeInTheDocument();
    expect(api.conversacionAsistente).toHaveBeenCalledWith("tkn", undefined);
  });

  it("las preguntas para empezar y el saludo son los de su perfil cuando el API los manda (Adam, 18-12-2026)", async () => {
    pintar({
      estado: {
        ...estado,
        paraEmpezar: ["¿Quién está en jornada?", "¿Cómo reviso evidencias?"],
        bienvenida: "Pregúntame cómo se hace algo en la plataforma o quién está en jornada.",
      },
    });
    const bienvenida = await screen.findByTestId("asistente-bienvenida");
    expect(within(bienvenida).getByText("Pregúntame cómo se hace algo en la plataforma o quién está en jornada.")).toBeInTheDocument();
    expect(within(bienvenida).getByRole("button", { name: "¿Cómo reviso evidencias?" })).toBeInTheDocument();
    expect(within(bienvenida).queryByRole("button", { name: "¿Cómo subo evidencias?" })).not.toBeInTheDocument();
    expect(within(bienvenida).getAllByRole("button")).toHaveLength(2);
  });

  it("un API anterior (sin preguntas ni saludo) deja los de siempre", async () => {
    pintar({ estado: { ...estado, paraEmpezar: [], bienvenida: "  " } });
    const bienvenida = await screen.findByTestId("asistente-bienvenida");
    expect(within(bienvenida).getByRole("button", { name: "¿Cómo subo evidencias?" })).toBeInTheDocument();
    expect(within(bienvenida).getByText(/pídeme que asigne una actividad/)).toBeInTheDocument();
  });

  it("trae lo guardado y «Ver mensajes anteriores» pide lo que sigue hacia atrás", async () => {
    api.conversacionAsistente
      .mockResolvedValueOnce({ mensajes: [guardado(40, "persona", "¿Cuántos días de vacaciones tengo?"), guardado(41, "asistente", "No tengo ese dato.")], hayMas: true })
      .mockResolvedValueOnce({ mensajes: [guardado(20, "persona", "hola"), guardado(21, "asistente", "Hola, Adam.")], hayMas: false });
    pintar();

    expect(await screen.findByText("¿Cuántos días de vacaciones tengo?")).toBeInTheDocument();
    expect(screen.getByText("No tengo ese dato.")).toBeInTheDocument();
    expect(screen.queryByTestId("asistente-bienvenida")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver mensajes anteriores" }));
    expect(await screen.findByText("Hola, Adam.")).toBeInTheDocument();
    expect(api.conversacionAsistente).toHaveBeenLastCalledWith("tkn", 40);
    expect(screen.queryByRole("button", { name: "Ver mensajes anteriores" })).not.toBeInTheDocument();
    // Lo viejo queda arriba.
    const textos = screen.getAllByTestId("asistente-mensaje").map((n) => n.textContent ?? "");
    expect(textos[0]).toContain("hola");
    expect(textos[3]).toContain("No tengo ese dato.");
  });

  it("Enter pregunta en privado: se ve la pregunta, piensa, y contesta con su fuente y sus sugerencias", async () => {
    let soltar!: (r: RespuestaAsistenteChat) => void;
    api.preguntarAsistente.mockReturnValueOnce(new Promise<RespuestaAsistenteChat>((ok) => (soltar = ok)));
    const { props } = pintar({ onRespondio: vi.fn() });
    await screen.findByTestId("asistente-bienvenida");

    escribirYEnviar("¿Qué tengo pendiente hoy?");

    expect(api.preguntarAsistente).toHaveBeenCalledWith("tkn", "¿Qué tengo pendiente hoy?", null, "privado");
    expect(redactor()).toHaveValue("");
    expect(screen.getByText("¿Qué tengo pendiente hoy?")).toBeInTheDocument();
    expect(screen.getByText("Pensando…")).toBeInTheDocument();
    expect(presencia(cabecera())).toHaveAttribute("data-estado", "pensando");

    soltar(respuesta());

    expect(await screen.findByText("Tienes 2 actividades para hoy.")).toBeInTheDocument();
    expect(screen.queryByText("Pensando…")).not.toBeInTheDocument();
    expect(presencia(cabecera())).toHaveAttribute("data-estado", "hablando");
    expect(screen.getByText("Respondido con datos de NEXARA")).toBeInTheDocument();
    expect(props.onRespondio).toHaveBeenCalledTimes(1);

    api.preguntarAsistente.mockResolvedValueOnce(respuesta({ texto: "Vence AN-0031.", sugerencias: [], fuente: "ia", base: "empresa", id: 93 }));
    fireEvent.click(screen.getByRole("button", { name: "¿Cuáles vencen hoy?" }));
    expect(await screen.findByText("Vence AN-0031.")).toBeInTheDocument();
    expect(api.preguntarAsistente).toHaveBeenLastCalledWith("tkn", "¿Cuáles vencen hoy?", null, "privado");
    expect(screen.getByText("Respondido con IA, con los textos de la empresa")).toBeInTheDocument();
  });

  it("mientras piensa no manda otra pregunta, y Shift + Enter no envía", async () => {
    api.preguntarAsistente.mockReturnValueOnce(new Promise(() => {}));
    pintar();
    await screen.findByTestId("asistente-bienvenida");

    fireEvent.change(redactor(), { target: { value: "primera" } });
    fireEvent.keyDown(redactor(), { key: "Enter", shiftKey: true });
    expect(api.preguntarAsistente).not.toHaveBeenCalled();

    fireEvent.keyDown(redactor(), { key: "Enter" });
    escribirYEnviar("segunda");
    expect(api.preguntarAsistente).toHaveBeenCalledTimes(1);
    expect(redactor()).toHaveValue("segunda");
  });

  it("si no contesta lo dice en la conversación y deja reintentar la misma pregunta", async () => {
    api.preguntarAsistente.mockRejectedValueOnce(new Error("El asistente tardó demasiado en contestar: intenta de nuevo."));
    pintar();
    await screen.findByTestId("asistente-bienvenida");

    escribirYEnviar("¿Cómo pido viáticos?");

    expect(await screen.findByRole("alert")).toHaveTextContent("El asistente tardó demasiado en contestar");
    api.preguntarAsistente.mockResolvedValueOnce(respuesta({ texto: "En Viáticos › Nueva solicitud.", sugerencias: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("En Viáticos › Nueva solicitud.")).toBeInTheDocument();
    expect(api.preguntarAsistente).toHaveBeenLastCalledWith("tkn", "¿Cómo pido viáticos?", null, "privado");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // La pregunta no se duplica al reintentar.
    expect(screen.getAllByText("¿Cómo pido viáticos?")).toHaveLength(1);
  });

  it("cuando no tiene el dato ofrece escribirle a quien sí lo sabe", async () => {
    api.preguntarAsistente.mockResolvedValueOnce(
      respuesta({ texto: "No tengo ese dato.", sugerencias: [], contacto: { id: 9, nombre: "Tere García", motivo: "rh" } }),
    );
    const { props } = pintar();
    await screen.findByTestId("asistente-bienvenida");

    escribirYEnviar("¿Cuántos días de vacaciones me tocan?");
    fireEvent.click(await screen.findByRole("button", { name: "Preguntarle a Tere García" }));

    expect(props.onAbrirDm).toHaveBeenCalledWith(9);
  });

  it("una propuesta de actividad se crea solo al pulsar «Crear»", async () => {
    api.preguntarAsistente.mockResolvedValueOnce(
      respuesta({
        intencion: "asignar",
        texto: "Esto es lo que crearía:",
        sugerencias: [],
        accion: {
          tipo: "crear-actividades",
          propuestas: [{ resumen: "", titulo: "Revisar cámaras del lobby", responsable: "Luis Aguilar", cuando: "Hoy 16:00", faltantes: [], avisos: [], payload: { titulo: "Revisar cámaras del lobby" } }],
        },
      }),
    );
    api.crearActividadPropuesta.mockResolvedValueOnce({ id: 77, anNumber: "AN-0077" });
    pintar();
    await screen.findByTestId("asistente-bienvenida");

    escribirYEnviar("asígnale a Luis revisar las cámaras del lobby hoy a las 4");
    expect(await screen.findByText("Revisar cámaras del lobby")).toBeInTheDocument();
    expect(api.crearActividadPropuesta).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    expect(await screen.findByRole("link", { name: /Creada AN-0077/ })).toHaveAttribute("href", "/erp/actividades/77");
    expect(api.crearActividadPropuesta).toHaveBeenCalledWith("tkn", { titulo: "Revisar cámaras del lobby" });
  });

  it("«Borrar conversación» pide confirmar y deja la conversación en blanco", async () => {
    api.conversacionAsistente.mockResolvedValueOnce({ mensajes: [guardado(40, "persona", "hola"), guardado(41, "asistente", "Hola, Adam.")], hayMas: false });
    api.borrarConversacionAsistente.mockResolvedValueOnce({ borrados: 2 });
    pintar();
    await screen.findByText("Hola, Adam.");

    fireEvent.click(screen.getByRole("button", { name: "Opciones del asistente" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Borrar conversación" }));
    expect(api.borrarConversacionAsistente).not.toHaveBeenCalled();

    const confirmar = screen.getByRole("alertdialog", { name: "¿Borrar tu conversación con el asistente?" });
    fireEvent.click(within(confirmar).getByRole("button", { name: "Borrar" }));

    await waitFor(() => expect(screen.queryByText("Hola, Adam.")).not.toBeInTheDocument());
    expect(api.borrarConversacionAsistente).toHaveBeenCalledWith("tkn");
    expect(await screen.findByTestId("asistente-bienvenida")).toBeInTheDocument();
  });

  it("a quien escribe los textos de la empresa le da la entrada a esa pantalla; a los demás no", async () => {
    const { unmount } = pintar();
    await screen.findByTestId("asistente-bienvenida");
    fireEvent.click(screen.getByRole("button", { name: "Opciones del asistente" }));
    expect(screen.queryByRole("menuitem", { name: "Lo que sabe el asistente" })).not.toBeInTheDocument();
    unmount();

    pintar({ estado: { ...estado, administra: true } });
    await screen.findByTestId("asistente-bienvenida");
    fireEvent.click(screen.getByRole("button", { name: "Opciones del asistente" }));
    expect(screen.getByRole("menuitem", { name: "Lo que sabe el asistente" })).toHaveAttribute("href", "/erp/chat/asistente?tab=textos");
    expect(screen.queryByRole("menuitem", { name: /^Soporte/ })).not.toBeInTheDocument();
  });

  it("a quien ve la bandeja de soporte le da la entrada, con cuántos casos esperan", async () => {
    const { unmount } = pintar({ estado: { ...estado, soporte: { nuevos: 3 } } });
    await screen.findByTestId("asistente-bienvenida");
    fireEvent.click(screen.getByRole("button", { name: "Opciones del asistente" }));
    expect(screen.getByRole("menuitem", { name: "Soporte · 3 por atender" })).toHaveAttribute("href", "/erp/chat/asistente?tab=soporte");
    unmount();

    pintar({ estado: { ...estado, soporte: { nuevos: 0 } } });
    await screen.findByTestId("asistente-bienvenida");
    fireEvent.click(screen.getByRole("button", { name: "Opciones del asistente" }));
    expect(screen.getByRole("menuitem", { name: "Soporte" })).toBeInTheDocument();
  });

  it("avisa cuando ya no quedan preguntas abiertas hoy y cuando no hay IA", async () => {
    const { unmount } = pintar({ estado: { ...estado, restantes: 0 } });
    expect(await screen.findByText(/Hoy ya usaste tus 20 preguntas abiertas/)).toBeInTheDocument();
    unmount();

    pintar({ estado: { ...estado, ia: false } });
    expect(await screen.findByText(/Por ahora contesto solo con lo que está en la plataforma/)).toBeInTheDocument();
  });

  it("si la conversación no carga lo dice y deja reintentar", async () => {
    api.conversacionAsistente.mockReset();
    api.conversacionAsistente.mockRejectedValueOnce(new Error("HTTP 500")).mockResolvedValueOnce({ mensajes: [], hayMas: false });
    pintar();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar tu conversación");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByTestId("asistente-bienvenida")).toBeInTheDocument();
  });

  it("en teléfono el botón de volver regresa a la lista", async () => {
    const { props } = pintar();
    await screen.findByTestId("asistente-bienvenida");
    fireEvent.click(screen.getByRole("button", { name: "Volver a la lista de conversaciones" }));
    expect(props.onVolver).toHaveBeenCalled();
  });

  it("sin lista a la cual volver (apertura rápida desde el orbe) no pinta la flecha", async () => {
    pintar({ onVolver: undefined });
    await screen.findByTestId("asistente-bienvenida");
    expect(screen.queryByRole("button", { name: "Volver a la lista de conversaciones" })).toBeNull();
  });

  it("dice desde qué canal se preguntó lo que se contestó en privado", async () => {
    api.conversacionAsistente.mockResolvedValueOnce({
      mensajes: [guardado(50, "persona", "¿qué tengo pendiente?", { canalId: 3 }), guardado(51, "asistente", "Tienes 1 actividad.", { canalId: 3 })],
      hayMas: false,
    });
    pintar({ nombreDeCanal: (id) => (id === 3 ? "#operaciones" : null) });

    expect(await screen.findByText("Lo preguntaste en #operaciones")).toBeInTheDocument();
  });
});
