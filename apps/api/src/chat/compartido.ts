import type { Prisma } from '@prisma/client';
import { EXTENSIONES_AUDIO } from './nota-de-voz.js';

/** Lo que se ha mandado en una conversación, por pestañas, como la info de un grupo de WhatsApp (Adam, 27-12-2026). */
export const TIPOS_COMPARTIDO = ['fotos', 'links', 'archivos'] as const;
export type TipoCompartido = (typeof TIPOS_COMPARTIDO)[number];

const FOTO = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif'];
const VIDEO = ['.mp4', '.mov', '.m4v'];
/** Una nota de voz no es ni foto ni archivo. */
const AUDIO = [...EXTENSIONES_AUDIO];

const conExtension = (exts: string[]): Prisma.ChatMessageWhereInput[] =>
  exts.flatMap((e) => [
    { attachmentName: { endsWith: e, mode: 'insensitive' as const } },
    { attachmentUrl: { endsWith: e, mode: 'insensitive' as const } },
  ]);

export function filtroCompartido(tipo: TipoCompartido): Prisma.ChatMessageWhereInput {
  if (tipo === 'fotos') return { attachmentUrl: { not: null }, OR: conExtension([...FOTO, ...VIDEO]) };
  if (tipo === 'links') {
    return { OR: [{ body: { contains: 'https://' } }, { body: { contains: 'http://' } }, { body: { contains: '](/erp/' } }] };
  }
  // `NOT` sobre un nombre nulo no da verdadero en SQL: se pide explícito que el nombre exista o no.
  const negados = [...FOTO, ...VIDEO, ...AUDIO];
  return {
    attachmentUrl: { not: null },
    AND: negados.flatMap((e) => [
      { NOT: { attachmentUrl: { endsWith: e, mode: 'insensitive' as const } } },
      { OR: [{ attachmentName: null }, { NOT: { attachmentName: { endsWith: e, mode: 'insensitive' as const } } }] },
    ]),
  };
}

const termina = (nombre: string | null, url: string | null, exts: string[]) =>
  [nombre, url].some((x) => x != null && exts.some((e) => x.toLowerCase().endsWith(e)));

export function claseDeAdjunto(nombre: string | null, url: string | null): 'foto' | 'video' | 'archivo' | null {
  if (!url) return null;
  if (termina(nombre, url, VIDEO)) return 'video';
  if (termina(nombre, url, FOTO)) return 'foto';
  return 'archivo';
}

/** Los links de un mensaje: ligas del sistema con su título y direcciones sueltas. Las menciones no cuentan. */
export function linksDelMensaje(body: string): Array<{ texto: string; href: string }> {
  const salida: Array<{ texto: string; href: string }> = [];
  const agregar = (texto: string, href: string) => {
    if (!salida.some((l) => l.href === href)) salida.push({ texto, href });
  };
  const resto = body.replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|\/erp\/)[^)\s]+)\)/g, (_todo, texto: string, href: string) => {
    agregar(texto, href);
    return ' ';
  });
  for (const m of resto.matchAll(/https?:\/\/[^\s<>)\]]+/g)) {
    const href = m[0].replace(/[.,;:!?]+$/, '');
    agregar(href.replace(/^https?:\/\/(www\.)?/, ''), href);
  }
  return salida;
}
