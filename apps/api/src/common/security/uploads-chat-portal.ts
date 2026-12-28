/**
 * Archivos del chat (`/uploads/chat/…`) para los portales. Las salas le enseñan al cliente el adjunto de cada mensaje de
 * su carril, pero el filtro de /uploads no conocía esos archivos: el portal de servicio respondía 404 y el de proyectos
 * abría cualquiera con solo tener la liga. Regla: un archivo del chat se abre si va en un mensaje vivo de un carril que
 * ese cliente ve (`externa`), en su propia sala. Los carriles del equipo (Campo, Administración) nunca.
 */
import { claveSucursal, slugDeSala } from '../../servicios/sala-reglas.js';
import type { SesionPortalUploads } from './uploads-portal-servicio.js';

type FiltroAdjunto = {
  attachmentUrl: string;
  deletedAt: null;
  companyId?: number;
  audiencia: { externa: true; clave?: string };
  channel: { slug: string | { startsWith: string } };
};
type BuscaAdjunto = (where: FiltroAdjunto) => Promise<{ channel: { slug: string | null } } | null>;

const entero = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** `/uploads/chat/<archivo>` (o su carpeta de videos o stickers) tal como se guarda en el mensaje, o null si la ruta no es un archivo del chat. */
export function adjuntoDeChat(ruta: string): string | null {
  let limpio = String(ruta ?? '').split(/[?#]/)[0] ?? '';
  try {
    limpio = decodeURIComponent(limpio);
  } catch {
    return null;
  }
  return /^\/chat\/(?:videos\/|stickers\/)?[^/\\]+$/.test(limpio) && !limpio.includes('..') ? `/uploads${limpio}` : null;
}

/** ¿La ruta cae en la carpeta del chat, aunque venga con mayúsculas, codificada o con separadores raros? */
export function esCarpetaDelChat(ruta: string): boolean {
  let limpio = String(ruta ?? '').split(/[?#]/)[0] ?? '';
  try {
    limpio = decodeURIComponent(limpio);
  } catch {
    return true;
  }
  const partes = limpio.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.');
  return partes.some((p) => p.toLowerCase() === 'chat');
}

/** Portal de servicio: el cliente, los carriles externos de su sala; una sucursal, solo el suyo. */
export async function portalServicioPuedeVerAdjunto(ruta: string, p: SesionPortalUploads, buscar: BuscaAdjunto): Promise<boolean> {
  const attachmentUrl = adjuntoDeChat(ruta);
  const companyId = entero(p.companyId);
  const clienteId = entero(p.clienteId);
  if (!attachmentUrl || !companyId || !clienteId) return false;
  const audiencia: FiltroAdjunto['audiencia'] = { externa: true };
  if (p.tipo === 'sucursal') {
    const sucursalId = entero(p.sucursalId);
    if (!sucursalId) return false;
    audiencia.clave = claveSucursal(sucursalId);
  } else if (p.tipo !== 'cliente') {
    return false;
  }
  return Boolean(await buscar({ attachmentUrl, deletedAt: null, companyId, audiencia, channel: { slug: slugDeSala(clienteId) } }));
}

/** Portal de proyectos (`isClient`): solo adjuntos del carril del cliente en la sala de un proyecto suyo. */
export async function portalProyectosPuedeVerAdjunto(
  ruta: string,
  clientId: unknown,
  buscar: BuscaAdjunto,
  esSuProyecto: (proyectoId: number, clientId: number) => Promise<boolean>,
): Promise<boolean> {
  const attachmentUrl = adjuntoDeChat(ruta);
  const cliente = entero(clientId);
  if (!attachmentUrl || !cliente) return false;
  const fila = await buscar({ attachmentUrl, deletedAt: null, audiencia: { externa: true }, channel: { slug: { startsWith: 'proyecto-' } } });
  const proyectoId = entero(/^proyecto-(\d+)$/.exec(fila?.channel.slug ?? '')?.[1]);
  return proyectoId != null && (await esSuProyecto(proyectoId, cliente));
}
