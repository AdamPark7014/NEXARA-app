/**
 * Firma de un texto para no preguntarle dos veces lo mismo a la IA (02-01-2027). En los registros de producción,
 * corregir «enn» por «en», agregar «pdf» o un espacio cambiaba la respuesta: cada lectura era una llamada nueva.
 * Dos textos con la misma firma son la misma pregunta: mismas palabras con contenido (4 letras o más) y mismos
 * números, sin importar mayúsculas, acentos, signos, espacios, el orden ni las palabras cortas.
 */
export function firmaDeTexto(texto: string | null | undefined): string {
  const palabras = String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9ñ]+/)
    .filter((p) => p.length >= 4 || /^\d+$/.test(p));
  return [...new Set(palabras)].sort().join(' ');
}
