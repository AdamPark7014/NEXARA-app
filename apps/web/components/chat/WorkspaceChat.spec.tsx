import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/realtime-socket", () => ({
  createRealtimeSocket: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() }),
}));

import WorkspaceChat from "../WorkspaceChat";

const ahora = new Date().toISOString();
const general = { id: 1, kind: "PUBLIC", slug: "general", name: "general", memberCount: 2, topic: "Avisos del equipo" };
const detalle = {
  ...general,
  members: [
    { id: 5, nombre: "Adam Pozos", email: "adam@nexara.mx", role: "OWNER" },
    { id: 6, nombre: "Laura Méndez", email: "laura@nexara.mx", role: "MEMBER" },
  ],
};
const mensajes = [
  {
    id: 100,
    channelId: 1,
    authorId: 6,
    parentId: null,
    kind: "TEXT",
    body: "Buenos días\n- revisar cámaras\n- cerrar AN-0031",
    createdAt: ahora,
    author: { id: 6, nombre: "Laura Méndez", email: "laura@nexara.mx" },
    replyCount: 0,
    reactions: [],
  },
];

type Llamada = { url: string; method: string; body: unknown };

// Con actividad de hoy: sin ella caería en «Anteriores», que empieza plegada.
const operaciones = { id: 3, kind: "PUBLIC", slug: "operaciones", name: "operaciones", memberCount: 2, lastMessageAt: ahora, lastMessagePreview: "Listo" };
const estadoAsistente = { disponible: true, ia: true, privado: true, grupos: true, tope: 20, restantes: 20, administra: false };

type OpcionesApi = {
  crearCanal?: { status: number; body: unknown };
  /** Lo que contesta `chat/asistente/estado`; sin esto contesta vacío, como un API anterior. */
  estado?: Partial<typeof estadoAsistente>;
  /** Lo que contesta `POST chat/asistente`. */
  respuestaAsistente?: Record<string, unknown>;
  canales?: Array<Record<string, unknown>>;
};

function simularApi(opts: OpcionesApi = {}) {
  const llamadas: Llamada[] = [];
  const responder = (status: number, body: unknown) =>
    ({ ok: status < 300, status, text: async () => (body == null ? "" : JSON.stringify(body)), json: async () => body }) as Response;
  const canales = opts.canales ?? [general];
  let siguienteId = 500;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = (init.method ?? "GET").toUpperCase();
      const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
      llamadas.push({ url: String(url), method, body });
      const u = String(url);
      if (u.includes("chat/mesa-clientes")) return responder(200, { canalId: 9, lleva: true, hilos: [] });
      if (u.includes("chat/asistente/estado")) return opts.estado ? responder(200, { ...estadoAsistente, ...opts.estado }) : responder(200, null);
      if (u.includes("chat/asistente/conversacion")) return responder(200, { mensajes: [], hayMas: false });
      if (method === "POST" && /chat\/asistente$/.test(u)) {
        return responder(201, { intencion: "ayuda", fuente: "codigo", texto: "Respuesta del asistente.", sugerencias: [], accion: null, ...opts.respuestaAsistente });
      }
      if (method === "POST" && /chat\/channels$/.test(u)) {
        const r = opts.crearCanal ?? { status: 201, body: { id: 2, kind: "PUBLIC", name: "obra" } };
        return responder(r.status, r.body);
      }
      const publicar = method === "POST" ? u.match(/chat\/channels\/(\d+)\/messages$/) : null;
      if (publicar) {
        return responder(201, {
          id: siguienteId++,
          channelId: Number(publicar[1]),
          authorId: 5,
          parentId: null,
          kind: "TEXT",
          body: (body as { body: string }).body,
          createdAt: new Date().toISOString(),
          author: { id: 5, nombre: "Adam Pozos", email: "adam@nexara.mx" },
          replyCount: 0,
          reactions: [],
        });
      }
      if (/chat\/channels(\?|$)/.test(u)) return responder(200, canales);
      const lista = u.match(/chat\/channels\/(\d+)\/messages/);
      if (lista) return responder(200, { messages: lista[1] === "1" ? mensajes : [], hasMore: false });
      if (/chat\/channels\/\d+\/pins/.test(u)) return responder(200, { messages: [] });
      const uno = u.match(/chat\/channels\/(\d+)$/);
      if (uno) return responder(200, uno[1] === "1" ? detalle : { ...operaciones, members: detalle.members });
      if (u.includes("chat/mentions")) return responder(200, []);
      return responder(200, null);
    }),
  );
  return llamadas;
}

/** «Crear canal» vive en el menú del lápiz de la lista («Nuevo mensaje»). */
function abrirCrearCanal() {
  fireEvent.click(screen.getByRole("button", { name: "Nuevo mensaje" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Crear canal" }));
}

beforeEach(() => {
  localStorage.clear();
  // El chat deja el canal abierto en la dirección; cada prueba empieza sin él.
  window.history.replaceState(null, "", "/erp/chat");
  Element.prototype.scrollTo = function scrollTo() {};
  Element.prototype.scrollIntoView = function scrollIntoView() {};
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WorkspaceChat · armado por piezas", () => {
  it("abre el canal con cabecera, pestañas, mensajes con formato y el redactor", async () => {
    simularApi();
    render(<WorkspaceChat token="tkn" currentUserId={5} currentUserName="Adam Pozos" />);

    expect(await screen.findByRole("heading", { level: 2, name: "general" })).toBeInTheDocument();
    expect(await screen.findByText("Buenos días")).toBeInTheDocument();
    expect(screen.getByText("revisar cámaras").closest("ul")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Tema: Avisos del equipo. Editar tema" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fijados" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("textbox", { name: "Mensaje a #general" })).toBeInTheDocument();
    // La barra de formato se abre desde «Formato del texto».
    expect(screen.queryByRole("toolbar", { name: "Formato del mensaje" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Formato del texto" }));
    expect(screen.getByRole("toolbar", { name: "Formato del mensaje" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fijados" }));
    expect(await screen.findByText(/Aún no hay mensajes fijados/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fijados" })).toHaveAttribute("aria-pressed", "true");
  });

  it("«Crear canal» manda nombre, tema, descripción y privacidad", async () => {
    const llamadas = simularApi();
    render(<WorkspaceChat token="tkn" currentUserId={5} />);
    await screen.findByRole("heading", { level: 2, name: "general" });

    abrirCrearCanal();
    const dialogo = screen.getByRole("dialog", { name: "Crear canal" });
    fireEvent.change(within(dialogo).getByLabelText("Nombre del canal"), { target: { value: "obra" } });
    fireEvent.change(within(dialogo).getByLabelText(/^Tema/), { target: { value: "Avance diario" } });
    fireEvent.change(within(dialogo).getByLabelText(/^Descripción/), { target: { value: "Fotos y pendientes" } });
    fireEvent.click(within(dialogo).getByRole("checkbox"));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Crear canal" }));

    await waitFor(() => {
      const alta = llamadas.find((l) => l.method === "POST" && /chat\/channels$/.test(l.url));
      expect(alta?.body).toEqual({ name: "obra", kind: "PRIVATE", topic: "Avance diario", description: "Fotos y pendientes" });
    });
  });

  it("si la API rechaza el canal, el error se ve dentro del modal", async () => {
    simularApi({ crearCanal: { status: 409, body: { message: "Ya existe un canal con ese nombre" } } });
    render(<WorkspaceChat token="tkn" currentUserId={5} />);
    await screen.findByRole("heading", { level: 2, name: "general" });

    abrirCrearCanal();
    const dialogo = screen.getByRole("dialog", { name: "Crear canal" });
    fireEvent.change(within(dialogo).getByLabelText("Nombre del canal"), { target: { value: "general" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Crear canal" }));

    expect(await within(dialogo).findByRole("alert")).toHaveTextContent(/Ya existe un canal/);
  });
});

describe("WorkspaceChat · mesa de clientes", () => {
  it("el canal de prospectos abre la mesa de clientes (un hilo por prospecto), no el hilo de un canal", async () => {
    const llamadas = simularApi({
      canales: [
        { ...general, lastMessageAt: ahora, lastMessagePreview: "Buenos días" },
        { id: 9, kind: "PRIVATE", slug: "mesa-clientes", name: "Prospectos", memberCount: 2, lastMessageAt: ahora, lastMessagePreview: "Mensaje en «Prospecto 3»" },
      ],
    });
    render(<WorkspaceChat token="tkn" currentUserId={5} currentUserName="Adam Pozos" />);
    fireEvent.click(await screen.findByRole("button", { name: /^Canal Prospectos/ }));

    expect(await screen.findByRole("navigation", { name: "Prospectos" })).toBeInTheDocument();
    expect(await screen.findByText("Aún no hay prospectos")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /^Mensaje a/ })).not.toBeInTheDocument();
    expect(llamadas.some((l) => /chat\/mesa-clientes$/.test(l.url))).toBe(true);
  });
});

describe("WorkspaceChat · Asistente NEXARA", () => {
  const preguntas = (llamadas: Llamada[]) => llamadas.filter((l) => l.method === "POST" && /chat\/asistente$/.test(l.url));
  const publicados = (llamadas: Llamada[]) => llamadas.filter((l) => l.method === "POST" && /chat\/channels\/\d+\/messages$/.test(l.url));

  async function abrirOperaciones() {
    fireEvent.click(await screen.findByRole("button", { name: /^Canal operaciones/ }));
    await screen.findByRole("heading", { level: 2, name: "operaciones" });
    return screen.getByRole("textbox", { name: "Mensaje a #operaciones" });
  }

  function escribirYEnviar(caja: HTMLElement, texto: string) {
    fireEvent.change(caja, { target: { value: texto } });
    fireEvent.keyDown(caja, { key: "Enter" });
  }

  it("con el chat privado encendido, su fila abre la conversación privada y elegir un canal la cierra", async () => {
    // Con actividad de hoy, #general sigue a la vista en «Recientes» aunque deje de ser la conversación abierta.
    const llamadas = simularApi({ estado: {}, canales: [{ ...general, lastMessageAt: ahora, lastMessagePreview: "Buenos días" }] });
    render(<WorkspaceChat token="tkn" currentUserId={5} currentUserName="Adam Pozos" />);
    await screen.findByRole("heading", { level: 2, name: "general" });

    fireEvent.click(await screen.findByRole("button", { name: /^Asistente NEXARA/ }));

    expect(await screen.findByRole("heading", { level: 2, name: /Asistente NEXARA/ })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Pregunta para el Asistente NEXARA" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Mensaje a #general" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Asistente NEXARA/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: /^Canal general/ })).not.toHaveAttribute("aria-current");
    await waitFor(() => expect(llamadas.some((l) => l.url.includes("chat/asistente/conversacion"))).toBe(true));
    expect(window.location.search).toContain("asistente=1");

    fireEvent.click(screen.getByRole("button", { name: /^Canal general/ }));
    expect(await screen.findByRole("textbox", { name: "Mensaje a #general" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Pregunta para el Asistente NEXARA" })).not.toBeInTheDocument();
    expect(window.location.search).not.toContain("asistente=1");
  });

  it("con el chat privado apagado no hay fila del asistente", async () => {
    simularApi({ estado: { privado: false } });
    render(<WorkspaceChat token="tkn" currentUserId={5} />);
    await screen.findByRole("heading", { level: 2, name: "general" });
    await screen.findByText("Buenos días");
    expect(screen.queryByRole("button", { name: /^Asistente NEXARA/ })).not.toBeInTheDocument();
  });

  it("en cualquier canal, @asistente publica el mensaje, pregunta por el grupo y la respuesta pública entra a la conversación", async () => {
    const respuestaPublica = {
      id: 900,
      channelId: 3,
      authorId: 0,
      parentId: null,
      kind: "TEXT",
      body: "Para pedir viáticos entra a Viáticos › Nueva solicitud.",
      createdAt: new Date().toISOString(),
      author: { id: 0, nombre: "Asistente NEXARA", email: "" },
      replyCount: 0,
      reactions: [],
      asistente: true,
      pedidoPor: { id: 5, nombre: "Adam Pozos" },
    };
    const llamadas = simularApi({
      estado: {},
      canales: [general, operaciones],
      respuestaAsistente: { publicado: true, privado: false, texto: respuestaPublica.body, mensaje: respuestaPublica },
    });
    render(<WorkspaceChat token="tkn" currentUserId={5} currentUserName="Adam Pozos" />);
    const caja = await abrirOperaciones();
    expect(caja).toHaveAttribute("placeholder", expect.stringContaining("@asistente"));

    escribirYEnviar(caja, "@asistente ¿cómo pido viáticos?");

    expect(await screen.findByText("Para pedir viáticos entra a Viáticos › Nueva solicitud.")).toBeInTheDocument();
    expect(screen.getByText("Lo pediste tú · lo ve todo el grupo")).toBeInTheDocument();
    expect(publicados(llamadas)).toHaveLength(1);
    expect(publicados(llamadas)[0].url).toMatch(/chat\/channels\/3\/messages$/);
    expect((publicados(llamadas)[0].body as { body: string }).body).toBe("@asistente ¿cómo pido viáticos?");
    expect(preguntas(llamadas)).toHaveLength(1);
    expect(preguntas(llamadas)[0].body).toEqual({ texto: "@asistente ¿cómo pido viáticos?", channelId: 3, modo: "grupo" });
    // Lo público no se repite en el panel privado.
    expect(screen.queryByRole("region", { name: "Asistente NEXARA" })).not.toBeInTheDocument();
  });

  it("lo personal llega en privado, encima del redactor, con el porqué", async () => {
    const llamadas = simularApi({
      estado: {},
      canales: [general, operaciones],
      respuestaAsistente: { publicado: false, privado: true, aviso: "Te lo contesto en privado: son datos tuyos.", texto: "Tienes 2 actividades para hoy." },
    });
    render(<WorkspaceChat token="tkn" currentUserId={5} currentUserName="Adam Pozos" />);
    const caja = await abrirOperaciones();

    escribirYEnviar(caja, "@asistente ¿qué tengo pendiente?");

    const panel = await screen.findByRole("region", { name: "Asistente NEXARA" });
    expect(await within(panel).findByText("Tienes 2 actividades para hoy.")).toBeInTheDocument();
    expect(within(panel).getByText("Te lo contesto en privado: son datos tuyos.")).toBeInTheDocument();
    expect(publicados(llamadas)).toHaveLength(1);
  });

  it("con los grupos apagados, @asistente es un mensaje como cualquiera", async () => {
    const llamadas = simularApi({ estado: { grupos: false }, canales: [general, operaciones] });
    render(<WorkspaceChat token="tkn" currentUserId={5} currentUserName="Adam Pozos" />);
    const caja = await abrirOperaciones();
    expect(caja).toHaveAttribute("placeholder", "Mensaje a #operaciones");

    escribirYEnviar(caja, "@asistente ¿cómo pido viáticos?");

    await waitFor(() => expect(publicados(llamadas)).toHaveLength(1));
    expect(preguntas(llamadas)).toHaveLength(0);
  });

  it("si el estado no llega (API anterior), #general conserva lo de antes: pregunta sin publicar", async () => {
    const llamadas = simularApi();
    render(<WorkspaceChat token="tkn" currentUserId={5} currentUserName="Adam Pozos" />);
    await screen.findByRole("heading", { level: 2, name: "general" });
    const caja = screen.getByRole("textbox", { name: "Mensaje a #general" });

    escribirYEnviar(caja, "@asistente ¿qué tengo pendiente?");

    const panel = await screen.findByRole("region", { name: "Asistente NEXARA" });
    expect(await within(panel).findByText("Respuesta del asistente.")).toBeInTheDocument();
    expect(publicados(llamadas)).toHaveLength(0);
    expect(preguntas(llamadas)[0].body).toEqual({ texto: "@asistente ¿qué tengo pendiente?", channelId: 1 });
    expect(screen.queryByRole("button", { name: /^Asistente NEXARA/ })).not.toBeInTheDocument();
  });
});
