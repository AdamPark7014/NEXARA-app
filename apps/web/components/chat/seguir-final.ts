/** Distancia al final (px) con la que se considera que la persona está leyendo lo último. */
export const CERCA_DEL_FINAL = 80;

/**
 * ¿La conversación debe seguir pegada al último mensaje? Solo se suelta cuando la persona SUBE. La bajada animada al abrir
 * un chat pasa por posiciones lejanas al final: si eso la soltaba, lo que cargaba después dejaba el último mensaje cortado.
 */
export function siguePegadoAlFinal(p: { pegado: boolean; topAntes: number; top: number; distancia: number }): boolean {
  if (p.distancia < CERCA_DEL_FINAL) return true;
  return p.top < p.topAntes ? false : p.pegado;
}
