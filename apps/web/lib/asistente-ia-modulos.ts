/**
 * Los módulos de «Asignar con IA» (Adam, 24-12-2026: «como la encuesta que hace Claude… modulitos que tienen que
 * llenarse»): una pregunta a la vez, se toca una opción o se escribe otra, y al final se manda todo junto. Puro.
 */
import { lineaDeOpcion } from "@/lib/asistente-ia-chat";
import type { EntradaPregunta, PreguntaAsistente } from "@/lib/asistente-ia-api";

/** Lo contestado, por pregunta (`claveDePregunta`). `null`: se la saltó. Sin entrada: todavía no llega a ella. */
export type Respuestas = Readonly<Record<string, string | null | undefined>>;

export const claveDePregunta = (q: Pick<PreguntaAsistente, "clave" | "texto">): string => `${q.clave}|${q.texto}`;

/** Cómo se contesta. Una API anterior no lo dice: con opciones se toca, sin ellas se escribe. */
export const entradaDe = (q: PreguntaAsistente): EntradaPregunta => q.entrada ?? (q.opciones.length ? "opciones" : "texto");

/** Con una sola opción lo normal es escribir otra cosa: el campo ya sale abierto, sin tocar «Otra respuesta». */
export const campoAbierto = (q: PreguntaAsistente): boolean => entradaDe(q) === "opciones" && q.opciones.length === 1;

const TITULOS: Partial<Record<PreguntaAsistente["clave"], string>> = {
  que: "Qué se hace", quien: "Quién lo hace", cliente: "Cliente", proyecto: "Proyecto", lugar: "Lugar", dias: "Días",
};
export const tituloDe = (q: PreguntaAsistente): string => q.titulo ?? TITULOS[q.clave] ?? "Dato";

const limpia = (r: string | null | undefined): string => (r ?? "").trim().replace(/\s+/g, " ");

export const estaContestada = (q: PreguntaAsistente, r: Respuestas): boolean => Boolean(limpia(r[claveDePregunta(q)]));

/** Se puede mandar cuando lo obligatorio está contestado y hay algo que decir. */
export function sePuedeMandar(preguntas: readonly PreguntaAsistente[], r: Respuestas): boolean {
  return preguntas.every((q) => !q.obligatoria || estaContestada(q, r)) && preguntas.some((q) => estaContestada(q, r));
}

/** A cuál ir: la siguiente sin contestar ni saltar; si ya no hay, la misma. */
export function siguientePregunta(preguntas: readonly PreguntaAsistente[], actual: number, r: Respuestas): number {
  const libre = (i: number) => r[claveDePregunta(preguntas[i])] === undefined;
  for (let i = actual + 1; i < preguntas.length; i++) if (libre(i)) return i;
  for (let i = 0; i < actual; i++) if (libre(i)) return i;
  return actual;
}

/** Lo que se manda: un renglón por respuesta, que se entienda sin ver la pregunta. */
export function componerRespuestas(preguntas: readonly PreguntaAsistente[], r: Respuestas): string {
  return preguntas
    .flatMap((q, n) => {
      const dicho = limpia(r[claveDePregunta(q)]);
      if (!dicho) return [];
      if (q.frase) return [q.frase.split("{r}").join(dicho)];
      if (q.opciones.includes(dicho)) return [lineaDeOpcion(preguntas, n, dicho)];
      return [preguntas.length > 1 ? `${tituloDe(q)}: ${dicho}` : dicho];
    })
    .join("\n")
    .slice(0, 2000);
}

/** Las opcionales que dejó sin contestar: no se le vuelven a preguntar en este pedido. */
export function omitidasDe(preguntas: readonly PreguntaAsistente[], r: Respuestas): string[] {
  return preguntas.filter((q) => !q.obligatoria && !estaContestada(q, r)).map(claveDePregunta);
}

/** Encabezado de las preguntas: lo opcional se dice opcional, porque con eso pendiente ya se puede asignar. */
export function tituloDeFaltantes(preguntas: readonly PreguntaAsistente[]): string {
  const faltan = preguntas.filter((q) => q.obligatoria).length;
  const opcionales = preguntas.length - faltan;
  if (!faltan) return opcionales === 1 ? "1 dato opcional" : `${opcionales} datos opcionales`;
  const base = faltan === 1 ? "Me falta un dato" : `Me faltan ${faltan} datos`;
  return opcionales ? `${base} y ${opcionales} ${opcionales === 1 ? "opcional" : "opcionales"}` : base;
}
