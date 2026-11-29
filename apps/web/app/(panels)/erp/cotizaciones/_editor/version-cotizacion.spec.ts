import { describe, expect, it } from "vitest";
import { versionDelDetalle, versionTrasEscribir } from "./version-cotizacion";

const V1 = "2026-11-29T20:00:00.000Z";
const V2 = "2026-11-29T20:00:05.000Z";
const V3 = "2026-11-29T20:00:09.500Z";

/** La versión con que se sigue editando: la que contestó la API después de cada escritura propia. */
describe("versionTrasEscribir", () => {
  it("toma el updatedAt de la respuesta, tal cual llegó", () => {
    expect(versionTrasEscribir(V1, { id: 7, updatedAt: V2 })).toBe(V2);
    expect(versionTrasEscribir(null, { id: 7, updatedAt: V1 })).toBe(V1);
  });

  it("se encadena: cada respuesta es la versión del siguiente guardado", () => {
    let version: string | null = V1;
    version = versionTrasEscribir(version, { updatedAt: V2 });
    expect(version).toBe(V2);
    version = versionTrasEscribir(version, { updatedAt: V3 });
    expect(version).toBe(V3);
  });

  it("una respuesta que llega en desorden no hace retroceder la versión", () => {
    expect(versionTrasEscribir(V3, { updatedAt: V2 })).toBe(V3);
    expect(versionTrasEscribir(V2, { updatedAt: V2 })).toBe(V2);
  });

  it("sin updatedAt, o con uno ilegible, no queda versión: mandar una vieja sería chocar contra uno mismo", () => {
    expect(versionTrasEscribir(V1, { id: 7 })).toBeNull();
    expect(versionTrasEscribir(V1, { updatedAt: null })).toBeNull();
    expect(versionTrasEscribir(V1, { updatedAt: "" })).toBeNull();
    expect(versionTrasEscribir(V1, { updatedAt: "ayer por la tarde" })).toBeNull();
    expect(versionTrasEscribir(V1, null)).toBeNull();
    expect(versionTrasEscribir(V1, undefined)).toBeNull();
    expect(versionTrasEscribir(V1, "texto")).toBeNull();
  });
});

describe("versionDelDetalle", () => {
  it("es el updatedAt del detalle cargado", () => {
    expect(versionDelDetalle({ id: 7, updatedAt: V1 })).toBe(V1);
  });

  it("sin updatedAt, o ilegible, o sin detalle (cotización nueva): no hay versión", () => {
    expect(versionDelDetalle({ id: 7 })).toBeNull();
    expect(versionDelDetalle({ id: 7, updatedAt: "no es fecha" })).toBeNull();
    expect(versionDelDetalle(null)).toBeNull();
  });
});
