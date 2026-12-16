/**
 * La memoria corta del chat privado: los últimos turnos, en texto plano, para que una duda de varias partes
 * («¿y si cae en quincena?») se entienda sin repetir todo. Pocos turnos y recortados: el contexto cuesta en
 * cada pregunta. Puro.
 */
export type Turno = { rol: 'persona' | 'asistente'; texto: string };

export const TURNOS_DE_MEMORIA = 6;
const MAX_POR_TURNO = 500;

function plano(texto: string): string {
  return String(texto ?? '')
    .replace(/\[@?([^\]\n]+)\]\((?:\/[^)\s]*|user:\d+|https?:[^)\s]*)\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function transcripcion(turnos: ReadonlyArray<Turno>, maximo = TURNOS_DE_MEMORIA): string {
  return turnos
    .slice(-maximo)
    .map((t) => {
      const texto = plano(t.texto);
      const corto = texto.length > MAX_POR_TURNO ? `${texto.slice(0, MAX_POR_TURNO - 1)}…` : texto;
      return `${t.rol === 'persona' ? 'Persona' : 'Asistente'}: ${corto}`;
    })
    .filter((l) => !/^(Persona|Asistente): $/.test(l))
    .join('\n');
}
