import type { PublicIconName } from "@/app/components/PublicIcon";

/**
 * Los menús del sitio público. Viven aparte de `Encabezado.tsx` (que es de cliente) para que también el servidor
 * pueda leerlos: de aquí sale, por ejemplo, el nombre de la industria con que se prellena el formulario de Contacto.
 */
export type Opcion = { href: string; titulo: string; texto: string; icono: PublicIconName };

export const MENU_SERVICIOS: Opcion[] = [
  { href: "/servicios#cctv", titulo: "Videovigilancia", texto: "Cámaras IP, grabación y monitoreo", icono: "camera" },
  { href: "/servicios#redes", titulo: "Redes y Wi‑Fi", texto: "Cableado certificado y Wi‑Fi estable", icono: "wifi" },
  { href: "/servicios#computo", titulo: "Infraestructura y cómputo", texto: "Racks, servidores y respaldos", icono: "server" },
  { href: "/servicios#soporte", titulo: "Soporte y gestión TI", texto: "Mesa de ayuda con SLA, remota y en sitio", icono: "headset" },
  { href: "/servicios#software", titulo: "Plataformas a la medida", texto: "Portales, automatización e indicadores", icono: "code" },
  { href: "/proyectos", titulo: "Proyectos", texto: "Instalaciones reales en operación", icono: "layers" },
];

export const MENU_INDUSTRIAS: Opcion[] = [
  { href: "/soluciones/retail", titulo: "Retail", texto: "Un estándar para cada sucursal", icono: "store" },
  { href: "/soluciones/manufactura", titulo: "Manufactura", texto: "Redes y perímetro de planta", icono: "factory" },
  { href: "/soluciones/hospitalidad", titulo: "Hospitalidad", texto: "Wi‑Fi y vigilancia por propiedad", icono: "hotel" },
  { href: "/soluciones/salud", titulo: "Salud", texto: "Continuidad para la atención", icono: "hospital" },
  { href: "/soluciones/educacion", titulo: "Educación", texto: "Campus seguros y conectados", icono: "school" },
  { href: "/soluciones/gobierno", titulo: "Gobierno", texto: "Entregables que se pueden auditar", icono: "landmark" },
];
