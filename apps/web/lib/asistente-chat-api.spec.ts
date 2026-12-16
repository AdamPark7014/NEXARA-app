import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  abrirDirecto,
  borrarConversacionAsistente,
  borrarTextoAsistente,
  conversacionAsistente,
  estadoAsistente,
  guardarTextoAsistente,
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

describe("API del Asistente NEXARA del chat", () => {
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
