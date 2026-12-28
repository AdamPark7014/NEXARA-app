import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MessageList, { type MessageListCtx } from "./MessageList";
import type { Message } from "./types";

/** El pie del mensaje iba en un solo renglón: «3 respuestas · Ver hilo». En la web, «3 respuestas» junto a «Ver hilo». */
const TEXTO_VIEJO = "3 respuestas · Ver hilo";

function mensaje(parcial: Partial<Message> & Pick<Message, "id" | "replyCount">): Message {
  return {
    channelId: 1,
    authorId: 6,
    parentId: null,
    kind: "TEXT",
    body: "Revisar las cámaras del lobby",
    createdAt: "2026-10-25T15:04:00.000Z",
    author: { id: 6, nombre: "Laura Méndez", email: "laura@nexara.mx" },
    reactions: [],
    ...parcial,
  };
}

function ctx(onOpenThread: MessageListCtx["onOpenThread"]): MessageListCtx {
  return {
    currentUserId: 5,
    token: "tkn",
    readOnly: true,
    canDeleteMessages: false,
    highlightId: null,
    editingId: null,
    editDraft: "",
    onEditDraft: () => {},
    onStartEdit: () => {},
    onSaveEdit: () => {},
    onCancelEdit: () => {},
    onReact: () => {},
    onOpenReactions: () => {},
    hoveredReaction: null,
    onHoverReaction: () => {},
    emojiPickerFor: null,
    onEmojiPickerFor: () => {},
    onOpenThread,
    onTogglePin: () => {},
    onOpenReadInfo: () => {},
    onAskDelete: () => {},
  };
}

describe("MessageList · hilo", () => {
  it("separa la cuenta de «Ver hilo» y el botón sigue abriendo el hilo", () => {
    const onOpenThread = vi.fn();
    const raiz = mensaje({ id: 100, replyCount: 3 });
    const una = mensaje({ id: 101, replyCount: 1, body: "Listo el lobby" });
    render(<MessageList list={[raiz, una]} ctx={ctx(onOpenThread)} />);

    const boton = screen.getByRole("button", { name: /3 respuestas/ });
    expect(boton.textContent?.replace(/\s+/g, " ")).not.toContain(TEXTO_VIEJO);
    const cuenta = boton.querySelector("strong");
    const ver = boton.querySelector("span > span");
    expect(cuenta?.textContent?.replace(/\s+/g, " ").trim()).toBe("3 respuestas");
    expect(ver?.textContent).toBe("Ver hilo");
    expect(cuenta?.nextElementSibling?.tagName).toBe("BR");
    expect(cuenta?.nextElementSibling?.nextElementSibling).toBe(ver);

    fireEvent.click(boton);
    expect(onOpenThread).toHaveBeenCalledTimes(1);
    expect(onOpenThread).toHaveBeenCalledWith(raiz);

    const singular = screen.getByRole("button", { name: /1 respuesta/ });
    expect(singular.querySelector("strong")?.textContent?.replace(/\s+/g, " ").trim()).toBe("1 respuesta");
    expect(singular.textContent).not.toContain("1 respuestas");
  });
});

describe("MessageList · nota de voz", () => {
  const voz = (o: Partial<Message>) =>
    mensaje({
      id: 300,
      replyCount: 0,
      body: "Archivo: nota-de-voz-1733300000000-7s.m4a",
      attachmentUrl: "/uploads/chat/nota.m4a",
      attachmentName: "nota-de-voz-1733300000000-7s.m4a",
      ...o,
    });

  it("muestra la duración que guardó la API desde el primer instante, sin esperar al audio", () => {
    render(<MessageList list={[voz({ duracionMs: 65_000 })]} ctx={ctx(() => {})} />);
    expect(screen.getByText("1:05")).toBeInTheDocument();
  });

  it("una nota vieja sin duracionMs la toma del nombre del archivo; sin ninguna de las dos queda en guiones", () => {
    const { unmount } = render(<MessageList list={[voz({ duracionMs: null })]} ctx={ctx(() => {})} />);
    expect(screen.getByText("0:07")).toBeInTheDocument();
    unmount();
    render(<MessageList list={[voz({ duracionMs: null, attachmentName: "audio-de-juan.m4a", body: "Archivo: audio-de-juan.m4a" })]} ctx={ctx(() => {})} />);
    expect(screen.getByText("—:—")).toBeInTheDocument();
  });
});

describe("MessageList · respuesta de Nexi publicada en un grupo", () => {
  const delAsistente = (o: Partial<Message> = {}) =>
    mensaje({
      id: 400,
      replyCount: 0,
      authorId: 0,
      author: { id: 0, nombre: "Nexi", email: "" },
      body: "Para pedir viáticos entra a Viáticos › Nueva solicitud.",
      asistente: true,
      pedidoPor: { id: 6, nombre: "Laura Méndez" },
      ...o,
    });

  it("lleva la presencia viva, el distintivo de IA y quién la pidió", () => {
    const { container } = render(<MessageList list={[delAsistente()]} ctx={ctx(() => {})} />);
    const fila = container.querySelector("#msg-400") as HTMLElement;
    // En la conversación va quieta: puede haber muchas respuestas suyas a la vista.
    expect(fila.querySelector("[data-presencia]")).toHaveAttribute("data-quieta");
    expect(screen.getByText("Nexi")).toBeInTheDocument();
    expect(screen.getByText("IA")).toBeInTheDocument();
    expect(screen.getByText("Lo pidió Laura Méndez · lo ve todo el grupo")).toBeInTheDocument();
  });

  it("a quien la pidió se lo dice de tú, y no es un mensaje suyo: no se edita ni dice quién lo vio", () => {
    render(<MessageList list={[delAsistente({ pedidoPor: { id: 5, nombre: "Adam Pozos" } })]} ctx={{ ...ctx(() => {}), readOnly: false }} />);
    expect(screen.getByText("Lo pediste tú · lo ve todo el grupo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quién lo vio" })).not.toBeInTheDocument();
    // «Info del mensaje» la tiene cualquier mensaje (Adam, 27-12-2026); editar o borrar uno de Nexi, nadie.
    fireEvent.click(screen.getByRole("button", { name: "Más acciones" }));
    expect(screen.getAllByRole("menuitem").map((o) => o.textContent)).toEqual(["Info del mensaje"]);
  });

  it("un mensaje de una persona no lleva nada de eso", () => {
    const { container } = render(<MessageList list={[mensaje({ id: 401, replyCount: 0 })]} ctx={ctx(() => {})} />);
    expect(container.querySelector("[data-presencia]")).toBeNull();
    expect(screen.queryByText("IA")).not.toBeInTheDocument();
  });
});

describe("MessageList · carriles de la sala", () => {
  const cliente = { id: 7, tipo: "CLIENTE", clave: "cliente", nombre: "Cliente directo", externa: true, miembros: 2 };

  it("leyendo «Todo» cada mensaje dice su carril y se ofrece pasarlo a otro", () => {
    const onPasarCarril = vi.fn();
    const m = mensaje({ id: 100, replyCount: 0 });
    render(<MessageList list={[m]} ctx={{ ...ctx(() => {}), readOnly: false, onPasarCarril, carrilDe: () => cliente }} />);
    expect(screen.getByText("Cliente directo")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Lo ve el cliente" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Más acciones" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Pasar a otro carril" }));
    expect(onPasarCarril).toHaveBeenCalledWith(m);
  });

  it("fuera de una sala no hay etiqueta ni opción", () => {
    render(<MessageList list={[mensaje({ id: 100, replyCount: 0 })]} ctx={{ ...ctx(() => {}), readOnly: false }} />);
    expect(screen.queryByText("Cliente directo")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Más acciones" }));
    expect(screen.queryByRole("menuitem", { name: "Pasar a otro carril" })).toBeNull();
  });
});

describe("MessageList · avisos del grupo e info", () => {
  it("«X agregó a Y» va como leyenda, sin burbuja ni acciones", () => {
    const { container } = render(
      <MessageList list={[mensaje({ id: 500, replyCount: 0, kind: "SYSTEM", body: "Adam agregó a Laura" })]} ctx={{ ...ctx(() => {}), readOnly: false }} />,
    );
    expect(screen.getByText("Adam agregó a Laura")).toBeInTheDocument();
    expect(container.querySelectorAll("button")).toHaveLength(0);
  });

  it("deslizar a la izquierda en el teléfono abre la info del mensaje; mover la lista no", () => {
    const info = vi.fn();
    const { container } = render(
      <MessageList list={[mensaje({ id: 501, replyCount: 0 })]} ctx={{ ...ctx(() => {}), readOnly: false, telefono: true, onOpenReadInfo: info }} />,
    );
    const fila = container.querySelector("#msg-501") as HTMLElement;
    const mover = (x: number, y: number) => {
      fireEvent.touchStart(fila, { touches: [{ clientX: 200, clientY: 200 }] });
      fireEvent.touchMove(fila, { touches: [{ clientX: x, clientY: y }] });
      fireEvent.touchEnd(fila, { touches: [] });
    };
    mover(190, 60);
    expect(info).not.toHaveBeenCalled();
    mover(110, 205);
    expect(info).toHaveBeenCalledWith(501);
  });
});
