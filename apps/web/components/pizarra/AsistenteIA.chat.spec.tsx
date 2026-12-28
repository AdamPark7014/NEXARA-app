import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PreguntaAsistente, PropuestaActividad, RespuestaAsistente } from "@/lib/asistente-ia-api";

/** El pedido como chat (Adam, 21-12-2026): lo que falta se pregunta junto y se contesta en la misma caja. */
const api = vi.hoisted(() => ({
  estadoAsistente: vi.fn(),
  personasAsignables: vi.fn(),
  interpretar: vi.fn(),
  crearActividad: vi.fn(),
  sumarAlEquipo: vi.fn(),
}));
const proyectosApi = vi.hoisted(() => ({ obtenerProgramacion: vi.fn() }));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ token: "tok", user: { id: 1, email: "direccion@ejemplo.test", isSuperAdmin: true } }),
}));
vi.mock("@/components/DictadoBoton", () => ({ default: () => null }));
vi.mock("@/components/costos/PreguntaProyecto", () => ({ default: () => null }));
vi.mock("@/app/(panels)/erp/reuniones/OndaVoz", () => ({ default: () => null }));
vi.mock("@/lib/proyectos-api", async (original) => ({ ...(await original<typeof import("@/lib/proyectos-api")>()), ...proyectosApi }));
vi.mock("@/lib/asistente-ia-api", async (original) => ({ ...(await original<typeof import("@/lib/asistente-ia-api")>()), ...api }));

import AsistenteIA from "./AsistenteIA";

const HECTOR = { id: 8, nombre: "Héctor Zamudio" };
const BRUNO = { id: 9, nombre: "Bruno Alcázar" };

function instalacion(quien = HECTOR, conLugar = false, extra: Record<string, unknown> = {}): PropuestaActividad {
  return {
    tipo: "proyecto",
    tipoEtiqueta: "Proyecto",
    razonTipo: "",
    resumen: "",
    titulo: "Instalar 8 cámaras",
    textoResponsable: quien.nombre,
    responsable: quien,
    responsableCandidatos: [],
    textoCliente: "Alameda",
    cliente: { id: 1, nombre: "Instituto Alameda" },
    clienteCandidatos: [],
    sucursal: conLugar ? { id: 5, nombre: "Campus Norte" } : null,
    proyecto: { id: 30, nombre: "CCTV Alameda" },
    proyectoCandidatos: [],
    fechaInicio: "2026-12-23T15:00:00.000Z",
    agenda: { dia: "2026-12-23", hora: "09:00", hasta: null, horaDicha: true, diaDicho: true },
    duracionMin: 300,
    duracionOrigen: "dicha",
    prioridad: "Media",
    encargo: null,
    indicaciones: null,
    faltantes: [],
    avisos: [],
    tipoClave: "proyectos.instalacion",
    tipoNombre: "Proyectos · Instalación",
    sistema: "Cámaras (CCTV)",
    traslado: conLugar ? { lugar: "Campus Norte", direccion: "Av. Las Torres 100", lat: 19, lng: -98, minutos: 35 } : null,
    payload: {
      titulo: "Instalar 8 cámaras",
      coreKind: "proyecto",
      activityType: "CLIENT",
      ticketType: "INSTALACION",
      responsableId: quien.id,
      clientId: 1,
      projectId: 30,
      tipoClave: "proyectos.instalacion",
      sistema: "Cámaras (CCTV)",
      tiempoEstimadoMin: 300,
      prioridad: "Media",
      fechaInicio: "2026-12-23T15:00:00.000Z",
      fechaEntregaEsperada: "2026-12-23T15:00:00.000Z",
      fechaMaxima: "2026-12-23T15:00:00.000Z",
      ...(conLugar ? { branchName: "Campus Norte", destino: { lat: 19, lng: -98 }, trasladoMin: 35, trasladoModo: "AUTO" } : {}),
      ...extra,
    },
  };
}

const SUCURSAL: PreguntaAsistente = {
  clave: "lugar",
  texto: "¿A qué sucursal de Instituto Alameda se trasladan: Campus Norte o Campus Sur?",
  opciones: ["Campus Norte", "Campus Sur"],
  obligatoria: true,
  indices: [0, 1],
};
const DIAS: PreguntaAsistente = { clave: "dias", texto: "¿Lo reparto en 2 días o lo dejo en uno solo?", opciones: ["2 días", "Un solo día"], obligatoria: false, indices: [0, 1] };

function respuesta(propuestas: PropuestaActividad[], preguntas: PreguntaAsistente[] = []): RespuestaAsistente {
  return {
    propuestas,
    preguntas,
    mensaje: null,
    aclaracion: null,
    uso: null,
    opciones: {
      clientes: [
        { id: 1, nombre: "Instituto Alameda", sectores: ["PROYECTO"] },
        { id: 2, nombre: "Cafés Mirador", sectores: ["CORPORATIVO"] },
      ],
      proyectos: [{ id: 30, nombre: "CCTV Alameda", clientId: 1 }],
      sucursales: [],
      recibe: { "8": ["tarea", "proyecto"], "9": ["tarea", "proyecto"] },
    },
  };
}

const PEDIDO = "Héctor y Bruno instalan 8 cámaras en Alameda mañana de 9 a 2";

async function pedir(props: React.ComponentProps<typeof AsistenteIA> = {}) {
  const usuario = userEvent.setup();
  render(<AsistenteIA {...props} />);
  await usuario.type(await screen.findByLabelText("Instrucción para la IA"), PEDIDO);
  await usuario.click(screen.getByRole("button", { name: /Preparar actividades/ }));
  await screen.findByRole("list", { name: "Lo que has pedido" });
  return usuario;
}

describe("AsistenteIA en chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.estadoAsistente.mockResolvedValue({ disponible: true });
    // Nadie de estos correos está en la lista local: lo que reciben lo dice la API.
    api.personasAsignables.mockResolvedValue([
      { ...HECTOR, email: "hector.zamudio@ejemplo.test" },
      { ...BRUNO, email: "bruno.alcazar@ejemplo.test" },
    ]);
    let id = 100;
    api.crearActividad.mockImplementation(async () => ({ id: ++id, anNumber: `AN-0${id}` }));
    api.sumarAlEquipo.mockResolvedValue({});
    proyectosApi.obtenerProgramacion.mockResolvedValue({
      proyecto: { inicio: "2026-12-01", fin: "2027-02-28" },
      etapas: [{ hitoId: 7, nombre: "Montaje", inicio: "2026-12-20", fin: "2027-01-31" }],
    });
  });

  it("una sola pregunta se contesta con un toque: manda la conversación y las tarjetas salen completas", async () => {
    api.interpretar
      .mockResolvedValueOnce(respuesta([instalacion(HECTOR), instalacion(BRUNO)], [SUCURSAL]))
      .mockResolvedValueOnce(respuesta([instalacion(HECTOR, true), instalacion(BRUNO, true)]));
    const usuario = await pedir();

    // Lo que falta se dice con palabras, arriba, en cada tarjeta y junto al botón, que cuenta las listas.
    expect(screen.getByRole("heading", { name: "Me falta un dato" })).toBeInTheDocument();
    expect(screen.getAllByText("Proyectos · Instalación")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Asignar 0 de 2" })).toBeDisabled();
    expect(screen.getByRole("list", { name: "Lo que falta para asignarlas todas" })).toHaveTextContent(/^Falta contestar arriba: lugar\.$/);
    // El foco queda en las preguntas; la caja también las lee al lector de pantalla.
    const caja = screen.getByLabelText("Contesta o corrige aquí");
    expect(caja).toHaveValue("");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Me falta un dato" })).toHaveFocus());
    expect(caja).toHaveAccessibleDescription(expect.stringContaining(SUCURSAL.texto));

    await usuario.click(screen.getByRole("button", { name: "Campus Norte" }));
    await waitFor(() => expect(api.interpretar).toHaveBeenCalledTimes(2));
    expect(api.interpretar.mock.calls[1].slice(1)).toEqual([
      "Campus Norte",
      { conversacion: [{ de: "persona", texto: PEDIDO }, { de: "ia", texto: SUCURSAL.texto }] },
    ]);
    expect(await screen.findAllByText("Campus Norte, Av. Las Torres 100 · 35 min ida y vuelta")).toHaveLength(2);
    expect(screen.queryByRole("heading", { name: "Me falta un dato" })).toBeNull();

    await usuario.click(screen.getByRole("button", { name: "Asignar 2" }));
    await waitFor(() => expect(api.crearActividad).toHaveBeenCalledTimes(2));
    // El día que se dijo no lo cambia la etapa del proyecto, y lo nuevo viaja al alta.
    for (const [, cuerpo] of api.crearActividad.mock.calls) {
      expect(cuerpo).toMatchObject({ tipoClave: "proyectos.instalacion", sistema: "Cámaras (CCTV)", trasladoMin: 35, projectId: 30, projectMilestoneId: 7, fechaInicio: "2026-12-23T15:00:00.000Z", tiempoEstimadoMin: 300 });
    }
  });

  it("con varias preguntas va una por una, se puede regresar y se mandan de una vez", async () => {
    api.interpretar.mockResolvedValueOnce(respuesta([instalacion(HECTOR), instalacion(BRUNO)], [SUCURSAL, DIAS])).mockResolvedValueOnce(respuesta([instalacion(HECTOR, true)]));
    const usuario = await pedir();
    expect(screen.getByRole("heading", { name: "Me falta un dato y 1 opcional" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Me falta un dato y 1 opcional" })).getByText("1 de 2")).toBeInTheDocument();
    expect(screen.queryByText(DIAS.texto)).toBeNull();
    await usuario.click(screen.getByRole("button", { name: "Campus Norte" }));
    // Al tocar pasa sola a la siguiente, con el foco en ella.
    await waitFor(() => expect(screen.getByText(DIAS.texto)).toHaveFocus());
    await usuario.click(screen.getByRole("button", { name: "Atrás" }));
    expect(screen.getByRole("button", { name: "Campus Norte" })).toHaveAttribute("aria-pressed", "true");
    await usuario.click(screen.getByRole("button", { name: "Lugar, contestada" }));
    await usuario.click(screen.getByRole("button", { name: "Campus Sur" }));
    await usuario.click(screen.getByRole("button", { name: "Un solo día" }));
    expect(api.interpretar).toHaveBeenCalledTimes(1);
    await usuario.click(screen.getByRole("button", { name: "Enviar respuestas" }));
    await waitFor(() => expect(api.interpretar).toHaveBeenCalledTimes(2));
    expect(api.interpretar.mock.calls[1][1]).toBe("Campus Sur\nUn solo día");
  });

  it("los datos de cantidad y texto tienen su módulo; lo opcional se salta y no se vuelve a preguntar", async () => {
    const CUANTAS: PreguntaAsistente = { clave: "cantidad", titulo: "Cantidad", entrada: "numero", texto: "¿Cuántas cámaras son?", opciones: [], obligatoria: false, indices: [0], frase: "Son {r} cámaras" };
    const FALLA: PreguntaAsistente = { clave: "falla", titulo: "Qué falla", entrada: "texto", texto: "¿Qué falla?", opciones: [], obligatoria: false, indices: [0] };
    api.interpretar.mockResolvedValueOnce(respuesta([instalacion(HECTOR, true)], [CUANTAS, FALLA, DIAS].map((q) => ({ ...q, indices: [0] })))).mockResolvedValue(respuesta([instalacion(HECTOR, true)], [{ ...FALLA }]));
    const usuario = await pedir();
    await usuario.click(screen.getByRole("button", { name: "8" }));
    await usuario.click(screen.getByRole("button", { name: "Uno más" }));
    expect(screen.getByRole("textbox", { name: "Cantidad" })).toHaveValue("9");
    await usuario.click(screen.getByRole("button", { name: "Siguiente" }));
    await usuario.click(screen.getByRole("button", { name: "Saltar" }));
    await usuario.click(screen.getByRole("button", { name: "Otra respuesta" }));
    await usuario.type(screen.getByLabelText("Otra respuesta: Días"), "3 días{Enter}");
    await waitFor(() => expect(api.interpretar).toHaveBeenCalledTimes(2));
    expect(api.interpretar.mock.calls[1][1]).toBe("Son 9 cámaras\nDías: 3 días");
    await waitFor(() => expect(screen.queryByRole("heading", { name: /Me falta/ })).toBeNull());
    expect(screen.getByRole("button", { name: "Confirmar y asignar" })).toBeEnabled();
  });

  it("saltarse lo opcional no vuelve a llamar a la IA", async () => {
    api.interpretar.mockResolvedValueOnce(respuesta([instalacion(HECTOR, true)], [{ ...DIAS, indices: [0] }]));
    const usuario = await pedir();
    await usuario.click(screen.getByRole("button", { name: "Saltar" }));
    expect(screen.queryByRole("heading", { name: /Me falta/ })).toBeNull();
    expect(api.interpretar).toHaveBeenCalledTimes(1);
  });

  it("la opción de la única pregunta se manda con lo que ya estaba escrito, y la caja queda limpia", async () => {
    api.interpretar.mockResolvedValueOnce(respuesta([instalacion(HECTOR), instalacion(BRUNO)], [SUCURSAL])).mockResolvedValueOnce(respuesta([instalacion(HECTOR, true)]));
    const usuario = await pedir();
    await usuario.type(screen.getByLabelText("Contesta o corrige aquí"), "Son 6 cámaras");
    await usuario.click(screen.getByRole("button", { name: "Campus Sur" }));
    await waitFor(() => expect(api.interpretar.mock.calls[1]?.[1]).toBe("Son 6 cámaras\nCampus Sur"));
    await waitFor(() => expect(screen.getByLabelText("Contesta o corrige aquí")).toHaveValue(""));
  });

  it("lo que se resuelve a mano en una tarjeta la desbloquea sin contestar en el chat", async () => {
    api.interpretar.mockResolvedValueOnce(respuesta([instalacion(HECTOR), instalacion(BRUNO)], [SUCURSAL]));
    const usuario = await pedir();
    await usuario.type(screen.getAllByLabelText("Sucursal o lugar")[0], "Campus Sur");
    expect(screen.getAllByLabelText("Sucursal o lugar")[0]).toHaveValue("Campus Sur");
    expect(screen.getByRole("button", { name: "Asignar 1 de 2" })).toBeEnabled();
    expect(screen.getByRole("list", { name: "Lo que falta para asignarlas todas" })).not.toHaveTextContent("Héctor");
    await usuario.click(screen.getByRole("button", { name: "Asignar 1 de 2" }));
    await waitFor(() => expect(api.crearActividad).toHaveBeenCalledTimes(1));
    expect(api.crearActividad.mock.calls[0][1]).toMatchObject({ responsableId: 8, branchName: "Campus Sur" });
  });

  it("al corregir, lo creado se queda, no se repite y lo ajustado a mano se conserva", async () => {
    api.interpretar.mockResolvedValue(respuesta([instalacion(HECTOR, true), instalacion(BRUNO, true)]));
    const usuario = await pedir();
    await usuario.click(screen.getAllByRole("button", { name: "Confirmar y asignar" })[0]);
    await screen.findByText(/Creada · AN-0101/);
    await usuario.click(screen.getByRole("button", { name: "Editar Prioridad" }));
    await usuario.selectOptions(screen.getByLabelText("Prioridad"), "Alta");

    await usuario.type(screen.getByLabelText("Contesta o corrige aquí"), "que lleven escalera");
    await usuario.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(api.interpretar).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByLabelText("Contesta o corrige aquí")).toHaveValue(""));
    expect(screen.getByText(/Creada · AN-0101/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Confirmar y asignar" })).toHaveLength(1);
    await usuario.click(screen.getByRole("button", { name: "Confirmar y asignar" }));
    await waitFor(() => expect(api.crearActividad).toHaveBeenCalledTimes(2));
    expect(api.crearActividad.mock.calls[1][1]).toMatchObject({ responsableId: 9, prioridad: "Alta" });
    expect(await screen.findByText("Listo. Todo quedó asignado.")).toBeInTheDocument();
  });

  it("cambiar el cliente quita el proyecto y el tipo que venían del anterior", async () => {
    api.interpretar.mockResolvedValueOnce(respuesta([instalacion(HECTOR, true, { coreKind: "tarea", ticketType: "OTRO", ticketTypeCustom: "Instalación", activityType: "INTERNAL" })].map((p) => ({ ...p, tipo: "tarea" as const }))));
    const usuario = await pedir();
    // Una tarea de un cliente con proyectos también dice de cuál es.
    expect(screen.getByText("CCTV Alameda")).toBeInTheDocument();
    expect(screen.getByText(/Queda en: Proyectos · «CCTV Alameda»/)).toBeInTheDocument();
    await usuario.click(screen.getByRole("button", { name: "Editar Cliente" }));
    await usuario.selectOptions(screen.getByLabelText(/^Cliente/), "2");
    expect(screen.getByText("Tarea · Instalación")).toBeInTheDocument();
    expect(screen.queryByText(/35 min ida y vuelta/)).toBeNull();
    await usuario.click(screen.getByRole("button", { name: "Confirmar y asignar" }));
    await waitFor(() => expect(api.crearActividad).toHaveBeenCalledTimes(1));
    const cuerpo = api.crearActividad.mock.calls[0][1];
    expect(cuerpo.clientId).toBe(2);
    for (const k of ["projectId", "tipoClave", "destino", "branchName"]) expect(cuerpo).not.toHaveProperty(k);
  });

  it("en el cajón, asignar va en el pie y cada tarjeta dice de quién es", async () => {
    const pie = document.body.appendChild(document.createElement("div"));
    api.interpretar.mockResolvedValueOnce(respuesta([instalacion(HECTOR), instalacion(BRUNO)], [SUCURSAL])).mockResolvedValueOnce(respuesta([instalacion(HECTOR, true), instalacion(BRUNO, true)]));
    const cerrar = vi.fn();
    const usuario = await pedir({ enPanel: true, barra: pie, alTerminar: cerrar });
    expect(within(pie).getByRole("button", { name: "Asignar 0 de 2" })).toBeDisabled();
    expect(screen.getAllByRole("button", { name: /^Asignar/ })).toHaveLength(1);
    // Lo que falta se dice una vez y lleva a la pregunta.
    expect(within(screen.getByRole("list", { name: "Lo que falta para asignarlas todas" })).getAllByRole("listitem")).toHaveLength(1);
    await usuario.click(within(pie).getByRole("button", { name: "Falta 1 dato" }));
    expect(screen.getByRole("heading", { name: "Me falta un dato" })).toHaveFocus();
    await usuario.click(screen.getByRole("button", { name: "Campus Norte" }));
    expect(await within(pie).findByRole("button", { name: "Asignar 2" })).toBeEnabled();
    expect(within(pie).queryByRole("button", { name: "Falta 1 dato" })).toBeNull();
    expect(screen.getByText(/1 de 2/)).toHaveTextContent(`1 de 2 · ${HECTOR.nombre}`);
    api.crearActividad.mockResolvedValue({ id: 71, anNumber: "AN-71" });
    await usuario.click(within(pie).getByRole("button", { name: "Asignar 2" }));
    await usuario.click(await within(pie).findByRole("button", { name: "Listo" }));
    expect(cerrar).toHaveBeenCalledTimes(1);
    expect(screen.getByText(new RegExp(`Ya se le avisó a ${HECTOR.nombre}`))).toBeInTheDocument();
    pie.remove();
  });

  it("si la IA falla o no entiende la respuesta, no se pierde ni lo escrito ni las tarjetas", async () => {
    api.interpretar
      .mockResolvedValueOnce(respuesta([instalacion(HECTOR), instalacion(BRUNO)], [SUCURSAL]))
      .mockRejectedValueOnce(new Error("La IA tardó demasiado en contestar."))
      .mockResolvedValueOnce({ ...respuesta([]), aclaracion: "¿A cuál te refieres?" });
    const usuario = await pedir();
    await usuario.click(screen.getByRole("button", { name: "Campus Norte" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Tu respuesta sigue aquí/);
    expect(screen.getByLabelText("Contesta o corrige aquí")).toHaveValue("Campus Norte");
    await usuario.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("¿A cuál te refieres?")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Confirmar y asignar" })).toHaveLength(2);
    expect(screen.getByLabelText("Contesta o corrige aquí")).toHaveValue("Campus Norte");
  });

  it("«Empezar otro pedido» deja todo en blanco y el siguiente no arrastra la conversación", async () => {
    api.interpretar.mockResolvedValue(respuesta([instalacion(HECTOR, true)]));
    const usuario = await pedir();
    expect(within(screen.getByRole("list", { name: "Lo que has pedido" })).getByText(PEDIDO)).toBeInTheDocument();
    await usuario.click(screen.getByRole("button", { name: "Empezar otro pedido" }));
    expect(screen.queryByRole("list", { name: "Lo que has pedido" })).toBeNull();
    await usuario.type(screen.getByLabelText("Instrucción para la IA"), "otra cosa");
    await usuario.click(screen.getByRole("button", { name: /Preparar actividades/ }));
    await waitFor(() => expect(api.interpretar).toHaveBeenCalledTimes(2));
    expect(api.interpretar.mock.calls[1].slice(1)).toEqual(["otra cosa", { conversacion: [] }]);
  });
});
