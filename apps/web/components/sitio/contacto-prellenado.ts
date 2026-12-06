import { findGeoCity } from "@/lib/seo/geo-cities";
import { findIndustryLanding, findServiceLanding } from "@/lib/seo/programmatic-landings";
import { MENU_INDUSTRIAS } from "./menu";

/** `?servicio=` llega desde los bloques de Servicios. */
const SERVICIO_NOMBRE = new Map([
  ["cctv", "videovigilancia"],
  ["redes", "redes y Wi‑Fi"],
  ["computo", "infraestructura y cómputo"],
  ["soporte", "soporte TI"],
  ["software", "una plataforma a la medida"],
]);

/** Los parámetros de la dirección tal como los entrega Next a una página. */
export type Consulta = Record<string, string | string[] | undefined>;

const uno = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor) ?? "";

/**
 * Mensaje con el que nace el formulario de Contacto según de dónde viene la persona: `?servicio=` (bloques de
 * Servicios), `?service=`, `?city=` e `?industry=` (páginas de aterrizaje). Se arma en el servidor para que el
 * formulario llegue completo en el HTML, sin esperar a JavaScript. Sin nada reconocible devuelve "".
 */
export function mensajePrellenado(consulta: Consulta): string {
  const ciudad = findGeoCity(uno(consulta.city));
  const slugIndustria = uno(consulta.industry);
  const industria = slugIndustria
    ? (findIndustryLanding(slugIndustria)?.name ?? MENU_INDUSTRIAS.find((m) => m.href === `/soluciones/${slugIndustria}`)?.titulo)
    : undefined;
  const que = SERVICIO_NOMBRE.get(uno(consulta.servicio)) || findServiceLanding(uno(consulta.service))?.name;
  if (!que && !ciudad && !industria) return "";
  const para = industria ? ` para ${que ? "" : "mi operación de "}${industria.toLowerCase()}` : "";
  return `Hola, NEXARA:\nMe interesa cotizar${que ? ` ${que}` : " un proyecto"}${para}${ciudad ? ` en ${ciudad.name}` : ""}.\n\nSitio y contexto:\n`;
}
