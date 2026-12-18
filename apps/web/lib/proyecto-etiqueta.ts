/**
 * Cómo se nombra un proyecto en un selector (Adam, 18-12-2026: «esto de Ibero Puebla es un proyecto, pero no me deja
 * ver qué es… Gestión de vigilancia»; «no me deja seleccionar Bodega Cuautitlán»).
 *
 * El título solo («Gestión de vigilancia», «Suministro de equipos») no dice de quién es: se le pone el cliente al lado.
 * Y en un selector de proyectos nunca se esconden los de otros clientes: primero los del cliente elegido, luego el resto.
 */

type ConCliente = { id: number; nombre?: string; title?: string; clientId?: number; clienteNombre?: string | null; client?: { id: number; name: string } | null };

const normal = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** «Gestión de vigilancia · IBERO PUEBLA». Si el título ya trae el nombre del cliente, no se repite. */
export function etiquetaProyecto(p: ConCliente): string {
  const titulo = String(p.title ?? p.nombre ?? "").trim();
  const cliente = String(p.client?.name ?? p.clienteNombre ?? "").trim();
  if (!cliente) return titulo;
  if (!titulo) return cliente;
  if (normal(titulo).includes(normal(cliente))) return titulo;
  return `${titulo} · ${cliente}`;
}

function clienteDe(p: ConCliente): number | null {
  const id = p.client?.id ?? p.clientId;
  return id == null ? null : Number(id);
}

/** Los del cliente elegido primero; los demás aparte, ordenados por cliente y título. Sin cliente: todos juntos. */
export function proyectosPorCliente<T extends ConCliente>(lista: T[], clienteId: number | null | undefined): { delCliente: T[]; otros: T[] } {
  const orden = (a: T, b: T) => etiquetaProyecto(a).localeCompare(etiquetaProyecto(b), "es");
  if (!clienteId) return { delCliente: [...lista].sort(orden), otros: [] };
  const delCliente = lista.filter((p) => clienteDe(p) === Number(clienteId) || clienteDe(p) == null);
  const otros = lista.filter((p) => !delCliente.includes(p)).sort(orden);
  return { delCliente, otros };
}
