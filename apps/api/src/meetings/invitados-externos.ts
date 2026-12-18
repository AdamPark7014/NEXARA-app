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
  /**
   * Cuenta principal del cliente de servicio invitado (18-12-2026). Solo la pone el servidor al invitar a un
   * cliente (`llamadas/invitar-cliente.service.ts`); lo que manda la pantalla nunca la trae.
   */
  clienteId?: number;
};

export const MAX_INVITADOS = 30;
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function texto(v: unknown, max: number): string | null {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  return t ? t.slice(0, max) : null;
}

const llaveDe = (i: Pick<InvitadoExterno, 'nombre' | 'empresa'>) => `${i.nombre}|${i.empresa ?? ''}`.toLowerCase();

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
    const llave = llaveDe(invitado);
    if (vistos.has(llave)) continue;
    vistos.add(llave);
    out.push(invitado);
  }
  return out;
}

function clienteGuardado(v: unknown): number | undefined {
  const n = Number((v as { clienteId?: unknown } | null)?.clienteId);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/** Lo que viene guardado en la base (JSON): nunca truena por una fila vieja o rara. Conserva al cliente invitado. */
export function leerInvitados(guardado: unknown): InvitadoExterno[] {
  try {
    const filas = Array.isArray(guardado) ? guardado.filter((g) => g && typeof g === 'object' && (g as { nombre?: unknown }).nombre) : [];
    const clientes = new Map<string, number>();
    for (const g of filas) {
      const id = clienteGuardado(g);
      const o = g as { nombre?: unknown; empresa?: unknown };
      if (id) clientes.set(llaveDe({ nombre: texto(o.nombre, 120) ?? '', empresa: texto(o.empresa, 120) }), id);
    }
    return normalizarInvitados(filas).map((i) => {
      const id = clientes.get(llaveDe(i));
      return id ? { ...i, clienteId: id } : i;
    });
  } catch {
    return [];
  }
}

/**
 * La pantalla manda la lista sin `clienteId`: se conserva el de los que ya estaban (mismo nombre y empresa). Así
 * editar la lista no borra a un cliente invitado, y nadie puede dar de alta a un cliente escribiendo su id.
 */
export function conservarClientes(nueva: InvitadoExterno[], guardada: InvitadoExterno[]): InvitadoExterno[] {
  const clientes = new Map(guardada.filter((g) => g.clienteId).map((g) => [llaveDe(g), g.clienteId!]));
  return nueva.map(({ clienteId: _ignorado, ...i }) => {
    const id = clientes.get(llaveDe(i));
    return id ? { ...i, clienteId: id } : i;
  });
}

/** «Arturo Pérez (ARTA Producciones, director)». */
export function describirInvitado(i: InvitadoExterno): string {
  const detalle = [i.empresa, i.puesto].filter(Boolean).join(', ');
  return detalle ? `${i.nombre} (${detalle})` : i.nombre;
}
