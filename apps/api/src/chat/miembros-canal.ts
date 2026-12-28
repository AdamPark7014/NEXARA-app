import { ChatChannelKind } from '@prisma/client';
import { SLUG_MESA } from '../ai/mesa-clientes/mesa-clientes.js';
import { esSlugDeSala } from '../servicios/sala-reglas.js';

/**
 * Quién agrega y quién quita gente de un grupo o canal (Adam, 27-12-2026: «puede eliminar miembros… que aparezca agregar
 * al grupo, nada de invitar»). Regla puesta mientras él no diga otra:
 *  - agrega cualquiera que escribe ahí (como siempre);
 *  - quita quien creó el grupo (`owner`) o dirección; a quien lo creó solo lo quita dirección;
 *  - de #general y #anuncios no se quita a nadie: son de toda la empresa;
 *  - en la sala de un cliente o proyecto y en Prospectos la gente entra y sale desde su módulo, no desde aquí.
 */
export type CanalParaGestion = { kind: ChatChannelKind; slug: string | null };
export type QuienGestiona = { id: number; rol: string | null; direccion: boolean; soloLectura: boolean };

const DE_TODA_LA_EMPRESA = new Set(['general', 'anuncios']);

const esGrupo = (c: CanalParaGestion) => c.kind === ChatChannelKind.PUBLIC || c.kind === ChatChannelKind.PRIVATE;
const seGestionaAparte = (c: CanalParaGestion) => esSlugDeSala(c.slug) || c.slug === SLUG_MESA;

export function puedeAgregar(canal: CanalParaGestion, quien: QuienGestiona): boolean {
  return esGrupo(canal) && !quien.soloLectura && !seGestionaAparte(canal);
}

/** Por qué no se puede quitar a esta persona, o `null` si se puede. */
export function motivoParaNoQuitar(canal: CanalParaGestion, quien: QuienGestiona, a: { id: number; rol: string | null }): string | null {
  if (!esGrupo(canal)) return 'De un mensaje directo no se quita a nadie';
  if (canal.slug && DE_TODA_LA_EMPRESA.has(canal.slug)) return 'Este canal es de toda la empresa: no se puede quitar a nadie';
  if (seGestionaAparte(canal)) return 'Aquí la gente entra y sale desde el cliente o el proyecto';
  if (a.id === quien.id) return 'Para salir tú, usa «Salir del grupo»';
  if (quien.direccion) return null;
  if (quien.rol !== 'owner') return 'Solo quien creó el grupo o dirección puede quitar gente';
  return null;
}

export const avisoAgregado = (quien: string, a: string) => `${quien} agregó a ${a}`;
export const avisoQuitado = (quien: string, a: string) => `${quien} quitó a ${a}`;
export const avisoSalio = (quien: string) => `${quien} salió del grupo`;
