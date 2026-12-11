import { BadRequestException } from '@nestjs/common';

/**
 * Invitados de fuera en una reunión (Adam, 11-12-2026): «Arturo de Arta Producciones» o alguien del
 * IPADE. Salen en los asistentes, en el contexto de la minuta y en el PDF; no reciben cuenta.
 */
export type InvitadoExterno = {
  nombre: string;
  empresa: string | null;
  puesto: string | null;
  correo: string | null;
};

export const MAX_INVITADOS = 30;
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function texto(v: unknown, max: number): string | null {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  return t ? t.slice(0, max) : null;
}

/** Limpia y valida la lista que manda la pantalla. Quita repetidos por nombre y empresa. */
export function normalizarInvitados(entrada: unknown): InvitadoExterno[] {
  if (!Array.isArray(entrada)) throw new BadRequestException('La lista de invitados no es válida.');
  if (entrada.length > MAX_INVITADOS) throw new BadRequestException(`Máximo ${MAX_INVITADOS} invitados de fuera.`);
  const vistos = new Set<string>();
  const out: InvitadoExterno[] = [];
  for (const crudo of entrada) {
    const o = (crudo ?? {}) as Record<string, unknown>;
    const nombre = texto(o.nombre, 120);
    if (!nombre) throw new BadRequestException('Cada invitado necesita su nombre.');
    const correo = texto(o.correo, 160)?.toLowerCase() ?? null;
    if (correo && !CORREO.test(correo)) throw new BadRequestException(`El correo de ${nombre} no es válido.`);
    const invitado = { nombre, empresa: texto(o.empresa, 120), puesto: texto(o.puesto, 80), correo };
    const llave = `${nombre}|${invitado.empresa ?? ''}`.toLowerCase();
    if (vistos.has(llave)) continue;
    vistos.add(llave);
    out.push(invitado);
  }
  return out;
}

/** Lo que viene guardado en la base (JSON): nunca truena por una fila vieja o rara. */
export function leerInvitados(guardado: unknown): InvitadoExterno[] {
  try {
    return normalizarInvitados(Array.isArray(guardado) ? guardado.filter((g) => g && typeof g === 'object' && (g as { nombre?: unknown }).nombre) : []);
  } catch {
    return [];
  }
}

/** «Arturo Pérez (ARTA Producciones, director)». */
export function describirInvitado(i: InvitadoExterno): string {
  const detalle = [i.empresa, i.puesto].filter(Boolean).join(', ');
  return detalle ? `${i.nombre} (${detalle})` : i.nombre;
}
