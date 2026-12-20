import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { addDaysToKey, parseWorkDate, parseWorkDateEnd, workDateKey } from '../common/time/workday.js';
import { PALABRAS_DE_CERRADA } from './lo-que-se-muestra.js';

/**
 * «Mis anteriores»: lo que la persona ya cerró, por rango de fechas y paginado.
 *
 * `GET /me/activities?from=AAAA-MM-DD&to=AAAA-MM-DD&page=1&limit=20`. Sin `from` ni `to` la ruta es la de siempre
 * (la cola de hoy); con cualquiera de los dos, esto.
 *
 * Los días son días de la empresa (México), no del servidor: «hasta el 18» incluye la tarde del 18.
 */
export const ANTERIORES_LIMITE_MAXIMO = 100;
export const ANTERIORES_LIMITE_POR_OMISION = 20;
/** Sin `from`, se cuentan los últimos 30 días (con hoy). */
export const ANTERIORES_DIAS_POR_OMISION = 30;
/** Un año: más que eso es una exportación, no una pantalla del teléfono. */
export const ANTERIORES_DIAS_MAXIMOS = 366;
/**
 * Hasta dónde se puede saltar en la lista (`(page - 1) * limit`). Una página lejana obliga a la base a recorrer todo lo
 * anterior para tirarlo; quien necesita más atrás acota el rango con `from` y `to`.
 */
export const ANTERIORES_SALTO_MAXIMO = 10_000;

export type RangoAnteriores = {
  /** Días de la empresa, `AAAA-MM-DD`, tal como se aplicaron (ya con los valores por omisión). */
  from: string;
  to: string;
  /** Primer y último instante del rango en la zona de la empresa. */
  desde: Date;
  hasta: Date;
  page: number;
  limit: number;
};

const DIA = /^\d{4}-\d{2}-\d{2}$/;

function esDiaReal(valor: string): boolean {
  if (!DIA.test(valor)) return false;
  const [y, m, d] = valor.split('-').map(Number) as [number, number, number];
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

function texto(valor: unknown): string | undefined {
  if (valor == null) return undefined;
  const t = String(Array.isArray(valor) ? valor[0] : valor).trim();
  return t === '' ? undefined : t;
}

function entero(valor: unknown, nombre: string): number | undefined {
  const t = texto(valor);
  if (t === undefined) return undefined;
  if (!/^-?\d+$/.test(t)) throw new BadRequestException(`«${nombre}» debe ser un número entero`);
  return Number(t);
}

/** `true` si la petición pide «mis anteriores» (trae `from` o `to`). */
export function pideAnteriores(q: { from?: unknown; to?: unknown }): boolean {
  return texto(q.from) !== undefined || texto(q.to) !== undefined;
}

/** Valida y completa `from`/`to`/`page`/`limit`. Lo que no cuadra es 400 con el motivo, nunca una lista vacía en silencio. */
export function leerRangoAnteriores(
  q: { from?: unknown; to?: unknown; page?: unknown; limit?: unknown },
  ahora: Date = new Date(),
): RangoAnteriores {
  const hoy = workDateKey(ahora);
  const toTxt = texto(q.to);
  const fromTxt = texto(q.from);
  if (toTxt !== undefined && !esDiaReal(toTxt)) throw new BadRequestException('«to» debe ser un día con formato AAAA-MM-DD');
  if (fromTxt !== undefined && !esDiaReal(fromTxt)) throw new BadRequestException('«from» debe ser un día con formato AAAA-MM-DD');
  const to = toTxt ?? hoy;
  const from = fromTxt ?? addDaysToKey(to, -(ANTERIORES_DIAS_POR_OMISION - 1));
  if (from > to) throw new BadRequestException('«from» no puede ser después de «to»');
  const dias = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  if (dias > ANTERIORES_DIAS_MAXIMOS) {
    throw new BadRequestException(`El rango no puede pasar de ${ANTERIORES_DIAS_MAXIMOS} días`);
  }
  const page = entero(q.page, 'page') ?? 1;
  if (page < 1) throw new BadRequestException('«page» empieza en 1');
  const pedido = entero(q.limit, 'limit') ?? ANTERIORES_LIMITE_POR_OMISION;
  if (pedido < 1) throw new BadRequestException('«limit» debe ser al menos 1');
  const limit = Math.min(pedido, ANTERIORES_LIMITE_MAXIMO);
  if ((page - 1) * limit > ANTERIORES_SALTO_MAXIMO) {
    throw new BadRequestException('Esa página queda demasiado lejos: acota el rango con «from» y «to».');
  }
  return { from, to, desde: parseWorkDate(from), hasta: parseWorkDateEnd(to), page, limit };
}

/**
 * Filtro sobre Activity: cerrada, y cuyo día de cierre cae dentro del rango.
 *  - Cerrada: cualquier palabra de `PALABRAS_DE_CERRADA`, más «cumplid» (cubre «No cumplido» y demás grafías).
 *  - Día de cierre: `fechaFinalizacion`; si no la tiene (una «No cumplida» nunca se finalizó), su `fechaInicio`; y
 *    si tampoco, su `fechaAsignacion`: la misma fecha que ya usa la cola de hoy para las «No cumplida».
 */
export function anterioresEnRango(desde: Date, hasta: Date): Prisma.ActivityWhereInput {
  const dentro = { gte: desde, lte: hasta };
  return {
    deletedAt: null,
    AND: [
      {
        OR: [...PALABRAS_DE_CERRADA, 'cumplid'].map((palabra) => ({
          estatus: { contains: palabra, mode: 'insensitive' as const },
        })),
      },
      {
        OR: [
          { fechaFinalizacion: dentro },
          { fechaFinalizacion: null, fechaInicio: dentro },
          { fechaFinalizacion: null, fechaInicio: null, fechaAsignacion: dentro },
        ],
      },
    ],
  };
}
