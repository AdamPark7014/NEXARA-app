/**
 * Panel general de Actividades (Adam, 13-12-2026): «que te diga qué está haciendo cada quien y de qué proyecto…
 * "Daniela está haciendo una cotización del proyecto de IPADE"… y cuánto tiempo». Armado puro; el servicio consulta.
 */

export type Vertiente = 'PROYECTO' | 'SERVICIO' | 'OPERATIVO';

export type ActividadEnCurso = {
  id: number;
  titulo: string;
  coreKind: string | null;
  cotizacionId: number | null;
  projectId: number | null;
  clienteFinalId?: number | null;
  proyecto: string | null;
  cliente: string | null;
  tiempoEstimadoMin: number | null;
};

export type SesionAbierta = { userId: number; activityId: number; startedAt: Date };

export function vertienteDe(a: Pick<ActividadEnCurso, 'projectId' | 'coreKind' | 'clienteFinalId'>): Vertiente {
  if (a.projectId) return 'PROYECTO';
  if (a.coreKind === 'servicio') return 'SERVICIO';
  return 'OPERATIVO';
}

export function claseDe(a: Pick<ActividadEnCurso, 'coreKind' | 'cotizacionId'>): 'campo' | 'administrativa' {
  return a.cotizacionId || ['comercial', 'tarea', 'administrativa'].includes(a.coreKind ?? '') ? 'administrativa' : 'campo';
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
