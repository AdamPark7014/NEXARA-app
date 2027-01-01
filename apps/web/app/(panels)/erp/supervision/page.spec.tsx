import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CierreDelSupervisor, Coordinador, EquipoSupervision, PersonaCierre, PlanDiario, PlanesResponse, RenglonVisto } from "@/lib/supervision-api";
import SupervisionPage from "./page";

const { api, usuario } = vi.hoisted(() => ({
  usuario: { id: 7, nombre: "Supervisor", roleKey: "dir_operaciones" },
  api: {
    fetchPlanes: vi.fn(),
    fetchCierre: vi.fn(),
    fetchEquipoSupervision: vi.fn(),
    enviarPlan: vi.fn(),
    devolverPlan: vi.fn(),
    programarTodo: vi.fn(),
    guardarRenglon: vi.fn(),
    recordarPlan: vi.fn(),
    decidirMover: vi.fn(),
    entregarCierre: vi.fn(),
  },
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "t", user: usuario }) }));
vi.mock("@/components/excel/ExcelExportadorDinamico", () => ({ default: () => null }));
vi.mock("@/components/ops/NoCumplidasPorReprogramar", () => ({ default: () => null }));
vi.mock("@/components/DictadoBoton", () => ({ default: () => null }));
vi.mock("@/lib/supervision-api", async (real) => ({ ...(await real<typeof import("@/lib/supervision-api")>()), ...api, hoyLocal: () => "2026-12-24" }));

const FECHA = "2026-12-28";
const renglon = (d: Partial<RenglonVisto> = {}): RenglonVisto => ({
  id: "r1",
  personaId: 15,
  personaNombre: "Alejandro",
  actividad: "Instalar cámaras 11 a 20",
  como: "",
  porque: "",
  clienteId: null,
  clienteNombre: "",
  proyectoId: 1,
  proyectoNombre: "Bodega",
  actividadId: null,
  horarioEstimado: "08:30",
  horarioFin: "15:00",
  prioridad: "alta",
  actividadCreadaId: null,
  personaAvatar: null,
  seCancelo: false,
  ausente: false,
  choque: null,
  ...d,
});
const plan = (d: Partial<PlanDiario> = {}): PlanDiario => ({
  id: 3,
  fecha: FECHA,
  texto: "",
  estado: "ENVIADO",
  autorId: 8,
  createdAt: "2026-12-24T23:00:00Z",
  updatedAt: "2026-12-24T23:00:00Z",
  renglones: [renglon()],
  autor: { id: 8, nombre: "Coordinador" },
  supervisor: { id: 7, nombre: "Supervisor" },
  acceso: { programar: true, devolver: true, retomar: false, editar: true, reenviar: false },
  ...d,
});
const coordinador = (d: Partial<Coordinador>): Coordinador => ({
  id: 8,
  nombre: "Coordinador",
  puesto: null,
  avatarUrl: null,
  estado: "ENVIADO",
  planId: 3,
  renglones: 1,
  programados: 0,
  llegoAt: "2026-12-24T23:00:00Z",
  programadoAt: null,
  recordadoAt: null,
  ...d,
});
const planes = (d: Partial<PlanesResponse> = {}): PlanesResponse => ({
  rol: "supervisor",
  direccion: false,
  puedeEnviar: true,
  puedeCerrar: true,
  fecha: FECHA,
  horaPlan: "17:00",
  horaCierre: "18:30",
  planes: [plan()],
  coordinadores: [coordinador({}), coordinador({ id: 4, nombre: "Encargada", estado: "FALTA", planId: null, llegoAt: null })],
  porDecidir: [],
  faltantes: [],
  propios: [],
  ...d,
});
const equipo: EquipoSupervision = {
  equipo: [{ id: 15, nombre: "Alejandro" }],
  otros: [],
  proyectos: [{ id: 1, nombre: "Bodega", cliente: null }],
  clientes: [],
  yaTienen: [],
};
const persona = (userId: number, nombre: string, d: Partial<PersonaCierre> = {}): PersonaCierre => ({
  userId,
  nombre,
  programadas: 0,
  terminadas: 0,
  en_revision: 0,
  no_cumplidas: 0,
  sin_empezar: 0,
  en_curso: 0,
  checo: true,
  retardo: false,
  minutosTarde: 0,
  falta: false,
  actividades: [],
  ...d,
});
const cierre = (d: Partial<CierreDelSupervisor> = {}): CierreDelSupervisor => ({
  rol: "supervisor",
  fecha: "2026-12-24",
  horaCierre: "18:30",
  cierre: null,
  soloLectura: false,
  puedeEntregar: true,
  puedeCorregir: false,
  personas: [persona(1, "Ana", { programadas: 2, terminadas: 1, no_cumplidas: 1 }), persona(2, "Beto")],
  totales: { programadas: 2, terminadas: 1, no_cumplidas: 1, checadas: 2 },
  ...d,
});

// Los datos son de diciembre de 2026: con el reloj real, desde enero las fechas ya dicen el año y los avisos cambian.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T23:30:00Z") }));
afterEach(() => void vi.useRealTimers());

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/erp/supervision");
  usuario.id = 7;
  api.fetchPlanes.mockResolvedValue(planes());
  api.fetchEquipoSupervision.mockResolvedValue(equipo);
  api.fetchCierre.mockResolvedValue(cierre());
});

describe("Supervisión, para quien programa", () => {
  it("abre el plan que llegó y lo programa completo; dice cuáles no se pudieron", async () => {
    api.programarTodo.mockResolvedValue({ resultados: [{ renglonId: "r1", error: "Alejandro ya está en «Biblioteca»." }] });
    render(<SupervisionPage />);
    const tarjeta = await screen.findByRole("region", { name: "Plan de Coordinador" });
    expect(within(tarjeta).getByText("8:30 a 15:00")).toBeInTheDocument();
    await userEvent.click(within(tarjeta).getByRole("button", { name: "Programar todo" }));
    expect(api.programarTodo).toHaveBeenCalledWith("t", 3);
    expect(await within(tarjeta).findByText(/«Instalar cámaras 11 a 20»: Alejandro ya está en «Biblioteca»/)).toBeInTheDocument();
  });

  it("si devolver falla, la nota no se pierde", async () => {
    api.devolverPlan.mockRejectedValueOnce(new Error("Sin conexión"));
    render(<SupervisionPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Devolver el plan" }));
    const dialogo = await screen.findByRole("dialog");
    await userEvent.type(within(dialogo).getByRole("textbox"), "Falta la hora");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Devolver" }));
    await waitFor(() => expect(api.devolverPlan).toHaveBeenCalledWith("t", 3, "Falta la hora"));
    expect(within(screen.getByRole("dialog")).getByRole("textbox")).toHaveValue("Falta la hora");
  });

  it("recuerda solo a quien falta", async () => {
    api.recordarPlan.mockResolvedValue({ recordadoAt: "2026-12-24T23:10:00Z", yaEstaba: false });
    render(<SupervisionPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Recordar a Encargada" }));
    expect(api.recordarPlan).toHaveBeenCalledWith("t", 4, FECHA);
    expect(screen.queryByRole("button", { name: "Recordar a Coordinador" })).toBeNull();
  });

  it("los botones salen de lo que el servidor permite", async () => {
    api.fetchPlanes.mockResolvedValue(planes({ planes: [plan({ acceso: { programar: false, devolver: false, retomar: false, editar: false, reenviar: false } })] }));
    render(<SupervisionPage />);
    await screen.findByRole("region", { name: "Plan de Coordinador" });
    expect(screen.queryByRole("button", { name: "Programar todo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Devolver el plan" })).toBeNull();
  });
});

describe("Supervisión, para quien manda su plan", () => {
  beforeEach(() => {
    usuario.id = 8;
    api.fetchPlanes.mockResolvedValue(planes({ rol: "autor", puedeCerrar: false, planes: [], coordinadores: [] }));
  });

  it("a quien nadie le espera el plan no le pide mandarlo antes de una hora", async () => {
    api.fetchPlanes.mockResolvedValue(planes({ rol: "autor", puedeCerrar: false, seEspera: false, planes: [], coordinadores: [] }));
    const vista = render(<SupervisionPage />);
    expect(await screen.findByText(/No es obligatorio/)).toBeInTheDocument();
    expect(screen.getByText(/^Mi plan · /)).toBeInTheDocument();
    expect(screen.queryByText(/^Supervisión · /)).not.toBeInTheDocument();
    expect(screen.queryByText(/Mándalo antes de/)).not.toBeInTheDocument();
    vista.unmount();
    api.fetchPlanes.mockResolvedValue(planes({ rol: "autor", puedeCerrar: false, planes: [], coordinadores: [] }));
    render(<SupervisionPage />);
    expect(await screen.findByText(/Mándalo antes de las 5:00/)).toBeInTheDocument();
  });

  it("no deja mandar un renglón incompleto y lo que arma sigue ahí al volver", async () => {
    const vista = render(<SupervisionPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Agregar renglón" }));
    const dialogo = await screen.findByRole("dialog");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Agregar" }));
    expect(within(dialogo).getByText("Elige a la persona.")).toBeInTheDocument();
    await userEvent.selectOptions(within(dialogo).getByLabelText(/^Quién/), "15");
    await userEvent.type(within(dialogo).getByLabelText(/^Qué va a hacer/), "Recoger material");
    await userEvent.click(within(dialogo).getByText("Interna"));
    await userEvent.click(within(dialogo).getByRole("button", { name: "Agregar" }));
    expect(await screen.findByRole("button", { name: "Corregir «Recoger material»" })).toBeInTheDocument();

    vista.unmount();
    render(<SupervisionPage />);
    expect(await screen.findByRole("button", { name: "Corregir «Recoger material»" })).toBeInTheDocument();
    api.enviarPlan.mockResolvedValue(plan({ autorId: 8 }));
    await userEvent.click(screen.getByRole("button", { name: "Mandar el plan" }));
    await waitFor(() => expect(api.enviarPlan).toHaveBeenCalledTimes(1));
    expect(api.enviarPlan.mock.calls[0]?.[1]).toMatchObject({ fecha: FECHA, renglones: [{ personaId: 15, actividad: "Recoger material", proyectoId: null }] });
  });

  it("lo devuelto vuelve a la mesa con la nota, sin escribirlo otra vez", async () => {
    const devuelto = plan({ estado: "DEVUELTO", notaSupervisor: "Falta la hora", acceso: { programar: false, devolver: false, retomar: false, editar: false, reenviar: true } });
    api.fetchPlanes.mockResolvedValue(planes({ rol: "autor", puedeCerrar: false, planes: [devuelto], propios: [devuelto], coordinadores: [] }));
    render(<SupervisionPage />);
    expect(await screen.findByText(/«Falta la hora»/)).toBeInTheDocument();
    expect(await screen.findByText("Instalar cámaras 11 a 20")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver a mandarlo" })).toBeEnabled();
  });

  it("quien lleva el proyecto decide si la persona se mueve", async () => {
    const choque = { proyecto: "Bodega", titulo: "Canalización", actividadId: 9, deciden: [{ id: 8, nombre: "Coordinador" }], resuelto: false, negado: false, decidio: null, puedoDecidir: true };
    api.fetchPlanes.mockResolvedValue(
      planes({ rol: "autor", puedeEnviar: false, puedeCerrar: false, planes: [], coordinadores: [], porDecidir: [{ planId: 5, autor: "Encargada", renglon: renglon({ id: "x", choque: choque as RenglonVisto["choque"] }) }] }),
    );
    api.decidirMover.mockResolvedValue({});
    render(<SupervisionPage />);
    await userEvent.click(await screen.findByRole("button", { name: "No se mueve" }));
    expect(api.decidirMover).toHaveBeenCalledWith("t", 5, "x", false);
  });
});

describe("Cierre del día", () => {
  it("lo entrega con su comentario; quien no tenía nada va junto", async () => {
    api.entregarCierre.mockResolvedValue({ id: 1 });
    render(<SupervisionPage />);
    const comentario = await screen.findByLabelText(/Comentario para dirección/);
    expect(screen.getByText("Sin actividades")).toBeInTheDocument();
    await userEvent.type(comentario, "Se movió por lluvia");
    await userEvent.click(screen.getByRole("button", { name: "Entregar a dirección" }));
    expect(api.entregarCierre).toHaveBeenCalledWith("t", { fecha: "2026-12-24", comentario: "Se movió por lluvia" });
  });

  it("un encargado ve a su gente pero no entrega", async () => {
    window.history.replaceState(null, "", "/erp/supervision?vista=cierre");
    api.fetchPlanes.mockResolvedValue(planes({ puedeCerrar: false }));
    api.fetchCierre.mockResolvedValue(cierre({ soloLectura: true, puedeEntregar: false }));
    render(<SupervisionPage />);
    expect(await screen.findByText("El cierre a dirección lo entrega el supervisor general.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Entregar a dirección" })).toBeNull();
  });
});
