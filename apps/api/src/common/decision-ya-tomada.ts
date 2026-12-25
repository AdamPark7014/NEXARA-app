import { BadRequestException } from '@nestjs/common';

export type DecisionTomada = {
  /** Lo que ya quedó: autorizado (o más adelante, como pagado) o rechazado. */
  autorizada: boolean;
  /** Quién decidió, si se sabe. */
  quien?: { id?: number | null; nombre?: string | null } | null;
};

/**
 * Llega una decisión sobre algo que ya se decidió: la respuesta se perdió y la persona volvió a tocar, o alguien se adelantó.
 * Si quedó como lo pide, no es un error: devuelve el aviso para la pantalla. Si quedó al revés, lo dice con nombre (400).
 */
export function avisoDeDecisionRepetida(
  pide: 'approve' | 'reject',
  tomada: DecisionTomada,
  actorId: number | null | undefined,
  genero: 'o' | 'a' = 'o',
): string {
  const verbo = `${tomada.autorizada ? 'autorizad' : 'rechazad'}`;
  const nombre = tomada.quien?.nombre?.trim();
  const mia = tomada.quien?.id != null && Number(tomada.quien.id) === Number(actorId);
  const deOtro = `Ya l${genero} había ${verbo}o ${nombre}.`;
  const sinNombre = `Ya estaba ${verbo}${genero}.`;
  if (tomada.autorizada === (pide === 'approve')) return nombre && !mia ? deOtro : sinNombre;
  throw new BadRequestException(mia ? `Ya l${genero} habías ${verbo}o.` : nombre ? deOtro : sinNombre);
}

/** El último que autorizó o rechazó, según los pasos que guarda el documento (`approvalTrail`). */
export function quienDecidio(trail: unknown, autorizada: boolean): DecisionTomada['quien'] {
  if (!Array.isArray(trail)) return null;
  const paso = [...trail].reverse().find((t) => t?.action === (autorizada ? 'approve' : 'reject'));
  return paso ? { id: paso.userId, nombre: paso.userName } : null;
}
