import { describe, expect, it } from "vitest";

import {
  CODIGO_EDICION_SIMULTANEA,
  TEXTOS_CONFLICTO,
  conVersion,
  elegirVersion,
  horaDeMexico,
  leerConflicto,
  textoConflicto,
  versionDe,
} from "./edicion-simultanea";

const ACTUAL = { updatedAt: "2026-11-29T21:05:00.000Z", cambiadoPor: { id: 7, nombre: "Ana Pérez" } };

/** Lo que tira `erpFetch` y la mayoría de los clientes: un Error con el cuerpo como texto en `message`. */
function errorConTexto(cuerpo: unknown): Error {
  return new Error(JSON.stringify(cuerpo));
}

/** Lo que tiran los clientes que ya guardan el cuerpo aparte. */
function errorConCuerpo(cuerpo: unknown, status = 409): Error & { status: number; cuerpo: unknown } {
  return Object.assign(new Error("Otra persona cambió este registro."), { status, cuerpo });
}

describe("leerConflicto: reconoce el 409 de edición simultánea", () => {
  it("lo lee del cuerpo que el cliente dejó aparte", () => {
    const c = leerConflicto(errorConCuerpo({ codigo: CODIGO_EDICION_SIMULTANEA, actual: ACTUAL }));
    expect(c).toEqual({ versionNueva: "2026-11-29T21:05:00.000Z", cambiadoPor: { id: 7, nombre: "Ana Pérez" } });
  });

  it("lo lee del texto JSON que deja erpFetch en el mensaje", () => {
    const c = leerConflicto(errorConTexto({ codigo: "EDICION_SIMULTANEA", actual: ACTUAL, message: "Otra persona lo cambió." }));
    expect(c?.versionNueva).toBe("2026-11-29T21:05:00.000Z");
    expect(c?.cambiadoPor?.nombre).toBe("Ana Pérez");
  });

  it("lo lee de un cuerpo que llegó como texto", () => {
    const c = leerConflicto(errorConCuerpo(JSON.stringify({ codigo: "EDICION_SIMULTANEA", actual: ACTUAL })));
    expect(c?.cambiadoPor?.id).toBe(7);
  });

  it("acepta el código en `code` o `errorCode`, que es donde lo pone el filtro global", () => {
    expect(leerConflicto(errorConTexto({ statusCode: 409, code: "EDICION_SIMULTANEA", message: "x" }))).toEqual({
      versionNueva: null,
      cambiadoPor: null,
    });
    expect(leerConflicto(errorConTexto({ statusCode: 409, errorCode: "EDICION_SIMULTANEA" }))).not.toBeNull();
  });

  it("sin `actual` sigue siendo un conflicto, pero sin versión ni nombre", () => {
    expect(leerConflicto(errorConCuerpo({ codigo: "EDICION_SIMULTANEA" }))).toEqual({ versionNueva: null, cambiadoPor: null });
  });

  it("sin nombre (cambio del sistema) deja `cambiadoPor` en null y conserva la versión", () => {
    for (const cambiadoPor of [null, undefined, { id: 3, nombre: "  " }, { id: 3 }, "Ana"]) {
      const c = leerConflicto(errorConCuerpo({ codigo: "EDICION_SIMULTANEA", actual: { updatedAt: ACTUAL.updatedAt, cambiadoPor } }));
      expect(c).toEqual({ versionNueva: ACTUAL.updatedAt, cambiadoPor: null });
    }
  });

  it("un id que no es número queda en null; el nombre se queda", () => {
    const c = leerConflicto(errorConCuerpo({ codigo: "EDICION_SIMULTANEA", actual: { cambiadoPor: { id: "abc", nombre: "Beto" } } }));
    expect(c?.cambiadoPor).toEqual({ id: null, nombre: "Beto" });
  });

  it("una versión vacía o que no es texto no cuenta", () => {
    for (const updatedAt of ["", "   ", 12345, null]) {
      expect(leerConflicto(errorConCuerpo({ codigo: "EDICION_SIMULTANEA", actual: { updatedAt } }))?.versionNueva).toBeNull();
    }
  });
});

describe("leerConflicto: todo lo demás se trata como hoy", () => {
  it("un 409 de otra cosa (clientes repetidos) no es conflicto de edición", () => {
    expect(leerConflicto(errorConCuerpo({ codigo: "CLIENTE_REPETIDO", message: "Ya existe ese cliente." }))).toBeNull();
    expect(leerConflicto(errorConCuerpo({ message: "Ya existe ese cliente." }))).toBeNull();
    expect(leerConflicto(errorConTexto({ statusCode: 409, message: "Ya existe ese cliente." }))).toBeNull();
    expect(leerConflicto(errorConTexto({ statusCode: 409, code: "JORNADA_NO_ABIERTA", message: "Abre tu jornada." }))).toBeNull();
  });

  it("el código con otro estado que no sea 409 no cuenta", () => {
    expect(leerConflicto(errorConCuerpo({ codigo: "EDICION_SIMULTANEA", actual: ACTUAL }, 500))).toBeNull();
    expect(leerConflicto(errorConTexto({ statusCode: 400, codigo: "EDICION_SIMULTANEA", actual: ACTUAL }))).toBeNull();
  });

  it("no se rompe con lo que no es un error de la API", () => {
    for (const valor of [null, undefined, "EDICION_SIMULTANEA", 409, [], new Error("HTTP 409"), new Error("{no es json"), new Error("[1,2]")]) {
      expect(leerConflicto(valor)).toBeNull();
    }
  });
});

describe("horaDeMexico", () => {
  it("pasa de UTC a la hora de pared de México (UTC-6)", () => {
    expect(horaDeMexico("2026-11-29T21:05:00.000Z")).toBe("3:05 p. m.");
    expect(horaDeMexico("2026-11-29T16:30:00.000Z")).toBe("10:30 a. m.");
  });

  it("medianoche y mediodía son 12, no 0", () => {
    expect(horaDeMexico("2026-11-29T06:00:00.000Z")).toBe("12:00 a. m.");
    expect(horaDeMexico("2026-11-29T18:00:00.000Z")).toBe("12:00 p. m.");
  });

  it("completa los minutos a dos dígitos", () => {
    expect(horaDeMexico("2026-11-29T15:07:00.000Z")).toBe("9:07 a. m.");
  });

  it("una fecha que no vale o vacía da null", () => {
    expect(horaDeMexico("no es fecha")).toBeNull();
    expect(horaDeMexico("")).toBeNull();
    expect(horaDeMexico(null)).toBeNull();
    expect(horaDeMexico(undefined)).toBeNull();
  });
});

describe("textoConflicto", () => {
  it("con nombre y hora", () => {
    expect(textoConflicto({ versionNueva: "2026-11-29T21:05:00.000Z", cambiadoPor: { id: 7, nombre: "Ana Pérez" } })).toBe(
      "Ana Pérez cambió este registro a las 3:05 p. m. mientras lo editabas.",
    );
  });

  it("sin nombre dice «Alguien más»", () => {
    expect(textoConflicto({ versionNueva: "2026-11-29T21:05:00.000Z", cambiadoPor: null })).toBe(
      "Alguien más cambió este registro a las 3:05 p. m. mientras lo editabas.",
    );
  });

  it("sin hora no inventa una", () => {
    expect(textoConflicto({ versionNueva: null, cambiadoPor: { id: 7, nombre: "Ana Pérez" } })).toBe(
      "Ana Pérez cambió este registro mientras lo editabas.",
    );
    expect(textoConflicto({ versionNueva: "no es fecha", cambiadoPor: null })).toBe("Alguien más cambió este registro mientras lo editabas.");
  });

  it("a la una va «a la», no «a las»", () => {
    expect(textoConflicto({ versionNueva: "2026-11-29T19:05:00.000Z", cambiadoPor: null })).toBe(
      "Alguien más cambió este registro a la 1:05 p. m. mientras lo editabas.",
    );
  });
});

describe("la versión que se manda", () => {
  it("versionDe lee updatedAt tal cual llegó", () => {
    expect(versionDe({ id: 1, updatedAt: "2026-11-29T21:05:00.123Z" })).toBe("2026-11-29T21:05:00.123Z");
  });

  it("sin updatedAt (o con uno que no es texto) no hay versión", () => {
    expect(versionDe({ id: 1 })).toBeNull();
    expect(versionDe({ updatedAt: "" })).toBeNull();
    expect(versionDe({ updatedAt: 1234 })).toBeNull();
    expect(versionDe(null)).toBeNull();
    expect(versionDe(undefined)).toBeNull();
  });

  it("elegirVersion: lo normal es la que se cargó; «de todos modos» manda la nueva o ninguna", () => {
    expect(elegirVersion("v1")).toBe("v1");
    expect(elegirVersion("v1", undefined)).toBe("v1");
    expect(elegirVersion("v1", "v2")).toBe("v2");
    expect(elegirVersion("v1", null)).toBeNull();
    expect(elegirVersion(null)).toBeNull();
    expect(elegirVersion(undefined)).toBeNull();
  });

  it("conVersion suma el campo y no toca el objeto original", () => {
    const datos = { title: "Nuevo" };
    const con = conVersion(datos, "2026-11-29T21:05:00.000Z");
    expect(con).toEqual({ title: "Nuevo", versionEsperada: "2026-11-29T21:05:00.000Z" });
    expect(datos).toEqual({ title: "Nuevo" });
  });

  it("sin versión devuelve el mismo objeto: el guardado queda como antes", () => {
    const datos = { title: "Nuevo" };
    for (const v of [null, undefined, ""]) expect(conVersion(datos, v)).toBe(datos);
  });

  it("un guardado vacío no lleva versión: no hay nada que pisar", () => {
    const vacio = {};
    expect(conVersion(vacio, "2026-11-29T21:05:00.000Z")).toBe(vacio);
  });
});

describe("textos", () => {
  it("las dos acciones y la confirmación dicen lo que se pidió", () => {
    expect(TEXTOS_CONFLICTO.verLoNuevo).toBe("Ver lo nuevo");
    expect(TEXTOS_CONFLICTO.guardarDeTodosModos).toBe("Guardar de todos modos");
    expect(TEXTOS_CONFLICTO.confirmaVerLoNuevo.message).toMatch(/se pierde/);
  });
});
