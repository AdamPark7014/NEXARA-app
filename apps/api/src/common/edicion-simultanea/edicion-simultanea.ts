/**
 * Edición simultánea: que la segunda persona en guardar no pise a la primera sin aviso.
 *
 * Contrato (lo comparte la web): el cuerpo de la edición de una actividad, un proyecto, una cotización o un vehículo
 * acepta un campo OPCIONAL `versionEsperada`, el `updatedAt` del registro tal como lo cargó quien edita (texto ISO).
 *   - Sin el campo (apps viejas): no se comprueba nada. Todo es idéntico a hoy.
 *   - Con el campo y el mismo `updatedAt` (compara milisegundos): pasa.
 *   - Con el campo y otro `updatedAt`: HAY CHOQUE. Lo decide la regla en aprendizaje `edicion_simultanea`:
 *       aprendizaje -> solo cuenta; la edición sigue como hoy.
 *       activa      -> HTTP 409 con `{ statusCode, codigo: 'EDICION_SIMULTANEA', message, actual: { updatedAt, cambiadoPor } }`
 *                      y no se escribe nada.
 *
 * Con la regla activa la escritura también se protege: lleva el `updatedAt` leído en su `where`, así que si alguien
 * guardó entre la lectura y la escritura no se pisa (la comprobación y la escritura son una sola sentencia).
 * En aprendizaje la escritura es la de siempre.
 *
 * Este archivo no habla con la base: lo que necesita (la regla, el expediente) entra como parámetro, y los servicios
 * los reciben con `@Optional()` para no cambiar los constructores de sus pruebas.
 */
import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import type { ClaveRegla, ModoRegla } from '../reglas-nuevas/reglas-nuevas.js';

/**
 * La clave de la regla. Es un texto con su tipo puesto a mano: el catálogo `REGLAS` (`reglas-nuevas.ts`) es de otro
 * dueño y la clave se suma ahí. Mientras no esté, `decidir` falla por dentro y contesta «apagada»: nada se comprueba
 * y todo queda como hoy.
 */
export const CLAVE_EDICION_SIMULTANEA = 'edicion_simultanea' as string as ClaveRegla;

export const CODIGO_EDICION_SIMULTANEA = 'EDICION_SIMULTANEA';
export const MENSAJE_EDICION_SIMULTANEA = 'Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.';

/** Una entrada del expediente más vieja que esto (frente a la hora del cambio) no se le atribuye al cambio. */
export const TOLERANCIA_ENTRADA_MS = 60_000;

export type CambiadoPor = { id: number; nombre: string };

export type CuerpoEdicionSimultanea = {
  statusCode: 409;
  codigo: typeof CODIGO_EDICION_SIMULTANEA;
  message: string;
  actual: { updatedAt: string; cambiadoPor: CambiadoPor | null };
};

/**
 * El choque, como excepción. La ruta que la lanza lleva `FiltroEdicionSimultanea`, que responde el cuerpo tal cual:
 * el filtro global de errores solo deja pasar `message` y `code`, y `actual` se perdería.
 */
export class EdicionSimultaneaError extends HttpException {
  constructor(readonly cuerpo: CuerpoEdicionSimultanea) {
    super({ ...cuerpo, code: CODIGO_EDICION_SIMULTANEA }, HttpStatus.CONFLICT);
  }
}

/**
 * Lo que recibe el cliente. Además de los campos del contrato lleva `code` y `errorCode`, los nombres con que el resto
 * de la API y de las apps ya reconocen un error con causa propia (`JORNADA_NO_ABIERTA`…).
 */
export function cuerpoDeRespuesta(cuerpo: CuerpoEdicionSimultanea) {
  return { ...cuerpo, code: CODIGO_EDICION_SIMULTANEA, errorCode: CODIGO_EDICION_SIMULTANEA };
}

// ---------------------------------------------------------------------------
// Versiones
// ---------------------------------------------------------------------------

/** Fecha sola, o fecha con hora y zona (`Z` o `+hh[:mm]`). Una hora sin zona es ambigua y no se acepta. */
const FORMA_ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?))?$/i;

/** Milisegundos de una versión (`Date` de la base o texto ISO del cliente). `null` si no se entiende. */
export function msDeVersion(valor: unknown): number | null {
  if (valor instanceof Date) {
    const ms = valor.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  if (!FORMA_ISO.test(texto)) return null;
  const ms = Date.parse(texto.replace(' ', 'T').replace(',', '.'));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Saca `versionEsperada` del cuerpo ANTES de que el resto vaya a la base: ese campo nunca se guarda. Sin el campo
 * devuelve el mismo objeto, sin copiarlo.
 */
export function separarVersionEsperada<T extends object>(cuerpo: T | null | undefined): {
  versionEsperada: unknown;
  resto: Omit<T, 'versionEsperada'>;
} {
  if (!cuerpo || typeof cuerpo !== 'object' || !('versionEsperada' in cuerpo)) {
    return { versionEsperada: undefined, resto: cuerpo as Omit<T, 'versionEsperada'> };
  }
  const { versionEsperada, ...resto } = cuerpo as Record<string, unknown>;
  return { versionEsperada, resto: resto as Omit<T, 'versionEsperada'> };
}

// ---------------------------------------------------------------------------
// La decisión
// ---------------------------------------------------------------------------

/** Lo que se usa de `ReglasNuevasService`. */
export type ReglasParaEdicion = {
  decidir(
    clave: ClaveRegla,
    datos: { companyId?: number | null; chocaria: boolean },
  ): Promise<{ aplicar: boolean; modo: ModoRegla }>;
};

export type Guardia = {
  /** Había versión, no coincide y la regla está activa: hay que contestar 409 sin escribir. */
  rechazar: boolean;
  /** La regla está activa y la versión coincide: la escritura debe llevar `updatedAt` en su `where`. */
  proteger: boolean;
  /** El `updatedAt` leído. */
  actual: Date | null;
};

export const SIN_GUARDIA: Guardia = Object.freeze({ rechazar: false, proteger: false, actual: null });

/**
 * Compara la versión que trae el cliente con la del registro y consulta la regla. Cuenta solo cuando llegó una
 * versión que se entiende: sin ella (apps viejas) no consulta ni cuenta nada. Nunca lanza: si la regla falla o no
 * está (pruebas, arranque parcial), el resultado es «sin guardia» y la edición sigue como hoy.
 */
export async function evaluarEdicion(
  reglas: ReglasParaEdicion | null | undefined,
  datos: { versionEsperada: unknown; actualUpdatedAt: unknown; companyId?: number | null },
): Promise<Guardia> {
  const esperada = msDeVersion(datos.versionEsperada);
  if (esperada === null) return SIN_GUARDIA;
  const actualMs = msDeVersion(datos.actualUpdatedAt);
  if (actualMs === null || !reglas) return SIN_GUARDIA;
  const choque = esperada !== actualMs;
  try {
    const { aplicar, modo } = await reglas.decidir(CLAVE_EDICION_SIMULTANEA, { companyId: datos.companyId ?? null, chocaria: choque });
    return { rechazar: aplicar && choque, proteger: modo === 'activa' && !choque, actual: new Date(actualMs) };
  } catch {
    return SIN_GUARDIA;
  }
}

// ---------------------------------------------------------------------------
// El aviso de choque
// ---------------------------------------------------------------------------

/** Lo que se usa de `ExpedienteService.historial`. */
export type LectorHistorial = {
  historial(
    tipo: string,
    registroId: number,
    companyId: number,
    limite?: number,
  ): Promise<{ entradas: ReadonlyArray<{ at: string; clase: string; autor: CambiadoPor | null }> }>;
};

export type ContextoChoque = {
  /** Clave del tipo en el catálogo de registros (`Activity`, `OperationalProject`, `Cotizacion`, `VehicleAsset`). */
  tipo: string;
  registroId: number;
  companyId?: number | null;
  expediente?: LectorHistorial | null;
};

/** Las entradas que cambian el registro. Una nota no lo cambia: no es «quien lo cambió». */
const CLASES_QUE_CAMBIAN = new Set(['cambio', 'alta', 'sistema']);

/**
 * Quién hizo el último cambio, según la última entrada del expediente que cambia el registro. `null` si no hay
 * expediente o entradas, si la entrada es de un motor sin persona, o si es más vieja que el cambio (lo último que
 * pasó no se registró y no se sabe quién fue: mejor no culpar a quien no fue). Nunca lanza.
 */
export async function quienCambio(ctx: ContextoChoque, actual: Date): Promise<CambiadoPor | null> {
  if (!ctx.expediente || ctx.companyId == null) return null;
  try {
    const { entradas } = await ctx.expediente.historial(ctx.tipo, ctx.registroId, ctx.companyId, 20);
    const ultima = entradas.find((e) => CLASES_QUE_CAMBIAN.has(e.clase));
    if (!ultima?.autor) return null;
    const cuando = Date.parse(ultima.at);
    if (!Number.isFinite(cuando) || cuando < actual.getTime() - TOLERANCIA_ENTRADA_MS) return null;
    return { id: ultima.autor.id, nombre: ultima.autor.nombre };
  } catch {
    return null;
  }
}

/** El 409 de este registro, con la hora actual y quién lo cambió. */
export async function errorDeChoque(ctx: ContextoChoque, actual: Date): Promise<EdicionSimultaneaError> {
  return new EdicionSimultaneaError({
    statusCode: 409,
    codigo: CODIGO_EDICION_SIMULTANEA,
    message: MENSAJE_EDICION_SIMULTANEA,
    actual: { updatedAt: actual.toISOString(), cambiadoPor: await quienCambio(ctx, actual) },
  });
}

/** Lo que falló al escribir con guardia: nadie encontró la versión leída. */
export function esRegistroNoEncontrado(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === 'P2025';
}

/**
 * La escritura protegida no encontró la versión que se leyó: alguien guardó en medio. Se relee el `updatedAt` para
 * contestar con el valor de ahora. Si el registro ya no existe, es un 404 como cualquier otro.
 * `releer` devuelve el `updatedAt` actual, o `null` si el registro no está.
 */
export async function errorTrasEscrituraPerdida(ctx: ContextoChoque, releer: () => Promise<unknown>): Promise<Error> {
  const ms = msDeVersion(await releer());
  if (ms === null) return new NotFoundException('No encontramos ese registro.');
  return errorDeChoque(ctx, new Date(ms));
}

/**
 * Para escribir DENTRO de una transacción: la escritura protegida no encontró la versión leída. Se lanza desde
 * `alPerderEnTransaccion` para que la transacción se deshaga entera; quien abrió la transacción la atrapa afuera y
 * contesta el 409 con `errorTrasEscrituraPerdida`.
 */
export class EscrituraPerdida extends Error {}

/** El `alPerder` de `escribirConGuardia` cuando se escribe dentro de una transacción. */
export const alPerderEnTransaccion = async (): Promise<never> => {
  throw new EscrituraPerdida();
};

/**
 * Hace la escritura. Con guardia de protección, la escritura lleva `updatedAt` en su `where`; si no encuentra el
 * registro con esa versión (Prisma contesta `null` o `P2025`), nadie escribió y se llama a `alPerder`, que lanza el
 * 409. Sin protección (regla en aprendizaje, sin versión) es la escritura de siempre, sin tocar nada.
 */
export async function escribirConGuardia<T>(
  guardia: Guardia,
  escribir: (donde: { updatedAt?: Date }) => Promise<T>,
  alPerder: () => Promise<never>,
): Promise<T> {
  if (!guardia.proteger || !guardia.actual) return escribir({});
  let escrito: T | null | undefined;
  try {
    escrito = await escribir({ updatedAt: guardia.actual });
  } catch (error) {
    if (!esRegistroNoEncontrado(error)) throw error;
    escrito = null;
  }
  if (escrito === null || escrito === undefined) return alPerder();
  return escrito;
}
