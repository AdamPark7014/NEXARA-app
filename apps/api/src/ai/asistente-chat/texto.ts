/** Minúsculas, sin acentos ni ñ («mañana» → «manana»), sin signos y con un solo espacio. */
export function normalizarTexto(s: string | null | undefined): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9\- ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mención de Nexi: la pastilla `[@Nexi](user:0)` (o la vieja `[@Asistente](user:0)`) o `@nexi` / `@asistente` escrito a mano. */
export const MENCION_ASISTENTE = /\[@?(?:asistente|nexi)[^\]]*\]\(user:0\)|(^|\s)@(?:asistente|nexi)\b/i;

/**
 * La pregunta tal como la leen las reglas: sin la mención al asistente y con las pastillas de
 * persona/liga como su texto visible (`[@Raúl Pérez](user:7)` → `@Raúl Pérez`).
 */
export function preguntaLimpia(markup: string): string {
  return String(markup ?? '')
    .replace(/\[@?(?:asistente|nexi)[^\]]*\]\(user:0\)/gi, ' ')
    .replace(/(^|\s)@(?:asistente|nexi)\b[,:]?/gi, ' ')
    .replace(/\[([^\]\n]+)\]\((?:\/[^)\s]*|user:\d+)\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
