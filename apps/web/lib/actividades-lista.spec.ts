import { describe, expect, it } from "vitest";
import type { TeamBoardUser } from "@/lib/team-board-api";
import { contarPorVer, filtrarRenglones, opcionesDeQuien, quienAsigno, renglonesDeHoy, renglonesTerminados } from "./actividades-lista";

const u = (id: number, nombre: string, abiertas: unknown[]) =>
  ({ id, nombre, email: `${id}@x.mx`, avatarUrl: null, puesto: null, status: "activo", currentActivity: null, clockInAt: null, workedMinutes: null, activityStartedAt: null, activityElapsedMinutes: null, openActivities: abiertas }) as TeamBoardUser;
const a = (id: number, titulo: string, o: Record<string, unknown> = {}) => ({ id, anNumber: `AN-${id}`, titulo, estatus: "Asignada", evidenceStatus: "", progressPct: 0, coreKind: null, fechaFinalizacion: null, ...o });

describe("Actividades como una sola lista (maqueta 11-12-2026)", () => {
  it("dice quién asignó a quién o si se autoasignó", () => {
    expect(quienAsigno({ id: 1, nombre: "Salvador" }, { id: 1, nombre: "Salvador" })).toBe("Salvador se autoasignó");
    expect(quienAsigno({ id: 2, nombre: "Luis" }, { id: 5, nombre: "Genaro" })).toBe("Luis le asignó a Genaro");
    expect(quienAsigno(null, { id: 5, nombre: "Genaro" })).toBe("Genaro");
  });

  it("atrasadas primero, una vez cada actividad de equipo, con su estado", () => {
    const filas = renglonesDeHoy([
      u(1, "Salvador", [a(10, "Mantenimiento CCTV", { atrasada: true, minutosAtraso: 2 * 1440, asignadoPor: { id: 1, nombre: "Salvador" } })]),
      u(5, "Genaro", [a(11, "Instalación de 8 cámaras", { estatus: "En proceso", inicioRealAt: "2026-12-04T15:10:00.000Z", asignadoPor: { id: 2, nombre: "Luis" } })]),
      u(6, "Antonio", [a(11, "Instalación de 8 cámaras", { estatus: "En proceso" })]),
    ]);
    expect(filas.map((f) => [f.titulo, f.estado])).toEqual([
      ["Mantenimiento CCTV", "Atrasada"],
      ["Instalación de 8 cámaras", "En curso"],
    ]);
    expect(filas[0]!.linea).toBe("Salvador se autoasignó · venció hace 2 días");
    expect(filas[1]!.linea).toMatch(/^Luis le asignó a Genaro y 1 más · en curso desde las 9:10/);
    expect(filas[1]!.href).toBe("/erp/actividades/11");
  });

  it("busca sin acentos y filtra por persona", () => {
    const filas = renglonesDeHoy([u(1, "José", [a(1, "Revisión NVR")]), u(2, "Ana", [a(2, "Cableado")])]);
    expect(filtrarRenglones(filas, "revision", null).map((f) => f.id)).toEqual([1]);
    expect(filtrarRenglones(filas, "", 2).map((f) => f.id)).toEqual([2]);
  });

  it("terminadas: lo más reciente arriba", () => {
    const filas = renglonesTerminados([
      { id: 1, activityId: 7, anNumber: null, titulo: "A", estatus: null, persona: { id: 1, nombre: "Ana", avatarUrl: null, puesto: null }, fecha: "2026-12-04T15:00:00.000Z", detalle: null },
      { id: 2, activityId: 8, anNumber: null, titulo: "B", estatus: null, persona: null, fecha: "2026-12-04T17:00:00.000Z", detalle: null },
    ]);
    expect(filas.map((f) => f.titulo)).toEqual(["B", "A"]);
    expect(filas[1]!.linea).toMatch(/^Ana · terminó a las 9:00/);
  });
});

/**
 * Puntos 6.2 y 6.3 (Adam, 13-12-2026): «así como son las actividades de tipo de campo… pues están las comerciales o
 * las que son de oficina. Hay que separar esto, pero por proyecto, por servicio».
 */
describe("campo y administrativas separadas, cada una en su vertiente (6.2, 6.3)", () => {
  const equipo = () =>
    renglonesDeHoy([
      u(1, "Genaro", [a(1, "Instalar cámaras", { clase: "campo", vertiente: "PROYECTO", lugar: "Proyecto IPADE", asignadoPor: { id: 2, nombre: "Luis" } })]),
      u(2, "Daniela", [
        a(2, "Cotizar CCTV", { clase: "administrativa", vertiente: "PROYECTO", lugar: "Proyecto IPADE" }),
        a(3, "Buscar licitaciones", { clase: "administrativa", vertiente: "OPERATIVO", lugar: "Operativo" }),
      ]),
      u(3, "Oscar", [a(4, "Preventivo", { clase: "campo", vertiente: "SERVICIO", lugar: "Servicio de TaskUs" })]),
    ]);

  it("cada renglón dice dónde vive la actividad, al final de su línea", () => {
    const filas = equipo();
    expect(filas.find((f) => f.id === 1)!.linea).toBe("Luis le asignó a Genaro · sin iniciar · Proyecto IPADE");
    expect(filas.find((f) => f.id === 4)!.linea).toBe("Oscar · sin iniciar · Servicio de TaskUs");
    expect(filas.find((f) => f.id === 3)).toMatchObject({ clase: "administrativa", vertiente: "OPERATIVO" });
  });

  it("con una API vieja (sin clase ni lugar) la línea queda como antes", () => {
    const filas = renglonesDeHoy([u(1, "Genaro", [a(1, "Instalar cámaras")])]);
    expect(filas[0]!.linea).toBe("Genaro · sin iniciar");
    expect(filas[0]!.clase).toBeUndefined();
  });

  it("filtra por de campo o administrativas", () => {
    expect(filtrarRenglones(equipo(), "", null, "campo").map((f) => f.id).sort()).toEqual([1, 4]);
    expect(filtrarRenglones(equipo(), "", null, "administrativa").map((f) => f.id).sort()).toEqual([2, 3]);
  });

  it("filtra por de qué es; sin el dato, lo operativo cuenta como tarea", () => {
    expect(filtrarRenglones(equipo(), "", null, "PROYECTO").map((f) => f.id).sort()).toEqual([1, 2]);
    expect(filtrarRenglones(equipo(), "", null, "SERVICIO").map((f) => f.id)).toEqual([4]);
    expect(filtrarRenglones(equipo(), "", null, "TAREA").map((f) => f.id)).toEqual([3]);
  });

  it("un traslado que la API marca como tal se separa de su proyecto", () => {
    const filas = renglonesDeHoy([u(1, "Israel", [a(7, "Traslado Tlaxcala", { clase: "campo", vertiente: "PROYECTO", deQueEs: "TRASLADO", lugar: "Traslado del proyecto Planta" })])]);
    expect(filas[0]).toMatchObject({ deQueEs: "TRASLADO", vertiente: "PROYECTO" });
    expect(filtrarRenglones(filas, "", null, "TRASLADO")).toHaveLength(1);
    expect(filtrarRenglones(filas, "", null, "PROYECTO")).toHaveLength(0);
  });

  it("el filtro se suma a la búsqueda y a la persona", () => {
    expect(filtrarRenglones(equipo(), "ipade", null, "administrativa").map((f) => f.id)).toEqual([2]);
    expect(filtrarRenglones(equipo(), "", 2, "PROYECTO").map((f) => f.id)).toEqual([2]);
  });

  it("«todas» no quita nada, tampoco lo que viene sin clase", () => {
    const filas = [...equipo(), ...renglonesDeHoy([u(9, "Ana", [a(9, "Vieja")])])];
    expect(filtrarRenglones(filas, "", null, "todas")).toHaveLength(5);
    expect(filtrarRenglones(filas, "", null)).toHaveLength(5);
  });

  it("cuenta cuántas hay de cada tipo y en cada vertiente", () => {
    expect(contarPorVer(equipo())).toEqual({ todas: 4, tarde: 0, campo: 2, administrativa: 2, PROYECTO: 2, SERVICIO: 1, COMERCIAL: 0, TRASLADO: 0, TAREA: 1 });
  });

  it("las terminadas también llevan su clase, vertiente y lugar", () => {
    const filas = renglonesTerminados([
      { id: 1, activityId: 7, anNumber: null, titulo: "Cotizar acceso", estatus: null, persona: { id: 1, nombre: "Ana", avatarUrl: null, puesto: null }, fecha: "2026-12-04T15:00:00.000Z", detalle: null, clase: "administrativa", vertiente: "SERVICIO", lugar: "Servicio de TaskUs" },
    ]);
    expect(filas[0]).toMatchObject({ clase: "administrativa", vertiente: "SERVICIO" });
    expect(filas[0]!.linea).toMatch(/^Ana · terminó a las 9:00.* · Servicio de TaskUs$/);
  });
});

// Adam (17-12-2026): «que salgan proyectos o clientes o ninguno y selecciones si el cliente o proyecto».
describe("filtrar por cliente o proyecto", () => {
  const equipo = () =>
    renglonesDeHoy([
      u(1, "Genaro", [
        a(1, "Instalar cámaras", { deQueEs: "PROYECTO", proyectoId: 50, proyecto: "Planta", clienteClave: "op:40", cliente: "ANFORA" }),
        a(2, "Traslado Planta", { deQueEs: "TRASLADO", proyectoId: 50, proyecto: "Planta", clienteClave: "op:40", cliente: "ANFORA" }),
      ]),
      u(2, "Daniela", [
        a(3, "Bodega Cuautitlán", { deQueEs: "PROYECTO", proyectoId: 51, proyecto: "Bodega Cuautitlán", clienteClave: "op:40", cliente: "ANFORA" }),
        a(4, "Entrega de 100 equipos", { deQueEs: "COMERCIAL", clienteClave: "cf:8", cliente: "Hotel Centro" }),
        a(5, "Acomodar almacén", { deQueEs: "TAREA" }),
      ]),
    ]);

  it("ofrece cada cliente y cada proyecto con cuántas tiene, y las que no son de nadie", () => {
    expect(opcionesDeQuien(equipo())).toEqual({
      clientes: [
        { valor: "c:cf:8", nombre: "Hotel Centro", n: 1 },
        { valor: "c:op:40", nombre: "ANFORA", n: 3 },
      ].sort((x, y) => x.nombre.localeCompare(y.nombre, "es")),
      proyectos: [
        { valor: "p:51", nombre: "Bodega Cuautitlán", cliente: "ANFORA", n: 1 },
        { valor: "p:50", nombre: "Planta", cliente: "ANFORA", n: 2 },
      ],
      internas: 1,
    });
  });

  it("filtra por un cliente (todos sus proyectos y traslados), por un proyecto o por las internas", () => {
    const ids = (deQuien: string) => filtrarRenglones(equipo(), "", null, "todas", deQuien).map((f) => f.id).sort();
    expect(ids("c:op:40")).toEqual([1, 2, 3]);
    expect(ids("p:50")).toEqual([1, 2]);
    expect(ids("c:cf:8")).toEqual([4]);
    expect(ids("sin")).toEqual([5]);
    expect(ids("")).toEqual([1, 2, 3, 4, 5]);
  });

  it("el renglón guarda de quién es para enseñarlo y para ligarlo", () => {
    expect(equipo().find((f) => f.id === 4)).toMatchObject({ clienteClave: "cf:8", cliente: "Hotel Centro", deQueEs: "COMERCIAL" });
  });
});

// Capataz 19-12-2026: la cifra «van tarde» de la pizarra abre la lista ya filtrada.
describe("ver las que van tarde", () => {
  it("cuenta y filtra solo las vencidas", () => {
    const base = { linea: "", estado: "Pendiente", personas: [], href: "/", peso: 1 };
    const filas = [
      { ...base, id: 1, titulo: "Vencida", tono: "bad" },
      { ...base, id: 2, titulo: "A tiempo", tono: "neutral" },
    ] as unknown as Parameters<typeof contarPorVer>[0];
    expect(contarPorVer(filas).tarde).toBe(1);
    expect(filtrarRenglones(filas, "", null, "tarde", "").map((r) => r.id)).toEqual([1]);
  });
});
