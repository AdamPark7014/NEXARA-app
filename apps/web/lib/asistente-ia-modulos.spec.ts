import { describe, expect, it } from "vitest";
import type { PreguntaAsistente } from "@/lib/asistente-ia-api";
import { campoAbierto, claveDePregunta, componerRespuestas, entradaDe, omitidasDe, sePuedeMandar, siguientePregunta, tituloDeFaltantes } from "./asistente-ia-modulos";

const q = (x: Partial<PreguntaAsistente>): PreguntaAsistente => ({ clave: "lugar", texto: "¿Dónde?", opciones: [], obligatoria: true, indices: [0], ...x });
const LUGAR = q({ texto: "¿A qué sucursal?", opciones: ["Norte", "Sur"] });
const SISTEMA = q({ clave: "sistema", texto: "¿Sobre qué sistema es «Revisar equipo»?", opciones: ["Cámaras (CCTV)"], frase: "Sistema de «Revisar equipo»: {r}" });
const CUANTOS = q({ clave: "cantidad", texto: "¿Cuántos?", entrada: "numero", obligatoria: false, frase: "En «Revisar equipo» son {r} cámaras" });
const CUANDO = q({ clave: "cuando", titulo: "Cuándo", texto: "¿Qué día?", opciones: ["Hoy"], obligatoria: false });
const todas = [LUGAR, SISTEMA, CUANTOS, CUANDO];

describe("los módulos de «Asignar con IA»", () => {
  it("se manda un renglón por respuesta, entendible sin la pregunta", () => {
    const r = { [claveDePregunta(LUGAR)]: "Norte", [claveDePregunta(SISTEMA)]: "Cámaras (CCTV)", [claveDePregunta(CUANTOS)]: "8", [claveDePregunta(CUANDO)]: "el jueves  a las 9" };
    expect(componerRespuestas(todas, r)).toBe("Norte\nSistema de «Revisar equipo»: Cámaras (CCTV)\nEn «Revisar equipo» son 8 cámaras\nCuándo: el jueves a las 9");
    expect(componerRespuestas([LUGAR], { [claveDePregunta(LUGAR)]: "Bodega 3" })).toBe("Bodega 3");
  });

  it("lo opcional se dice opcional: con eso pendiente ya se puede asignar", () => {
    expect(tituloDeFaltantes(todas)).toBe("Me faltan 2 datos y 2 opcionales");
    expect(tituloDeFaltantes([LUGAR])).toBe("Me falta un dato");
    expect(tituloDeFaltantes([LUGAR, CUANDO])).toBe("Me falta un dato y 1 opcional");
    expect(tituloDeFaltantes([CUANTOS, CUANDO])).toBe("2 datos opcionales");
    expect(tituloDeFaltantes([CUANDO])).toBe("1 dato opcional");
  });

  it("lo obligatorio detiene el envío; lo opcional se salta y no se vuelve a preguntar", () => {
    const uno = { [claveDePregunta(LUGAR)]: "Norte", [claveDePregunta(CUANDO)]: null };
    expect(sePuedeMandar(todas, uno)).toBe(false);
    const dos = { ...uno, [claveDePregunta(SISTEMA)]: "Audio y voceo" };
    expect(sePuedeMandar(todas, dos)).toBe(true);
    expect(omitidasDe(todas, dos)).toEqual([claveDePregunta(CUANTOS), claveDePregunta(CUANDO)]);
    expect(sePuedeMandar([CUANDO], { [claveDePregunta(CUANDO)]: null })).toBe(false);
  });

  it("al contestar pasa a la siguiente pendiente, y si solo falta una de atrás regresa a ella", () => {
    expect(siguientePregunta(todas, 0, { [claveDePregunta(LUGAR)]: "Norte", [claveDePregunta(SISTEMA)]: "x" })).toBe(2);
    expect(siguientePregunta(todas, 3, { [claveDePregunta(LUGAR)]: "Norte", [claveDePregunta(CUANTOS)]: null, [claveDePregunta(CUANDO)]: "Hoy" })).toBe(1);
    expect(siguientePregunta([LUGAR], 0, { [claveDePregunta(LUGAR)]: "Norte" })).toBe(0);
  });

  it("una API anterior no dice cómo se contesta", () => {
    expect(entradaDe(LUGAR)).toBe("opciones");
    expect(entradaDe(q({ clave: "que" }))).toBe("texto");
  });

  it("con una sola opción, el campo para escribir ya sale abierto", () => {
    expect(campoAbierto(q({ opciones: ["No es en una tienda"] }))).toBe(true);
    expect([LUGAR, CUANTOS, q({})].map(campoAbierto)).toEqual([false, false, false]);
  });
});
