/**
 * El pedido puede llegar en varios mensajes (Adam, 21-12-2026: «que si necesita más información se la solicite y se lo
 * puedan escribir en el chat»). La persona contesta o corrige y se vuelve a interpretar TODO lo que dijo, no solo la
 * respuesta: antes se mandaba el título con la respuesta y se perdían la fecha, la hora y las indicaciones. Puro.
 */
export type MensajeChat = { de: 'persona' | 'ia'; texto: string };

export const MAX_MENSAJES = 12;
/** Todo lo dicho se compara con el catálogo palabra por palabra: sin tope, un pedido enorme detiene la API. */
export const MAX_LETRAS = 3000;

/** El pedido original y lo más reciente, dentro del tope. */
function primeroYUltimos<T>(xs: readonly T[], max: number, largo: (x: T) => number): T[] {
  if (!xs.length) return [];
  const [primero, ...resto] = xs as [T, ...T[]];
  let letras = largo(primero);
  const ultimos: T[] = [];
  for (const x of resto.reverse()) {
    if (ultimos.length + 1 >= max || letras + largo(x) > MAX_LETRAS) break;
    letras += largo(x);
    ultimos.unshift(x);
  }
  return [primero, ...ultimos];
}

/** Los mensajes de la persona, en orden y sin vacíos. */
export function mensajesDePersona(texto: string, conversacion?: readonly MensajeChat[] | null): string[] {
  const previos = (conversacion ?? []).filter((m) => m?.de === 'persona').map((m) => String(m.texto ?? '').trim()).filter(Boolean);
  const ultimo = (texto ?? '').trim();
  const todos = (previos.length && previos[previos.length - 1] === ultimo ? previos : [...previos, ultimo]).filter(Boolean);
  return primeroYUltimos(todos, MAX_MENSAJES, (m) => m.length);
}

/** Lo que lee la IA: el pedido y lo que siguió, con la pregunta a la que contesta cada respuesta. */
export function pedidoParaIa(texto: string, conversacion?: readonly MensajeChat[] | null): string {
  const hilo = [...(conversacion ?? [])].filter((m) => String(m?.texto ?? '').trim());
  const ultimo = (texto ?? '').trim();
  if (ultimo && hilo[hilo.length - 1]?.texto.trim() !== ultimo) hilo.push({ de: 'persona', texto: ultimo });
  if (hilo.filter((m) => m.de === 'persona').length < 2) return ultimo;
  return [
    'Conversación (es UN solo pedido; cada mensaje completa o corrige lo anterior y, si se contradicen, vale lo último):',
    ...primeroYUltimos(hilo, MAX_MENSAJES * 2, (m) => (m.de === 'ia' ? Math.min(400, m.texto.length) : m.texto.length)).map((m) => `${m.de === 'ia' ? 'NEXARA preguntó' : 'Persona'}: ${m.de === 'ia' ? m.texto.trim().slice(0, 400) : m.texto.trim()}`),
  ].join('\n');
}

/**
 * Las apps ya instaladas contestan una pregunta mandando «Que X: título de cliente — respuesta». Si es la respuesta a
 * algo que esta persona acaba de pedir, se recupera el pedido completo.
 */
export type PedidoReciente = { mensajes: string[]; titulos: string[]; hasta: number };
/** `cual`: la tarjeta que contestó (posición en `titulos`). */

export function respuestaDeAppAnterior(texto: string, reciente: PedidoReciente | null | undefined, ahora: number): { mensajes: string[]; persona: string | null; titulo: string; cual: number; de: number } | null {
  if (!reciente || reciente.hasta < ahora) return null;
  const m = /^(?:Que (.{2,120}?): )?(.+?) — (.+)$/s.exec(texto.trim());
  if (!m) return null;
  const [, persona, cabeza, respuesta] = m;
  const titulo = [...reciente.titulos].filter((t) => t && cabeza!.startsWith(t)).sort((a, b) => b.length - a.length)[0];
  if (!titulo) return null;
  return { mensajes: [...reciente.mensajes, respuesta!.trim()], persona: persona?.trim() || null, titulo, cual: reciente.titulos.indexOf(titulo), de: reciente.titulos.length };
}
