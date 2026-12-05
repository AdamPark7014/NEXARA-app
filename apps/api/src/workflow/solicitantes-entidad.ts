/**
 * Quién pidió (o es dueño de) lo que se está aprobando. Lo usa la delegación para que nadie apruebe lo suyo
 * «en nombre de» otra persona. Una consulta por tipo, siempre acotada a la empresa (igual que `entity-summary.ts`).
 *
 * Si no se sabe de quién es (tipo desconocido, o la fila ya no existe) el resultado es `null` y la delegación NO
 * aprueba: sin dueño conocido no se puede garantizar que no sea suyo.
 */
import { companyWhere } from '../common/tenant/tenant-scope.js';
import { canonico, claveEntidad, type EntidadRef } from './entity-summary.js';

type Fila = Record<string, any>;

/** Por tipo: modelo de Prisma, columnas a leer y de dónde salen las personas involucradas. */
const FUENTES: Record<string, { modelo: string; select: Fila; personas: (fila: Fila) => unknown[] }> = {
  COTIZACION: {
    modelo: 'cotizacion',
    select: { id: true, createdById: true, asignadoAId: true },
    personas: (f) => [f.createdById, f.asignadoAId],
  },
  PURCHASE_ORDER: {
    modelo: 'purchaseOrder',
    select: { id: true, createdById: true, requisition: { select: { requestedById: true } } },
    personas: (f) => [f.createdById, f.requisition?.requestedById],
  },
  EXPENSE: {
    modelo: 'expense',
    select: { id: true, usuarioId: true, createdById: true },
    personas: (f) => [f.usuarioId, f.createdById],
  },
  VIATIC: {
    modelo: 'viatico',
    select: { id: true, usuarioId: true, asignadoPorId: true },
    personas: (f) => [f.usuarioId, f.asignadoPorId],
  },
  SALES_PROJECT: {
    modelo: 'salesProject',
    select: { id: true, opportunity: { select: { ownerId: true } } },
    personas: (f) => [f.opportunity?.ownerId],
  },
  ACTIVITY_CLOSURE: {
    modelo: 'activity',
    select: { id: true, responsableId: true, creadoPorId: true, assignees: { select: { userId: true } } },
    personas: (f) => [f.responsableId, f.creadoPorId, ...(f.assignees ?? []).map((a: Fila) => a.userId)],
  },
};

/**
 * `clave de la entidad → ids de las personas involucradas`. Lo que no se encuentre no aparece en el mapa. Si la
 * consulta falla, el error sube: quien la use decide qué hacer (la delegación cierra el paso en vez de dejar pasar).
 */
export async function solicitantesDe(
  prisma: any,
  refs: EntidadRef[],
  companyId: number,
): Promise<Map<string, number[]>> {
  const porTipo = new Map<string, Set<number>>();
  for (const ref of refs) {
    const tipo = canonico(ref.entityType);
    if (!FUENTES[tipo] || !Number.isFinite(ref.entityId)) continue;
    if (!porTipo.has(tipo)) porTipo.set(tipo, new Set());
    porTipo.get(tipo)!.add(ref.entityId);
  }

  const salida = new Map<string, number[]>();
  await Promise.all(
    [...porTipo.entries()].map(async ([tipo, ids]) => {
      const { modelo, select, personas } = FUENTES[tipo];
      const filas: Fila[] = await prisma[modelo].findMany({
        where: { id: { in: [...ids] }, ...companyWhere(companyId) },
        select,
      });
      for (const fila of filas) {
        const involucradas = personas(fila).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        salida.set(claveEntidad(tipo, Number(fila['id'])), involucradas);
      }
    }),
  );
  return salida;
}

/** Las personas involucradas en una entidad; `null` si no se sabe de quién es (no se encontró o el tipo no se conoce). */
export function solicitantesDeEntidad(
  mapa: Map<string, number[]>,
  entityType: string,
  entityId: number,
): number[] | null {
  return mapa.get(claveEntidad(canonico(entityType), entityId)) ?? null;
}
