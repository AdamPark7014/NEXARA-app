/**
 * Reglas puras de presentación del chat (dirección v2): tinte estable por persona y por canal,
 * iniciales, vista previa legible de una fila y agrupación de la lista. Sin React, para probarlas solas.
 */
import { esSalaDeCliente, esSalaDeProyecto } from "@/lib/sala-cliente";
import { esMesaDeClientes } from "@/lib/mesa-clientes";
import type { TintaModulo } from "@/lib/tintas-modulo";
import type { Channel } from "./types";

/** Pares (fondo, tinta) del avatar de iniciales; los mismos ocho de la maqueta. */
export const TINTES_AVATAR: ReadonlyArray<readonly [string, string]> = [
  ["#e3ecf9", "#2c5aa0"],
  ["#efe7f8", "#6a3fa0"],
  ["#e1f3ee", "#0f6b59"],
  ["#fbeadd", "#9a4f1e"],
  ["#f9e4ec", "#a13d62"],
  ["#e6edf2", "#3f5266"],
  ["#fdf0d5", "#8a5a06"],
  ["#e3f1f6", "#1f6f8a"],
];

/** Hash corto y estable (el de la maqueta): el mismo nombre da siempre el mismo tinte. */
export function hashEstable(texto: string): number {
  let h = 0;
  for (let i = 0; i < texto.length; i += 1) h = (h * 31 + texto.charCodeAt(i)) >>> 0;
  return h;
}

export function tinteDeAvatar(nombre: string): { fondo: string; tinta: string } {
  const [fondo, tinta] = TINTES_AVATAR[hashEstable(nombre.trim().toLowerCase()) % TINTES_AVATAR.length]!;
  return { fondo, tinta };
}

/** Seis tintas del nombre del autor en la burbuja; claro y oscuro viven en el CSS (`.autor0` … `.autor5`). */
export const TINTAS_AUTOR = 6;
export function indiceAutor(id: number): number {
  return Math.abs(Math.trunc(id)) % TINTAS_AUTOR;
}

/** Iniciales de una persona: «Diego Ramírez Soto» → DR. */
export function inicialesDe(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  if (partes.length === 1) return partes[0]!.slice(0, 2).toUpperCase();
  return `${partes[0]![0]}${partes[1]![0]}`.toUpperCase();
}

/** Iniciales de un canal: «clinica-santa-elena» → CS, «operaciones» → OP. */
export function inicialesDeCanal(nombre: string): string {
  const partes = nombre
    .trim()
    .replace(/^#/, "")
    .split(/[\s\-_.]+/)
    .filter(Boolean);
  if (!partes.length) return "#";
  if (partes.length === 1) return partes[0]!.slice(0, 2).toUpperCase();
  return `${partes[0]![0]}${partes[1]![0]}`.toUpperCase();
}

/**
 * Tinta de un canal. Los canales fijos tienen la suya; el resto cae por hash en la paleta de
 * módulos (sin la pizarra de «Plataforma», que se lee como un canal apagado).
 */
const TINTA_POR_SLUG: Readonly<Record<string, TintaModulo>> = {
  general: "inicio",
  anuncios: "compras",
  direccion: "control",
};
const TINTAS_CANAL: readonly TintaModulo[] = [
  "actividades",
  "clientes",
  "cotizaciones",
  "proyectos",
  "camaras",
  "asistencia",
  "desempeno",
  "reuniones",
  "organigrama",
  "almacen",
  "herramientas",
  "vehiculos",
  "compras",
  "contable",
  "viaticos",
  "gastos",
  "nomina",
];
export function tintaDeCanal(c: Pick<Channel, "id" | "slug" | "name">): TintaModulo {
  const fija = c.slug ? TINTA_POR_SLUG[c.slug] : undefined;
  if (fija) return fija;
  return TINTAS_CANAL[hashEstable(`${c.slug ?? c.name}`.toLowerCase()) % TINTAS_CANAL.length]!;
}

const AUDIO = /\.(m4a|aac|mp3|ogg|opus|wav|amr|3gp|webm)$/i;
const IMAGEN = /\.(png|jpe?g|gif|webp|svg|heic)$/i;

/** ¿El adjunto es una nota de voz o un audio? (mismo criterio que Android: prefijo o extensión). */
export function esNotaDeVoz(nombre: string | null | undefined): boolean {
  const n = String(nombre ?? "").trim().toLowerCase();
  if (!n) return false;
  return n.startsWith("nota-de-voz") || AUDIO.test(n);
}

/** «0:23» · «1:05». */
export function relojDuracion(segundos: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(segundos) ? segundos : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Barras de la onda de una nota, estables por nota (no es el audio real: es un identificador visual). */
export function ondaDeAdorno(semilla: string, barras = 28): number[] {
  let h = 17;
  for (let i = 0; i < semilla.length; i += 1) h = (h * 31 + semilla.charCodeAt(i)) & 0x7fffffff;
  const out: number[] = [];
  for (let i = 0; i < barras; i += 1) {
    h = (h * 1103515245 + 12345 + i) & 0x7fffffff;
    out.push(0.25 + ((h % 1000) / 1000) * 0.75);
  }
  return out;
}

export type VistaPreviaFila = { tipo: "texto" | "voz" | "foto" | "video" | "archivo"; texto: string };

/**
 * Lo que dice la segunda línea de una fila. Un adjunto sin texto se guarda como «Archivo: nombre»;
 * ahí se lee «Nota de voz», «Foto» o el nombre del archivo, no el nombre crudo.
 */
export function vistaPreviaDeFila(preview: string | null | undefined): VistaPreviaFila | null {
  const crudo = String(preview ?? "").trim();
  if (!crudo) return null;
  const m = /^Archivo:\s*(.+)$/i.exec(crudo);
  if (m) {
    const nombre = m[1]!.trim();
    if (nombre.startsWith("mensaje-de-video.")) return { tipo: "video", texto: "Mensaje de video" };
    if (nombre === "sticker.webp") return { tipo: "texto", texto: "Sticker" };
    if (esNotaDeVoz(nombre)) return { tipo: "voz", texto: "Nota de voz" };
    if (IMAGEN.test(nombre)) return { tipo: "foto", texto: "Foto" };
    return { tipo: "archivo", texto: nombre };
  }
  return { tipo: crudo === "Mensaje de video" ? "video" : "texto", texto: crudo };
}

export type FiltroLista = "todos" | "noleidos" | "directos" | "canales";

export type GruposLista = {
  /** Salas de clientes de servicio (`lib/sala-cliente.ts`). */
  clientes: Channel[];
  /** Salas de proyecto (`proyecto-<id>`). */
  proyectos: Channel[];
  /** Fijados por la persona (la estrella de siempre), en el orden de la lista. */
  fijados: Channel[];
  /** Tus conversaciones en uso: con algo sin leer o con mensajes en los últimos `DIAS_EN_USO` días. */
  recientes: Channel[];
  /** Lo que solo se mira (Adam, 12-12-2026): conversaciones de otros por supervisión y canales de procesos. */
  supervision: Channel[];
  /** Tus conversaciones sin movimiento reciente: no estorban arriba, siguen a la mano. */
  anteriores: Channel[];
  /** Conteos de las fichas, sobre lo que pasa la búsqueda. */
  conteos: { todos: number; noleidos: number; directos: number; canales: number };
};

/** Días sin mensajes tras los que una conversación pasa a «Anteriores». */
export const DIAS_EN_USO = 21;

/** Canales de procesos (avisos de la plataforma), no de conversación: van con la supervisión. */
const CANALES_DE_PROCESO = /^supervisi[oó]n de actividades$/i;

export function esDeSupervision(c: Channel): boolean {
  return Boolean(c.supervised) || CANALES_DE_PROCESO.test(c.name.trim());
}

function ts(c: Channel): number {
  return c.lastMessageAt ? new Date(c.lastMessageAt).getTime() || 0 : 0;
}

/**
 * Arma la lista: búsqueda por nombre o vista previa, ficha de filtro, fijados arriba y el resto del
 * más reciente al más viejo (los que nunca han tenido mensajes quedan al final, en su orden).
 */
export function agruparConversaciones(
  canales: Channel[],
  opciones: { filtro: FiltroLista; consulta: string; fijadosIds: number[]; ahora?: Date },
): GruposLista {
  const q = opciones.consulta.trim().toLowerCase();
  const coincide = (c: Channel) =>
    !q || c.name.toLowerCase().includes(q) || (c.lastMessagePreview ?? "").toLowerCase().includes(q);
  const base = canales.filter(coincide);
  const sinLeer = (c: Channel) => (c.unreadCount ?? 0) > 0;
  const conteos = {
    todos: base.length,
    noleidos: base.filter(sinLeer).length,
    directos: base.filter((c) => c.kind === "DIRECT").length,
    canales: base.filter((c) => c.kind !== "DIRECT").length,
  };
  const pasa = (c: Channel) => {
    switch (opciones.filtro) {
      case "noleidos":
        return sinLeer(c);
      case "directos":
        return c.kind === "DIRECT";
      case "canales":
        return c.kind !== "DIRECT";
      default:
        return true;
    }
  };
  const lista = base.filter(pasa).sort((a, b) => ts(b) - ts(a));
  const fijadosSet = new Set(opciones.fijadosIds);
  const limite = (opciones.ahora ?? new Date()).getTime() - DIAS_EN_USO * 86_400_000;
  const enUso = (c: Channel) => sinLeer(c) || ts(c) >= limite;
  const deClientes = (c: Channel) => esSalaDeCliente(c.slug) || esMesaDeClientes(c.slug) || esSalaDeProyecto(c.slug);
  const fijados = lista.filter((c) => fijadosSet.has(c.id));
  const resto = lista.filter((c) => !fijadosSet.has(c.id));
  return {
    fijados,
    // Las salas de clientes (`servicio-<id>`) van juntas en «Clientes», debajo de lo reciente (Adam 16-12: sin inundar).
    // Los prospectos del sitio (`mesa-clientes`) son la primera fila de esa misma sección: quien todavía no es cliente.
    clientes: [...resto.filter((c) => !esDeSupervision(c) && esMesaDeClientes(c.slug)), ...resto.filter((c) => !esDeSupervision(c) && esSalaDeCliente(c.slug))],
    // Una sala por proyecto (`proyecto-<id>`), también en su propia sección plegable.
    proyectos: resto.filter((c) => !esDeSupervision(c) && esSalaDeProyecto(c.slug)),
    recientes: resto.filter((c) => !esDeSupervision(c) && !deClientes(c) && enUso(c)),
    supervision: resto.filter(esDeSupervision),
    anteriores: resto.filter((c) => !esDeSupervision(c) && !deClientes(c) && !enUso(c)),
    conteos,
  };
}

/** Hora de la fila: «09:38» hoy, «Ayer», «Mié» esta semana y «4 dic» más atrás (hora de México). */
export function horaDeFila(iso: string | null | undefined, ahora: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const zona = "America/Mexico_City";
  const clave = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: zona });
  if (clave(d) === clave(ahora)) {
    return d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zona });
  }
  const ayer = new Date(ahora.getTime() - 24 * 3600 * 1000);
  if (clave(d) === clave(ayer)) return "Ayer";
  const dias = (ahora.getTime() - d.getTime()) / (24 * 3600 * 1000);
  if (dias < 6) {
    const dia = d.toLocaleDateString("es-MX", { weekday: "short", timeZone: zona }).replace(".", "");
    return dia.charAt(0).toUpperCase() + dia.slice(1);
  }
  return d.toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: zona }).replace(".", "");
}

/** Hora de un mensaje en 24 h, hora de México: «09:12». */
export function horaMensaje(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Mexico_City" });
}

/** Separador de día: «Hoy», «Ayer» o «viernes 2 de octubre» (día de México). */
export function etiquetaDia(iso: string, ahora: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const zona = "America/Mexico_City";
  const clave = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: zona });
  if (clave(d) === clave(ahora)) return "Hoy";
  if (clave(d) === clave(new Date(ahora.getTime() - 24 * 3600 * 1000))) return "Ayer";
  // Según la versión de Node/ICU, «viernes, 27 de noviembre» lleva coma; la etiqueta no.
  const largo = d.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: zona }).replace(/,/g, "");
  return largo.charAt(0).toUpperCase() + largo.slice(1);
}

/** Clave de día en México: dos mensajes del mismo día comparten clave. */
export function claveDia(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

/** Dibujo de color de un canal sin foto ni ícono propio y el color de su tinte (los de la maqueta de Chat, 21-12-2026). */
export type GlifoCanal = { clave: "erp-herramientas" | "chat" | "approvals" | "reuniones"; tinte: string };

const CLAVES_OPERATIVAS = ["operaci", "obra", "instal", "mantenim", "servicio", "soporte", "campo", "tecnic", "taller"];

/**
 * El dibujo de cada canal por su tipo; `null` = se queda con sus iniciales. Es la misma regla de las apps
 * (`ChatGlifoRules` en iOS): avisos, general, operativos y privados.
 */
export function glifoDeCanal(c: Pick<Channel, "slug" | "name"> & Partial<Pick<Channel, "kind">>): GlifoCanal | null {
  if (c.kind === "DIRECT") return null;
  const nombre = c.name
    .replace(/#/g, "")
    .trim()
    .normalize("NFD")
    .replace(/\p{Mn}+/gu, "")
    .toLowerCase();
  const slug = (c.slug ?? "").trim().toLowerCase();
  if (slug === "anuncios" || nombre.includes("anuncio") || nombre.includes("aviso")) {
    return { clave: "reuniones", tinte: "#7b5cc4" };
  }
  if (slug === "general" || nombre === "general") return { clave: "chat", tinte: "#3b7ddd" };
  if (CLAVES_OPERATIVAS.some((k) => nombre.includes(k))) return { clave: "erp-herramientas", tinte: "#f08a3c" };
  // Lo privado ya lo dice el candado junto al nombre; aquí solo decide el dibujo si el nombre no dijo nada.
  if (c.kind === "PRIVATE") return { clave: "approvals", tinte: "#2bb3a0" };
  return null;
}
