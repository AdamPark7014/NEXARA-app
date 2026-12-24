import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { api, bajas, replace, aviso } = vi.hoisted(() => ({
  replace: vi.fn(),
  aviso: { success: vi.fn(), error: vi.fn() },
  bajas: { listarBajas: vi.fn(), decidirBaja: vi.fn(), solicitarBaja: vi.fn() },
  api: {
    cargarTablero: vi.fn(),
    cargarPersonal: vi.fn(),
    abrirIncidencia: vi.fn(),
    decidirIncidencia: vi.fn(),
    responderDescuento: vi.fn(),
    pedirVersion: vi.fn(),
    reabrirIncidencia: vi.fn(),
    registrarIncidencia: vi.fn(),
    importarIncidencias: vi.fn(),
    porPasarANomina: vi.fn(),
    pasarSemanaANomina: vi.fn(),
    hoyMx: vi.fn(),
  },
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "t", user: { id: 24, roleKey: "rh" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/erp/hr/incidencias" }));
vi.mock("@/components/Toast", () => ({ toast: aviso }));
vi.mock("@/lib/delegated-users-api", async (real) => ({ ...(await real<typeof import("@/lib/delegated-users-api")>()), ...bajas }));
vi.mock("@/lib/incidencias-rh", async (real) => ({ ...(await real<typeof import("@/lib/incidencias-rh")>()), ...api }));

import IncidenciasPage from "./page";

const PERSONA = { id: 10, nombre: "Rubén Ayala", avatarUrl: null, puesto: "Técnico de campo", jefe: "Mariana Estrada" };
const SITUACION = {
  decidir: { clave: "POR_DECIDIR", texto: "Por decidir", tono: "warning" },
  direccion: { clave: "CON_DIRECCION", texto: "Con Dirección", tono: "info" },
  cerrada: { clave: "CERRADA", texto: "Solo registro", tono: "neutral" },
};
const fila = (id: number, titulo: string, situacion: object, d = {}) => ({
  id, titulo, fecha: "2026-12-22", tipo: "OTRO", asunto: "OTRO", origen: "RH", levanto: "la levantó Almacén", cantidad: null, monto: null, persona: PERSONA, situacion, versionPedida: false, conVersion: false, ...d,
});
const FILAS = [fila(1, "Rotomartillo sin regresar", SITUACION.decidir), fila(2, "Sin checada de entrada", SITUACION.direccion), fila(3, "Retardo de 28 minutos", SITUACION.cerrada)];
const NADA = { decidir: false, pedirVersion: false, autorizar: false, reabrir: false, cargoPorPerdida: false, editar: false, escribirVersion: false };
const OPCIONES = [
  { clave: "SOLO_REGISTRO", titulo: "Solo registro", texto: "Queda en su expediente", noProcede: null },
  { clave: "LLAMADA_ATENCION", titulo: "Llamada de atención", texto: "Por escrito", noProcede: null },
  { clave: "DESCUENTO", titulo: "Descuento", texto: "Lo decide Dirección", noProcede: null, causa: "ADEUDO" },
];
const detalle = (id: number, d = {}) => ({
  ...FILAS.find((f) => f.id === id)!,
  hechos: [{ at: null, dia: "2026-12-22", titulo: "Vencía.", texto: "Lo entregó 6 h tarde." }],
  en90Dias: 2, delMismoTipo: 1, version: { pedidaAt: null, texto: null, at: null }, decision: null, notaAnterior: null, justificanteUrl: null, medida: null, cargo: null, laVen: ["Rubén Ayala", "tú", "Dirección"],
  puede: { ...NADA, decidir: true, pedirVersion: true }, autoriza: false, opciones: OPCIONES, ...d,
});
const PENDIENTE = { clave: "DESCUENTO", nota: "No avisó", por: "Ana Ruiz", at: "2026-12-23T16:30:00Z", causa: "DIA_NO_TRABAJADO", montoPropuesto: null, direccion: { estado: "PENDIENTE", por: null, at: null } };
const tablero = (acceso = {}) => ({ mes: "2026-12", acceso: { decide: true, autoriza: false, yo: 24, bajas: "PIDE", ...acceso }, cifras: { delMes: 3, conDireccion: 1, personas: 18, expedientesIncompletos: 4 }, incidencias: FILAS });

const abrir = (q = "") => {
  window.history.replaceState(null, "", `/erp/hr/incidencias${q}`);
  render(<IncidenciasPage />);
};
const panel = () => screen.findByRole("complementary", { name: "La incidencia elegida" });

beforeEach(() => {
  [...Object.values(api), ...Object.values(bajas)].forEach((f) => f.mockReset());
  api.hoyMx.mockReturnValue("2026-12-24");
  api.cargarTablero.mockResolvedValue(tablero());
  api.abrirIncidencia.mockImplementation(async (_t: string, id: number) => detalle(id));
  bajas.listarBajas.mockResolvedValue([]);
});
afterEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("Incidencias y sanciones", () => {
  it("enseña lo del mes con su cuenta y abre al lado la primera", async () => {
    abrir();
    expect(await screen.findByRole("link", { name: /Rotomartillo sin regresar/ })).toBeInTheDocument();
    expect(screen.getByText("Las incidencias llegan solas desde Asistencia, Almacén y Actividades. Nadie tiene que acordarse de levantarlas.")).toBeInTheDocument();
    expect(await within(await panel()).findByRole("heading", { name: "Rotomartillo sin regresar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Cerradas/ }));
    expect(screen.queryByRole("link", { name: /Rotomartillo/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Retardo de 28 minutos/ })).toBeInTheDocument();
  });

  it("un adeudo pide de cuánto es; la llamada de atención se guarda con lo escrito", async () => {
    api.decidirIncidencia.mockResolvedValue(detalle(1, { puede: { ...NADA, reabrir: true }, decision: { ...PENDIENTE, clave: "LLAMADA_ATENCION", nota: "Debió avisar", direccion: null }, situacion: SITUACION.cerrada }));
    abrir();
    const p = await panel();
    fireEvent.click(await within(p).findByRole("radio", { name: /Descuento/ }));
    expect(within(p).getByRole("button", { name: "Mandar a Dirección" })).toBeDisabled();
    fireEvent.click(within(p).getByRole("radio", { name: /Llamada de atención/ }));
    fireEvent.change(within(p).getByRole("textbox"), { target: { value: "Debió avisar" } });
    fireEvent.click(within(p).getByRole("button", { name: "Guardar la medida" }));
    await waitFor(() => expect(api.decidirIncidencia).toHaveBeenCalledWith("t", 1, { medida: "LLAMADA_ATENCION", nota: "Debió avisar" }));
    expect(await within(await panel()).findByRole("button", { name: "Abrir de nuevo" })).toBeEnabled();
    expect(api.cargarTablero).toHaveBeenCalledTimes(2);
  });

  it("si el servidor no la acepta, lo dice y no borra lo escrito", async () => {
    api.decidirIncidencia.mockRejectedValue(new Error('{"message":"Alguien más acaba de cambiar esta incidencia."}'));
    abrir();
    const p = await panel();
    fireEvent.click(await within(p).findByRole("radio", { name: /Llamada de atención/ }));
    fireEvent.change(within(p).getByRole("textbox"), { target: { value: "Debió avisar" } });
    fireEvent.click(within(p).getByRole("button", { name: "Guardar la medida" }));
    expect(await within(p).findByRole("alert")).toHaveTextContent("Alguien más acaba de cambiar");
    expect(within(p).getByRole("textbox")).toHaveValue("Debió avisar");
  });

  it("Recursos Humanos no autoriza descuentos ni los pasa a la nómina; Dirección sí", async () => {
    abrir("?id=2");
    api.abrirIncidencia.mockResolvedValue(detalle(2, { puede: { ...NADA, reabrir: true }, decision: PENDIENTE }));
    expect(await within(await panel()).findByText(/Falta que Dirección lo autorice/)).toBeInTheDocument();
    expect(within(await panel()).queryByRole("button", { name: "Autorizar descuento" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Más opciones" }));
    expect(await screen.findByText("Importar de Excel")).toBeInTheDocument();
    expect(screen.queryByText("Pasar una semana a la nómina")).toBeNull();
  });

  it("Dirección autoriza y puede deshacerlo; para no autorizar dice por qué", async () => {
    api.cargarTablero.mockResolvedValue(tablero({ autoriza: true, bajas: "AUTORIZA" }));
    api.abrirIncidencia.mockResolvedValue(detalle(2, { puede: { ...NADA, autorizar: true, reabrir: true }, decision: PENDIENTE, autoriza: true }));
    api.responderDescuento.mockResolvedValue(detalle(2, { puede: { ...NADA, reabrir: true }, situacion: { clave: "CERRADA", texto: "En la nómina", tono: "success" } }));
    abrir("?id=2");
    fireEvent.click(await within(await panel()).findByRole("button", { name: "No autorizar" }));
    const d = await screen.findByRole("dialog");
    fireEvent.change(within(d).getByRole("textbox"), { target: { value: "Sí avisó" } });
    fireEvent.click(within(d).getByRole("button", { name: "No autorizar" }));
    await waitFor(() => expect(api.responderDescuento).toHaveBeenCalledWith("t", 2, "rechazar", "Sí avisó"));
    api.responderDescuento.mockClear();
    api.abrirIncidencia.mockResolvedValue(detalle(2, { puede: { ...NADA, autorizar: true }, decision: PENDIENTE, autoriza: true }));
  });

  it("un préstamo capturado no se «autoriza»: pasa a la nómina", async () => {
    api.abrirIncidencia.mockResolvedValue(detalle(2, { monto: 500, puede: { ...NADA, autorizar: true }, decision: { ...PENDIENTE, clave: "SOLO_REGISTRO", direccion: null, causa: null }, autoriza: true }));
    api.responderDescuento.mockResolvedValue(detalle(2));
    abrir("?id=2");
    fireEvent.click(await within(await panel()).findByRole("button", { name: "Pasar a la nómina" }));
    await waitFor(() => expect(api.responderDescuento).toHaveBeenCalledWith("t", 2, "autorizar"));
    expect(aviso.success).toHaveBeenCalledWith(expect.objectContaining({ message: "Ya está en su nómina." }));
  });

  it("el Excel dice qué filas no entraron y por qué", async () => {
    api.importarIncidencias.mockResolvedValue({ creadas: 2, noReconocidas: [{ fila: 5, nombre: "Pepe", motivo: "No encontré a la persona" }] });
    abrir();
    await screen.findByRole("link", { name: /Rotomartillo/ });
    fireEvent.change(screen.getByLabelText("Excel con incidencias"), { target: { files: [new File(["x"], "i.xlsx")] } });
    expect(await screen.findByText(/Se importaron 2\. No entraron 1: fila 5 \(Pepe\), no encontré a la persona\./)).toBeInTheDocument();
  });

  it("las bajas: Recursos Humanos ve en qué van y Dirección las decide", async () => {
    bajas.listarBajas.mockResolvedValue([
      { id: 7, estado: "PENDIENTE", modo: "SOLICITUD", motivo: "RENUNCIA", fechaBaja: "2026-12-23T00:00:00Z", user: { id: 10, nombre: "Rubén Ayala" }, solicitadoPor: { id: 24, nombre: "Ana Ruiz" } },
      { id: 8, estado: "APROBADA", modo: "APLICADA_CON_VOBO", motivo: "ABANDONO", fechaBaja: "2026-12-20T00:00:00Z", justificacion: "Lo dijo por teléfono", user: { id: 11, nombre: "Sofía Narváez" }, solicitadoPor: { id: 24, nombre: "Ana Ruiz" }, decididoPor: null },
    ]);
    abrir("?vista=bajas");
    expect(await screen.findByText("Falta confirmarla")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Autorizar" })).toBeNull();
  });

  it("Dirección autoriza la baja solo después de leer qué pasa con la cuenta", async () => {
    api.cargarTablero.mockResolvedValue(tablero({ autoriza: true, bajas: "AUTORIZA" }));
    bajas.listarBajas.mockResolvedValue([{ id: 7, estado: "PENDIENTE", modo: "SOLICITUD", motivo: "RENUNCIA", fechaBaja: "2026-12-23T00:00:00Z", user: { id: 10, nombre: "Rubén Ayala" }, solicitadoPor: { id: 24, nombre: "Ana Ruiz" } }]);
    bajas.decidirBaja.mockResolvedValue({});
    abrir("?vista=bajas");
    fireEvent.click(await screen.findByRole("button", { name: "Autorizar" }));
    expect(bajas.decidirBaja).not.toHaveBeenCalled();
    expect(await screen.findByText(/Ya no podrá entrar a la plataforma/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Autorizar baja" }));
    await waitFor(() => expect(bajas.decidirBaja).toHaveBeenCalledWith("t", 7, "aprobar"));
  });
});
