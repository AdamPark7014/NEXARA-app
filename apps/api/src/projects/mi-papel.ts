import { esContadora } from '../gestion-viaticos/gestion-viaticos.helpers.js';
import { llevaElProyecto, type ProyectoDeQuien } from '../common/visibilidad/visibilidad.js';

export type ActorPapel = { id: number; isSuperAdmin?: boolean | null; roleKey?: string | null; email?: string | null; puesto?: string | null };
export type PapelEnProyecto = { gestiona: boolean; veDinero: boolean };

/**
 * Qué le toca a quien abre la ficha (Adam, 18-12-2026: «que un proyecto solo vea lo que tiene que ver»).
 * Gestiona (cambiar estado, editar, equipo, plan): quien lleva el proyecto y la dirección general.
 * Ve el dinero (cotización, presupuesto, costos): ellos y la contadora. Los demás ven su parte, sin botones.
 * Luis (rol `dir_operaciones`, Adam 18-12-2026: «ve las fichas de todos los proyectos, pero no ve costos de todos,
 * solo de los suyos»): gestiona todos; el dinero solo de los que lleva.
 * La API aplica la misma regla al dinero (`OcultarMontosInterceptor.porPapel`).
 */
export function papelEnProyecto(actor: ActorPapel, p: ProyectoDeQuien): PapelEnProyecto {
  const direccion = Boolean(actor.isSuperAdmin) || String(actor.roleKey ?? '').toLowerCase() === 'ceo';
  const lleva = llevaElProyecto(actor, p);
  const supervisorGeneral = String(actor.roleKey ?? '').toLowerCase() === 'dir_operaciones';
  const contadora = esContadora({ roleKey: actor.roleKey ?? null, email: actor.email ?? null, puesto: actor.puesto ?? null, isSuperAdmin: false });
  return { gestiona: direccion || lleva || supervisorGeneral, veDinero: direccion || lleva || contadora };
}
