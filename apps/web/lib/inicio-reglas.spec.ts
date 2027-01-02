import { describe, expect, it } from "vitest";
import type { ActivityFeedItem } from "@/lib/activity-feed-api";
import type { GrupoBandeja } from "@/lib/bandeja";
import type { CotizacionRow } from "@/lib/cotizaciones-api";
import type { KpisEquipoResponse } from "@/lib/kpis-equipo";
import type { MeetingRow } from "@/lib/meetings-api";
import type { TeamBoardUser } from "@/lib/team-board-api";
import type { PendingApproval } from "@/lib/workflow-api";
import {
  UMBRAL_RUTINARIA,
  actividadReciente,
  sinPuntoDoble,
  recortar,
  agendaDeHoy,
  cifraATiempo,
  cifrasDeCotizaciones,
  compararPorcentaje,
  compararPuntos,
  construirEsperas,
  cuantoEspera,
  encabezadoEquipo,
  equipoPorExcepcion,
  esRutinaria,
  esperaDeWorkflow,
  fechaLargaMx,
  horaCorta,
  inicialesDe,
  lineaDelEquipo,
  nombrePila,
  rangosComparables,
  resumenDelDia,
  saludoPara,
  separarEsperas,
  telefonoMarcable,
  tipoDeEntidad,
  tituloDeEspera,
  totalDeEsperas,
} from "./inicio-reglas";

/** Un viernes 4 de diciembre de 2026, 09:41 en Ciudad de México (UTC-6). */
const AHORA = new Date("2026-12-04T15:41:00.000Z");

function aprobacion(id: number, entityType: string, resumen: PendingApproval["resumen"], createdAt = "2026-12-04T15:14:00.000Z", nombre = "Mariana López"): PendingApproval {
  return {
    id,
    stepId: 1,
    status: "PENDING",
    createdAt,
    resumen,
    instance: {
      id: 100 + id,
      entityId: 10 + id,
      entityType,
      currentStep: 1,
      isComplete: false,
      isCancelled: false,
      startedAt: createdAt,
      workflow: { name: "Flujo", entityType },
      startedBy: { id: 1, nombre },
    },
  } as PendingApproval;
}

describe("día, hora y saludo (hora de México)", () => {
  it("saluda según la hora de México, no la del navegador", () => {
    expect(saludoPara(AHORA)).toBe("Buenos días");
    expect(saludoPara(new Date("2026-12-04T21:00:00.000Z"))).toBe("Buenas tardes"); // 15:00
    expect(saludoPara(new Date("2026-12-05T02:00:00.000Z"))).toBe("Buenas noches"); // 20:00
    expect(saludoPara(new Date("2026-12-04T07:26:00.000Z"))).toBe("Buenas noches"); // 01:26
  });

  it("escribe el día y la hora en 24 h con dos dígitos", () => {
    expect(horaCorta(AHORA)).toBe("09:41");
    expect(horaCorta(new Date("2026-12-04T06:05:00.000Z"))).toBe("00:05");
    expect(fechaLargaMx(AHORA)).toBe("viernes 4 de diciembre, 09:41");
  });

  it("toma solo el primer nombre", () => {
    expect(nombrePila("Valeria Montes Ruiz")).toBe("Valeria");
    expect(nombrePila("", "dir@nexara.com.mx")).toBe("dir@nexara.com.mx");
  });
});

describe("tipo de lo que se autoriza", () => {
  it("elige etiqueta y clase por la entidad", () => {
    expect(tipoDeEntidad("EXPENSE")).toEqual({ etiqueta: "Gasto", clase: "gasto" });
    expect(tipoDeEntidad("VIATIC").clase).toBe("viatico");
    expect(tipoDeEntidad("PURCHASE_ORDER").clase).toBe("compra");
    expect(tipoDeEntidad("COTIZACION_MONTO")).toEqual({ etiqueta: "Cotización", clase: "cotizacion" });
    expect(tipoDeEntidad("ACTIVITY_CLOSURE").clase).toBe("actividad");
    expect(tipoDeEntidad("ALGO_NUEVO")).toEqual({ etiqueta: "Algo nuevo", clase: "generico" });
    expect(tipoDeEntidad(null).clase).toBe("generico");
  });

  it("no repite el tipo si el título ya lo trae y suma el detalle una sola vez", () => {
    expect(tituloDeEspera("Gasto", "Combustible de flotilla, noviembre", null)).toBe("Gasto · Combustible de flotilla, noviembre");
    expect(tituloDeEspera("Cotización", "Cotización NEX-0010", "Clínica Santa Elena")).toBe("Cotización NEX-0010 · Clínica Santa Elena");
    expect(tituloDeEspera("Viáticos", "Viático #12", null)).toBe("Viático #12");
    expect(tituloDeEspera("Orden de compra", "Orden de compra OC-1", "OC-1")).toBe("Orden de compra OC-1");
  });
});

describe("esperan tu aprobación", () => {
  const filas = [
    aprobacion(1, "PURCHASE_ORDER", { titulo: "Orden de compra OC-1187", detalle: "Almacén", monto: 48_720.5, moneda: "MXN" }),
    aprobacion(2, "EXPENSE", { titulo: "Combustible de flotilla", detalle: null, monto: 18_678.8, moneda: "MXN" }, "2026-12-02T15:00:00.000Z", "Fernanda Cruz"),
    aprobacion(3, "VIATIC", { titulo: "Tehuacán, 1 día", detalle: null, monto: 1_840, moneda: "MXN" }),
    aprobacion(4, "EXPENSE", { titulo: "Papelería", detalle: null, monto: 2_980, moneda: "MXN" }),
    aprobacion(5, "ACTIVITY_CLOSURE", { titulo: "Cierre AN-0012", detalle: null, monto: null, moneda: "MXN" }),
    aprobacion(6, "COTIZACION", { titulo: "Cotización NEX-0010", detalle: "Clínica Santa Elena", monto: 1_000, moneda: "USD" }),
  ];

  it("arma la fila con título, quién la pidió, importe y a dónde lleva «Revisar»", () => {
    const e = esperaDeWorkflow(filas[1]!);
    expect(e).toMatchObject({
      origen: "workflow",
      aprobacionId: 2,
      clase: "gasto",
      titulo: "Gasto · Combustible de flotilla",
      solicita: "Fernanda Cruz",
      importe: 18_678.8,
      href: "/erp/approvals?highlight=2",
    });
  });

  it("solo es rutinaria una firma de flujo con importe conocido, en pesos y bajo $5,000", () => {
    const e = filas.map(esperaDeWorkflow);
    expect(UMBRAL_RUTINARIA).toBe(5_000);
    expect(esRutinaria(e[2]!)).toBe(true); // 1,840
    expect(esRutinaria(e[3]!)).toBe(true); // 2,980
    expect(esRutinaria(e[0]!)).toBe(false); // 48,720
    expect(esRutinaria(e[4]!)).toBe(false); // sin importe: siempre se revisa
    expect(esRutinaria(e[5]!)).toBe(false); // dólares: no se compara contra pesos
    expect(esRutinaria({ ...e[3]!, importe: 5_000 })).toBe(false); // en el umbral ya se revisa
  });

  it("separa para revisar y rutinarias, de mayor a menor importe y sin importe al final", () => {
    const grupos: GrupoBandeja[] = [
      { clave: "evidencias", titulo: "Evidencias por revisar", cantidad: 3, resumen: "3 actividades esperan tu visto bueno para cerrarse.", accion: "Revisar evidencias", href: "/erp/pizarra?vista=revision", ejemplos: [] },
    ];
    const todo = construirEsperas(filas, grupos);
    const { paraRevisar, rutinarias } = separarEsperas(todo);
    expect(paraRevisar.map((e) => e.clave)).toEqual(["aprobacion-1", "aprobacion-2", "aprobacion-6", "aprobacion-5", "grupo-evidencias"]);
    expect(rutinarias.map((e) => e.clave)).toEqual(["aprobacion-4", "aprobacion-3"]);
  });

  it("un grupo de la bandeja entra como una fila sin importe y las bajas ya aplicadas no entran", () => {
    const grupos: GrupoBandeja[] = [
      { clave: "evidencias", titulo: "Evidencias por revisar", cantidad: 4, resumen: "4 actividades esperan tu visto bueno para cerrarse.", accion: "Revisar", href: "/erp/pizarra?vista=revision", ejemplos: [] },
      { clave: "bajasRevisar", titulo: "Bajas para revisar", cantidad: 2, resumen: "Aplicadas con tu visto bueno.", accion: "Revisar", href: "/erp/approvals", ejemplos: [] },
      { clave: "extras", titulo: "Horas extra por decidir", cantidad: 6, resumen: "", accion: "Decidir", href: "/erp/finance/employee-payments?tab=control", ejemplos: [] },
    ];
    const r = construirEsperas([], grupos);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ clave: "grupo-evidencias", titulo: "Evidencias por revisar · 4", importe: null, aprobacionId: null, clase: "actividad", href: "/erp/pizarra?vista=revision" });
    expect(esRutinaria(r[0]!)).toBe(false);
  });

  it("no cuenta dos veces los viáticos que ya llegaron como firma de flujo", () => {
    const grupo: GrupoBandeja = { clave: "viaticos", titulo: "Viáticos por autorizar", cantidad: 1, resumen: "$1,840.00 pedidos en una solicitud.", accion: "Autorizar", href: "/erp/finance/viatics", ejemplos: [] };
    expect(construirEsperas([filas[2]!], [grupo])).toHaveLength(1);
    expect(construirEsperas([], [grupo])).toHaveLength(1);
  });

  it("dice el resumen del día y solo suma si TODAS traen importe en pesos", () => {
    const e = filas.slice(0, 4).map(esperaDeWorkflow);
    expect(resumenDelDia(e)).toBe("4 aprobaciones esperan · $72,219.30");
    expect(totalDeEsperas(e)).toBe(72_219.3);
    expect(resumenDelDia([e[0]!])).toBe("1 aprobación espera · $48,720.50");
    expect(resumenDelDia(filas.map(esperaDeWorkflow))).toBe("6 aprobaciones esperan");
    expect(resumenDelDia([])).toBe("Nada espera tu aprobación");
    expect(totalDeEsperas([])).toBeNull();
  });

  it("cuenta cuánto lleva esperando: hoy con hora, ayer y días en ámbar", () => {
    expect(cuantoEspera("2026-12-04T15:14:00.000Z", AHORA)).toEqual({ texto: "hoy 09:14", atrasada: false });
    expect(cuantoEspera("2026-12-03T20:00:00.000Z", AHORA)).toEqual({ texto: "espera desde ayer", atrasada: true });
    expect(cuantoEspera("2026-12-02T15:00:00.000Z", AHORA)).toEqual({ texto: "espera desde hace 2 días", atrasada: true });
    // 23:30 de ayer en México (05:30Z de hoy) sigue siendo «ayer», no «hoy»
    expect(cuantoEspera("2026-12-04T05:30:00.000Z", AHORA)?.texto).toBe("espera desde ayer");
    expect(cuantoEspera(null, AHORA)).toBeNull();
    expect(cuantoEspera("no es fecha", AHORA)).toBeNull();
  });
});

describe("periodos y comparaciones", () => {
  it("compara contra el mismo largo: la semana en curso contra los mismos días de la pasada", () => {
    // viernes 4 de diciembre: lunes 30 nov → viernes 4 = 5 días; pasada: lunes 23 → viernes 27
    expect(rangosComparables("semana", "2026-12-04")).toEqual({
      actual: { desde: "2026-11-30", hasta: "2026-12-04" },
      anterior: { desde: "2026-11-23", hasta: "2026-11-27" },
      contra: "semana pasada",
    });
    // un lunes se mide contra un lunes
    expect(rangosComparables("semana", "2026-11-30").anterior).toEqual({ desde: "2026-11-23", hasta: "2026-11-23" });
  });

  it("hoy contra ayer y el mes contra el mismo tramo del mes pasado", () => {
    expect(rangosComparables("hoy", "2026-12-04")).toEqual({ actual: { desde: "2026-12-04", hasta: "2026-12-04" }, anterior: { desde: "2026-12-03", hasta: "2026-12-03" }, contra: "ayer" });
    expect(rangosComparables("mes", "2026-12-04")).toEqual({
      actual: { desde: "2026-12-01", hasta: "2026-12-04" },
      anterior: { desde: "2026-11-01", hasta: "2026-11-04" },
      contra: "mes pasado",
    });
    // 31 de marzo contra febrero (28 días): no se pasa del último día
    expect(rangosComparables("mes", "2026-03-31").anterior).toEqual({ desde: "2026-02-01", hasta: "2026-02-28" });
  });

  it("sin dato anterior (o en cero) no hay flecha", () => {
    expect(compararPorcentaje(112, 100, "semana pasada")).toEqual({ texto: "12 %", sube: true, contra: "semana pasada" });
    expect(compararPorcentaje(90, 100, "ayer")).toMatchObject({ texto: "10 %", sube: false });
    expect(compararPorcentaje(100, 100, "ayer")).toMatchObject({ sube: null });
    expect(compararPorcentaje(50, 0, "ayer")).toBeNull();
    expect(compararPorcentaje(50, null, "ayer")).toBeNull();
    expect(compararPuntos(91, 88, "semana pasada")).toEqual({ texto: "3 pts", sube: true, contra: "semana pasada" });
    expect(compararPuntos(null, 88, "semana pasada")).toBeNull();
  });
});

describe("tres cifras", () => {
  const rangos = rangosComparables("semana", "2026-12-04");
  const cot = (o: Partial<CotizacionRow>): CotizacionRow =>
    ({ id: 1, folio: "NEX-1", segmento: "COMERCIAL", segmentoEtiqueta: "Comercial", estado: "BORRADOR", estadoEtiqueta: "Borrador", total: 0, currency: "MXN", intervinieron: [], ...o }) as CotizacionRow;

  it("«Por cerrar» suma las enviadas vigentes en pesos y no lleva flecha", () => {
    const { porCerrar } = cifrasDeCotizaciones(
      [
        cot({ id: 1, estado: "ENVIADA", total: 154_593.2, validUntil: "2026-12-30T00:00:00.000Z" }),
        cot({ id: 2, estado: "ENVIADA", total: 142_540.8, validUntil: "2026-12-06T00:00:00.000Z" }),
        cot({ id: 3, estado: "ENVIADA", total: 9_999, validUntil: "2026-12-01T00:00:00.000Z" }), // ya venció
        cot({ id: 4, estado: "ENVIADA", total: 500, currency: "USD", validUntil: null }), // dólares: cuenta, no suma
        cot({ id: 5, estado: "BORRADOR", total: 38_905.4 }),
      ],
      rangos,
      "2026-12-04",
    );
    expect(porCerrar.valor).toBe("$297,134.00");
    expect(porCerrar.pie).toBe("3 cotizaciones enviadas · 1 vence en 7 días");
    expect(porCerrar.delta).toBeNull();
  });

  it("«Ganadas» suma lo que se ganó en el periodo y lo compara con el anterior", () => {
    const { aprobadas } = cifrasDeCotizaciones(
      [
        cot({ id: 1, estado: "APROBADA", total: 184_396, aceptadaAt: "2026-12-01T18:00:00.000Z", proyectoId: null }),
        cot({ id: 2, estado: "APROBADA", total: 116_508, aceptadaAt: "2026-12-03T18:00:00.000Z", proyectoId: 7 }),
        cot({ id: 3, estado: "APROBADA", total: 250_000, aceptadaAt: "2026-11-25T18:00:00.000Z", proyectoId: 8 }), // semana pasada
        cot({ id: 4, estado: "APROBADA", total: 99_999, aceptadaAt: "2026-11-10T18:00:00.000Z", proyectoId: null }), // fuera de las dos
      ],
      rangos,
      "2026-12-04",
    );
    expect(aprobadas.valor).toBe("$300,904.00");
    expect(aprobadas.pie).toBe("2 ganadas · 2 por iniciar en obra");
    expect(aprobadas.delta).toEqual({ texto: "20 %", sube: true, contra: "semana pasada" });
  });

  it("sin ganadas en el periodo no inventa nada", () => {
    const { aprobadas, porCerrar } = cifrasDeCotizaciones([], rangos, "2026-12-04");
    expect(aprobadas.valor).toBe("$0.00");
    expect(aprobadas.pie).toBe("Ninguna ganada en el periodo");
    expect(aprobadas.delta).toBeNull();
    expect(porCerrar.pie).toBe("Ninguna cotización enviada");
  });

  it("«Actividades a tiempo» da el porcentaje, el conteo y los puntos contra el periodo anterior", () => {
    const kpi = (pct: number | null, medidas: number, aTiempo: number) =>
      ({ equipo: { totales: { entregas: { medidas, aTiempo, pctATiempo: pct } } } }) as unknown as KpisEquipoResponse;
    const c = cifraATiempo(kpi(91, 54, 49), kpi(88, 40, 35), "semana pasada");
    expect(c.valor).toBe("91 %");
    expect(c.pie).toBe("49 de 54 terminadas a tiempo");
    expect(c.delta).toEqual({ texto: "3 pts", sube: true, contra: "semana pasada" });
    const pocas = cifraATiempo(kpi(100, 1, 1), kpi(88, 40, 35), "semana pasada");
    expect(pocas.valor).toBe("1 de 1");
    expect(pocas.pie).toBe("Aún son pocas para sacar porcentaje");
    expect(pocas.delta).toBeNull();
    const vacia = cifraATiempo(kpi(null, 0, 0), null, "ayer");
    expect(vacia.valor).toBe("—");
    expect(vacia.pie).toBe("Sin actividades medidas en el periodo");
    expect(vacia.delta).toBeNull();
    expect(cifraATiempo(null, null, "ayer").valor).toBe("—");
  });
});

describe("equipo por excepción", () => {
  const persona = (id: number, nombre: string, o: Partial<TeamBoardUser>): TeamBoardUser =>
    ({
      id,
      nombre,
      email: `${nombre.split(" ")[0]!.toLowerCase()}@nexara.com.mx`,
      avatarUrl: null,
      puesto: null,
      status: "activo",
      currentActivity: null,
      clockInAt: null,
      workedMinutes: null,
      activityStartedAt: null,
      activityElapsedMinutes: null,
      ...o,
    }) as TeamBoardUser;

  // viernes 10:00 en México: no es fin de semana
  const ahora = new Date("2026-12-04T16:00:00.000Z").getTime();

  it("separa a quien necesita algo y cuenta al resto como «van bien»", () => {
    const e = equipoPorExcepcion(
      [
        persona(1, "Joel Rangel", {
          status: "atrasado",
          currentLateMinutes: 45,
          currentLateReason: "inicio",
          currentActivity: { id: 9, anNumber: "AN-0142", titulo: "Revisión en Hotel Casa Azul", estatus: "Asignada", fechaMaxima: null, bucket: "daily" },
          openActivities: [{ id: 9, anNumber: "AN-0142", titulo: "Revisión en Hotel Casa Azul", estatus: "Asignada", evidenceStatus: "x", progressPct: 0, coreKind: null, fechaFinalizacion: null, atrasada: true, minutosAtraso: 45 }],
        }),
        persona(2, "Brenda Salas", { status: "sin_actividad", entradaHoyAt: "2026-12-04T14:00:00.000Z", idleSinceAt: "2026-12-04T14:40:00.000Z" }),
        persona(3, "Diego Ramírez", { status: "activo" }),
        persona(4, "Rodrigo Palacios", { status: "libre" }),
        persona(5, "Ya Salió", { status: "sin_actividad", entradaHoyAt: "2026-12-04T13:00:00.000Z", salidaHoyAt: "2026-12-04T15:00:00.000Z" }),
      ],
      ahora,
    );
    expect(e.excepciones.map((x) => [x.persona.nombre, x.motivo, x.tono])).toEqual([
      ["Joel Rangel", "atrasado", "warn"],
      ["Brenda Salas", "sinNada", "bad"],
    ]);
    expect(e.excepciones[0]!.linea).toBe("Atrasado 45 min · no la ha iniciado");
    expect(e.excepciones[0]!.detalle).toBe("AN-0142 · Revisión en Hotel Casa Azul");
    expect(e.excepciones[1]!.linea).toBe("Sin actividad desde hace 1 h 20 min");
    expect(e.vanBien.map((u) => u.nombre)).toEqual(["Diego Ramírez", "Rodrigo Palacios"]);
    expect(e.total).toBe(4); // quien ya salió no cuenta
    expect(encabezadoEquipo(e)).toBe("2 necesitan atención");
    expect(lineaDelEquipo(e)).toBe("2 personas del equipo necesitan atención. Las otras 2 van a tiempo.");
  });

  it("si nadie necesita nada lo dice en positivo y sin gente no hay línea", () => {
    const e = equipoPorExcepcion([persona(3, "Diego Ramírez", { status: "activo" })], ahora);
    expect(encabezadoEquipo(e)).toBe("Nadie atrasado ni sin actividad");
    expect(encabezadoEquipo({ excepciones: [], vanBien: [], total: 0 })).toBe("Nadie en jornada ahora");
    expect(lineaDelEquipo(e)).toBe("Nadie del equipo necesita atención: va a tiempo.");
    expect(lineaDelEquipo(equipoPorExcepcion([], ahora))).toBeNull();
  });

  it("«Llamar» solo existe con un teléfono marcable", () => {
    expect(telefonoMarcable("+52 (222) 696-0350")).toBe("+522226960350");
    expect(telefonoMarcable("123")).toBeNull();
    expect(telefonoMarcable(null)).toBeNull();
    expect(inicialesDe("Joel Rangel")).toBe("JR");
    expect(inicialesDe("Madonna")).toBe("MA");
  });
});

describe("actividad en vivo", () => {
  const item = (o: Partial<ActivityFeedItem>): ActivityFeedItem => ({ id: "n-1", kind: "notification", at: "2026-12-04T15:38:00.000Z", title: "Ya quedó el tablero", icon: "x", ...o });

  it("deja lo reciente, sin auditoría ni lo que aún no pasa, de lo nuevo a lo viejo", () => {
    const r = actividadReciente(
      [
        item({ id: "a", at: "2026-12-04T15:12:00.000Z", title: "Corporativo Atlixco abrió la cotización", deepLink: "/erp/cotizaciones/13", kind: "sales" }),
        item({ id: "b", at: "2026-12-04T15:38:00.000Z", title: "Mariana López comentó en #operaciones", actorName: "Mariana López", deepLink: "/erp/chat?channel=3" }),
        item({ id: "c", kind: "audit", title: "CREATE · quotation" }),
        item({ id: "d", at: "2026-12-10T15:00:00.000Z", title: "Cotización por expirar · NEX-0013", kind: "sales" }),
        item({ id: "e", at: "2026-12-01T15:00:00.000Z", title: "Muy viejo" }),
        item({ id: "f", at: "2026-12-03T22:00:00.000Z", title: "De ayer", kind: "ops" }),
      ],
      AHORA,
    );
    expect(r.map((x) => x.id)).toEqual(["b", "a", "f"]);
    expect(r[0]).toMatchObject({ hora: "09:38", tinta: "chat", actor: "Mariana López", href: "/erp/chat?channel=3" });
    expect(r[1]).toMatchObject({ hora: "09:12", tinta: "cotizaciones" });
    expect(r[2]!.hora).toBe("ayer 16:00");
  });

  it("muestra cuatro avisos como máximo y arregla el doble punto de «p. m..» y escribe la hora en 24 h", () => {
    const muchos = Array.from({ length: 6 }, (_, k) =>
      item({ id: `m${k}`, at: `2026-12-04T15:${10 + k}:00.000Z`, title: "Nuevo inicio de sesión", subtitle: "Entraste el vie 4 dic, 7:43 p. m.. Si no fuiste tú, cambia tu contraseña." }),
    );
    const r = actividadReciente(muchos, AHORA);
    expect(r).toHaveLength(4);
    expect(r[0]!.detalle).toBe("Entraste el vie 4 dic, 19:43. Si no fuiste tú, cambia tu contraseña.");
    expect(sinPuntoDoble("Listo...")).toBe("Listo...");
  });

  it("recorta el detalle en una palabra entera, sin dejar texto escondido", () => {
    expect(recortar("Corto", 72)).toBe("Corto");
    const largo = "Iniciaste sesión desde PC el vie 4 dic, 8:39 p. m. Si no fuiste tú, cambia tu contraseña y avisa a administración.";
    const r = recortar(largo, 72);
    expect(r.length).toBeLessThanOrEqual(73);
    expect(r.endsWith("…")).toBe(true);
    expect(largo.startsWith(r.slice(0, -1))).toBe(true);
    expect(r).not.toMatch(/[\s,]…$/);
  });

  it("nunca enlaza fuera de Core", () => {
    const r = actividadReciente([item({ deepLink: "https://ejemplo.com/x" })], AHORA);
    expect(r[0]!.href).toBeNull();
  });
});

describe("agenda de hoy", () => {
  const reunion = (o: Partial<MeetingRow>): MeetingRow => ({ id: 1, tipo: "EXTRAORDINARIA", titulo: "Junta", fecha: "2026-12-04T00:00:00.000Z", horaInicio: "11:00", estado: "PROGRAMADA", asistentes: 6, acuerdos: 0, ...o });

  it("lista las programadas de hoy por hora y deja lo demás fuera", () => {
    const r = agendaDeHoy(
      [
        reunion({ id: 2, titulo: "Visita a Clínica Santa Elena", horaInicio: "13:30:00", asistentes: 1, tipo: "REVISION_AVANCES" }),
        reunion({ id: 1, titulo: "Junta de operación" }),
        reunion({ id: 3, titulo: "Mañana", fecha: "2026-12-05T00:00:00.000Z" }),
        reunion({ id: 4, titulo: "Cancelada", estado: "CANCELADA" }),
        reunion({ id: 5, titulo: "Sin hora", horaInicio: null, asistentes: 0 }),
      ],
      "2026-12-04",
    );
    expect(r.map((x) => [x.hora, x.titulo, x.sub])).toEqual([
      ["11:00", "Junta de operación", "Extraordinaria · 6 personas"],
      ["13:30", "Visita a Clínica Santa Elena", "Revisión de avances · 1 persona"],
      [null, "Sin hora", "Extraordinaria"],
    ]);
  });
});

describe("aprobaciones que llegan por delegación", () => {
  it("la fila trae «Cubres a …» solo cuando hay delegación", () => {
    const base = { id: 7, stepId: 1, status: "PENDING" as const, createdAt: "2026-12-04T15:00:00.000Z", instance: { id: 3, entityId: 9, entityType: "Cotizacion", currentStep: 1, isComplete: false, isCancelled: false, startedAt: "2026-12-04T14:00:00.000Z", workflow: { name: "Cotización", entityType: "Cotizacion" } } };
    expect(esperaDeWorkflow(base).cubres).toBeNull();
    const delegada = { ...base, delegadoDe: { id: 1, nombre: "Luis", delegacionId: 101, hasta: "2026-12-14" } };
    expect(esperaDeWorkflow(delegada).cubres).toBe("Cubres a Luis · hasta el 14 dic");
  });
});

import { cotizacionesDelPeriodo, rangosComparables as rangosDeInicio } from "./inicio-reglas";

describe("cotizaciones del periodo sin dinero (Adam, 11-12-2026)", () => {
  const rangos = rangosDeInicio("semana", "2026-12-04");
  const fila = (o: Partial<CotizacionRow>) => ({ id: 1, folio: "X", estado: "ENVIADA", total: 1000, ...o }) as CotizacionRow;

  it("cuenta enviadas y firmadas de la semana, sin pesos", () => {
    const { enviadas, firmadas } = cotizacionesDelPeriodo(
      [
        fila({ sentAt: "2026-12-01T17:00:00.000Z", validUntil: "2026-12-08T00:00:00.000Z" }),
        fila({ sentAt: "2026-12-03T17:00:00.000Z" }),
        fila({ sentAt: "2026-11-20T17:00:00.000Z" }),
        fila({ estado: "APROBADA", sentAt: "2026-11-25T17:00:00.000Z", aceptadaAt: "2026-12-02T18:00:00.000Z", proyectoId: 4 }),
      ],
      rangos,
      "2026-12-04",
    );
    expect(enviadas.valor).toBe("2");
    expect(enviadas.pie).toBe("1 vence en 7 días");
    expect(firmadas.valor).toBe("1");
    expect(firmadas.pie).toBe("Todas con proyecto");
    expect(`${enviadas.valor}${firmadas.valor}`).not.toContain("$");
  });
});
