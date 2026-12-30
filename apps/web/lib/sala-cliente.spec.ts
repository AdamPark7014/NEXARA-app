import { describe, expect, it } from "vitest";
import { carrilDeDestino, carrilInicial, colorDeCarril, destinoDelBoton, elegidoTrasEnviar, esSalaConCarriles, esSalaDeCliente, mensajesDelCarril, type Carril } from "./sala-cliente";

const c = (id: number, clave: string): Carril => ({ id, tipo: "carril", clave, nombre: clave, externa: clave === "cliente", miembros: 2 });

describe("sala del cliente", () => {
  it("reconoce la sala por su slug", () => {
    expect(esSalaDeCliente("servicio-7")).toBe(true);
    expect(esSalaDeCliente("general")).toBe(false);
    expect(esSalaDeCliente(null)).toBe(false);
    expect(esSalaDeCliente("proyecto-7")).toBe(false);
    expect(esSalaConCarriles("proyecto-7")).toBe(true);
    expect(esSalaConCarriles("proyecto-")).toBe(false);
  });
  it("en «Todo» no hay destino por omisión: nunca cae solo en el del cliente", () => {
    const todos = [c(4, "cliente"), c(5, "campo"), c(6, "administracion")];
    expect(carrilDeDestino(todos, null, null)).toBeNull();
    expect(carrilDeDestino([...todos].reverse(), null, null)).toBeNull();
    expect(carrilDeDestino(todos, 99, null)).toBeNull();
    expect(carrilDeDestino([], null, null)).toBeNull();
    expect(carrilDeDestino(todos, null, 5)?.id).toBe(5);
    expect(carrilDeDestino(todos, 4, null)?.id).toBe(4);
    expect(carrilDeDestino(todos, 5, 4)?.id).toBe(5);
    expect(carrilDeDestino([c(5, "campo")], null, null)?.id).toBe(5);
  });
  it("al cliente se elige en cada mensaje; al equipo se queda", () => {
    expect(elegidoTrasEnviar(c(4, "cliente"))).toBeNull();
    expect(elegidoTrasEnviar(c(5, "campo"))).toBe(5);
    expect(destinoDelBoton(c(4, "cliente"))).toBe("Al cliente");
    expect(destinoDelBoton(c(5, "campo"))).toBe("Al equipo");
    expect(destinoDelBoton(null)).toBeNull();
  });
  it("abre en «Todo», o en su único carril, y colorea por grupo", () => {
    expect(carrilInicial([c(5, "campo"), c(4, "cliente")])).toBeNull();
    expect(carrilInicial([c(5, "campo")])).toBe(5);
    expect(carrilInicial([])).toBeNull();
    expect(colorDeCarril("sucursal:19")).toBe("#fbc223");
  });
  it("filtra por carril y con Todo deja todo", () => {
    const l = [{ id: 1, audienciaId: 4 }, { id: 2, audienciaId: 5 }, { id: 3, audienciaId: null }];
    expect(mensajesDelCarril(l, 4).map((m) => m.id)).toEqual([1]);
    expect(mensajesDelCarril(l, null)).toHaveLength(3);
  });
});
