import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AsistentePanel, { type ItemAsistente } from "./AsistentePanel";
import type { RespuestaAsistenteChat } from "@/lib/asistente-chat-api";

const respuesta = (extra: Partial<RespuestaAsistenteChat> = {}): RespuestaAsistenteChat => ({
  intencion: "pendientes",
  fuente: "codigo",
  texto: "Tienes 2 actividades para hoy.",
  sugerencias: [],
  accion: null,
  ...extra,
});

const item = (r: RespuestaAsistenteChat): ItemAsistente => ({ id: "a-1", pregunta: "[@Asistente](user:0) ¿qué tengo pendiente?", estado: "listo", respuesta: r });

function pintar(items: ItemAsistente[], over: Partial<React.ComponentProps<typeof AsistentePanel>> = {}) {
  const props = { items, token: "tkn", onSugerencia: vi.fn(), onCerrar: vi.fn(), ...over };
  return { props, ...render(<AsistentePanel {...props} />) };
}

describe("AsistentePanel · lo que el asistente contesta en privado dentro de un canal", () => {
  it("dice por qué la respuesta no salió al grupo", () => {
    pintar([item(respuesta({ privado: true, aviso: "Te lo contesto en privado: son datos tuyos." }))]);
    expect(screen.getByText("Te lo contesto en privado: son datos tuyos.")).toBeInTheDocument();
    expect(screen.getByText("Tienes 2 actividades para hoy.")).toBeInTheDocument();
    expect(screen.getByText("¿qué tengo pendiente?")).toBeInTheDocument();
  });

  it("sin aviso no pinta ese renglón", () => {
    const { container } = pintar([item(respuesta())]);
    expect(container.querySelector("[data-aviso-privado]")).toBeNull();
  });

  it("cuando no tiene el dato ofrece escribirle a quien sí lo sabe", () => {
    const onAbrirDm = vi.fn();
    pintar([item(respuesta({ texto: "No tengo ese dato.", contacto: { id: 9, nombre: "Tere García", motivo: "rh" } }))], { onAbrirDm });
    fireEvent.click(screen.getByRole("button", { name: "Preguntarle a Tere García" }));
    expect(onAbrirDm).toHaveBeenCalledWith(9);
  });

  it("lleva la presencia viva en su cabecera y piensa mientras espera", () => {
    const { container } = pintar([{ id: "a-2", pregunta: "@asistente hola", estado: "esperando" }]);
    expect(container.querySelector("header [data-presencia]")).toHaveAttribute("data-estado", "pensando");
  });

  it("no repite la pregunta que ya quedó publicada en el canal; la de una sugerencia sí la enseña", () => {
    pintar([
      { ...item(respuesta({ privado: true, aviso: "Solo tú ves esta respuesta." })), publicada: true },
      { ...item(respuesta({ texto: "Nadie ha registrado entrada." })), id: "a-3", pregunta: "¿Quién está en jornada?" },
    ]);
    expect(screen.queryByText("¿qué tengo pendiente?")).not.toBeInTheDocument();
    expect(screen.getByText("¿Quién está en jornada?")).toBeInTheDocument();
  });
});
