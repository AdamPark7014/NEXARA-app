/**
 * «Tu firma»: lo que una persona decidió en el flujo de aprobaciones (`workflow`), por semana de México (lunes a
 * domingo). Reglas puras (sin Prisma ni Nest) para probarlas solas; `MiFirmaService` trae las decisiones.
 *
 * Alcance honesto: solo cuenta las decisiones que quedan en `workflow_approvals`. Lo aprobado por las rutas directas
 * (gastos, viáticos, vehículos, cotizaciones, solicitudes de RH, evidencias) no está aquí todavía.
 */
import { addDaysToKey, workDateKey } from '../common/time/workday.js';
import { diaValido } from './delegacion-aprobaciones.js';

/** Tope de semanas por consulta (media año). */
export const FIRMA_MAX_SEMANAS = 26;
/** Semanas que se devuelven si no se pide un rango (la actual y las 7 anteriores). */
export const FIRMA_SEMANAS_POR_OMISION = 8;
/** Decisiones que se leen como máximo por consulta; más allá se avisa con `truncado`. */
export const FIRMA_MAX_DECISIONES = 5000;

export type DecisionFirma = {
  status: 'APPROVED' | 'REJECTED';
  /** Desde cuándo esperaba su decisión este paso. */
  pendienteDesde: Date;
  decididaAt: Date;
  /** Si decidió por una delegación: de quién. */
  enNombreDeId: number | null;
  /** Quién pidió lo que se decidió (a quién «se destrababa»). */
  solicitanteId: number;
  /** Importe de lo decidido; `null` si el tipo no tiene importe o no se pudo leer. */
  monto: number | null;
  moneda: string;
};

export type ResumenFirma = {
  aprobadas: number;
  rechazadas: number;
  /** Suma en pesos de lo aprobado. Lo que está en otra moneda no se suma: se cuenta en `otraMoneda`. */
  montoAprobado: number;
  montoRechazado: number;
  /** Decisiones sin importe (por ejemplo, cierres de actividad). */
  sinMonto: number;
  /** Decisiones con importe en una moneda distinta de MXN (no entran en los montos). */
  otraMoneda: number;
  /** De las decididas, cuántas fueron «en nombre de» quien delegó. */
  enNombreDe: number;
  /** Personas distintas cuya solicitud se aprobó. */
  personasDestrabadas: number;
  /** Horas promedio que esperaba cada paso antes de su decisión; `null` sin decisiones. */
  esperaPromedioHoras: number | null;
};

export type SemanaFirma = ResumenFirma & { semana: string; hasta: string };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const round1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;

/** El lunes de la semana de un día `AAAA-MM-DD`. */
export function lunesDe(dia: string): string {
  const [y, m, d] = dia.split('-').map(Number);
  const diaSemana = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
  return addDaysToKey(dia, -((diaSemana + 6) % 7));
}

/**
 * El rango pedido, redondeado a semanas completas (lunes a domingo). Sin `hasta` es hoy; sin `desde`, las
 * `FIRMA_SEMANAS_POR_OMISION` semanas que terminan en `hasta`.
 */
export function rangoDeFirma(
  query: { desde?: unknown; hasta?: unknown } | null | undefined,
  hoy: string,
): { ok: true; desde: string; hasta: string; semanas: string[] } | { ok: false; error: string } {
  const hastaPedida = query?.hasta == null || query.hasta === '' ? hoy : diaValido(query.hasta);
  if (!hastaPedida) return { ok: false, error: 'La fecha «hasta» debe ser un día válido (AAAA-MM-DD).' };
  const ultimaSemana = lunesDe(hastaPedida);
  const desdePedida =
    query?.desde == null || query.desde === ''
      ? addDaysToKey(ultimaSemana, -7 * (FIRMA_SEMANAS_POR_OMISION - 1))
      : diaValido(query.desde);
  if (!desdePedida) return { ok: false, error: 'La fecha «desde» debe ser un día válido (AAAA-MM-DD).' };
  if (desdePedida > hastaPedida) return { ok: false, error: 'La fecha «desde» no puede ser posterior a «hasta».' };

  const primera = lunesDe(desdePedida);
  const semanas: string[] = [];
  for (let s = primera; s <= ultimaSemana; s = addDaysToKey(s, 7)) semanas.push(s);
  if (semanas.length > FIRMA_MAX_SEMANAS) {
    return { ok: false, error: `El rango abarca ${semanas.length} semanas; el máximo es ${FIRMA_MAX_SEMANAS}.` };
  }
  return { ok: true, desde: primera, hasta: addDaysToKey(ultimaSemana, 6), semanas };
}

function resumir(decisiones: DecisionFirma[]): ResumenFirma {
  let montoAprobado = 0;
  let montoRechazado = 0;
  let sinMonto = 0;
  let otraMoneda = 0;
  let enNombreDe = 0;
  let espera = 0;
  const personas = new Set<number>();
  for (const d of decisiones) {
    if (d.enNombreDeId != null) enNombreDe++;
    espera += Math.max(0, d.decididaAt.getTime() - d.pendienteDesde.getTime());
    if (d.status === 'APPROVED') personas.add(d.solicitanteId);
    if (d.monto == null) sinMonto++;
    else if (d.moneda.toUpperCase() !== 'MXN') otraMoneda++;
    else if (d.status === 'APPROVED') montoAprobado += d.monto;
    else montoRechazado += d.monto;
  }
  return {
    aprobadas: decisiones.filter((d) => d.status === 'APPROVED').length,
    rechazadas: decisiones.filter((d) => d.status === 'REJECTED').length,
    montoAprobado: round2(montoAprobado),
    montoRechazado: round2(montoRechazado),
    sinMonto,
    otraMoneda,
    enNombreDe,
    personasDestrabadas: personas.size,
    esperaPromedioHoras: decisiones.length ? round1(espera / decisiones.length / 3_600_000) : null,
  };
}

/** Reparte las decisiones por semana de México (todas las semanas del rango salen, aunque sin decisiones). */
export function armarFirma(
  decisiones: DecisionFirma[],
  semanas: string[],
): { semanas: SemanaFirma[]; totales: ResumenFirma } {
  const porSemana = new Map<string, DecisionFirma[]>(semanas.map((s) => [s, []]));
  const incluidas: DecisionFirma[] = [];
  for (const d of decisiones) {
    const lista = porSemana.get(lunesDe(workDateKey(d.decididaAt)));
    if (!lista) continue; // fuera del rango pedido
    lista.push(d);
    incluidas.push(d);
  }
  return {
    semanas: semanas.map((semana) => ({ semana, hasta: addDaysToKey(semana, 6), ...resumir(porSemana.get(semana) ?? []) })),
    totales: resumir(incluidas),
  };
}
