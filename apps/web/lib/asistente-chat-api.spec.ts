import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  abrirDirecto,
  borrarConversacionAsistente,
  borrarTextoAsistente,
  casosSoporte,
  conversacionAsistente,
  estadoAsistente,
  guardarTextoAsistente,
  marcarCaso,
  preguntarAsistente,
  textosAsistente,
} from "./asistente-chat-api";

type Llamada = { url: string; metodo: string; cuerpo: unknown };
let llamadas: Llamada[] = [];
let respuesta: unknown = {};

beforeEach(() => {
  llamadas = [];
  respuesta = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      llamadas.push({ url: String(url), metodo: (init.method ?? "GET").toUpperCase(), cuerpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
      return { ok: true, status: 200, json: async () => respuesta, text: async () => JSON.stringify(respuesta) } as Response;
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("API de Nexi del chat", () => {
  it("el estado dice dónde está encendido", async () => {
    respuesta = { disponible: true, ia: true, privado: true, grupos: false, tope: 20, restantes: 18, administra: false };
    await expect(estadoAsistente("tkn")).resolves.toMatchObject({ privado: true, grupos: false, restantes: 18 });
    expect(llamadas[0]).toMatchObject({ metodo: "GET" });
    expect(llamadas[0].url).toMatch(/chat\/asistente\/estado$/);
  });

  it("sin modo pregunta como siempre (apps y web anteriores): texto y canal", async () => {
    await preguntarAsistente("tkn", "mis pendientes", 7);
    expect(llamadas[0].cuerpo).toEqual({ texto: "mis pendientes", channelId: 7 });
  });

  it("en privado no manda canal; en un grupo manda el canal y el modo", async () => {
    await preguntarAsistente("tkn", "¿cómo pido vacaciones?", null, "privado");
    expect(llamadas[0].cuerpo).toEqual({ texto: "¿cómo pido vacaciones?", modo: "privado" });
    await preguntarAsistente("tkn", "@asistente ¿cómo subo evidencias?", 9, "grupo");
    expect(llamadas[1].cuerpo).toEqual({ texto: "@asistente ¿cómo subo evidencias?", channelId: 9, modo: "grupo" });
  });

  it("la conversación privada se lee por páginas y se borra", async () => {
    respuesta = { mensajes: [], hayMas: false };
    await conversacionAsistente("tkn");
    await conversacionAsistente("tkn", 120);
    expect(llamadas[0].url).toMatch(/chat\/asistente\/conversacion$/);
    expect(llamadas[1].url).toMatch(/chat\/asistente\/conversacion\?antesDe=120$/);
    await borrarConversacionAsistente("tkn");
    expect(llamadas[2]).toMatchObject({ metodo: "DELETE" });
    expect(llamadas[2].url).toMatch(/chat\/asistente\/conversacion$/);
  });

  it("abrir el mensaje directo con la persona a la que el asistente manda preguntar", async () => {
    respuesta = { id: 31 };
    expect(await abrirDirecto("t", 7)).toEqual({ id: 31 });
    expect(llamadas[0]).toMatchObject({ metodo: "POST", cuerpo: { userId: 7 } });
    expect(llamadas[0].url).toMatch(/chat\/dm$/);
  });

  it("la bandeja de soporte se pide entera (los filtros son de la pantalla) y trae cuántos casos esperan", async () => {
    respuesta = { casos: [{ id: 12, veredicto: "falla-servidor", paraClaude: "Caso de soporte #12" }], nuevos: 1 };
    await expect(casosSoporte("tkn")).resolves.toMatchObject({ nuevos: 1, casos: [{ id: 12 }] });
    expect(llamadas[0]).toMatchObject({ metodo: "GET" });
    expect(llamadas[0].url).toMatch(/chat\/asistente\/casos$/);
  });

  it("marcar un caso manda el estado; la nota solo si se escribió", async () => {
    await marcarCaso("tkn", 12, "atendido");
    expect(llamadas[0]).toMatchObject({ metodo: "PATCH", cuerpo: { estado: "atendido" } });
    expect(llamadas[0].cuerpo).not.toHaveProperty("nota");
    expect(llamadas[0].url).toMatch(/chat\/asistente\/casos\/12$/);
    await marcarCaso("tkn", 12, "descartado", "  Ya lo había visto  ");
    expect(llamadas[1]).toMatchObject({ metodo: "PATCH", cuerpo: { estado: "descartado", nota: "Ya lo había visto" } });
  });

  it("los textos de la empresa: crear manda POST, editar manda PATCH al id, borrar manda DELETE", async () => {
    await textosAsistente("tkn");
    expect(llamadas[0].url).toMatch(/chat\/asistente\/conocimiento$/);
    await guardarTextoAsistente("tkn", { ambito: "PERSONAL", titulo: "Vacaciones", contenido: "Se piden con 15 días.", audiencia: "TODOS", activo: true });
    expect(llamadas[1]).toMatchObject({ metodo: "POST" });
    await guardarTextoAsistente("tkn", { id: 4, ambito: "PERSONAL", titulo: "Vacaciones", contenido: "Se piden con 10 días.", audiencia: "TODOS", activo: false });
    expect(llamadas[2]).toMatchObject({ metodo: "PATCH", cuerpo: { titulo: "Vacaciones", contenido: "Se piden con 10 días.", audiencia: "TODOS", activo: false } });
    expect(llamadas[2].url).toMatch(/chat\/asistente\/conocimiento\/4$/);
    await borrarTextoAsistente("tkn", 4);
    expect(llamadas[3]).toMatchObject({ metodo: "DELETE" });
    expect(llamadas[3].url).toMatch(/chat\/asistente\/conocimiento\/4$/);
  });
});

describe("Nexi: el PDF de su respuesta", () => {
  it("se separa del texto para pintarlo como archivo, también en la conversación guardada", async () => {
    const { separarArchivo, MENCION_ASISTENTE } = await import("./asistente-chat-api");
    const r = separarArchivo("Listo: preparé el informe.\n• Lo compartí en este chat.\n[Informe-IPADE-2026-12-19.pdf](/uploads/chat/1-a-Informe.pdf)");
    expect(r.archivo).toEqual({ nombre: "Informe-IPADE-2026-12-19.pdf", url: "/uploads/chat/1-a-Informe.pdf" });
    expect(r.texto).toBe("Listo: preparé el informe.\n• Lo compartí en este chat.");
    expect(separarArchivo("sin archivo").archivo).toBeNull();
    expect(MENCION_ASISTENTE.test("[@Nexi](user:0) hola")).toBe(true);
    expect(MENCION_ASISTENTE.test("oye @nexi")).toBe(true);
  });
});
