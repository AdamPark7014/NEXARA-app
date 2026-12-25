import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MenuDeCuadrosContext, type MenuDeCuadros } from "@/components/app-shell/menu-context";

const listarProyectos = vi.fn();
const panel = vi.fn();
const fetchTeamBoard = vi.fn();
const resumenOperativo = vi.fn();
const listMyPendingApprovals = vi.fn();
const asistenciaDeHoy = vi.fn();
const miLugarApi = vi.fn();
let veAsistencia = true;

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "t", user: { id: 1, email: "gerencia@nexara.com.mx", roleKey: "ceo" } }) }));
vi.mock("@/lib/inicio-asistencia", () => ({
  asistenciaDeHoy: (...a: unknown[]) => asistenciaDeHoy(...a),
  veAsistenciaDelEquipo: () => veAsistencia,
}));
vi.mock("@/lib/proyectos-api", () => ({ listarProyectos: (...a: unknown[]) => listarProyectos(...a) }));
vi.mock("@/lib/servicios-api", () => ({ serviciosApi: { panel: (...a: unknown[]) => panel(...a) } }));
vi.mock("@/lib/team-board-api", () => ({ fetchTeamBoard: (...a: unknown[]) => fetchTeamBoard(...a) }));
// Sin esto la página espera a la red de verdad y las cifras llegan tarde (o nunca) en el CI.
vi.mock("@/lib/revisiones-api", () => ({ fetchRevisiones: async () => ({ pendientes: [], revisadas: [] }) }));
vi.mock("@/lib/operativo-api", () => ({ resumenOperativo: (...a: unknown[]) => resumenOperativo(...a) }));
vi.mock("@/lib/realtime-socket", () => ({ createRealtimeSocket: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("@/lib/workflow-api", () => ({ listMyPendingApprovals: (...a: unknown[]) => listMyPendingApprovals(...a) }));
vi.mock("@/lib/inicio-lugar", async (original) => ({ ...(await original<typeof import("@/lib/inicio-lugar")>()), miLugarApi: (...a: unknown[]) => miLugarApi(...a) }));

import InicioDeCuadros from "./page";
import type { MiLugar } from "@/lib/inicio-lugar";

const LUGAR: MiLugar = {
  periodo: "semana",
  desde: "2026-12-14",
  hasta: "2026-12-20",
  grupo: "campo",
  tituloGrupo: "Campo y soporte",
  posicion: 3,
  total: 8,
  indice: 92,
  nivel: "EN_TIEMPO",
  promedioGrupo: 85,
  mejorIndice: 120,
  medidas: 6,
  minimoMedidas: 3,
  tendencia: { indiceAnterior: 88, delta: 4, sentido: "sube" },
  sinLugar: null,
};

const MENU: MenuDeCuadros = {
  nombre: "Christian",
  listo: true,
  modulos: [
    { id: "erp-proyectos", label: "Proyectos", url: "/erp/proyectos" },
    { id: "erp-servicios", label: "Servicios", url: "/erp/servicios" },
    { id: "erp-operativo", label: "Operativo", url: "/erp/operativo" },
    { id: "pizarra", label: "Actividades", url: "/erp/pizarra" },
    { id: "erp-cotizaciones", label: "Cotizaciones", url: "/erp/cotizaciones", cuenta: "4" },
  ],
};

function montar(menu: MenuDeCuadros = MENU) {
  return render(
    <MenuDeCuadrosContext.Provider value={menu}>
      <InicioDeCuadros />
    </MenuDeCuadrosContext.Provider>,
  );
}

beforeEach(() => {
  veAsistencia = true;
  miLugarApi.mockReset().mockResolvedValue(LUGAR);
  asistenciaDeHoy.mockReset().mockResolvedValue({ presentes: 1, total: 2 });
  listarProyectos.mockResolvedValue([
    { status: "ACTIVE", resumen: { enRiesgo: true, avance: { porcentaje: 20 } } },
    { status: "ACTIVE", resumen: { enRiesgo: false, avance: { porcentaje: 95 } } },
    { status: "COMPLETED", resumen: { avance: { porcentaje: 100 } } },
  ]);
  panel.mockResolvedValue({ nivel: "gestion", archivados: 2, clientes: [], misTickets: [] });
  fetchTeamBoard.mockResolvedValue({
    users: [
      { entradaHoyAt: "2026-12-16T15:00:00Z", enEsperaAprobacion: 1, openActivities: [{ id: 1, deQueEs: "TRASLADO", atrasada: true }] },
      { entradaHoyAt: null, openActivities: [{ id: 2, deQueEs: "PROYECTO" }] },
    ],
  });
  listMyPendingApprovals.mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }]);
  resumenOperativo.mockResolvedValue({ comercialAbiertas: 4, tareasAbiertas: 7, clientesFinales: 12, prospectos: 3 });
});

describe("Inicio de cuadros con cifras (fila 1.3)", () => {
  it("cada cuadro grande trae sus tres cifras", async () => {
    montar();
    const proyectos = screen.getByRole("region", { name: "Proyectos" });
    await waitFor(() => expect(within(proyectos).getByText("en obra").nextSibling?.textContent).toBe("2"));
    expect(within(proyectos).getByText("por cerrar").nextSibling?.textContent).toBe("1");
    expect(within(proyectos).getByText("en riesgo").nextSibling?.textContent).toBe("1");
    // Las cuatro áreas (18-12-2026): Operativo cuenta solo lo interno; Comercial, sus clientes finales y ventas.
    const operativo = screen.getByRole("region", { name: "Operativo" });
    await waitFor(() => expect(within(operativo).getByText("tareas").nextSibling?.textContent).toBe("7"));
    expect(within(operativo).getByText("traslados").nextSibling?.textContent).toBe("1");
    expect(within(operativo).getByText("van tarde").nextSibling?.textContent).toBe("1");
    const comercial = screen.getByRole("region", { name: "Comercial" });
    await waitFor(() => expect(within(comercial).getByText("clientes finales").nextSibling?.textContent).toBe("12"));
    expect(within(comercial).getByText("ventas abiertas").nextSibling?.textContent).toBe("4");
    const servicios = screen.getByRole("region", { name: "Servicios" });
    await waitFor(() => expect(within(servicios).getByText("anteriores").nextSibling?.textContent).toBe("2"));
  });

  it("los atajos llevan a la pantalla ya filtrada", async () => {
    montar();
    const operativo = screen.getByRole("region", { name: "Operativo" });
    expect(within(operativo).getByRole("link", { name: /Traslados/ }).getAttribute("href")).toBe("/erp/operativo?vista=traslados");
    expect(within(operativo).queryByRole("link", { name: /De proyectos/ })).toBeNull();
    expect(screen.getByRole("link", { name: /^Operativo/ }).getAttribute("href") ?? "").toContain("area=interna");
    const proyectos = screen.getByRole("region", { name: "Proyectos" });
    expect(within(proyectos).getByRole("link", { name: /Cotizaciones/ }).getAttribute("href")).toBe("/erp/cotizaciones");
    expect(within(proyectos).queryByRole("link", { name: /Ventas/ })).toBeNull();
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Servicios" })).getByRole("link", { name: /Alta de cliente/ })).toBeTruthy());
  });

  it("arriba dice cuántas decisiones esperan y la asistencia de hoy", async () => {
    montar();
    // Con cifras en rojo abajo ya no dice «Lo demás va en orden» (capataz 19-12).
    await waitFor(() => expect(screen.getByText(/^3 decisiones te esperan\./)).toBeTruthy());
    expect(screen.getByText("te toca decidir").previousSibling?.textContent).toBe("3");
    expect(screen.getByText("asistencia").previousSibling?.textContent).toBe("1 / 2");
  });

  it("a quien no ve la asistencia de su gente (un técnico) no le sale la cifra ni se pide", async () => {
    veAsistencia = false;
    montar();
    await waitFor(() => expect(screen.getByText("te toca decidir")).toBeTruthy());
    expect(screen.queryByText("asistencia")).toBeNull();
    expect(asistenciaDeHoy).not.toHaveBeenCalled();
  });

  it("si una cifra no llega, su cuadro se queda sin números y los demás siguen", async () => {
    listarProyectos.mockRejectedValue(new Error("caído"));
    montar();
    const operativo = screen.getByRole("region", { name: "Operativo" });
    await waitFor(() => expect(within(operativo).getByText("traslados")).toBeTruthy());
    expect(within(screen.getByRole("region", { name: "Proyectos" })).queryByText("en obra")).toBeNull();
  });

  it("quien solo lleva sus actividades ve sus módulos, sin cuadros grandes ni llamadas de más", async () => {
    montar({ nombre: "Rubén", listo: true, modulos: [{ id: "mis-actividades", label: "Mis actividades", url: "/erp/mis-actividades" }] });
    expect(screen.queryByRole("region", { name: "Proyectos" })).toBeNull();
    expect(screen.getByRole("link", { name: /Mis actividades/ })).toBeTruthy();
    expect(listarProyectos).not.toHaveBeenCalled();
    expect(fetchTeamBoard).not.toHaveBeenCalled();
  });
describe("«Tu lugar» en el Inicio (Adam, 20-12-2026)", () => {
  it("dice en qué posición estás de cuántos en tu rango, tu índice y el promedio, y lleva a Desempeño", async () => {
    montar();
    const tarjeta = await screen.findByRole("region", { name: "Tu lugar" });
    expect(within(tarjeta).getByText("3.º de 8")).toBeTruthy();
    expect(within(tarjeta).getByText(/Campo y soporte/)).toBeTruthy();
    expect(within(tarjeta).getByText("Tu índice").nextSibling?.textContent).toBe("92");
    expect(within(tarjeta).getByText("Promedio").nextSibling?.textContent).toBe("85");
    expect(within(tarjeta).getByText("El mejor").nextSibling?.textContent).toBe("120");
    expect(within(tarjeta).getByText("Estás arriba del promedio de tu rango.")).toBeTruthy();
    expect(within(tarjeta).getByText("▲ 4 vs semana pasada")).toBeTruthy();
    expect(within(tarjeta).getByRole("link", { name: /Ver mi desempeño/ }).getAttribute("href")).toBe("/erp/desempeno");
    expect(miLugarApi).toHaveBeenCalledWith("t", "semana");
  });

  it("el botón Mes pide el mes y la tarjeta cambia sin esconderse", async () => {
    miLugarApi.mockImplementation(async (_t: string, periodo: string) =>
      periodo === "mes" ? { ...LUGAR, periodo: "mes", desde: "2026-12-01", hasta: "2026-12-31", posicion: 2, total: 9, tendencia: null } : LUGAR,
    );
    montar();
    const tarjeta = await screen.findByRole("region", { name: "Tu lugar" });
    expect(within(tarjeta).getByRole("button", { name: "Semana" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(tarjeta).getByRole("button", { name: "Mes" }));
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Tu lugar" })).getByText("2.º de 9")).toBeTruthy());
    expect(miLugarApi).toHaveBeenLastCalledWith("t", "mes");
    expect(within(screen.getByRole("region", { name: "Tu lugar" })).getByRole("button", { name: "Mes" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("si todavía no llega al mínimo de actividades, dice cuántas lleva en vez de inventar un lugar", async () => {
    miLugarApi.mockResolvedValue({
      ...LUGAR,
      posicion: null,
      medidas: 1,
      tendencia: null,
      sinLugar: { codigo: "pocas_actividades", motivo: "Llevas 1 de 3 actividades medidas esta semana; con 3 entras al ranking." },
    });
    montar();
    const tarjeta = await screen.findByRole("region", { name: "Tu lugar" });
    expect(within(tarjeta).getByText("Sin lugar aún")).toBeTruthy();
    expect(within(tarjeta).getByText(/Llevas 1 de 3 actividades medidas esta semana/)).toBeTruthy();
    expect(within(tarjeta).queryByText("Promedio")).toBeNull();
  });

  it("quien no se mide (dirección, RH, gestora) o si la llamada falla, la tarjeta no sale y el resto del Inicio sí", async () => {
    miLugarApi.mockResolvedValue({ ...LUGAR, grupo: null, tituloGrupo: null, posicion: null, total: 0, indice: null, sinLugar: { codigo: "no_se_mide", motivo: "x" } });
    const a = montar();
    await waitFor(() => expect(screen.getByText("te toca decidir")).toBeTruthy());
    expect(screen.queryByRole("region", { name: "Tu lugar" })).toBeNull();
    a.unmount();

    miLugarApi.mockRejectedValue(new Error("caído"));
    montar();
    await waitFor(() => expect(screen.getByText("te toca decidir")).toBeTruthy());
    expect(screen.queryByRole("region", { name: "Tu lugar" })).toBeNull();
  });

  it("al técnico, que no lleva cuadros grandes, también le sale su lugar", async () => {
    montar({ nombre: "Rubén", listo: true, modulos: [{ id: "mis-actividades", label: "Mis actividades", url: "/erp/mis-actividades" }] });
    expect(await screen.findByRole("region", { name: "Tu lugar" })).toBeTruthy();
    expect(listarProyectos).not.toHaveBeenCalled();
  });
});

describe("Inicio en el teléfono (capataz 19-12: sin ceros, sin relleno, lo de hoy primero)", () => {
  it("cada área trae su línea de resumen con lo que no es cero", async () => {
    montar();
    expect(await screen.findByText("2 en obra · 1 por cerrar · 1 en riesgo")).toBeTruthy();
    expect(await screen.findByText("7 tareas · 1 traslado · 1 va tarde")).toBeTruthy();
  });

  it("las actividades tarde y los proyectos en riesgo suben a «hoy» como filas que se tocan", async () => {
    montar();
    const tarde = await screen.findByText("actividad va tarde");
    expect(tarde.previousSibling?.textContent).toBe("1");
    expect(tarde.closest("a")?.getAttribute("href")).toContain("ver=tarde");
    const riesgo = await screen.findByText("proyecto en riesgo");
    expect(riesgo.closest("a")?.getAttribute("href")).toBe("/erp/proyectos");
  });

  it("sin nada abierto no pinta tres ceros: dice que no hay nada y no repite números", async () => {
    listarProyectos.mockResolvedValue([]);
    panel.mockResolvedValue({ nivel: "gestion", archivados: 0, clientes: [], misTickets: [] });
    fetchTeamBoard.mockResolvedValue({ users: [] });
    resumenOperativo.mockResolvedValue({ comercialAbiertas: 0, tareasAbiertas: 0, clientesFinales: 0, prospectos: 0 });
    listMyPendingApprovals.mockResolvedValue([]);
    veAsistencia = false;
    montar();
    const proyectos = screen.getByRole("region", { name: "Proyectos" });
    await waitFor(() => expect(within(proyectos).getAllByText("Nada abierto por ahora").length).toBeGreaterThan(0));
    expect(within(proyectos).queryByText("en obra")).toBeNull();
    expect(within(proyectos).queryByText("por cerrar")).toBeNull();
  });

  it("sin nada que atender enseña el siguiente paso (con su enlace), no una pantalla en blanco", async () => {
    listarProyectos.mockResolvedValue([]);
    panel.mockResolvedValue({ nivel: "gestion", archivados: 0, clientes: [], misTickets: [] });
    fetchTeamBoard.mockResolvedValue({ users: [] });
    resumenOperativo.mockResolvedValue({ comercialAbiertas: 0, tareasAbiertas: 0, clientesFinales: 0, prospectos: 0 });
    listMyPendingApprovals.mockResolvedValue([]);
    veAsistencia = false;
    montar();
    const siguiente = await screen.findByRole("region", { name: "Tu siguiente paso" });
    expect(within(siguiente).getByRole("link", { name: /Mis actividades/ }).getAttribute("href")).toBe("/erp/pizarra");
  });

  it("con decisiones pendientes el siguiente paso no estorba", async () => {
    montar();
    await waitFor(() => expect(screen.getByText("te toca decidir")).toBeTruthy());
    expect(screen.queryByRole("region", { name: "Tu siguiente paso" })).toBeNull();
  });

  it("no lleva el relleno «Dónde quedó lo nuevo» ni «Solo aparecen los que usa tu puesto»", () => {
    montar();
    expect(screen.queryByText(/Dónde quedó lo nuevo/)).toBeNull();
    expect(screen.queryByText(/Solo aparecen los que usa tu puesto/)).toBeNull();
  });

  it("quien no lleva cuadros grandes (ventas) también ve su siguiente paso", async () => {
    veAsistencia = false;
    montar({
      nombre: "Mariana",
      listo: true,
      modulos: [
        { id: "pizarra", label: "Actividades", url: "/erp/pizarra" },
        { id: "erp-cotizaciones", label: "Cotizaciones", url: "/erp/cotizaciones" },
      ],
    });
    const siguiente = await screen.findByRole("region", { name: "Tu siguiente paso" });
    expect(within(siguiente).getByRole("link", { name: /Cotizaciones/ }).getAttribute("href")).toBe("/erp/cotizaciones");
  });
  it("con muchos módulos trae buscador y los agrupa por familia, como la app", async () => {
    veAsistencia = false;
    const ids: Array<[string, string]> = [
      ["pizarra", "Actividades"], ["asistencias", "Asistencia"], ["kpis-equipo", "Desempeño"],
      ["erp-clients", "Clientes"], ["erp-cotizaciones", "Cotizaciones"], ["erp-vehiculos", "Vehículos"],
      ["erp-herramientas", "Herramientas"], ["erp-almacen", "Almacén"], ["gestion-viaticos", "Viáticos y gastos"],
      ["employee-payments", "Nómina y pagos"],
    ];
    montar({ nombre: "Valeria", listo: true, modulos: ids.map(([id, label]) => ({ id, label, url: `/erp/${id}` })) });
    const buscador = await screen.findByRole("searchbox", { name: "Buscar módulo" });
    expect(screen.getByRole("heading", { name: "Trabajo" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Recursos" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dinero" })).toBeTruthy();
    fireEvent.change(buscador, { target: { value: "almacen" } });
    expect(screen.getByRole("link", { name: /Almacén/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Cotizaciones/ })).toBeNull();
    fireEvent.change(buscador, { target: { value: "zzz" } });
    expect(screen.getByText("Ningún módulo se llama así.")).toBeTruthy();
  });

  it("con pocos módulos no pone buscador ni títulos de familia", () => {
    montar();
    expect(screen.queryByRole("searchbox", { name: "Buscar módulo" })).toBeNull();
  });
});
});
