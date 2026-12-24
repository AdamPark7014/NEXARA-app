import { describe, expect, it } from "vitest";
import { ligaDeLlamada, ligaDeWhatsapp } from "./contacto";
import { cuandoToca, diaEn, instanteMx, partesDeQuien, textoSeguimiento, textoVence } from "./ventas-api";

// 23-12 a las 22:30 en México: en UTC ya es 24.
const NOCHE = new Date("2026-12-24T04:30:00Z");

describe("seguimientos: textos de la tarjeta", () => {
  it("cuenta los días en México, no en UTC", () => {
    expect(cuandoToca("2026-12-24T05:00:00Z", NOCHE).texto).toBe("hoy");
    expect(cuandoToca("2026-12-24T18:00:00Z", NOCHE).texto).toBe("mañana");
    expect(cuandoToca("2026-12-22T18:00:00Z", NOCHE).texto).toBe("ayer");
    expect(cuandoToca("2026-12-17T18:00:00Z", NOCHE).texto).toBe("hace 6 días");
    expect(cuandoToca("2026-12-26T18:00:00Z", NOCHE).texto).toBe("sáb 26");
    expect(cuandoToca("2027-01-20T18:00:00Z", NOCHE).texto).toBe("20 ene");
  });

  it("dice qué toca y con qué urgencia", () => {
    expect(textoSeguimiento({ tipo: "llamada", cuando: "2026-12-24T05:00:00Z" }, NOCHE)).toEqual({ texto: "Llamar hoy", tono: "danger" });
    expect(textoSeguimiento({ tipo: "otro", cuando: "2026-12-24T18:00:00Z" }, NOCHE)).toEqual({ texto: "Seguir mañana", tono: "warning" });
    expect(textoSeguimiento({ tipo: "visita", cuando: "2026-12-26T18:00:00Z" }, NOCHE)).toEqual({ texto: "Visita sáb 26", tono: "info" });
    expect(textoSeguimiento({ tipo: "llamada", cuando: "2026-12-22T18:00:00Z" }, NOCHE)).toEqual({ texto: "Venció ayer", tono: "danger" });
    expect(textoVence("2026-12-24T05:00:00Z", NOCHE)).toMatchObject({ tono: "info" });
    expect(textoVence("2026-12-23T18:00:00Z", NOCHE)).toMatchObject({ tono: "warning" });
  });

  it("guarda el día y la hora elegidos en México", () => {
    expect(instanteMx("2026-12-24", "09:30")).toBe("2026-12-24T15:30:00.000Z");
    expect(instanteMx("2026-12-24", "")).toBe("2026-12-24T18:00:00.000Z");
    expect(diaEn(0, NOCHE)).toBe("2026-12-23");
    expect(diaEn(3, NOCHE)).toBe("2026-12-26");
  });

  it("pone la empresa grande y la persona abajo", () => {
    expect(partesDeQuien("Ana Ruiz · Bodegas del Sur")).toEqual({ empresa: "Bodegas del Sur", persona: "Ana Ruiz" });
    expect(partesDeQuien("IPADE")).toEqual({ empresa: "IPADE", persona: null });
  });
});

describe("ligas de contacto", () => {
  it("WhatsApp lleva el país; un teléfono incompleto no arma liga", () => {
    expect(ligaDeWhatsapp("222 123 4567")).toBe("https://wa.me/522221234567");
    expect(ligaDeWhatsapp("+52 222 123 4567", "Hola, Ana")).toBe("https://wa.me/522221234567?text=Hola%2C%20Ana");
    expect(ligaDeWhatsapp("1234567")).toBeNull();
    expect(ligaDeLlamada("+52 (222) 123-4567")).toBe("tel:+522221234567");
    expect(ligaDeLlamada("ext 12")).toBeNull();
    expect(ligaDeLlamada(null)).toBeNull();
  });
});
