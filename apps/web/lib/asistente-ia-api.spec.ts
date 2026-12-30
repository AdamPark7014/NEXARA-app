import { describe, expect, it, vi } from "vitest";

const ventas = vi.hoisted(() => ({ createSalesClient: vi.fn(), provisionSalesServiceClient: vi.fn() }));
vi.mock("@/lib/sales-api", () => ventas);
import {
  agendaFinal,
  altaRapidaCliente,
  areaPorCliente,
  bloqueos,
  lugarConNumero,
  clienteDeSeccion,
  seccionDeAlta,
  clientePendiente,
  correccionDe,
  lugarEfectivo,
  nombreParaAlta,
  pasoEquipo,
  pasosEquipo,
  payloadFinal,
  reglaEncargo,
  subtipoEfectivo,
  tareaEquivalente,
  textoCorreccion,
  textoCuando,
  textoTipo,
  type PropuestaActividad,
  type SucursalOpcion,
} from "./asistente-ia-api";

const base: PropuestaActividad = {
  tipo: "servicio",
  tipoEtiqueta: "Servicio",
  razonTipo: "Revisión técnica",
  resumen: "Servicio para (sin responsable) en Tox hoy 15:00",
  titulo: "Revisar cámaras",
  textoResponsable: "Juan",
  responsable: null,
  responsableCandidatos: [
    { id: 9, nombre: "Juan González" },
    { id: 10, nombre: "Juan Sánchez" },
  ],
  textoCliente: "Tox",
  cliente: null,
  clienteCandidatos: [{ id: 1, nombre: "TOX Logística" }],
  sucursal: null,
  proyecto: null,
  proyectoCandidatos: [],
  fechaInicio: null,
  agenda: { dia: null, hora: null, hasta: null, horaDicha: false },
  duracionMin: null,
  prioridad: "Media",
  encargo: null,
  indicaciones: null,
  faltantes: ["responsable", "cliente", "fecha", "duración"],
  avisos: [],
  payload: { titulo: "Revisar cámaras", coreKind: "servicio", creadoPorId: 1 },
};

/** Una propuesta completa: «que Carolina revise mañana a las 9 las cámaras de Tox, 2 horas». */
const lista: PropuestaActividad = {
  ...base,
  responsable: { id: 8, nombre: "Carolina Pérez" },
  responsableCandidatos: [],
  cliente: { id: 1, nombre: "TOX Logística" },
  clienteCandidatos: [],
  agenda: { dia: "2026-10-24", hora: "09:00", hasta: null, horaDicha: true },
  duracionMin: 120,
  faltantes: [],
  payload: {
    titulo: "Revisar cámaras",
    coreKind: "servicio",
    creadoPorId: 1,
    responsableId: 8,
    clientId: 1,
    tiempoEstimadoMin: 120,
    fechaInicio: "2026-10-24T15:00:00.000Z",
    fechaEntregaEsperada: "2026-10-24T15:00:00.000Z",
    fechaMaxima: "2026-10-24T15:00:00.000Z",
  },
};

describe("asistente IA en la pizarra", () => {
  it("aplica lo que se eligió en la tarjeta", () => {
    expect(payloadFinal(base, { responsableId: 9, clientId: 1 })).toMatchObject({ responsableId: 9, clientId: 1 });
    expect(payloadFinal({ ...base, payload: { ...base.payload, clientId: 4 } }, { clientId: null }).clientId).toBeUndefined();
    const texto = payloadFinal(lista, { titulo: "  Revisar DVR  ", indicaciones: " ", prioridad: "Alta", duracionMin: 90 });
    expect(texto).toMatchObject({ titulo: "Revisar DVR", prioridad: "Alta", tiempoEstimadoMin: 90 });
    expect(texto.indicaciones).toBeUndefined();
  });

  it("sin cambiar la agenda se manda la de la IA tal cual", () => {
    const p = payloadFinal(lista, {});
    expect(p.fechaInicio).toBe("2026-10-24T15:00:00.000Z");
    expect(p.periodoFin).toBeUndefined();
  });

  it("día, hora y último día se guardan como el formulario «Asignar» (hora de CDMX)", () => {
    const varios = payloadFinal(lista, { hora: "10:30", hasta: "2026-10-28" });
    expect(varios).toMatchObject({
      fechaInicio: "2026-10-24T16:30:00.000Z",
      fechaEntregaEsperada: "2026-10-24T16:30:00.000Z",
      fechaMaxima: "2026-10-24T16:30:00.000Z",
    });
    expect(varios.periodoInicio).toBeUndefined();
    expect(varios.periodoFin).toBeUndefined();
    // Quitar el día deja la actividad sin fechas.
    const sinDia = payloadFinal(lista, { dia: "" });
    expect(sinDia.fechaInicio).toBeUndefined();
    expect(sinDia.fechaMaxima).toBeUndefined();
    // Un último día antes del primero no se manda (y la tarjeta lo bloquea).
    expect(payloadFinal(lista, { hasta: "2026-10-20" }).periodoFin).toBeUndefined();
    expect(agendaFinal(base, { dia: "2026-10-24" })).toEqual({ dia: "2026-10-24", hora: "10:00", hasta: null, horaDicha: false, compromiso: null });
    // Sin hora dicha empieza a la entrada de quien ejecuta: la cuadrilla, a las 8.
    expect(agendaFinal(base, { dia: "2026-10-24" }, "08:00").hora).toBe("08:00");
    const porEntrada = { ...lista, agenda: { dia: "2026-10-24", hora: "10:00", hasta: null, horaDicha: false, horaPorEntrada: true } };
    expect(agendaFinal(porEntrada, { responsableId: 3 }, "08:00").hora).toBe("08:00");
    expect(payloadFinal(porEntrada, { responsableId: 3 }, { entrada: "08:00" }).fechaInicio).toBe("2026-10-24T14:00:00.000Z");
    // Lo que se dijo no se mueve.
    expect(agendaFinal(lista, { responsableId: 3 }, "08:00").hora).toBe("09:00");
  });

  it("no deja crear sin responsable, cliente, día del servicio ni tiempo estimado", () => {
    expect(bloqueos(base, base.payload, {})).toEqual([
      "Elige a quién se le asigna.",
      "Un servicio necesita un cliente registrado.",
      "Indica el día del servicio.",
      "Indica cuánto tiempo toma.",
    ]);
    expect(bloqueos(lista, payloadFinal(lista, {}), {})).toEqual([]);
    const alReves = { hasta: "2026-10-20" };
    expect(bloqueos(lista, payloadFinal(lista, alReves), { agenda: agendaFinal(lista, alReves) })).toEqual([
      "El último día no puede ser antes del primero.",
    ]);
  });

  it("respeta los tipos que recibe cada persona", () => {
    const payload = payloadFinal(lista, { responsableId: 9 });
    // Juan (campo de David) recibe tarea/proyecto/obra, no servicio.
    expect(
      bloqueos(lista, payload, { creadorEmail: "gerencia@nexara.com.mx", destinoEmail: "juan.gonzalez@nexara.com.mx" }),
    ).toEqual(["A esta persona no se le puede asignar servicio."]);
    expect(bloqueos(lista, payload, { creadorEmail: "gerencia@nexara.com.mx", destinoEmail: "soporte@nexara.com.mx" })).toEqual([]);
  });

  it("encargo con las reglas de «Asignar»", () => {
    // Luis + servicio: siempre despacho, aunque la IA dijera ejecución.
    const luis = "direccion.operaciones@nexara.com.mx";
    expect(payloadFinal({ ...lista, encargo: "ejecucion" }, {}, { destinoEmail: luis }).assignmentCharge).toBe("despacho");
    expect(reglaEncargo("tarea", luis, null)).toEqual({ valor: "ejecucion", fijo: true, ofrecer: false });
    // David elige: sin elegir, no se crea.
    const david = "operaciones@nexara.com.mx";
    const obra = { ...lista, tipo: "obra" as const, tipoEtiqueta: "Obra", payload: { ...lista.payload, coreKind: "obra", projectId: 3 } };
    expect(bloqueos(obra, payloadFinal(obra, {}, { destinoEmail: david }), { destinoEmail: david, creadorEmail: "gerencia@nexara.com.mx" })).toContain(
      "Elige si la hace en persona o la reparte a su equipo.",
    );
    expect(payloadFinal(obra, { encargo: "despacho" }, { destinoEmail: david }).assignmentCharge).toBe("despacho");
    // A quien no reparte no se le pone encargo.
    expect(payloadFinal({ ...lista, encargo: "despacho" }, {}, { destinoEmail: "soporte@nexara.com.mx" }).assignmentCharge).toBeUndefined();
  });

  it("después de crear, el responsable queda con su tiempo estimado (y el cupo en el despacho)", () => {
    expect(pasoEquipo(lista, payloadFinal(lista, {}), "soporte@nexara.com.mx")).toEqual({ userId: 8, rol: "LEAD", horasPlan: 2 });
    expect(pasoEquipo(lista, payloadFinal(lista, { duracionMin: 90 }), "jose.ramirez@nexara.com.mx")).toEqual({
      userId: 8,
      rol: "LEAD",
      horasPlan: 1.5,
      indicaciones: "Cupo: 1 persona.",
    });
    expect(pasoEquipo(base, base.payload)).toBeNull();
  });

  it("cambiar el tipo rehace los campos como el API (coreKind, activityType, ticketType, ticketTypeCustom)", () => {
    const proyectos = [{ id: 30, nombre: "CCTV Nave 2", clientId: 5 }];
    // Servicio → tarea Junta.
    const tarea = payloadFinal(lista, { tipo: "tarea", subtipo: "Junta" });
    expect(tarea).toMatchObject({ coreKind: "tarea", activityType: "INTERNAL", ticketType: "OTRO", ticketTypeCustom: "Junta" });
    // Servicio → obra: proyecto (y su cliente) y la etapa propuesta.
    const obra = payloadFinal(lista, { tipo: "obra", projectId: 30, etapaId: 7 }, { proyectos });
    expect(obra).toMatchObject({ coreKind: "obra", activityType: "CLIENT", ticketType: "INSTALACION", projectId: 30, clientId: 5, projectMilestoneId: 7 });
    expect(obra.ticketTypeCustom).toBeUndefined();
    // Sin proyecto, una obra no se crea.
    expect(bloqueos(lista, payloadFinal(lista, { tipo: "obra" }), {})).toContain("Elige el proyecto.");
    // Comercial y de vuelta a servicio: el subtipo por omisión de cada uno.
    expect(payloadFinal(lista, { tipo: "comercial" })).toMatchObject({ ticketType: "OTRO", ticketTypeCustom: "COMERCIAL" });
    expect(payloadFinal(lista, { tipo: "administrativa" })).toMatchObject({ ticketType: "OTRO", ticketTypeCustom: "ADMINISTRATIVA", coreKind: "administrativa" });
    expect(subtipoEfectivo({ ...lista, tipo: "tarea", payload: { ...lista.payload, ticketTypeCustom: "Entrega" } }, { tipo: "servicio" })).toBe("PREVENTIVO");
    expect(subtipoEfectivo(lista, { tipo: "tarea" })).toBe("Otro…");
    expect(
      payloadFinal(lista, { tipo: "tarea", subtipo: "Otro…", otroNombre: "Pintar rack" }),
    ).toMatchObject({ ticketType: "OTRO", ticketTypeCustom: "Otro: Pintar rack" });
  });

  it("«Entregar a más tardar» deja la fecha máxima y la entrega a esa hora (sin periodo)", () => {
    const p = payloadFinal(lista, { compromiso: "13:30" });
    expect(p).toMatchObject({
      fechaInicio: "2026-10-24T15:00:00.000Z",
      fechaMaxima: "2026-10-24T19:30:00.000Z",
      fechaEntregaEsperada: "2026-10-24T19:30:00.000Z",
    });
    // La que propuso la IA se respeta; borrarla vuelve al fin del día.
    const conIA = { ...lista, agenda: { ...lista.agenda!, compromiso: "18:00" } };
    expect(payloadFinal(conIA, { compromiso: "" }).fechaMaxima).toBe("2026-10-24T15:00:00.000Z");
    // Con varios días no aplica: vence el último.
    expect(agendaFinal(conIA, { hasta: "2026-10-26" }).compromiso).toBeNull();
    // Antes de la hora de inicio, no se crea.
    const mal = { ...lista.agenda!, compromiso: "08:00" };
    expect(bloqueos(lista, payloadFinal(lista, { compromiso: "08:00" }), { agenda: mal })).toContain(
      "«Entregar a más tardar» tiene que ser después de la hora de inicio.",
    );
  });

  it("el lugar se escribe libre o se toma de una sucursal del cliente con sus datos", () => {
    const sucursales: SucursalOpcion[] = [
      { id: 60, nombre: "CEDIS Puebla", clientId: 1, branchNumber: "7", city: "Puebla", state: "Puebla", address: "Av. 1" },
      { id: 61, nombre: "CEDIS Puebla", clientId: 2, branchNumber: "9", city: "Cholula", state: "Puebla", address: null },
    ];
    expect(payloadFinal(lista, { lugar: "cedis puebla" }, { sucursales })).toMatchObject({
      branchName: "CEDIS Puebla",
      branchNumber: "7",
      branchCity: "Puebla",
      branchAddress: "Av. 1",
    });
    // También con su número.
    expect(payloadFinal(lista, { lugar: "7" }, { sucursales })).toMatchObject({ branchName: "CEDIS Puebla", branchNumber: "7" });
    const libre = payloadFinal(lista, { lugar: " Tienda Maja " }, { sucursales });
    expect(libre.branchName).toBe("Tienda Maja");
    expect(libre.branchNumber).toBeUndefined();
    expect(payloadFinal({ ...lista, payload: { ...lista.payload, branchName: "Talks" } }, { lugar: "" }).branchName).toBeUndefined();
    expect(lugarEfectivo({ ...lista, payload: { ...lista.payload, branchName: "Nave 2" } }, {})).toBe("Nave 2");
  });

  it("si se cambia el cliente, la sucursal de la IA (de otro cliente) no se arrastra", () => {
    const conSucursal: PropuestaActividad = {
      ...lista,
      sucursal: { id: 60, nombre: "CEDIS Puebla" },
      payload: { ...lista.payload, branchName: "CEDIS Puebla", branchNumber: "7", branchCity: "Puebla" },
    };
    const otro = payloadFinal(conSucursal, { clientId: 2 });
    expect(otro.clientId).toBe(2);
    expect(otro.branchName).toBeUndefined();
    expect(otro.branchNumber).toBeUndefined();
    expect(payloadFinal(conSucursal, {}).branchNumber).toBe("7");
  });

  it("un título vacío no se crea (no vuelve en silencio al de la IA)", () => {
    const p = payloadFinal(lista, { titulo: "   " });
    expect(p.titulo).toBe("");
    expect(bloqueos(lista, p, {})).toContain("Escribe el título.");
  });

  it("las correcciones de nombres se dicen en su campo", () => {
    const p: PropuestaActividad = {
      ...lista,
      correcciones: [
        { campo: "cliente", de: "talks", a: "TOX Logística", como: "parecido" },
        { campo: "responsable", de: "Caro", a: "Carolina Pérez", como: "apodo" },
      ],
    };
    expect(textoCorreccion(correccionDe(p, "cliente"))).toBe("Corregido de «talks»");
    expect(textoCorreccion(correccionDe(p, "responsable"))).toBe("Dijiste «Caro»");
    expect(correccionDe(p, "lugar")).toBeNull();
    // Un API anterior no manda correcciones.
    expect(correccionDe(lista, "cliente")).toBeNull();
  });

  it("la agenda y el tipo se leen en una línea", () => {
    const hoy = "2026-11-03";
    expect(textoCuando({ dia: hoy, hora: "09:30", hasta: null, horaDicha: true, compromiso: "17:00" }, hoy)).toBe("Hoy, 9:30 a. m. · a más tardar 5:00 p. m.");
    expect(textoCuando({ dia: "2026-11-04", hora: "12:00", hasta: null, horaDicha: true }, hoy)).toBe("Mañana, 12:00 p. m.");
    expect(textoCuando({ dia: "2026-11-05", hora: "00:15", hasta: null, horaDicha: true }, hoy)).toBe("jue 5 nov, 12:15 a. m.");
    expect(textoCuando({ dia: hoy, hora: "10:30", hasta: "2026-11-06", horaDicha: false }, hoy)).toBe("Desde hoy al vie 6 nov");
    expect(textoCuando({ dia: "2026-11-09", hora: "10:00", hasta: "2026-11-13", horaDicha: false }, hoy)).toBe("Del lun 9 nov al vie 13 nov");
    expect(textoCuando({ dia: null, hora: null, hasta: null, horaDicha: false }, hoy)).toBe("");
    expect(textoTipo("servicio", "CORRECTIVO")).toBe("Servicio · Correctivo");
    expect(textoTipo("tarea", "Instalación")).toBe("Tarea · Instalación");
    expect(textoTipo("comercial", null)).toBe("Comercial");
    expect(textoTipo("administrativa", null)).toBe("Administrativa");
  });

  it("el cliente nuevo cuenta para el servicio y se cancela al elegir otro", () => {
    const nuevo = { ...base, cliente: null, clienteNuevo: "Toks", tipo: "servicio" as const, payload: { ...base.payload, clientId: undefined, coreKind: "servicio" } };
    expect(clientePendiente(nuevo, {})).toBe("Toks");
    expect(clientePendiente(nuevo, { clientId: 3 })).toBeNull();
    expect(clientePendiente(nuevo, { clientId: null })).toBeNull();
    expect(clientePendiente(nuevo, { clientId: 3, clienteNuevo: "Otro" })).toBe("Otro");
    expect(clientePendiente(nuevo, { clienteNuevo: null })).toBeNull();
    // Una obra lleva el cliente de su proyecto.
    expect(clientePendiente(nuevo, { tipo: "obra" })).toBeNull();
    const payload = payloadFinal(nuevo, {});
    expect(bloqueos(nuevo, payload, { clienteNuevo: "Toks" })).not.toContain("Un servicio necesita un cliente registrado.");
    expect(bloqueos(nuevo, payload, {})).toContain("Un servicio necesita un cliente registrado.");
    // Con cliente nuevo propuesto, ese es el nombre del alta aunque el lugar diga otra cosa.
    expect(nombreParaAlta({ ...nuevo, payload: { ...nuevo.payload, branchName: "Sucursal Centro" } }, {}, [])).toBe("Toks");
  });

  it("lo que una persona no recibe pasa a la tarea equivalente", () => {
    expect(tareaEquivalente("servicio", "CORRECTIVO")).toEqual({ tipo: "tarea", subtipo: "Correctivo y diagnóstico" });
    expect(tareaEquivalente("servicio", "EMERGENCIA")).toEqual({ tipo: "tarea", subtipo: "Correctivo y diagnóstico" });
    expect(tareaEquivalente("servicio", "PREVENTIVO")).toEqual({ tipo: "tarea", subtipo: "Mantenimiento preventivo" });
    expect(tareaEquivalente("servicio", "INSTALACION")).toEqual({ tipo: "tarea", subtipo: "Instalación" });
    expect(tareaEquivalente("obra", null)).toEqual({ tipo: "tarea", subtipo: "Instalación" });
    expect(tareaEquivalente("comercial", null)).toEqual({ tipo: "tarea", subtipo: "Reporte / documentación" });
    expect(tareaEquivalente("administrativa", null)).toEqual({ tipo: "tarea", subtipo: "Reporte / documentación" });
  });

  it("alta rápida de cliente: con el nombre entendido y nunca si ya hay uno igual o la IA lo encontró", () => {
    const sinCliente: PropuestaActividad = { ...base, textoCliente: "Talk", payload: { ...base.payload, branchName: "Toks" } };
    // El lugar ya corregido manda sobre lo que escribió la IA; lo escrito en la tarjeta, sobre ambos.
    expect(nombreParaAlta(sinCliente, {}, [])).toBe("Toks");
    expect(nombreParaAlta(sinCliente, { lugar: "Toks Angelópolis" }, [])).toBe("Toks Angelópolis");
    expect(nombreParaAlta({ ...sinCliente, payload: base.payload }, {}, [])).toBe("Talk");
    // Igual a uno de la lista (sin acentos ni mayúsculas): no se duplica.
    expect(nombreParaAlta(sinCliente, {}, [{ id: 3, nombre: "TOKS." }])).toBeNull();
    // La IA lo encontró (aunque sea por parecido): tampoco.
    expect(nombreParaAlta(lista, {}, [])).toBeNull();
    expect(nombreParaAlta({ ...base, textoCliente: null }, {}, [])).toBeNull();
  });

  it("un cliente nuevo entra a la sección de su actividad: solo un servicio lo mete a Servicios (22-12-2026)", () => {
    expect(seccionDeAlta("servicio")).toBe("CORPORATIVO");
    expect(seccionDeAlta("tarea", "servicios.documentacion")).toBe("CORPORATIVO");
    expect(seccionDeAlta("tarea", "proyectos.levantamiento")).toBe("PROYECTO");
    expect(seccionDeAlta("obra")).toBe("PROYECTO");
    for (const tipo of ["tarea", "administrativa", "comercial"] as const) expect(seccionDeAlta(tipo)).toBe("COMERCIAL");
  });

  it("un servicio con el cliente de un proyecto no se puede confirmar, y dice de dónde es", () => {
    const pago = { responsableId: 3, titulo: "x", coreKind: "servicio", clientId: 5, fechaInicio: "2026-12-23T16:00:00Z", tiempoEstimadoMin: 60 };
    const motivos = (extra: object, sectores?: string[]) => bloqueos(base, { ...pago, ...extra }, { cliente: { nombre: "Escuela Alameda", sectores } });
    expect(motivos({}, ["PROYECTO"])).toContain("Escuela Alameda no es cliente de Servicios, es de Proyectos: elige otro cliente o cambia el tipo.");
    expect(motivos({}, ["PROYECTO", "CORPORATIVO"]).join()).not.toContain("no es cliente");
    expect(motivos({ projectId: 9 }, ["PROYECTO"]).join()).not.toContain("no es cliente");
    expect(motivos({ coreKind: "administrativa" }, ["PROYECTO"]).join()).not.toContain("no es cliente");
    expect(motivos({}).join()).not.toContain("no es cliente");
  });

  it("el área la dice la actividad y, si no, el cliente", () => {
    expect(areaPorCliente(null, ["PROYECTO"])).toBe("Proyectos");
    expect(areaPorCliente(null, ["PROYECTO", "CORPORATIVO"])).toBe("Servicios");
    expect(areaPorCliente("PROYECTO", ["PROYECTO", "CORPORATIVO"])).toBe("Proyectos");
    expect(areaPorCliente(null, ["COMERCIAL"])).toBe("Comercial");
    expect(clienteDeSeccion(["PROYECTO"], "CORPORATIVO")).toBe(false);
    expect(clienteDeSeccion(undefined, "CORPORATIVO")).toBe(true);
  });

  it("el alta rápida es la del formulario: corporativo solo con el nombre y activado para operación", async () => {
    ventas.createSalesClient.mockResolvedValueOnce({ id: 40, name: "Toks", serviceClientId: null });
    ventas.provisionSalesServiceClient.mockResolvedValueOnce({ serviceClient: { id: 77 } });
    await expect(altaRapidaCliente("tok", " Toks ", { tipo: "servicio" })).resolves.toEqual({ id: 77, nombre: "Toks" });
    expect(ventas.createSalesClient).toHaveBeenCalledWith("tok", { name: "Toks", status: "Activo", tipo: "CORPORATIVO", altaRapida: true });
    // Si el padrón ya lo tenía activado, no se vuelve a activar.
    ventas.createSalesClient.mockResolvedValueOnce({ id: 41, name: "Sephora", serviceClientId: 12 });
    await expect(altaRapidaCliente("tok", "Sephora")).resolves.toEqual({ id: 12, nombre: "Sephora" });
    expect(ventas.provisionSalesServiceClient).toHaveBeenCalledTimes(1);
  });

  it("en una actividad comercial da de alta un cliente comercial, y lleva lo que se decidió en el aviso", async () => {
    ventas.createSalesClient.mockClear();
    ventas.createSalesClient.mockResolvedValue({ id: 5, name: "Toks", serviceClientId: 77 });
    await altaRapidaCliente("tok", "Toks", { tipo: "comercial", confirmarNuevo: true });
    expect(ventas.createSalesClient).toHaveBeenLastCalledWith("tok", { name: "Toks", status: "Activo", tipo: "COMERCIAL", altaRapida: true, confirmarNuevo: true });
    await altaRapidaCliente("tok", "BUAP", { tipo: "servicio", reutilizarId: 17 });
    expect(ventas.createSalesClient).toHaveBeenLastCalledWith("tok", { name: "BUAP", status: "Activo", tipo: "CORPORATIVO", altaRapida: true, reutilizarId: 17 });
    // En una tarea se usa tal cual está: al de un proyecto no se le suma otra sección.
    await altaRapidaCliente("tok", "BUAP", { tipo: "tarea", reutilizarId: 17, tipos: ["PROYECTO"] });
    expect(ventas.createSalesClient).toHaveBeenLastCalledWith("tok", { name: "BUAP", status: "Activo", tipo: "PROYECTO", altaProyecto: true, reutilizarId: 17 });
  });

  it("la complejidad y el motivo del tiempo viajan en el payload", () => {
    expect(payloadFinal({ ...lista, complejidad: "COMPLEJA" }, {})).toMatchObject({
      complejidad: "COMPLEJA",
      complejidadSugerida: "COMPLEJA",
    });
    expect(payloadFinal(lista, { complejidad: "CRITICA", estandarCambiadoMotivo: "  Hay que revisar el DVR  " })).toMatchObject({
      complejidad: "CRITICA",
      estandarCambiadoMotivo: "Hay que revisar el DVR",
    });
  });

  it("si se cambia el tiempo estimado pide motivo", () => {
    const payload = payloadFinal({ ...lista, duracionOrigen: "estimada", duracionMin: 120 }, { duracionMin: 180 });
    expect(bloqueos({ ...lista, duracionOrigen: "estimada", duracionMin: 120 }, payload, {})).toContain(
      "Indica por qué cambias el tiempo estimado.",
    );
    expect(
      bloqueos(
        { ...lista, duracionOrigen: "estimada", duracionMin: 120 },
        payloadFinal({ ...lista, duracionOrigen: "estimada", duracionMin: 120 }, { duracionMin: 180, estandarCambiadoMotivo: "Sitio más lejos" }),
        {},
      ),
    ).not.toContain("Indica por qué cambias el tiempo estimado.");
  });

  it("la tarjeta enseña el número de la sucursal; un lugar escrito a mano queda igual", () => {
    expect(lugarConNumero("Lago Azul", { branchName: "Lago Azul", branchNumber: "611" })).toBe("Lago Azul · 611");
    expect(lugarConNumero("611", { branchName: "Lago Azul", branchNumber: "611" })).toBe("Lago Azul · 611");
    expect(lugarConNumero("Bodega", { branchName: "Bodega" })).toBe("Bodega");
    expect(lugarConNumero("", { branchNumber: "611" })).toBe("");
  });

  it("pasosEquipo suma ayudantes y respeta el cupo del despacho", () => {
    const payload = payloadFinal(lista, {});
    expect(pasosEquipo(lista, payload, "soporte@nexara.com.mx", { ayudantes: [{ id: 2, nombre: "Juan" }] })).toEqual([
      { userId: 8, rol: "LEAD", horasPlan: 2 },
      { userId: 2, rol: "TECNICO", horasPlan: 2 },
    ]);
    expect(pasoEquipo(lista, payload, "jose.ramirez@nexara.com.mx", 3)).toEqual({
      userId: 8,
      rol: "LEAD",
      horasPlan: 2,
      indicaciones: "Cupo: 3 personas.",
    });
  });
});
