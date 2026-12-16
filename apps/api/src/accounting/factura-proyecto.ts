/**
 * «Factura de un proyecto se liga al proyecto» (Adam, lista de verificación del 14-12-2026, punto 3.15).
 *
 * A qué proyecto de la vertiente Proyectos (`OperationalProject`) pertenece una factura:
 *   1. el que se eligió a mano, si es de la empresa;
 *   2. si no, el de la cotización que se factura;
 *   3. si no, el de la actividad que se factura.
 * Una factura suelta queda sin proyecto.
 */
import { BadRequestException } from '@nestjs/common';

type Buscador = { findFirst(args: unknown): Promise<unknown> };

export type PrismaParaFacturaProyecto = {
  operationalProject: Buscador;
  cotizacion: Buscador;
  activity: Buscador;
};

const entero = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export async function resolverProyectoDeFactura(
  prisma: PrismaParaFacturaProyecto,
  e: { companyId: number; proyectoId?: unknown; cotizacionId?: unknown; activityId?: unknown },
): Promise<number | null> {
  const elegido = entero(e.proyectoId);
  if (elegido) {
    const p = await prisma.operationalProject.findFirst({
      where: { id: elegido, companyId: e.companyId },
      select: { id: true },
    });
    if (!p) throw new BadRequestException(`Proyecto no disponible en esta empresa: ${elegido}`);
    return elegido;
  }

  const cotizacionId = entero(e.cotizacionId);
  if (cotizacionId) {
    const c = (await prisma.cotizacion.findFirst({
      where: { id: cotizacionId, companyId: e.companyId },
      select: { proyectoId: true },
    })) as { proyectoId?: number | null } | null;
    if (c?.proyectoId) return c.proyectoId;
  }

  const activityId = entero(e.activityId);
  if (activityId) {
    const a = (await prisma.activity.findFirst({
      where: { id: activityId, companyId: e.companyId },
      select: { projectId: true },
    })) as { projectId?: number | null } | null;
    if (a?.projectId) return a.projectId;
  }

  return null;
}
