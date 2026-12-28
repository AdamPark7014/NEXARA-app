/** Cómo se lee en la actividad lo que ya tiene asignado. Web y apps pintan estos textos tal cual. */
import { RUBROS_GASTO } from '../viaticos/destino-gasto.js';

export type RecursoAsignado = {
  tipo: 'viatico' | 'herramienta' | 'material';
  id: number;
  titulo: string;
  detalle: string;
  estado: string;
  tono: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
};

type Estado = Pick<RecursoAsignado, 'estado' | 'tono'>;
type Persona = { nombre: string | null } | null | undefined;

const pesos = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
const juntar = (...x: Array<string | null | undefined>) => x.map((p) => (p ?? '').trim()).filter(Boolean).join(' · ');
const rubro = (clave: unknown) => RUBROS_GASTO.find((r) => r.clave === String(clave ?? '').trim().toUpperCase())?.etiqueta;

export function filaDeViatico(v: {
  id: number; motivo: string | null; categoria?: unknown; estatus: string; montoSolicitado: unknown; montoAprobado: unknown; montoComprobado: unknown;
  User: Persona; repartos: Array<{ monto: unknown }>;
}): RecursoAsignado {
  // Repartido entre varias actividades, aquí cuenta solo la parte de esta.
  const monto = Number(v.repartos[0]?.monto ?? v.montoAprobado ?? v.montoSolicitado) || 0;
  const estados: Record<string, Estado> = {
    Pendiente: { estado: 'Por autorizar', tono: 'warning' },
    Aprobado: { estado: 'Por depositar', tono: 'info' },
    Pagado: v.montoComprobado == null ? { estado: 'Depositado', tono: 'info' } : { estado: 'Comprobado', tono: 'success' },
  };
  return { tipo: 'viatico', id: v.id, titulo: v.motivo?.trim() || rubro(v.categoria) || 'Viático', detalle: juntar(v.User?.nombre, pesos(monto)), ...(estados[v.estatus] ?? { estado: v.estatus, tono: 'neutral' }) };
}

const HERRAMIENTA: Record<string, Estado> = {
  PENDING: { estado: 'Por aprobar', tono: 'warning' },
  APPROVED: { estado: 'Apartada', tono: 'info' },
  IN_USE: { estado: 'En uso', tono: 'info' },
  RETURNED: { estado: 'Devuelta', tono: 'success' },
  DAMAGED: { estado: 'Devuelta con daños', tono: 'danger' },
};

export const filaDeHerramienta = (t: { id: number; toolName: string; status: string; usuario: Persona }): RecursoAsignado => ({
  tipo: 'herramienta', id: t.id, titulo: t.toolName, detalle: juntar(t.usuario?.nombre), ...(HERRAMIENTA[t.status] ?? { estado: t.status, tono: 'neutral' }),
});

/** Los mismos textos que `ESTATUS_MATERIAL` de la web. */
const MATERIAL: Record<string, Estado> = {
  PENDIENTE: { estado: 'Por aprobar', tono: 'warning' },
  APARTADO: { estado: 'Apartado', tono: 'info' },
  ENTREGADO: { estado: 'Por comprobar', tono: 'warning' },
  POR_DEVOLVER: { estado: 'Por regresar', tono: 'warning' },
  CERRADO: { estado: 'Comprobado', tono: 'success' },
};

export function filaDeMaterial(m: {
  id: number; estatus: string; usuario: Persona; items: Array<{ pedida: unknown; apartada: unknown; product: { name: string } }>;
}): RecursoAsignado {
  // Lo apartado manda sobre lo pedido; con 0 no se surtió y no se cuenta.
  const cosas = m.items.map((i) => ({ nombre: i.product.name, cuanto: Number(i.apartada ?? i.pedida) || 0 })).filter((i) => i.cuanto > 0);
  const [primera, ...resto] = cosas;
  const titulo = !primera ? 'Material' : `${primera.nombre} × ${primera.cuanto}${resto.length ? ` y ${resto.length} más` : ''}`;
  return { tipo: 'material', id: m.id, titulo, detalle: juntar(m.usuario?.nombre), ...(MATERIAL[m.estatus] ?? { estado: m.estatus, tono: 'neutral' }) };
}
