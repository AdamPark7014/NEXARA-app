import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { esClaveDeNota } from "@/lib/expediente-api";
import { Historial } from "./Historial";

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 5, nombre: "Marco Antonio Rosales", token: "jwt" }, token: "jwt" }),
}));

/** Sábado 28 de noviembre de 2026, 5:00 p.m. en México (UTC-6). */
const AHORA = new Date("2026-11-28T23:00:00.000Z");

type Entrada = Record<string, unknown>;

/** Las seis entradas de la muestra aprobada, tal como las manda la API. */
const ENTRADAS: Entrada[] = [
  {
    id: 106,
    at: "2026-11-28T22:12:00.000Z",
    clase: "cambio",
    origen: "web",
    autor: { id: 8, nombre: "Luis García" },
    titulo: "cambió la entrega",
    campos: [{ campo: "fechaMaxima", etiqueta: "Entrega", antes: "sáb 28 nov, 6:00 p.m.", despues: "lun 30 nov, 6:00 p.m." }],
    nota: null,
    motor: null,
  },
  {
    id: 105,
    at: "2026-11-28T16:07:00.000Z",
    clase: "cambio",
    origen: "app",
    autor: { id: 5, nombre: "Marco Antonio Rosales" },
    titulo: "la empezó",
    campos: [{ campo: "estatus", etiqueta: "Estado", antes: "Asignada", despues: "En proceso" }],
    nota: null,
    motor: null,
  },
  {
    id: 104,
    at: "2026-11-28T15:40:00.000Z",
    clase: "comentario",
    origen: "app",
    autor: { id: 5, nombre: "Marco Antonio Rosales" },
    titulo: "comentó",
    campos: [],
    nota: "Faltan 6 de las 14 cámaras.",
    motor: null,
  },
  {
    id: 103,
    at: "2026-11-27T14:31:00.000Z",
    clase: "cambio",
    origen: "regla",
    autor: null,
    titulo: "la reasignó sola",
    campos: [{ campo: "responsableId", etiqueta: "La lleva", antes: "Rubén Ortega", despues: "Marco Antonio Rosales" }],
    nota: "El responsable anterior se dio de baja.",
    motor: "R7",
  },
  {
    id: 102,
    at: "2026-11-27T14:02:00.000Z",
    clase: "cambio",
    origen: "web",
    autor: { id: 8, nombre: "Luis García" },
    titulo: "cambió dos datos",
    campos: [
      { campo: "tiempoEstimadoMin", etiqueta: "Tiempo", antes: "5 h", despues: "7 h" },
      { campo: "complejidad", etiqueta: "Complejidad", antes: "Media", despues: "Alta" },
    ],
    nota: null,
    motor: null,
  },
  {
    id: 101,
    at: "2026-11-26T23:48:00.000Z",
    clase: "alta",
    origen: "web",
    autor: { id: 8, nombre: "Luis García" },
    titulo: "la creó",
    campos: [],
    nota: "Salió de «Programar actividades del proyecto», día 3 de 5.",
    motor: null,
  },
];

const NOTA_CREADA = {
  id: 1001,
  at: "2026-11-28T23:00:00.000Z",
  clase: "comentario",
  origen: "web",
  autor: { id: 5, nombre: "Marco Antonio Rosales" },
  titulo: "comentó",
  campos: [],
  nota: "Llegan el lunes.",
  motor: null,
};

function historial(entradas: Entrada[] = ENTRADAS, puedeComentar = true, tipo = "Activity", registroId = 5) {
  return { tipo, registroId, puedeComentar, entradas };
}

function json(cuerpo: unknown, estado = 200): Response {
  return new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json" },
  });
}

type Llamada = { url: string; metodo: string; cuerpo: unknown; /** La cabecera `Idempotency-Key` que salió, si salió. */ clave?: string | null };

/**
 * Un servidor de mentira: responde según el método y deja anotado todo lo que le pidieron.
 * `post` recibe el número de la nota que llega (1, 2, 3…) para poder fallar la primera y aceptar la segunda.
 */
function instalarApi(respuestas: { get?: () => Response | Promise<Response>; post?: (n: number) => Response | Promise<Response> }) {
  const llamadas: Llamada[] = [];
  let notas = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const metodo = init.method ?? "GET";
      llamadas.push({
        url: String(url),
        metodo,
        cuerpo: init.body ? JSON.parse(String(init.body)) : undefined,
        clave: new Headers(init.headers).get("Idempotency-Key"),
      });
      return metodo === "POST" ? (respuestas.post ?? (() => json(NOTA_CREADA, 201)))(++notas) : (respuestas.get ?? (() => json(historial())))();
    }),
  );
  return llamadas;
}

/** Lo que mandó cada POST de nota, en orden. */
const notasEnviadas = (llamadas: Llamada[]) => llamadas.filter((l) => l.metodo === "POST");

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function pintar(props: Partial<React.ComponentProps<typeof Historial>> = {}) {
  render(<Historial tipo="Activity" registroId={5} {...props} />);
  return screen.findByRole("heading", { level: 3, name: /sábado 28 de noviembre/ });
}

describe("Historial · la lista", () => {
  it("agrupa por día de México con «Hoy», «Ayer» y la fecha larga, y cuenta los movimientos", async () => {
    const llamadas = instalarApi({});
    await pintar();

    expect(llamadas[0]).toMatchObject({ metodo: "GET" });
    expect(llamadas[0]!.url).toContain("/api/expediente/Activity/5?limite=100");

    expect(screen.getByRole("heading", { level: 2, name: "Historial" })).toBeInTheDocument();
    expect(screen.getByText("6 movimientos")).toBeInTheDocument();

    const dias = screen.getAllByRole("heading", { level: 3 }).map((d) => d.textContent);
    expect(dias).toEqual(["Hoy, sábado 28 de noviembre", "Ayer, viernes 27 de noviembre", "Jueves 26 de noviembre"]);

    const hoy = within(screen.getByRole("list", { name: "Hoy, sábado 28 de noviembre" })).getAllByRole("listitem");
    expect(hoy).toHaveLength(3);
    expect(hoy[0]).toHaveTextContent("Luis García cambió la entrega");
    expect(within(hoy[0]!).getByText("4:12 p.m.")).toBeInTheDocument();
    expect(hoy[1]).toHaveTextContent("Marco Antonio Rosales la empezó");
    expect(within(hoy[1]!).getByText("10:07 a.m.")).toBeInTheDocument();

    expect(within(screen.getByRole("list", { name: "Ayer, viernes 27 de noviembre" })).getAllByRole("listitem")).toHaveLength(2);
    const jueves = within(screen.getByRole("list", { name: "Jueves 26 de noviembre" })).getAllByRole("listitem");
    expect(jueves).toHaveLength(1);
    expect(jueves[0]).toHaveTextContent("Luis García la creó");
    expect(within(jueves[0]!).getByText("5:48 p.m.")).toBeInTheDocument();
  });

  it("con un solo movimiento dice «1 movimiento»", async () => {
    instalarApi({ get: () => json(historial([ENTRADAS[5]!])) });
    render(<Historial tipo="Activity" registroId={5} />);
    expect(await screen.findByText("1 movimiento")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Jueves 26 de noviembre" })).toBeInTheDocument();
  });

  it("pinta el antes y el después de cada dato, con su etiqueta, y no depende del tachado para entenderse", async () => {
    instalarApi({});
    await pintar();

    const [entrega] = within(screen.getByRole("list", { name: "Hoy, sábado 28 de noviembre" })).getAllByRole("listitem");
    expect(within(entrega!).getByText("Entrega")).toBeInTheDocument();
    const antes = within(entrega!).getByText("sáb 28 nov, 6:00 p.m.");
    const despues = within(entrega!).getByText("lun 30 nov, 6:00 p.m.");
    // Quien no ve el tachado igual oye cuál es cuál.
    expect(antes).toHaveTextContent("Antes: sáb 28 nov, 6:00 p.m.");
    expect(despues).toHaveTextContent("Después: lun 30 nov, 6:00 p.m.");
    expect(within(entrega!).getByText("→")).toHaveAttribute("aria-hidden", "true");

    // Varios datos en una entrada: uno debajo del otro, cada uno con su etiqueta.
    const [reasigno, dosDatos] = within(screen.getByRole("list", { name: "Ayer, viernes 27 de noviembre" })).getAllByRole("listitem");
    expect(dosDatos).toHaveTextContent("Luis García cambió dos datos");
    for (const [etiqueta, a, d] of [
      ["Tiempo", "5 h", "7 h"],
      ["Complejidad", "Media", "Alta"],
    ] as const) {
      expect(within(dosDatos!).getByText(etiqueta)).toBeInTheDocument();
      expect(within(dosDatos!).getByText(a)).toHaveTextContent(`Antes: ${a}`);
      expect(within(dosDatos!).getByText(d)).toHaveTextContent(`Después: ${d}`);
    }
    expect(within(reasigno!).getByText("Rubén Ortega")).toBeInTheDocument();
  });

  it("un dato sin valor antes o después dice «Sin dato» y no se tacha", async () => {
    instalarApi({
      get: () =>
        json(
          historial([
            { ...ENTRADAS[0], campos: [{ campo: "notas", etiqueta: "Notas", antes: null, despues: "Llevar escalera" }] },
          ]),
        ),
    });
    await pintar();
    const sinDato = screen.getByText("Sin dato");
    expect(sinDato).toHaveAttribute("data-vacio", "true");
    expect(sinDato).toHaveTextContent("Antes: Sin dato");
    expect(screen.getByText("Llevar escalera")).toBeInTheDocument();
  });

  it("lo que hace Nexara sola lleva su sello «N», su regla y la explicación en una línea de origen", async () => {
    instalarApi({});
    await pintar();
    const [reasigno] = within(screen.getByRole("list", { name: "Ayer, viernes 27 de noviembre" })).getAllByRole("listitem");
    expect(reasigno).toHaveTextContent("Nexara la reasignó sola");
    expect(within(reasigno!).getByText("N")).toBeInTheDocument();
    expect(within(reasigno!).getByText("Regla R7. El responsable anterior se dio de baja.")).toBeInTheDocument();
    expect(reasigno).toHaveAttribute("data-clase", "sistema");
  });

  it("el comentario va en su caja y la nota de una alta, en una frase suelta", async () => {
    instalarApi({});
    await pintar();
    const [, , comentario] = within(screen.getByRole("list", { name: "Hoy, sábado 28 de noviembre" })).getAllByRole("listitem");
    expect(comentario).toHaveTextContent("Marco Antonio Rosales comentó");
    expect(within(comentario!).getByText("Faltan 6 de las 14 cámaras.")).toBeInTheDocument();
    expect(comentario).toHaveAttribute("data-clase", "comentario");
    expect(screen.getByText("Salió de «Programar actividades del proyecto», día 3 de 5.")).toBeInTheDocument();
  });

  it("en un tipo que no se puede deshacer (cotización) no pinta «Deshacer»", async () => {
    instalarApi({ get: () => json(historial(ENTRADAS, true, "Cotizacion")) });
    await pintar({ tipo: "Cotizacion" });
    expect(screen.queryByRole("button", { name: /deshacer/i })).not.toBeInTheDocument();
  });
});

describe("Historial · deshacer un cambio", () => {
  const botones = () => screen.queryAllByRole("button", { name: /^Deshacer el cambio de/ });

  it("solo los cambios de datos hechos por una persona llevan «Deshacer» (no notas, altas ni lo que hizo Nexara)", async () => {
    instalarApi({});
    await pintar();
    expect(botones().map((b) => b.getAttribute("aria-label"))).toEqual([
      "Deshacer el cambio de Luis García de las 4:12 p.m.",
      "Deshacer el cambio de Marco Antonio Rosales de las 10:07 a.m.",
      "Deshacer el cambio de Luis García de las 8:02 a.m.",
    ]);
  });

  it("pregunta antes, enseña qué vuelve a como estaba y, al confirmar, pide la ruta y vuelve a leer la lista", async () => {
    const llamadas = instalarApi({ post: () => json({ ok: true, entradaId: 106, yaDeshecha: false, deshechaPorId: 107, campos: ["fechaMaxima"], como: "superior" }) });
    const usuario = userEvent.setup();
    await pintar();
    await usuario.click(botones()[0]!);
    const dialogo = await screen.findByRole("alertdialog", { name: "¿Deshacer este cambio de Luis García?" });
    expect(within(dialogo).getByText(/antes de las 4:12 p\.m\./)).toBeInTheDocument();
    expect(within(dialogo).getByText("Entrega")).toBeInTheDocument();
    // Lo de hoy sale tachado y lo de antes es lo que queda.
    expect(within(dialogo).getByText("lun 30 nov, 6:00 p.m.").className).toMatch(/antes/);
    expect(within(dialogo).getByText("sáb 28 nov, 6:00 p.m.").className).toMatch(/despues/);
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(0);
    await usuario.click(within(dialogo).getByRole("button", { name: "Deshacer cambio" }));
    await waitFor(() => expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(1));
    expect(llamadas.find((l) => l.metodo === "POST")!.url).toMatch(/expediente\/Activity\/5\/entradas\/106\/deshacer$/);
    await waitFor(() => expect(llamadas.filter((l) => l.metodo === "GET")).toHaveLength(2));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("«Cancelar» no manda nada", async () => {
    const llamadas = instalarApi({});
    const usuario = userEvent.setup();
    await pintar();
    await usuario.click(botones()[1]!);
    await usuario.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(0);
  });

  it("en prueba (observar) enseña el mensaje de la API junto a la entrada, sin cambiar nada", async () => {
    instalarApi({ post: () => json({ message: "Deshacer desde el historial está en prueba: todavía no cambia nada.", code: "DESHACER_EN_OBSERVAR" }, 409) });
    const usuario = userEvent.setup();
    await pintar();
    await usuario.click(botones()[0]!);
    await usuario.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deshacer cambio" }));
    expect(await screen.findByText("Deshacer desde el historial está en prueba: todavía no cambia nada.")).toBeInTheDocument();
  });

  it("si alguien lo cambió después, lo dice con las palabras de la API", async () => {
    instalarApi({ post: () => json({ message: "Luis García lo cambió después; para no pisar su cambio, ya no se puede deshacer desde aquí.", code: "YA_CAMBIO_DESPUES" }, 409) });
    const usuario = userEvent.setup();
    await pintar();
    await usuario.click(botones()[2]!);
    await usuario.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deshacer cambio" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ya no se puede deshacer desde aquí");
  });

  it("con el interruptor apagado (404) esconde todos los botones", async () => {
    instalarApi({ post: () => json({ message: "Deshacer desde el historial todavía no está disponible." }, 404) });
    const usuario = userEvent.setup();
    await pintar();
    await usuario.click(botones()[0]!);
    await usuario.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deshacer cambio" }));
    await waitFor(() => expect(botones()).toHaveLength(0));
  });

  it("una entrada ya deshecha dice quién la deshizo y ya no ofrece el botón", async () => {
    const deshizo = {
      id: 107,
      at: "2026-11-28T22:40:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 3, nombre: "Adam Pozo" },
      titulo: "deshizo un cambio",
      campos: [{ campo: "fechaMaxima", etiqueta: "Entrega", antes: "lun 30 nov, 6:00 p.m.", despues: "sáb 28 nov, 6:00 p.m." }],
      nota: null,
      motor: null,
      deshaceId: 106,
    };
    const lista = [deshizo, { ...ENTRADAS[0]!, deshechaPorId: 107 }, ...ENTRADAS.slice(1)];
    instalarApi({ get: () => json(historial(lista)) });
    await pintar();
    expect(screen.getByText("Deshecho por Adam Pozo a las 4:40 p.m.")).toBeInTheDocument();
    expect(botones().map((b) => b.getAttribute("aria-label"))).not.toContain("Deshacer el cambio de Luis García de las 4:12 p.m.");
  });
});

describe("Historial · filtros", () => {
  it("filtra por Cambios, Comentarios y Sistema, y «Todo» lo devuelve", async () => {
    instalarApi({});
    const user = userEvent.setup();
    await pintar();

    const todo = screen.getByRole("button", { name: "Todo" });
    expect(screen.getByRole("group", { name: "Qué mostrar" })).toBeInTheDocument();
    expect(todo).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("listitem")).toHaveLength(6);

    await user.click(screen.getByRole("button", { name: "Comentarios" }));
    expect(screen.getByRole("button", { name: "Comentarios" })).toHaveAttribute("aria-pressed", "true");
    expect(todo).toHaveAttribute("aria-pressed", "false");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Faltan 6 de las 14 cámaras.")).toBeInTheDocument();
    expect(screen.getByText("1 de 6 movimientos")).toBeInTheDocument();
    // Solo queda el día que todavía tiene algo.
    expect(screen.getAllByRole("heading", { level: 3 }).map((d) => d.textContent)).toEqual(["Hoy, sábado 28 de noviembre"]);

    await user.click(screen.getByRole("button", { name: "Sistema" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Regla R7. El responsable anterior se dio de baja.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cambios" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.queryByText("Faltan 6 de las 14 cámaras.")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Todo" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(screen.getByText("6 movimientos")).toBeInTheDocument();
  });

  it("un filtro sin resultados lo explica y ofrece volver a «Todo»", async () => {
    instalarApi({ get: () => json(historial([ENTRADAS[0]!])) });
    const user = userEvent.setup();
    await pintar();
    await user.click(screen.getByRole("button", { name: "Comentarios" }));
    expect(screen.getByText("Sin comentarios")).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Ver todo" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("en teléfono los comentarios se llaman «Notas»", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      instalarApi({});
      await pintar();
      expect(screen.getByRole("button", { name: "Notas" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Comentarios" })).not.toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });
});

describe("Historial · agregar una nota", () => {
  it("manda la nota por POST y aparece arriba, en «Hoy», sin recargar", async () => {
    const llamadas = instalarApi({});
    const user = userEvent.setup();
    await pintar();

    const campo = screen.getByRole("textbox", { name: /Nota para el historial/ });
    await user.type(campo, "  Llegan el lunes.  ");
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    const hoy = within(screen.getByRole("list", { name: "Hoy, sábado 28 de noviembre" }));
    await waitFor(() => expect(hoy.getAllByRole("listitem")).toHaveLength(4));
    const primera = hoy.getAllByRole("listitem")[0]!;
    expect(primera).toHaveTextContent("Marco Antonio Rosales comentó");
    expect(within(primera).getByText("Llegan el lunes.")).toBeInTheDocument();
    expect(within(primera).getByText("5:00 p.m.")).toBeInTheDocument();

    const posts = llamadas.filter((l) => l.metodo === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toContain("/api/expediente/Activity/5/notas");
    expect(posts[0]!.cuerpo).toEqual({ nota: "Llegan el lunes." });
    // No se volvió a pedir la lista.
    expect(llamadas.filter((l) => l.metodo === "GET")).toHaveLength(1);

    expect(screen.getByText("7 movimientos")).toBeInTheDocument();
    expect(campo).toHaveValue("");
    expect(screen.getByText("Nota agregada. La ves arriba, en el día de hoy.")).toBeInTheDocument();
  });

  it("con Enter también se agrega, y si el filtro la esconde se vuelve a «Todo»", async () => {
    instalarApi({});
    const user = userEvent.setup();
    await pintar();
    await user.click(screen.getByRole("button", { name: "Cambios" }));
    await user.type(screen.getByRole("textbox", { name: /Nota para el historial/ }), "Llegan el lunes.{Enter}");
    expect(await screen.findByText("Llegan el lunes.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Todo" })).toHaveAttribute("aria-pressed", "true");
  });

  it("una nota vacía no se manda y avisa bajo el campo", async () => {
    const llamadas = instalarApi({});
    const user = userEvent.setup();
    await pintar();
    await user.type(screen.getByRole("textbox", { name: /Nota para el historial/ }), "   ");
    await user.click(screen.getByRole("button", { name: "Agregar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Escribe la nota antes de agregarla.");
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(0);
  });

  it("si falla, el error sale bajo el campo y lo escrito se conserva", async () => {
    instalarApi({ post: () => json({ message: "ThrottlerException: Too Many Requests" }, 429) });
    const user = userEvent.setup();
    await pintar();
    const campo = screen.getByRole("textbox", { name: /Nota para el historial/ });
    await user.type(campo, "Llegan el lunes.");
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Agregaste muchas notas seguidas. Espera un minuto y vuelve a intentarlo.");
    expect(campo).toHaveValue("Llegan el lunes.");
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it("un 403 al agregar deja el campo apagado y explica por qué", async () => {
    instalarApi({ post: () => json({ message: "Forbidden" }, 403) });
    const user = userEvent.setup();
    await pintar();
    await user.type(screen.getByRole("textbox", { name: /Nota para el historial/ }), "Hola");
    await user.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: /Nota para el historial/ })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Agregar" })).toBeDisabled();
  });

  it("sin permiso para comentar, el campo y el botón están apagados y se explica por qué", async () => {
    instalarApi({ get: () => json(historial(ENTRADAS, false)) });
    await pintar();
    const campo = screen.getByRole("textbox", { name: /Nota para el historial/ });
    expect(campo).toBeDisabled();
    expect(screen.getByRole("button", { name: "Agregar" })).toBeDisabled();
    expect(screen.getByText("No tienes permiso para agregar notas en este historial.")).toBeInTheDocument();
    expect(campo).toHaveAccessibleDescription("No tienes permiso para agregar notas en este historial.");
  });

  it("un doble toque manda una sola nota", async () => {
    let soltar: (r: Response) => void = () => undefined;
    const llamadas = instalarApi({ post: () => new Promise<Response>((r) => (soltar = r)) });
    const user = userEvent.setup();
    await pintar();
    await user.type(screen.getByRole("textbox", { name: /Nota para el historial/ }), "Llegan el lunes.{Enter}{Enter}");
    await user.click(screen.getByRole("button", { name: "Agregar" }));
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(1);
    soltar(json(NOTA_CREADA, 201));
    expect(await screen.findByText("Llegan el lunes.")).toBeInTheDocument();
  });

  it("si la API guardó pero no devolvió la entrada, vuelve a pedir la lista en vez de reenviar", async () => {
    let lecturas = 0;
    const llamadas = instalarApi({
      get: () => json(++lecturas === 1 ? historial() : historial([{ ...NOTA_CREADA }, ...ENTRADAS])),
      post: () => json("", 201),
    });
    const user = userEvent.setup();
    await pintar();
    await user.type(screen.getByRole("textbox", { name: /Nota para el historial/ }), "Llegan el lunes.{Enter}");
    expect(await screen.findByText("Llegan el lunes.")).toBeInTheDocument();
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(1);
    expect(llamadas.filter((l) => l.metodo === "GET")).toHaveLength(2);
  });
});

describe("Historial · una clave por intento de nota (Idempotency-Key)", () => {
  const campoNota = () => screen.getByRole("textbox", { name: /Nota para el historial/ });
  const botonAgregar = () => screen.getByRole("button", { name: "Agregar" });
  const MENSAJE_SERVIDOR = "El servidor tuvo un problema. Vuelve a intentarlo en un momento.";

  it("cada nota sale con su Idempotency-Key (un UUID) y las lecturas no llevan ninguna", async () => {
    const llamadas = instalarApi({});
    const user = userEvent.setup();
    await pintar();
    await user.type(campoNota(), "Llegan el lunes.{Enter}");
    expect(await screen.findByText("Llegan el lunes.")).toBeInTheDocument();

    const [nota, ...otras] = notasEnviadas(llamadas);
    expect(otras).toHaveLength(0);
    expect(nota!.clave).toMatch(UUID_V4);
    expect(nota!.cuerpo).toEqual({ nota: "Llegan el lunes." });
    expect(llamadas.filter((l) => l.metodo === "GET").map((l) => l.clave)).toEqual([null]);
  });

  it("tras un corte de red, volver a pulsar «Agregar» con el mismo texto manda la MISMA clave", async () => {
    const llamadas = instalarApi({ post: (n) => (n === 1 ? Promise.reject(new TypeError("Failed to fetch")) : json(NOTA_CREADA, 201)) });
    const user = userEvent.setup();
    await pintar();
    await user.type(campoNota(), "Llegan el lunes.");
    await user.click(botonAgregar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo conectar con el servidor. Revisa tu internet y vuelve a intentarlo.");
    expect(campoNota()).toHaveValue("Llegan el lunes.");

    await user.click(botonAgregar());
    expect(await screen.findByText("Llegan el lunes.")).toBeInTheDocument();
    const claves = notasEnviadas(llamadas).map((l) => l.clave);
    expect(claves).toHaveLength(2);
    expect(claves[0]).toMatch(UUID_V4);
    expect(claves[1]).toBe(claves[0]);
  });

  it("un error del servidor también se reintenta con la misma clave, tantas veces como haga falta", async () => {
    const llamadas = instalarApi({ post: (n) => (n < 3 ? json({ message: "Bad gateway" }, 502) : json(NOTA_CREADA, 201)) });
    const user = userEvent.setup();
    await pintar();
    await user.type(campoNota(), "Llegan el lunes.");
    await user.click(botonAgregar());
    expect(await screen.findByRole("alert")).toHaveTextContent(MENSAJE_SERVIDOR);
    await user.click(botonAgregar());
    await waitFor(() => expect(notasEnviadas(llamadas)).toHaveLength(2));
    expect(await screen.findByRole("alert")).toHaveTextContent(MENSAJE_SERVIDOR);
    await user.click(botonAgregar());
    expect(await screen.findByText("Llegan el lunes.")).toBeInTheDocument();

    const claves = notasEnviadas(llamadas).map((l) => l.clave);
    expect(claves).toHaveLength(3);
    expect(new Set(claves).size).toBe(1);
  });

  it("si la persona cambia el texto, la clave es nueva; si solo mueve espacios de los lados, es la misma", async () => {
    const llamadas = instalarApi({ post: (n) => (n < 3 ? json({ message: "Bad gateway" }, 502) : json(NOTA_CREADA, 201)) });
    const user = userEvent.setup();
    await pintar();
    await user.type(campoNota(), "Llegan el lunes.");
    await user.click(botonAgregar());
    expect(await screen.findByRole("alert")).toHaveTextContent(MENSAJE_SERVIDOR);

    // Solo espacios al final: el mismo texto.
    await user.type(campoNota(), "   ");
    await user.click(botonAgregar());
    await waitFor(() => expect(notasEnviadas(llamadas)).toHaveLength(2));
    expect(await screen.findByRole("alert")).toHaveTextContent(MENSAJE_SERVIDOR);

    // Otro texto: otra nota.
    await user.type(campoNota(), " Y el martes.");
    await user.click(botonAgregar());
    expect(await screen.findByText("Llegan el lunes.")).toBeInTheDocument();

    const enviadas = notasEnviadas(llamadas);
    expect(enviadas.map((l) => l.cuerpo)).toEqual([{ nota: "Llegan el lunes." }, { nota: "Llegan el lunes." }, { nota: "Llegan el lunes.    Y el martes." }]);
    const [primera, segunda, tercera] = enviadas.map((l) => l.clave);
    expect(segunda).toBe(primera);
    expect(tercera).toMatch(UUID_V4);
    expect(tercera).not.toBe(primera);
  });

  it("borrar todo y volver a escribir lo mismo es empezar otra nota: clave nueva", async () => {
    const llamadas = instalarApi({ post: (n) => (n === 1 ? json({ message: "Bad gateway" }, 502) : json(NOTA_CREADA, 201)) });
    const user = userEvent.setup();
    await pintar();
    await user.type(campoNota(), "Llegan el lunes.");
    await user.click(botonAgregar());
    expect(await screen.findByRole("alert")).toHaveTextContent(MENSAJE_SERVIDOR);

    await user.clear(campoNota());
    await user.type(campoNota(), "Llegan el lunes.{Enter}");
    expect(await screen.findByText("Llegan el lunes.")).toBeInTheDocument();

    const [primera, segunda] = notasEnviadas(llamadas).map((l) => l.clave);
    expect(primera).toMatch(UUID_V4);
    expect(segunda).toMatch(UUID_V4);
    expect(segunda).not.toBe(primera);
  });

  it("una vez guardada, la nota que sigue lleva clave nueva aunque diga exactamente lo mismo", async () => {
    const llamadas = instalarApi({});
    const user = userEvent.setup();
    await pintar();
    await user.type(campoNota(), "Llegan el lunes.{Enter}");
    expect(await screen.findByText("Nota agregada. La ves arriba, en el día de hoy.")).toBeInTheDocument();

    await user.type(campoNota(), "Llegan el lunes.{Enter}");
    await waitFor(() => expect(notasEnviadas(llamadas)).toHaveLength(2));
    const [primera, segunda] = notasEnviadas(llamadas).map((l) => l.clave);
    expect(primera).toMatch(UUID_V4);
    expect(segunda).toMatch(UUID_V4);
    expect(segunda).not.toBe(primera);
  });

  it("si la API la guardó pero no devolvió la entrada, la nota que sigue también lleva clave nueva", async () => {
    const llamadas = instalarApi({ post: (n) => (n === 1 ? json("", 201) : json(NOTA_CREADA, 201)) });
    const user = userEvent.setup();
    await pintar();
    await user.type(campoNota(), "Llegan el lunes.{Enter}");
    // Se guardó: la lista se pidió otra vez y no se reenvió nada.
    await waitFor(() => expect(llamadas.filter((l) => l.metodo === "GET")).toHaveLength(2));
    expect(notasEnviadas(llamadas)).toHaveLength(1);
    await waitFor(() => expect(campoNota()).toHaveValue(""));

    await user.type(campoNota(), "Llegan el lunes.{Enter}");
    await waitFor(() => expect(notasEnviadas(llamadas)).toHaveLength(2));
    const [primera, segunda] = notasEnviadas(llamadas).map((l) => l.clave);
    expect(segunda).not.toBe(primera);
  });

  it("un doble toque con la nota ya en camino no manda otra, y lo que salió lleva una sola clave", async () => {
    let soltar: (r: Response) => void = () => undefined;
    const llamadas = instalarApi({ post: () => new Promise<Response>((r) => (soltar = r)) });
    const user = userEvent.setup();
    await pintar();
    await user.type(campoNota(), "Llegan el lunes.{Enter}{Enter}");
    await user.click(botonAgregar());
    expect(notasEnviadas(llamadas)).toHaveLength(1);
    expect(notasEnviadas(llamadas)[0]!.clave).toMatch(UUID_V4);
    soltar(json(NOTA_CREADA, 201));
    expect(await screen.findByText("Llegan el lunes.")).toBeInTheDocument();
    expect(notasEnviadas(llamadas)).toHaveLength(1);
  });

  it("otro registro no hereda la clave de la nota que falló en el anterior", async () => {
    const llamadas = instalarApi({ post: (n) => (n === 1 ? json({ message: "Bad gateway" }, 502) : json(NOTA_CREADA, 201)) });
    const user = userEvent.setup();
    const { rerender } = render(<Historial tipo="Activity" registroId={5} />);
    await screen.findByRole("heading", { level: 3, name: /sábado 28 de noviembre/ });
    await user.type(campoNota(), "Hola");
    await user.click(botonAgregar());
    expect(await screen.findByRole("alert")).toHaveTextContent(MENSAJE_SERVIDOR);

    rerender(<Historial tipo="Activity" registroId={6} />);
    await screen.findByRole("textbox", { name: /Nota para el historial/ });
    await user.type(campoNota(), "Hola{Enter}");
    await waitFor(() => expect(notasEnviadas(llamadas)).toHaveLength(2));

    const [primera, segunda] = notasEnviadas(llamadas);
    expect(primera!.url).toContain("/api/expediente/Activity/5/notas");
    expect(segunda!.url).toContain("/api/expediente/Activity/6/notas");
    expect(segunda!.clave).toMatch(UUID_V4);
    expect(segunda!.clave).not.toBe(primera!.clave);
  });

  it("sin crypto.randomUUID (la web abierta por http) la nota se guarda igual y con una clave válida", async () => {
    const llamadas = instalarApi({});
    const user = userEvent.setup();
    await pintar();
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => real.getRandomValues(a) });

    await user.type(campoNota(), "Llegan el lunes.{Enter}");
    expect(await screen.findByText("Nota agregada. La ves arriba, en el día de hoy.")).toBeInTheDocument();
    expect(screen.getByText("Llegan el lunes.")).toBeInTheDocument();
    const [nota] = notasEnviadas(llamadas);
    expect(nota!.clave).toMatch(UUID_V4);
    expect(nota!.cuerpo).toEqual({ nota: "Llegan el lunes." });
  });

  it("sin nada de crypto tampoco falla: sigue mandando una clave válida y distinta en cada nota", async () => {
    const llamadas = instalarApi({});
    const user = userEvent.setup();
    await pintar();
    vi.stubGlobal("crypto", undefined);

    await user.type(campoNota(), "Primera{Enter}");
    expect(await screen.findByText("Nota agregada. La ves arriba, en el día de hoy.")).toBeInTheDocument();
    await user.type(campoNota(), "Segunda{Enter}");
    await waitFor(() => expect(notasEnviadas(llamadas)).toHaveLength(2));

    const [primera, segunda] = notasEnviadas(llamadas).map((l) => l.clave);
    expect(esClaveDeNota(primera)).toBe(true);
    expect(esClaveDeNota(segunda)).toBe(true);
    expect(segunda).not.toBe(primera);
  });

  it("mandar la clave no cambia nada de lo que se ve: mismas piezas, mismos textos y el mismo aviso", async () => {
    instalarApi({});
    const user = userEvent.setup();
    await pintar();
    expect(screen.getByRole("button", { name: "Agregar" })).toBeEnabled();
    expect(campoNota()).toHaveAttribute("placeholder", "Escribe una nota");
    expect(campoNota()).toHaveAttribute("maxlength", "500");
    await user.type(campoNota(), "Llegan el lunes.{Enter}");
    expect(await screen.findByText("Nota agregada. La ves arriba, en el día de hoy.")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    expect(screen.queryByText(/clave|idempotency|uuid/i)).not.toBeInTheDocument();
  });
});

describe("Historial · estados", () => {
  it("mientras llega muestra un esqueleto y lo anuncia", async () => {
    instalarApi({ get: () => new Promise<Response>(() => undefined) });
    render(<Historial tipo="Activity" registroId={5} />);
    expect(screen.getByRole("heading", { level: 2, name: "Historial" })).toBeInTheDocument();
    const cargando = screen.getByRole("status");
    expect(cargando).toHaveAttribute("aria-busy", "true");
    expect(cargando).toHaveTextContent("Cargando el historial…");
    expect(screen.queryByRole("button", { name: "Agregar" })).not.toBeInTheDocument();
  });

  it("sin movimientos explica qué verá la persona, con el género del registro, y deja escribir la primera nota", async () => {
    instalarApi({ get: () => json(historial([], true, "Cotizacion", 7)) });
    render(<Historial tipo="Cotizacion" registroId={7} />);
    expect(await screen.findByText("Sin cambios todavía en esta cotización")).toBeInTheDocument();
    expect(screen.getByText(/Quién la movió, qué dato cambió y cómo estaba antes/)).toBeInTheDocument();
    // El aviso se dice una vez, en el cuerpo: el encabezado no lo repite.
    expect(screen.queryByText("Sin movimientos")).not.toBeInTheDocument();
    // Sin nada que filtrar no hay filtros, pero sí dónde escribir.
    expect(screen.queryByRole("group", { name: "Qué mostrar" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Nota para el historial/ })).toBeEnabled();
  });

  it("para un proyecto o un vehículo el texto cambia de género", async () => {
    instalarApi({ get: () => json(historial([], true, "OperationalProject", 3)) });
    render(<Historial tipo="OperationalProject" registroId={3} />);
    expect(await screen.findByText("Sin cambios todavía en este proyecto")).toBeInTheDocument();
    expect(screen.getByText(/Quién lo movió/)).toBeInTheDocument();
  });

  it("si falla la primera carga ofrece reintentar, y al reintentar pinta la lista", async () => {
    let intentos = 0;
    const llamadas = instalarApi({ get: () => (++intentos === 1 ? json({ message: "Internal server error" }, 500) : json(historial())) });
    const user = userEvent.setup();
    render(<Historial tipo="Activity" registroId={5} />);

    expect(await screen.findByText("No se pudo traer el historial")).toBeInTheDocument();
    expect(screen.getByText("El servidor tuvo un problema. Vuelve a intentarlo en un momento.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("heading", { level: 3, name: /sábado 28 de noviembre/ })).toBeInTheDocument();
    expect(screen.queryByText("No se pudo traer el historial")).not.toBeInTheDocument();
    expect(llamadas.filter((l) => l.metodo === "GET")).toHaveLength(2);
  });

  it("sin conexión lo dice con palabras de siempre", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    render(<Historial tipo="Activity" registroId={5} />);
    expect(await screen.findByText("No se pudo conectar con el servidor. Revisa tu internet y vuelve a intentarlo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("si al actualizar falla, lo que ya se veía sigue ahí y el aviso trae Reintentar", async () => {
    let lecturas = 0;
    instalarApi({
      get: () => (++lecturas === 1 ? json(historial()) : json({ message: "Bad gateway" }, 502)),
      post: () => json("", 201),
    });
    const user = userEvent.setup();
    await pintar();
    await user.type(screen.getByRole("textbox", { name: /Nota para el historial/ }), "Hola{Enter}");

    expect(await screen.findByText("No se pudo traer el historial. Lo que ya habías visto sigue aquí.")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("si el registro no existe o no se puede ver (404) dice que no hay acceso, sin reintentar", async () => {
    instalarApi({ get: () => json({ message: "Not Found" }, 404) });
    render(<Historial tipo="Activity" registroId={5} />);
    expect(await screen.findByText("No puedes ver este historial")).toBeInTheDocument();
    expect(screen.getByText("No encontramos este registro o no tienes permiso para verlo.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("un 403 también es «sin permiso»", async () => {
    instalarApi({ get: () => json({ message: "Forbidden" }, 403) });
    render(<Historial tipo="Viatico" registroId={5} />);
    expect(await screen.findByText("No puedes ver este historial")).toBeInTheDocument();
    expect(screen.getByText("No tienes permiso para ver este historial.")).toBeInTheDocument();
  });

  it("un tipo sin historial (400) lo dice", async () => {
    instalarApi({ get: () => json({ message: "Bad Request" }, 400) });
    render(<Historial tipo="Nada" registroId={5} />);
    expect(await screen.findByText("Este registro no tiene historial")).toBeInTheDocument();
  });

  it("al cambiar de registro pide el nuevo y no deja ver el anterior", async () => {
    const llamadas = instalarApi({
      get: () => json(historial()),
    });
    const { rerender } = render(<Historial tipo="Activity" registroId={5} />);
    await screen.findByRole("heading", { level: 3, name: /sábado 28 de noviembre/ });

    llamadas.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        llamadas.push({ url: String(url), metodo: "GET", cuerpo: undefined });
        return json(historial([], true, "Activity", 6));
      }),
    );
    rerender(<Historial tipo="Activity" registroId={6} />);
    expect(await screen.findByText("Sin cambios todavía en esta actividad")).toBeInTheDocument();
    expect(llamadas[0]!.url).toContain("/api/expediente/Activity/6?limite=100");
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("con cien movimientos avisa que hay más viejos que no se muestran", async () => {
    const cien = Array.from({ length: 100 }, (_, i) => ({ ...ENTRADAS[0], id: 1000 - i }));
    instalarApi({ get: () => json(historial(cien)) });
    await pintar();
    expect(screen.getByText("Se muestran los 100 movimientos más recientes.")).toBeInTheDocument();
  });

  it("un texto larguísimo y las comillas se pintan como texto, no como marcado", async () => {
    const largo = "x".repeat(600);
    instalarApi({
      get: () =>
        json(
          historial([
            { ...ENTRADAS[2], nota: `<b>negrita</b> ${largo}` },
            { ...ENTRADAS[0], id: 9, campos: [{ campo: "titulo", etiqueta: "Título", antes: "A", despues: largo }] },
          ]),
        ),
    });
    await pintar();
    expect(screen.getByText(`<b>negrita</b> ${largo}`)).toBeInTheDocument();
    expect(screen.getByText(largo)).toBeInTheDocument();
    expect(document.querySelector("b")).toBeNull();
  });
});
