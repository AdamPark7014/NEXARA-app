import { describe, expect, it } from "vitest";
import { NEXARA_SUCURSAL_CDMX, sucursalLista, sucursalSchema, sucursalTexto, type Sucursal } from "./brand";

const LLENA: Sucursal = {
  ...NEXARA_SUCURSAL_CDMX,
  calle: "Calle Ejemplo 1",
  colonia: "Colonia de prueba",
  codigoPostal: "00000",
  alcaldia: "Alcaldía de prueba",
  telefono: "+52 55 0000 0000",
};

describe("La sucursal de la Ciudad de México", () => {
  it("sin dirección completa no existe para el sitio: no se inventan datos", () => {
    expect(sucursalLista({ ...LLENA, colonia: null })).toBeNull();
    expect(sucursalLista({ ...LLENA, codigoPostal: null })).toBeNull();
  });

  it("con su dirección se escribe en una línea y se anuncia a los buscadores como sucursal", () => {
    const s = sucursalLista(LLENA)!;
    expect(sucursalTexto(s)).toBe("Calle Ejemplo 1, Colonia de prueba, 00000 Alcaldía de prueba, Ciudad de México");
    const j = sucursalSchema(s, "https://nexara.com.mx");
    expect(j).toMatchObject({
      "@type": "ProfessionalService",
      telephone: "+52 55 0000 0000",
      address: { addressLocality: "Alcaldía de prueba", addressRegion: "Ciudad de México", postalCode: "00000" },
    });
    expect(j.hasMap).toContain("google.com/maps");
  });
});

describe("La sucursal publicada", () => {
  it("es la de Plaza Polanco que mandó Mónica, con el teléfono y el horario de Puebla", () => {
    const s = sucursalLista()!;
    expect(sucursalTexto(s)).toBe("Av. Jaime Balmes 11, Torre B, Piso 4 (Plaza Polanco), Los Morales, 11510 Miguel Hidalgo, Ciudad de México");
    expect(s.telefono).toBe("+52 222 696 0350");
    expect(sucursalSchema(s, "https://nexara.com.mx").openingHoursSpecification).toMatchObject({ opens: "09:00", closes: "18:00" });
  });
});
