/**
 * Costos: las pantallas pintan lo que manda la API, ligar funciona y se deshace, y quien no debe ver
 * sueldos no los ve.
 */
import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HorasSinProyecto from "@/app/(panels)/erp/costos/page";
import CostosPorProyecto from "@/app/(panels)/erp/costos/por-proyecto/page";
import TarifasDeCosto from "@/app/(panels)/erp/costos/tarifas/page";
import { usePuedeVerCostos } from "@/components/costos/piezas";
import SeccionCostos from "@/app/(panels)/erp/proyectos/_componentes/SeccionCostos";
import { normalizeLegacyPath } from "@/lib/legacy-path-remap";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/erp/costos",
  useSearchParams: () => new URLSearchParams(""),
}));

const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock("@/components/Toast", () => ({ toast: avisos }));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({
    user: { id: 9, nombre: "Coordina", email: "c@nexara.com.mx", role: "coord_operaciones", roleKey: "coord_operaciones", token: "jwt", permissions: [], isSuperAdmin: false },
    token: "jwt",
    isContextReady: true,
  }),
}));

type Ruta = { metodo?: string; incluye: string; status?: number; body: unknown };
let rutas: Ruta[] = [];
const llamadas: Array<{ url: string; metodo: string; body: unknown }> = [];

function servir(...r: Ruta[]) {
  rutas = r;
}

// Los datos son de diciembre de 2026: con el reloj real, desde enero las fechas ya dicen el año y los avisos cambian.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T18:00:00Z") }));
afterEach(() => void vi.useRealTimers());

beforeEach(() => {
  llamadas.length = 0;
  Object.values(avisos).forEach((f) => f.mockClear());
  window.history.replaceState(null, "", "/erp/costos");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const metodo = (init?.method ?? "GET").toUpperCase();
      llamadas.push({ url: String(url), metodo, body: init?.body ? JSON.parse(String(init.body)) : null });
      const r = rutas.find((x) => String(url).includes(x.incluye) && (x.metodo ?? "GET") === metodo);
      if (!r) return new Response(JSON.stringify({ ok: true }), { status: 200 });
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
    }),
  );
});

const ACCESO_LIGA = { incluye: "/costos/acceso", body: { veTodo: false, puedeLigar: true } };
const ACCESO_TODO = { incluye: "/costos/acceso", body: { veTodo: true, puedeLigar: true } };
const SIN_ACCESO = { incluye: "/costos/acceso", body: { veTodo: false, puedeLigar: false } };

const persona = (id: number, nombre: string) => ({ id, nombre, avatarUrl: null });
const BANDEJA = {
  periodo: "este-mes",
  mes: { anio: 2026, mes: 12 },
  resumen: { horasTotal: 100, horasLigadas: 20, horasPorLigar: 80, actividades: 2, pctLigado: 20, conSugerencia: 1, ligadasAMano: 0 },
  iaDisponible: true,
  filas: [
    {
      activityId: 50,
      folio: "A-50",
      titulo: "Colocar cámaras en acceso principal",
      coreKind: "tarea",
      cliente: "Bodegas Luna",
      horas: 38,
      personas: 2,
      dias: 3,
      gente: [persona(7, "Ana Ruiz"), persona(8, "Beto Gil")],
      inicio: "2026-12-10T15:00:00.000Z",
      fin: "2026-12-14T18:00:00.000Z",
      dia: "2026-12-10",
      ultimoDia: "2026-12-14",
      sugerencia: { tipo: "PROYECTO", id: 9, nombre: "CCTV Bodega Norte", motivo: "Es del mismo cliente", fuente: "REGLA" },
    },
    {
      activityId: 51,
      folio: "A-51",
      titulo: "Apoyo en sitio",
      coreKind: "tarea",
      cliente: null,
      horas: 8,
      personas: 1,
      dias: 1,
      gente: [persona(8, "Beto Gil")],
      inicio: "2026-12-15T15:00:00.000Z",
      fin: "2026-12-15T23:00:00.000Z",
      dia: "2026-12-15",
      ultimoDia: "2026-12-15",
      sugerencia: null,
    },
  ],
  candidatos: [
    { tipo: "PROYECTO", id: 9, nombre: "CCTV Bodega Norte", cliente: "Bodegas Luna" },
    { tipo: "COTIZACION", id: 42, nombre: "NEX-0042 · Acceso", cliente: "Colegio Andes", estado: "APPROVED" },
  ],
};
const SIN = (id: number, resumen = {}) => ({ ...BANDEJA, resumen: { ...BANDEJA.resumen, actividades: 1, ...resumen }, filas: BANDEJA.filas.filter((f) => f.activityId !== id) });
const { sugerencia: _s, ...DE_ANTES } = BANDEJA.filas[0];
const LIGADAS = {
  periodo: "este-mes",
  mes: BANDEJA.mes,
  total: 1,
  filas: [{ ...DE_ANTES, liga: { tipo: "PROYECTO", id: 9, nombre: "CCTV Bodega Norte", por: "Persona Coordina", cuando: "2026-12-23T18:00:00.000Z" } }],
};
const panel = () => screen.getByRole("complementary", { name: "A dónde va la actividad elegida" });
const post = (id: number) => llamadas.find((l) => l.metodo === "POST" && l.url.endsWith(`/por-ligar/${id}`));

/** Como la usa Proyectos: el enlace sale solo si puede. */
function EntradaACostos() {
  return usePuedeVerCostos() ? <a href="/erp/costos">Horas sin proyecto</a> : null;
}

describe("Entrada desde Proyectos", () => {
  it("sale a quien puede ligar horas", async () => {
    servir(ACCESO_LIGA);
    render(<EntradaACostos />);
    expect(await screen.findByRole("link", { name: "Horas sin proyecto" })).toHaveAttribute("href", "/erp/costos");
  });

  it("a quien no puede no le sale una puerta que se le va a cerrar", async () => {
    servir(SIN_ACCESO);
    const { container } = render(<EntradaACostos />);
    await waitFor(() => expect(llamadas.some((l) => l.url.includes("/costos/acceso"))).toBe(true));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Horas sin proyecto", () => {
  it("dice cuando la lista no trae todas las actividades", async () => {
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: { ...BANDEJA, resumen: { ...BANDEJA.resumen, actividades: 295 } } });
    render(<HorasSinProyecto />);
    expect(await screen.findByText(/Se ven las 2 más antiguas de 295/)).toBeInTheDocument();
  });

  it("enseña quién la trabajó, cuándo y a dónde se sugiere", async () => {
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: BANDEJA });
    render(<HorasSinProyecto />);
    expect(await screen.findByRole("button", { name: "Colocar cámaras en acceso principal" })).toBeInTheDocument();
    expect(screen.getByText("Ana Ruiz y 1 más · 10 al 14 dic · 3 días · Bodegas Luna")).toBeInTheDocument();
    expect(screen.getByText("Beto Gil · 15 dic · 9:00 a 17:00")).toBeInTheDocument();
    expect(screen.getByText("trabajadas en diciembre")).toBeInTheDocument();
    expect(screen.getByText("80 h")).toBeInTheDocument();
    // La sugirió una regla: no se le atribuye a la IA.
    expect(screen.getByText(/Se sugiere:/)).toBeInTheDocument();
    expect(screen.queryByText(/La IA sugiere/)).not.toBeInTheDocument();
    expect(llamadas.some((l) => l.url.includes("periodo=este-mes"))).toBe(true);
  });

  it("aceptar liga con lo sugerido, sigue con la de abajo y se deshace", async () => {
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: BANDEJA });
    const user = userEvent.setup();
    render(<HorasSinProyecto />);
    const aceptar = await screen.findByRole("button", { name: /^Aceptar CCTV Bodega Norte/ });
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: SIN(50, { horasPorLigar: 42 }) });
    await user.click(aceptar);
    await waitFor(() => expect(post(50)?.body).toEqual({ tipo: "PROYECTO", id: 9 }));
    expect(await screen.findByText("42 h")).toBeInTheDocument();
    expect(within(panel()).getByText(/Apoyo en sitio · 8 h de Beto Gil/)).toBeInTheDocument();

    const aviso = avisos.success.mock.calls[0][0];
    expect(aviso.message).toBe("«Colocar cámaras en acceso principal» quedó en CCTV Bodega Norte.");
    aviso.onUndo();
    await waitFor(() => expect(llamadas.some((l) => l.metodo === "DELETE" && l.url.endsWith("/por-ligar/50"))).toBe(true));
  });

  it("al lado se busca y se elige a dónde va; lo sugerido llega marcado pero ligar es un clic aparte", async () => {
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: BANDEJA });
    const user = userEvent.setup();
    render(<HorasSinProyecto />);
    await screen.findByRole("button", { name: "Apoyo en sitio" });
    expect(within(panel()).getByRole("radio", { name: /CCTV Bodega Norte/ })).toBeChecked();
    expect(post(50)).toBeUndefined();

    await user.click(screen.getByRole("button", { name: "Elegir a dónde va Apoyo en sitio" }));
    expect(within(panel()).getByRole("button", { name: "Ligar" })).toBeDisabled();
    await user.type(screen.getByLabelText("Buscar proyecto, cotización o cliente"), "andes");
    expect(within(panel()).queryByRole("radio", { name: /CCTV Bodega Norte/ })).not.toBeInTheDocument();
    await user.click(within(panel()).getByRole("radio", { name: /NEX-0042/ }));
    expect(within(panel()).getByText("Cotización aceptada · Colegio Andes")).toBeInTheDocument();
    await user.click(within(panel()).getByRole("button", { name: "Ligar" }));
    await waitFor(() => expect(post(51)?.body).toEqual({ tipo: "COTIZACION", id: 42 }));
  });

  it("también se marca como trabajo interno", async () => {
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: BANDEJA });
    const user = userEvent.setup();
    render(<HorasSinProyecto />);
    await user.click(await screen.findByRole("button", { name: "Apoyo en sitio" }));
    await user.click(within(panel()).getByRole("button", { name: "Es trabajo interno" }));
    await waitFor(() => expect(post(51)?.body).toEqual({ tipo: "INTERNA", id: null }));
  });

  it("lo ya ligado se corrige: se cambia a propósito o regresa a las que faltan", async () => {
    servir(
      ACCESO_LIGA,
      { incluye: "/costos/por-ligar/ligadas", body: LIGADAS },
      { incluye: "/costos/por-ligar?", body: { ...BANDEJA, resumen: { ...BANDEJA.resumen, ligadasAMano: 1 } } },
    );
    const user = userEvent.setup();
    render(<HorasSinProyecto />);
    await user.click(await screen.findByRole("button", { name: /Ya ligadas/ }));
    expect(await screen.findByText(/Persona Coordina, 23 dic/)).toBeInTheDocument();
    expect(within(panel()).getByText("¿A dónde la cambias?")).toBeInTheDocument();
    // Donde ya está no se vuelve a ligar.
    expect(within(panel()).getByRole("button", { name: "Ligar" })).toBeDisabled();
    await user.click(within(panel()).getByRole("radio", { name: /NEX-0042/ }));
    await user.click(within(panel()).getByRole("button", { name: "Ligar" }));
    await waitFor(() => expect(post(50)?.body).toEqual({ tipo: "COTIZACION", id: 42, cambiar: true }));

    await user.click(await screen.findByRole("button", { name: /Deshacer la liga/ }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === "DELETE" && l.url.endsWith("/por-ligar/50"))).toBe(true));
  });

  it("si otra persona ya la ligó, dice lo que contestó el servidor y vuelve a leer", async () => {
    servir(
      ACCESO_LIGA,
      { incluye: "/costos/por-ligar?", body: BANDEJA },
      { metodo: "POST", incluye: "/costos/por-ligar/50", status: 409, body: { message: "Persona Cinco ya la ligó." } },
    );
    const user = userEvent.setup();
    render(<HorasSinProyecto />);
    await user.click(await screen.findByRole("button", { name: /^Aceptar/ }));
    await waitFor(() => expect(avisos.error).toHaveBeenCalledWith("Persona Cinco ya la ligó."));
    await waitFor(() => expect(llamadas.filter((l) => l.url.includes("/por-ligar?")).length).toBe(2));
  });

  it("quien coordina no ve dinero; quien ve costos, lo que falta por ligar y las horas sin sueldo", async () => {
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: BANDEJA });
    const { container, unmount } = render(<HorasSinProyecto />);
    await screen.findByRole("button", { name: "Apoyo en sitio" });
    expect(container.textContent).not.toMatch(/\$/);
    expect(screen.getByText("con sugerencia lista")).toBeInTheDocument();
    unmount();

    const conDinero = { ...BANDEJA, resumen: { ...BANDEJA.resumen, costoPorLigar: 9880, horasSinTarifa: 12 }, filas: BANDEJA.filas.map((f) => ({ ...f, costo: 4940 })) };
    servir(ACCESO_TODO, { incluye: "/costos/por-ligar?", body: conDinero });
    render(<HorasSinProyecto />);
    expect(await screen.findByText("$9,880")).toBeInTheDocument();
    expect(screen.getByText("sin contar 12 h de gente sin sueldo capturado")).toBeInTheDocument();
    expect(screen.getAllByText("$4,940")).toHaveLength(2);
  });

  it("sin sueldos capturados no dice que costó cero", async () => {
    const sin = { ...BANDEJA, resumen: { ...BANDEJA.resumen, costoPorLigar: 0, horasSinTarifa: 80 }, filas: BANDEJA.filas.map((f) => ({ ...f, costo: 0 })) };
    servir(ACCESO_TODO, { incluye: "/costos/por-ligar?", body: sin });
    const { container } = render(<HorasSinProyecto />);
    expect(await screen.findByText("falta capturar los sueldos")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\$0/);
  });

  it.each([
    [{ consultadas: 5, sugeridas: 3, quedan: 0, fallo: false }, "success", /revisó 5 actividades y sugirió 3/],
    [{ consultadas: 25, sugeridas: 9, quedan: 40, fallo: false }, "success", /Quedan 40 por revisar/],
    [{ consultadas: 0, sugeridas: 0, quedan: 0, fallo: false }, "info", /ya revisó todas/],
    [{ consultadas: 0, sugeridas: 0, quedan: 7, fallo: true }, "error", /no contestó/],
  ] as const)("sugerir con IA dice lo que pasó: %o", async (respuesta, tono, texto) => {
    servir(
      ACCESO_LIGA,
      { incluye: "/costos/por-ligar?", body: BANDEJA },
      { metodo: "POST", incluye: "/costos/por-ligar/sugerir", body: { ...respuesta, iaDisponible: true } },
    );
    const user = userEvent.setup();
    render(<HorasSinProyecto />);
    await user.click(await screen.findByRole("button", { name: "Sugerir con IA" }));
    await waitFor(() => expect(avisos[tono]).toHaveBeenCalledWith(expect.stringMatching(texto)));
  });

  it("sin IA no ofrece el botón", async () => {
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: { ...BANDEJA, iaDisponible: false } });
    render(<HorasSinProyecto />);
    await screen.findByRole("button", { name: "Apoyo en sitio" });
    expect(screen.queryByRole("button", { name: "Sugerir con IA" })).not.toBeInTheDocument();
  });

  it("quien no coordina ve un aviso y no se pide la bandeja", async () => {
    servir(SIN_ACCESO);
    render(<HorasSinProyecto />);
    expect(await screen.findByText(/dirección, contabilidad y coordinación/)).toBeInTheDocument();
    expect(llamadas.some((l) => l.url.includes("/por-ligar"))).toBe(false);
  });

  it("dice el error del servidor y deja reintentar", async () => {
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", status: 500, body: { message: "Se cayó la base" } });
    const user = userEvent.setup();
    render(<HorasSinProyecto />);
    expect(await screen.findByText("Se cayó la base")).toBeInTheDocument();
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: BANDEJA });
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("button", { name: "Apoyo en sitio" })).toBeInTheDocument();
    expect(screen.queryByText("Se cayó la base")).not.toBeInTheDocument();
  });

  it("un mes limpio lo dice y ofrece ver los demás", async () => {
    const limpia = { ...BANDEJA, resumen: { ...BANDEJA.resumen, horasPorLigar: 0, horasLigadas: 100, pctLigado: 100, actividades: 0, conSugerencia: 0 }, filas: [] };
    servir(ACCESO_LIGA, { incluye: "/costos/por-ligar?", body: limpia });
    const user = userEvent.setup();
    render(<HorasSinProyecto />);
    expect(await screen.findByText("Nada por ligar en diciembre")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver todos los meses" }));
    await waitFor(() => expect(llamadas.some((l) => l.url.includes("periodo=todo"))).toBe(true));
  });
});

const TARIFAS = {
  anio: 2026,
  parametros: {
    anio: 2026,
    ps: 0.25,
    psValidado: false,
    otrosDias: 3,
    aguinaldoDias: 15,
    primaVacacional: 0.25,
    kh: 0.03,
    ks: 0.01,
    indirectoPct: null,
    tasaInteres: null,
    notas: null,
    guardado: false,
    actualizadoEn: null,
  },
  factor: { tp: 383, tl: 239, tpTl: 1.6025, fsr: 2.0031, diasHabiles: 261, festivosEnDiaHabil: 7, vacacionesDias: 12 },
  categorias: [
    { id: 1, clave: "INSTALADOR", nombre: "Instalador", tipo: "DIRECTO", activo: true, sueldoSemanalRef: null, personas: 1, costoHora: 125.19, origenTarifa: "PROMEDIO" },
  ],
  personas: [
    { userId: 7, nombre: "Persona Siete", puesto: "Técnico Instalador", categoriaId: 1, categoriaAsignada: false, psPropio: null, sueldoSemanal: 3500, vacacionesDias: 12, fsr: 2.0031, costoHora: 125.19, sinSueldo: false },
    { userId: 8, nombre: "Persona Ocho", puesto: "Técnico", categoriaId: null, categoriaAsignada: false, psPropio: null, sueldoSemanal: 0, vacacionesDias: 12, fsr: 2.0031, costoHora: 0, sinSueldo: true },
  ],
  equipos: [
    {
      id: 3,
      tipo: "VEHICULO",
      nombre: "Camioneta",
      unidad: "KM",
      valor: 480000,
      vidaUnidades: 200000,
      unidadesAnio: 30000,
      tarifa: { d: 1.62, im: 1.224, sm: 0.408, mn: 0.972, co: 2.7222, lb: 0.12, n: 0.24, otros: 0, fijos: 4.224, consumos: 3.0822, total: 7.31 },
    },
  ],
  vehiculos: [{ id: 1, nombre: "Camioneta", placas: "ABC" }],
  herramientas: [],
  avisos: { psSinValidar: true, personasSinSueldo: 1, personasSinCategoria: 1, vehiculosSinFicha: 0 },
};

describe("Tarifas de costo", () => {
  it("pinta el factor, las tarifas y avisa que son provisionales", async () => {
    servir(ACCESO_TODO, { incluye: "/costos/tarifas", body: TARIFAS });
    render(<TarifasDeCosto />);
    expect(await screen.findByText("383 ÷ 239")).toBeInTheDocument();
    expect(screen.getAllByText("2.00").length).toBeGreaterThan(0);
    expect(screen.getByText(/Cifras provisionales/)).toBeInTheDocument();
    expect(screen.getByText(/1 persona no tiene/)).toBeInTheDocument();
    expect(screen.getAllByText("$125.19").length).toBeGreaterThan(0);
    expect(screen.getByText(/\$7\.31 \/ km/)).toBeInTheDocument();
    expect(screen.getByText("Sin capturar", { selector: "td" })).toBeInTheDocument();
  });

  it("guardar manda porcentajes como fracción", async () => {
    servir(
      ACCESO_TODO,
      { incluye: "/costos/tarifas", body: TARIFAS },
      { metodo: "PUT", incluye: "/costos/parametros/", body: TARIFAS.parametros },
    );
    const user = userEvent.setup();
    render(<TarifasDeCosto />);
    const ps = await screen.findByLabelText(/Cuotas IMSS e Infonavit/);
    await user.clear(ps);
    await user.type(ps, "28.5");
    await user.click(screen.getByLabelText(/ya las confirmó la contadora/));
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      const put = llamadas.find((l) => l.metodo === "PUT");
      expect(put?.body).toMatchObject({ ps: 0.285, psValidado: true, kh: 0.03 });
    });
  });

  it("recalcular dice lo que pasó", async () => {
    servir(
      ACCESO_TODO,
      { incluye: "/costos/tarifas", body: TARIFAS },
      { metodo: "POST", incluye: "/costos/recalcular", body: { creados: 3, actualizados: 2, borrados: 1, total: 40 } },
    );
    const user = userEvent.setup();
    render(<TarifasDeCosto />);
    await user.click(await screen.findByRole("button", { name: "Recalcular el libro" }));
    await waitFor(() => expect(avisos.success).toHaveBeenCalledWith(expect.stringMatching(/40 renglones \(3 nuevos, 2 cambiados, 1 quitados\)/)));
  });

  it("quitar un equipo se puede deshacer, y si el servidor no deja se dice", async () => {
    servir(ACCESO_TODO, { incluye: "/costos/tarifas", body: TARIFAS });
    const user = userEvent.setup();
    render(<TarifasDeCosto />);
    await user.click(await screen.findByRole("button", { name: "Quitar Camioneta" }));
    await waitFor(() => expect(avisos.success).toHaveBeenCalled());
    avisos.success.mock.calls[0][0].onUndo();
    await waitFor(() => expect(llamadas.find((l) => l.metodo === "PATCH" && l.url.endsWith("/fichas/3"))?.body).toEqual({ activo: true }));

    servir(ACCESO_TODO, { incluye: "/costos/tarifas", body: TARIFAS }, { metodo: "DELETE", incluye: "/costos/fichas/3", status: 403, body: { message: "Solo dirección y contabilidad" } });
    await user.click(await screen.findByRole("button", { name: "Quitar Camioneta" }));
    await waitFor(() => expect(avisos.error).toHaveBeenCalledWith("Solo dirección y contabilidad"));
  });

  it("cambiar la categoría de alguien no borra lo que se escribía en los parámetros", async () => {
    servir(ACCESO_TODO, { incluye: "/costos/tarifas", body: TARIFAS });
    const user = userEvent.setup();
    render(<TarifasDeCosto />);
    const ps = await screen.findByLabelText(/Cuotas IMSS e Infonavit/);
    await user.clear(ps);
    await user.type(ps, "28.5");
    await user.selectOptions(screen.getByLabelText("Categoría de Persona Ocho"), "1");
    await waitFor(() => expect(avisos.success).toHaveBeenCalledWith("Categoría guardada."));
    expect(screen.getByLabelText(/Cuotas IMSS e Infonavit/)).toHaveValue("28.5");
  });

  it("quien no es CEO ni contadora no pide tarifas ni ve sueldos", async () => {
    servir(ACCESO_LIGA);
    const { container } = render(<TarifasDeCosto />);
    expect(await screen.findByText(/dirección y contabilidad/)).toBeInTheDocument();
    expect(llamadas.some((l) => l.url.includes("/costos/tarifas"))).toBe(false);
    expect(container.textContent).not.toMatch(/\$/);
  });
});

describe("Por proyecto", () => {
  const LISTA = {
    proyectos: [
      {
        id: 9,
        titulo: "CCTV Bodega Norte",
        estado: "ACTIVE",
        cliente: "Bodegas Luna",
        cotizacion: "NEX-0042",
        venta: 275000,
        costo: 224600,
        real: { MATERIAL: 146300, MANO_OBRA: 52100, VEHICULO: 6900, HERRAMIENTA: 2100, VIATICO_GASTO: 9200, SUBCONTRATO: 8000 },
        margen: { importe: 18956, pct: 6.9 },
      },
    ],
    cotizacionesSinProyecto: [
      { id: 42, folio: "NEX-0042", nombre: "Control de acceso", clienteId: 7, costo: 1500, real: {} },
    ],
    manoDeObra: { horas: 100, importe: 10000, horasSinLigar: 80, importeSinLigar: 8000, horasInternas: 5, importeInterno: 500 },
  };

  it("manda al listado único de Proyectos y ofrece crear el proyecto de la cotización ganada", async () => {
    servir(ACCESO_TODO, { incluye: "/costos/proyectos", body: LISTA });
    render(<CostosPorProyecto />);
    // Ola 2: el margen por proyecto vive en el listado único /erp/proyectos, no en una tabla aparte.
    expect(await screen.findByRole("link", { name: /crear proyecto/ })).toHaveAttribute(
      "href",
      "/erp/proyectos/nuevo?cotizacionId=42&clienteId=7",
    );
    expect(screen.getByRole("link", { name: "Ver proyectos y margen real" })).toHaveAttribute("href", "/erp/proyectos");
    expect(screen.queryByText("CCTV Bodega Norte")).not.toBeInTheDocument();
  });

  it("ninguna pestaña de Costos la desvía el mapa de rutas heredadas", async () => {
    servir(ACCESO_TODO, { incluye: "/costos/proyectos", body: LISTA });
    render(<CostosPorProyecto />);
    await screen.findByRole("link", { name: /crear proyecto/ });
    for (const nombre of ["Horas sin proyecto", "Por proyecto", "Tarifas de costo"]) {
      const href = screen.getByRole("link", { name: nombre }).getAttribute("href")!;
      expect(normalizeLegacyPath(href)).toBe(href);
    }
  });

  it("solo CEO y contadora", async () => {
    servir(ACCESO_LIGA);
    render(<CostosPorProyecto />);
    expect(await screen.findByText(/dirección y contabilidad/)).toBeInTheDocument();
    expect(llamadas.some((l) => l.url.includes("/costos/proyectos"))).toBe(false);
  });
});

describe("Pestaña Costos del proyecto", () => {
  const PROYECTO = { id: 9, resumen: { avance: { porcentaje: 92 } } } as never;
  const DETALLE = {
    proyecto: { id: 9, titulo: "CCTV", cotizacion: "NEX-0042", cotizacionId: 42 },
    venta: 275000,
    avance: 92,
    rubros: [
      { rubro: "MATERIAL", etiqueta: "Equipos y material", cotizado: 142000, real: 146300 },
      { rubro: "MANO_OBRA", etiqueta: "Mano de obra", cotizado: 38400, real: 52100 },
    ],
    directo: { cotizado: 180400, real: 198400 },
    indirecto: { pct: 0.14, cotizado: 25256, real: 27776 },
    margen: { cotizado: { importe: 69344, pct: 25.2 }, hoy: { importe: 48824, pct: 17.8 } },
    manoDeObra: { horas: 416, categorias: [{ categoria: "Instalador", horas: 312, importe: 39060 }] },
    avisos: {
      sinCotizacion: false,
      sinVenta: false,
      partidasSinCosto: 2,
      partidas: 10,
      indirectoSinCapturar: false,
      sesionesSinSueldo: 1,
      sesionesRecortadas: 3,
      salidasSinCosto: 0,
      psSinValidar: true,
    },
    acceso: { detalle: true },
  };

  it("pinta cotizado contra real, el porcentaje y los avisos", async () => {
    servir({ incluye: "/costos/proyectos/9", body: DETALLE });
    render(<SeccionCostos proyecto={PROYECTO} token="jwt" />);
    expect(await screen.findByText("Equipos y material")).toBeInTheDocument();
    expect(screen.getByText("136 %")).toBeInTheDocument();
    expect(screen.getByText("$69,344 · 25.2 %")).toBeInTheDocument();
    expect(screen.getByText("$48,824 · 17.8 %")).toBeInTheDocument();
    expect(screen.getByText("92 %")).toBeInTheDocument();
    expect(screen.getByText(/Instalador · 312 h/)).toBeInTheDocument();
    expect(screen.getByText(/2 de 10 partidas no traen costo/)).toBeInTheDocument();
    expect(screen.getByText(/1 sesión vale cero/)).toBeInTheDocument();
    expect(screen.getByText(/3 relojes los cerró el sistema: cuentan a lo mucho una jornada/)).toBeInTheDocument();
  });

  it("enseña los viajes del proyecto y de qué se compone lo que costaron", async () => {
    const vehiculos = {
      km: 412,
      importe: 3061,
      otros: 480,
      viajes: [{ fecha: "2026-10-28", actividad: "Instalación de cámaras", vehiculo: "Frontier", km: 156, importe: 1159 }],
      desglose: [
        { nombre: "gasolina", importe: 1174 },
        { nombre: "desgaste", importe: 667 },
      ],
    };
    servir({ incluye: "/costos/proyectos/9", body: { ...DETALLE, vehiculos } });
    render(<SeccionCostos proyecto={PROYECTO} token="jwt" />);
    expect(await screen.findByText("Vehículos en este proyecto")).toBeInTheDocument();
    expect(screen.getByText(/412 km · \$3,541/)).toBeInTheDocument();
    expect(screen.getByText("Instalación de cámaras")).toBeInTheDocument();
    expect(screen.getByText("Casetas y gasolina sin vehículo")).toBeInTheDocument();
    expect(screen.getByText(/gasolina \$1,174, desgaste \$667/)).toBeInTheDocument();
  });

  it("sin viajes no enseña la tarjeta de vehículos", async () => {
    servir({ incluye: "/costos/proyectos/9", body: { ...DETALLE, vehiculos: { km: 0, importe: 0, otros: 0, viajes: [], desglose: [] } } });
    render(<SeccionCostos proyecto={PROYECTO} token="jwt" />);
    expect(await screen.findByText("Equipos y material")).toBeInTheDocument();
    expect(screen.queryByText("Vehículos en este proyecto")).not.toBeInTheDocument();
  });

  it("los avisos concuerdan cuando es uno solo", async () => {
    const avisos = { ...DETALLE.avisos, partidasSinCosto: 1, sesionesRecortadas: 1, salidasSinCosto: 1 };
    servir({ incluye: "/costos/proyectos/9", body: { ...DETALLE, avisos } });
    render(<SeccionCostos proyecto={PROYECTO} token="jwt" />);
    expect(await screen.findByText(/1 de 10 partidas no trae costo/)).toBeInTheDocument();
    expect(screen.getByText(/1 reloj lo cerró el sistema: cuenta a lo mucho una jornada/)).toBeInTheDocument();
    expect(screen.getByText(/1 salida de almacén no trae costo: vale cero/)).toBeInTheDocument();
  });

  it("sin detalle no enseña el importe por categoría", async () => {
    servir({ incluye: "/costos/proyectos/9", body: { ...DETALLE, manoDeObra: { horas: 416, categorias: null }, acceso: { detalle: false } } });
    render(<SeccionCostos proyecto={PROYECTO} token="jwt" />);
    expect(await screen.findByText(/es de dirección y contabilidad/)).toBeInTheDocument();
    expect(screen.queryByText(/Instalador/)).not.toBeInTheDocument();
  });

  it("si la API dice que no, lo dice sin tronar", async () => {
    servir({ incluye: "/costos/proyectos/9", status: 403, body: { message: "No disponible para tu perfil" } });
    render(<SeccionCostos proyecto={PROYECTO} token="jwt" />);
    expect(await screen.findByText("No disponible para tu perfil")).toBeInTheDocument();
  });
});
