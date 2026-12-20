/**
 * Avisos de gastos (plan a 10, ola 2, 20-12-2026). Antes un gasto se autorizaba, rechazaba o pagaba y quien lo pidió no
 * se enteraba hasta abrir la pantalla; los viáticos sí avisaban. Aquí solo el texto y a quién (módulo puro, sin Nest).
 */
export type DecisionGasto = 'approved' | 'rejected' | 'paid' | 'reopened';

export type GastoParaAviso = {
  id: number;
  concepto?: string | null;
  razonGasto?: string | null;
  montoSolicitado?: unknown;
  usuarioId?: number | null;
  createdById?: number | null;
  estatusPago?: string | null;
};

export const TIPO_AVISO_GASTO: Record<DecisionGasto, string> = {
  approved: 'EXPENSE_APPROVED',
  rejected: 'EXPENSE_REJECTED',
  paid: 'EXPENSE_PAID',
  reopened: 'EXPENSE_REOPENED',
};

function pesos(monto: unknown): string {
  const n = Number(monto ?? 0);
  const v = Number.isFinite(n) ? n : 0;
  return `$${v.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** «Cable THW» (el concepto, o la razón si no hay concepto), recortado; vacío si no hay nada. */
function nombre(g: GastoParaAviso): string {
  const t = String(g.concepto || g.razonGasto || '').split(' · Rechazo:')[0].trim();
  return t ? `«${t.length > 60 ? `${t.slice(0, 59)}…` : t}»` : '';
}

export function textoAvisoGasto(
  g: GastoParaAviso,
  decision: DecisionGasto,
  motivo?: string | null,
): { title: string; message: string } {
  const que = ['tu gasto', nombre(g)].filter(Boolean).join(' ');
  const cuanto = pesos(g.montoSolicitado);
  const porque = motivo?.trim() ? `: ${motivo.trim().slice(0, 200)}` : '.';
  switch (decision) {
    case 'approved':
      return { title: 'Gasto autorizado', message: `Se autorizó ${que} de ${cuanto}.` };
    case 'rejected':
      return { title: 'Gasto rechazado', message: `Se rechazó ${que} de ${cuanto}${porque}` };
    case 'paid':
      return { title: 'Gasto pagado', message: `Ya se pagó ${que} de ${cuanto}.` };
    case 'reopened': {
      const a = g.estatusPago === 'Aprobado' ? 'autorizado (se deshizo el pago)' : 'pendiente de autorizar';
      return { title: 'Gasto regresado', message: `Tu ${que.slice(3)} de ${cuanto} volvió a ${a}${porque}` };
    }
  }
}

/** Quién lo pidió y quién lo capturó (si fue otra persona), sin quien decidió y sin repetir. */
export function destinatariosAvisoGasto(g: GastoParaAviso, actorId?: number | null): number[] {
  const actor = Number(actorId) || null;
  const ids = [g.usuarioId, g.createdById].map((x) => Number(x) || null).filter((x): x is number => x != null && x > 0);
  return [...new Set(ids)].filter((id) => id !== actor);
}
