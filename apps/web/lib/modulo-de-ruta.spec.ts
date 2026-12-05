import { describe, expect, it } from "vitest";
import { moduloDeRuta, tintaDeRuta } from "./modulo-de-ruta";

describe("módulo dueño de una ruta", () => {
  it("la pantalla del módulo y lo que cuelga de ella llevan la tinta de su módulo", () => {
    expect(tintaDeRuta("/erp/clientes")).toBe("clientes");
    expect(tintaDeRuta("/erp/clientes/12")).toBe("clientes");
    expect(tintaDeRuta("/erp/proyectos")).toBe("proyectos");
    expect(tintaDeRuta("/erp/pizarra")).toBe("actividades");
    expect(tintaDeRuta("/erp/asistencias")).toBe("asistencia");
    expect(tintaDeRuta("/erp/finance/viatics")).toBe("viaticos");
    expect(tintaDeRuta("/erp/finance/expenses")).toBe("gastos");
  });

  it("gana la opción más específica, igual que el menú", () => {
    expect(moduloDeRuta("/erp/asistencias/indicadores")).toBe("kpis-equipo");
    expect(tintaDeRuta("/erp/asistencias/indicadores")).toBe("desempeno");
  });

  it("ignora la cadena de consulta y la diagonal final", () => {
    expect(tintaDeRuta("/erp/clientes/?sector=comercial")).toBe("clientes");
  });

  it("una ruta que no es de ningún módulo no inventa tinta", () => {
    expect(moduloDeRuta("/login")).toBeNull();
    expect(tintaDeRuta("/erp")).toBeNull();
    expect(tintaDeRuta(null)).toBeNull();
    expect(tintaDeRuta("/erp/clientesx")).toBeNull();
  });
});
