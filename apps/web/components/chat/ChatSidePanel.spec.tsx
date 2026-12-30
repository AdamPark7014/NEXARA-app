import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChannelPanel, ThreadPanel, creadorDe, refsDeActividadesLigadas, rolDeMiembro } from "./ChatSidePanel";
import { limpiarCacheTarjetas } from "./EntityCards";
import type { MessageListCtx } from "./MessageList";
import type { Channel, Message } from "./types";

const miembros = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    nombre: i === 0 ? "Valeria Montes" : `Persona ${i + 1}`,
    email: `p${i + 1}@empresa.test`,
    role: i === 0 ? "owner" : "member",
  }));

const general = (n = 3, extra: Partial<Channel> = {}): Channel => ({
  id: 1,
  kind: "PUBLIC",
  slug: "operaciones",
  name: "operaciones",
  memberCount: n,
  description: "Operación diaria",
  members: miembros(n),
  ...extra,
});

const mensaje = (id: number, body: string, extra: Partial<Message> = {}): Message => ({
  id,
  channelId: 1,
  authorId: 2,
  parentId: null,
  kind: "TEXT",
  body,
  createdAt: "2026-12-04T15:34:00.000Z",
  author: { id: 2, nombre: "Mariana López", email: "m@empresa.test" },
  replyCount: 0,
  reactions: [],
  ...extra,
});

function simularLigas(tarjetas: Record<string, object>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      const refs: string[] = JSON.parse(String(init?.body ?? "{}")).refs ?? [];
      const body = Object.fromEntries(refs.filter((r) => tarjetas[r]).map((r) => [r, { ref: r, ...tarjetas[r] }]));
      return { ok: true, status: 200, text: async () => JSON.stringify(body) } as Response;
    }),
  );
}

const baseTarjeta = { tipo: "actividad", acceso: true, detalle: [], monto: null, estado: null, folio: null };

function panel(canal: Channel, over: Partial<React.ComponentProps<typeof ChannelPanel>> = {}) {
  const props: React.ComponentProps<typeof ChannelPanel> = {
    detail: canal,
    currentUserId: 1,
    presence: {},
    messages: [],
    pinned: [],
    token: "tkn",
    starred: false,
    onToggleStar: vi.fn(),
    onToggleMute: vi.fn(),
    onClose: vi.fn(),
    onInvite: vi.fn(),
    onOpenDm: vi.fn(),
    onGoToMessage: vi.fn(),
    onOpenPins: vi.fn(),
    ...over,
  };
  return { props, ...render(<ChannelPanel {...props} />) };
}

beforeEach(() => limpiarCacheTarjetas());
afterEach(() => vi.unstubAllGlobals());

describe("ChatSidePanel · reglas", () => {
  it("el creador es el miembro con rol owner y solo él lleva «Administrador»", () => {
    expect(creadorDe(general())).toBe("Valeria Montes");
    expect(creadorDe({ members: [{ id: 3, nombre: "Ana", email: "a@x.mx", role: "member" }] })).toBeNull();
    expect(rolDeMiembro({ role: "owner" })).toBe("Administrador");
    expect(rolDeMiembro({ role: "member" })).toBeNull();
  });

  it("las actividades ligadas salen de los mensajes: la más reciente primero y sin repetir", () => {
    const refs = refsDeActividadesLigadas([
      mensaje(1, "Va [AN-0015 · Cableado](/erp/actividades/20)"),
      mensaje(2, "Otra [AN-0031 · Lector](/erp/actividades/31) y la cotización [NEX-LJ75100126-0007](/erp/cotizaciones/7)"),
      mensaje(3, "De nuevo [AN-0015 · Cableado](/erp/actividades/20)"),
      mensaje(4, "[AN-0099 · Borrada](/erp/actividades/99)", { deleted: true }),
    ]);
    expect(refs.map((r) => r.ref)).toEqual(["/erp/actividades/20", "/erp/actividades/31"]);
  });
});

describe("ChannelPanel · panel de detalles", () => {
  it("enseña el tema del canal, que en un teléfono chico no cabe en el encabezado", () => {
    panel({ ...general(2), topic: "Sala del cliente" });
    expect(screen.getByText("Sala del cliente")).toBeInTheDocument();
  });

  it("dice cuántas personas son y quién creó el canal, con Silenciar y Fijar", () => {
    const { props } = panel(general(13));
    expect(screen.getByRole("heading", { name: "operaciones" })).toBeInTheDocument();
    expect(screen.getByText("13 personas · creado por Valeria Montes")).toBeInTheDocument();
    expect(screen.getByText("Operación diaria")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Silenciar" }));
    expect(props.onToggleMute).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Fijar" }));
    expect(props.onToggleStar).toHaveBeenCalledTimes(1);
  });

  it("silenciado y fijado se leen como estado", () => {
    panel(general(3, { muted: true }), { starred: true });
    expect(screen.getByRole("button", { name: "Silenciado" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Fijado" })).toHaveAttribute("aria-pressed", "true");
  });

  it("en supervisión (solo lectura) no hay Silenciar, Fijar ni Agregar al grupo", () => {
    panel(general(3, { readOnly: true, supervised: true }));
    expect(screen.queryByRole("button", { name: "Silenciar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Fijar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Agregar al grupo" })).not.toBeInTheDocument();
  });

  it("enseña 5 personas con su rol y «Ver las N restantes» abre el resto con buscador", () => {
    const { props } = panel(general(13));
    expect(screen.getByText("Valeria Montes (tú)")).toBeInTheDocument();
    expect(screen.getByText("Administrador")).toBeInTheDocument();
    expect(screen.queryByText("Persona 8")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ver las 8 restantes/ }));
    expect(screen.getByText("Persona 13")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar miembro" }), { target: { value: "persona 13" } });
    expect(screen.getAllByRole("button", { name: /^Mensaje directo a / })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Mensaje directo a Persona 13" }));
    expect(props.onOpenDm).toHaveBeenCalledWith(13);
    fireEvent.click(screen.getByRole("button", { name: "Agregar al grupo" }));
    expect(props.onInvite).toHaveBeenCalledTimes(1);
  });

  it("lo fijado enseña el mensaje y lleva a él", () => {
    const fijado = mensaje(5, "Salida de camioneta a las 07:30.", { pinnedAt: "2026-12-04T15:00:00.000Z" });
    const { props } = panel(general(), { pinned: [fijado] });
    fireEvent.click(screen.getByRole("button", { name: /Salida de camioneta/ }));
    expect(props.onGoToMessage).toHaveBeenCalledWith(5);
  });

  it("sin nada ligado ni fijado lo dice, no inventa filas", () => {
    panel(general());
    expect(screen.getByText(/Nada ligado todavía/)).toBeInTheDocument();
    expect(screen.getByText(/Fija un mensaje desde su barra de acciones/)).toBeInTheDocument();
  });

  it("las actividades ligadas salen con su estado y responsable y abren la actividad", async () => {
    simularLigas({
      "/erp/actividades/20": {
        ...baseTarjeta,
        folio: "AN-0015",
        titulo: "Revisión de cámaras perimetrales",
        estado: "En curso",
        detalle: ["Diego Ramírez"],
        href: "/erp/actividades/20",
      },
    });
    panel(general(), { messages: [mensaje(1, "Va [AN-0015 · Revisión](/erp/actividades/20)")] });
    const enlace = await screen.findByRole("link", { name: /Revisión de cámaras perimetrales/ });
    expect(enlace).toHaveAttribute("href", "/erp/actividades/20");
    expect(within(enlace).getByText("En curso · Diego Ramírez")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { name: /Actividades ligadas/ })).toHaveTextContent("1"));
  });

  it("un mensaje directo no habla de personas ni de creador", () => {
    panel({ ...general(2), kind: "DIRECT", name: "Ana Ruiz", peer: { id: 2, nombre: "Ana Ruiz", email: "a@x.mx" } });
    expect(screen.getByText("Mensaje directo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Agregar al grupo" })).not.toBeInTheDocument();
  });
});

describe("ThreadPanel", () => {
  it("el hilo nombra el canal y conserva la vuelta", () => {
    const root = mensaje(10, "Hola");
    const ctx = {
      currentUserId: 1,
      token: "tkn",
      readOnly: false,
      canDeleteMessages: false,
      highlightId: null,
      editingId: null,
      editDraft: "",
      onEditDraft: vi.fn(),
      onStartEdit: vi.fn(),
      onSaveEdit: vi.fn(),
      onCancelEdit: vi.fn(),
      onReact: vi.fn(),
      onOpenReactions: vi.fn(),
      hoveredReaction: null,
      onHoverReaction: vi.fn(),
      emojiPickerFor: null,
      onEmojiPickerFor: vi.fn(),
      onOpenThread: vi.fn(),
      onTogglePin: vi.fn(),
      onOpenReadInfo: vi.fn(),
      onAskDelete: vi.fn(),
    } satisfies MessageListCtx;
    const onClose = vi.fn();
    render(
      <ThreadPanel
        detail={general()}
        root={root}
        replies={[mensaje(11, "Respuesta")]}
        ctx={ctx}
        onClose={onClose}
        composer={<div>redactor</div>}
      />,
    );
    expect(screen.getByRole("heading", { name: "Hilo" }).nextElementSibling).toHaveTextContent("#operaciones");
    expect(screen.getByText("1 respuesta")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver a la conversación" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByText("redactor")).toBeInTheDocument();
  });
});
