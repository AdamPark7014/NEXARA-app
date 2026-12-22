import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bloqueos,
  clientePendiente,
  interpretar,
  payloadFinal,
  textoTraslado,
  tipoVisto,
  tiposQueRecibe,
  trasladoEfectivo,
  type MensajeChat,
  type PreguntaAsistente,
  type PropuestaActividad,
} from "./asistente-ia-api";
import {
  alternarOpcion,
  lineaDeOpcion,
  mensajeDePreguntas,
  motivosConPreguntas,
  opcionPuesta,
  preguntasQueBloquean,
  preguntasVigentes,
  prepararRespuesta,
  reemplazarTarjetas,
  respuestaConOpcion,
  resumenDeCrear,
  sumarMensaje,
} from "./asistente-ia-chat";

const HECTOR = { id: 8, nombre: "Héctor Zamudio" };
const BRUNO = { id: 9, nombre: "Bruno Alcázar" };
const ALAMEDA = { id: 1, nombre: "Instituto Alameda" };
const proyectos = [
  { id: 30, nombre: "CCTV Campus Norte", clientId: 1 },
  { id: 31, nombre: "Accesos Biblioteca", clientId: 1 },
  { id: 40, nombre: "Red de cocina", clientId: 2 },
];

/** Una instalación de proyecto que va como tarea (lo que manda la API nueva). */
function instalacion(quien = HECTOR, extra: Partial<PropuestaActividad> = {}): PropuestaActividad {
  return {
    tipo: "tarea",
    tipoEtiqueta: "Tarea",
    razonTipo: "",
    resumen: "",
    titulo: "Instalar 8 cámaras",
    textoResponsable: quien.nombre,
    responsable: quien,
    responsableCandidatos: [],
    textoCliente: "Alameda",
    cliente: ALAMEDA,
    clienteCandidatos: [],
    sucursal: { id: 5, nombre: "Campus Norte" },
    proyecto: { id: 30, nombre: "CCTV Campus Norte" },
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
    traslado: { lugar: "Campus Norte", direccion: "Av. Las Torres 100", lat: 19, lng: -98, minutos: 35 },
    payload: {
      titulo: "Instalar 8 cámaras",
      coreKind: "tarea",
      activityType: "INTERNAL",
      ticketType: "OTRO",
      ticketTypeCustom: "Instalación",
      responsableId: quien.id,
      clientId: 1,
      projectId: 30,
      proyectoPropuestoId: 30,
      tipoClave: "proyectos.instalacion",
      sistema: "Cámaras (CCTV)",
      branchName: "Campus Norte",
      branchAddress: "Av. Las Torres 100",
      destino: { direccion: "Av. Las Torres 100", lat: 19, lng: -98 },
      trasladoMin: 35,
      trasladoModo: "AUTO",
      tiempoEstimadoMin: 300,
      fechaInicio: "2026-12-23T15:00:00.000Z",
    },
    ...extra,
  };
}

const pregunta = (x: Partial<PreguntaAsistente>): PreguntaAsistente => ({ clave: "lugar", texto: "¿A qué sucursal van?", opciones: [], obligatoria: true, indices: [0], ...x });

describe("lo que se manda al crear", () => {
  it("sin tocar nada viaja tal cual lo que mandó la API, con su proyecto aunque sea tarea", () => {
    const p = instalacion();
    expect(payloadFinal(p, {}, { proyectos })).toEqual(p.payload);
    // El tipo del catálogo que no es de la lista de tareas tampoco se pierde.
    const levantamiento = instalacion(HECTOR, { tipo: "proyecto", payload: { ...p.payload, coreKind: "proyecto", activityType: "CLIENT", ticketType: "OTRO", ticketTypeCustom: "Levantamiento" } });
    expect(payloadFinal(levantamiento, {}, { proyectos })).toMatchObject({ coreKind: "proyecto", ticketTypeCustom: "Levantamiento", tipoClave: "proyectos.instalacion" });
  });

  it("conserva el proyecto en tarea, comercial y administrativa solo si es del cliente que quedó", () => {
    const p = instalacion();
    for (const tipo of ["comercial", "administrativa"] as const) expect(payloadFinal(p, { tipo }, { proyectos }).projectId).toBe(30);
    const ajeno = instalacion(HECTOR, { proyecto: { id: 40, nombre: "Red de cocina" }, payload: { ...p.payload, projectId: 40, proyectoPropuestoId: 40 } });
    const out = payloadFinal(ajeno, {}, { proyectos });
    expect(out.projectId).toBeUndefined();
    expect(out.proyectoPropuestoId).toBeUndefined();
  });

  it("quitar el proyecto quita también el propuesto; elegir otro manda solo el elegido", () => {
    const sin = payloadFinal(instalacion(), { projectId: null }, { proyectos });
    // Viaja escrito: sin eso, la API la pone en el único proyecto abierto del cliente.
    expect(sin.projectId).toBeNull();
    expect(sin).not.toHaveProperty("proyectoPropuestoId");
    const otro = payloadFinal(instalacion(), { projectId: 31 }, { proyectos });
    expect(otro).toMatchObject({ projectId: 31, clientId: 1, tipoClave: "proyectos.instalacion" });
    expect(otro).not.toHaveProperty("proyectoPropuestoId");
  });

  it("cambiar el cliente quita proyecto, tipo del catálogo, traslado y sucursal de la propuesta", () => {
    for (const aj of [{ clientId: 2 }, { clientId: null }, { clienteNuevo: "Cafés Mirador" }]) {
      const out = payloadFinal(instalacion(), aj, { proyectos });
      for (const k of ["projectId", "proyectoPropuestoId", "tipoClave", "destino", "trasladoMin", "trasladoModo", "branchName", "branchAddress"]) expect(out).not.toHaveProperty(k);
      expect(out.clientId).toBe(aj.clientId ?? undefined);
    }
    // Volver a elegir el mismo cliente no es un cambio.
    expect(payloadFinal(instalacion(), { clientId: 1, clienteNuevo: null }, { proyectos })).toEqual(instalacion().payload);
  });

  it("cambiar el tipo quita el del catálogo; cambiar el lugar, solo el traslado", () => {
    const tipo = payloadFinal(instalacion(), { tipo: "tarea", subtipo: "Levantamiento" }, { proyectos });
    expect(tipo).not.toHaveProperty("tipoClave");
    expect(tipo).toMatchObject({ ticketTypeCustom: "Levantamiento", projectId: 30, trasladoMin: 35 });
    const lugar = payloadFinal(instalacion(), { lugar: "Campus Sur" }, { proyectos });
    for (const k of ["destino", "trasladoMin", "trasladoModo", "branchAddress"]) expect(lugar).not.toHaveProperty(k);
    expect(lugar).toMatchObject({ branchName: "Campus Sur", tipoClave: "proyectos.instalacion", projectId: 30 });
  });

  it("el sistema se cambia o se quita en la tarjeta", () => {
    expect(payloadFinal(instalacion(), { sistema: "Control de acceso" }).sistema).toBe("Control de acceso");
    expect(payloadFinal(instalacion(), { sistema: "" })).not.toHaveProperty("sistema");
  });

  it("un proyecto nuevo de un cliente nuevo se puede crear: primero se da de alta el cliente", () => {
    const p = instalacion(HECTOR, { tipo: "proyecto", cliente: null, clienteNuevo: "Cafés Mirador", proyecto: null, proyectoNuevo: "Cámaras Cafés Mirador", payload: { titulo: "x", coreKind: "proyecto", responsableId: 8, tiempoEstimadoMin: 60 } });
    expect(clientePendiente(p, {})).toBe("Cafés Mirador");
    expect(clientePendiente(p, { projectId: 30 })).toBeNull();
  });
});

describe("lo que se lee en la tarjeta", () => {
  it("el tipo del catálogo, hasta que se cambia a mano; sin él, la etiqueta de antes", () => {
    expect(tipoVisto(instalacion(), {})).toBe("Proyectos · Instalación");
    expect(tipoVisto(instalacion(), { subtipo: "Levantamiento" })).toBe("Tarea · Levantamiento");
    expect(tipoVisto(instalacion(), { clientId: 2 })).toBe("Tarea · Instalación");
    expect(tipoVisto(instalacion(HECTOR, { tipoNombre: undefined }), {})).toBe("Tarea · Instalación");
  });

  it("el traslado con su dirección y los minutos de ida y vuelta, mientras no cambie el lugar", () => {
    expect(textoTraslado(trasladoEfectivo(instalacion(), {})!)).toBe("Campus Norte, Av. Las Torres 100 · 35 min ida y vuelta");
    expect(textoTraslado({ lugar: "Bodega", direccion: null, lat: null, lng: null, minutos: null })).toBe("Bodega");
    expect(trasladoEfectivo(instalacion(), { lugar: "Campus Sur" })).toBeNull();
  });
});

describe("qué recibe cada persona", () => {
  it("manda la API; si no lo dice, la lista local", () => {
    const opciones = { clientes: [], proyectos: [], recibe: { "8": ["proyecto", "obra", "inventado"] } };
    expect(tiposQueRecibe(opciones, 8)).toEqual(["obra", "proyecto"]);
    expect(tiposQueRecibe(opciones, 9)).toBeNull();
    expect(tiposQueRecibe({ clientes: [], proyectos: [] }, 8)).toBeNull();
    const p = instalacion(HECTOR, { tipo: "proyecto", payload: { ...instalacion().payload, coreKind: "proyecto" } });
    const ctx = { destinoEmail: "hector.zamudio@ejemplo.test", isSuperAdmin: true };
    expect(bloqueos(p, p.payload, ctx)).toContain("A esta persona no se le puede asignar proyecto.");
    expect(bloqueos(p, p.payload, { ...ctx, recibe: ["proyecto"] })).toEqual([]);
  });
});

describe("preguntas", () => {
  it("la obligatoria bloquea solo a sus tarjetas y con su texto; la opcional no", () => {
    const qs = [pregunta({ indices: [1] }), pregunta({ clave: "dias", obligatoria: false, texto: "¿Lo reparto?" })];
    expect(preguntasQueBloquean(qs, 0, instalacion(), {})).toEqual([]);
    expect(preguntasQueBloquean(qs, 1, instalacion(), {}).map((q) => q.texto)).toEqual(["¿A qué sucursal van?"]);
  });

  it("se resuelve a mano: lugar, proyecto, persona, cliente o un título que diga de qué es", () => {
    const p = instalacion();
    const abierta = (clave: PreguntaAsistente["clave"], aj: Parameters<typeof preguntasQueBloquean>[3]) => preguntasQueBloquean([pregunta({ clave })], 0, p, aj).length === 1;
    expect([abierta("lugar", {}), abierta("lugar", { lugar: " " }), abierta("lugar", { lugar: "Campus Sur" })]).toEqual([true, true, false]);
    expect([abierta("proyecto", { projectId: null }), abierta("proyecto", { projectId: 31 }), abierta("proyecto", { clientId: 2 })]).toEqual([true, false, false]);
    expect([abierta("quien", {}), abierta("quien", { responsableId: 9 })]).toEqual([true, false]);
    expect([abierta("cliente", { clientId: null }), abierta("cliente", { clientId: 2 }), abierta("cliente", { clienteNuevo: "Cafés Mirador" })]).toEqual([true, false, false]);
    expect([abierta("que", { titulo: "Curso" }), abierta("que", { titulo: "Curso de cámaras para técnicos" })]).toEqual([true, false]);
  });

  it("la pregunta va por delante y no se repite el aviso general", () => {
    const q = pregunta({ clave: "proyecto", texto: "¿De qué proyecto de Instituto Alameda es?" });
    expect(motivosConPreguntas(["Elige el proyecto.", "Indica cuánto tiempo toma.", "Elige de qué proyecto es esta actividad."], [q])).toEqual([
      "¿De qué proyecto de Instituto Alameda es?",
      "Indica cuánto tiempo toma.",
    ]);
  });

  it("ya no se enseña la que se resolvió a mano o es de una tarjeta creada", () => {
    const ps = [instalacion(), instalacion(BRUNO)];
    const qs = [pregunta({ indices: [0, 1] })];
    expect(preguntasVigentes(qs, ps, { 0: { lugar: "Campus Sur" } }, () => false)[0].indices).toEqual([1]);
    expect(preguntasVigentes(qs, ps, { 0: { lugar: "Campus Sur" } }, (i) => i === 1)).toEqual([]);
  });

  it("si una propuesta se reparte en días, su pregunta sigue a cada día", () => {
    const larga = instalacion(HECTOR, { agenda: { dia: "2026-12-21", hora: "09:00", hasta: "2026-12-22", horaDicha: true } });
    const r = prepararRespuesta({ propuestas: [larga, instalacion(BRUNO)], aclaracion: null, uso: null, preguntas: [pregunta({ indices: [0] }), pregunta({ clave: "quien", indices: [1] })] });
    expect(r.propuestas).toHaveLength(3);
    expect(r.preguntas!.map((q) => q.indices)).toEqual([[0, 1], [2]]);
    // Una API anterior no manda preguntas: se queda sin ellas.
    expect(prepararRespuesta({ propuestas: [larga], aclaracion: null, uso: null }).preguntas).toBeUndefined();
  });
});

describe("contestar con las opciones", () => {
  const qs = [
    pregunta({ opciones: ["Campus Norte", "Campus Sur"] }),
    pregunta({ clave: "dias", texto: "¿Lo reparto?", opciones: ["2 días", "Un solo día"] }),
  ];

  it("con varias preguntas cada opción se suma al texto, cambia a la otra de su pregunta y se quita al tocarla otra vez", () => {
    let t = alternarOpcion("Que lleven escalera", qs, 0, "Campus Norte");
    t = alternarOpcion(t, qs, 1, "2 días");
    expect(t).toBe("Que lleven escalera\nCampus Norte\n2 días");
    t = alternarOpcion(t, qs, 0, "Campus Sur");
    expect(t).toBe("Que lleven escalera\n2 días\nCampus Sur");
    expect([opcionPuesta(t, qs, 0, "Campus Sur"), opcionPuesta(t, qs, 0, "Campus Norte")]).toEqual([true, false]);
    expect(alternarOpcion(t, qs, 0, "Campus Sur")).toBe("Que lleven escalera\n2 días");
  });

  it("si dos preguntas ofrecen lo mismo, se dice de cuál es", () => {
    const iguales = [pregunta({ opciones: ["Sin traslado"] }), pregunta({ texto: "¿Dónde es lo de Cafés Mirador?", opciones: ["Sin traslado"] })];
    expect(lineaDeOpcion(iguales, 1, "Sin traslado")).toBe("En la 2: Sin traslado");
    const t = alternarOpcion("", iguales, 1, "Sin traslado");
    expect([opcionPuesta(t, iguales, 0, "Sin traslado"), opcionPuesta(t, iguales, 1, "Sin traslado")]).toEqual([false, true]);
  });

  it("con una sola se manda junto con lo escrito", () => {
    expect(respuestaConOpcion("", "Campus Norte")).toBe("Campus Norte");
    expect(respuestaConOpcion("Y son 6 cámaras", "Campus Norte")).toBe("Y son 6 cámaras\nCampus Norte");
  });

  it("el mensaje numera las preguntas y la conversación no pasa del tope, sin perder el pedido", () => {
    expect(mensajeDePreguntas([])).toBeNull();
    expect(mensajeDePreguntas(qs.slice(0, 1))).toBe("¿A qué sucursal van?");
    expect(mensajeDePreguntas(qs)).toBe("Me falta esto para dejarlas completas:\n1. ¿A qué sucursal van?\n2. ¿Lo reparto?");
    let hilo: MensajeChat[] = [];
    for (let i = 0; i < 40; i++) hilo = sumarMensaje(hilo, i % 2 ? "ia" : "persona", `mensaje ${i}`);
    expect(hilo).toHaveLength(24);
    expect([hilo[0].texto, hilo[1].texto, hilo[23].texto]).toEqual(["mensaje 0", "mensaje 17", "mensaje 39"]);
    expect(sumarMensaje(hilo, "ia", null)).toHaveLength(24);
  });
});

describe("reemplazar las tarjetas al contestar", () => {
  it("lo creado se queda y no se vuelve a proponer, y las preguntas se acomodan", () => {
    const r = reemplazarTarjetas(
      [{ propuesta: instalacion(), ajustes: {}, creada: true }, { propuesta: instalacion(BRUNO), ajustes: {} }],
      [instalacion(), instalacion(BRUNO)],
      [pregunta({ indices: [0, 1] }), pregunta({ clave: "quien", indices: [0] })],
    );
    expect(r.propuestas.map((p) => p.responsable?.nombre)).toEqual(["Bruno Alcázar", "Héctor Zamudio"]);
    expect(r.origen).toEqual([1, 0]);
    expect(r.preguntas).toHaveLength(1);
    expect(r.preguntas[0].indices).toEqual([0]);
  });

  it("tampoco se repite si se creó con otra persona o título puestos a mano", () => {
    const creada = { propuesta: instalacion(), ajustes: { responsableId: 9, titulo: "Montar cámaras" }, creada: true };
    expect(reemplazarTarjetas([creada], [instalacion()]).propuestas).toHaveLength(1);
    expect(reemplazarTarjetas([creada], [instalacion(BRUNO, { titulo: "Montar cámaras" })]).propuestas).toHaveLength(1);
    // Otro día es otro trabajo.
    expect(reemplazarTarjetas([creada], [instalacion(HECTOR, { agenda: { dia: "2026-12-24", hora: "09:00", hasta: null, horaDicha: true } })]).propuestas).toHaveLength(2);
  });

  it("conserva lo corregido a mano en la misma tarjeta y suelta solo el dato que cambió en el chat", () => {
    const previa = {
      propuesta: instalacion(),
      ajustes: { prioridad: "Alta" as const, duracionMin: 120, lugar: "Campus Sur", dia: "2026-12-23", etapaId: 7 },
      automatico: { dia: "2026-12-23", etapaId: 7 },
    };
    expect(reemplazarTarjetas([previa], [instalacion()]).ajustes[0]).toEqual({ prioridad: "Alta", duracionMin: 120, lugar: "Campus Sur" });
    const dicho = instalacion(HECTOR, { duracionMin: 180, duracionOrigen: "dicha" });
    expect(reemplazarTarjetas([previa], [dicho]).ajustes[0]).toEqual({ prioridad: "Alta", lugar: "Campus Sur" });
    // Otra persona, otro título u otro día: empieza limpia.
    expect(reemplazarTarjetas([previa], [instalacion(BRUNO)]).ajustes[0]).toBeUndefined();
  });

  it("lo descartado sigue descartado y una nueva llega sin estado", () => {
    const r = reemplazarTarjetas([{ propuesta: instalacion(), ajustes: {}, descartada: true }], [instalacion(), instalacion(BRUNO)]);
    expect(r.origen).toEqual([0, null]);
  });

  it("los días que faltan de una serie empezada siguen en la misma serie", () => {
    const dia = (n: number, serieClave: string) => instalacion(HECTOR, { titulo: `Instalar cámaras, día ${n} de 2`, payload: { ...instalacion().payload, serieClave, serieDia: n } });
    const r = reemplazarTarjetas([{ propuesta: dia(1, "ia-vieja"), ajustes: {}, creada: true }], [dia(1, "ia-nueva"), dia(2, "ia-nueva")]);
    expect(r.propuestas.map((p) => p.payload.serieClave)).toEqual(["ia-vieja", "ia-vieja"]);
  });
});

describe("el botón que las crea todas", () => {
  it("cuenta las listas y dice qué le falta a cada una", () => {
    const lista = { persona: "Héctor Zamudio", titulo: "Instalar", motivos: [] };
    const falta = { persona: "Bruno Alcázar", titulo: "Instalar", motivos: ["¿A qué sucursal van?"] };
    expect(resumenDeCrear([lista, { ...lista, persona: "Bruno Alcázar" }])).toEqual({ listas: 2, texto: "Asignar 2", faltan: [] });
    expect(resumenDeCrear([lista, falta])).toEqual({ listas: 1, texto: "Asignar 1 de 2", faltan: [{ quien: "Bruno Alcázar", motivo: "¿A qué sucursal van?" }] });
    expect(resumenDeCrear([falta, { ...falta, titulo: "Documentar" }])).toMatchObject({
      listas: 0,
      texto: "Asignar 0 de 2",
      faltan: [{ quien: "Bruno Alcázar, «Instalar»" }, { quien: "Bruno Alcázar, «Documentar»" }],
    });
  });
});

describe("interpretar", () => {
  const responder = (...rs: Array<[number, unknown]>) => {
    const f = vi.fn();
    for (const [status, cuerpo] of rs) f.mockResolvedValueOnce(new Response(JSON.stringify(cuerpo), { status }));
    vi.stubGlobal("fetch", f);
    return () => f.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string));
  };
  const vacia = { propuestas: [], aclaracion: null, uso: null };
  afterEach(() => vi.unstubAllGlobals());

  it("con chat manda la versión y lo ya dicho; sin chat, como siempre", async () => {
    const cuerpos = responder([200, vacia], [200, vacia], [200, vacia]);
    await interpretar("tok", "uno", { conversacion: [] });
    await interpretar("tok", "Campus Norte", { conversacion: [{ de: "persona", texto: "uno" }] });
    await interpretar("tok", "uno");
    expect(cuerpos()).toEqual([{ texto: "uno", version: 2 }, { texto: "Campus Norte", conversacion: [{ de: "persona", texto: "uno" }], version: 2 }, { texto: "uno" }]);
  });

  it("una API anterior que no conoce los campos recibe todo lo dicho en un solo texto", async () => {
    const cuerpos = responder([400, { message: ["property conversacion should not exist", "property version should not exist"] }], [200, vacia]);
    await interpretar("tok", "Campus Norte", { conversacion: [{ de: "persona", texto: "Que Héctor instale" }, { de: "ia", texto: "¿Dónde?" }] });
    expect(cuerpos()[1]).toEqual({ texto: "Que Héctor instale. Campus Norte" });
  });

  it("también con el mensaje en español que contesta la API de verdad", async () => {
    const cuerpos = responder([400, { message: ["El campo «version» no se admite aquí"] }], [200, vacia]);
    await interpretar("tok", "Que Héctor instale", {});
    expect(cuerpos()).toEqual([{ texto: "Que Héctor instale", version: 2 }, { texto: "Que Héctor instale" }]);
  });

  it("otro error no se reintenta", async () => {
    const cuerpos = responder([500, { message: "falló" }]);
    await expect(interpretar("tok", "uno", {})).rejects.toThrow(/falló/);
    expect(cuerpos()).toHaveLength(1);
  });
});
