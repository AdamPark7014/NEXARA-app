import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { api, aviso } = vi.hoisted(() => ({ aviso: { success: vi.fn(), error: vi.fn() }, api: { cargarMias: vi.fn(), abrirIncidencia: vi.fn(), escribirVersion: vi.fn(), hoyMx: vi.fn() } }));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "t", user: { id: 10, roleKey: "ing_campo" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/erp/mis-incidencias" }));
vi.mock("@/components/Toast", () => ({ toast: aviso }));
vi.mock("@/components/DictadoBoton", () => ({ default: () => null }));
vi.mock("@/lib/incidencias-rh", async (real) => ({ ...(await real<typeof import("@/lib/incidencias-rh")>()), ...api }));

import MisIncidenciasPage from "./page";

const persona = (id: number, nombre: string) => ({ id, nombre, avatarUrl: null, puesto: "Técnico", jefe: "Mariana Estrada" });
const fila = (id: number, titulo: string, quien = persona(10, "Rubén Ayala")) => ({
  id, titulo, fecha: "2026-12-22", tipo: "OTRO", asunto: "OTRO", origen: "ALMACEN", levanto: "la levantó Almacén", cantidad: null, monto: null, persona: quien, situacion: { clave: "POR_DECIDIR", texto: "Por decidir", tono: "warning" }, versionPedida: false, conVersion: false,
});
const MIA = fila(1, "Rotomartillo sin regresar");
const SUYA = fila(9, "Sin checada de entrada", persona(12, "Israel Ramos"));
const detalle = (f: ReturnType<typeof fila>, d = {}) => ({
  ...f, hechos: [], en90Dias: 1, delMismoTipo: 1, version: { pedidaAt: null, texto: null, at: null }, decision: null, notaAnterior: null, justificanteUrl: null, medida: null, cargo: null, laVen: ["Israel Ramos", "tú"],
  puede: { decidir: false, pedirVersion: false, autorizar: false, reabrir: false, cargoPorPerdida: false, editar: false, escribirVersion: f.persona.id === 10 }, autoriza: false, opciones: [], ...d,
});
const abrir = (q = "") => {
  window.history.replaceState(null, "", `/erp/mis-incidencias${q}`);
  render(<MisIncidenciasPage />);
};
const panel = () => screen.findByRole("complementary", { name: "La incidencia elegida" });

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.hoyMx.mockReturnValue("2026-12-24");
  api.cargarMias.mockResolvedValue({ mes: "2026-12", tieneGente: false, gestiona: false, mias: [MIA], equipo: [] });
  api.abrirIncidencia.mockImplementation(async (_t: string, id: number) => detalle(id === 1 ? MIA : SUYA));
});
afterEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("Mis incidencias", () => {
  it("la persona cuenta su versión desde la suya", async () => {
    api.escribirVersion.mockResolvedValue(detalle(MIA, { version: { pedidaAt: null, texto: "La dejé en la camioneta", at: "2026-12-24T15:00:00Z" } }));
    abrir();
    const p = await panel();
    expect(screen.queryByRole("button", { name: "De mi gente" })).toBeNull();
    fireEvent.change(await within(p).findByRole("textbox", { name: "Qué pasó" }), { target: { value: "La dejé en la camioneta" } });
    fireEvent.click(within(p).getByRole("button", { name: "Mandar mi versión" }));
    await waitFor(() => expect(api.escribirVersion).toHaveBeenCalledWith("t", 1, "La dejé en la camioneta"));
    expect(api.abrirIncidencia).toHaveBeenCalledWith("t", 1, "propias");
    expect(await within(await panel()).findByRole("button", { name: "Guardar el cambio" })).toBeDisabled();
  });

  it("quien lleva gente consulta lo de ellos, sin botones para decidir", async () => {
    api.cargarMias.mockResolvedValue({ mes: "2026-12", tieneGente: true, gestiona: false, mias: [], equipo: [SUYA] });
    abrir("?de=equipo");
    expect(await screen.findByRole("heading", { name: "Incidencias de mi gente" })).toBeInTheDocument();
    const p = await panel();
    expect(await within(p).findByText(/La ven Israel y tú/)).toBeInTheDocument();
    expect(within(p).queryByRole("button")).toBeNull();
  });

  it("sin nada registrado lo dice", async () => {
    api.cargarMias.mockResolvedValue({ mes: "2026-12", tieneGente: false, gestiona: false, mias: [], equipo: [] });
    abrir();
    expect(await screen.findByText("No tienes incidencias")).toBeInTheDocument();
  });
});
