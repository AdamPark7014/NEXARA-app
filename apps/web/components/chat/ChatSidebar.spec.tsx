import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatSidebar from "./ChatSidebar";
import { SECTIONS_KEY } from "./chat-utils";
import type { Channel, Message } from "./types";

const canal = (id: number, name: string, extra: Partial<Channel> = {}): Channel => ({
  id,
  kind: "PUBLIC",
  slug: name,
  name,
  memberCount: 4,
  ...extra,
});

const general = canal(1, "general", { lastMessageAt: "2026-12-04T15:00:00.000Z", lastMessagePreview: "Buenos días" });
const operaciones = canal(2, "operaciones", {
  unread: true,
  unreadCount: 3,
  lastMessageAt: "2026-12-04T16:00:00.000Z",
  lastMessagePreview: "Ya quedó el tablero",
});
const ventas = canal(3, "ventas", { lastMessageAt: "2026-12-04T14:00:00.000Z" });
const ana = canal(10, "Ana Ruiz", {
  kind: "DIRECT",
  slug: null,
  peer: { id: 7, nombre: "Ana Ruiz", email: "ana@nexara.mx" },
  lastMessageAt: "2026-12-04T13:00:00.000Z",
  lastMessagePreview: "Archivo: nota-de-voz-1733.m4a",
});

function pintar(over: Partial<React.ComponentProps<typeof ChatSidebar>> = {}) {
  const props: React.ComponentProps<typeof ChatSidebar> = {
    channels: [general, operaciones, ventas, ana],
    activeId: 1,
    loading: false,
    presence: {},
    starredIds: [],
    filtro: "todos",
    onFiltro: vi.fn(),
    consulta: "",
    onConsulta: vi.fn(),
    hallazgos: [],
    buscandoMensajes: false,
    onPickHit: vi.fn(),
    onSelect: vi.fn(),
    onToggleStar: vi.fn(),
    onNewChannel: vi.fn(),
    onNewDm: vi.fn(),
    ...over,
  };
  return { props, ...render(<ChatSidebar {...props} />) };
}

// La lista separa lo de más de tres semanas en «Anteriores»: con el reloj de verdad, estas fechas caducaban.
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-04T18:00:00.000Z") });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ChatSidebar · lista de la dirección v2", () => {
  it("titula «Chat», ordena por actividad y lee la nota de voz como «Nota de voz»", () => {
    pintar();
    expect(screen.getByRole("heading", { name: "Chat" })).toBeInTheDocument();
    const filas = screen.getAllByRole("button", { name: /^(Canal|Mensaje directo con) / });
    // El nombre sale del contenido visible más lo que no se ve («Canal», «, 3 sin leer»).
    expect(filas[0]).toHaveAccessibleName(/^Canal operaciones.*, 3 sin leer$/);
    expect(filas[1]).toHaveAccessibleName(/^Canal general/);
    expect(filas[2]).toHaveAccessibleName(/^Canal ventas/);
    expect(filas[3]).toHaveAccessibleName(/^Mensaje directo con Ana Ruiz/);
    expect(within(screen.getByRole("button", { name: /^Mensaje directo con Ana Ruiz/ })).getByText("Nota de voz")).toBeInTheDocument();
  });

  it("las fichas llevan su conteo de no leídos y avisan el filtro elegido", () => {
    const { props } = pintar();
    const noLeidos = screen.getByRole("button", { name: /^No leídos/ });
    expect(noLeidos).toHaveTextContent("No leídos1");
    expect(screen.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(noLeidos);
    expect(props.onFiltro).toHaveBeenCalledWith("noleidos");
    fireEvent.click(screen.getByRole("button", { name: "Directos" }));
    expect(props.onFiltro).toHaveBeenCalledWith("directos");
  });

  it("filtra por ficha: Directos solo trae a las personas", () => {
    pintar({ filtro: "directos" });
    expect(screen.getByRole("button", { name: /^Mensaje directo con Ana Ruiz/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Canal ventas/ })).not.toBeInTheDocument();
  });

  it("«Fijados» sale solo si hay fijados y la estrella de siempre los fija o los suelta", () => {
    const { rerender, props } = pintar();
    expect(screen.queryByRole("button", { name: /^Fijados/ })).not.toBeInTheDocument();
    rerender(<ChatSidebar {...props} starredIds={[3]} />);
    expect(screen.getByRole("button", { name: /^Fijados/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Quitar ventas de fijados" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Canal ventas.*, fijado$/ })).toBeInTheDocument();
  });

  it("pliega «Recientes», conserva el abierto y lo no leído, y recuerda el estado", () => {
    pintar();
    const toggle = screen.getByRole("button", { name: /^Recientes/ });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /^Canal ventas/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Canal general/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Canal operaciones.*, 3 sin leer$/ })).toBeInTheDocument();
    expect(screen.getByLabelText("2 ocultos")).toHaveTextContent("+2");
    expect(JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? "{}")).toMatchObject({ recientes: true });
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: /^Canal ventas/ })).toBeInTheDocument();
  });

  it("al buscar no se pliega nada y Enter abre la primera conversación", () => {
    localStorage.setItem(SECTIONS_KEY, JSON.stringify({ recientes: true }));
    const { props } = pintar({ consulta: "ven" });
    expect(screen.getByRole("button", { name: /^Recientes/ })).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(screen.getByRole("searchbox", { name: "Buscar conversación o mensaje" }), { key: "Enter" });
    expect(props.onSelect).toHaveBeenCalledWith(3);
  });

  it("escribir en la búsqueda lo avisa y los mensajes encontrados se pueden abrir", () => {
    const hit = {
      id: 90,
      channelId: 2,
      authorId: 6,
      parentId: null,
      kind: "TEXT",
      body: "El tablero ya quedó",
      createdAt: "2026-12-04T16:00:00.000Z",
      author: { id: 6, nombre: "Mariana López", email: "m@nexara.mx" },
      replyCount: 0,
      reactions: [],
      channel: { id: 2, name: "operaciones", kind: "PUBLIC", slug: "operaciones" },
    } as Message;
    const { props } = pintar({ consulta: "tablero", hallazgos: [hit] });
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar conversación o mensaje" }), { target: { value: "tablero x" } });
    expect(props.onConsulta).toHaveBeenCalledWith("tablero x");
    fireEvent.click(within(screen.getByRole("group", { name: "Mensajes que coinciden" })).getByRole("button"));
    expect(props.onPickHit).toHaveBeenCalledWith(hit);
  });

  it("el lápiz ofrece mensaje directo y crear canal", () => {
    const { props } = pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo mensaje" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Crear canal" }));
    expect(props.onNewChannel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Nuevo mensaje" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Mensaje directo" }));
    expect(props.onNewDm).toHaveBeenCalledTimes(1);
  });

  it("selecciona conversaciones y fija sin abrirlas", () => {
    const { props } = pintar();
    fireEvent.click(screen.getByRole("button", { name: /^Canal ventas/ }));
    fireEvent.click(screen.getByRole("button", { name: "Fijar ventas" }));
    expect(props.onSelect).toHaveBeenCalledWith(3);
    expect(props.onSelect).toHaveBeenCalledTimes(1);
    expect(props.onToggleStar).toHaveBeenCalledWith(3);
  });

  it("marca la conversación abierta y no cuenta como pendiente la que estás leyendo", () => {
    pintar({ activeId: 2 });
    expect(screen.getByRole("button", { name: /^Canal operaciones/ })).toHaveAttribute("aria-current", "page");
  });
});

describe("ChatSidebar · estados", () => {
  it("cargando muestra el esqueleto de filas", () => {
    pintar({ channels: [], loading: true });
    expect(screen.getByRole("status", { name: "Cargando conversaciones" })).toBeInTheDocument();
  });

  it("sin conversaciones invita a escribir a alguien", () => {
    const { props } = pintar({ channels: [] });
    expect(screen.getByText("Aún no tienes conversaciones")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Escribir a alguien" }));
    expect(props.onNewDm).toHaveBeenCalledTimes(1);
  });

  it("con la ficha «No leídos» y todo leído dice que estás al día", () => {
    pintar({ filtro: "noleidos", channels: [general, ventas] });
    expect(screen.getByText("Estás al día")).toBeInTheDocument();
  });

  it("si la lista no llegó dice por qué y deja reintentar", () => {
    const reintentar = vi.fn();
    pintar({ channels: [], falla: { mensaje: "Sin servicio", reintentar } });
    expect(screen.getByRole("alert")).toHaveTextContent("Sin servicio");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reintentar).toHaveBeenCalledTimes(1);
  });
});

describe("ChatSidebar · Nexi fijado arriba", () => {
  const filaAsistente = () => screen.queryByRole("button", { name: /^Nexi/ });

  it("sin su entrada no pinta la fila", () => {
    pintar();
    expect(filaAsistente()).not.toBeInTheDocument();
  });

  it("va antes que cualquier conversación, con su presencia viva, y al pulsarla avisa", () => {
    const onAbrir = vi.fn();
    pintar({ asistente: { abierto: false, onAbrir } });
    const fila = filaAsistente() as HTMLElement;
    expect(fila).toHaveAccessibleName("Nexi IA Pregúntale lo que sea");
    expect(fila.querySelector("[data-presencia]")).not.toBeNull();
    expect(fila).not.toHaveAttribute("aria-current");
    const botones = within(screen.getByRole("navigation", { name: "Lista de conversaciones" })).getAllByRole("button");
    expect(botones[0]).toBe(fila);

    fireEvent.click(fila);
    expect(onAbrir).toHaveBeenCalledTimes(1);
  });

  it("abierta, es la fila marcada", () => {
    pintar({ asistente: { abierto: true, onAbrir: vi.fn() }, activeId: null });
    expect(filaAsistente()).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: /^Canal general/ })).not.toHaveAttribute("aria-current");
  });

  it("se quita al buscar otra cosa o al filtrar canales y no leídos; buscándolo, se queda", () => {
    const asistente = { abierto: false, onAbrir: vi.fn() };
    const { rerender, props } = pintar({ asistente, consulta: "ven" });
    expect(filaAsistente()).not.toBeInTheDocument();
    rerender(<ChatSidebar {...props} consulta="asis" />);
    expect(filaAsistente()).toBeInTheDocument();
    rerender(<ChatSidebar {...props} consulta="" filtro="canales" />);
    expect(filaAsistente()).not.toBeInTheDocument();
    rerender(<ChatSidebar {...props} consulta="" filtro="noleidos" />);
    expect(filaAsistente()).not.toBeInTheDocument();
    rerender(<ChatSidebar {...props} consulta="" filtro="directos" />);
    expect(filaAsistente()).toBeInTheDocument();
  });

  it("aunque la persona no tenga conversaciones, el asistente sí está", () => {
    pintar({ asistente: { abierto: false, onAbrir: vi.fn() }, channels: [] });
    expect(filaAsistente()).toBeInTheDocument();
  });
});

describe("ChatSidebar · la foto y la fila son dos botones", () => {
  it("la foto abre la info y el resto abre la conversación, sin ir uno dentro o encima del otro", () => {
    const onFoto = vi.fn();
    const { props } = pintar({ onFoto });
    const foto = screen.getByRole("button", { name: "Ver la info de ventas" });
    const fila = screen.getByRole("button", { name: /^Canal ventas/ });
    expect(foto.nextElementSibling).toBe(fila);

    fireEvent.click(foto);
    expect(onFoto).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }));
    expect(props.onSelect).not.toHaveBeenCalled();
    fireEvent.click(fila);
    expect(props.onSelect).toHaveBeenCalledWith(3);
    expect(onFoto).toHaveBeenCalledTimes(1);
  });
});
