import { describe, expect, it } from "vitest";
import { GEO_MONEY_LINKS } from "@/lib/seo/geo-cities";
import { INDUSTRY_LANDINGS, SERVICE_LANDINGS } from "@/lib/seo/programmatic-landings";
import { industriaEnFrase, lugar, pegarCortas, retoDe, RETO_INDUSTRIA, servicioEnFrase, servicioEnTarjeta, solucionEnTarjeta } from "./textos";

describe("textos de las páginas por combinación", () => {
  it("cada industria y servicio tiene su frase con artículo", () => {
    for (const i of INDUSTRY_LANDINGS) {
      expect(RETO_INDUSTRIA[i.slug], i.slug).toBeDefined();
      expect(industriaEnFrase(i)).toMatch(/^una? /);
    }
    for (const s of SERVICE_LANDINGS) expect(servicioEnFrase(s), s.slug).toMatch(/^(una?|el|la) /);
  });

  it("una página de cámaras no promete funciones de ERP, y la de ERP conserva las suyas", () => {
    const planta = INDUSTRY_LANDINGS.find((i) => i.slug === "manufactura")!;
    expect(retoDe(planta, "camaras-cctv").resultados.join(" ")).not.toMatch(/producción|órdenes/i);
    expect(retoDe(planta, "erp-industrial").resultados).toEqual(planta.outcomes);
  });

  it("la línea de tarjeta de cada servicio y solución es un vistazo, no un párrafo", () => {
    for (const sv of SERVICE_LANDINGS) {
      expect(servicioEnTarjeta(sv), sv.slug).not.toBe(sv.summary);
      expect(servicioEnTarjeta(sv).length, sv.slug).toBeLessThanOrEqual(56);
    }
    for (const l of GEO_MONEY_LINKS) expect(solucionEnTarjeta(l).length, `${l.industry}/${l.service}`).toBeLessThanOrEqual(56);
    expect(servicioEnTarjeta({ slug: "servicio-nuevo", summary: "Resumen de origen." })).toBe("Resumen de origen.");
  });

  it("no repite la ciudad cuando se llama igual que su estado", () => {
    expect(lugar({ name: "Puebla", region: "Puebla" })).toBe("Puebla");
    expect(lugar({ name: "Monterrey", region: "Nuevo León" })).toBe("Monterrey, Nuevo León");
  });
});

describe("pegarCortas: las palabras cortas no se quedan solas al final de un renglón", () => {
  it("pega conjunciones y preposiciones en minúscula a la palabra que sigue", () => {
    expect(pegarCortas("Cámaras CCTV e IP")).toBe("Cámaras CCTV e\u00A0IP");
    expect(pegarCortas("Redes y Wi‑Fi empresarial")).toBe("Redes y\u00A0Wi‑Fi empresarial");
    expect(pegarCortas("Equipo de cómputo")).toBe("Equipo de\u00A0cómputo");
    expect(pegarCortas("en Ciudad de México")).toBe("en\u00A0Ciudad de\u00A0México");
  });

  it("no toca las siglas ni los nombres sin palabras cortas", () => {
    expect(pegarCortas("Soporte TI para PyMEs")).toBe("Soporte TI para PyMEs");
    expect(pegarCortas("Infraestructura TI")).toBe("Infraestructura TI");
    expect(pegarCortas("Puebla")).toBe("Puebla");
  });

  it("deja intactos los nombres de todos los servicios salvo por el espacio duro", () => {
    for (const sv of SERVICE_LANDINGS) expect(pegarCortas(sv.name).replace(/\u00A0/g, " ")).toBe(sv.name);
  });
});
