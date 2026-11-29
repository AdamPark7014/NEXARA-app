/**
 * Hallazgos del vigilante: la parte PURA (sin base de datos) de guardar lo que las reglas encuentran roto.
 *
 * Contexto. `VigilanteReglasService` corre las 43 reglas y deja la última revisión en memoria: cada revisión empieza de
 * cero. La tabla `piloto_hallazgos` guarda UN renglón por regla y registro (índice único `reglaId + registroId`):
 *
 *   - lo ve roto por primera vez        → renglón nuevo, `abierto`
 *   - lo ve roto otra vez               → `veces` + 1 y `ultimaVezAt` = ahora
 *   - ya no sale roto                   → `resuelto` con `resueltoAt` (solo si la regla se leyó COMPLETA)
 *   - vuelve a romperse tras resolverse → `abierto` otra vez y `reaperturas` + 1
 *   - una persona lo descartó (falso positivo) → `descartado`: NO se reabre solo; sigue subiendo `veces`
 *
 * La regla de oro es la de «completa»: cada consulta trae como máximo `MUESTRA_VIGILANTE + 1` filas. Si una regla llegó
 * a su tope, lo que NO vino en la muestra no está resuelto: solo no se vio. Tampoco se cierra nada cuando la regla
 * falló, tardó más que su tope de tiempo o se saltó (`sin_dato`): no ver no es lo mismo que estar bien.
 *
 * Lo mismo con una regla de VENTANA MÓVIL (`ventanaMovil`, hoy solo R13: «últimos 60 días»): un registro roto que nadie
 * corrige envejece, sale de la ventana y deja de aparecer. Eso no es estar arreglado, así que esa regla guarda lo que ve
 * y nunca cierra por ausencia; su hallazgo se cierra a mano con «descartar» y una nota.
 *
 * Este archivo decide QUÉ guardar y QUÉ cerrar. Cómo se escribe en la base y el interruptor viven en
 * `hallazgos-vigilante.service.ts`.
 */

/** Interruptor (`PUT /api/settings`, categoría `piloto`). Sin fila: `apagado`. */
export const CLAVE_VIGILANTE_HALLAZGOS = 'piloto.vigilante_hallazgos';

export const ESTADOS_HALLAZGO = ['abierto', 'resuelto', 'descartado'] as const;
export type EstadoHallazgo = (typeof ESTADOS_HALLAZGO)[number];

/** La columna `registroId` es un entero de 32 bits: un id mayor no cabe y haría fallar todo el guardado. */
export const MAX_ID_REGISTRO = 2_147_483_647;
/**
 * La columna `id` del hallazgo también es un entero de 32 bits (SERIAL). Un id de la URL mayor que esto no puede existir:
 * Prisma lo rechazaría al convertirlo y parecería una tabla caída. Se responde 404 sin tocar la tabla.
 */
export const MAX_ID_HALLAZGO = 2_147_483_647;
/** Largos de las columnas `reglaId` (12), `tipo` (40) y `nota` (300). */
export const MAX_REGLA_ID = 12;
export const MAX_TIPO = 40;
export const NOTA_HALLAZGO_MAX = 300;

/** Una fila tal como la devuelve la consulta de una regla. `companyId` solo si la consulta lo trae. */
export type FilaRegla = { id: unknown; companyId?: unknown };

export type Visto = { id: number; companyId: number | null };

/** Lo que la revisión leyó de UNA regla, ya listo para decidir qué guardar. */
export type LecturaRegla = {
  reglaId: string;
  /** Tipo de registro al que apuntan los ids (clave del catálogo), o `null` si la regla habla de otra tabla. */
  tipo: string | null;
  estado: 'cumple' | 'rota' | 'sin_dato';
  /** Los registros rotos que la consulta devolvió (sin repetir). */
  vistos: Visto[];
  /**
   * La consulta se leyó ENTERA: no llegó a su tope de filas y cada fila traía un id entendible. Solo así se puede
   * decir que lo que no vino está arreglado.
   */
  completa: boolean;
  /**
   * La consulta de la regla solo mira una ventana de tiempo que se mueve (p. ej. «los últimos 60 días», R13): un registro
   * roto que envejece y sale de la ventana deja de aparecer SIN estar arreglado. Esa ausencia no prueba nada, así que
   * una regla con ventana guarda lo que ve pero nunca cierra por ausencia (aunque se haya leído completa).
   */
  ventanaMovil?: boolean;
};

const enteroPositivo = (valor: unknown): number | null => {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 && n <= MAX_ID_REGISTRO ? n : null;
};

/**
 * De las filas de una consulta a lo que el guardado necesita. `muestra` es el tope de la regla (`MUESTRA_VIGILANTE`):
 * la consulta pide `muestra + 1` filas, así que recibir MÁS de `muestra` quiere decir que se cortó.
 *
 * Se mira el número de filas que llegaron, no el de ids buenos: una fila sin id entendible también deja la lectura
 * como incompleta (no sabemos qué registro era, así que no podemos afirmar que los demás son todos).
 */
export function lecturaDeFilas(filas: readonly FilaRegla[], muestra: number): { vistos: Visto[]; completa: boolean } {
  const vistos = new Map<number, number | null>();
  let entendidas = 0;
  for (const fila of filas) {
    const id = enteroPositivo(fila?.id);
    if (id === null) continue;
    entendidas++;
    const empresa = enteroPositivo(fila?.companyId);
    if (!vistos.has(id) || (vistos.get(id) === null && empresa !== null)) vistos.set(id, empresa);
  }
  return {
    vistos: [...vistos].map(([id, companyId]) => ({ id, companyId })),
    completa: filas.length <= muestra && entendidas === filas.length,
  };
}

/** Un renglón a abrir o a actualizar: `r` regla, `i` registro, `t` tipo, `c` empresa (si la consulta la trajo). */
export type FilaGuardado = { r: string; i: number; t: string | null; c: number | null };

export type PlanGuardado = {
  /** Lo visto roto, ordenado por regla y registro: dos procesos que escriben a la vez toman los candados en el mismo orden. */
  filas: FilaGuardado[];
  /** Reglas leídas completas: de ellas, lo abierto que NO está en `filas` se da por resuelto. */
  completas: string[];
  /** Para el log. */
  rotas: string[];
  /** Rotas pero cortadas por su tope (o con filas ilegibles): se guarda lo visto y NO se cierra nada. */
  incompletas: string[];
  sinDato: string[];
  /** Leídas completas pero con ventana de tiempo móvil: se guarda lo visto y tampoco se cierra nada por ausencia. */
  conVentana: string[];
};

/** Decide qué guardar y qué cerrar a partir de lo que la revisión leyó de cada regla. */
export function planearGuardado(lecturas: readonly LecturaRegla[]): PlanGuardado {
  const filas: FilaGuardado[] = [];
  const completas: string[] = [];
  const rotas: string[] = [];
  const incompletas: string[] = [];
  const sinDato: string[] = [];
  const conVentana: string[] = [];
  const yaVista = new Set<string>();
  for (const l of lecturas) {
    // Un id que no cabe en la columna haría fallar TODO el guardado; el catálogo no tiene ninguno así.
    if (!l.reglaId || l.reglaId.length > MAX_REGLA_ID || yaVista.has(l.reglaId)) continue;
    yaVista.add(l.reglaId);
    if (l.estado === 'sin_dato') {
      sinDato.push(l.reglaId);
      continue;
    }
    const tipo = l.tipo && l.tipo.length <= MAX_TIPO ? l.tipo : null;
    if (l.estado === 'rota') {
      rotas.push(l.reglaId);
      for (const v of l.vistos) filas.push({ r: l.reglaId, i: v.id, t: tipo, c: v.companyId });
    }
    if (!l.completa) incompletas.push(l.reglaId);
    else if (l.ventanaMovil) conVentana.push(l.reglaId);
    else completas.push(l.reglaId);
  }
  filas.sort((a, b) => (a.r < b.r ? -1 : a.r > b.r ? 1 : a.i - b.i));
  return { filas, completas, rotas, incompletas, sinDato, conVentana };
}

/** ¿El error es «la tabla no existe» (Postgres 42P01, Prisma P2021 o P2010 con 42P01)? */
export function esTablaFaltante(error: unknown): boolean {
  const e = error as { code?: unknown; meta?: { code?: unknown; message?: unknown; table?: unknown } } | null;
  if (!e) return false;
  if (e.code === 'P2021' || e.code === '42P01' || e.meta?.code === '42P01') return true;
  const texto = typeof e.meta?.message === 'string' ? e.meta.message : error instanceof Error ? error.message : '';
  return /relation "?(public\.)?piloto_hallazgos"? does not exist/i.test(texto);
}

/**
 * Un código corto y seguro para el log. El TEXTO de un error de la base puede traer datos (nombres, correos): no sale.
 */
export function codigoDeError(error: unknown): string {
  const e = error as { code?: unknown; meta?: { code?: unknown }; name?: unknown } | null;
  const parte = (v: unknown): string | null => (typeof v === 'string' && /^[A-Za-z0-9_]{2,12}$/.test(v) ? v : null);
  const codigos = [parte(e?.code), parte(e?.meta?.code)].filter((c): c is string => c !== null);
  if (codigos.length) return [...new Set(codigos)].join('/');
  return parte(e?.name) ?? 'error';
}

/** La línea del log del modo `observar`: cuántos guardaría, sin escribir nada. */
export function textoObservar(plan: PlanGuardado): string {
  const lista = (ids: string[]): string => (ids.length ? ` (${ids.slice(0, 12).join(', ')}${ids.length > 12 ? '…' : ''})` : '');
  return (
    `hallazgos (observar, no escribe): guardaría ${plan.filas.length} en ${plan.rotas.length} reglas rotas${lista(plan.rotas)}; ` +
    `reglas leídas completas: ${plan.completas.length} (de ellas se cerrarían los abiertos que ya no salen); ` +
    `cortadas por su tope o con filas ilegibles, no cerrarían nada: ${plan.incompletas.length}${lista(plan.incompletas)}; ` +
    `sin dato, no cierran nada: ${plan.sinDato.length}${lista(plan.sinDato)}; ` +
    `con ventana de tiempo, no cierran por ausencia: ${plan.conVentana.length}${lista(plan.conVentana)}`
  );
}
