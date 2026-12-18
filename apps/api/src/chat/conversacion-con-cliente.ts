import { esSlugDeSala } from '../servicios/sala-reglas.js';
import { SLUG_MESA } from '../ai/mesa-clientes/mesa-clientes.js';

/**
 * ¿Hay un cliente en esta conversación? (Adam, 18-12-2026: «para que se pueda hacer una llamada grupal… solo deben
 * de ser trabajadores internos de la empresa».) Cuenta como cliente: la sala de un cliente, la mesa de prospectos,
 * un carril que ve el cliente o una cuenta con papel de cliente. Ahí la pantalla no ofrece llamar al grupo; al
 * cliente se le invita aparte, con su cuenta principal (`llamadas/invitar-cliente.ts`).
 */
export function conversacionConCliente(c: { slug: string | null; carrilesExternos: number; miembrosCliente: number }): boolean {
  return esSlugDeSala(c.slug) || c.slug === SLUG_MESA || c.carrilesExternos > 0 || c.miembrosCliente > 0;
}
