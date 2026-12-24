import { describe, expect, it } from "vitest";
import { cuerpoDePedido, faltaEnPedido, formPedidoVacio } from "./pedidos-compra-api";
// La API es quien valida de verdad: lo que arma la web tiene que pasarle.
import { leerPedido } from "../../api/src/procurement/pedido-compra";

const lleno = { ...formPedidoVacio(), para: " Cámaras IPADE ", renglones: [{ clave: 1, material: " Bobina UTP ", cantidad: "2,5" }, { clave: 2, material: "", cantidad: "1" }] };

describe("pedir compra", () => {
  it("dice qué falta en palabras", () => {
    expect(faltaEnPedido(formPedidoVacio())).toMatch(/para qué/);
    expect(faltaEnPedido({ ...formPedidoVacio(), para: "Cable" })).toMatch(/al menos un material/);
    expect(faltaEnPedido({ ...lleno, renglones: [{ clave: 1, material: "Cable", cantidad: "0" }] })).toBe("Revisa la cantidad de «Cable»");
    expect(faltaEnPedido(lleno)).toBeNull();
  });

  it("los renglones en blanco no viajan, y la API acepta lo que arma", () => {
    const cuerpo = cuerpoDePedido({ ...lleno, urgente: true, paraCuando: "2099-01-05" });
    expect(cuerpo.items).toEqual([{ description: "Bobina UTP", quantity: 2.5 }]);
    expect(leerPedido(cuerpo)).toMatchObject({ title: "Cámaras IPADE", priority: "URGENTE", requiredDate: "2099-01-05" });
  });
});
