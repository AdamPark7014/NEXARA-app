/**
 * Clientes de proyecto: actuales y anteriores (puntos 2.3 y 2.7 de la reestructura).
 *
 * Adam, 13-12-2026: «se le manda la cotización, te la aprueban, te la desaprueban. Si se desaprueba, pues
 * archivas el cliente… Si también un cliente llevamos 1 año con él y ya cortamos contratos, se archiva… en
 * cuanto acabe el proyecto… Dentro de proyectos: proyectos actuales, proyectos anteriores».
 *
 * La regla vive aquí para la web y las apps. Dos de los tres casos se calculan solos, así nadie tiene que
 * acordarse de archivar y el cliente vuelve a «actuales» en cuanto se le arma otra cotización o se le abre otro
 * proyecto:
 *   - todos sus proyectos terminaron o se cancelaron, y no hay cotización en juego;
 *   - no tiene proyecto y su cotización se rechazó.
 * El tercero (se cortó el contrato) es una decisión: es el «Inactivo» del padrón, que solo pone dirección general.
 *
 * No trae nombres ni montos: es un dato del cliente, no de un proyecto, y se cruza con el padrón que cada quien
 * puede listar.
 */
import type { Prisma } from '@prisma/client';
import { esEstadoCerrado } from './proyecto-estado.js';
import { isInactiveClientStatus } from '../ventas/client-permissions.js';

export type GrupoCliente = 'ACTUAL' | 'ANTERIOR';
export type MotivoAnterior = 'ARCHIVADO' | 'PROYECTOS_TERMINADOS' | 'COTIZACION_RECHAZADA';

export type Situacion = { grupo: GrupoCliente; motivo: MotivoAnterior | null; texto: string | null };

export type SituacionCliente = Situacion & { salesClientId: number; serviceClientId: number | null };

const ACTUAL: Situacion = { grupo: 'ACTUAL', motivo: null, texto: null };

/** Cotización todavía en juego: se está armando o el cliente no ha contestado. */
const EN_JUEGO = ['DRAFT', 'SENT'];

export function situacionDelCliente(c: {
  /** «Inactivo» en el padrón: archivado a mano. */
  inactivo: boolean;
  /** Estado de cada proyecto del cliente (sin los borrados). */
  proyectos: readonly string[];
  /** Estado de cada cotización del cliente (sin las borradas). */
  cotizaciones: readonly string[];
}): Situacion {
  if (c.inactivo) return { grupo: 'ANTERIOR', motivo: 'ARCHIVADO', texto: 'Archivado' };
  if (c.proyectos.some((estado) => !esEstadoCerrado(estado))) return ACTUAL;
  if (c.cotizaciones.some((estado) => EN_JUEGO.includes(estado))) return ACTUAL;

  if (c.proyectos.length) {
    const uno = c.proyectos.length === 1;
    const cancelados = c.proyectos.every((estado) => estado === 'CANCELLED');
    const texto = cancelados
      ? uno
        ? 'Su proyecto se canceló'
        : 'Sus proyectos se cancelaron'
      : uno
        ? 'Su proyecto ya terminó'
        : 'Sus proyectos ya terminaron';
    return { grupo: 'ANTERIOR', motivo: 'PROYECTOS_TERMINADOS', texto };
  }

  // Sin proyecto: la aprobada es un proyecto por abrirse; la que solo venció todavía admite seguimiento.
  if (c.cotizaciones.includes('APPROVED')) return ACTUAL;
  const rechazadas = c.cotizaciones.filter((estado) => estado === 'REJECTED').length;
  if (rechazadas) {
    return {
      grupo: 'ANTERIOR',
      motivo: 'COTIZACION_RECHAZADA',
      texto: rechazadas === 1 ? 'Su cotización no se aprobó' : 'Sus cotizaciones no se aprobaron',
    };
  }
  return ACTUAL;
}

type PrismaDeSituaciones = {
  salesClient: {
    findMany(args: unknown): Promise<Array<{ id: number; status: string | null; serviceClientId: number | null }>>;
  };
  operationalProject: { findMany(args: unknown): Promise<Array<{ clientId: number; status: string }>> };
  cotizacion: { findMany(args: unknown): Promise<Array<{ salesClientId: number | null; status: string }>> };
};

function agrupar<T>(filas: readonly T[], clave: (fila: T) => number | null): Map<number, T[]> {
  const porId = new Map<number, T[]>();
  for (const fila of filas) {
    const id = clave(fila);
    if (id == null) continue;
    const lista = porId.get(id);
    if (lista) lista.push(fila);
    else porId.set(id, [fila]);
  }
  return porId;
}

/** La situación de cada cliente de proyecto de la empresa: los «Proyecto» del padrón y los que ya tienen un proyecto. */
export async function cargarSituaciones(prisma: unknown, companyId: number): Promise<SituacionCliente[]> {
  const db = prisma as PrismaDeSituaciones;
  const clientes = await db.salesClient.findMany({
    where: {
      companyId,
      OR: [
        { sectors: { some: { sector: 'PROYECTO' } } },
        { serviceClient: { operationalProjects: { some: { deletedAt: null } } } },
      ],
    } satisfies Prisma.SalesClientWhereInput,
    select: { id: true, status: true, serviceClientId: true } satisfies Prisma.SalesClientSelect,
    orderBy: { id: 'asc' },
  });
  if (!clientes.length) return [];

  const deOperacion = [...new Set(clientes.map((c) => c.serviceClientId).filter((id): id is number => id != null))];
  const proyectos = deOperacion.length
    ? await db.operationalProject.findMany({
        where: { companyId, deletedAt: null, clientId: { in: deOperacion } } satisfies Prisma.OperationalProjectWhereInput,
        select: { clientId: true, status: true } satisfies Prisma.OperationalProjectSelect,
      })
    : [];
  const cotizaciones = await db.cotizacion.findMany({
    where: { companyId, deletedAt: null, salesClientId: { in: clientes.map((c) => c.id) } } satisfies Prisma.CotizacionWhereInput,
    select: { salesClientId: true, status: true } satisfies Prisma.CotizacionSelect,
  });

  const proyectosDe = agrupar(proyectos, (p) => p.clientId);
  const cotizacionesDe = agrupar(cotizaciones, (c) => c.salesClientId);

  return clientes.map((c) => ({
    salesClientId: c.id,
    serviceClientId: c.serviceClientId,
    ...situacionDelCliente({
      inactivo: isInactiveClientStatus(c.status),
      proyectos: (c.serviceClientId != null ? proyectosDe.get(c.serviceClientId) ?? [] : []).map((p) => p.status),
      cotizaciones: (cotizacionesDe.get(c.id) ?? []).map((q) => q.status),
    }),
  }));
}
