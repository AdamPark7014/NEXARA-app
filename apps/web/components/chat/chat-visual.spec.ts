import { describe, expect, it } from "vitest";
import {
  agruparConversaciones,
  claveDia,
  esNotaDeVoz,
  etiquetaDia,
  horaDeFila,
  horaMensaje,
  indiceAutor,
  inicialesDe,
  glifoDeCanal,
  inicialesDeCanal,
  ondaDeAdorno,
  relojDuracion,
  tintaDeCanal,
  tinteDeAvatar,
  vistaPreviaDeFila,
} from "./chat-visual";
import type { Channel } from "./types";

const c = (id: number, name: string, extra: Partial<Channel> = {}): Channel => ({
  id,
  kind: "PUBLIC",
  slug: name,
  name,
  memberCount: 3,
  ...extra,
});

describe("chat-visual · caras", () => {
  it("el tinte de una persona es estable y no depende de mayúsculas", () => {
    expect(tinteDeAvatar("Diego Ramírez")).toEqual(tinteDeAvatar("  diego ramírez "));
    expect(tinteDeAvatar("Diego Ramírez").fondo).toMatch(/^#/);
  });

  it("iniciales de personas y de canales", () => {
    expect(inicialesDe("Diego Ramírez Soto")).toBe("DR");
    expect(inicialesDe("Mariana")).toBe("MA");
    expect(inicialesDe("   ")).toBe("?");
    expect(inicialesDeCanal("clinica-santa-elena")).toBe("CS");
    expect(inicialesDeCanal("operaciones")).toBe("OP");
    expect(inicialesDeCanal("#anuncios")).toBe("AN");
  });

  it("el dibujo sale del tipo de canal, igual que en las apps", () => {
    const clave = (nombre: string, extra: Partial<Channel> = {}) => glifoDeCanal(c(1, nombre, { slug: null, ...extra }))?.clave ?? null;
    expect(clave("operaciones")).toBe("erp-herramientas");
    expect(clave("Instalación Sur")).toBe("erp-herramientas");
    expect(clave("#General")).toBe("chat");
    expect(clave("Anuncios generales")).toBe("reuniones");
    expect(clave("dirección", { kind: "PRIVATE" })).toBe("approvals");
    expect(clave("operaciones", { kind: "PRIVATE" })).toBe("erp-herramientas");
    expect(clave("Ventas")).toBeNull();
    expect(clave("Operaciones", { kind: "DIRECT" })).toBeNull();
  });

  it("los canales fijos tienen su tinta y el resto cae en una de módulo, siempre la misma", () => {
    expect(tintaDeCanal({ id: 1, slug: "general", name: "general" })).toBe("inicio");
    const a = tintaDeCanal({ id: 5, slug: "obra-norte", name: "obra-norte" });
    expect(tintaDeCanal({ id: 99, slug: "obra-norte", name: "obra-norte" })).toBe(a);
    expect(a).not.toBe("control");
  });

  it("el color del autor siempre cae entre las seis tintas", () => {
    for (const id of [0, 1, 5, 6, 77, -3]) {
      const i = indiceAutor(id);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(6);
    }
  });
});

describe("chat-visual · adjuntos y vista previa", () => {
  it("reconoce notas de voz por nombre o extensión y no confunde imágenes", () => {
    expect(esNotaDeVoz("nota-de-voz-1733.m4a")).toBe(true);
    expect(esNotaDeVoz("grabacion.OGG")).toBe(true);
    expect(esNotaDeVoz("foto.jpg")).toBe(false);
    expect(esNotaDeVoz(null)).toBe(false);
  });

  it("la fila lee «Nota de voz», «Foto» o el nombre del archivo, no el nombre crudo", () => {
    expect(vistaPreviaDeFila("Archivo: nota-de-voz-1733.m4a")).toEqual({ tipo: "voz", texto: "Nota de voz" });
    expect(vistaPreviaDeFila("Archivo: rack.jpg")).toEqual({ tipo: "foto", texto: "Foto" });
    expect(vistaPreviaDeFila("Archivo: cotizacion.pdf")).toEqual({ tipo: "archivo", texto: "cotizacion.pdf" });
    expect(vistaPreviaDeFila("Ya quedó el tablero")).toEqual({ tipo: "texto", texto: "Ya quedó el tablero" });
    expect(vistaPreviaDeFila("  ")).toBeNull();
  });

  it("el reloj y la onda de la nota", () => {
    expect(relojDuracion(23)).toBe("0:23");
    expect(relojDuracion(65.9)).toBe("1:05");
    expect(relojDuracion(Number.NaN)).toBe("0:00");
    const onda = ondaDeAdorno("m-1");
    expect(onda).toHaveLength(28);
    expect(onda).toEqual(ondaDeAdorno("m-1"));
    expect(Math.min(...onda)).toBeGreaterThanOrEqual(0.25);
    expect(Math.max(...onda)).toBeLessThanOrEqual(1);
  });
});

describe("chat-visual · lista", () => {
  const hoy = new Date("2026-12-04T20:00:00.000Z");
  const lista = [
    c(1, "general", { lastMessageAt: "2026-12-04T15:00:00.000Z", lastMessagePreview: "Buenos días" }),
    c(2, "operaciones", { unreadCount: 2, lastMessageAt: "2026-12-04T16:00:00.000Z" }),
    c(3, "ventas", { lastMessageAt: "2026-12-03T10:00:00.000Z" }),
    c(4, "Ana", { kind: "DIRECT", slug: null, unreadCount: 1, lastMessageAt: "2026-12-04T13:00:00.000Z" }),
    c(5, "vacio"),
  ];

  it("ordena por actividad, fija arriba y cuenta cada ficha", () => {
    const g = agruparConversaciones(lista, { filtro: "todos", consulta: "", fijadosIds: [3], ahora: hoy });
    expect(g.fijados.map((x) => x.id)).toEqual([3]);
    expect(g.recientes.map((x) => x.id)).toEqual([2, 1, 4]);
    expect(g.anteriores.map((x) => x.id)).toEqual([5]);
    expect(g.conteos).toEqual({ todos: 5, noleidos: 2, directos: 1, canales: 4 });
  });

  it("supervisión y canales de procesos van aparte; lo que no se usa pasa a Anteriores", () => {
    const mixta = [
      c(10, "Luis", { kind: "DIRECT", slug: null, lastMessageAt: "2026-12-04T10:00:00.000Z" }),
      c(11, "Liz · Javier", { kind: "DIRECT", slug: null, supervised: true, lastMessageAt: "2026-12-04T11:00:00.000Z" }),
      c(12, "Supervisión de Actividades", { lastMessageAt: "2026-11-19T10:00:00.000Z" }),
      c(13, "Tere", { kind: "DIRECT", slug: null, lastMessageAt: "2026-10-01T10:00:00.000Z" }),
      c(14, "Getzy", { kind: "DIRECT", slug: null, unreadCount: 1, lastMessageAt: "2026-10-01T10:00:00.000Z" }),
    ];
    const g = agruparConversaciones(mixta, { filtro: "todos", consulta: "", fijadosIds: [], ahora: hoy });
    expect(g.recientes.map((x) => x.id)).toEqual([10, 14]);
    expect(g.supervision.map((x) => x.id)).toEqual([11, 12]);
    expect(g.anteriores.map((x) => x.id)).toEqual([13]);
  });

  it("los prospectos del sitio van en «Clientes», arriba de las salas, aunque la sala se haya movido después", () => {
    const mixta = [
      c(20, "Prospectos", { slug: "mesa-clientes", kind: "PRIVATE", lastMessageAt: "2026-10-01T10:00:00.000Z" }),
      c(21, "Corporativo Atlas", { slug: "servicio-7", kind: "PRIVATE", lastMessageAt: "2026-12-04T12:00:00.000Z" }),
      c(22, "general", { lastMessageAt: "2026-12-04T15:00:00.000Z" }),
    ];
    const g = agruparConversaciones(mixta, { filtro: "todos", consulta: "", fijadosIds: [], ahora: hoy });
    expect(g.clientes.map((x) => x.id)).toEqual([20, 21]);
    expect(g.recientes.map((x) => x.id)).toEqual([22]);
    expect(g.anteriores).toEqual([]);
  });

  it("las salas de proyecto van en «Proyectos», no en lo reciente", () => {
    const mixta = [
      c(30, "CCTV Planta Norte", { slug: "proyecto-4", kind: "PRIVATE", lastMessageAt: "2026-12-04T12:00:00.000Z" }),
      c(31, "general", { lastMessageAt: "2026-12-04T15:00:00.000Z" }),
    ];
    const g = agruparConversaciones(mixta, { filtro: "todos", consulta: "", fijadosIds: [], ahora: hoy });
    expect(g.proyectos.map((x) => x.id)).toEqual([30]);
    expect(g.recientes.map((x) => x.id)).toEqual([31]);
    expect(g.clientes).toEqual([]);
  });

  it("la ficha filtra y la búsqueda mira nombre y vista previa", () => {
    expect(agruparConversaciones(lista, { filtro: "noleidos", consulta: "", fijadosIds: [], ahora: hoy }).recientes.map((x) => x.id)).toEqual([2, 4]);
    expect(agruparConversaciones(lista, { filtro: "directos", consulta: "", fijadosIds: [], ahora: hoy }).recientes.map((x) => x.id)).toEqual([4]);
    expect(agruparConversaciones(lista, { filtro: "todos", consulta: "buenos", fijadosIds: [], ahora: hoy }).recientes.map((x) => x.id)).toEqual([1]);
  });

  it("la hora de la fila: hora hoy, «Ayer», día de la semana y fecha", () => {
    expect(horaDeFila("2026-12-04T15:38:00.000Z", hoy)).toBe("09:38");
    expect(horaDeFila("2026-12-03T18:00:00.000Z", hoy)).toBe("Ayer");
    expect(horaDeFila("2026-12-01T18:00:00.000Z", hoy)).toBe("Mar");
    expect(horaDeFila("2026-11-20T18:00:00.000Z", hoy)).toMatch(/20 nov/);
    expect(horaDeFila(null, hoy)).toBe("");
  });
});

describe("chat-visual · mensajes", () => {
  it("separador de día y clave de día en hora de México", () => {
    const hoy = new Date("2026-12-04T20:00:00.000Z");
    expect(etiquetaDia("2026-12-04T15:00:00.000Z", hoy)).toBe("Hoy");
    expect(etiquetaDia("2026-12-03T15:00:00.000Z", hoy)).toBe("Ayer");
    expect(etiquetaDia("2026-11-27T15:00:00.000Z", hoy)).toMatch(/^Viernes 27 de noviembre$/);
    // 05:30 UTC del 5 sigue siendo el 4 en México (UTC-6).
    expect(claveDia("2026-12-05T05:30:00.000Z")).toBe("2026-12-04");
    expect(horaMensaje("2026-12-04T15:12:00.000Z")).toBe("09:12");
  });
});
