/**
 * Panel general de Actividades (Adam, 13-12-2026): «que te diga qué está haciendo cada quien y de qué proyecto…
 * "Daniela está haciendo una cotización del proyecto de IPADE"… y cuánto tiempo». Armado puro; el servicio consulta.
 */
import { esTraslado } from '../activities/traslado-destino.js';

export type Vertiente = 'PROYECTO' | 'SERVICIO' | 'OPERATIVO';

export type ActividadEnCurso = {
  id: number;
  titulo: string;
  coreKind: string | null;
  cotizacionId: number | null;
  cctvDisenoId?: number | null;
  projectId: number | null;
  clientId?: number | null;
  clienteFinalId?: number | null;
  proyecto: string | null;
  cliente: string | null;
  tiempoEstimadoMin: number | null;
};

export type SesionAbierta = { userId: number; activityId: number; startedAt: Date };

export type ClaseActividad = 'campo' | 'administrativa';

/**
 * De qué es (Adam, 16-12-2026: «que si se desglosen por proyecto o servicio o traslados o tareas»; 17-12-2026: también
 * clientes comerciales, y lo administrativo u operativo «ahora sí interno», que es TAREA).
 */
export type DeQueEs = 'PROYECTO' | 'SERVICIO' | 'COMERCIAL' | 'TRASLADO' | 'TAREA';

/**
 * En qué vertiente vive una actividad (punto 6.3): con proyecto, Proyectos; de un cliente de servicio (o de tipo
 * servicio), Servicios; lo demás es Operativo, la misma regla de `operativo.service` (sin proyecto ni cliente).
 *
 * El cliente de operación también puede ser el de un proyecto: sin proyecto ligado, lo dice el tipo que se guardó
 * (`tipoClave`). Antes salía como «Cliente de servicio» (Adam, 22-12-2026).
 */
export function vertienteDe(a: { projectId?: number | null; clientId?: number | null; coreKind?: string | null; tipoClave?: string | null }): Vertiente {
  if (a.projectId) return 'PROYECTO';
  if (a.clientId && a.tipoClave?.startsWith('proyectos.')) return 'PROYECTO';
  if (a.clientId && a.tipoClave?.startsWith('comercial.')) return 'OPERATIVO';
  if (a.clientId || a.coreKind === 'servicio') return 'SERVICIO';
  return 'OPERATIVO';
}

/** De campo o administrativa (punto 6.2): cotizar, armar un plano, lo comercial y las tareas de oficina son administrativas. */
export function claseDe(a: { coreKind?: string | null; cotizacionId?: number | null; cctvDisenoId?: number | null }): ClaseActividad {
  return a.cotizacionId || a.cctvDisenoId || ['comercial', 'tarea', 'administrativa'].includes(a.coreKind ?? '') ? 'administrativa' : 'campo';
}

/** «Proyecto IPADE», «Servicio de TaskUs», «Operativo»: dónde vive la actividad, en palabras. */
export function lugarDe(vertiente: Vertiente, proyecto: string | null | undefined, cliente: string | null | undefined): string {
  const p = proyecto?.trim();
  const c = cliente?.trim();
  if (vertiente === 'PROYECTO') return p ? `Proyecto ${p}` : c ? `Proyectos de ${c}, falta decir cuál` : 'Proyecto';
  if (vertiente === 'SERVICIO') return c ? `Servicio de ${c}` : 'Servicio';
  return 'Operativo';
}

export type ActividadConLugar = {
  titulo?: string | null;
  projectId?: number | null;
  clientId?: number | null;
  coreKind?: string | null;
  tipoClave?: string | null;
  cotizacionId?: number | null;
  cctvDisenoId?: number | null;
  clienteFinalId?: number | null;
  project?: { title: string | null; client?: { id: number; name: string | null } | null } | null;
  client?: { name: string | null } | null;
  clienteFinal?: { nombre: string | null } | null;
};

/**
 * De qué proyecto y de qué cliente es, para filtrar (Adam, 17-12-2026). La clave junta los dos padrones de clientes
 * que puede traer una actividad: `op:` el de operación (proyectos y servicios) y `cf:` el comercial (cliente final).
 */
export function deQuienEs(a: ActividadConLugar): { proyectoId: number | null; proyecto: string | null; clienteClave: string | null; cliente: string | null } {
  const proyectoId = a.projectId ?? null;
  const proyecto = proyectoId ? a.project?.title?.trim() || null : null;
  const deOperacion = a.project?.client?.id ?? a.clientId ?? null;
  if (deOperacion) {
    const nombre = (a.project?.client?.id ? a.project.client.name : a.client?.name)?.trim() || null;
    return { proyectoId, proyecto, clienteClave: `op:${deOperacion}`, cliente: nombre };
  }
  if (a.clienteFinalId) return { proyectoId, proyecto, clienteClave: `cf:${a.clienteFinalId}`, cliente: a.clienteFinal?.nombre?.trim() || null };
  return { proyectoId, proyecto, clienteClave: null, cliente: null };
}

/** Clase, vertiente y lugar de una actividad tal como sale de la base. Una sola regla para tablero, panel y apps. */
export function dondeVive(a: ActividadConLugar): { clase: ClaseActividad; vertiente: Vertiente; deQueEs: DeQueEs; lugar: string } {
  const vertiente = vertienteDe(a);
  if (esTraslado(a.titulo)) {
    // Un traslado es trabajo de campo y vive en su proyecto o servicio; en la lista se cuenta aparte.
    const p = a.project?.title?.trim();
    const c = a.client?.name?.trim();
    const lugar = p ? `Traslado del proyecto ${p}` : c ? `Traslado de ${c}` : 'Traslado';
    return { clase: 'campo', vertiente, deQueEs: 'TRASLADO', lugar };
  }
  if (vertiente === 'OPERATIVO' && (a.clienteFinalId || a.clientId)) {
    const nombre = (a.clienteFinalId ? a.clienteFinal?.nombre : a.client?.name)?.trim();
    return { clase: claseDe(a), vertiente, deQueEs: 'COMERCIAL', lugar: nombre ? `Cliente comercial ${nombre}` : 'Cliente comercial' };
  }
  const deQueEs: DeQueEs = vertiente === 'OPERATIVO' ? 'TAREA' : vertiente;
  return { clase: claseDe(a), vertiente, deQueEs, lugar: lugarDe(vertiente, a.project?.title, a.client?.name) };
}

/** «Daniela está haciendo la cotización de IPADE»: una frase corta, sin tecnicismos. */
export function fraseDe(nombre: string, a: ActividadEnCurso): string {
  const quien = nombre.trim().split(/\s+/)[0] || nombre;
  const donde = a.proyecto ? ` del proyecto ${a.proyecto}` : a.cliente ? ` de ${a.cliente}` : '';
  if (a.cotizacionId) return `${quien} está haciendo una cotización${donde}`;
  return `${quien} está en «${a.titulo}»${donde}`;
}

export function panel(
  sesiones: SesionAbierta[],
  actividades: Map<number, ActividadEnCurso>,
  nombres: Map<number, string>,
  minutosPrevios: Map<string, number>,
  ahora: Date,
) {
  const filas = sesiones
    .map((s) => {
      const a = actividades.get(s.activityId);
      if (!a) return null;
      const nombre = nombres.get(s.userId) ?? `Persona ${s.userId}`;
      const corriendo = Math.max(0, Math.round((ahora.getTime() - s.startedAt.getTime()) / 60000));
      const minutos = corriendo + (minutosPrevios.get(`${s.userId}:${s.activityId}`) ?? 0);
      return {
        userId: s.userId,
        nombre,
        actividadId: a.id,
        frase: fraseDe(nombre, a),
        vertiente: vertienteDe(a),
        clase: claseDe(a),
        proyectoId: a.projectId,
        desde: s.startedAt,
        minutos,
        estimadoMin: a.tiempoEstimadoMin,
        pasada: a.tiempoEstimadoMin != null && a.tiempoEstimadoMin > 0 && minutos > a.tiempoEstimadoMin * 1.1,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  return {
    enCurso: filas,
    cuenta: {
      personas: new Set(filas.map((f) => f.userId)).size,
      campo: filas.filter((f) => f.clase === 'campo').length,
      administrativas: filas.filter((f) => f.clase === 'administrativa').length,
    },
  };
}
