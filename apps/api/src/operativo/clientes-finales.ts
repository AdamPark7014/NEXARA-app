import { normalizar } from '../ai/asistente/nombres.js';
import { clientesParecidos, explicarParecido } from '../ventas/clientes-parecidos.js';

/** Clientes finales: cómo se buscan, qué fue lo último con cada uno y si ya existe el que se quiere dar de alta. */

/** Una venta cancelada se ve en la ficha, pero no cuenta como venta. */
export const VENTAS_CANCELADAS = ['Cancelada', 'Cancelado', 'Rechazada'];

type Buscable = { nombre: string; contacto?: string | null; telefono?: string | null; correo?: string | null; rfc?: string | null };

/** Sin acentos ni mayúsculas, con las palabras en cualquier orden; un teléfono se encuentra aunque lleve espacios. */
export function coincideCliente(c: Buscable, buscar: string): boolean {
  const palabras = normalizar(buscar).split(' ').filter(Boolean);
  if (!palabras.length) return true;
  const digitos = buscar.replace(/\D/g, '');
  if (digitos.length >= 4 && /^[\d\s()+.-]+$/.test(buscar.trim())) return (c.telefono ?? '').replace(/\D/g, '').includes(digitos);
  const texto = normalizar([c.nombre, c.contacto, c.correo, c.rfc].filter(Boolean).join(' '));
  return palabras.every((p) => texto.includes(p));
}

export type UltimoMovimiento = { que: 'venta' | 'cotizacion'; fecha: Date; estado: string };

type VentaCorta = { estatus: string; fechaFinalizacion: Date | null; fechaAsignacion: Date };
type CotizacionCorta = { status: string; sentAt: Date | null; createdAt: Date };

/** Lo más reciente con ese cliente, para decirlo en su renglón. Una venta terminada cuenta desde que se terminó. */
export function ultimoMovimiento(venta: VentaCorta | null | undefined, cotizacion: CotizacionCorta | null | undefined): UltimoMovimiento | null {
  const v = venta ? { que: 'venta' as const, fecha: venta.fechaFinalizacion ?? venta.fechaAsignacion, estado: venta.estatus } : null;
  const c = cotizacion ? { que: 'cotizacion' as const, fecha: cotizacion.sentAt ?? cotizacion.createdAt, estado: cotizacion.status } : null;
  if (!v || !c) return v ?? c;
  return c.fecha > v.fecha ? c : v;
}

/** Primero lo que sigue abierto; después, de lo más nuevo a lo más viejo (por fecha: las que se pasaron de otro lado traen folios revueltos). */
export function ventasEnOrden<T extends { abierta: boolean; fechaAsignacion: Date; fechaFinalizacion: Date | null }>(ventas: T[]): T[] {
  const dia = (v: T) => (v.fechaFinalizacion ?? v.fechaAsignacion).getTime();
  return [...ventas].sort((a, b) => Number(b.abierta) - Number(a.abierta) || dia(b) - dia(a));
}

type FichaFinal = { id: number; nombre: string; contacto: string | null; rfc: string | null; archivadoAt: Date | null };

export type ClienteFinalParecido = {
  id: number;
  nombre: string;
  contacto: string | null;
  archivado: boolean;
  porque: string;
  /** El mismo nombre o RFC: casi seguro es el mismo. */
  seguro: boolean;
};

/** Los que se parecen a lo que se va a dar de alta. Solo avisa: la persona decide. */
export function finalesParecidos(alta: { nombre: string; rfc?: string | null; excluirId?: number | null }, padron: FichaFinal[]): ClienteFinalParecido[] {
  const fichas = padron.map((c) => ({ id: c.id, name: c.nombre, taxId: c.rfc, ficha: c }));
  return clientesParecidos(alta, fichas, 3).map(({ cliente, motivo, confianza }) => ({
    id: cliente.id,
    nombre: cliente.ficha.nombre,
    contacto: cliente.ficha.contacto,
    archivado: cliente.ficha.archivadoAt !== null,
    porque: explicarParecido(motivo),
    seguro: confianza === 'alta',
  }));
}

/** El mismo nombre escrito igual, sin contar acentos, mayúsculas ni puntos. */
export const mismoNombre = (a: string, b: string): boolean => normalizar(a) === normalizar(b);
