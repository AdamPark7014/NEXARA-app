import { describe, expect, it } from "vitest";

import { casaDeLaFicha, leerSituaciones, situacionDe } from "./clientes-de-proyecto";

/**
 * Clientes de proyecto actuales y anteriores (puntos 2.3 y 2.7). La regla la calcula la API
 * (`cliente-de-proyecto-situacion.ts`); aquí solo se lee con cuidado y se decide qué pintar si no llegó.
 */

describe("leerSituaciones", () => {
  it("indexa por el id del padrón lo que manda la API", () => {
    const mapa = leerSituaciones([
      { salesClientId: 20, serviceClientId: 11, grupo: "ACTUAL", motivo: null, texto: null },
      { salesClientId: 21, serviceClientId: null, grupo: "ANTERIOR", motivo: "COTIZACION_RECHAZADA", texto: "Su cotización no se aprobó" },
    ]);
    expect(mapa.get(20)).toEqual({ grupo: "ACTUAL", motivo: null, texto: null });
    expect(mapa.get(21)).toEqual({ grupo: "ANTERIOR", motivo: "COTIZACION_RECHAZADA", texto: "Su cotización no se aprobó" });
  });

  it("lee también a los programados, con el día en que arranca su proyecto (Adam, 16-12-2026)", () => {
    const mapa = leerSituaciones([
      { salesClientId: 30, serviceClientId: 13, grupo: "PROGRAMADO", motivo: null, texto: "Su proyecto arranca el 5 ene 2027" },
    ]);
    expect(mapa.get(30)).toEqual({ grupo: "PROGRAMADO", motivo: null, texto: "Su proyecto arranca el 5 ene 2027" });
  });

  it("ignora lo que no es una situación (otra respuesta, renglones rotos)", () => {
    expect(leerSituaciones(null).size).toBe(0);
    expect(leerSituaciones({ message: "sin acceso" }).size).toBe(0);
    expect(leerSituaciones([{ id: 1, title: "Un proyecto" }, { salesClientId: "x", grupo: "ANTERIOR" }, { salesClientId: 3, grupo: "OTRO" }]).size).toBe(0);
  });
});

describe("situacionDe", () => {
  const mapa = leerSituaciones([
    { salesClientId: 21, serviceClientId: null, grupo: "ANTERIOR", motivo: "PROYECTOS_TERMINADOS", texto: "Su proyecto ya terminó" },
  ]);

  it("usa lo que dijo la API", () => {
    expect(situacionDe(mapa, { id: 21, status: "Activo" })).toEqual({ grupo: "ANTERIOR", motivo: "PROYECTOS_TERMINADOS", texto: "Su proyecto ya terminó" });
  });

  it("si la API no dijo nada de ese cliente, solo el inactivo del padrón va a anteriores", () => {
    expect(situacionDe(mapa, { id: 30, status: "Activo" })).toEqual({ grupo: "ACTUAL", motivo: null, texto: null });
    expect(situacionDe(mapa, { id: 31, status: "Inactivo" })).toEqual({ grupo: "ANTERIOR", motivo: "ARCHIVADO", texto: "Archivado" });
  });

  it("recién archivado en esta pantalla, el padrón manda sobre lo que se leyó antes", () => {
    const antes = leerSituaciones([{ salesClientId: 40, serviceClientId: 1, grupo: "ACTUAL", motivo: null, texto: null }]);
    expect(situacionDe(antes, { id: 40, status: "Inactivo" }).motivo).toBe("ARCHIVADO");
  });
});

describe("casaDeLaFicha", () => {
  it("dentro de Proyectos, la ficha regresa a los clientes de proyecto y habla de archivar", () => {
    const casa = casaDeLaFicha("/erp/proyectos/clientes/5");
    expect(casa.enProyectos).toBe(true);
    expect(casa.lista).toEqual({ href: "/erp/proyectos?vista=clientes", label: "Clientes de proyecto" });
    expect(casa.ficha(5)).toBe("/erp/proyectos/clientes/5");
  });

  it("en el padrón sigue siendo la ficha de Clientes", () => {
    const casa = casaDeLaFicha("/erp/clientes/5");
    expect(casa.enProyectos).toBe(false);
    expect(casa.lista).toEqual({ href: "/erp/clientes", label: "Clientes" });
    expect(casa.ficha(5)).toBe("/erp/clientes/5");
    expect(casaDeLaFicha(null).enProyectos).toBe(false);
  });
});
