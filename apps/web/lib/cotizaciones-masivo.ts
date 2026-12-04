/**
 * Cotizaciones · acciones sobre varias filas a la vez.
 *
 * La API no tiene endpoints masivos: cada acción existe de una en una (`asignar`, `revisar`, `rechazar`). Aquí se
 * decide a cuáles filas aplica cada una (la misma regla que la API: pasar y descartar solo borradores; revisar,
 * todo menos lo ganado) y se corren EN SERIE, una tras otra, para decir al final cuáles pasaron y cuáles no, y
 * por qué. Nada se reintenta solo ni se esconde un fallo: lo que falló se lista con el mensaje de la API.
 */
import type { CotizacionRow } from "./cotizaciones-api";

export type AccionMasiva = "pasar" | "revisar" | "descartar";

type FilaMinima = Pick<CotizacionRow, "id" | "folio" | "estado">;

/** Por qué una fila no entra en la acción, o `null` si entra. */
export function motivoDeOmision(accion: AccionMasiva, fila: Pick<CotizacionRow, "estado">): string | null {
  if (accion === "revisar") return fila.estado === "APROBADA" ? "Ya está ganada" : null;
  if (fila.estado === "BORRADOR") return null;
  return accion === "pasar" ? "Ya salió al cliente: se pasa solo mientras es borrador" : "Solo se descartan los borradores";
}

export function aptasPara<T extends FilaMinima>(accion: AccionMasiva, filas: ReadonlyArray<T>): { aptas: T[]; omitidas: Array<{ fila: T; motivo: string }> } {
  const aptas: T[] = [];
  const omitidas: Array<{ fila: T; motivo: string }> = [];
  for (const fila of filas) {
    const motivo = motivoDeOmision(accion, fila);
    if (motivo) omitidas.push({ fila, motivo });
    else aptas.push(fila);
  }
  return { aptas, omitidas };
}

export type ResultadoMasivo<T> = {
  hechas: T[];
  fallidas: Array<{ fila: T; mensaje: string }>;
};

/**
 * Una por una y en orden: así el mensaje de cada fallo es el de esa cotización y no se le pega al servidor un
 * golpe de N peticiones juntas. `alAvanzar` deja pintar «3 de 8».
 */
export async function correrEnSerie<T extends FilaMinima>(
  filas: ReadonlyArray<T>,
  accion: (fila: T) => Promise<unknown>,
  mensajeDe: (error: unknown) => string,
  alAvanzar?: (hechas: number, total: number) => void,
): Promise<ResultadoMasivo<T>> {
  const resultado: ResultadoMasivo<T> = { hechas: [], fallidas: [] };
  let avanzadas = 0;
  for (const fila of filas) {
    try {
      await accion(fila);
      resultado.hechas.push(fila);
    } catch (e) {
      resultado.fallidas.push({ fila, mensaje: mensajeDe(e) });
    }
    avanzadas += 1;
    alAvanzar?.(avanzadas, filas.length);
  }
  return resultado;
}

const VERBOS: Record<AccionMasiva, { una: string; varias: string }> = {
  pasar: { una: "Se la pasaste a tu compañero", varias: "cotizaciones pasadas a tu compañero" },
  revisar: { una: "Quedaste registrado como «Revisó»", varias: "cotizaciones revisadas" },
  descartar: { una: "Quedó descartada", varias: "cotizaciones descartadas" },
};

/** «3 cotizaciones revisadas» o «Quedó descartada»: lo que sí pasó, en una frase. */
export function frasePositiva(accion: AccionMasiva, cuantas: number): string {
  if (cuantas === 1) return `${VERBOS[accion].una}.`;
  return `${cuantas} ${VERBOS[accion].varias}.`;
}
