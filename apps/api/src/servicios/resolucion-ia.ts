/**
 * IA en Servicios (12.2, «IA donde haga el trabajo más fácil, gastando poco»): el técnico escribe o dicta «qué se hizo»
 * como le sale, y el cliente lo lee en el portal ya en limpio. La nota original queda tal cual en el historial del
 * ticket. La IA solo ordena y corrige: no agrega datos. Si falla, el cliente ve la nota original.
 */
export const ESQUEMA_RESOLUCION: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['texto'],
  properties: { texto: { type: 'string' } },
};

export const PROMPT_RESOLUCION = `Pasas en limpio la nota con la que un técnico de NEXARA (seguridad electrónica: CCTV, control de acceso, redes, alarmas) cierra un ticket de servicio. La va a leer el cliente en su portal.

- Corrige ortografía, puntuación y orden; escribe en español de México, en tono profesional y breve (máximo 5 frases o viñetas cortas).
- Conserva todos los datos de la nota (equipos, cantidades, ubicaciones, series, pendientes) y no agregues nada que no diga: ni causas, ni garantías, ni recomendaciones nuevas.
- Quita groserías, nombres de compañeros y comentarios internos (quejas, precios, «le dije al jefe…»).
- Si la nota ya está bien, devuélvela casi igual.
- En «texto» va solo lo que leerá el cliente: sin repetir el título del ticket ni poner «Ticket:» o «Nota del técnico:».`;

export const CONFIG_RESOLUCION = {
  modelo: 'claude-haiku-5-5',
  esfuerzo: 'low' as const,
  pensar: false,
  maxTokens: 500,
  timeoutMs: 10_000,
  reintentos: 0,
};

export function peticionResolucion(entrada: { titulo: string; nota: string }) {
  return {
    sistema: [PROMPT_RESOLUCION],
    usuario: `Ticket: ${entrada.titulo.trim().slice(0, 200)}\nNota del técnico: ${entrada.nota.trim().slice(0, 2000)}`,
    esquema: ESQUEMA_RESOLUCION,
    ...CONFIG_RESOLUCION,
  };
}

/** Lo que regresa la IA solo se usa si es texto razonable; si no, el cliente ve la nota original. */
export function resolucionParaCliente(nota: string, datos: { texto?: unknown } | null | undefined): string {
  const limpio = String(datos?.texto ?? '')
    .replace(/^\s*Ticket:[^.\n]*[.\n]\s*/i, '')
    .replace(/^\s*Nota del t[eé]cnico:\s*/i, '')
    .trim();
  if (limpio.length < 10) return nota;
  // Una nota corta no puede volverse un ensayo: más de 3 veces su largo huele a inventado.
  if (limpio.length > Math.max(400, nota.length * 3)) return nota;
  return limpio.slice(0, 2000);
}
