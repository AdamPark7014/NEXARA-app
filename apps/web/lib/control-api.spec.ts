import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ErrorControl,
  diaCorto,
  diasDesde,
  errorDeControl,
  esperasDe,
  hallazgosDe,
  horaCorta,
  horasTexto,
  leerCentroDeControl,
  leerHallazgos,
  moverRegla,
  nombreDeRegistro,
  normalizarResumen,
  queCambia,
  reglasDe,
  saludDe,
  type ReglaNueva,
  type ReglaVigilante,
  type ResumenControl,
} from "./control-api";

const AHORA = new Date("2026-12-24T14:00:00Z");
const caido = { ok: false as const, error: "x" };
const nada = (extra: Partial<ResumenControl> = {}): ResumenControl => ({ generadoAt: AHORA.toISOString(), hallazgos: caido, hizo: caido, reglas: caido, escalacion: caido, salud: caido, funciones: caido, interruptores: caido, pendientes: caido, ...extra });
const nueva = (extra: Partial<ReglaNueva> = {}): ReglaNueva => ({ clave: "folios_contador_actividad", descripcion: "El folio sale de un contador.", modo: "aprendizaje", dias: 7, desde: "2026-12-21", listoParaDecidir: false, total: { evaluadas: 0, choques: 0, aplicadas: 0 }, ...extra });
const conReglas = (reglas: ReglaNueva[], todasApagadas = false) => reglasDe(nada({ reglas: { ok: true, datos: { todasApagadas, reglas } } }), AHORA);
const respuesta = (cuerpo: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } })));

afterEach(() => vi.unstubAllGlobals());

describe("fechas de México", () => {
  it("un día suelto es ese día, no el anterior", () => {
    expect(diaCorto("2026-11-20", AHORA)).toBe("20 nov");
    // 02:00 UTC del 21 todavía es 20 en México.
    expect(diaCorto("2026-11-21T02:00:00Z", AHORA)).toBe("20 nov");
    expect(diaCorto("2025-01-05", AHORA)).toBe("5 ene 2025");
    expect(diaCorto("nada", AHORA)).toBe("Sin fecha");
  });
  it("días y horas", () => {
    expect(diasDesde("2026-12-21", AHORA)).toBe(3);
    expect(diasDesde("nada", AHORA)).toBeNull();
    expect(horaCorta("2026-12-24T14:00:00Z")).toBe("8:00 a. m.");
    expect(horasTexto(11.94)).toBe("11.9 h de jornada");
    expect(horasTexto(34)).toBe("34 h de jornada");
  });
});

describe("lo que manda la API", () => {
  it("un bloque que falta o viene mal cuenta como no leído; sin ninguno no hay resumen", () => {
    const r = normalizarResumen({ generadoAt: "x", hallazgos: { ok: true, datos: { reglas: [] } }, reglas: "roto", salud: { ok: true } })!;
    expect(r.hallazgos.ok).toBe(true);
    for (const b of ["reglas", "salud", "hizo", "interruptores"] as const) expect(r[b].ok).toBe(false);
    expect(normalizarResumen({ hallazgos: 1 })).toBeNull();
    expect(normalizarResumen(null)).toBeNull();
  });

  it("los códigos de error se dicen en palabras; lo que el servidor explica al mover una regla se enseña tal cual", async () => {
    expect(errorDeControl(401).motivo).toBe("sin-sesion");
    expect(errorDeControl(403).motivo).toBe("sin-permiso");
    expect(errorDeControl(500)).toMatchObject({ motivo: "servidor", estado: 500 });
    respuesta({ message: ["La posición es apagado, observar o activo."] }, 400);
    await expect(moverRegla("t", "x", "activo")).rejects.toThrow("La posición es apagado, observar o activo.");
    respuesta({ message: "stack interno" }, 500);
    await expect(moverRegla("t", "x", "activo")).rejects.not.toThrow("stack interno");
  });

  it("sin conexión lo dice; una petición cancelada no es un error de la pantalla", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(leerCentroDeControl("t")).rejects.toMatchObject({ motivo: "sin-conexion" });
    await expect(leerCentroDeControl("t")).rejects.toBeInstanceOf(ErrorControl);
    vi.stubGlobal("fetch", vi.fn(async () => { throw Object.assign(new Error("a"), { name: "AbortError" }); }));
    await expect(leerCentroDeControl("t")).rejects.toMatchObject({ name: "AbortError" });
  });

  it("si los hallazgos no se guardan, no hay lista que enseñar", async () => {
    respuesta({ tablaDisponible: null, total: 0, hallazgos: [] });
    expect(await leerHallazgos("t", "R3")).toBeNull();
    respuesta({ tablaDisponible: true, total: 0, hallazgos: [] });
    expect(await leerHallazgos("t", "R3")).toEqual({ total: 0, hallazgos: [] });
  });
});

describe("lo que encontró", () => {
  const rota = (id: string, extra: Partial<ReglaVigilante> = {}): ReglaVigilante => ({ id, area: "almacen", debe: "Debe cuadrar.", importante: false, arregloSeguro: false, estado: "rota", rotos: 1, hayMas: false, muestra: [], ...extra });
  it("solo lo roto, lo importante primero y con su frase; una API anterior sin frase enseña la regla", () => {
    const filas = hallazgosDe({ modo: "observar", revisadoAt: null, rotas: 2, importantesRotas: 1, sinDato: 0, reglas: [rota("R10"), rota("R2", { pasa: "dos cosas mal" }), rota("R9", { importante: true, desde: "2026-12-20T15:00:00Z" }), rota("R1", { estado: "cumple" })] }, AHORA);
    expect(filas.map((f) => [f.id, f.titulo, f.detalle, f.tono])).toEqual([
      ["R9", "Debe cuadrar.", "Almacén · desde 20 dic", "aviso"],
      ["R2", "Dos cosas mal", "Almacén", "neutro"],
      ["R10", "Debe cuadrar.", "Almacén", "neutro"],
    ]);
  });
  it("cada registro se nombra por su pantalla", () => {
    expect(nombreDeRegistro(300, "/erp/actividades/300")).toBe("Actividad 300");
    expect(nombreDeRegistro(9, "/erp/finance/viatics?id=9")).toBe("Viático 9");
    expect(nombreDeRegistro(4, null)).toBe("Registro 4");
  });
  it("la salud pone primero lo que está mal", () => {
    const r = saludDe({ ia: { estado: "ok", detalle: "responde" }, disco: { estado: "aviso", detalle: "poco espacio" }, cola: { estado: "rojo", detalle: "" }, otra: { estado: "rojo", detalle: "no se conoce" } });
    expect(r.filas.map((f) => f.id)).toEqual(["cola", "disco", "ia"]);
    expect(r).toMatchObject({ mal: 1, revisar: 1 });
    expect(r.filas[1]!.detalle).toBe("Poco espacio.");
  });
});

describe("las reglas", () => {
  it("una regla aprendiendo dice sus días y lo que habría hecho", () => {
    const una = (extra: Partial<ReglaNueva>) => conReglas([nueva(extra)]).filas[0]!;
    expect(una({})).toMatchObject({ titulo: "Folio de actividad sin choques", posicion: "observar", cuando: "3 de 7 días", comoVa: "Todavía no hay nada contado.", posiciones: ["apagado", "observar", "activo"] });
    expect(una({ desde: "2026-12-01", total: { evaluadas: 40, choques: 1, aplicadas: 0 } })).toMatchObject({ cuando: "7 días cumplidos", comoVa: "Habría actuado 1 vez: 40 casos revisados." });
    expect(una({ total: { evaluadas: 1, choques: 0, aplicadas: 0 } }).comoVa).toBe("No habría hecho falta: 1 caso revisado.");
    expect(una({ desde: null }).cuando).toBe("sin fecha de inicio");
    expect(una({ modo: "activa", total: { evaluadas: 9, choques: 9, aplicadas: 9 } })).toMatchObject({ posicion: "activo", cuando: "", comoVa: "Actuó 9 veces." });
    expect(una({ modo: "apagada" }).comoVa).toBeNull();
  });

  it("con el botón rojo oprimido las nuevas no se mueven", () => {
    const r = conReglas([nueva({ modo: "apagada" })], true);
    expect(r.botonRojo).toBe(true);
    expect(r.filas[0]!.posiciones).toEqual([]);
  });

  it("si falta un bloque enseña los demás y lo avisa", () => {
    expect(conReglas([nueva()])).toMatchObject({ faltan: true, filas: [{ clave: "folios_contador_actividad" }] });
  });

  it("dice qué cambia en cada sentido, aunque la regla no lo traiga escrito", () => {
    expect(queCambia({ posicion: "apagado" }, "activo")).toBe("Empieza a actuar.");
    expect(queCambia({ posicion: "apagado", alSubir: "Manda avisos." }, "observar")).toBe("Empieza a contar lo que haría, sin cambiar nada para la gente.");
    expect(queCambia({ posicion: "activo" }, "observar")).toBe("Sigue contando, pero deja de actuar.");
    expect(queCambia({ posicion: "activo", alBajar: "Dirección deja de enterarse." }, "apagado")).toBe("Dirección deja de enterarse.");
    expect(queCambia({ posicion: "activo" }, "activo")).toBe("");
  });
});

describe("lo que espera tu decisión", () => {
  const cosa = (fuente: string, horasHabiles: number, extra = {}) => ({ fuente, id: 1, titulo: "", ruta: `/erp/x/${horasHabiles}`, desde: "", horasHabiles, nivel: 1 as const, alertas: [] as string[], ...extra });
  const con = (atoradas: ReturnType<typeof cosa>[], pendientes: unknown[] = []) =>
    nada({ escalacion: { ok: true, datos: { modo: "observar", calculadoAt: null, config: null, totales: {} as never, fuentes: [], atoradas } }, pendientes: { ok: true, datos: pendientes as never } });

  it("junta lo atorado por tipo, abre lo más viejo y dice si nadie lo puede decidir", () => {
    const { filas } = esperasDe(con([cosa("evidencia", 9), cosa("evidencia", 40, { nivel: 2 }), cosa("flujo", 12, { alertas: ["sin_aprobador"] })]), []);
    expect(filas).toEqual([
      { clave: "atorada-evidencia", titulo: "2 evidencias esperan revisión", detalle: "La más vieja lleva 40 h de jornada.", tono: "mal", ruta: "/erp/x/40" },
      { clave: "atorada-flujo", titulo: "1 firma de flujo espera", detalle: "Lleva 12 h de jornada. Nadie tiene asignado decidirla.", tono: "aviso", ruta: "/erp/x/12" },
    ]);
  });

  it("primero lo que se resuelve con un toque, y avisa si algo no se leyó", () => {
    const d = (clave: string, ajuste?: string) => ({ clave, titulo: clave, detalle: "D.", nota: "N", desde: "", referencia: null, ajuste });
    const lista = { ...conReglas([nueva({ listoParaDecidir: true })]).filas[0]! };
    const r = esperasDe(con([], [d("sin"), d("con", "piloto.x")]), [lista]);
    expect(r.filas.map((f) => [f.clave, f.regla])).toEqual([["lista-folios_contador_actividad", "folios_contador_actividad"], ["con", "piloto.x"], ["sin", undefined]]);
    expect(r.filas[2]!.detalle).toBe("D. N.");
    expect(r.faltan).toBe(true);
  });
});
