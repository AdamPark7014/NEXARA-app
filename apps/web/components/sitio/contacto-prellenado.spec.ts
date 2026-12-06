import { describe, expect, it } from "vitest";
import { mensajePrellenado } from "./contacto-prellenado";

describe("Mensaje con que nace el formulario de Contacto", () => {
  it("sin parámetros (o con parámetros que no conoce) el mensaje nace vacío", () => {
    expect(mensajePrellenado({})).toBe("");
    expect(mensajePrellenado({ utm_source: "google", servicio: "otra-cosa", city: "atlantida", industry: "" })).toBe("");
  });

  it("desde un bloque de Servicios nombra el servicio", () => {
    expect(mensajePrellenado({ servicio: "cctv" })).toBe("Hola, NEXARA:\nMe interesa cotizar videovigilancia.\n\nSitio y contexto:\n");
    expect(mensajePrellenado({ servicio: "software" })).toContain("cotizar una plataforma a la medida.");
  });

  it("desde una página de industria habla de esa operación", () => {
    expect(mensajePrellenado({ industry: "retail" })).toContain("Me interesa cotizar un proyecto para mi operación de retail y puntos de venta.");
    // Hospitalidad y educación no tienen página de aterrizaje propia: el nombre sale del menú del sitio.
    expect(mensajePrellenado({ industry: "hospitalidad" })).toContain("para mi operación de hospitalidad.");
    expect(mensajePrellenado({ industry: "educacion" })).toContain("para mi operación de educación.");
  });

  it("junta servicio, industria y ciudad en una sola frase", () => {
    expect(mensajePrellenado({ servicio: "redes", industry: "manufactura", city: "puebla" })).toBe(
      "Hola, NEXARA:\nMe interesa cotizar redes y Wi‑Fi para manufactura en Puebla.\n\nSitio y contexto:\n",
    );
    expect(mensajePrellenado({ service: "camaras-cctv", city: "puebla" })).toContain("cotizar Cámaras CCTV e IP en Puebla.");
  });

  it("`?servicio=` gana sobre `?service=`, y de un parámetro repetido cuenta el primero", () => {
    expect(mensajePrellenado({ servicio: "soporte", service: "camaras-cctv" })).toContain("cotizar soporte TI.");
    expect(mensajePrellenado({ servicio: ["computo", "cctv"] })).toContain("cotizar infraestructura y cómputo.");
  });

  it("un valor con nombre de propiedad interna no se cuela en el mensaje", () => {
    for (const raro of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(mensajePrellenado({ servicio: raro })).toBe("");
      expect(mensajePrellenado({ service: raro, city: raro, industry: raro })).toBe("");
    }
  });
});
