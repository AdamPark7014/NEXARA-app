import { describe, expect, it } from "vitest";
import { DOCUMENTO_VACIO, bloquesDelCuerpo, conSigno, enterEnVineta, faltaParaGuardar, ligaDe } from "./documentos-api";
import { rutaDelDestino } from "./cotizacion-destino-api";
import { hoyMexico, textoEntrega } from "./operativo-api";

describe("Operativo: fecha de entrega en palabras", () => {
  // 14-12-2026 a las 03:00 UTC todavía es 13-12 en México.
  const ahora = new Date("2026-12-14T03:00:00Z");

  it("«hoy» es el día de México, no el de UTC", () => {
    expect(hoyMexico(ahora)).toBe("2026-12-13");
  });

  it("vence hoy, mañana, ayer y hace días", () => {
    expect(textoEntrega("2026-12-13T18:00:00Z", ahora)).toEqual({ texto: "Vence hoy", vencida: false, hoy: true });
    expect(textoEntrega("2026-12-14", ahora)?.texto).toBe("Mañana");
    expect(textoEntrega("2026-12-12", ahora)).toEqual({ texto: "Venció ayer", vencida: true, hoy: false });
    expect(textoEntrega("2026-12-08", ahora)).toEqual({ texto: "Venció hace 5 días", vencida: true, hoy: false });
  });

  it("más adelante dice el día de la semana", () => {
    const t = textoEntrega("2026-12-19", ahora);
    expect(t?.vencida).toBe(false);
    expect(t?.texto).toMatch(/^Sáb|^Sab/);
  });

  it("sin fecha no inventa nada", () => {
    expect(textoEntrega(null, ahora)).toBeNull();
  });
});

describe("Documentos: lo que falta para guardar", () => {
  const listo = { ...DOCUMENTO_VACIO, titulo: "Entrega de equipo", cuerpo: "Por medio de la presente hacemos constar…" };

  it("pide asunto, liga y contenido en ese orden", () => {
    expect(faltaParaGuardar(DOCUMENTO_VACIO)).toBe("escribe el asunto");
    expect(faltaParaGuardar({ ...listo, destino: "PROYECTO" })).toBe("elige el proyecto");
    expect(faltaParaGuardar({ ...listo, destino: "SERVICIO" })).toBe("elige el cliente de servicio");
    expect(faltaParaGuardar({ ...listo, destino: "OPERATIVO" })).toBe("elige el cliente final");
    expect(faltaParaGuardar({ ...listo, cuerpo: "corto" })).toBe("escribe el contenido");
    expect(faltaParaGuardar(listo)).toBeNull();
  });

  it("la liga se lee con el nombre de su destino", () => {
    expect(ligaDe({ destino: "PROYECTO", proyecto: { id: 1, title: "IPADE Torre" }, clienteFinal: null })).toBe("IPADE Torre");
    expect(ligaDe({ destino: "OPERATIVO", proyecto: null, clienteFinal: { id: 2, nombre: "Ana López" } })).toBe("Ana López");
    expect(ligaDe({ destino: "INTERNO", proyecto: null, clienteFinal: null })).toBe("Interno");
  });
});

describe("Cotizaciones: a dónde lleva mandarla", () => {
  it("abre la pantalla de su destino", () => {
    expect(rutaDelDestino({ destino: "PROYECTO", proyectoId: 7 })).toBe("/erp/proyectos/7");
    expect(rutaDelDestino({ destino: "SERVICIO", servicioClienteId: 3 })).toBe("/erp/servicios");
    expect(rutaDelDestino({ destino: "OPERATIVO", clienteFinalId: 4 })).toBe("/erp/operativo?area=comercial&vista=clientes&cliente=4");
    expect(rutaDelDestino({ destino: null })).toBe("/erp/cotizaciones");
  });
});

describe("escribir un documento sin saberse los signos", () => {
  it("Apartado y Viñeta se ponen, se cambian y se quitan", () => {
    expect(conSigno("Garantía", 3, 3, "## ")).toEqual({ texto: "## Garantía", inicio: 11, fin: 11 });
    expect(conSigno("## Garantía", 5, 5, "- ").texto).toBe("- Garantía");
    expect(conSigno("## Garantía", 5, 5, "## ").texto).toBe("Garantía");
    expect(conSigno("Intro\nuno\n\ndos\nfin", 6, 13, "- ").texto).toBe("Intro\n- uno\n\n- dos\nfin");
    expect(conSigno("", 0, 0, "- ")).toEqual({ texto: "- ", inicio: 2, fin: 2 });
  });
  it("Enter sigue la viñeta y, en una vacía, la termina", () => {
    expect(enterEnVineta("- uno", 5, 5)).toEqual({ texto: "- uno\n- ", inicio: 8, fin: 8 });
    expect(enterEnVineta("- uno\n- ", 8, 8)).toEqual({ texto: "- uno\n", inicio: 6, fin: 6 });
    expect(enterEnVineta("un párrafo", 4, 4)).toBeNull();
  });
  it("la hoja lee lo mismo que el PDF", () => {
    expect(bloquesDelCuerpo("Hola\nqué tal\n\n## Alcance\n- uno\n• dos\nfin")).toEqual([
      { tipo: "parrafo", texto: "Hola qué tal" },
      { tipo: "titulo", texto: "Alcance" },
      { tipo: "vineta", texto: "uno" },
      { tipo: "vineta", texto: "dos" },
      { tipo: "parrafo", texto: "fin" },
    ]);
  });
});
