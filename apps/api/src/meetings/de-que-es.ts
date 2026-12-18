/**
 * De qué es una reunión (10.2, Adam 13-12-2026: «reuniones ligadas a proyecto o cliente y con personas externas»).
 *
 * Una junta es de UNA cosa: un proyecto, un cliente de servicio, un cliente final (Operativo) o es interna. Así se
 * ve dentro de la ficha del proyecto o del cliente y la minuta llega donde corresponde. Las reuniones viejas no
 * tienen nada y se leen como «Interna».
 *
 * Módulo puro: sin Nest ni Prisma. El servicio comprueba que el id exista en la empresa.
 */

export type DestinoReunion = 'PROYECTO' | 'SERVICIO' | 'COMERCIAL' | 'INTERNA';
export const DESTINOS_REUNION: readonly DestinoReunion[] = ['PROYECTO', 'SERVICIO', 'COMERCIAL', 'INTERNA'];

export type CamposDeQueEs = { projectId: number | null; clientId: number | null; clienteFinalId: number | null };

export type PedidoDeQueEs = { destino?: unknown; id?: unknown } | null | undefined;

export const DE_QUE_ES_INVALIDO = 'Elige si la reunión es de un proyecto, de un cliente de servicio, de un cliente final o interna';
export const DE_QUE_ES_SIN_ID = 'Elige cuál proyecto o cliente';

/** Lo que se guarda. `null` = el pedido no dice nada (no cambiar). Lanza un Error con el texto para el usuario. */
export function camposDeQueEs(pedido: PedidoDeQueEs): CamposDeQueEs | null {
  if (pedido == null) return null;
  const destino = String(pedido.destino ?? '').trim().toUpperCase() as DestinoReunion;
  if (!DESTINOS_REUNION.includes(destino)) throw new Error(DE_QUE_ES_INVALIDO);
  const vacio: CamposDeQueEs = { projectId: null, clientId: null, clienteFinalId: null };
  if (destino === 'INTERNA') return vacio;
  const id = Number(pedido.id);
  if (!Number.isInteger(id) || id <= 0) throw new Error(DE_QUE_ES_SIN_ID);
  if (destino === 'PROYECTO') return { ...vacio, projectId: id };
  if (destino === 'SERVICIO') return { ...vacio, clientId: id };
  return { ...vacio, clienteFinalId: id };
}

type Ligas = {
  projectId?: number | null;
  clientId?: number | null;
  clienteFinalId?: number | null;
  proyecto?: { id: number; title: string } | null;
  cliente?: { id: number; name: string } | null;
  clienteFinal?: { id: number; nombre: string } | null;
};

export type DeQueEs = { destino: DestinoReunion; id: number | null; nombre: string | null; etiqueta: string };

/** Lo que leen web y apps: «Proyecto · IPADE Santa Fe», «Cliente de servicio · TASK US», «Interna». */
export function deQueEs(r: Ligas): DeQueEs {
  if (r.projectId) {
    const nombre = r.proyecto?.title ?? null;
    return { destino: 'PROYECTO', id: r.projectId, nombre, etiqueta: nombre ? `Proyecto · ${nombre}` : 'Proyecto' };
  }
  if (r.clientId) {
    const nombre = r.cliente?.name ?? null;
    return { destino: 'SERVICIO', id: r.clientId, nombre, etiqueta: nombre ? `Cliente de servicio · ${nombre}` : 'Cliente de servicio' };
  }
  if (r.clienteFinalId) {
    const nombre = r.clienteFinal?.nombre ?? null;
    return { destino: 'COMERCIAL', id: r.clienteFinalId, nombre, etiqueta: nombre ? `Cliente final · ${nombre}` : 'Cliente final' };
  }
  return { destino: 'INTERNA', id: null, nombre: null, etiqueta: 'Interna' };
}

/** Filtro de la lista: `?proyecto=3`, `?cliente=7`, `?clienteFinal=2` (uno a la vez). */
export function filtroDeQueEs(q: { proyecto?: unknown; cliente?: unknown; clienteFinal?: unknown }): Partial<CamposDeQueEs> {
  const n = (v: unknown) => {
    const x = Number(v);
    return Number.isInteger(x) && x > 0 ? x : null;
  };
  const p = n(q.proyecto);
  if (p) return { projectId: p };
  const c = n(q.cliente);
  if (c) return { clientId: c };
  const f = n(q.clienteFinal);
  if (f) return { clienteFinalId: f };
  return {};
}

export const SELECT_LIGAS = {
  projectId: true,
  clientId: true,
  clienteFinalId: true,
  proyecto: { select: { id: true, title: true } },
  cliente: { select: { id: true, name: true } },
  clienteFinal: { select: { id: true, nombre: true } },
} as const;
