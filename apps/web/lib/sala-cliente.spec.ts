import { describe, expect, it } from "vitest";
import { carrilInicial, colorDeCarril, esSalaConCarriles, esSalaDeCliente, mensajesDelCarril, type Carril } from "./sala-cliente";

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
  it("abre en Cliente directo y colorea por grupo", () => {
    expect(carrilInicial([c(5, "campo"), c(4, "cliente")])).toBe(4);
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
