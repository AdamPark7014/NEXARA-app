/**
 * Comprobación, en código, de los nombres que la IA pone en una minuta.
 *
 * Adam, 29-12-2026: grabó juntas con el dueño de ARTA desde la cuenta de otra persona, y la minuta le atribuyó a esa
 * persona todo lo que pidió el cliente. Nadie dijo ese nombre en la junta. El prompt ya lo prohíbe; esto lo asegura.
 */
import { APODOS, normalizar, sonido } from '../ai/asistente/nombres.js';

const palabras = (s: string) => normalizar(s).split(' ').filter(Boolean);
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LETRA = '[\\p{L}\\p{N}]';

/** ¿`dicho` está en la transcripción y de verdad nombra a `nombre` (por nombre, apodo o como suena)? */
export function seDijo(nombre: string, dicho: string, transcripcion: string): boolean {
  const d = normalizar(dicho);
  if (!d || !` ${normalizar(transcripcion)} `.includes(` ${d} `)) return false;
  const suyos = palabras(nombre).filter((w) => w.length > 2);
  const suenan = new Set(suyos.map(sonido));
  return d.split(' ').some((w) => (w.length > 2 && suenan.has(sonido(w))) || (APODOS[w] ?? []).some((n) => suenan.has(sonido(n))));
}

/** ¿El nombre que escribió la IA («Luis», «Luis Aguilar») es el de esta persona? */
export function mismaPersona(escrito: string, completo: string): boolean {
  const e = palabras(escrito);
  const c = palabras(completo).map(sonido);
  return e.length > 0 && e.every((w) => c.includes(sonido(w)) || (APODOS[w] ?? []).some((n) => c.includes(sonido(n))));
}

/** El nombre completo y su nombre de pila, del más largo al más corto. */
function formas(nombre: string): string[] {
  const partes = nombre.trim().split(/\s+/);
  return [...new Set([nombre.trim(), partes.slice(0, 2).join(' '), partes[0]])].filter((f) => f.length > 2).sort((a, b) => b.length - a.length);
}

const aparece = (texto: string, forma: string) => new RegExp(`(?<!${LETRA})${escapar(forma)}(?!${LETRA})`, 'u').test(texto);

/**
 * Personas de la empresa que el texto nombra sin sustento. Un nombre de pila que también es de alguien con sustento no
 * cuenta (dos Luis en la empresa: manda el que sí estuvo).
 */
export function nombresSinSustento(texto: string, personas: string[], conSustento: string[]): string[] {
  const pilaBuena = new Set(conSustento.map((n) => palabras(n)[0]));
  return personas.filter((n) => {
    if (conSustento.includes(n)) return false;
    return formas(n).some((f) => (/\s/.test(f) || !pilaBuena.has(palabras(f)[0])) && aparece(texto, f));
  });
}

/** Cambia esos nombres por la organización de fuera o, en una junta interna, por «una persona del equipo». */
export function quitarNombres(texto: string, nombres: string[], organizacion: string | null): string {
  const por = organizacion?.trim() || 'una persona del equipo';
  let salida = texto;
  for (const forma of nombres.flatMap(formas).sort((a, b) => b.length - a.length)) {
    salida = salida.replace(new RegExp(`(?<!${LETRA})${escapar(forma)}(?!${LETRA})`, 'gu'), por);
  }
  return salida === texto ? texto : salida.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}
