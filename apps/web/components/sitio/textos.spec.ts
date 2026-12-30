import { describe, expect, it } from "vitest";
import { INDUSTRY_LANDINGS, SERVICE_LANDINGS } from "@/lib/seo/programmatic-landings";
import { industriaEnFrase, lugar, retoDe, RETO_INDUSTRIA, servicioEnFrase } from "./textos";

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

  it("no repite la ciudad cuando se llama igual que su estado", () => {
    expect(lugar({ name: "Puebla", region: "Puebla" })).toBe("Puebla");
    expect(lugar({ name: "Monterrey", region: "Nuevo León" })).toBe("Monterrey, Nuevo León");
  });
});
