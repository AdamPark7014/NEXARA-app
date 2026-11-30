/**
 * Folios con contador (pieza «folios» de Piloto, ola 4, motor 6 del estudio de ERP).
 *
 * Este archivo es PURO (sin Nest ni Prisma): el catálogo de series que pueden pasar de «máximo + 1» a un contador
 * atómico, y las funciones que arman y leen un folio.
 *
 * Por qué existe. El folio de las actividades («AN-0807») sale de `max(número) + 1` leído y escrito en dos pasos: dos
 * altas a la vez leen el mismo máximo y piden el mismo folio, y la segunda muere contra el índice único
 * `(companyId, anNumber)` con «Ya existe un registro con esos datos» (409). No deja huecos ni repetidos (el índice lo
 * impide), pero la persona pierde su alta, y una cola de la app que reenvía al volver la señal puede tomar ese 409 por
 * definitivo. Un contador en `folio_counters` que sube con una sola sentencia no tiene esa carrera.
 *
 * Qué NO hace. No renumera jamás un folio ya emitido. No toca los folios de CFDI ni de documentos fiscales (lista roja
 * de Piloto). No toca las 12 series que ya usan `FolioService` (`common/folio/`): esas ya tenían contador.
 *
 * Cómo se enciende: una regla en aprendizaje por serie (`CLAVE_REGLA_POR_SERIE`), en `common/reglas-nuevas`.
 */

/** Series que esta pieza sabe emitir con contador. Agregar una es agregar una fila aquí y su regla en el catálogo. */
export type SerieContador = 'ACTIVITY';

export type DefSerieContador = {
  /** Tabla física (con sus mayúsculas) de donde se siembra el contador y donde se comprueba que el folio esté libre. */
  tabla: string;
  /** Columna que guarda el folio. */
  columna: string;
  /** Prefijo fijo: es también la clave de la serie en `folio_counters.serie`. */
  prefijo: string;
  /** Dígitos mínimos del consecutivo (rellena con ceros a la izquierda; si crece, crece). */
  ancho: number;
  /** Clave de la regla en aprendizaje que decide cómo se emite (`reglas.<clave>.modo`). */
  regla: string;
  /** Cómo se llama para la gente (log y notas). */
  etiqueta: string;
};

export const SERIES_CONTADOR: Record<SerieContador, DefSerieContador> = {
  ACTIVITY: {
    tabla: 'Activity',
    columna: 'anNumber',
    prefijo: 'AN-',
    ancho: 4,
    regla: 'folios_contador_actividad',
    etiqueta: 'actividades',
  },
};

/** Las claves de regla que esta pieza espera ver en `REGLAS` (`common/reglas-nuevas/reglas-nuevas.ts`). */
export const CLAVES_REGLA_FOLIOS: readonly string[] = Object.values(SERIES_CONTADOR).map((d) => d.regla);

/** Número del consecutivo → folio. `folioDeValor(ACTIVITY, 807)` → `AN-0807`. */
export function folioDeValor(def: DefSerieContador, valor: number): string {
  return `${def.prefijo}${String(valor).padStart(def.ancho, '0')}`;
}

/** Folio → número del consecutivo, o `null` si no es de esta serie (otro prefijo, sin dígitos al final…). */
export function valorDeFolio(def: DefSerieContador, folio: string): number | null {
  if (typeof folio !== 'string' || !folio.startsWith(def.prefijo)) return null;
  const resto = folio.slice(def.prefijo.length);
  if (!/^\d+$/.test(resto)) return null;
  const n = Number(resto);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * ¿El error es «ese folio ya existe» (índice único violado)? Solo si el índice nombra la columna del folio: otro
 * índice único de la misma tabla no es una carrera de folios y debe seguir viéndose como lo que es.
 */
export function esColisionDeFolio(error: unknown, columna: string): boolean {
  const e = error as { code?: unknown; meta?: { target?: unknown } } | null | undefined;
  if (!e || e.code !== 'P2002') return false;
  const objetivo = e.meta?.target;
  const texto = Array.isArray(objetivo) ? objetivo.join(',') : typeof objetivo === 'string' ? objetivo : '';
  return texto.includes(columna);
}
