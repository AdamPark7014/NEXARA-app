import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProyectoDetallePage from "./page";
import { hoyISO } from "@/lib/proyecto-plan";

/**
 * El detalle del proyecto: lo que se fija aquí es lo que hace que el esquema sea serio y no
 * decorativo. Marcar una etapa manda la fecha real de hoy, cancelar exige motivo antes de
 * llamar a la API, y el 403 de alcance de equipo llega a la pantalla con las palabras del servidor.
 */

const reemplazar = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: reemplazar, push: vi.fn() }),
  useParams: () => ({ id: "7" }),
  usePathname: () => "/erp/proyectos/7",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 1, nombre: "Ada Lovelace", email: "ada@nexara.mx" }, token: "jwt" }),
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const ADA = { id: 1, nombre: "Ada Lovelace", email: "ada@nexara.mx" };

function proyecto(cambios: Record<string, unknown> = {}) {
  return {
    id: 7,
    title: "Videovigilancia Plaza Norte",
    description: "Cámaras en accesos y estacionamiento.",
    objective: "Ver todas las entradas desde la oficina central.",
    scopeSummary: null,
    projectType: "INSTALACION_CCTV",
    siteCount: 2,
    status: "ACTIVE",
    vendorId: 1,
    responsableId: 1,
    clientId: 50,
    startDate: "2026-09-01T00:00:00.000Z",
    endDate: "2026-10-30T00:00:00.000Z",
    actualStartDate: "2026-09-02T00:00:00.000Z",
    actualEndDate: null,
    budgetAmount: 250000,
    currency: "MXN",
    cotizacionId: null,
    cancelReason: null,
    vendor: ADA,
    responsable: ADA,
    client: { id: 50, name: "Plaza Norte", contactEmail: null, contactPhone: null },
    salesProject: null,
    cotizacion: null,
    milestones: [
      {
        id: 11,
        name: "Levantamiento",
        orden: 0,
        plannedDate: "2026-09-10T00:00:00.000Z",
        actualDate: null,
        responsableId: 1,
        responsable: ADA,
        status: "PENDIENTE",
      },
    ],
    scopeItems: [],
    requirements: [],
    members: [{ id: 1, userId: 1, role: "RESPONSABLE", rolEtiqueta: "Responsable", user: ADA }],
    documents: [],
    activities: [],
    resumen: {
      salud: "EN_RIESGO",
      etiqueta: "En riesgo",
      enRiesgo: true,
      diasDeRetraso: 0,
      diasRestantes: 43,
      hitosVencidos: 1,
      motivo: "1 hito del cronograma con la fecha vencida.",
      avance: { total: 0, cerradas: 0, finalizadas: 0, abiertas: 0, porcentaje: 0, origen: "hitos" },
      requerimientos: { total: 0, cumplidos: 0, pendientes: 0, porcentaje: null },
      estadoEtiqueta: "En curso",
    },
    ...cambios,
  };
}

type Llamada = { url: string; method: string; body: unknown };

function servidor(respuestas: Array<(l: Llamada) => Response | undefined>) {
  const llamadas: Llamada[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const llamada = {
      url: String(input),
      method: (init?.method ?? "GET").toUpperCase(),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body ?? null,
    };
    llamadas.push(llamada);
    for (const r of respuestas) {
      const res = r(llamada);
      if (res) return res;
    }
    if (llamada.url.includes("users/assignable")) return json([]);
    if (llamada.url.endsWith("proyectos/7") && llamada.method === "GET") return json(proyecto());
    return json({ message: `Sin respuesta de prueba para ${llamada.method} ${llamada.url}` }, 500);
  });
  vi.stubGlobal("fetch", fetchMock);
  return llamadas;
}

describe("detalle del proyecto", () => {
  beforeEach(() => {
    reemplazar.mockReset();
    vi.unstubAllGlobals();
  });

  it("muestra estado, semáforo, avance y las fechas plan contra real", async () => {
    servidor([]);
    render(<ProyectoDetallePage />);

    expect(await screen.findByRole("heading", { name: "Videovigilancia Plaza Norte" })).toBeInTheDocument();
    expect(screen.getAllByText("En curso").length).toBeGreaterThan(0);
    // El estado dice qué pasa, no solo «En riesgo».
    expect(screen.getByText("Una etapa vencida")).toBeInTheDocument();
    expect(screen.queryByText("En riesgo")).not.toBeInTheDocument();
    // Una sola fila de pestañas.
    expect(screen.getAllByRole("tablist")).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "General" })).toHaveAttribute("aria-selected", "true");
    const fechas = screen.getByRole("table");
    expect(within(fechas).getByRole("rowheader", { name: "Inicio" })).toBeInTheDocument();
    expect(within(fechas).getByText("Arrancó 1 día tarde")).toBeInTheDocument();
    // Solo las transiciones que la API acepta desde «En curso», en el menú; cancelar (sin vuelta atrás), al final.
    await userEvent.click(screen.getByRole("button", { name: "Más acciones del proyecto" }));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((b) => b.textContent)).toEqual([
      "Editar datos",
      "Dar por terminado",
      "Poner en pausa",
      "Cancelar proyecto",
    ]);
  });

  // Adam, 18-12-2026: «que un proyecto solo vea lo que tiene que ver». Quien no lo lleva (Liz, Luis, el equipo) lo ve
  // sin botones de estado ni edición, sin Plan y sin dinero; conserva su parte (actividades, gastos, vehículos).
  it("quien no lleva el proyecto lo ve sin botones, sin Plan y sin dinero", async () => {
    servidor([
      (l) => (l.url.endsWith("proyectos/7") && l.method === "GET" ? json(proyecto({ miPapel: { gestiona: false, veDinero: false } })) : undefined),
    ]);
    render(<ProyectoDetallePage />);
    await screen.findByRole("heading", { name: "Videovigilancia Plaza Norte" });
    expect(screen.queryByRole("button", { name: "Más acciones del proyecto" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Lo que toca en el proyecto" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Alcance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar datos/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Plan" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Dinero" })).toBeInTheDocument();
    expect(screen.queryByText("Presupuesto")).not.toBeInTheDocument();
  });

  // Punto 2.3: «Clientes de proyecto viven en Proyectos». Desde el proyecto, su cliente abre la ficha dentro de Proyectos.
  it("el cliente del proyecto abre su ficha dentro de Proyectos, y esa ficha regresa al proyecto", async () => {
    servidor([
      (l) =>
        l.url.endsWith("proyectos/7") && l.method === "GET"
          ? json(proyecto({ client: { id: 50, name: "Plaza Norte", contactEmail: null, contactPhone: null, salesClients: [{ id: 20 }] } }))
          : undefined,
    ]);
    render(<ProyectoDetallePage />);
    await screen.findByRole("heading", { name: "Videovigilancia Plaza Norte" });

    const enlaces = screen.getAllByRole("link", { name: "Plaza Norte" });
    expect(enlaces.length).toBeGreaterThan(0);
    for (const enlace of enlaces) {
      expect(enlace).toHaveAttribute("href", "/erp/proyectos/clientes/20?volver=%2Ferp%2Fproyectos%2F7");
    }
  });

  it("nacido de una cotización: enseña toda la cadena, de dónde viene, qué falta y qué sigue", async () => {
    const partidas = Array.from({ length: 6 }, (_, i) => ({
      id: 100 + i,
      kind: "ENTREGABLE",
      titulo: `Partida ${i + 1}`,
      detalle: "2 pza",
      orden: i,
      origenClave: `partida:${i + 1}`,
    }));
    servidor([
      (l) =>
        l.method === "GET" && l.url.endsWith("proyectos/7")
          ? json(
              proyecto({
                status: "PLANNED",
                actualStartDate: null,
                endDate: null,
                milestones: [],
                scopeItems: partidas,
                cotizacion: {
                  id: 42,
                  quoteNumber: "NEX-MG76022606-0042",
                  aceptadaVia: "WHATSAPP",
                  aceptadaAt: "2026-11-03T02:00:00.000Z",
                },
                factura: { estado: "SIN_FACTURA", id: null, folio: null },
                cobro: { estado: "PENDIENTE" },
              }),
            )
          : undefined,
    ]);
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    const pasos = await screen.findByRole("list", { name: "Pasos" });
    expect(within(pasos).getByRole("link", { name: "Cotización" })).toHaveAttribute("href", "/erp/cotizaciones/42");
    expect(within(pasos).getByText("Ganada el 2 nov")).toBeInTheDocument();
    expect(within(pasos).getByText("Falta programar")).toBeInTheDocument();
    expect(within(pasos).getByText("En Por facturar")).toBeInTheDocument();
    expect(within(pasos).getByText("Cobro")).toBeInTheDocument();

    expect(screen.getByText("Siguiente paso: programar el trabajo")).toBeInTheDocument();
    expect(screen.getByText("Las 6 partidas ya están en el alcance. Falta decidir quién hace qué y cuándo.")).toBeInTheDocument();

    expect(screen.getByText("Aceptada el 2 nov 2026, por WhatsApp")).toBeInTheDocument();
    for (const liga of screen.getAllByRole("link", { name: "NEX-MG76022606-0042" })) {
      expect(liga).toHaveAttribute("href", "/erp/cotizaciones/42");
    }
    expect(screen.getByText("Sin fecha de entrega")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Requerimientos Sin capturar" })).toBeInTheDocument();

    // General dice cuántas partidas hay y las abre; de ahí se regresa con un toque.
    await user.click(screen.getByRole("button", { name: "Alcance 6 partidas" }));
    expect(screen.getByRole("tabpanel", { name: "Alcance" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "General" }));
    expect(screen.getByRole("heading", { name: "Lo que hay que entregar" })).toBeInTheDocument();
  });

  it("en el teléfono la ruta va plegada y el menú trae la sala y pausar", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: /max-width: 767px/.test(q), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    servidor([(l) => (l.url.endsWith("proyectos/7") && l.method === "GET" ? json(proyecto({ status: "ACTIVE" })) : undefined)]);
    render(<ProyectoDetallePage />);
    expect((await screen.findByText(/^Ruta: \d de \d pasos listos$/)).closest("details")).not.toHaveAttribute("open");
    await userEvent.click(screen.getByRole("button", { name: "Más acciones del proyecto" }));
    expect(screen.getByRole("menuitem", { name: "Sala del proyecto" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Poner en pausa" })).toBeInTheDocument();
  });

  it("lo que falta para arrancar sale una vez, con su botón, y «Editar datos» abre el formulario desde el menú", async () => {
    const faltantes = [
      { clave: "actividad", etiqueta: "Actividad ligada", ayuda: "" },
      { clave: "equipo_con_papel", etiqueta: "Equipo con su papel", ayuda: "" },
      { clave: "acta", etiqueta: "Acta de entrega", ayuda: "" },
    ];
    const base = proyecto({ status: "PLANNED", actualStartDate: null });
    servidor([
      (l) =>
        l.url.endsWith("proyectos/7") && l.method === "GET"
          ? json({ ...base, resumen: { ...base.resumen, completitud: { completo: false, nivel: "PLAN", fichaOk: true, planOk: false, listoOk: false, faltantes } } })
          : undefined,
    ]);
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);
    const toca = await screen.findByRole("region", { name: "Lo que toca en el proyecto" });
    expect(toca).toHaveTextContent("Para arrancar faltan 2 cosas1. Programar la primera actividad. 2. Decir qué hará cada quien del equipo.");
    expect(within(toca).getAllByRole("button").map((b) => b.textContent)).toEqual(["Programar actividad", "Decir qué hará cada quien"]);
    expect(screen.queryByRole("button", { name: "Programar actividades" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Más acciones del proyecto" }));
    await user.click(screen.getByRole("menuitem", { name: "Editar datos" }));
    expect(await screen.findByRole("heading", { name: "Editar datos del proyecto" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Ligar cotización" }));
    expect(document.getElementById("ed-cotizacion")).toHaveFocus();
  });

  it.each([
    ["cierre", "Siguiente paso: programar el trabajo", "Toca: cierre y entrega"],
    ["levantamiento", "Toca: levantamiento", "Siguiente paso: programar el trabajo"],
  ])("un solo aviso arriba cuando el paso que toca es %s y no hay actividades", async (actual, sale, noSale) => {
    servidor([
      (l) => (/expediente/.test(l.url) ? json({ flujo: { pasos: [], actual, anterior: false, cancelado: false } }) : undefined),
    ]);
    render(<ProyectoDetallePage />);
    expect(await screen.findByText(sale)).toBeInTheDocument();
    if (actual === "cierre") await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(noSale)).not.toBeInTheDocument();
  });

  // 3.1 (maqueta aprobada por Adam el 16-12): «Del lead a proyectos anteriores» en la cabecera.
  it("con el flujo de la API, la cabecera va del lead a «Anteriores»", async () => {
    const paso = (clave: string, titulo: string, estado: string, detalle = "") => ({ clave, titulo, estado, detalle, pestana: "resumen" });
    servidor([
      (l) =>
        l.url.endsWith("proyectos/7/expediente")
          ? json({
              proyectoId: 7,
              flujo: {
                pasos: [
                  paso("prospecto", "Prospecto", "no_aplica", "Se abrió directo, sin prospecto"),
                  paso("levantamiento", "Levantamiento", "hecho", "Hecho el 4 dic"),
                  paso("cotizacion", "Cotización", "hecho"),
                  paso("aprobacion", "Aprobación", "hecho"),
                  paso("planos", "Planos", "actual", "Faltan los planos"),
                  paso("cronologia", "Cronología", "pendiente"),
                  paso("cierre", "Cierre", "pendiente"),
                ],
                actual: "planos",
                anterior: false,
                cancelado: false,
              },
            })
          : undefined,
    ]);
    render(<ProyectoDetallePage />);
    expect(await screen.findByText("Anteriores")).toBeInTheDocument();
    expect(screen.getByText("Lead")).toBeInTheDocument();
    expect(screen.getByText("Directo, sin lead")).toBeInTheDocument();
    expect(screen.getByText("Faltan los planos")).toBeInTheDocument();
  });

  it("sin cotización: ni factura ni cobro en la barra, ni «de dónde viene»", async () => {
    servidor([]);
    render(<ProyectoDetallePage />);
    const pasos = await screen.findByRole("list", { name: "Pasos" });
    expect(within(pasos).queryByText("Cotización")).not.toBeInTheDocument();
    expect(within(pasos).queryByText("Factura")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Aceptada el/)).not.toBeInTheDocument();
  });

  it("marcar una etapa como cumplida manda la fecha real de hoy y pinta la respuesta", async () => {
    const llamadas = servidor([
      (l) =>
        l.method === "PATCH" && l.url.includes("proyectos/7/hitos/11")
          ? json(
              proyecto({
                milestones: [
                  { ...proyecto().milestones[0], status: "CUMPLIDO", actualDate: `${hoyISO()}T00:00:00.000Z` },
                ],
              }),
            )
          : undefined,
    ]);
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    await user.click(await screen.findByRole("tab", { name: /^Plan$/ }));
    await user.click(await screen.findByRole("button", { name: /^Cronograma/ }));
    await user.click(screen.getByRole("button", { name: "Marcar cumplida" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("«Levantamiento» marcada como cumplida."));
    const patch = llamadas.find((l) => l.method === "PATCH");
    expect(patch?.body).toEqual({ actualDate: hoyISO() });
    expect(screen.getByRole("button", { name: "Desmarcar" })).toBeInTheDocument();
  });

  it("cancelar pide el motivo antes de tocar la API", async () => {
    const llamadas = servidor([
      (l) =>
        l.method === "PATCH" && l.url.includes("proyectos/7/estado")
          ? json(proyecto({ status: "CANCELLED", cancelReason: "El cliente pospuso la obra." }))
          : undefined,
    ]);
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    await user.click(await screen.findByRole("button", { name: "Más acciones del proyecto" }));
    await user.click(screen.getByRole("menuitem", { name: "Cancelar proyecto" }));
    const panel = await screen.findByRole("region", { name: "Cancelar proyecto" });
    await user.click(within(panel).getByRole("button", { name: "Cancelar proyecto" }));
    expect(within(panel).getByRole("alert")).toHaveTextContent("Escribe por qué se cancela");
    expect(llamadas.some((l) => l.method === "PATCH")).toBe(false);

    await user.type(within(panel).getByLabelText(/Por qué se cancela/), "El cliente pospuso la obra.");
    await user.click(within(panel).getByRole("button", { name: "Cancelar proyecto" }));
    await waitFor(() =>
      expect(llamadas.find((l) => l.method === "PATCH")?.body).toEqual({
        status: "CANCELLED",
        cancelReason: "El cliente pospuso la obra.",
      }),
    );
  });

  it("el 403 de alcance de equipo se muestra con las palabras del servidor", async () => {
    servidor([
      (l) =>
        l.url.includes("users/assignable")
          ? json([{ id: 9, nombre: "Beto Ruiz", email: "beto@nexara.mx" }])
          : undefined,
      (l) =>
        l.method === "POST" && l.url.includes("proyectos/7/equipo")
          ? json({ statusCode: 403, message: "Beto Ruiz está fuera de tu equipo: no puedes asignarle este proyecto." }, 403)
          : undefined,
    ]);
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    await user.click(await screen.findByRole("tab", { name: /^Trabajo$/ }));
    await user.click(await screen.findByRole("button", { name: /^Equipo/ }));
    await waitFor(() => expect(screen.getByRole("option", { name: "Beto Ruiz" })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText("Persona"), "9");
    // Punto 3.9: nadie entra al equipo sin decir qué hará.
    await user.type(screen.getByLabelText("Qué hará en el proyecto"), "Coloca las cámaras");
    await user.click(screen.getByRole("button", { name: "Sumar" }));

    expect(await screen.findByText("Beto Ruiz está fuera de tu equipo: no puedes asignarle este proyecto.")).toBeInTheDocument();
  });

  it("programar actividades: propone periodos encadenados, recorre la siguiente y crea todo en un POST", async () => {
    const propuesta = {
      // `hoy` lo manda el servidor: antes del 01-09, ningún día de estas etapas cuenta como pasado.
      proyecto: { id: 7, title: "Videovigilancia Plaza Norte", status: "ACTIVE", inicio: "2026-09-01", fin: "2026-10-30", siteCount: 2, responsableId: 1, hoy: "2026-08-31" },
      etapas: [
        { hitoId: 11, nombre: "Levantamiento", descripcion: null, estado: "PENDIENTE", responsableId: 1, inicio: "2026-09-01", fin: "2026-09-10", dias: 10, ajustada: false, programadas: [], sugerida: true },
        { hitoId: 12, nombre: "Instalación", descripcion: null, estado: "PENDIENTE", responsableId: null, inicio: "2026-09-11", fin: "2026-09-30", dias: 20, ajustada: false, programadas: [], sugerida: true },
      ],
    };
    const llamadas = servidor([
      (l) => (l.method === "GET" && l.url.includes("proyectos/7/programacion") ? json(propuesta) : undefined),
      (l) =>
        l.method === "POST" && l.url.includes("proyectos/7/programar-actividades")
          ? json({
              creadas: [
                { hitoId: 11, id: 90, anNumber: "AN-0090", titulo: "Levantamiento", estatus: "Pendiente", sitio: null, responsableId: 1, periodo: null },
                { hitoId: 12, id: 91, anNumber: "AN-0091", titulo: "Instalación", estatus: "Pendiente", sitio: null, responsableId: 1, periodo: null },
              ],
              omitidas: [],
              proyecto: proyecto(),
            })
          : undefined,
    ]);
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    await user.click(await screen.findByRole("tab", { name: /^Trabajo$/ }));
    await user.click(await screen.findByRole("button", { name: /^Actividades/ }));
    await user.click(screen.getByRole("button", { name: "Programar actividades" }));
    const etapas = await screen.findByRole("list", { name: "Etapas a programar" });

    // La etapa sin responsable no se puede crear hasta elegir a alguien.
    // Una actividad por día de trabajo: 8 del levantamiento y 14 de la instalación.
    await user.click(within(etapas.parentElement as HTMLElement).getByRole("button", { name: "Crear 22 actividades" }));
    expect(await screen.findByText("Elige quién la lleva.")).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === "POST")).toBe(false);

    // Alargar el levantamiento recorre la instalación sin cambiar su duración (20 días).
    const fin = screen.getByLabelText("Al", { selector: "#prog-11-al" });
    await user.clear(fin);
    await user.type(fin, "2026-09-12");
    expect(screen.getByLabelText("Del", { selector: "#prog-12-del" })).toHaveValue("2026-09-13");
    expect(screen.getByLabelText("Al", { selector: "#prog-12-al" })).toHaveValue("2026-10-02");

    await user.selectOptions(screen.getByLabelText("La lleva", { selector: "#prog-12-resp" }), "1");
    await user.click(screen.getByRole("button", { name: "Crear 24 actividades" }));

    await waitFor(() => expect(llamadas.find((l) => l.method === "POST")).toBeTruthy());
    expect(llamadas.find((l) => l.method === "POST")?.body).toEqual({
      porSitio: false,
      etapas: [
        { hitoId: 11, inicio: "2026-09-01", fin: "2026-09-12", responsableId: 1 },
        { hitoId: 12, inicio: "2026-09-13", fin: "2026-10-02", responsableId: 1 },
      ],
    });
    expect(await screen.findByText(/Se crearon 2 actividades de un día: AN-0090/)).toBeInTheDocument();
  });

  function propuestaUnaEtapa(hoy: string) {
    return {
      proyecto: { id: 7, title: "Videovigilancia Plaza Norte", status: "ACTIVE", inicio: "2026-09-01", fin: "2026-10-30", siteCount: null, responsableId: 1, hoy },
      etapas: [
        { hitoId: 11, nombre: "Levantamiento", descripcion: null, estado: "PENDIENTE", responsableId: 1, inicio: "2026-09-01", fin: "2026-09-10", dias: 10, ajustada: false, programadas: [], sugerida: true },
      ],
    };
  }

  it("programar actividades: no cuenta los días que ya pasaron y la fila lo dice", async () => {
    // 01-09 al 10-09 son 8 días de trabajo; hoy es viernes 04-09: los tres primeros (01, 02, 03) ya pasaron.
    servidor([(l) => (l.method === "GET" && l.url.includes("proyectos/7/programacion") ? json(propuestaUnaEtapa("2026-09-04")) : undefined)]);
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    await user.click(await screen.findByRole("tab", { name: /^Trabajo$/ }));
    await user.click(await screen.findByRole("button", { name: /^Actividades/ }));
    await user.click(screen.getByRole("button", { name: "Programar actividades" }));
    await screen.findByRole("list", { name: "Etapas a programar" });

    expect(screen.getByRole("button", { name: "Crear 5 actividades" })).toBeInTheDocument();
    expect(screen.getByText(/se crean 5 actividades de un día · 3 días ya pasaron y no se crean/)).toBeInTheDocument();

    // Si todo ya pasó, no hay nada que crear y la fila dice qué hacer.
    const fin = screen.getByLabelText("Al", { selector: "#prog-11-al" });
    await user.clear(fin);
    await user.type(fin, "2026-09-03");
    expect(screen.getByText(/todos sus días ya pasaron: mueve las fechas/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear 0 actividades" })).toBeDisabled();
  });

  it("programar actividades: si quedó a medias, el aviso dice qué hacer y al reabrir todo queda como se mandó", async () => {
    const llamadas = servidor([
      (l) => (l.method === "GET" && l.url.includes("proyectos/7/programacion") ? json(propuestaUnaEtapa("2026-08-31")) : undefined),
      (l) =>
        l.method === "POST" && l.url.includes("proyectos/7/programar-actividades")
          ? json({
              creadas: [{ hitoId: 11, id: 90, anNumber: "AN-0090", titulo: "Levantamiento", estatus: "Pendiente", sitio: null, responsableId: 1, periodo: null }],
              omitidas: [{ hitoId: 11, sitio: null, motivo: "2 días ya pasaron", activityId: null }],
              fallidas: [{ hitoId: 11, sitio: null, dia: "2026-09-03", motivo: "El técnico ya tiene el día lleno" }],
              apoyosFallidos: [{ activityId: 90, userId: 1, motivo: "No se pudo sumar" }],
              proyecto: proyecto(),
            })
          : undefined,
    ]);
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    await user.click(await screen.findByRole("tab", { name: /^Trabajo$/ }));
    await user.click(await screen.findByRole("button", { name: /^Actividades/ }));
    await user.click(screen.getByRole("button", { name: "Programar actividades" }));
    await screen.findByRole("list", { name: "Etapas a programar" });

    // La persona acorta la etapa: la propuesta traía hasta el 10-09.
    const fin = screen.getByLabelText("Al", { selector: "#prog-11-al" });
    await user.clear(fin);
    await user.type(fin, "2026-09-04");
    await user.click(screen.getByRole("button", { name: "Crear 4 actividades" }));
    await waitFor(() => expect(llamadas.find((l) => l.method === "POST")).toBeTruthy());
    const primero = llamadas.find((l) => l.method === "POST")?.body;
    expect(primero).toEqual({ porSitio: false, etapas: [{ hitoId: 11, inicio: "2026-09-01", fin: "2026-09-04", responsableId: 1 }] });

    // El aviso no promete lo que no pasa: dice cómo completar, qué días no se crearon y qué apoyo no se sumó.
    const aviso = await screen.findByText(/No se pudieron crear 1: Levantamiento del 2026-09-03 \(El técnico ya tiene el día lleno\)/);
    expect(aviso).toHaveTextContent(/Para completarlas, vuelve a abrir «Programar actividades»: las etapas quedan como las mandaste/);
    expect(aviso).toHaveTextContent(/pon las mismas fechas, responsable y apoyo de esa etapa/);
    expect(aviso).toHaveTextContent(/Los días ya creados no se duplican/);
    expect(aviso).not.toHaveTextContent(/Vuelve a pulsar/);
    expect(aviso).toHaveTextContent(/No se crearon los días que ya pasaron: Levantamiento \(2 días ya pasaron\)/);
    expect(aviso).toHaveTextContent(/La actividad sí se creó, pero no se pudo sumar al apoyo en 1 caso: AN-0090 · .* \(No se pudo sumar\)\. Súmalo desde la actividad/);
    expect(aviso).not.toHaveTextContent(/Omitidas por estar ya programadas/);

    // Al volver a abrir, la etapa sigue con las fechas que se mandaron y no con las de la propuesta.
    await user.click(screen.getByRole("button", { name: "Programar actividades" }));
    await screen.findByRole("list", { name: "Etapas a programar" });
    expect(screen.getByLabelText("Al", { selector: "#prog-11-al" })).toHaveValue("2026-09-04");
    await user.click(screen.getByRole("button", { name: "Crear 4 actividades" }));
    await waitFor(() => expect(llamadas.filter((l) => l.method === "POST")).toHaveLength(2));
    expect(llamadas.filter((l) => l.method === "POST")[1].body).toEqual(primero);
  });

  it("programar actividades: al cancelar tras un fallo parcial, la próxima vez vuelve la propuesta", async () => {
    servidor([
      (l) => (l.method === "GET" && l.url.includes("proyectos/7/programacion") ? json(propuestaUnaEtapa("2026-08-31")) : undefined),
      (l) =>
        l.method === "POST" && l.url.includes("proyectos/7/programar-actividades")
          ? json({
              creadas: [],
              omitidas: [],
              fallidas: [{ hitoId: 11, sitio: null, dia: "2026-09-03", motivo: "No se pudo crear" }],
              proyecto: proyecto(),
            })
          : undefined,
    ]);
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    await user.click(await screen.findByRole("tab", { name: /^Trabajo$/ }));
    await user.click(await screen.findByRole("button", { name: /^Actividades/ }));
    await user.click(screen.getByRole("button", { name: "Programar actividades" }));
    await screen.findByRole("list", { name: "Etapas a programar" });
    const fin = screen.getByLabelText("Al", { selector: "#prog-11-al" });
    await user.clear(fin);
    await user.type(fin, "2026-09-04");
    await user.click(screen.getByRole("button", { name: "Crear 4 actividades" }));
    await screen.findByText(/No se pudieron crear 1/);

    await user.click(screen.getByRole("button", { name: "Programar actividades" }));
    await screen.findByRole("list", { name: "Etapas a programar" });
    expect(screen.getByLabelText("Al", { selector: "#prog-11-al" })).toHaveValue("2026-09-04");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Programar actividades" }));
    await screen.findByRole("list", { name: "Etapas a programar" });
    expect(screen.getByLabelText("Al", { selector: "#prog-11-al" })).toHaveValue("2026-09-10");
  });
});
