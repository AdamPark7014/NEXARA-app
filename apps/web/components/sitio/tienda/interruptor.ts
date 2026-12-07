/**
 * Interruptor de la portada anterior («Ensamble»). La portada del sitio es la nueva, «del plano a la operación»
 * (HeroTienda): el dueño la aprobó como portada para todos el 6 de diciembre de 2026. La anterior se conserva un
 * tiempo para poder compararlas y solo se abre pidiéndola: `/?portada=anterior`. Esa dirección no se enlaza desde
 * ningún lado y sale con `noindex` (app/(sitio)/page.tsx). Cuando ya no haga falta se quitan esta función, la rama de
 * la portada anterior en la página y lo que solo ella usa.
 */
export function esPortadaAnterior(valor: string | string[] | undefined): boolean {
  return (Array.isArray(valor) ? valor[0] : valor) === "anterior";
}
