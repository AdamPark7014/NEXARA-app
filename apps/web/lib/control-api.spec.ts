import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ErrorControl,
  atoradasDe,
  avisoAlMover,
  diaCorto,
  diasDesde,
  errorDeControl,
  haceDias,
  hallazgosDe,
  horaCorta,
  horasTexto,
  leerCentroDeControl,
  normalizarResumen,
  peticionDeAjuste,
  posicionEnReloj,
  reglasDe,
  saludDe,
  todoEnOrden,
  tresPreguntas,
  type FuncionPiloto,
  type ResumenControl,
  type ResumenEscalacion,
  type RevisionVigilante,
} from "./control-api";

const AHORA = new Date("2026-11-30T03:00:00Z"); // 29 de noviembre, 9:00 p. m. en México

const regla = (id: string, extra: Partial<RevisionVigilante["reglas"][number]> = {}): RevisionVigilante["reglas"][number] => ({
  id,
  area: "actividades",
  debe: `La regla ${id} se cumple`,
  importante: false,
  arregloSeguro: false,
  estado: "cumple",
  rotos: 0,
  hayMas: false,
  muestra: [],
  ...extra,
});

const REVISION: RevisionVigilante = {
  modo: "observar",
  revisadoAt: "2026-11-29T20:21:00Z",
  rotas: 3,
  importantesRotas: 1,
  sinDato: 0,
  reglas: [
    regla("R8", { estado: "rota", rotos: 1, muestra: [{ id: 1, ruta: "/erp/actividades/1" }] }),
    regla("R12", { area: "asistencia", importante: true, estado: "rota", rotos: 1, desde: "2026-11-27T13:40:00Z", abiertos: 4 }),
    regla("R5", { estado: "rota", rotos: 50, hayMas: true }),
    regla("R3"),
  ],
};

const ESCALACION: ResumenEscalacion = {
  modo: "observar",
  calculadoAt: "2026-11-30T02:55:00Z",
  config: { horasAviso: 8, horasSuperior: 24, jornada: "10:00-18:00" },
  totales: { esperando: 7, nivel1: 3, nivel2: 2, sinAprobador: 0, sinSuperior: 5 },
  fuentes: [
    { fuente: "evidencia", etiqueta: "Evidencias por revisar", avisa: true, esperando: 5 },
    { fuente: "viatico", etiqueta: "Viáticos por autorizar", avisa: true, esperando: 1 },
    { fuente: "pago", etiqueta: "Pagos en borrador", avisa: false, esperando: 1 },
  ],
  atoradas: [
    { fuente: "evidencia", id: 723, titulo: "a", ruta: "/erp/actividades/723", desde: "x", horasHabiles: 35, nivel: 2, alertas: ["sin_superior"] },
    { fuente: "evidencia", id: 750, titulo: "b", ruta: "/erp/actividades/750", desde: "x", horasHabiles: 6.54, nivel: 0, alertas: [] },
    { fuente: "viatico", id: 9, titulo: "c", ruta: "/erp/finance/viatics?id=9", desde: "x", horasHabiles: 340, nivel: 2, alertas: [] },
    { fuente: "pago", id: 4, titulo: "d", ruta: "", desde: "x", horasHabiles: 2, nivel: 0, alertas: [] },
  ],
};

function resumen(extra: Partial<ResumenControl> = {}): ResumenControl {
  return {
    generadoAt: AHORA.toISOString(),
    hallazgos: { ok: true, datos: REVISION },
    reglas: {
      ok: true,
      datos: {
        todasApagadas: false,
        reglas: [
          { clave: "idempotencia_checada", descripcion: "d1", modo: "aprendizaje", dias: 7, desde: "2026-11-29", listoParaDecidir: false, total: { evaluadas: 40, choques: 3, aplicadas: 0 } },
          { clave: "recordatorio_cierre", descripcion: "d2", modo: "aprendizaje", dias: 5, desde: "2026-11-20", listoParaDecidir: true, total: { evaluadas: 12, choques: 0, aplicadas: 0 } },
          { clave: "edicion_simultanea", descripcion: "d3", modo: "activa", dias: 7, desde: "2026-11-01", listoParaDecidir: false, total: { evaluadas: 90, choques: 1, aplicadas: 1 } },
          { clave: "regla_que_la_web_no_conoce", descripcion: "Hace algo nuevo.", modo: "aprendizaje", dias: 3, desde: null, listoParaDecidir: false, total: { evaluadas: 0, choques: 0, aplicadas: 0 } },
        ],
      },
    },
    escalacion: { ok: true, datos: ESCALACION },
    salud: { ok: true, datos: { ia: { estado: "ok", detalle: "la IA responde" }, "integra-push": { estado: "rojo", detalle: "no llegan eventos de los equipos" }, disco: { estado: "aviso", detalle: "disco llenándose" } } },
    funciones: { ok: true, datos: { botonRojo: false, funciones: [] } },
    pendientes: { ok: true, datos: [{ clave: "a", titulo: "t", detalle: "d", nota: "n", desde: "2026-11-29", referencia: null }] },
    ...extra,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("fechas en hora de México", () => {
  it("día corto, con año solo si no es el de hoy", () => {
    expect(diaCorto("2026-10-12T13:50:00Z", AHORA)).toBe("12 oct");
    expect(diaCorto("2027-01-05T18:00:00Z", AHORA)).toBe("5 ene 2027");
    // 04:00 UTC del 30 todavía es 29 en México
    expect(diaCorto("2026-11-30T04:00:00Z", AHORA)).toBe("29 nov");
    expect(diaCorto("no es fecha", AHORA)).toBe("Sin fecha");
  });

  it("hora corta con a. m. y p. m.", () => {
    expect(horaCorta("2026-11-29T20:21:00Z")).toBe("2:21 p. m.");
    expect(horaCorta("2026-11-29T13:40:00Z")).toBe("7:40 a. m.");
    expect(horaCorta("nada")).toBe("");
  });

  it("días completos por calendario de México", () => {
    expect(diasDesde("2026-11-27T13:40:00Z", AHORA)).toBe(2);
    expect(diasDesde("2026-11-30T02:00:00Z", AHORA)).toBe(0);
    expect(diasDesde("x", AHORA)).toBeNull();
    expect(haceDias(0)).toBe("hoy");
    expect(haceDias(1)).toBe("desde ayer");
    expect(haceDias(48)).toBe("hace 48 días");
  });
});

describe("lo que está mal en los datos", () => {
  it("solo las rotas, las importantes primero, con su cuenta y su enlace", () => {
    const h = hallazgosDe(REVISION, AHORA);
    expect(h.filas.map((f) => f.id)).toEqual(["R12", "R5", "R8"]);
    expect(h).toMatchObject({ reglas: 4, importantes: 1, sinDato: 0 });
    const [r12, r5, r8] = h.filas;
    expect(r12).toMatchObject({ regla: "Regla 12", area: "Asistencia", importante: true, registros: "4", uno: false, desde: "27 nov", hace: "rota hace 2 días", ruta: null });
    expect(r5).toMatchObject({ registros: "50+", uno: false, desde: "Sin fecha", hace: "todavía no se guarda desde cuándo" });
    expect(r8).toMatchObject({ registros: "1", uno: true, ruta: "/erp/actividades/1" });
  });

  it("sin reglas rotas, la lista sale vacía", () => {
    expect(hallazgosDe({ ...REVISION, reglas: [regla("R1")], rotas: 0 }, AHORA).filas).toEqual([]);
  });
});

describe("reglas aprendiendo", () => {
  it("dice cuántas veces habría actuado y cuánto lleva", () => {
    const g = reglasDe(resumen().reglas.ok ? (resumen().reglas as { ok: true; datos: never }).datos : (null as never), AHORA);
    expect(g).toMatchObject({ botonRojo: false, aprendiendo: 3, listas: 1 });
    const [checada, cierre, edicion, nueva] = g.filas;
    expect(checada).toMatchObject({ titulo: "Segundo toque de entrada o salida", cuenta: "habría actuado 3 veces", avance: "0 de 7 días", lista: false });
    expect(cierre).toMatchObject({ cuenta: "no habría hecho falta en 12 casos", avance: "5 días cumplidos", lista: true });
    expect(edicion).toMatchObject({ modo: "activa", cuenta: "actuó 1 vez", avance: "Activa" });
    // Una regla que la web todavía no conoce se enseña con la descripción de la API, no se esconde.
    expect(nueva).toMatchObject({ titulo: "Hace algo nuevo.", cuenta: "todavía no hay nada contado", avance: "sin fecha de inicio" });
  });
});

describe("lo que espera decisión: el reloj de jornada", () => {
  it("agrupa por tipo, la más vieja primero, con sus horas de jornada", () => {
    const a = atoradasDe(ESCALACION);
    expect(a).toMatchObject({ total: 4, masVieja: 340, avisa: false, horasAviso: 8, horasSuperior: 24 });
    expect(a.grupos.map((g) => g.fuente)).toEqual(["viatico", "evidencia", "pago"]);
    expect(a.grupos[0]).toMatchObject({ titulo: "Un viático espera respuesta", horas: [340], nota: "Lleva 340 h de jornada", ruta: "/erp/finance/viatics?id=9", soloSeCuenta: false });
    expect(a.grupos[1]).toMatchObject({ titulo: "2 evidencias esperan revisión", horas: [6.5, 35], nota: "La más vieja lleva 35 h de jornada · nadie tiene asignado decidirla", ruta: "/erp/actividades/723" });
    expect(a.grupos[2]).toMatchObject({ titulo: "Un pago sigue en borrador", soloSeCuenta: true, ruta: null });
  });

  it("el singular respeta el género", () => {
    const una = (fuente: string) => atoradasDe({ ...ESCALACION, atoradas: [{ ...ESCALACION.atoradas[0]!, fuente }] }).grupos[0]!.titulo;
    expect(una("evidencia")).toBe("Una evidencia espera revisión");
    expect(una("herramienta")).toBe("Una solicitud de herramienta espera");
    expect(una("baja")).toBe("Una baja espera aprobación");
    expect(una("gasto")).toBe("Un gasto espera aprobación");
    expect(una("algo_nuevo")).toBe("Un cosa espera");
  });

  it("sin configuración usa los plazos de fábrica y con activo dice que avisa", () => {
    expect(atoradasDe({ ...ESCALACION, modo: "activo", config: null, atoradas: [] })).toMatchObject({ grupos: [], total: 0, masVieja: 0, avisa: true, horasAviso: 8, horasSuperior: 24 });
  });

  it("la posición en la barra se pega al final cuando pasa de la escala", () => {
    expect(posicionEnReloj(8, 40)).toEqual({ pct: 20, fuera: false });
    expect(posicionEnReloj(340, 40)).toEqual({ pct: 100, fuera: true });
    expect(posicionEnReloj(-3, 40)).toEqual({ pct: 0, fuera: false });
    expect(posicionEnReloj(5, 0)).toEqual({ pct: 0, fuera: false });
    expect(horasTexto(6.54)).toBe("6.5 h de jornada");
    expect(horasTexto(35)).toBe("35 h de jornada");
  });
});

describe("salud", () => {
  it("lo que está mal va primero y cada cosa trae su palabra", () => {
    const s = saludDe({ ia: { estado: "ok", detalle: "la IA responde" }, "integra-push": { estado: "rojo", detalle: "no llegan eventos de los equipos" }, disco: { estado: "aviso", detalle: "disco llenándose" }, desconocido: { estado: "rojo", detalle: "x" } });
    expect(s.filas.map((f) => [f.id, f.palabra])).toEqual([["integra-push", "Mal"], ["disco", "Revisar"], ["ia", "Bien"]]);
    expect(s).toMatchObject({ mal: 1, revisar: 1 });
    expect(s.filas[0]!.detalle).toBe("No llegan eventos de los equipos.");
  });

  it("un estado que no se entiende no se pinta como problema", () => {
    expect(saludDe({ ia: { estado: "raro" as never, detalle: "" } }).filas[0]).toMatchObject({ estado: "ok", detalle: "" });
  });
});

describe("las tres preguntas", () => {
  it("resume lo que encontró, lo que hizo y lo que espera", () => {
    const t = tresPreguntas(resumen(), AHORA);
    expect(t.encontro).toEqual({ cifra: "3", unidad: "reglas rotas", detalle: "1 importante · de 4 reglas", alerta: true });
    expect(t.hizo).toEqual({ cifra: "1", unidad: "regla activa", detalle: "3 reglas aprendiendo, 1 lista para decidir" });
    expect(t.espera).toEqual({ cifra: "5", unidad: "pendientes", detalle: "4 atoradas en aprobaciones · la más vieja, 340 h de jornada", alerta: true });
  });

  it("un bloque caído deja su pregunta sin cifra, no en cero", () => {
    const t = tresPreguntas(resumen({ hallazgos: { ok: false, error: "x" }, escalacion: { ok: false, error: "x" } }), AHORA);
    expect(t.encontro).toBeNull();
    expect(t.espera).toMatchObject({ cifra: "1", unidad: "pendiente", detalle: "1 decisión pide tu sí", alerta: false });
    expect(tresPreguntas(resumen({ escalacion: { ok: false, error: "x" }, pendientes: { ok: false, error: "x" } }), AHORA).espera).toBeNull();
  });

  it("con el botón rojo oprimido lo dice", () => {
    const r = resumen();
    if (r.reglas.ok) r.reglas.datos.todasApagadas = true;
    expect(tresPreguntas(r, AHORA).hizo!.detalle).toBe("Las reglas nuevas están apagadas");
  });

  it("todo en orden solo cuando de verdad no hay nada", () => {
    expect(todoEnOrden(resumen())).toBe(false);
    const limpio = resumen({
      hallazgos: { ok: true, datos: { ...REVISION, rotas: 0, reglas: [regla("R1")] } },
      escalacion: { ok: true, datos: { ...ESCALACION, atoradas: [] } },
      pendientes: { ok: true, datos: [] },
      salud: { ok: true, datos: { ia: { estado: "ok", detalle: "" } } },
    });
    expect(todoEnOrden(limpio)).toBe(true);
    // Un bloque que no se pudo leer nunca cuenta como «en orden».
    expect(todoEnOrden({ ...limpio, salud: { ok: false, error: "x" } })).toBe(false);
  });
});

describe("mover una función", () => {
  const f: FuncionPiloto = { clave: "piloto.escalacion", titulo: "t", descripcion: "d", deFabrica: "observar", alSubir: "Manda un aviso.", aviso: "Antes, leer las cifras.", posicion: "observar", conFila: false, ilegible: false };

  it("dice qué cambia al subir y al bajar", () => {
    expect(avisoAlMover(f, "observar")).toBe("");
    expect(avisoAlMover(f, "activo")).toBe("Manda un aviso. Antes, leer las cifras.");
    expect(avisoAlMover(f, "apagado")).toBe("Deja de hacerlo por completo.");
    expect(avisoAlMover({ ...f, posicion: "activo", alBajar: "Dirección deja de enterarse." }, "observar")).toBe("Dirección deja de enterarse.");
    expect(avisoAlMover({ ...f, posicion: "apagado" }, "observar")).toBe("Empieza a contar y a observar, sin cambiar nada para la gente.");
  });

  it("arma la petición con la categoría de la clave", () => {
    expect(peticionDeAjuste({ tipo: "funcion", clave: "piloto.escalacion", posicion: "activo" })).toEqual({ key: "piloto.escalacion", value: "activo", category: "piloto" });
    expect(peticionDeAjuste({ tipo: "funcion", clave: "ia.compuerta.modo", posicion: "observar" })).toEqual({ key: "ia.compuerta.modo", value: "observar", category: "ia" });
    expect(peticionDeAjuste({ tipo: "regla", clave: "idempotencia_checada", modo: "activa" })).toEqual({ key: "reglas.idempotencia_checada.modo", value: "activa", category: "reglas" });
    expect(peticionDeAjuste({ tipo: "boton-rojo", oprimido: true })).toEqual({ key: "reglas.todas.apagadas", value: "true", category: "reglas" });
    expect(peticionDeAjuste({ tipo: "boton-rojo", oprimido: false }).value).toBe("false");
  });
});

describe("leer el Centro de control", () => {
  it("un bloque con forma rara cuenta como no leído y los demás siguen", () => {
    const r = normalizarResumen({ generadoAt: "2026-11-30T03:00:00Z", hallazgos: { ok: true, datos: REVISION }, reglas: "roto", salud: { ok: true }, pendientes: { ok: false, error: "No se pudo" } });
    expect(r!.hallazgos.ok).toBe(true);
    expect(r!.reglas).toEqual({ ok: false, error: "No se pudo leer este bloque. Los demás siguen al día." });
    expect(r!.salud.ok).toBe(false);
    expect(r!.pendientes).toEqual({ ok: false, error: "No se pudo" });
    expect(normalizarResumen(null)).toBeNull();
    expect(normalizarResumen({ cualquier: "cosa" })).toBeNull();
  });

  it("cada código de respuesta se vuelve una frase para la persona", () => {
    expect(errorDeControl(401)).toMatchObject({ motivo: "sin-sesion", message: "Tu sesión venció. Vuelve a entrar." });
    expect(errorDeControl(403).motivo).toBe("sin-permiso");
    expect(errorDeControl(404).motivo).toBe("sin-permiso");
    expect(errorDeControl(500)).toMatchObject({ motivo: "servidor", message: "No pudimos leer el estado de Nexara. Lo que ya estaba guardado no se pierde." });
  });

  it("pide control/resumen con la sesión y devuelve el resumen normalizado", async () => {
    const fetchFalso = vi.fn(async () => new Response(JSON.stringify(resumen()), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchFalso);
    const r = await leerCentroDeControl("tok-123");
    expect(r.hallazgos.ok).toBe(true);
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toMatch(/control\/resumen$/);
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok-123");
  });

  it("sin permiso, sin red o con una respuesta ilegible lanza su error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 403 })));
    await expect(leerCentroDeControl("t")).rejects.toMatchObject({ motivo: "sin-permiso" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(leerCentroDeControl("t")).rejects.toBeInstanceOf(ErrorControl);
    await expect(leerCentroDeControl("t")).rejects.toMatchObject({ motivo: "sin-conexion" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 200 })));
    await expect(leerCentroDeControl("t")).rejects.toMatchObject({ motivo: "servidor" });
  });
});
