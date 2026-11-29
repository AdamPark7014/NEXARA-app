import {
  actualizarMiembro,
  actualizarProyecto,
  cambiarEstadoProyecto,
  type ActualizarProyecto,
  type EstadoProyecto,
  type ProyectoDetalle,
} from "@/lib/proyectos-api";
import { conVersion, elegirVersion } from "@/lib/edicion-simultanea";

/**
 * Guarda la cabecera y, si cambió el responsable, deja al anterior como coordinador.
 *
 * La API mete al nuevo responsable al equipo con ese papel pero no toca al anterior, que se
 * quedaría también como «Responsable» en la lista del equipo. Aquí se corrige en la misma acción.
 *
 * Lleva la versión del proyecto que se cargó (`updatedAt`) para que la API avise si alguien más lo
 * cambió mientras se editaba. `versionForzada` manda otra en su lugar:
 *  - un texto: la versión que se fijó al abrir la edición, o la nueva de «Guardar de todos modos»;
 *  - `null`: ninguna. Lo usa «Hacer responsable» (pestaña Equipo), que no muestra el aviso de conflicto.
 * Sin `versionForzada` (`undefined`) va el `updatedAt` del proyecto que se pasa.
 */
export async function guardarCabecera(
  token: string,
  proyecto: ProyectoDetalle,
  cambios: ActualizarProyecto,
  versionForzada?: string | null,
): Promise<ProyectoDetalle> {
  let detalle = await actualizarProyecto(
    token,
    proyecto.id,
    conVersion(cambios, elegirVersion(proyecto.updatedAt, versionForzada)),
  );
  const anterior = proyecto.responsableId ?? null;
  const nuevo = cambios.responsableId;
  if (nuevo !== undefined && anterior && nuevo !== anterior) {
    const sigueComoResponsable = detalle.members.some((m) => m.userId === anterior && m.role === "RESPONSABLE");
    if (sigueComoResponsable) {
      detalle = await actualizarMiembro(token, proyecto.id, anterior, { role: "COORDINADOR" });
    }
  }
  return detalle;
}

/**
 * Cambia el estado. Al arrancar por primera vez se anota el inicio real, que la API no pone
 * sola: sin él, el cronograma no puede comparar plan contra realidad.
 *
 * Aquí NO va `versionEsperada`: el estado es otra ruta, y el segundo guardado (`actualStartDate`) llega
 * justo después de que el primero movió el `updatedAt`, así que con la versión vieja chocaría contra sí mismo.
 */
export async function cambiarEstado(
  token: string,
  proyecto: ProyectoDetalle,
  hacia: EstadoProyecto,
  extra: { cancelReason?: string; actualEndDate?: string },
  hoy: string,
): Promise<ProyectoDetalle> {
  const detalle = await cambiarEstadoProyecto(token, proyecto.id, { status: hacia, ...extra });
  if (hacia === "ACTIVE" && !detalle.actualStartDate) {
    // Si esto falla, el cambio de estado ya quedó: no se pierde por la fecha.
    return actualizarProyecto(token, proyecto.id, { actualStartDate: hoy }).catch(() => detalle);
  }
  return detalle;
}
