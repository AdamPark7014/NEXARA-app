import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastViewport } from "@/components/Toast";
import CentroDeControlPage from "./page";

/** El Centro de control como la maqueta del 24-12-2026, con lo que manda la API y todos sus estados. */

const usuario = vi.hoisted(() => ({ actual: { id: 1, nombre: "Adam", token: "jwt", isSuperAdmin: true } as Record<string, unknown> | null }));

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: usuario.actual, isContextReady: true }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: { href: string; children: React.ReactNode }) => <a href={href} {...resto}>{children}</a>,
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const regla = (id: string, extra: Record<string, unknown> = {}) => ({ id, area: "actividades", debe: `La regla ${id} se cumple`, importante: false, arregloSeguro: false, estado: "cumple", rotos: 0, hayMas: false, muestra: [], ...extra });

function resumen(extra: Record<string, unknown> = {}) {
  return {
    generadoAt: "2026-12-24T14:00:00Z",
    hallazgos: {
      ok: true,
      datos: {
        modo: "observar", revisadoAt: "2026-12-24T13:40:00Z", rotas: 2, importantesRotas: 1, sinDato: 0,
        reglas: [
          regla("R8", { estado: "rota", rotos: 1, pasa: "1 actividad abierta sin fecha de entrega", muestra: [{ id: 6, ruta: "/erp/actividades/6" }] }),
          regla("R12", { area: "asistencia", importante: true, estado: "rota", rotos: 2, pasa: "2 jornadas no coinciden con sus checadas", muestra: [{ id: 123, ruta: null }], abiertos: 2, desde: "2026-12-20T15:00:00Z" }),
          regla("R3"),
        ],
      },
    },
    hizo: { ok: true, datos: { desde: "2026-12-23T14:00:00Z", horas: 24, cosas: [{ clave: "actividades-cerradas", cuantas: 6, titulo: "Cerró 6 actividades sin entregar", detalle: "Quedaron como «No cumplida» al terminar el día.", ruta: "/erp/actividades" }] } },
    reglas: {
      ok: true,
      datos: {
        todasApagadas: false,
        reglas: [
          { clave: "idempotencia_checada", descripcion: "Devuelve la checada ya guardada.", modo: "aprendizaje", dias: 7, desde: "2026-12-23", listoParaDecidir: false, total: { evaluadas: 40, choques: 3, aplicadas: 0 } },
          { clave: "recordatorio_cierre", descripcion: "Aviso único antes de la salida.", modo: "aprendizaje", dias: 5, desde: "2026-12-10", listoParaDecidir: true, total: { evaluadas: 12, choques: 2, aplicadas: 0 } },
        ],
      },
    },
    escalacion: {
      ok: true,
      datos: {
        modo: "observar", calculadoAt: "2026-12-24T13:55:00Z", config: null,
        totales: { esperando: 2, nivel1: 1, nivel2: 1, sinAprobador: 0, sinSuperior: 0 }, fuentes: [],
        atoradas: [{ fuente: "viatico", id: 9, titulo: "v", ruta: "/erp/finance/viatics?id=9", desde: "x", horasHabiles: 34, nivel: 2, alertas: [] }],
      },
    },
    salud: { ok: true, datos: { ia: { estado: "ok", detalle: "la IA responde" }, disco: { estado: "ok", detalle: "disco con espacio" } } },
    funciones: {
      ok: true,
      datos: {
        botonRojo: false,
        funciones: [
          { clave: "piloto.escalacion", titulo: "Escalación de aprobaciones", descripcion: "Avisa a quien decide.", deFabrica: "observar", alSubir: "Manda UN aviso por persona.", posicion: "observar", conFila: true, ilegible: false, desde: "2026-12-03T15:00:00Z" },
          { clave: "piloto.vigilante_hallazgos", titulo: "Memoria del vigilante", descripcion: "Guarda cada cosa rota.", deFabrica: "apagado", posicion: "apagado", conFila: false, ilegible: false, desde: null },
        ],
      },
    },
    interruptores: {
      ok: true,
      datos: [
        { clave: "actividades.cierre_del_dia", tipo: "fija", titulo: "Cierre de actividades al terminar el día", descripcion: "Se cierra como «No cumplida».", posicion: "activo", desde: "2026-11-20" },
        { clave: "visibilidad.compartimentada", tipo: "plataforma", titulo: "Cada quien ve solo lo suyo", descripcion: "Cotizaciones y precios.", alSubir: "Cada quien deja de ver lo que no es suyo.", aviso: "Cambia lo que ve casi todo el equipo.", posicion: "apagado", desde: null },
      ],
    },
    pendientes: {
      ok: true,
      datos: [
        { clave: "tablas", titulo: "Dos listas nuevas", detalle: "Una guarda pendientes.", nota: "Cambia la base de datos: pide tu sí", desde: "2026-11-29", referencia: null },
        { clave: "visibilidad", titulo: "Que cada quien vea solo lo suyo", detalle: "Está listo y apagado.", nota: "Cambia lo que ve casi todo el equipo", desde: "2026-11-20", referencia: null, ajuste: "visibilidad.compartimentada" },
      ],
    },
    ...extra,
  };
}

type Llamada = { url: string; metodo: string; cuerpo: unknown };
let llamadas: Llamada[] = [];
function servir(get: () => Response, otra: (l: Llamada) => Response = () => json({ ok: true })) {
  llamadas = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const l = { url: String(url), metodo: init.method ?? "GET", cuerpo: init.body ? JSON.parse(String(init.body)) : null };
    llamadas.push(l);
    return l.metodo === "GET" && l.url.includes("control/resumen") ? get() : otra(l);
  }));
}
const mover = (l: Llamada) => {
  const { clave, posicion } = l.cuerpo as { clave: string; posicion: string };
  return json({ clave, antes: posicion === "activo" ? "apagado" : "activo", ahora: posicion });
};
const cambios = () => llamadas.filter((l) => l.metodo !== "GET").map((l) => [l.metodo, l.url.replace(/^.*\/api\//, ""), l.cuerpo]);
const abrir = () => render(<><CentroDeControlPage /><ToastViewport /></>);
const tarjeta = (nombre: string) => screen.findByRole("region", { name: nombre });

beforeEach(() => {
  usuario.actual = { id: 1, nombre: "Adam", token: "jwt", isSuperAdmin: true };
  vi.useFakeTimers({ now: new Date("2026-12-24T14:05:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Centro de control", () => {
  it("las cuatro cifras cuentan lo mismo que se ve abajo", async () => {
    servir(() => json(resumen()));
    abrir();
    const espera = await tarjeta("¿Qué espera tu decisión?");
    await within(espera).findByText("1 viático espera respuesta");
    const cifras = screen.getByLabelText("Cómo va Nexara");
    expect(cifras).toHaveTextContent("Todo en orden");
    expect(cifras).toHaveTextContent(/2\s*reglas rotas|reglas rotas\s*2/);
    expect(within(espera).getAllByRole("listitem")).toHaveLength(4);
    expect(cifras).toHaveTextContent(/4\s*esperan tu decisión|esperan tu decisión\s*4/);
    expect(cifras).toHaveTextContent(/3\s*reglas aprendiendo|reglas aprendiendo\s*3/);
    expect(llamadas[0]!.url).toMatch(/control\/resumen$/);
  });

  it("enseña lo que encontró, lo importante primero, y lo que hizo sola con su enlace", async () => {
    servir(() => json(resumen()));
    abrir();
    const encontro = await tarjeta("¿Qué encontró?");
    const filas = (await within(encontro).findAllByRole("listitem")).map((x) => x.textContent);
    expect(filas).toEqual(["Importante. 2 jornadas no coinciden con sus checadasAsistencia · desde 20 dic", "1 actividad abierta sin fecha de entregaActividades"]);
    expect(within(await tarjeta("¿Qué hizo sola?")).getByRole("link", { name: /Cerró 6 actividades sin entregar/ })).toHaveAttribute("href", "/erp/actividades");
  });

  it("lo caído de la plataforma sale entre lo encontrado y abre su detalle", async () => {
    servir(() => json(resumen({ salud: { ok: true, datos: { "integra-push": { estado: "rojo", detalle: "no llegan eventos" }, ia: { estado: "aviso", detalle: "sin configurar" } } } })));
    abrir();
    await userEvent.click(await within(await tarjeta("¿Qué encontró?")).findByRole("button", { name: /Integra: eventos/ }));
    const panel = screen.getByRole("dialog", { name: "Salud de la plataforma" });
    expect(panel).toHaveTextContent("2 cosas por revisar de 2");
    expect(within(panel).getByText("Mal")).toBeInTheDocument();
    expect(screen.getByLabelText("Cómo va Nexara")).toHaveTextContent("2 por revisar");
  });

  it("lo atorado se abre en su pantalla; lo que se resuelve con una regla trae «Activar» y lo demás no trae botón", async () => {
    servir(() => json(resumen()));
    abrir();
    const espera = await tarjeta("¿Qué espera tu decisión?");
    expect(await within(espera).findByRole("link", { name: "Abrir: 1 viático espera respuesta" })).toHaveAttribute("href", "/erp/finance/viatics?id=9");
    expect(within(espera).getByRole("button", { name: "Activar: Que cada quien vea solo lo suyo" })).toBeInTheDocument();
    expect(within(espera).getByRole("button", { name: "Activar: Activar «Aviso antes del cierre de jornada»" })).toBeInTheDocument();
    const tablas = within(espera).getByText("Dos listas nuevas").closest("li")!;
    expect(within(tablas).queryByRole("button")).toBeNull();
  });

  it("activar dice qué cambia, pide confirmar, mueve la regla y se puede deshacer", async () => {
    servir(() => json(resumen()), mover);
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Activar: Que cada quien vea solo lo suyo" }));
    const panel = screen.getByRole("dialog", { name: "Cada quien ve solo lo suyo" });
    expect(panel).toHaveTextContent("Qué cambia. Cada quien deja de ver lo que no es suyo. Cambia lo que ve casi todo el equipo.");
    expect(cambios()).toEqual([]);
    await userEvent.dblClick(within(panel).getByRole("button", { name: "Activar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(cambios()).toEqual([["PUT", "control/ajuste", { clave: "visibilidad.compartimentada", posicion: "activo" }]]);
    await userEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    await screen.findByText("Quedó como estaba.");
    expect(cambios()[1]).toEqual(["PUT", "control/ajuste", { clave: "visibilidad.compartimentada", posicion: "apagado" }]);
  });

  it("si el servidor no deja mover la regla, lo dice y el panel sigue abierto", async () => {
    servir(() => json(resumen()), () => json({ message: "Elige primero la empresa: esta regla es de cada una." }, 400));
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: /^Activar: Que cada quien/ }));
    const panel = screen.getByRole("dialog");
    await userEvent.click(within(panel).getByRole("button", { name: "Activar" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Elige primero la empresa: esta regla es de cada una.");
    expect(within(panel).getByRole("button", { name: "Activar" })).toBeEnabled();
  });

  it("la lista junta todas las reglas con desde cuándo, se filtra y las fijas no se mueven", async () => {
    servir(() => json(resumen()));
    abrir();
    const lista = await screen.findByRole("list", { name: "Reglas" });
    expect(within(lista).getAllByRole("listitem").map((x) => x.textContent)).toEqual([
      "Cierre de actividades al terminar el díaSe cierra como «No cumplida».desde 20 novActiva",
      "Cada quien ve solo lo suyoCotizaciones y precios.Apagada",
      "Segundo toque de entrada o salidaDevuelve la checada ya guardada.1 de 7 díasAprendiendo",
      "Aviso antes del cierre de jornadaAviso único antes de la salida.5 días cumplidosAprendiendo",
      "Escalación de aprobacionesAvisa a quien decide.desde 3 dicAprendiendo",
      "Memoria del vigilanteGuarda cada cosa rota.Apagada",
    ]);
    await userEvent.click(screen.getByRole("button", { name: /^Activas/ }));
    expect(within(screen.getByRole("list", { name: "Reglas" })).getAllByRole("listitem")).toHaveLength(1);
    await userEvent.click(within(screen.getByRole("list", { name: "Reglas" })).getByRole("button"));
    const panel = screen.getByRole("dialog");
    expect(panel).toHaveTextContent("Siempre está activa: es parte de cómo trabaja la empresa.");
    expect(within(panel).queryByRole("button", { name: /Activar|Apagar/ })).toBeNull();
  });

  it("apagar las reglas nuevas pide confirmación, y oprimido ofrece volver a prenderlas", async () => {
    let oprimido = false;
    servir(
      () => json(resumen(oprimido ? { reglas: { ok: true, datos: { todasApagadas: true, reglas: [{ clave: "idempotencia_checada", descripcion: "Devuelve la checada.", modo: "apagada", dias: 7, desde: null, listoParaDecidir: false, total: { evaluadas: 0, choques: 0, aplicadas: 0 } }] } } } : {})),
      (l) => { oprimido = true; return mover(l); },
    );
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Apagar" }));
    expect(cambios()).toEqual([]);
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Apagar" }));
    expect(await screen.findByRole("button", { name: "Volver a prender" })).toBeInTheDocument();
    expect(cambios()).toEqual([["PUT", "control/ajuste", { clave: "reglas.todas.apagadas", posicion: "activo" }]]);
    await userEvent.click(screen.getByRole("button", { name: /^Segundo toque de entrada/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Las reglas nuevas están apagadas. Vuelve a prenderlas");
  });

  it("un hallazgo guardado se descarta con su motivo y se recupera", async () => {
    servir(() => json(resumen()), (l) =>
      l.metodo === "GET" ? json({ tablaDisponible: true, total: 2, hallazgos: [{ id: 41, registroId: 7, ruta: "/erp/hr/7", primeraVezAt: "2026-12-20T15:00:00Z" }, { id: 42, registroId: 8, ruta: null, primeraVezAt: "2026-12-21T15:00:00Z" }] }) : json({ ok: true }),
    );
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: /2 jornadas no coinciden/ }));
    const panel = screen.getByRole("dialog");
    expect(await within(panel).findByRole("link", { name: "Persona 7" })).toHaveAttribute("href", "/erp/hr/7");
    await userEvent.click(within(panel).getByRole("button", { name: "Descartar Registro 8" }));
    await userEvent.click(within(panel).getByRole("button", { name: "Descartar" }));
    expect(within(panel).getByText("Escribe por qué no es un error.")).toBeInTheDocument();
    expect(cambios()).toEqual([]);
    await userEvent.type(within(panel).getByRole("textbox"), "Se corrigió a mano");
    await userEvent.click(within(panel).getByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(within(panel).queryByText("Registro 8")).toBeNull());
    expect(cambios()).toEqual([["POST", "vigilante/hallazgos/42/descartar", { nota: "Se corrigió a mano" }]]);
    await userEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(cambios()[1]).toEqual(["POST", "vigilante/hallazgos/42/recuperar", null]));
  });

  it("sin memoria enseña la muestra y explica qué falta para descartar", async () => {
    servir(() => json(resumen()));
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: /1 actividad abierta sin fecha/ }));
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByRole("link", { name: "Actividad 6" })).toHaveAttribute("href", "/erp/actividades/6");
    expect(within(panel).queryByRole("button", { name: /Descartar/ })).toBeNull();
    await userEvent.click(within(panel).getByRole("button", { name: "Ver «Memoria del vigilante»" }));
    expect(screen.getByRole("dialog", { name: "Memoria del vigilante" })).toBeInTheDocument();
  });

  it("«Actualizar» pide una revisión nueva; si falla se queda lo último, con aviso", async () => {
    let falla = false;
    servir(() => (falla ? json({}, 500) : json(resumen())));
    abrir();
    await screen.findByText("1 viático espera respuesta");
    falla = true;
    await userEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(await screen.findByText(/No se pudo actualizar. Se ve lo de las 8:00 a. m./)).toBeInTheDocument();
    expect(llamadas.at(-1)!.url).toMatch(/control\/resumen\?revisar=1$/);
    expect(screen.getByText("1 viático espera respuesta")).toBeInTheDocument();
  });

  it("un bloque caído lo dice en su lugar y los demás siguen", async () => {
    const caido = { ok: false, error: "No se pudo leer este bloque. Los demás siguen al día." };
    servir(() => json(resumen({ hizo: caido, hallazgos: caido, interruptores: caido, pendientes: caido })));
    abrir();
    expect(await within(await tarjeta("¿Qué hizo sola?")).findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(await tarjeta("¿Qué encontró?")).toHaveTextContent("No se pudo leer este bloque");
    expect(await tarjeta("¿Qué espera tu decisión?")).toHaveTextContent("No se pudo leer todo lo que espera tu decisión.");
    expect(screen.getByText("1 viático espera respuesta")).toBeInTheDocument();
    expect(screen.getByText("No se pudieron leer todas las reglas.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Reglas" })).toBeInTheDocument();
  });

  it("todo en orden se dice con palabras", async () => {
    servir(() =>
      json(
        resumen({
          hallazgos: { ok: true, datos: { modo: "observar", revisadoAt: "2026-12-24T13:40:00Z", rotas: 0, importantesRotas: 0, sinDato: 0, reglas: [regla("R3"), regla("R8")] } },
          hizo: { ok: true, datos: { desde: "x", horas: 24, cosas: [] } },
          reglas: { ok: true, datos: { todasApagadas: false, reglas: [] } },
          escalacion: { ok: true, datos: { ...resumen().escalacion.datos, atoradas: [] } },
          pendientes: { ok: true, datos: [] },
        }),
      ),
    );
    abrir();
    expect(await screen.findByText("Las 2 reglas de los datos se cumplen.")).toBeInTheDocument();
    expect(screen.getByText("Nada en las últimas 24 horas.")).toBeInTheDocument();
    expect(screen.getByText("Nada espera tu decisión.")).toBeInTheDocument();
  });

  it("si no se puede leer nada, un solo «Reintentar»", async () => {
    let falla = true;
    servir(() => (falla ? json({}, 500) : json(resumen())));
    abrir();
    const boton = await screen.findByRole("button", { name: "Reintentar" });
    expect(screen.getAllByRole("button", { name: "Reintentar" })).toHaveLength(1);
    falla = false;
    await userEvent.click(boton);
    expect(await screen.findByText("1 viático espera respuesta")).toBeInTheDocument();
  });

  it("quien no es de la plataforma ve por qué y no se le pide nada a la API", async () => {
    usuario.actual = { id: 5, nombre: "x", token: "jwt", isSuperAdmin: false };
    servir(() => json(resumen()));
    abrir();
    expect(await screen.findByText("Tu cuenta no abre esta pantalla")).toBeInTheDocument();
    expect(llamadas).toEqual([]);
  });
});
