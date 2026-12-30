/**
 * Reparto de un viático entre varias actividades.
 *
 * Un mismo viaje cubre varias actividades de clientes distintos —dos servicios
 * en la misma salida, la gasolina es una sola—. Hasta ahora el costo entero
 * caía sobre `Viatico.actividadId`: un proyecto pagaba de más y el otro de
 * menos, y el P&L por proyecto mentía sin que nada avisara.
 *
 * La regla que sostiene todo lo demás: **la suma de las partes es exactamente
 * el total del viático**. Ni más (el costo se duplicaría) ni menos (se
 * perdería). Se comprueba aquí, en centavos enteros, porque en coma flotante
 * 0.1 + 0.2 no es 0.3 y un reparto legítimo sería rechazado.
 *
 * Este módulo es puro a propósito: no toca Prisma ni Nest, así que la regla se
 * puede probar sola y el servicio solo añade el aislamiento por empresa.
 */
import { pesos as enPesos } from '../gestion-viaticos/comprobacion-tickets.js';
import { CAMPOS_PAPEL, repetidosDeFilas, type FilaPapel } from '../gestion-viaticos/mismo-gasto.js';

type TicketDeLiquidacion = { estado?: string; monto: unknown } & Partial<Omit<FilaPapel, 'estado' | 'monto'>>;

export type ParteEntrada = {
  actividadId?: number | string | null;
  monto?: number | string | null;
  nota?: string | null;
};

export type Parte = {
  actividadId: number;
  monto: number;
  nota: string | null;
};

/** Importe → centavos enteros. Redondea al centavo más cercano. */
export function aCentavos(valor: unknown): number {
  const n =
    typeof valor === 'object' && valor && 'toNumber' in (valor as object)
      ? (valor as { toNumber: () => number }).toNumber()
      : Number(valor);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}

const pesos = (centavos: number) =>
  `$${(centavos / 100).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/**
 * Limpia la entrada del cliente. No valida la suma — eso es `validarReparto`,
 * para que el error pueda decir a la vez qué partes hay y cuánto falta.
 */
export function normalizarPartes(raw: unknown): Parte[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    throw new Error('El reparto debe ser una lista de partes (actividad y monto).');
  }
  return raw.map((entrada: ParteEntrada, i) => {
    const actividadId = Number(entrada?.actividadId);
    if (!Number.isInteger(actividadId) || actividadId <= 0) {
      throw new Error(
        `La parte ${i + 1} del reparto no indica a qué actividad se carga: elige una actividad.`,
      );
    }
    const monto = Number(entrada?.monto);
    if (!Number.isFinite(monto)) {
      throw new Error(
        `La parte ${i + 1} del reparto no trae un importe válido: captura cuánto carga esa actividad.`,
      );
    }
    const nota = typeof entrada?.nota === 'string' ? entrada.nota.trim().slice(0, 255) : '';
    return { actividadId, monto, nota: nota || null };
  });
}

export type ResultadoReparto = { ok: true } | { ok: false; mensaje: string };

/**
 * La suma de las partes tiene que cuadrar con el total, al centavo.
 *
 * Devuelve el fallo en vez de lanzarlo para que quien llame decida el tipo de
 * excepción; el texto ya viene listo para enseñarse junto al campo.
 */
export function validarReparto(partes: Parte[], total: unknown): ResultadoReparto {
  if (partes.length === 0) return { ok: true };

  const totalCent = aCentavos(total);
  if (!Number.isFinite(totalCent) || totalCent <= 0) {
    return {
      ok: false,
      mensaje: 'El viático no tiene un monto válido, así que no hay nada que repartir.',
    };
  }

  if (partes.length === 1) {
    // Una sola parte no es un reparto: es el viático de siempre. Se permite
    // igual —simplifica la pantalla— pero tiene que cuadrar como cualquier otro.
  }

  const vistas = new Set<number>();
  for (const parte of partes) {
    if (vistas.has(parte.actividadId)) {
      return {
        ok: false,
        mensaje:
          `La actividad #${parte.actividadId} aparece dos veces en el reparto: ` +
          'junta las dos partes en una sola con el monto sumado.',
      };
    }
    vistas.add(parte.actividadId);

    const cent = aCentavos(parte.monto);
    if (!Number.isFinite(cent) || cent <= 0) {
      return {
        ok: false,
        mensaje:
          `La parte de la actividad #${parte.actividadId} es de ${pesos(cent || 0)}: ` +
          'cada parte tiene que ser mayor que cero; si esa actividad no carga nada, quítala del reparto.',
      };
    }
  }

  const sumaCent = partes.reduce((acc, p) => acc + aCentavos(p.monto), 0);
  if (sumaCent === totalCent) return { ok: true };

  const diferencia = totalCent - sumaCent;
  const falta = diferencia > 0;
  return {
    ok: false,
    mensaje:
      `El reparto suma ${pesos(sumaCent)} y el viático es de ${pesos(totalCent)}, así que ` +
      `${falta ? 'faltan' : 'sobran'} ${pesos(Math.abs(diferencia))}: ` +
      `${falta ? 'reparte lo que falta' : 'baja alguna parte'} o corrige el monto del viático.`,
  };
}

/** Estado del anticipo: qué se entregó, qué se comprobó y quién le debe a quién. */
export type ResumenLiquidacion = {
  /** Lo autorizado a entregar; mientras no haya resolución, lo solicitado. */
  entregado: number;
  /** Suma de tickets entregados. `null` = todavía nadie comprobó nada. */
  comprobado: number | null;
  /** entregado − comprobado. `null` mientras no haya comprobación. */
  saldo: number | null;
  /** CUADRADO | POR_DEVOLVER (sobró dinero) | POR_REEMBOLSAR (gastó de más) | SIN_COMPROBAR */
  estado: 'SIN_COMPROBAR' | 'CUADRADO' | 'POR_DEVOLVER' | 'POR_REEMBOLSAR';
  /**
   * Tickets ya subidos que esperan la revisión de la gestora. No cuentan en `comprobado` (ese es el costo firme), pero
   * quien los subió necesita verlos: sin esto el saldo «no bajaba» y parecía que los tickets se habían perdido
   * (Antonio, 21-12-2026). Siempre presente (0 si no hay).
   */
  enRevision: number;
  /** Cuántos tickets esperan revisión. */
  ticketsEnRevision: number;
  /**
   * Tickets por el mismo importe que otro que no están en `enRevision`: no suman hasta que una persona diga que son otro
   * gasto. Se restan aquí, y no en cada app, para que las versiones ya instaladas tampoco cuenten doble o triple.
   */
  ticketsSinConfirmar: number;
  /**
   * En qué va, para la lista y los filtros: FALTA (a quien gastó le falta subir), EN_REVISION (ya subió todo y falta que
   * administración lo revise) o COMPLETA (lo aprobado cubre lo entregado). La lista miraba solo la foto vieja del viático y
   * decía «Falta comprobar» aunque los tickets ya estuvieran aprobados (22-12-2026).
   */
  comprobacion: 'FALTA' | 'EN_REVISION' | 'COMPLETA';
  /** Lo que falta por subir, en pesos: lo entregado menos lo aprobado y lo que está en revisión. */
  faltaComprobar: number;
  /** «Comprobado $500.00 de $1,000.00 · En revisión $250.00 · Falta $250.00»: la misma frase en la web y en las apps. */
  desglose: string;
};

/** Cuánto va de cuánto (Adam, 22-12-2026: no se veía «de cuánto cuánto se aprueba»). Todo en pesos. */
export function desgloseComprobacion(v: { entregado: number; aprobado: number; enRevision: number; ticketsSinConfirmar?: number }): string {
  const [e, a, r] = [v.entregado, v.aprobado, v.enRevision].map((x) => aCentavos(x) || 0);
  const diferencia = e - a - r;
  // Sin nada comprobado ni en revisión, «Comprobado $0.00 de $260.00 · Falta $260.00» decía lo mismo tres veces.
  const nada = a <= 0 && r <= 0 && diferencia > 0;
  const partes = nada ? [`Faltan ${enPesos(diferencia / 100)} por comprobar`] : [`Comprobado ${enPesos(a / 100)} de ${enPesos(e / 100)}`];
  if (r > 0) partes.push(`En revisión ${enPesos(r / 100)}`);
  if (diferencia > 0 && !nada) partes.push(`Falta ${enPesos(diferencia / 100)}`);
  if (diferencia < 0) partes.push(`${enPesos(-diferencia / 100)} de más`);
  const n = v.ticketsSinConfirmar ?? 0;
  if (n > 0) partes.push(n === 1 ? '1 ticket repetido sin confirmar' : `${n} tickets repetidos sin confirmar`);
  return partes.join(' · ');
}

/** Los tickets con los que se arma el saldo: también los aprobados y los respaldos (no contar dos papeles de un gasto) y los rechazados (su foto ya se revisó). */
export const TICKETS_DE_LIQUIDACION = { where: { estado: { not: 'RETIRADO' } }, select: { ...CAMPOS_PAPEL, fotoUrl: true }, orderBy: { id: 'asc' as const } };

/** Suma (en pesos, al centavo) y cuenta de los tickets que esperan la revisión de la gestora. */
export function ticketsEnRevision(tickets: ReadonlyArray<TicketDeLiquidacion> | null | undefined, entregado: unknown = 0) {
  const repetidos = repetidosDeFilas(tickets, entregado);
  let cent = 0;
  let cuantos = 0;
  for (const t of tickets ?? []) {
    if (t.estado != null && String(t.estado).toUpperCase() !== 'PENDIENTE') continue;
    const c = aCentavos(t.monto);
    if (!Number.isFinite(c) || c <= 0) continue;
    if (t.id != null && repetidos.has(t.id)) continue;
    cent += c;
    cuantos++;
  }
  return { enRevision: cent / 100, ticketsEnRevision: cuantos, ticketsSinConfirmar: repetidos.size };
}

export function resumenLiquidacion(viatico: {
  montoSolicitado?: unknown;
  montoAprobado?: unknown;
  montoComprobado?: unknown;
  /** Los tickets del viático (`CAMPOS_PAPEL`); solo cuentan los PENDIENTE que no podrían ser otro papel de uno que ya cuenta. */
  tickets?: ReadonlyArray<TicketDeLiquidacion> | null;
}): ResumenLiquidacion {
  const aprobadoCent = aCentavos(viatico.montoAprobado);
  const solicitadoCent = aCentavos(viatico.montoSolicitado);
  const entregadoCent =
    viatico.montoAprobado != null && Number.isFinite(aprobadoCent)
      ? aprobadoCent
      : Number.isFinite(solicitadoCent)
        ? solicitadoCent
        : 0;
  const enCamino = ticketsEnRevision(viatico.tickets, entregadoCent / 100);
  const aprobadoYa = viatico.montoComprobado == null ? null : aCentavos(viatico.montoComprobado) || 0;
  const faltaCent = Math.max(0, entregadoCent - (aprobadoYa ?? 0) - Math.round(enCamino.enRevision * 100));
  const revision = {
    ...enCamino,
    comprobacion:
      aprobadoYa != null && aprobadoYa >= entregadoCent ? ('COMPLETA' as const)
        : faltaCent === 0 && enCamino.ticketsEnRevision > 0 ? ('EN_REVISION' as const)
          : ('FALTA' as const),
    faltaComprobar: faltaCent / 100,
    desglose: desgloseComprobacion({ ...enCamino, entregado: entregadoCent / 100, aprobado: (aprobadoYa ?? 0) / 100 }),
  };

  if (viatico.montoComprobado == null) {
    return {
      entregado: entregadoCent / 100,
      comprobado: null,
      saldo: null,
      estado: 'SIN_COMPROBAR',
      ...revision,
    };
  }

  const comprobadoCent = aCentavos(viatico.montoComprobado);
  const saldoCent = entregadoCent - (Number.isFinite(comprobadoCent) ? comprobadoCent : 0);
  return {
    entregado: entregadoCent / 100,
    comprobado: (Number.isFinite(comprobadoCent) ? comprobadoCent : 0) / 100,
    saldo: saldoCent / 100,
    estado: saldoCent === 0 ? 'CUADRADO' : saldoCent > 0 ? 'POR_DEVOLVER' : 'POR_REEMBOLSAR',
    ...revision,
  };
}

/** El viático trae la foto suelta de antes (18-12-2026 o más viejo) y no está entre sus tickets: nadie ha dicho cuánto comprueba. */
export function fotoSinRegistrar(viatico: { ticketEvidenciaUrl?: string | null }, tickets: ReadonlyArray<{ fotoUrl?: string | null }> | null | undefined): boolean {
  return Boolean(viatico.ticketEvidenciaUrl) && !(tickets ?? []).some((t) => t.fotoUrl === viatico.ticketEvidenciaUrl);
}

/**
 * El saldo de un viático con sus tickets, y la foto que miran las apps ya instaladas para dejar de decir «Falta comprobar»:
 * con la comprobación completa y sin foto vieja, la de su primer ticket aprobado.
 */
export function comprobacionParaApps<V extends { ticketEvidenciaUrl?: string | null; montoSolicitado?: unknown; montoAprobado?: unknown; montoComprobado?: unknown }>(
  viatico: V,
  tickets: ReadonlyArray<TicketDeLiquidacion & { fotoUrl?: string | null }> | null | undefined,
): { liquidacion: ResumenLiquidacion; ticketEvidenciaUrl: string | null } {
  const liquidacion = resumenLiquidacion({ ...viatico, tickets });
  // De antes, con su foto y sin importe: lo que falta es que alguien la revise, no que quien gastó suba algo.
  if (viatico.montoComprobado == null && liquidacion.comprobacion === 'FALTA' && fotoSinRegistrar(viatico, tickets)) {
    liquidacion.comprobacion = 'EN_REVISION';
    liquidacion.desglose += ' · Foto por revisar';
  }
  const aprobado = (tickets ?? []).find((t) => t.fotoUrl && !['PENDIENTE', 'RESPALDO', 'RECHAZADO'].includes(String(t.estado).toUpperCase()));
  return {
    liquidacion,
    ticketEvidenciaUrl: viatico.ticketEvidenciaUrl || (liquidacion.comprobacion === 'COMPLETA' ? aprobado?.fotoUrl : null) || null,
  };
}

/**
 * Reparte un total entre varias actividades en partes iguales, al centavo.
 *
 * Existe porque asignar un viático semanal a una cuadrilla se captura una vez
 * y se carga a las cinco actividades de la semana: pedirle al usuario que
 * teclee cinco importes que sumen exacto es pedirle que haga la división
 * larga, y el primer centavo que baile lo rechaza `validarReparto`.
 *
 * El sobrante se da de a un centavo a las primeras partes. Repartir $100 entre
 * 3 da 33.34 / 33.33 / 33.33, no tres de 33.33 que suman 99.99.
 */
export function repartirEnPartesIguales(total: unknown, actividadIds: number[]): Parte[] {
  const centavosTotal = aCentavos(total);
  if (!Number.isFinite(centavosTotal) || centavosTotal <= 0) {
    throw new Error('El monto a repartir debe ser mayor que cero.');
  }
  const ids = actividadIds.filter((id) => Number.isInteger(id) && id > 0);
  if (ids.length === 0) {
    throw new Error('Hace falta al menos una actividad para repartir el viático.');
  }
  if (ids.length > centavosTotal) {
    throw new Error(
      `No se puede repartir ${pesos(centavosTotal)} entre ${ids.length} actividades: ` +
        'a alguna le tocaría menos de un centavo.',
    );
  }

  const base = Math.floor(centavosTotal / ids.length);
  const sobrante = centavosTotal - base * ids.length;
  return ids.map((actividadId, i) => ({
    actividadId,
    monto: (base + (i < sobrante ? 1 : 0)) / 100,
    nota: null,
  }));
}
