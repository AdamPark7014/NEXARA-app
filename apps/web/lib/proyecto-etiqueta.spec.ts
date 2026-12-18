import { describe, expect, it } from "vitest";
import { etiquetaProyecto, proyectosPorCliente } from "./proyecto-etiqueta";

// Los proyectos vivos de producción del 18-12-2026 que Adam no distinguía en el selector.
const ibero = { id: 5, title: "Gestión de vigilancia", client: { id: 44, name: "IBERO PUEBLA" } };
const bodega = { id: 3, title: "Instalacion de CCTV Bodega VDM Cuatitlan", client: { id: 74, name: "Bodega Cuautitlán" } };
const vdm = { id: 18, title: "Centralizacion VDM", client: { id: 69, name: "Bodegas VDM" } };
const biblio = { id: 21, title: "Biblioteca Tlaxcala", client: { id: 58, name: "Biblioteca Tlaxcala" } };

describe("etiquetaProyecto", () => {
  it("pone el cliente al lado del título", () => {
    expect(etiquetaProyecto(ibero)).toBe("Gestión de vigilancia · IBERO PUEBLA");
    expect(etiquetaProyecto(bodega)).toBe("Instalacion de CCTV Bodega VDM Cuatitlan · Bodega Cuautitlán");
  });

  it("no repite el cliente si el título ya lo trae", () => {
    expect(etiquetaProyecto(biblio)).toBe("Biblioteca Tlaxcala");
  });

  it("lee también las opciones del asistente (nombre y clienteNombre) y aguanta la API vieja", () => {
    expect(etiquetaProyecto({ id: 1, nombre: "Suministro de Consumibles", clientId: 41, clienteNombre: "IPADE" })).toBe(
      "Suministro de Consumibles · IPADE",
    );
    expect(etiquetaProyecto({ id: 1, nombre: "Suministro de Consumibles", clientId: 41 })).toBe("Suministro de Consumibles");
  });
});

describe("proyectosPorCliente", () => {
  it("con el cliente de otro proyecto elegido, Bodega Cuautitlán sigue a la mano en «otros»", () => {
    const { delCliente, otros } = proyectosPorCliente([vdm, bodega, ibero], 69);
    expect(delCliente.map((p) => p.id)).toEqual([18]);
    expect(otros.map((p) => p.id)).toEqual([5, 3]);
  });

  it("sin cliente van todos juntos, ordenados", () => {
    const { delCliente, otros } = proyectosPorCliente([vdm, bodega, ibero], null);
    expect(otros).toEqual([]);
    expect(delCliente.map((p) => p.id)).toEqual([18, 5, 3]);
  });
});
