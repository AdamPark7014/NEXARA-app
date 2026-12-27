import { describe, expect, it } from "vitest";

import { tarjetasDelPerfil, type PerfilUnico } from "./perfil-unico";

/**
 * Perfil único de instaladores y soporte (punto 6.6). Adam, 13-12-2026: «ven todos de un perfil único… Como si fuera
 * una escuela y ellos son estudiantes». La API junta los datos (`GET me/perfil`); aquí se decide qué dice cada tarjeta.
 */

const perfil = (cambios: Partial<PerfilUnico> = {}): PerfilUnico => ({
  persona: { id: 9, nombre: "Joan Sánchez", puesto: "Instalador", avatarUrl: null },
  campo: true,
  actividades: {
    abiertas: 3,
    vencidas: 1,
    enCurso: { id: 1, folio: "AN-001", titulo: "Instalar cámaras", estatus: "En Proceso", entrega: null, vencida: false, lugar: "Proyecto IPADE" },
    proximas: [{ id: 2, folio: "AN-002", titulo: "Tirar cable", estatus: "Asignada", entrega: "2026-12-15T23:00:00.000Z", vencida: true, lugar: "Operativo" }],
  },
  viaticos: { porComprobar: 750.5, porComprobarCuantos: 2, enTramite: 1 },
  vehiculo: { nombre: "Nissan NP300", placas: "TXY-12-34", estado: "EN_USO", hasta: "2026-12-17T18:00:00.000Z" },
  herramienta: {
    enMiPoder: 2,
    vencidas: 1,
    piezas: [
      { id: 30, nombre: "Rotomartillo", devolverEl: "2026-12-15T18:00:00.000Z", vencida: true },
      { id: 31, nombre: "Escalera", devolverEl: "2026-12-20T18:00:00.000Z", vencida: false },
    ],
  },
  kit: { piezas: 2, nombres: ["Pinzas de corte", "Multímetro"], proximaInspeccion: "2026-12-10T12:00:00.000Z", inspeccionVencida: true },
  rendimiento: { desde: "2026-12-14", hasta: "2026-12-20", nivel: "EN_TIEMPO", indice: 96, medidas: 6, noCumplidas: 1 },
  sinLeer: [],
  ...cambios,
});

const tarjeta = (p: PerfilUnico, clave: string) => tarjetasDelPerfil(p).find((t) => t.clave === clave)!;

describe("tarjetasDelPerfil", () => {
  it("son seis, siempre en el mismo orden, y cada una abre su módulo", () => {
    expect(tarjetasDelPerfil(perfil()).map((t) => [t.clave, t.titulo, t.href])).toEqual([
      ["actividades", "Actividades", "/erp/mis-actividades"],
      ["viaticos", "Viáticos", "/erp/finance/viatics"],
      ["vehiculo", "Vehículo", "/erp/vehiculos"],
      ["herramienta", "Herramienta", "/erp/almacen/herramientas"],
      ["kit", "Kit", "/erp/almacen/herramientas"],
      ["rendimiento", "Rendimiento", "/erp/desempeno"],
    ]);
  });

  it("de otra persona, Actividades abre SU tablero, no las actividades de quien mira", () => {
    const tarjetas = tarjetasDelPerfil(perfil(), { deOtro: true });
    expect(tarjetas.find((t) => t.clave === "actividades")!.href).toBe("/erp/pizarra/9");
    // Lo demás sigue abriendo el módulo donde su jefe lo resuelve.
    expect(tarjetas.find((t) => t.clave === "viaticos")!.href).toBe("/erp/finance/viatics");
  });

  it("actividades: cuántas abiertas, la que corre y el aviso de las vencidas", () => {
    expect(tarjeta(perfil(), "actividades")).toMatchObject({
      valor: "3",
      detalle: "En curso: Instalar cámaras · Proyecto IPADE",
      aviso: "1 vencida",
      tono: "danger",
    });
  });

  it("actividades: sin ninguna corriendo dice cuál sigue; sin abiertas, lo dice", () => {
    const sinCorrer = perfil({ actividades: { abiertas: 1, vencidas: 0, enCurso: null, proximas: [{ id: 2, folio: "AN-002", titulo: "Tirar cable", estatus: "Asignada", entrega: null, vencida: false, lugar: "Operativo" }] } });
    expect(tarjeta(sinCorrer, "actividades")).toMatchObject({ valor: "1", detalle: "Sigue: Tirar cable · Operativo", aviso: null, tono: "default" });
    const libre = perfil({ actividades: { abiertas: 0, vencidas: 0, enCurso: null, proximas: [] } });
    expect(tarjeta(libre, "actividades")).toMatchObject({ valor: "0", detalle: "Sin actividades abiertas" });
  });

  it("viáticos: lo que falta comprobar en pesos, con cuántos y lo que sigue en trámite", () => {
    const t = tarjeta(perfil(), "viaticos");
    expect(t.valor).toMatch(/750\.50/);
    expect(t).toMatchObject({ detalle: "2 por comprobar · 1 en trámite", tono: "warning" });
    expect(tarjeta(perfil({ viaticos: { porComprobar: 0, porComprobarCuantos: 0, enTramite: 0 } }), "viaticos")).toMatchObject({
      detalle: "Nada por comprobar",
      tono: "default",
    });
    const pedido = tarjeta(perfil({ viaticos: { porComprobar: 0, porComprobarCuantos: 0, enTramite: 1, enTramiteMonto: 350 } }), "viaticos");
    expect(pedido.valor).toMatch(/350\.00/);
    expect(pedido).toMatchObject({ detalle: "1 en trámite", tono: "default" });
  });

  it("vehículo: cuál trae, sus placas y hasta cuándo; o que no trae", () => {
    expect(tarjeta(perfil(), "vehiculo")).toMatchObject({ valor: "Nissan NP300", detalle: "TXY-12-34 · En uso hasta el 17 dic" });
    expect(tarjeta(perfil({ vehiculo: { nombre: "Versa", placas: null, estado: "POR_RECOGER", hasta: null } }), "vehiculo").detalle).toBe("Aprobado, por recoger");
    expect(tarjeta(perfil({ vehiculo: { nombre: "Versa", placas: null, estado: "POR_RECOGER", hasta: null, porAutorizar: true } }), "vehiculo").detalle).toBe("Pedido, espera autorización");
    expect(tarjeta(perfil({ vehiculo: { nombre: "Hilux", placas: "ABC-1", estado: "ASIGNADO", hasta: null } }), "vehiculo").detalle).toBe("ABC-1 · Asignado a su nombre");
    expect(tarjeta(perfil({ vehiculo: null }), "vehiculo")).toMatchObject({ valor: "Ninguno", detalle: "Sin vehículo a su nombre" });
  });

  it("herramienta: lo que ya debía devolver va en rojo; si no, cuál devuelve primero", () => {
    expect(tarjeta(perfil(), "herramienta")).toMatchObject({ valor: "2", detalle: "Devolver ya: Rotomartillo", aviso: "1 vencida", tono: "danger" });
    const alDia = perfil({ herramienta: { enMiPoder: 1, vencidas: 0, piezas: [{ id: 31, nombre: "Escalera", devolverEl: "2026-12-20T18:00:00.000Z", vencida: false }] } });
    expect(tarjeta(alDia, "herramienta")).toMatchObject({ valor: "1", detalle: "Escalera, se devuelve el 20 dic", tono: "default" });
    expect(tarjeta(perfil({ herramienta: { enMiPoder: 0, vencidas: 0, piezas: [] } }), "herramienta").detalle).toBe("Sin herramienta prestada");
  });

  it("kit: cuántas piezas y si ya le toca inspección", () => {
    expect(tarjeta(perfil(), "kit")).toMatchObject({ valor: "2 piezas", detalle: "Inspección pendiente desde el 10 dic", tono: "warning" });
    const alDia = perfil({ kit: { piezas: 1, nombres: ["Multímetro"], proximaInspeccion: "2027-01-10T12:00:00.000Z", inspeccionVencida: false } });
    expect(tarjeta(alDia, "kit")).toMatchObject({ valor: "1 pieza", detalle: "Multímetro · inspección el 10 ene", tono: "default" });
    expect(tarjeta(perfil({ kit: null }), "kit")).toMatchObject({ valor: "Sin kit", detalle: "No tiene kit asignado" });
  });

  it("rendimiento: su nivel de la semana con cuántas se midieron", () => {
    expect(tarjeta(perfil(), "rendimiento")).toMatchObject({ valor: "En tiempo", detalle: "6 medidas esta semana · 1 no cumplida", tono: "default" });
    const bajo = perfil({ rendimiento: { desde: "2026-12-14", hasta: "2026-12-20", nivel: "BAJO", indice: 60, medidas: 4, noCumplidas: 0 } });
    expect(tarjeta(bajo, "rendimiento")).toMatchObject({ valor: "Bajo", detalle: "4 medidas esta semana", tono: "warning" });
    const sinMedir = perfil({ rendimiento: { desde: "2026-12-14", hasta: "2026-12-20", nivel: null, indice: null, medidas: 0, noCumplidas: 0 } });
    expect(tarjeta(sinMedir, "rendimiento")).toMatchObject({ valor: "Sin medir", detalle: "Aún no hay actividades medidas esta semana" });
  });

  it("lo que no se pudo leer lo dice, sin inventar un cero", () => {
    const p = perfil({ viaticos: null, vehiculo: null, sinLeer: ["viaticos", "vehiculo"] });
    expect(tarjeta(p, "viaticos")).toMatchObject({ valor: "—", detalle: "No se pudo leer", sinLeer: true, tono: "default" });
    expect(tarjeta(p, "vehiculo")).toMatchObject({ valor: "—", detalle: "No se pudo leer", sinLeer: true });
    expect(tarjeta(p, "actividades").sinLeer).toBe(false);
  });
});
