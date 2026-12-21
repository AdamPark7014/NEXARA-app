import { describe, expect, it } from "vitest";
import { chipMapa, personasDeUbicaciones, personasEnMapa, sinPuntosRepetidos, type FilaRecorrido, type UbicacionViva } from "./recorridos-equipo";

const fila = (over: Partial<FilaRecorrido>): FilaRecorrido => ({
  userId: 1,
  nombre: "Iván Camargo",
  puesto: "Ingeniero de Campo",
  avatarUrl: "/uploads/ivan.jpg",
  attendances: [],
  ...over,
});

describe("personasEnMapa", () => {
  it("hoy pone a la persona donde está ahora, no donde checó", () => {
    const filas = [
      fila({
        attendances: [{ type: "entrada", timestamp: "2026-12-17T14:05:00Z", entryLatitude: 19.04, entryLongitude: -98.2 }],
      }),
    ];
    const vivos: UbicacionViva[] = [
      { usuarioId: 1, latitud: "19.10", longitud: "-98.25", ultimaActualizacion: "2026-12-17T23:50:00Z" },
    ];
    const [p] = personasEnMapa(filas, vivos, true);
    expect(p).toMatchObject({ userId: 1, lat: 19.1, lng: -98.25, fuente: "vivo", estado: "activo" });
    expect(p!.cuando).toBe("2026-12-17T23:50:00Z");
  });

  it("otro día usa la salida, o la entrada si no hubo salida", () => {
    const filas = [
      fila({
        userId: 1,
        attendances: [
          { type: "entrada", timestamp: "2026-12-16T14:00:00Z", entryLatitude: 19.04, entryLongitude: -98.2 },
          { type: "salida", timestamp: "2026-12-17T00:00:00Z", exitLatitude: 19.3, exitLongitude: -98.4 },
        ],
      }),
      fila({
        userId: 2,
        nombre: "Luis",
        attendances: [{ type: "entrada", timestamp: "2026-12-16T15:00:00Z", entryLatitude: 19.05, entryLongitude: -98.21 }],
      }),
    ];
    const vivos: UbicacionViva[] = [{ usuarioId: 1, latitud: 1, longitud: 1 }];
    const [a, b] = personasEnMapa(filas, vivos, false);
    expect(a).toMatchObject({ userId: 1, lat: 19.3, lng: -98.4, fuente: "salida", estado: "salio" });
    expect(b).toMatchObject({ userId: 2, lat: 19.05, lng: -98.21, fuente: "entrada", estado: "activo" });
  });

  it("quien no checó no sale; quien checó sin ubicación sale sin punto", () => {
    const filas = [
      fila({ userId: 1, attendances: [] }),
      fila({ userId: 2, nombre: "Mónica", attendances: [{ type: "entrada", timestamp: "2026-12-17T15:00:00Z" }] }),
    ];
    const out = personasEnMapa(filas, [], true);
    expect(out.map((p) => p.userId)).toEqual([2]);
    expect(out[0]).toMatchObject({ lat: null, lng: null, fuente: null });
  });

  it("quien comparte ubicación pero no está en la lista del día también aparece, con su nombre", () => {
    const vivos: UbicacionViva[] = [
      {
        usuarioId: 9,
        latitud: 19.2,
        longitud: -98.3,
        usuario: { nombre: "Oscar Muñoz", avatarUrl: "/o.jpg", role: { nombre: "Ingeniero de Campo" } },
      },
    ];
    const [p] = personasEnMapa([], vivos, true);
    expect(p).toMatchObject({ userId: 9, nombre: "Oscar Muñoz", puesto: "Ingeniero de Campo", avatarUrl: "/o.jpg", fuente: "vivo" });
  });

  it("primero los que tienen punto en el mapa, luego por nombre", () => {
    const filas = [
      fila({ userId: 1, nombre: "Zoe", attendances: [{ type: "entrada", timestamp: "t", entryLatitude: 1, entryLongitude: 1 }] }),
      fila({ userId: 2, nombre: "Ana", attendances: [{ type: "entrada", timestamp: "t" }] }),
      fila({ userId: 3, nombre: "Beto", attendances: [{ type: "entrada", timestamp: "t", entryLatitude: 2, entryLongitude: 2 }] }),
    ];
    expect(personasEnMapa(filas, [], false).map((p) => p.nombre)).toEqual(["Beto", "Zoe", "Ana"]);
  });
});

describe("sinPuntosRepetidos", () => {
  it("quita el punto que repite al anterior (la entrada y el primer GPS en el mismo lugar)", () => {
    expect(
      sinPuntosRepetidos([
        { lat: 1, lng: 1 },
        { lat: 1, lng: 1 },
        { lat: 2, lng: 2 },
        { lat: 1, lng: 1 },
      ]),
    ).toEqual([
      { lat: 1, lng: 1 },
      { lat: 2, lng: 2 },
      { lat: 1, lng: 1 },
    ]);
  });
});

describe("personasDeUbicaciones (mapa del equipo en Inicio)", () => {
  it("deja a cada quien una vez, sin mí ni puntos vacíos, en orden alfabético", () => {
    const vivos: UbicacionViva[] = [
      { usuarioId: 2, latitud: "19.05", longitud: -98.2, ultimaActualizacion: "2026-12-21T10:00:00Z", usuario: { nombre: "Zoe" } },
      { usuarioId: 2, latitud: 19.06, longitud: -98.21, ultimaActualizacion: "2026-12-21T11:00:00Z", usuario: { nombre: "Zoe" } },
      { usuarioId: 3, latitud: 0, longitud: 0, usuario: { nombre: "Cero" } },
      { usuarioId: 1, latitud: 19, longitud: -98, usuario: { nombre: "Yo" } },
      { usuarioId: 4, latitud: 19.1, longitud: -98.3, usuario: { nombre: "Ana", avatarUrl: "/a.jpg" } },
    ];
    const p = personasDeUbicaciones(vivos, 1);
    expect(p.map((x) => x.nombre)).toEqual(["Ana", "Zoe"]);
    expect(p[1].lat).toBe(19.06);
    expect(p[0].avatarUrl).toBe("/a.jpg");
  });

  it("el chip dice cuántos y de quién", () => {
    expect(chipMapa(0, "todos")).toBe("Nadie en campo ahora");
    expect(chipMapa(13, "todos")).toBe("13 en campo · todos");
    expect(chipMapa(2, null)).toBe("2 en campo");
  });
});
