import { describe, expect, it } from "vitest";
import { conAccesosPropios, cuadrosDelPuesto, resumenDeAccesos } from "./usuarios-accesos";

describe("resumenDeAccesos", () => {
  it("dice cuántos accesos propios trae encima de su puesto", () => {
    expect(resumenDeAccesos(["precios.ver"])).toBe("1 acceso propio");
    expect(resumenDeAccesos(["precios.ver", "ventas.vender"])).toBe("2 accesos propios");
  });

  it("sin accesos propios ve solo lo de su puesto", () => {
    expect(resumenDeAccesos([])).toBe("Solo los de su puesto");
    expect(resumenDeAccesos(null)).toBe("Solo los de su puesto");
    expect(resumenDeAccesos(undefined)).toBe("Solo los de su puesto");
  });

  it("no cuenta claves que ya no existen", () => {
    expect(resumenDeAccesos(["precios.ver", "algo.viejo"])).toBe("1 acceso propio");
  });
});

describe("conAccesosPropios", () => {
  it("se queda con quien tiene al menos un acceso propio válido", () => {
    const lista = [
      { id: 1, accesos: ["precios.ver"] },
      { id: 2, accesos: [] },
      { id: 3 },
      { id: 4, accesos: ["algo.viejo"] },
    ];
    expect(conAccesosPropios(lista).map((u) => u.id)).toEqual([1]);
  });
});

describe("cuadrosDelPuesto", () => {
  it("traduce los módulos del puesto a sus nombres, con las tres vertientes primero", () => {
    const cuadros = cuadrosDelPuesto(["chat", "erp-operativo", "erp-proyectos"]);
    expect(cuadros.map((c) => c.id)).toEqual(["erp-proyectos", "erp-operativo", "chat"]);
    expect(cuadros[0].label).toBe("Proyectos");
  });

  it("no repite un nombre aunque dos módulos se llamen igual", () => {
    const cuadros = cuadrosDelPuesto(["erp-proyectos", "erp-clients", "crm-clients", "chat"]);
    expect(cuadros.filter((c) => c.label === "Clientes")).toHaveLength(1);
  });

  it("deja fuera los módulos ocultos del menú", () => {
    expect(cuadrosDelPuesto(["activities-daily", "chat"]).map((c) => c.id)).toEqual(["chat"]);
  });

  it("ignora ids que no son módulos y no repite", () => {
    const cuadros = cuadrosDelPuesto(["chat", "chat", "no-existe"]);
    expect(cuadros.map((c) => c.id)).toEqual(["chat"]);
  });
});
