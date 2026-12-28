import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Altas, PropuestaActividad, RespuestaAsistente } from "@/lib/asistente-ia-api";

/** Adam, 27-12-2026: «sigue dejándote elegir»: un solo tipo, y lo que no se puede crear se solicita. */
const api = vi.hoisted(() => ({
  estadoAsistente: vi.fn(),
  personasAsignables: vi.fn(),
  interpretar: vi.fn(),
  crearActividad: vi.fn(),
  sumarAlEquipo: vi.fn(),
  altaRapidaCliente: vi.fn(),
  solicitarAlta: vi.fn(),
}));
const catalogo = vi.hoisted(() => ({ obtenerTiposActividad: vi.fn() }));
const proyectosApi = vi.hoisted(() => ({ obtenerProgramacion: vi.fn() }));
const operativos = vi.hoisted(() => ({ quickCreateOperationalProject: vi.fn() }));

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok", user: { id: 64, email: "campo@ejemplo.test", isSuperAdmin: true } }) }));
vi.mock("@/components/DictadoBoton", () => ({ default: () => null }));
vi.mock("@/components/costos/PreguntaProyecto", () => ({ default: () => null }));
vi.mock("@/app/(panels)/erp/reuniones/OndaVoz", () => ({ default: () => null }));
vi.mock("@/lib/proyectos-api", async (o) => ({ ...(await o<typeof import("@/lib/proyectos-api")>()), ...proyectosApi }));
vi.mock("@/lib/ops-operational-api", async (o) => ({ ...(await o<typeof import("@/lib/ops-operational-api")>()), ...operativos }));
vi.mock("@/lib/tipos-actividad", async (o) => ({ ...(await o<typeof import("@/lib/tipos-actividad")>()), ...catalogo }));
vi.mock("@/lib/asistente-ia-api", async (o) => ({ ...(await o<typeof import("@/lib/asistente-ia-api")>()), ...api }));

import AsistenteIA from "./AsistenteIA";

const tipo = (clave: string, nombre: string, coreKind: string, grupo?: string) => ({
  clave, nombre, coreKind, area: clave.split(".")[0], ayuda: "", ticketType: coreKind === "obra" ? "INSTALACION" : "OTRO",
  ticketTypeCustom: coreKind === "tarea" ? nombre : null, titulo: null, pide: [], cierre: "", ...(grupo ? { grupo } : {}),
});
const CATALOGO = {
  areas: [],
  grupos: [{ clave: "administrativo", nombre: "Administrativo" }, { clave: "campo", nombre: "De campo" }],
  tipos: [
    tipo("proyectos.instalacion", "Instalación", "obra"),
    tipo("proyectos.junta", "Junta con el cliente", "tarea"),
    tipo("servicios.correctivo", "Correctivo", "servicio"),
    tipo("operativo.oficina", "Oficina", "administrativa", "administrativo"),
    tipo("operativo.almacen", "Almacén", "tarea", "campo"),
  ],
};
const SIN_PERMISO: Altas = { cliente: false, proyecto: false, a: { proyectos: { id: 8, nombre: "David Mora" } } };
const CON_PERMISO: Altas = { cliente: true, proyecto: true, a: { proyectos: { id: 8, nombre: "David Mora" } } };
const HECTOR = { id: 9, nombre: "Héctor Zamudio" };

function propuesta(extra: Partial<PropuestaActividad> = {}, payload: Record<string, unknown> = {}): PropuestaActividad {
  return {
    tipo: "obra", tipoEtiqueta: "Obra", razonTipo: "", resumen: "", titulo: "Instalar cámaras en guardería",
    tipoClave: "proyectos.instalacion", tipoNombre: "Proyectos · Instalación",
    tipoUnico: { clave: "proyectos.instalacion", nombre: "Instalación", area: "proyectos", areaNombre: "Proyectos", grupo: null },
    textoResponsable: HECTOR.nombre, responsable: HECTOR, responsableCandidatos: [], textoCliente: "Guardería Arcoíris", cliente: null, clienteCandidatos: [],
    clienteNuevo: "Guardería Arcoíris", proyectoNuevo: "Instalación de cámaras Guardería Arcoíris", sucursal: null, proyecto: null, proyectoCandidatos: [],
    fechaInicio: "2026-12-29T16:00:00.000Z", agenda: { dia: "2026-12-29", hora: "10:00", hasta: null, horaDicha: true, diaDicho: true },
    duracionMin: 300, duracionOrigen: "dicha", prioridad: "Media", encargo: null, indicaciones: null, faltantes: [], avisos: [],
    payload: {
      titulo: "Instalar cámaras en guardería", coreKind: "obra", activityType: "CLIENT", ticketType: "INSTALACION", tipoClave: "proyectos.instalacion",
      responsableId: HECTOR.id, tiempoEstimadoMin: 300, prioridad: "Media", fechaInicio: "2026-12-29T16:00:00.000Z",
      fechaEntregaEsperada: "2026-12-29T16:00:00.000Z", fechaMaxima: "2026-12-29T16:00:00.000Z", ...payload,
    },
    ...extra,
  };
}

async function pedir(p: PropuestaActividad, altas: Altas) {
  const r: RespuestaAsistente = {
    propuestas: [p], preguntas: [], mensaje: null, aclaracion: null, uso: null, altas,
    opciones: {
      clientes: [{ id: 1, nombre: "Instituto Alameda", sectores: ["PROYECTO"] }, { id: 2, nombre: "Cafés Mirador", sectores: ["CORPORATIVO"] }],
      proyectos: [{ id: 30, nombre: "CCTV Alameda", clientId: 1 }], sucursales: [],
      recibe: { "9": ["tarea", "obra", "proyecto", "servicio", "administrativa"] },
    },
  };
  api.interpretar.mockResolvedValue(r);
  const usuario = userEvent.setup();
  render(<AsistenteIA />);
  await usuario.type(await screen.findByLabelText("Instrucción para la IA"), "Héctor instala cámaras en la guardería");
  await usuario.click(screen.getByRole("button", { name: /Preparar actividades/ }));
  await waitFor(() => expect(catalogo.obtenerTiposActividad).toHaveBeenCalled());
  return usuario;
}
const opciones = (el: HTMLElement) => [...(el as HTMLSelectElement).options].map((o) => o.text);

describe("Asignar con IA: un solo tipo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.estadoAsistente.mockResolvedValue({ disponible: true });
    api.personasAsignables.mockResolvedValue([{ ...HECTOR, email: "hector@ejemplo.test", horaEntrada: "10:00" }]);
    api.crearActividad.mockResolvedValue({ id: 500, anNumber: "AN-500" });
    api.sumarAlEquipo.mockResolvedValue({});
    api.altaRapidaCliente.mockResolvedValue({ id: 77, nombre: "Guardería Arcoíris" });
    api.solicitarAlta.mockResolvedValue({ estado: "pedida", mensaje: "Se lo mandamos a David Mora." });
    catalogo.obtenerTiposActividad.mockResolvedValue(CATALOGO);
    proyectosApi.obtenerProgramacion.mockResolvedValue(null);
    operativos.quickCreateOperationalProject.mockResolvedValue({ id: 90, clientId: 77 });
  });

  it("el área va fija: solo se cambia por otro tipo de Proyectos y viaja con su clave", async () => {
    const u = await pedir(propuesta({ clienteNuevo: null, proyectoNuevo: null, cliente: { id: 1, nombre: "Instituto Alameda" }, proyecto: { id: 30, nombre: "CCTV Alameda" } }, { clientId: 1, projectId: 30 }), SIN_PERMISO);
    await u.click(await screen.findByRole("button", { name: "Editar Tipo" }));
    const sel = await screen.findByLabelText(/Tipo de Proyectos/);
    await waitFor(() => expect(opciones(sel)).toEqual(["Instalación", "Junta con el cliente"]));
    await u.selectOptions(sel, "proyectos.junta");
    await u.click(screen.getByRole("button", { name: "Confirmar y asignar" }));
    await waitFor(() => expect(api.crearActividad).toHaveBeenCalledTimes(1));
    expect(api.crearActividad.mock.calls[0][1]).toMatchObject({ tipoClave: "proyectos.junta", coreKind: "tarea", projectId: 30, clientId: 1 });
    expect(api.solicitarAlta).not.toHaveBeenCalled();
  });

  it("sin permiso no crea nada: «Solicitar a David» manda la actividad completa", async () => {
    const u = await pedir(propuesta({ camposEvidencia: [{ nombre: "Cámara 1", momentos: ["antes"] }] }, { clienteNuevo: "Guardería Arcoíris", proyectoNuevo: "x" }), SIN_PERMISO);
    expect(screen.queryByRole("button", { name: "Confirmar y asignar" })).toBeNull();
    await u.click(await screen.findByRole("button", { name: "Solicitar a David Mora" }));
    await screen.findByText("Se lo mandamos a David Mora.");
    const cuerpo = api.solicitarAlta.mock.calls[0][1];
    expect(cuerpo.actividades).toHaveLength(1);
    expect(cuerpo.actividades[0]).toMatchObject({ clienteNuevo: "Guardería Arcoíris", proyectoNuevo: "Instalación de cámaras Guardería Arcoíris", tipoClave: "proyectos.instalacion", responsableId: 9 });
    expect(cuerpo.extras[0]).toMatchObject({ equipo: [{ userId: 9, rol: "LEAD", horasPlan: 5 }], campos: [{ nombre: "Cámara 1", momentos: ["antes"] }] });
    expect(api.altaRapidaCliente).not.toHaveBeenCalled();
    expect(operativos.quickCreateOperationalProject).not.toHaveBeenCalled();
    expect(api.crearActividad).not.toHaveBeenCalled();
  });

  it("con permiso crea el cliente, el proyecto y la actividad al confirmar", async () => {
    const u = await pedir(propuesta(), CON_PERMISO);
    await u.click(await screen.findByRole("button", { name: "Confirmar y asignar" }));
    await waitFor(() => expect(api.crearActividad).toHaveBeenCalledTimes(1));
    expect(operativos.quickCreateOperationalProject.mock.calls[0][1]).toMatchObject({ title: "Instalación de cámaras Guardería Arcoíris", serviceClientId: 77 });
    const cuerpo = api.crearActividad.mock.calls[0][1];
    expect(cuerpo).toMatchObject({ clientId: 77, projectId: 90 });
    expect(cuerpo).not.toHaveProperty("clienteNuevo");
    expect(cuerpo).not.toHaveProperty("proyectoNuevo");
  });

  it("sin permiso y sin nadie que lo autorice, no deja pasar", async () => {
    await pedir(propuesta(), { cliente: false, proyecto: false, a: {} });
    expect(await screen.findByRole("button", { name: /Solicitar a tu superior/ })).toBeDisabled();
    expect(screen.getByText(/No puedes crear clientes/)).toBeInTheDocument();
  });

  it("Operativo es interno: no ofrece cliente ni proyecto y sus tipos salen agrupados", async () => {
    const u = await pedir(
      propuesta(
        { tipo: "tarea", titulo: "Ordenar almacén", tipoClave: "operativo.almacen", tipoNombre: "Operativo · Almacén", tipoUnico: { clave: "operativo.almacen", nombre: "Almacén", area: "operativo", areaNombre: "Operativo", grupo: "campo" }, textoCliente: null, clienteNuevo: null, proyectoNuevo: null },
        { titulo: "Ordenar almacén", coreKind: "tarea", activityType: "INTERNAL", ticketType: "OTRO", ticketTypeCustom: "Almacén", tipoClave: "operativo.almacen" },
      ),
      SIN_PERMISO,
    );
    expect(await screen.findByText("Interna de la oficina")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar Cliente" })).toBeNull();
    await u.click(screen.getByRole("button", { name: "Editar Tipo" }));
    const sel = await screen.findByLabelText(/Tipo de Operativo/);
    await waitFor(() => expect([...sel.querySelectorAll("optgroup")].map((g) => g.label)).toEqual(["Administrativo", "De campo"]));
    expect(opciones(sel)).toEqual(["Oficina", "Almacén"]);
  });
});
