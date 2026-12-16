/**
 * Clientes de proyecto: actuales, programados y anteriores (puntos 2.3 y 2.7 de la reestructura).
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
 * Adam, 16-12-2026: «que sea como actuales, programados y anteriores». Programado: lo único vivo que tiene es un
 * proyecto planeado que todavía no arranca, o una cotización aprobada a la que falta abrirle su proyecto. En cuanto
 * un proyecto arranca pasa a actuales; una app que no conoce «PROGRAMADO» lo deja en actuales.
 *
 * No trae nombres ni montos: es un dato del cliente, no de un proyecto, y se cruza con el padrón que cada quien
 * puede listar.
 */
import type { Prisma } from '@prisma/client';
import { esEstadoCerrado } from './proyecto-estado.js';
import { isInactiveClientStatus } from '../ventas/client-permissions.js';

export type GrupoCliente = 'ACTUAL' | 'PROGRAMADO' | 'ANTERIOR';
export type MotivoAnterior = 'ARCHIVADO' | 'PROYECTOS_TERMINADOS' | 'COTIZACION_RECHAZADA';

export type Situacion = { grupo: GrupoCliente; motivo: MotivoAnterior | null; texto: string | null };

export type SituacionCliente = Situacion & { salesClientId: number; serviceClientId: number | null };

const ACTUAL: Situacion = { grupo: 'ACTUAL', motivo: null, texto: null };

/** Cotización todavía en juego: se está armando o el cliente no ha contestado. */
const EN_JUEGO = ['DRAFT', 'SENT'];

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «5 ene 2027» de una fecha de solo día (se guarda a medianoche UTC); sin depender del ICU del servidor. */
function dia(fecha: Date): string {
  return `${fecha.getUTCDate()} ${MESES[fecha.getUTCMonth()]} ${fecha.getUTCFullYear()}`;
}

function programado(planeados: number, arranque: Date | null | undefined): Situacion {
  const valido = arranque instanceof Date && Number.isFinite(arranque.getTime());
  const texto = !valido
    ? planeados === 1
      ? 'Su proyecto aún no arranca'
      : 'Sus proyectos aún no arrancan'
    : `${planeados === 1 ? 'Su proyecto' : 'Su próximo proyecto'} arranca el ${dia(arranque)}`;
  return { grupo: 'PROGRAMADO', motivo: null, texto };
}

export function situacionDelCliente(c: {
  /** «Inactivo» en el padrón: archivado a mano. */
  inactivo: boolean;
  /** Estado de cada proyecto del cliente (sin los borrados). */
  proyectos: readonly string[];
  /** Estado de cada cotización del cliente (sin las borradas). */
  cotizaciones: readonly string[];
  /** Inicio planeado del primero de sus proyectos que todavía no arrancan. */
  arranquePlaneado?: Date | null;
}): Situacion {
  if (c.inactivo) return { grupo: 'ANTERIOR', motivo: 'ARCHIVADO', texto: 'Archivado' };
  const vivos = c.proyectos.filter((estado) => !esEstadoCerrado(estado));
  if (vivos.some((estado) => estado !== 'PLANNED')) return ACTUAL;
  if (vivos.length) return programado(vivos.length, c.arranquePlaneado);
  if (!c.proyectos.length && c.cotizaciones.includes('APPROVED')) {
    return { grupo: 'PROGRAMADO', motivo: null, texto: 'Cotización aprobada: falta abrir su proyecto' };
  }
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

  // Sin proyecto, la que solo venció todavía admite seguimiento (la aprobada ya salió arriba como programado).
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
  operationalProject: { findMany(args: unknown): Promise<Array<{ clientId: number; status: string; startDate?: Date | null }>> };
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
        select: { clientId: true, status: true, startDate: true } satisfies Prisma.OperationalProjectSelect,
      })
    : [];
  const cotizaciones = await db.cotizacion.findMany({
    where: { companyId, deletedAt: null, salesClientId: { in: clientes.map((c) => c.id) } } satisfies Prisma.CotizacionWhereInput,
    select: { salesClientId: true, status: true } satisfies Prisma.CotizacionSelect,
  });

  const proyectosDe = agrupar(proyectos, (p) => p.clientId);
  const cotizacionesDe = agrupar(cotizaciones, (c) => c.salesClientId);

  return clientes.map((c) => {
    const suyos = c.serviceClientId != null ? proyectosDe.get(c.serviceClientId) ?? [] : [];
    const arranques = suyos
      .filter((p) => p.status === 'PLANNED' && p.startDate instanceof Date)
      .map((p) => (p.startDate as Date).getTime())
      .sort((a, b) => a - b);
    return {
      salesClientId: c.id,
      serviceClientId: c.serviceClientId,
      ...situacionDelCliente({
        inactivo: isInactiveClientStatus(c.status),
        proyectos: suyos.map((p) => p.status),
        cotizaciones: (cotizacionesDe.get(c.id) ?? []).map((q) => q.status),
        arranquePlaneado: arranques.length ? new Date(arranques[0]!) : null,
      }),
    };
  });
}
