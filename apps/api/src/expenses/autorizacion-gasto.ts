/**
 * Quién puede autorizar un gasto a mano (FIN-08 de la auditoría por perfiles, plan de finanzas
 * Ola A, aprobado por Adam el 04-12-2026).
 *
 * - Nadie autoriza un gasto suyo: ni el que lo pidió ni el que lo registró (dirección incluida;
 *   otra persona de dirección lo autoriza).
 * - Más de $5,000 lo autoriza dirección. Es el mismo tope que dispara el flujo «Aprobación de gasto
 *   operativo» (`workflow/auto-approval.service.ts`): autorizar a mano ya no se lo salta.
 * - Rechazar no se limita: frenar un gasto nunca saca dinero.
 *
 * El flujo de aprobación (`onWorkflowApproved`) no pasa por aquí: sus pasos ya dicen quién firma.
 */
export const TOPE_GASTO_SIN_DIRECCION = 5000;

export type GastoPorAutorizar = {
  usuarioId: number | null;
  createdById: number | null;
  montoSolicitado: unknown;
};

export type QuienAutoriza = { id: number | null | undefined; esDireccion: boolean };

export function motivoParaNoAutorizar(gasto: GastoPorAutorizar, actor: QuienAutoriza): string | null {
  const id = Number(actor.id) || null;
  if (id && (id === gasto.usuarioId || id === gasto.createdById)) {
    return 'Nadie autoriza un gasto suyo: pídele a otra persona que lo autorice';
  }
  const monto = Number(gasto.montoSolicitado ?? 0);
  if (Number.isFinite(monto) && monto > TOPE_GASTO_SIN_DIRECCION && !actor.esDireccion) {
    return `Los gastos de más de $${TOPE_GASTO_SIN_DIRECCION.toLocaleString('es-MX')} los autoriza dirección`;
  }
  return null;
}
