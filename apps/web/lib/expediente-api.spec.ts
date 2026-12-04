import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CABECERA_CLAVE_NOTA,
  ErrorExpediente,
  LIMITE_HISTORIAL,
  agregarNota,
  agruparPorDia,
  categoriaDeEntrada,
  diaDeMexico,
  errorDeDeshacer,
  errorDeRespuesta,
  esClaveDeNota,
  filtrarEntradas,
  puedeOfrecerDeshacer,
  horaDeMexico,
  intentoDeNota,
  normalizarEntrada,
  normalizarHistorial,
  nuevaClaveDeNota,
  obtenerHistorial,
  rotuloDeDia,
  type EntradaHistorial,
  type IntentoDeNota,
} from "@/lib/expediente-api";

afterEach(() => vi.unstubAllGlobals());

/** Sábado 28 de noviembre de 2026, 5:00 p.m. en México (UTC-6). */
const AHORA = new Date("2026-11-28T23:00:00.000Z");

function entrada(parcial: Partial<EntradaHistorial> & Pick<EntradaHistorial, "id" | "at">): EntradaHistorial {
  return {
    clase: "cambio",
    origen: "web",
    autor: { id: 8, nombre: "Luis García" },
    titulo: "cambió la entrega",
    campos: [],
    nota: null,
    motor: null,
    ...parcial,
  };
}

/** Las seis entradas de la muestra aprobada, tal como las manda la API. */
const SEIS = {
  tipo: "Activity",
  registroId: 5,
  puedeComentar: true,
  entradas: [
    {
      id: 106,
      at: "2026-11-28T22:12:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 8, nombre: "Luis García" },
      titulo: "cambió la entrega",
      campos: [{ campo: "fechaMaxima", etiqueta: "Entrega", antes: "sáb 28 nov, 6:00 p.m.", despues: "lun 30 nov, 6:00 p.m." }],
      nota: null,
      motor: null,
    },
    {
      id: 105,
      at: "2026-11-28T16:07:00.000Z",
      clase: "cambio",
      origen: "app",
      autor: { id: 5, nombre: "Marco Antonio Rosales" },
      titulo: "la empezó",
      campos: [{ campo: "estatus", etiqueta: "Estado", antes: "Asignada", despues: "En proceso" }],
      nota: null,
      motor: null,
    },
    {
      id: 104,
      at: "2026-11-28T15:40:00.000Z",
      clase: "comentario",
      origen: "app",
      autor: { id: 5, nombre: "Marco Antonio Rosales" },
      titulo: "comentó",
      campos: [],
      nota: "Faltan 6 de las 14 cámaras.",
      motor: null,
    },
    {
      id: 103,
      at: "2026-11-27T14:31:00.000Z",
      clase: "cambio",
      origen: "regla",
      autor: null,
      titulo: "la reasignó sola",
      campos: [{ campo: "responsableId", etiqueta: "La lleva", antes: "Rubén Ortega", despues: "Marco Antonio Rosales" }],
      nota: "El responsable anterior se dio de baja.",
      motor: "R7",
    },
    {
      id: 102,
      at: "2026-11-27T14:02:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 8, nombre: "Luis García" },
      titulo: "cambió dos datos",
      campos: [
        { campo: "tiempoEstimadoMin", etiqueta: "Tiempo", antes: "5 h", despues: "7 h" },
        { campo: "complejidad", etiqueta: "Complejidad", antes: "Media", despues: "Alta" },
      ],
      nota: null,
      motor: null,
    },
    {
      id: 101,
      at: "2026-11-26T23:48:00.000Z",
      clase: "alta",
      origen: "web",
      autor: { id: 8, nombre: "Luis García" },
      titulo: "la creó",
      campos: [],
      nota: null,
      motor: null,
    },
  ],
};

function responder(cuerpo: unknown, estado = 200): Response {
  return new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json" },
  });
}

describe("día y hora de México", () => {
  it("el día se cuenta en hora de México, no en UTC", () => {
    // 5:59 a.m. UTC ya es el 28 en México y a las 6:00 a.m. UTC empieza el 29.
    expect(diaDeMexico("2026-11-29T05:59:00.000Z")).toBe("2026-11-28");
    expect(diaDeMexico("2026-11-29T06:00:00.000Z")).toBe("2026-11-29");
    expect(diaDeMexico("no es una fecha")).toBe("");
  });

  it("la hora se dice con a.m. y p.m., sin ceros de más", () => {
    expect(horaDeMexico("2026-11-28T22:12:00.000Z")).toBe("4:12 p.m.");
    expect(horaDeMexico("2026-11-28T16:07:00.000Z")).toBe("10:07 a.m.");
    expect(horaDeMexico("2026-11-28T06:05:00.000Z")).toBe("12:05 a.m.");
    expect(horaDeMexico("2026-11-28T18:00:00.000Z")).toBe("12:00 p.m.");
    expect(horaDeMexico("basura")).toBe("");
  });

  it("rotula «Hoy», «Ayer» y la fecha larga, con el año solo si no es el de hoy", () => {
    expect(rotuloDeDia("2026-11-28T22:12:00.000Z", AHORA)).toBe("Hoy, sábado 28 de noviembre");
    expect(rotuloDeDia("2026-11-27T14:31:00.000Z", AHORA)).toBe("Ayer, viernes 27 de noviembre");
    expect(rotuloDeDia("2026-11-26T23:48:00.000Z", AHORA)).toBe("Jueves 26 de noviembre");
    expect(rotuloDeDia("2025-12-31T18:00:00.000Z", AHORA)).toBe("Miércoles 31 de diciembre de 2025");
  });

  it("«Hoy» sigue siendo hoy aunque el reloj del equipo vaya unas horas atrasado", () => {
    // El equipo cree que son las 11 p.m. del 28 y la entrada ya cayó en el 29 de México.
    expect(rotuloDeDia("2026-11-29T06:30:00.000Z", AHORA)).toBe("Hoy, domingo 29 de noviembre");
  });
});

describe("filtros y grupos", () => {
  const { entradas } = normalizarHistorial(SEIS)!;

  it("cada entrada cae en un solo filtro: lo de Nexara en Sistema, lo escrito en Comentarios, el resto en Cambios", () => {
    expect(entradas.map((e) => [e.id, categoriaDeEntrada(e)])).toEqual([
      [106, "cambio"],
      [105, "cambio"],
      [104, "comentario"],
      [103, "sistema"],
      [102, "cambio"],
      [101, "cambio"],
    ]);
  });

  it("filtra sin perder el orden y «todo» no quita nada", () => {
    expect(filtrarEntradas(entradas, "todo")).toHaveLength(6);
    expect(filtrarEntradas(entradas, "cambio").map((e) => e.id)).toEqual([106, 105, 102, 101]);
    expect(filtrarEntradas(entradas, "comentario").map((e) => e.id)).toEqual([104]);
    expect(filtrarEntradas(entradas, "sistema").map((e) => e.id)).toEqual([103]);
  });

  it("una entrada sin autor es de Nexara aunque venga marcada como cambio de la web", () => {
    expect(categoriaDeEntrada({ clase: "cambio", origen: "web", autor: null })).toBe("sistema");
    expect(categoriaDeEntrada({ clase: "alta", origen: "ia", autor: { id: 1, nombre: "Ana" } })).toBe("sistema");
    expect(categoriaDeEntrada({ clase: "comentario", origen: "sistema", autor: null })).toBe("comentario");
  });

  it("agrupa por día de México, de hoy hacia atrás", () => {
    const grupos = agruparPorDia(entradas, AHORA);
    expect(grupos.map((g) => g.rotulo)).toEqual(["Hoy, sábado 28 de noviembre", "Ayer, viernes 27 de noviembre", "Jueves 26 de noviembre"]);
    expect(grupos.map((g) => g.entradas.map((e) => e.id))).toEqual([[106, 105, 104], [103, 102], [101]]);
  });

  it("dos entradas del mismo día no abren dos grupos", () => {
    const grupos = agruparPorDia(
      [
        entrada({ id: 3, at: "2026-11-28T22:00:00.000Z" }),
        entrada({ id: 2, at: "2026-11-27T22:00:00.000Z" }),
        entrada({ id: 1, at: "2026-11-28T10:00:00.000Z" }),
      ],
      AHORA,
    );
    expect(grupos).toHaveLength(2);
    expect(grupos[0]!.entradas.map((e) => e.id)).toEqual([3, 1]);
  });
});

describe("lectura segura de la respuesta", () => {
  it("deja pasar el contrato tal cual", () => {
    const h = normalizarHistorial(SEIS)!;
    expect(h).toMatchObject({ tipo: "Activity", registroId: 5, puedeComentar: true });
    expect(h.entradas).toHaveLength(6);
    expect(h.entradas[3]).toMatchObject({ autor: null, motor: "R7", origen: "regla", nota: "El responsable anterior se dio de baja." });
    expect(h.entradas[4]!.campos).toHaveLength(2);
  });

  it("descarta lo que no sirve y rellena lo que falta, sin romperse", () => {
    const h = normalizarHistorial({
      tipo: "Activity",
      registroId: 5,
      entradas: [
        null,
        { id: "x", at: "2026-11-28T22:00:00.000Z" },
        { id: 1, at: "no es fecha" },
        { id: 2, at: "2026-11-28T22:00:00.000Z", clase: "otra-clase-nueva", origen: "marciano", titulo: "  ", campos: [{ etiqueta: "" }, { etiqueta: "Estado", despues: 3 }], nota: "   " },
      ],
    })!;
    expect(h.puedeComentar).toBe(false);
    expect(h.entradas).toEqual([
      {
        id: 2,
        at: "2026-11-28T22:00:00.000Z",
        clase: "cambio",
        origen: "sistema",
        autor: null,
        titulo: "hizo un cambio",
        campos: [{ campo: "Estado", etiqueta: "Estado", antes: null, despues: "3" }],
        nota: null,
        motor: null,
      },
    ]);
  });

  it("una respuesta que no es el contrato no se acepta", () => {
    expect(normalizarHistorial(null)).toBeNull();
    expect(normalizarHistorial({ entradas: "no" })).toBeNull();
    expect(normalizarEntrada("hola")).toBeNull();
  });
});

describe("errorDeRespuesta", () => {
  it("traduce cada código a una frase y a un motivo", () => {
    expect(errorDeRespuesta(401, "", "leer")).toMatchObject({ motivo: "sin-sesion" });
    expect(errorDeRespuesta(403, "", "leer")).toMatchObject({ motivo: "sin-permiso", message: "No tienes permiso para ver este historial." });
    expect(errorDeRespuesta(403, "", "agregar")).toMatchObject({ motivo: "sin-permiso", message: "No tienes permiso para agregar notas aquí." });
    expect(errorDeRespuesta(404, "", "leer")).toMatchObject({ motivo: "no-existe" });
    expect(errorDeRespuesta(400, "", "leer")).toMatchObject({ motivo: "sin-historial" });
    expect(errorDeRespuesta(429, "", "agregar")).toMatchObject({ motivo: "muchas-notas" });
    expect(errorDeRespuesta(502, "<html>Bad gateway</html>", "leer")).toMatchObject({
      motivo: "servidor",
      message: "El servidor tuvo un problema. Vuelve a intentarlo en un momento.",
    });
  });

  it("en una nota, el 400 usa el mensaje de la API y nunca enseña HTML", () => {
    expect(errorDeRespuesta(400, JSON.stringify({ message: ["La nota debe tener de 1 a 500 caracteres."] }), "agregar").message).toBe(
      "La nota debe tener de 1 a 500 caracteres.",
    );
    expect(errorDeRespuesta(400, "<html>", "agregar").message).toBe("La nota debe tener de 1 a 500 caracteres.");
  });
});

describe("obtenerHistorial", () => {
  it("pide el historial del registro con la sesión y el límite", async () => {
    const fetchMock = vi.fn(async () => responder(SEIS));
    vi.stubGlobal("fetch", fetchMock);
    const h = await obtenerHistorial("jwt", "Activity", 5);
    expect(h.entradas).toHaveLength(6);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(`/api/expediente/Activity/5?limite=${LIMITE_HISTORIAL}`);
    expect(init.method ?? "GET").toBe("GET");
    expect((init.headers as Headers).get("Authorization")).toBe("Bearer jwt");
    expect(init.credentials).toBe("include");
  });

  it("un 404 es «no existe o no puedes verlo» y un 403 es «sin permiso»", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => responder({ message: "Not Found" }, 404)));
    await expect(obtenerHistorial("jwt", "Activity", 5)).rejects.toMatchObject({ motivo: "no-existe", estado: 404 });
    vi.stubGlobal("fetch", vi.fn(async () => responder({ message: "Forbidden" }, 403)));
    await expect(obtenerHistorial("jwt", "Viatico", 5)).rejects.toMatchObject({ motivo: "sin-permiso", estado: 403 });
  });

  it("sin red dice que no hubo conexión; un cuerpo raro dice que el servidor falló", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(obtenerHistorial("jwt", "Activity", 5)).rejects.toMatchObject({ motivo: "red" });
    vi.stubGlobal("fetch", vi.fn(async () => responder("esto no es JSON")));
    await expect(obtenerHistorial("jwt", "Activity", 5)).rejects.toMatchObject({ motivo: "servidor" });
  });

  it("deja pasar el aborto tal cual, para que la pantalla lo ignore", async () => {
    const aborto = Object.assign(new Error("aborted"), { name: "AbortError" });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(aborto)));
    await expect(obtenerHistorial("jwt", "Activity", 5)).rejects.toBe(aborto);
  });

  it("un id que no vale no llega a la red", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(obtenerHistorial("jwt", "Activity", 0)).rejects.toBeInstanceOf(ErrorExpediente);
    await expect(obtenerHistorial("jwt", "Activity", Number.NaN)).rejects.toMatchObject({ motivo: "no-existe" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("agregarNota", () => {
  const CREADA = {
    id: 1001,
    at: "2026-11-28T23:00:00.000Z",
    clase: "comentario",
    origen: "web",
    autor: { id: 5, nombre: "Marco Antonio Rosales" },
    titulo: "comentó",
    campos: [],
    nota: "Llegan el lunes.",
    motor: null,
  };

  it("manda la nota recortada con POST y devuelve la entrada creada", async () => {
    const fetchMock = vi.fn(async () => responder(CREADA, 201));
    vi.stubGlobal("fetch", fetchMock);
    const creada = await agregarNota("jwt", "Activity", 5, "  Llegan el lunes.  ");
    expect(creada).toMatchObject({ id: 1001, clase: "comentario", nota: "Llegan el lunes." });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/expediente/Activity/5/notas");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ nota: "Llegan el lunes." });
    expect((init.headers as Headers).get("Authorization")).toBe("Bearer jwt");
  });

  it("si la API guardó pero su respuesta no se lee, devuelve null para que se vuelva a pedir la lista", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => responder("", 201)));
    expect(await agregarNota("jwt", "Activity", 5, "Hola")).toBeNull();
  });

  it("403, 404 y 429 llegan como errores con su motivo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => responder({ message: "Forbidden" }, 403)));
    await expect(agregarNota("jwt", "Activity", 5, "Hola")).rejects.toMatchObject({ motivo: "sin-permiso", message: "No tienes permiso para agregar notas aquí." });
    vi.stubGlobal("fetch", vi.fn(async () => responder({ message: "Not Found" }, 404)));
    await expect(agregarNota("jwt", "Activity", 5, "Hola")).rejects.toMatchObject({ motivo: "no-existe" });
    vi.stubGlobal("fetch", vi.fn(async () => responder({ message: "ThrottlerException: Too Many Requests" }, 429)));
    await expect(agregarNota("jwt", "Activity", 5, "Hola")).rejects.toMatchObject({ motivo: "muchas-notas", estado: 429 });
  });

  it("con clave manda la cabecera Idempotency-Key y lo demás sigue igual", async () => {
    const fetchMock = vi.fn(async () => responder(CREADA, 201));
    vi.stubGlobal("fetch", fetchMock);
    const clave = "3f1c9a52-7b7e-4c11-9d3a-0b6f2a6f7e10";
    const creada = await agregarNota("jwt", "Activity", 5, "  Llegan el lunes.  ", clave);
    expect(creada).toMatchObject({ id: 1001, nota: "Llegan el lunes." });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/expediente/Activity/5/notas");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ nota: "Llegan el lunes." });
    const cabeceras = init.headers as Headers;
    expect(CABECERA_CLAVE_NOTA).toBe("Idempotency-Key");
    expect(cabeceras.get("Idempotency-Key")).toBe(clave);
    expect(cabeceras.get("Authorization")).toBe("Bearer jwt");
    expect(init.credentials).toBe("include");
  });

  it("sin clave, o con una que la API no aceptaría, la nota sale sin cabecera y sin romperse", async () => {
    const fetchMock = vi.fn(async () => responder(CREADA, 201));
    vi.stubGlobal("fetch", fetchMock);
    // Sin clave (como antes), nula, corta, con salto de línea, con espacios y con acentos.
    for (const clave of [undefined, null, "corta", "una-clave-valida\ncon-salto", "con espacios por dentro", "clave-con-acento-é-123"]) {
      await expect(agregarNota("jwt", "Activity", 5, "Hola", clave)).resolves.toMatchObject({ id: 1001 });
    }
    expect(fetchMock).toHaveBeenCalledTimes(6);
    for (const [, init] of fetchMock.mock.calls as unknown as [string, RequestInit][]) {
      expect((init.headers as Headers).has("Idempotency-Key")).toBe(false);
      expect((init.headers as Headers).get("Authorization")).toBe("Bearer jwt");
    }
  });

  it("la misma clave en dos envíos sale igual las dos veces (es lo que permite a la API reconocer el reenvío)", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(responder(CREADA, 201));
    vi.stubGlobal("fetch", fetchMock);
    const clave = nuevaClaveDeNota();
    await expect(agregarNota("jwt", "Activity", 5, "Hola", clave)).rejects.toMatchObject({ motivo: "red" });
    await expect(agregarNota("jwt", "Activity", 5, "Hola", clave)).resolves.toMatchObject({ id: 1001 });
    const claves = (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => (init.headers as Headers).get("Idempotency-Key"));
    expect(claves).toEqual([clave, clave]);
  });
});

describe("clave de envío de una nota", () => {
  const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const original = globalThis.crypto;

  it("es un UUID con crypto.randomUUID y la API la aceptaría", () => {
    const a = nuevaClaveDeNota();
    const b = nuevaClaveDeNota();
    expect(a).toMatch(UUID_V4);
    expect(esClaveDeNota(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  it("sin randomUUID (http por IP) arma un UUID con getRandomValues", () => {
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => original.getRandomValues(a) });
    const claves = Array.from({ length: 50 }, () => nuevaClaveDeNota());
    for (const c of claves) {
      expect(c).toMatch(UUID_V4);
      expect(esClaveDeNota(c)).toBe(true);
    }
    expect(new Set(claves).size).toBe(50);
  });

  it("pone la versión y la variante del UUID aunque los bytes sean todos 255", () => {
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => a.fill(255) });
    expect(nuevaClaveDeNota()).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });

  it("sin nada de crypto sigue dando claves válidas y distintas", () => {
    vi.stubGlobal("crypto", undefined);
    const claves = Array.from({ length: 200 }, () => nuevaClaveDeNota());
    for (const c of claves) expect(esClaveDeNota(c)).toBe(true);
    expect(new Set(claves).size).toBe(200);
  });

  it("si crypto lanza, o devuelve algo que no sirve, cae al respaldo y no lanza", () => {
    vi.stubGlobal("crypto", {
      randomUUID: () => {
        throw new Error("no hay contexto seguro");
      },
      getRandomValues: () => {
        throw new Error("tampoco");
      },
    });
    expect(esClaveDeNota(nuevaClaveDeNota())).toBe(true);
    vi.stubGlobal("crypto", { randomUUID: () => "x", getRandomValues: (a: Uint8Array) => original.getRandomValues(a) });
    expect(nuevaClaveDeNota()).toMatch(UUID_V4);
  });

  it("solo acepta lo que la API acepta: de 8 a 120 caracteres seguros", () => {
    expect(esClaveDeNota("12345678")).toBe(true);
    expect(esClaveDeNota("a".repeat(120))).toBe(true);
    expect(esClaveDeNota("a._:~@+=/-b")).toBe(true);
    expect(esClaveDeNota("1234567")).toBe(false);
    expect(esClaveDeNota("a".repeat(121))).toBe(false);
    expect(esClaveDeNota("hay espacio")).toBe(false);
    expect(esClaveDeNota("hay,coma-aqui")).toBe(false);
    expect(esClaveDeNota("salto\nde-linea")).toBe(false);
    expect(esClaveDeNota("")).toBe(false);
    expect(esClaveDeNota(null)).toBe(false);
    expect(esClaveDeNota(12345678)).toBe(false);
  });
});

describe("intento de nota", () => {
  it("el mismo texto para el mismo registro conserva la clave (los espacios de los lados no cuentan)", () => {
    const primero = intentoDeNota(null, "Activity:5", "Llegan el lunes.");
    expect(esClaveDeNota(primero.clave)).toBe(true);
    expect(primero).toMatchObject({ registro: "Activity:5", nota: "Llegan el lunes." });
    expect(intentoDeNota(primero, "Activity:5", "Llegan el lunes.")).toBe(primero);
    expect(intentoDeNota(primero, "Activity:5", "  Llegan el lunes.  ")).toBe(primero);
  });

  it("otro texto es otra nota: clave nueva", () => {
    const primero = intentoDeNota(null, "Activity:5", "Llegan el lunes.");
    const otro = intentoDeNota(primero, "Activity:5", "Llegan el martes.");
    expect(otro.clave).not.toBe(primero.clave);
    expect(otro.nota).toBe("Llegan el martes.");
    // Una mayúscula distinta ya es otro texto.
    expect(intentoDeNota(primero, "Activity:5", "llegan el lunes.").clave).not.toBe(primero.clave);
  });

  it("otro registro, aunque el texto sea el mismo, es otra nota: clave nueva", () => {
    const primero = intentoDeNota(null, "Activity:5", "Hola");
    expect(intentoDeNota(primero, "Activity:6", "Hola").clave).not.toBe(primero.clave);
    expect(intentoDeNota(primero, "Cotizacion:5", "Hola").clave).not.toBe(primero.clave);
  });

  it("sin intento previo (o ya soltado) la clave es nueva", () => {
    const primero = intentoDeNota(null, "Activity:5", "Hola");
    expect(intentoDeNota(undefined, "Activity:5", "Hola").clave).not.toBe(primero.clave);
    expect(intentoDeNota(null, "Activity:5", "Hola").clave).not.toBe(primero.clave);
  });

  it("un intento con una clave que ya no vale no se reusa", () => {
    const roto: IntentoDeNota = { clave: "mal", registro: "Activity:5", nota: "Hola" };
    const nuevo = intentoDeNota(roto, "Activity:5", "Hola");
    expect(nuevo).not.toBe(roto);
    expect(esClaveDeNota(nuevo.clave)).toBe(true);
  });
});

describe("deshacer un cambio", () => {
  const base = {
    id: 9,
    at: "2026-12-03T18:00:00.000Z",
    clase: "cambio",
    origen: "web",
    autor: { id: 2, nombre: "Ana" },
    titulo: "cambió la prioridad",
    campos: [{ campo: "prioridad", etiqueta: "Prioridad", antes: "Media", despues: "Alta" }],
    nota: null,
    motor: null,
  };

  it("lee deshaceId y deshechaPorId solo si son ids válidos", () => {
    expect(normalizarEntrada({ ...base, deshaceId: 4, deshechaPorId: "x" })).toMatchObject({ deshaceId: 4 });
    expect(normalizarEntrada({ ...base, deshechaPorId: "x" })).not.toHaveProperty("deshechaPorId");
  });

  it("solo ofrece el botón en cambios de personas de actividad, proyecto o vehículo, no deshechos", () => {
    const e = normalizarEntrada(base)!;
    expect(puedeOfrecerDeshacer("Activity", e)).toBe(true);
    expect(puedeOfrecerDeshacer("Cotizacion", e)).toBe(false);
    expect(puedeOfrecerDeshacer("Activity", { ...e, autor: null })).toBe(false);
    expect(puedeOfrecerDeshacer("Activity", { ...e, origen: "regla" })).toBe(false);
    expect(puedeOfrecerDeshacer("Activity", { ...e, campos: [] })).toBe(false);
    expect(puedeOfrecerDeshacer("Activity", { ...e, deshechaPorId: 10 })).toBe(false);
  });

  it("traduce las respuestas: apagado esconde, en prueba es informativo, ya cambió es aviso", () => {
    expect(errorDeDeshacer(404, JSON.stringify({ message: "Deshacer desde el historial todavía no está disponible." })).apagado).toBe(true);
    expect(errorDeDeshacer(404, JSON.stringify({ message: "No encontramos esa entrada del historial." })).apagado).toBe(false);
    const prueba = errorDeDeshacer(409, JSON.stringify({ message: "En prueba.", code: "DESHACER_EN_OBSERVAR" }));
    expect([prueba.tono, prueba.message, prueba.codigo]).toEqual(["info", "En prueba.", "DESHACER_EN_OBSERVAR"]);
    expect(errorDeDeshacer(410, JSON.stringify({ message: "Venció.", code: "PLAZO_VENCIDO" })).tono).toBe("aviso");
    expect(errorDeDeshacer(422, JSON.stringify({ message: "No se puede." })).tono).toBe("error");
    expect(errorDeDeshacer(500, "<html>").message).not.toMatch(/html/);
  });
});
