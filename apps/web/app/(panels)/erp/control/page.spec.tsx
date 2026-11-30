import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CentroDeControlPage from "./page";

/** El Centro de control: la pantalla que Adam aprobó en muestra, con datos de la API y todos sus estados. */

const usuario = vi.hoisted(() => ({ actual: { id: 1, nombre: "Adam", token: "jwt", isSuperAdmin: true } as Record<string, unknown> | null }));

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: usuario.actual }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: { href: string; children: React.ReactNode }) => <a href={href} {...resto}>{children}</a>,
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const regla = (id: string, extra: Record<string, unknown> = {}) => ({ id, area: "actividades", debe: `La regla ${id} se cumple`, importante: false, arregloSeguro: false, estado: "cumple", rotos: 0, hayMas: false, muestra: [], ...extra });

function resumen(extra: Record<string, unknown> = {}) {
  return {
    generadoAt: "2026-11-30T03:00:00Z",
    hallazgos: {
      ok: true,
      datos: {
        modo: "observar", revisadoAt: "2026-11-29T20:21:00Z", rotas: 2, importantesRotas: 1, sinDato: 0,
        reglas: [
          regla("R12", { area: "asistencia", importante: true, estado: "rota", rotos: 1, debe: "La jornada del día dice lo mismo que sus checadas", muestra: [{ id: 123, ruta: "/erp/asistencias?jornada=123" }] }),
          regla("R8", { estado: "rota", rotos: 1, debe: "Toda actividad abierta trae fecha de entrega" }),
          regla("R3"),
        ],
      },
    },
    reglas: {
      ok: true,
      datos: {
        todasApagadas: false,
        reglas: [
          { clave: "idempotencia_checada", descripcion: "Devuelve la checada ya guardada.", modo: "aprendizaje", dias: 7, desde: "2026-11-29", listoParaDecidir: false, total: { evaluadas: 40, choques: 3, aplicadas: 0 } },
          { clave: "recordatorio_cierre", descripcion: "Aviso único antes de la salida.", modo: "aprendizaje", dias: 5, desde: "2026-11-20", listoParaDecidir: true, total: { evaluadas: 12, choques: 2, aplicadas: 0 } },
        ],
      },
    },
    escalacion: {
      ok: true,
      datos: {
        modo: "observar", calculadoAt: "2026-11-30T02:55:00Z", config: { horasAviso: 8, horasSuperior: 24, jornada: "10:00-18:00" },
        totales: { esperando: 2, nivel1: 1, nivel2: 1, sinAprobador: 0, sinSuperior: 0 },
        fuentes: [{ fuente: "viatico", etiqueta: "Viáticos por autorizar", avisa: true, esperando: 1 }],
        atoradas: [{ fuente: "viatico", id: 9, titulo: "v", ruta: "/erp/finance/viatics?id=9", desde: "x", horasHabiles: 340, nivel: 2, alertas: [] }],
      },
    },
    salud: { ok: true, datos: { ia: { estado: "ok", detalle: "la IA responde" }, "integra-push": { estado: "rojo", detalle: "no llegan eventos de los equipos" } } },
    funciones: {
      ok: true,
      datos: {
        botonRojo: false,
        funciones: [
          { clave: "piloto.escalacion", titulo: "Escalación de aprobaciones", descripcion: "Avisa a quien decide.", deFabrica: "observar", alSubir: "Manda UN aviso por persona.", posicion: "observar", conFila: false, ilegible: false },
          { clave: "piloto.idempotencia", titulo: "Envíos repetidos", descripcion: "Detecta el mismo envío dos veces.", deFabrica: "observar", alSubir: "Responde lo ya guardado.", aviso: "Antes de «Activo»: leer un día hábil de conteos.", posicion: "observar", conFila: false, ilegible: false },
        ],
      },
    },
    pendientes: {
      ok: true,
      datos: [1, 2, 3, 4, 5, 6].map((n) => ({ clave: `p${n}`, titulo: `Decisión ${n}`, detalle: `Detalle de la decisión ${n}.`, nota: "Pide tu sí", desde: "2026-11-29", referencia: null })),
    },
    ...extra,
  };
}

let llamadas: Array<{ url: string; init: RequestInit }> = [];
function servir(get: () => Response, put: () => Response = () => json({ ok: true })) {
  llamadas = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    llamadas.push({ url: String(url), init });
    return (init.method ?? "GET") === "PUT" ? put() : get();
  }));
}

beforeEach(() => { usuario.actual = { id: 1, nombre: "Adam", token: "jwt", isSuperAdmin: true }; });
afterEach(() => vi.unstubAllGlobals());

describe("Centro de control", () => {
  it("contesta las tres preguntas con lo que manda la API", async () => {
    servir(() => json(resumen()));
    render(<CentroDeControlPage />);
    const tira = await screen.findByRole("region", { name: "Las tres preguntas" });
    expect(within(tira).getByText("¿Qué encontró?")).toBeInTheDocument();
    expect(within(tira).getByText("reglas rotas")).toBeInTheDocument();
    expect(within(tira).getByText("1 importante · de 3 reglas")).toBeInTheDocument();
    expect(within(tira).getByText("2 reglas aprendiendo, 1 lista para decidir")).toBeInTheDocument();
    expect(within(tira).getByText(/1 atorada en aprobaciones · la más vieja, 340 h de jornada/)).toBeInTheDocument();
    expect(llamadas[0]!.url).toMatch(/control\/resumen$/);
  });

  it("enseña lo roto, lo importante primero, con su enlace, y deja filtrar", async () => {
    servir(() => json(resumen()));
    render(<CentroDeControlPage />);
    const tarjeta = await screen.findByRole("region", { name: "Lo que está mal en los datos" });
    const filas = within(tarjeta).getAllByRole("row").slice(1);
    expect(filas).toHaveLength(2);
    expect(within(filas[0]!).getByText("La jornada del día dice lo mismo que sus checadas")).toBeInTheDocument();
    expect(within(filas[0]!).getByText("Importante")).toBeInTheDocument();
    expect(within(filas[0]!).getByRole("link", { name: /Abrir el primer registro de Regla 12/ })).toHaveAttribute("href", "/erp/asistencias?jornada=123");
    await userEvent.click(within(tarjeta).getByRole("button", { name: /Importantes/ }));
    expect(within(tarjeta).getAllByRole("row").slice(1)).toHaveLength(1);
  });

  it("el reloj de jornada dice cuánto lleva lo atorado y que hoy no avisa a nadie", async () => {
    servir(() => json(resumen()));
    render(<CentroDeControlPage />);
    const tarjeta = await screen.findByRole("region", { name: "Espera tu decisión" });
    expect(within(tarjeta).getByText("Un viático espera respuesta")).toBeInTheDocument();
    expect(within(tarjeta).getByText("Lleva 340 h de jornada")).toBeInTheDocument();
    expect(within(tarjeta).getByText(/Hoy no avisa a nadie/)).toBeInTheDocument();
    expect(within(tarjeta).getByRole("img", { name: /Un viático espera respuesta: 340 horas de jornada esperando/ })).toBeInTheDocument();
    // «Pide tu sí» enseña cuatro y deja ver el resto.
    expect(within(tarjeta).getByText("Decisión 4")).toBeInTheDocument();
    expect(within(tarjeta).queryByText("Decisión 5")).not.toBeInTheDocument();
    await userEvent.click(within(tarjeta).getByRole("button", { name: "Ver las otras 2" }));
    expect(within(tarjeta).getByText("Decisión 6")).toBeInTheDocument();
  });

  it("activar una regla pide confirmar, dice qué cambia y manda el ajuste", async () => {
    servir(() => json(resumen()));
    render(<CentroDeControlPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Activar la regla Aviso antes del cierre de jornada" }));
    const dialogo = screen.getByRole("dialog", { hidden: true });
    expect(within(dialogo).getByText("Activar «Aviso antes del cierre de jornada»")).toBeInTheDocument();
    expect(within(dialogo).getByText(/Hasta hoy habría actuado 2 veces/)).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Activar la regla", hidden: true }));
    await waitFor(() => expect(llamadas.some((l) => l.init.method === "PUT")).toBe(true));
    const put = llamadas.find((l) => l.init.method === "PUT")!;
    expect(put.url).toMatch(/settings$/);
    expect(JSON.parse(String(put.init.body))).toEqual({ key: "reglas.recordatorio_cierre.modo", value: "activa", category: "reglas" });
    // Después de guardar vuelve a leer.
    await waitFor(() => expect(llamadas.filter((l) => (l.init.method ?? "GET") === "GET").length).toBe(2));
  });

  it("una regla que no cumple sus días lo avisa antes de activar", async () => {
    servir(() => json(resumen()));
    render(<CentroDeControlPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Activar la regla Segundo toque de entrada o salida" }));
    expect(within(screen.getByRole("dialog", { hidden: true })).getByText(/Todavía no cumple sus días de aprendizaje/)).toBeInTheDocument();
  });

  it("mover una función dice qué cambia y su aviso, y cancelar no manda nada", async () => {
    servir(() => json(resumen()));
    render(<CentroDeControlPage />);
    const grupo = await screen.findByRole("group", { name: "Posición de Envíos repetidos" });
    expect(within(grupo).getByRole("button", { name: "Observar" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(within(grupo).getByRole("button", { name: "Activo" }));
    const dialogo = screen.getByRole("dialog", { hidden: true });
    expect(within(dialogo).getByText("Responde lo ya guardado.")).toBeInTheDocument();
    expect(within(dialogo).getByText("Antes de «Activo»: leer un día hábil de conteos.")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Cancelar", hidden: true }));
    expect(llamadas.some((l) => l.init.method === "PUT")).toBe(false);
  });

  it("si guardar falla, el diálogo se queda abierto y dice por qué", async () => {
    servir(() => json(resumen()), () => json({ message: "x" }, 403));
    render(<CentroDeControlPage />);
    const grupo = await screen.findByRole("group", { name: "Posición de Escalación de aprobaciones" });
    await userEvent.click(within(grupo).getByRole("button", { name: "Activo" }));
    const dialogo = screen.getByRole("dialog", { hidden: true });
    await userEvent.click(within(dialogo).getByRole("button", { name: "Activar", hidden: true }));
    expect(await within(dialogo).findByText("Solo un administrador de la plataforma puede cambiar esto.")).toBeInTheDocument();
  });

  it("el botón rojo pide confirmar y manda el apagado", async () => {
    servir(() => json(resumen()));
    render(<CentroDeControlPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Apagar reglas nuevas" }));
    const dialogo = screen.getByRole("dialog", { hidden: true });
    expect(within(dialogo).getByText("Apagar todas las reglas nuevas")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Apagar reglas nuevas", hidden: true }));
    await waitFor(() => expect(llamadas.some((l) => l.init.method === "PUT")).toBe(true));
    expect(JSON.parse(String(llamadas.find((l) => l.init.method === "PUT")!.init.body))).toEqual({ key: "reglas.todas.apagadas", value: "true", category: "reglas" });
  });

  it("con el botón rojo oprimido lo dice, no deja activar reglas y ofrece soltarlo", async () => {
    const r = resumen();
    (r.reglas as { datos: { todasApagadas: boolean } }).datos.todasApagadas = true;
    servir(() => json(r));
    render(<CentroDeControlPage />);
    expect(await screen.findByText("Las reglas nuevas están apagadas", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver a prender" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apagar reglas nuevas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Activar la regla/ })).not.toBeInTheDocument();
  });

  it("un bloque caído lo dice en su tarjeta y los demás siguen", async () => {
    servir(() => json(resumen({ escalacion: { ok: false, error: "No se pudo leer este bloque. Los demás siguen al día." } })));
    render(<CentroDeControlPage />);
    const decisiones = await screen.findByRole("region", { name: "Espera tu decisión" });
    expect(within(decisiones).getByText("No se pudo leer este bloque. Los demás siguen al día.")).toBeInTheDocument();
    expect(within(decisiones).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(within(decisiones).getByText("Decisión 1")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Lo que está mal en los datos" })).toBeInTheDocument();
  });

  it("todo en orden se dice en grande", async () => {
    servir(() => json(resumen({
      hallazgos: { ok: true, datos: { modo: "observar", revisadoAt: "2026-11-29T20:21:00Z", rotas: 0, importantesRotas: 0, sinDato: 0, reglas: [regla("R1")] } },
      escalacion: { ok: true, datos: { modo: "observar", calculadoAt: null, config: null, totales: { esperando: 0, nivel1: 0, nivel2: 0, sinAprobador: 0, sinSuperior: 0 }, fuentes: [], atoradas: [] } },
      pendientes: { ok: true, datos: [] },
      salud: { ok: true, datos: { ia: { estado: "ok", detalle: "la IA responde" } } },
    })));
    render(<CentroDeControlPage />);
    expect(await screen.findByText("Todo en orden")).toBeInTheDocument();
    expect(screen.getByText("Las reglas de los datos se cumplen")).toBeInTheDocument();
    expect(screen.getByText("Nada espera el sí de nadie.")).toBeInTheDocument();
    expect(screen.getByText("Nada pide tu sí.")).toBeInTheDocument();
  });

  it("mientras carga enseña el esqueleto con los títulos reales", () => {
    servir(() => new Promise<Response>(() => undefined) as unknown as Response);
    render(<CentroDeControlPage />);
    expect(screen.getByLabelText("Cargando el Centro de control")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("¿Qué espera tu decisión?")).toBeInTheDocument();
  });

  it("si la API falla lo dice con un solo botón para reintentar, y al reintentar carga", async () => {
    let falla = true;
    servir(() => (falla ? json({}, 500) : json(resumen())));
    render(<CentroDeControlPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos leer el estado de Nexara");
    expect(screen.getAllByRole("button", { name: "Reintentar" })).toHaveLength(1);
    falla = false;
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("region", { name: "Las tres preguntas" })).toBeInTheDocument();
  });

  it("quien no es de la plataforma ve por qué y no se pide nada a la API", () => {
    usuario.actual = { id: 5, nombre: "Luis", token: "jwt", isSuperAdmin: false };
    servir(() => json(resumen()));
    render(<CentroDeControlPage />);
    expect(screen.getByText("Esta pantalla es de dirección y de la plataforma")).toBeInTheDocument();
    expect(llamadas).toHaveLength(0);
  });
});
