/**
 * Reglas del Resumen de Herramientas (maqueta aprobada el 24-12-2026): quién trae cada pieza, qué estorba para
 * entregar una solicitud y cómo está el kit de cada persona. Puro: no toca la base.
 */
import { diaDePrestamo, diasTarde, textoDiaDePrestamo } from './plazo-prestamo.js';

export type PersonaDeHerramienta = { id: number; nombre: string; avatarUrl: string | null };

/** Para qué se pidió, en las palabras de la plataforma. */
export type ParaQue = { tipo: 'PROYECTO' | 'SERVICIO' | 'OPERATIVO' | 'ACTIVIDAD'; nombre: string | null } | null;

type ConProposito = {
  destino?: string | null;
  proyecto?: { title: string } | null;
  servicioCliente?: { nombre: string } | null;
  activity?: { anNumber: string; titulo: string } | null;
};

export function paraQue(p: ConProposito): ParaQue {
  if (p.proyecto) return { tipo: 'PROYECTO', nombre: p.proyecto.title };
  if (p.servicioCliente) return { tipo: 'SERVICIO', nombre: p.servicioCliente.nombre };
  if (p.activity) return { tipo: 'ACTIVIDAD', nombre: [p.activity.anNumber, p.activity.titulo].filter(Boolean).join(' · ') };
  return p.destino === 'OPERATIVO' ? { tipo: 'OPERATIVO', nombre: null } : null;
}

export type Poseedor = {
  persona: PersonaDeHerramienta;
  /** `APARTADA`: ya se la aprobaron y no ha pasado por ella; la pieza sigue en el almacén. */
  tipo: 'PRESTAMO' | 'KIT' | 'APARTADA';
  prestamoId: number | null;
  /** Día en que vuelve (`AAAA-MM-DD`); el kit no tiene fecha. */
  vuelve: string | null;
  tarde: number;
  para: ParaQue;
};

export type PrestamoVivo = ConProposito & {
  id: number;
  inventoryItemId: number | null;
  status: string;
  expectedReturnDate: Date;
  usuario: PersonaDeHerramienta;
};

export type KitVivo = { inventoryItemId: number; user: PersonaDeHerramienta };

/** Quién trae cada pieza. Lo entregado manda sobre el kit, y el kit sobre lo que solo está apartado. */
export function poseedores(prestamos: readonly PrestamoVivo[], kits: readonly KitVivo[], hoy: string): Map<number, Poseedor> {
  const mapa = new Map<number, Poseedor>();
  const dePrestamo = (p: PrestamoVivo, tipo: 'PRESTAMO' | 'APARTADA') => {
    if (!p.inventoryItemId) return;
    mapa.set(p.inventoryItemId, {
      persona: p.usuario,
      tipo,
      prestamoId: p.id,
      vuelve: diaDePrestamo(p.expectedReturnDate),
      tarde: tipo === 'PRESTAMO' ? diasTarde(p.expectedReturnDate, hoy) : 0,
      para: paraQue(p),
    });
  };
  for (const p of prestamos) if (p.status === 'APPROVED') dePrestamo(p, 'APARTADA');
  for (const k of kits) mapa.set(k.inventoryItemId, { persona: k.user, tipo: 'KIT', prestamoId: null, vuelve: null, tarde: 0, para: null });
  for (const p of prestamos) if (p.status === 'IN_USE') dePrestamo(p, 'PRESTAMO');
  return mapa;
}

/** Qué impide entregar hoy lo que se pide; `null` si la pieza está libre. */
export function estorboParaEntregar(estatusDeLaPieza: string | null | undefined, laTrae: Poseedor | undefined, hoy: string): string | null {
  if (laTrae?.tipo === 'KIT') return `Es del kit de ${laTrae.persona.nombre}`;
  if (laTrae?.tipo === 'PRESTAMO') {
    const dia = textoDiaDePrestamo(laTrae.vuelve);
    return laTrae.tarde > 0
      ? `La trae ${laTrae.persona.nombre} y debía regresarla el ${dia}`
      : `La trae ${laTrae.persona.nombre} hasta ${diaDePrestamo(laTrae.vuelve) === hoy ? 'hoy' : `el ${dia}`}`;
  }
  if (estatusDeLaPieza === 'IN_REPAIR') return 'Está en reparación';
  if (estatusDeLaPieza === 'RETIRED') return 'Ya no está en el inventario';
  if (estatusDeLaPieza === 'ASSIGNED') return 'No está en el almacén';
  return null;
}

export type EstadoDelKit =
  | { clase: 'REPORTES'; cuantos: number }
  | { clase: 'REVISION_VENCIDA'; dia: string }
  | { clase: 'REVISION_PROXIMA'; dia: string }
  | { clase: 'COMPLETO' };

/** Con cuántos días de anticipación se avisa una revisión en el renglón de la persona. */
const DIAS_DE_AVISO = 14;

/** Lo más urgente del kit: lo que la persona reportó, luego la revisión vencida y luego la que viene. */
export function estadoDelKit(kit: { reportes: number; proximaInspeccion: string | null }, hoy: string): EstadoDelKit {
  if (kit.reportes > 0) return { clase: 'REPORTES', cuantos: kit.reportes };
  const dia = kit.proximaInspeccion;
  if (dia && dia < hoy) return { clase: 'REVISION_VENCIDA', dia };
  if (dia && Date.parse(`${dia}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`) <= DIAS_DE_AVISO * 86_400_000) {
    return { clase: 'REVISION_PROXIMA', dia };
  }
  return { clase: 'COMPLETO' };
}
