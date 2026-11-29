/**
 * ¿Quién aprobó de verdad? Cuando un paso del flujo de aprobación trae una condición automática («[AUTO] …»), el
 * flujo lo aprueba solo y, para cerrar, publica el evento con el nombre de quien pidió el trámite (`startedById`).
 * Quien escucha ese evento (`onWorkflowApproved` de viáticos y de gastos) recibe a la persona que pidió el dinero como
 * si fuera quien lo aprobó. En el historial eso diría «Ana · lo aprobó» cuando nadie la aprobó: fue el flujo.
 *
 * Esto lee el último paso aprobado del flujo de ese registro y dice si lo dio el sistema solo. Es de solo lectura y
 * nunca lanza: ante cualquier duda (sin tabla, sin fila, error de la base) responde `false` y el cambio se anota como
 * siempre, con su autor.
 */
import { companyWhere } from '../tenant/tenant-scope.js';

/** Lo único que se necesita de la base. */
export type FuenteDeAprobaciones = { workflowApproval: { findFirst(args: any): PromiseLike<any> } };

/** Cómo marca `WorkflowService` lo que aprueba solo: `[AUTO] <condición>` en el comentario del paso. */
const MARCA_AUTOMATICA = '[AUTO]';

/** Lo que se anota en el historial cuando lo aprobó el flujo solo (origen `sistema`, sin autor). */
export const NOTA_APROBADO_POR_EL_FLUJO = 'El flujo de aprobación lo aprobó solo.';

export async function aprobadoPorElFlujoSolo(
  prisma: FuenteDeAprobaciones | null | undefined,
  registro: { entityType: string; entityId: number; companyId: number | null | undefined },
): Promise<boolean> {
  try {
    if (!prisma || !registro.companyId) return false;
    const ultima = await prisma.workflowApproval.findFirst({
      where: {
        status: 'APPROVED',
        instance: {
          entityType: registro.entityType,
          entityId: registro.entityId,
          isComplete: true,
          isCancelled: false,
          ...companyWhere(registro.companyId),
        },
      },
      orderBy: [{ decidedAt: 'desc' }, { id: 'desc' }],
      select: {
        comments: true,
        decidedById: true,
        step: { select: { autoApproveCondition: true } },
        instance: { select: { startedById: true } },
      },
    });
    if (!ultima) return false;
    const comentario = String(ultima.comments ?? '').trim();
    // Las tres señales juntas: el comentario lo escribe el flujo, el paso tiene condición automática y quien «decidió»
    // es quien pidió (así guarda el flujo la aprobación que da solo). Una persona que escribiera «[AUTO]» en su
    // comentario no basta: además tendría que ser quien pidió y aprobar un paso con condición automática.
    return (
      comentario.startsWith(MARCA_AUTOMATICA) &&
      String(ultima.step?.autoApproveCondition ?? '').trim() !== '' &&
      ultima.decidedById != null &&
      ultima.decidedById === ultima.instance?.startedById
    );
  } catch {
    return false;
  }
}
