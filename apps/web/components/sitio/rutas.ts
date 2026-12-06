/**
 * Prefijo de las páginas del sitio nuevo. Mientras el dueño lo aprobaba vivió en /propuesta; desde el 26-10-2026
 * está en la raíz y la base queda vacía. Todas las ligas del sistema pasan por `ruta()` para poder volver a
 * montar una versión de prueba bajo un prefijo sin tocar cada liga.
 */
export const BASE_SITIO = "";

/** Páginas que ya existen en el sistema nuevo; el resto (blog, soluciones, cobertura) sigue en el sitio anterior. */
const PROPIAS = new Set(["/", "/servicios", "/proyectos", "/nosotros", "/contacto"]);

export function ruta(href: string): string {
  if (!BASE_SITIO || !href.startsWith("/")) return href;
  const corte = href.search(/[?#]/);
  const camino = corte === -1 ? href : href.slice(0, corte);
  const resto = corte === -1 ? "" : href.slice(corte);
  if (!PROPIAS.has(camino)) return href;
  return camino === "/" ? `${BASE_SITIO}${resto}` : `${BASE_SITIO}${camino}${resto}`;
}

/**
 * A dónde lleva «Cotizar» desde una página: en las de cobertura y de soluciones, a Contacto con la ciudad, la
 * industria y el servicio de esa página, para que el mensaje nazca prellenado (contacto-prellenado.ts). Lo usa el
 * botón de la barra, que así hace lo que antes hacía un segundo «Cotizar» en la sub-barra de esas páginas.
 */
export function contactoDesde(camino: string | null | undefined): string {
  const [seccion, primero, segundo] = (camino ?? "").split("/").filter(Boolean);
  const clave = seccion === "cobertura" ? "city" : seccion === "soluciones" ? "industry" : null;
  const slug = (valor: string | undefined) => (valor && /^[a-z0-9-]+$/.test(valor) ? valor : null);
  if (!clave || !slug(primero)) return "/contacto";
  return `/contacto?${clave}=${primero}${slug(segundo) ? `&service=${segundo}` : ""}`;
}
