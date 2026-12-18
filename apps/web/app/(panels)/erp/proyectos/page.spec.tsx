import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import ProyectosPage from "./page";

/** La lista: qué toca en cada proyecto, y filtros que respondan a «¿qué va mal?». */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/proyectos",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 1, nombre: "Ada Lovelace" }, token: "jwt" }),
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function fila(id: number, title: string, cambios: Record<string, unknown> = {}) {
  return {
    id,
    title,
    status: "ACTIVE",
    projectType: "CONTROL_ACCESO",
    vendorId: 1,
    responsableId: 1,
    clientId: 10 + id,
    startDate: "2026-09-01T00:00:00.000Z",
    endDate: "2026-12-01T00:00:00.000Z",
    client: { id: 10 + id, name: `Cliente ${id}` },
    responsable: { id: 1, nombre: "Ada Lovelace" },
    documentosCount: 2,
    equipoCount: 3,
    hitosCount: 4,
    proximoHito: { id: 90 + id, name: "Instalación", plannedDate: "2027-01-15T00:00:00.000Z", status: "PENDIENTE" },
    resumen: {
      salud: "EN_TIEMPO",
      etiqueta: "En tiempo",
      enRiesgo: false,
      diasDeRetraso: 0,
      diasRestantes: 20,
      hitosVencidos: 0,
      motivo: "Quedan 20 días para el fin planeado.",
      avance: { total: 10, cerradas: 4, finalizadas: 4, abiertas: 6, porcentaje: 40, origen: "actividades" },
      requerimientos: { total: 0, cumplidos: 0, pendientes: 0, porcentaje: null },
      estadoEtiqueta: "En curso",
    },
    ...cambios,
  };
}

const FILAS = [
  fila(1, "Acceso corporativo Torre A"),
  fila(2, "CCTV bodega Cuautlancingo", {
    resumen: {
      ...fila(0, "").resumen,
      salud: "RETRASADO",
      etiqueta: "Retrasado",
      enRiesgo: true,
      diasDeRetraso: 5,
      diasRestantes: null,
    },
  }),
  fila(3, "Red de sucursales Sur", { status: "CANCELLED", resumen: { ...fila(0, "").resumen, salud: "CANCELADO", etiqueta: "Cancelado" } }),
];

describe("lista de proyectos", () => {
  it("une costos por id operativo, muestra margen y cuenta sobrecostos vigentes", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => String(input).includes("/costos/proyectos") ? json({
      proyectos: [
        { id: 1, margen: { importe: 6000, pct: 30 }, margenCotizado: { importe: 7000, pct: 35 }, semaforoMargen: "verde", sobrecosto: false },
        { id: 2, margen: { importe: -300, pct: -3 }, margenCotizado: { importe: 4000, pct: 40 }, semaforoMargen: "rojo", sobrecosto: true },
        { id: 3, margen: { importe: -500, pct: -5 }, semaforoMargen: "rojo", sobrecosto: true },
      ], sinLigar: { importe: 800, movimientos: [{ origen: "stock:4" }] },
    }) : json(FILAS)));
    render(<ProyectosPage />);
    expect(await screen.findByText("Cotizado 35 %")).toBeInTheDocument();
    const filaProyecto = screen.getByText("CCTV bodega Cuautlancingo").closest("tr")!;
    expect(within(filaProyecto).getByText("-3 %")).toBeInTheDocument();
    expect(screen.getByText("Con sobrecosto").parentElement?.parentElement).toHaveTextContent("1");
    expect(screen.getByText(/Sin ligar:/)).toHaveTextContent("$800");
  });
  // Adam, 17-12-2026: «que cada texto y cosa vaya acorde a rol». Quien no ve precios (Luis, con el interruptor
  // prendido) no debe leer «Sin venta» como si el proyecto no tuviera venta: la columna se va, o dice «Confidencial»
  // en el renglón que no lleva.
  it("sin permiso de precios en ningún proyecto, la columna «Margen real» no aparece", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => String(input).includes("/costos/proyectos") ? json({
      proyectos: FILAS.map((f) => ({ id: f.id, margen: null, montosOcultos: true })),
    }) : json(FILAS)));
    render(<ProyectosPage />);
    expect(await screen.findByText("Acceso corporativo Torre A")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Margen real")).not.toBeInTheDocument());
    expect(screen.queryByText("Sin venta")).not.toBeInTheDocument();
  });
  it("el renglón cuyo dinero no le toca dice «Confidencial», no «Sin venta»", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => String(input).includes("/costos/proyectos") ? json({
      proyectos: [
        { id: 1, margen: { importe: 6000, pct: 30 }, semaforoMargen: "verde", sobrecosto: false },
        { id: 2, margen: null, montosOcultos: true },
      ],
    }) : json(FILAS)));
    render(<ProyectosPage />);
    const fila2 = (await screen.findByText("CCTV bodega Cuautlancingo")).closest("tr")!;
    await waitFor(() => expect(within(fila2).getByText("Confidencial")).toBeInTheDocument());
  });
  it("pide todo una vez y esconde los cancelados en «Actuales»", async () => {
    const fetchMock = vi.fn(async () => json(FILAS));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProyectosPage />);

    expect(await screen.findByText("Acceso corporativo Torre A")).toBeInTheDocument();
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("proyectos?incluirCancelados=1");
    expect(screen.getByText("CCTV bodega Cuautlancingo")).toBeInTheDocument();
    expect(screen.queryByText("Red de sucursales Sur")).not.toBeInTheDocument();
    // La fila dice qué sigue y cuánto va.
    const tarjeta = screen.getByText("Acceso corporativo Torre A").closest("tr")!;
    expect(within(tarjeta).getByRole("link", { name: "Acceso corporativo Torre A" })).toHaveAttribute("href", "/erp/proyectos/1");
    expect(within(tarjeta).getByText(/Sigue: Instalación/)).toBeInTheDocument();
    expect(within(tarjeta).getByText("40 %")).toBeInTheDocument();
    expect(within(tarjeta).getByText("según actividades")).toBeInTheDocument();
    expect(within(tarjeta).getByRole("progressbar", { name: "Avance" })).toHaveAttribute("aria-valuenow", "40");
  });

  // «Proyectos actuales y proyectos anteriores» (Adam, lista del 14-12-2026, punto 3.2).
  it("la lista abre en los actuales: lo terminado y lo cancelado viven en «Anteriores»", async () => {
    const terminado = fila(4, "Cableado oficina Centro", { status: "COMPLETED", resumen: { ...fila(0, "").resumen, estadoEtiqueta: "Terminado" } });
    vi.stubGlobal("fetch", vi.fn(async () => json([...FILAS, terminado])));
    const user = userEvent.setup();
    render(<ProyectosPage />);

    expect(await screen.findByText("Acceso corporativo Torre A")).toBeInTheDocument();
    expect(screen.queryByText("Cableado oficina Centro")).not.toBeInTheDocument();
    expect(screen.queryByText("Red de sucursales Sur")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Actuales\s*2$/ })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /^Anteriores\s*2$/ }));
    expect(screen.getByText("Cableado oficina Centro")).toBeInTheDocument();
    expect(screen.getByText("Red de sucursales Sur")).toBeInTheDocument();
    expect(screen.queryByText("Acceso corporativo Torre A")).not.toBeInTheDocument();
  });

  it("«En riesgo» deja solo los que la API marcó en riesgo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    const user = userEvent.setup();
    render(<ProyectosPage />);
    await screen.findByText("Acceso corporativo Torre A");

    // Los chips llevan su conteo: «En riesgo 1».
    await user.click(within(screen.getByRole("group", { name: "Filtrar por semáforo" })).getByRole("button", { name: /^En riesgo/ }));
    expect(screen.queryByText("Acceso corporativo Torre A")).not.toBeInTheDocument();
    expect(screen.getByText("CCTV bodega Cuautlancingo")).toBeInTheDocument();
    expect(screen.getByText("5 días de retraso")).toBeInTheDocument();
  });

  it("los cancelados aparecen al filtrar por ese estado", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(FILAS)));
    const user = userEvent.setup();
    render(<ProyectosPage />);
    await screen.findByText("Acceso corporativo Torre A");

    await user.click(within(screen.getByRole("group", { name: "Filtrar por estado" })).getByRole("button", { name: /^Cancelado/ }));
    expect(screen.getByText("Red de sucursales Sur")).toBeInTheDocument();
    expect(screen.queryByText("Acceso corporativo Torre A")).not.toBeInTheDocument();
  });

  it("si la API falla lo dice y deja reintentar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "Tu rol (vendedor) no puede acceder a GET /api/proyectos" }, 403)));
    render(<ProyectosPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Tu puesto no tiene permiso para hacer esto en proyectos.");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});

/** Servidor que distingue proyectos de clientes: la pestaña «Clientes de proyecto» pide el padrón. */
function servidor(proyectos: unknown[], clientes: unknown[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("ventas/clientes")) return json(clientes);
    return json(proyectos);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const CLIENTES = [
  { id: 20, name: "Cliente 1", legalName: "Cliente Uno SA de CV", taxId: "CUN010101AB1", status: "Activo", serviceClientId: 11 },
  // Alta rápida desde una actividad: solo el nombre, sin datos fiscales y sin proyectos aún.
  { id: 21, name: "Hotel Centro", legalName: null, taxId: null, status: "Activo", serviceClientId: 14 },
];

describe("clientes de proyecto", () => {
  it("pide el padrón de proyecto y lo enseña en su pestaña, con lo que cada cliente tiene abierto", async () => {
    const fetchMock = servidor(FILAS, CLIENTES);
    const user = userEvent.setup();
    render(<ProyectosPage />);
    await screen.findByText("Acceso corporativo Torre A");

    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(
      expect.arrayContaining([expect.stringContaining("ventas/clientes?sector=PROYECTO")]),
    );
    await user.click(screen.getByRole("tab", { name: /Clientes de proyecto/ }));

    const lista = screen.getByRole("list", { name: "Clientes de proyecto" });
    const uno = within(lista).getByText("Cliente 1").closest("li")!;
    expect(within(uno).getByText("1 vigente")).toBeInTheDocument();
    expect(within(uno).getByRole("link", { name: "Acceso corporativo Torre A" })).toHaveAttribute("href", "/erp/proyectos/1");
    expect(within(uno).getByRole("link", { name: /^Nuevo proyecto para / })).toHaveAttribute("href", "/erp/proyectos/nuevo?clienteId=20");

    const hotel = within(lista).getByText("Hotel Centro").closest("li")!;
    expect(within(hotel).getByText("Sin proyectos todavía")).toBeInTheDocument();
    expect(within(hotel).getByText("Alta rápida: faltan sus datos fiscales")).toBeInTheDocument();
    expect(within(hotel).getByRole("link", { name: /^Nuevo proyecto para / })).toHaveAttribute("href", "/erp/proyectos/nuevo?clienteId=21");
  });

  it("«Ver proyectos» de un cliente deja la lista filtrada por él", async () => {
    servidor(FILAS, CLIENTES);
    const user = userEvent.setup();
    render(<ProyectosPage />);
    await screen.findByText("Acceso corporativo Torre A");

    await user.click(screen.getByRole("tab", { name: /Clientes de proyecto/ }));
    const uno = screen.getByText("Cliente 1").closest("li")!;
    await user.click(within(uno).getByRole("button", { name: "Ver proyectos" }));

    expect(await screen.findByText("Acceso corporativo Torre A")).toBeInTheDocument();
    expect(screen.queryByText("CCTV bodega Cuautlancingo")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar filtros" })).toBeInTheDocument();
  });

  it("sin proyectos pero con clientes de proyecto, el vacío lleva a ellos", async () => {
    servidor([], CLIENTES);
    const user = userEvent.setup();
    render(<ProyectosPage />);

    expect(await screen.findByText("Todavía no hay proyectos")).toBeInTheDocument();
    expect(screen.getByText(/Ya hay 2 clientes de proyecto en el padrón/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver clientes de proyecto" }));
    expect(screen.getByRole("list", { name: "Clientes de proyecto" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Nuevo proyecto para / })).toHaveLength(2);
  });

  it("si el padrón no se puede listar, la pantalla es la lista de siempre", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("ventas/clientes") ? json({ message: "sin acceso" }, 403) : json(FILAS),
      ),
    );
    render(<ProyectosPage />);
    await screen.findByText("Acceso corporativo Torre A");
    expect(screen.queryByRole("tab", { name: /Clientes de proyecto/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

/**
 * Clientes actuales y anteriores (puntos 2.3 y 2.7). Adam, 13-12-2026: «Si se desaprueba, pues archivas el cliente…
 * ya cortamos contratos, se archiva… en cuanto acabe el proyecto… proyectos anteriores». La API dice de cada cliente
 * si es actual o anterior y por qué; la pestaña abre en los actuales.
 */
describe("clientes de proyecto · actuales y anteriores", () => {
  const TRES = [
    ...CLIENTES,
    { id: 22, name: "Bodegas del Sur", legalName: "Bodegas del Sur SA", taxId: "BSU010101AB1", status: "Inactivo", serviceClientId: 15 },
  ];
  const SITUACIONES = [
    { salesClientId: 20, serviceClientId: 11, grupo: "ACTUAL", motivo: null, texto: null },
    { salesClientId: 21, serviceClientId: 14, grupo: "ANTERIOR", motivo: "COTIZACION_RECHAZADA", texto: "Su cotización no se aprobó" },
    { salesClientId: 22, serviceClientId: 15, grupo: "ANTERIOR", motivo: "ARCHIVADO", texto: "Archivado" },
  ];

  function servidorConSituacion(clientes: unknown[], situaciones: unknown, estado = 200) {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("proyectos/clientes/situacion")) return json(situaciones, estado);
      if (url.includes("ventas/clientes")) return json(clientes);
      return json(FILAS);
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  async function abrirClientes() {
    const user = userEvent.setup();
    render(<ProyectosPage />);
    await screen.findByText("Acceso corporativo Torre A");
    await user.click(screen.getByRole("tab", { name: /Clientes de proyecto/ }));
    return user;
  }

  it("abre en los actuales; los anteriores viven en su chip y cada uno dice por qué", async () => {
    const fetchMock = servidorConSituacion(TRES, SITUACIONES);
    const user = await abrirClientes();

    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(
      expect.arrayContaining([expect.stringContaining("proyectos/clientes/situacion")]),
    );
    const lista = await screen.findByRole("list", { name: "Clientes de proyecto" });
    await waitFor(() => expect(within(lista).queryByText("Hotel Centro")).not.toBeInTheDocument());
    expect(within(lista).getByText("Cliente 1")).toBeInTheDocument();
    expect(within(lista).queryByText("Bodegas del Sur")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Actuales\s*1$/ })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /^Anteriores\s*2$/ }));
    const anteriores = screen.getByRole("list", { name: "Clientes de proyecto" });
    expect(within(anteriores).queryByText("Cliente 1")).not.toBeInTheDocument();
    expect(within(within(anteriores).getByText("Hotel Centro").closest("li")!).getByText("Su cotización no se aprobó")).toBeInTheDocument();
    expect(within(within(anteriores).getByText("Bodegas del Sur").closest("li")!).getByText("Archivado")).toBeInTheDocument();
  });

  it("los que solo tienen un proyecto por arrancar van en «Programados» y dicen cuándo arranca", async () => {
    servidorConSituacion(TRES, [
      { salesClientId: 20, serviceClientId: 11, grupo: "PROGRAMADO", motivo: null, texto: "Su proyecto arranca el 5 ene 2027" },
      ...SITUACIONES.slice(1),
    ]);
    const user = await abrirClientes();

    // Sin actuales, abre en el primer grupo que tiene a alguien en vez de una lista vacía.
    expect(await screen.findByRole("button", { name: /^Programados\s*1$/ })).toHaveAttribute("aria-pressed", "true");
    const lista = screen.getByRole("list", { name: "Clientes de proyecto" });
    expect(within(within(lista).getByText("Cliente 1").closest("li")!).getByText("Su proyecto arranca el 5 ene 2027")).toBeInTheDocument();
    // Un grupo vacío no pone chip (así son los chips de la plataforma).
    expect(screen.queryByRole("button", { name: /^Actuales/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Anteriores\s*2$/ }));
    expect(within(screen.getByRole("list", { name: "Clientes de proyecto" })).queryByText("Cliente 1")).not.toBeInTheDocument();
  });

  it("la ficha de cada cliente se abre dentro de Proyectos", async () => {
    servidorConSituacion(TRES, SITUACIONES);
    await abrirClientes();

    const uno = (await screen.findByText("Cliente 1")).closest("li")!;
    expect(within(uno).getByRole("link", { name: "Ficha de Cliente 1" })).toHaveAttribute("href", "/erp/proyectos/clientes/20");
  });

  it("si lo que se busca está en el otro grupo, lo dice y lleva a él", async () => {
    servidorConSituacion(TRES, SITUACIONES);
    const user = await abrirClientes();
    await waitFor(() => expect(screen.queryByText("Hotel Centro")).not.toBeInTheDocument());

    await user.type(screen.getByRole("searchbox", { name: "Buscar clientes de proyecto" }), "hotel");
    expect(await screen.findByText("Ningún cliente actual coincide")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver 1 en anteriores" }));

    expect(screen.getByText("Hotel Centro")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Anteriores\s*1$/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("si la situación no llega, solo los inactivos del padrón van a anteriores", async () => {
    servidorConSituacion(TRES, { message: "falló" }, 500);
    const user = await abrirClientes();

    const lista = screen.getByRole("list", { name: "Clientes de proyecto" });
    expect(within(lista).getByText("Cliente 1")).toBeInTheDocument();
    expect(within(lista).getByText("Hotel Centro")).toBeInTheDocument();
    expect(within(lista).queryByText("Bodegas del Sur")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Anteriores\s*1$/ }));
    expect(screen.getByText("Bodegas del Sur")).toBeInTheDocument();
  });

  it("sin clientes anteriores no estorba con chips: la pestaña es la lista de siempre", async () => {
    servidorConSituacion(CLIENTES, [SITUACIONES[0]]);
    await abrirClientes();

    expect(screen.getByRole("list", { name: "Clientes de proyecto" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Anteriores/ })).not.toBeInTheDocument();
  });
});
