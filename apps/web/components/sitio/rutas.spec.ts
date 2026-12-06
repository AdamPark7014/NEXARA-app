import { describe, expect, it } from "vitest";
import { contactoDesde } from "./rutas";

describe("«Cotizar» de la barra: lleva a Contacto con el contexto de la página", () => {
  it("en las páginas generales va a Contacto sin más", () => {
    for (const camino of ["/", "/servicios", "/proyectos", "/nosotros", "/blog/una-nota", "/contacto", "/cobertura", "/soluciones", "", null, undefined]) {
      expect(contactoDesde(camino)).toBe("/contacto");
    }
  });

  it("en cobertura lleva la ciudad, y el servicio si la página es de uno", () => {
    expect(contactoDesde("/cobertura/puebla")).toBe("/contacto?city=puebla");
    expect(contactoDesde("/cobertura/puebla/camaras-cctv")).toBe("/contacto?city=puebla&service=camaras-cctv");
    expect(contactoDesde("/cobertura/puebla/")).toBe("/contacto?city=puebla");
  });

  it("en soluciones lleva la industria, y el servicio si la página es de uno", () => {
    expect(contactoDesde("/soluciones/retail")).toBe("/contacto?industry=retail");
    expect(contactoDesde("/soluciones/retail/redes-y-conectividad")).toBe("/contacto?industry=retail&service=redes-y-conectividad");
  });

  it("un tramo que no parece un nombre de página no pasa a la dirección", () => {
    expect(contactoDesde("/soluciones/a%20b")).toBe("/contacto");
    expect(contactoDesde("/cobertura/puebla/x&y=1")).toBe("/contacto?city=puebla");
    expect(contactoDesde("/cobertura/Puebla?x=1")).toBe("/contacto");
  });
});
