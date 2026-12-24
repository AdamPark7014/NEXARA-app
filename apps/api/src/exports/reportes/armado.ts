/**
 * Lo que entrega cada reporte antes de volverse archivo: sus hojas de Excel y, si sale en PDF, las cifras y tablas con
 * los mismos datos. Piezas compartidas de los once reportes; puro.
 */
import type { HojaReporte } from '../../common/excel/reporte-excel.js';
import type { PdfModuleAccent } from '../../common/pdf/nexara-pdf-theme.js';
import type { SeccionPdf } from '../../common/pdf/reporte-tablas-pdf.js';

export type PdfDeReporte = {
  acento: PdfModuleAccent;
  cifras: Array<{ label: string; value: string }>;
  secciones: SeccionPdf[];
  /** Las del PDF, si las del Excel son demasiadas para una hoja. */
  notas?: string[];
};

export type ReporteArmado = {
  /** La primera es la principal. */
  hojas: HojaReporte<any>[];
  /** Cuántos renglones trae la principal. Cero: no hay nada que descargar. */
  filas: number;
  notas?: string[];
  pdf?: PdfDeReporte;
};

/** Un tope alto por consulta: si se alcanza, el archivo lo dice. */
export const TOPE_FILAS = 10_000;
/** Renglones del detalle en PDF: más que esto se lee mejor en Excel. */
export const TOPE_DETALLE_PDF = 400;

export const avisoDeTope = (cuantas: number): string[] =>
  cuantas >= TOPE_FILAS ? [`Trae los ${TOPE_FILAS.toLocaleString('es-MX')} registros más recientes del periodo. Para verlos todos, descarga por partes.`] : [];

export const notaDeDetalle = (total: number): string | null =>
  total > TOPE_DETALLE_PDF ? `Se listan ${TOPE_DETALLE_PDF} de ${total.toLocaleString('es-MX')}. El Excel los trae todos.` : null;

/** Decimal de Prisma, texto o número a número. */
export function num(v: unknown): number {
  if (v && typeof v === 'object' && 'toNumber' in (v as object)) return (v as { toNumber: () => number }).toNumber();
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}
/** Igual, pero lo que no hay se queda sin valor en vez de volverse cero. */
export const numONada = (v: unknown): number | null => (v === null || v === undefined ? null : num(v));

export const centavos = (n: number): number => Math.round(n * 100) / 100;

/** «12 h 30 min», «45 min», «—». */
export function horasLegibles(min: number | null | undefined): string {
  if (!min || min <= 0) return '-';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Junta filas por una llave y suma lo que se pida, de mayor a menor. */
export function agrupar<T>(filas: readonly T[], llave: (f: T) => string, suma: (f: T) => Record<string, number>, ordenarPor: string): Array<Record<string, any> & { nombre: string }> {
  const mapa = new Map<string, Record<string, any> & { nombre: string }>();
  for (const f of filas) {
    const nombre = llave(f);
    const g = mapa.get(nombre) ?? { nombre };
    for (const [k, v] of Object.entries(suma(f))) g[k] = (g[k] ?? 0) + v;
    mapa.set(nombre, g);
  }
  return [...mapa.values()].sort((a, b) => (b[ordenarPor] ?? 0) - (a[ordenarPor] ?? 0) || a.nombre.localeCompare(b.nombre, 'es'));
}
