/**
 * Quién deshizo a quién, para el contrato del Historial (`GET /api/expediente/:tipo/:id`).
 *
 * Una entrada que deshace otra lleva `revierteId` (ver `deshacer-contexto.ts`). Al armar la respuesta se suman dos
 * campos OPCIONALES a las entradas que tengan vínculo; las demás salen igual que siempre, sin ninguna llave nueva:
 *
 *   - `deshaceId`: en la entrada que deshace, el id de la entrada que deshizo.
 *   - `deshechaPorId`: en la entrada deshecha, el id de la entrada que la deshizo (la más reciente que siga viva).
 *
 * Todos son ids VISIBLES, los mismos que se ven en `entradas[].id`. «Deshacer un deshacer» es un cambio más: la entrada
 * que deshizo una deshecha deja de contar como viva, así que la primera vuelve a estar en pie y se puede deshacer otra
 * vez. Todo es puro.
 */
import type { EntradaExpediente } from './expediente.js';
import type { EntradaContrato } from './historial-contrato.js';

export type EntradaContratoConVinculos = EntradaContrato & {
  /** Esta entrada deshace la entrada con este id. */
  deshaceId?: number;
  /** Esta entrada fue deshecha por la entrada con este id. */
  deshechaPorId?: number;
};

/** Cómo se titula una entrada que deshace otra (la que leen las apps ya publicadas, que no conocen `deshaceId`). */
export const TITULO_DESHIZO = 'deshizo un cambio';

type Eslabon = { id: number; revierteId?: number | null };

/**
 * Entrada deshecha → la entrada VIVA que la deshace.
 *
 * Una entrada está deshecha si alguna entrada que la deshace NO está deshecha ella misma. Así, deshacer un «deshacer»
 * deja la primera otra vez en pie, y la cadena sigue valiendo a cualquier profundidad (1 ← 2 ← 3 ← 4: la 4 está en
 * pie, la 3 deshecha, la 2 en pie y la 1 deshecha por la 2). Si hay varias vivas, la más reciente (el id más alto).
 */
export function deshechasPor(entradas: readonly Eslabon[]): Map<number, number> {
  const quienDeshace = new Map<number, number[]>();
  for (const e of entradas) {
    if (!e.revierteId) continue;
    const lista = quienDeshace.get(e.revierteId) ?? [];
    lista.push(e.id);
    quienDeshace.set(e.revierteId, lista);
  }
  const viva = new Map<number, number | null>();
  const visitando = new Set<number>();
  /** La entrada viva que deshace a `id`, o `null` si `id` está en pie. */
  const quienLaDeshace = (id: number): number | null => {
    if (viva.has(id)) return viva.get(id)!;
    // Un ciclo (datos dañados: dos entradas que se deshacen entre sí) no se cuelga: se corta y cuenta como en pie.
    if (visitando.has(id)) return null;
    visitando.add(id);
    const enPie = (quienDeshace.get(id) ?? []).filter((r) => quienLaDeshace(r) === null);
    visitando.delete(id);
    const resultado = enPie.length > 0 ? Math.max(...enPie) : null;
    viva.set(id, resultado);
    return resultado;
  };
  const vivas = new Map<number, number>();
  for (const objetivo of quienDeshace.keys()) {
    const por = quienLaDeshace(objetivo);
    if (por !== null) vivas.set(objetivo, por);
  }
  return vivas;
}

/**
 * Suma los vínculos de deshacer a las entradas ya armadas. `fuente` son las entradas crudas de las que salieron (traen
 * `revierteId`). Sin ningún vínculo devuelve la MISMA lista, sin tocarla.
 */
export function conVinculosDeDeshacer(
  armadas: EntradaContrato[],
  fuente: readonly EntradaExpediente[],
): EntradaContratoConVinculos[] {
  if (!fuente.some((e) => e.revierteId)) return armadas;
  const vivas = deshechasPor(fuente);
  const visibles = new Set(armadas.map((a) => a.id));
  const crudas = new Map(fuente.map((e) => [e.id, e] as const));
  return armadas.map((entrada) => {
    const deshace = crudas.get(entrada.id)?.revierteId;
    const por = vivas.get(entrada.id);
    // Una entrada que quien consulta no ve no se nombra: el vínculo no puede señalar a algo que no sale en la lista.
    const deshechaPor = por !== undefined && visibles.has(por) ? por : undefined;
    if (!deshace && deshechaPor === undefined) return entrada;
    return {
      ...entrada,
      ...(deshace ? { titulo: TITULO_DESHIZO, deshaceId: deshace } : {}),
      ...(deshechaPor !== undefined ? { deshechaPorId: deshechaPor } : {}),
    };
  });
}
