import { esContadora } from '../gestion-viaticos/gestion-viaticos.helpers.js';
import { llevaElProyecto, type ProyectoDeQuien } from '../common/visibilidad/visibilidad.js';

export type ActorPapel = { id: number; isSuperAdmin?: boolean | null; roleKey?: string | null; email?: string | null; puesto?: string | null };
export type PapelEnProyecto = { gestiona: boolean; veDinero: boolean };

/**
 * Qué le toca a quien abre la ficha (Adam, 18-12-2026: «que un proyecto solo vea lo que tiene que ver»).
 * Gestiona (cambiar estado, editar, equipo, plan): quien lleva el proyecto y la dirección general.
 * Ve el dinero (cotización, presupuesto, costos): ellos y la contadora. Los demás ven su parte, sin botones.
 * No depende del interruptor de visibilidad: es lo que la ficha enseña, no lo que la API deja leer.
 */
export function papelEnProyecto(actor: ActorPapel, p: ProyectoDeQuien): PapelEnProyecto {
  const direccion = Boolean(actor.isSuperAdmin) || String(actor.roleKey ?? '').toLowerCase() === 'ceo';
  const gestiona = direccion || llevaElProyecto(actor, p);
  const contadora = esContadora({ roleKey: actor.roleKey ?? null, email: actor.email ?? null, puesto: actor.puesto ?? null, isSuperAdmin: false });
  return { gestiona, veDinero: gestiona || contadora };
}
