import type { TrailEntry } from '../common/rbac/hierarchical-approval.js';

/**
 * Atención a solicitudes (Adam, 17-12-2026): Liz no se mide por actividades sino por «qué nivel de
 * atención y respuesta les da en cuanto piden las cosas y se las aprueba o desaprueba».
 *
 * Una solicitud (viático o vehículo) llega a su paso cuando se pide o cuando la aprueba quien va
 * antes en la cadena; se cuenta hasta que ella aprueba o rechaza. Lo que sigue en el primer paso
 * sin decisión suya está pendiente. Entregar tickets (`comprobar`) no cuenta como atender.
 */

export type SolicitudConCadena = {
  tipo: 'viatico' | 'vehiculo';
  id: number;
  solicitadoAt: Date;
  estatus: string;
  approvalStep: number;
  trail: Array<Pick<TrailEntry, 'userId' | 'action' | 'at'> & { role?: string }> | null;
};

export type Atencion = {
  atendidas: number;
  aprobadas: number;
  rechazadas: number;
  /** Horas de la mediana entre que le llega y responde; null sin respuestas. */
  medianaHoras: number | null;
  /** % de respuestas dentro de la meta; null sin respuestas. */
  dentroDeMetaPct: number | null;
  pendientes: number;
  pendientesFueraDeMeta: number;
  masAntiguaHoras: number | null;
  metaHoras: number;
};

const HORA = 3_600_000;
const redondear = (n: number) => Math.round(n * 10) / 10;

function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

export function medirAtencion(
  solicitudes: SolicitudConCadena[],
  opts: { userId: number; ahora: Date; metaHoras: number },
): Atencion {
  const respuestas: number[] = [];
  let aprobadas = 0;
  let rechazadas = 0;
  const esperas: number[] = [];

  for (const s of solicitudes) {
    const cadena = (Array.isArray(s.trail) ? s.trail : []).filter((e) => e && e.action !== 'comprobar');
    const i = cadena.findIndex((e) => Number(e.userId) === opts.userId);
    if (i >= 0) {
      const suya = cadena[i]!;
      const desde = i > 0 ? new Date(cadena[i - 1]!.at) : s.solicitadoAt;
      const horas = (new Date(suya.at).getTime() - desde.getTime()) / HORA;
      if (!Number.isFinite(horas)) continue;
      respuestas.push(Math.max(0, horas));
      if (suya.action === 'reject') rechazadas += 1;
      else aprobadas += 1;
      continue;
    }
    // Desde el 21-12-2026 el primer paso de un viático lo firma el project manager: a ella ya no le espera ahí.
    const enSuPaso = s.tipo === 'vehiculo' && String(s.estatus).toLowerCase() === 'pendiente' && s.approvalStep === 0 && cadena.length === 0;
    if (enSuPaso) esperas.push(Math.max(0, (opts.ahora.getTime() - s.solicitadoAt.getTime()) / HORA));
  }

  const med = mediana(respuestas);
  return {
    atendidas: respuestas.length,
    aprobadas,
    rechazadas,
    medianaHoras: med == null ? null : redondear(med),
    dentroDeMetaPct: respuestas.length
      ? Math.round((respuestas.filter((h) => h <= opts.metaHoras).length / respuestas.length) * 100)
      : null,
    pendientes: esperas.length,
    pendientesFueraDeMeta: esperas.filter((h) => h > opts.metaHoras).length,
    masAntiguaHoras: esperas.length ? redondear(Math.max(...esperas)) : null,
    metaHoras: opts.metaHoras,
  };
}
