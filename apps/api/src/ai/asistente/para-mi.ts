/**
 * «Asignar con IA» solo para quien escribe (fila 3.17; Adam, 13-12-2026: «hay autoasignación de actividades y hoy en día no
 * pueden autoasignarse las actividades con IA»).
 *
 * Quien no tiene gente a cargo dicta lo que va a hacer y la propuesta sale a su nombre. La actividad la crea
 * `POST me/activities`, que ya pone responsable y creador = uno mismo y el encargo en «ejecución»: aquí solo se deja la
 * propuesta igual a lo que ese alta va a guardar, para que la tarjeta no enseñe nada que no se pueda cumplir.
 *
 * No toca el prompt ni la interpretación: son dos pasos de código, antes y después de `construirPropuestas`.
 */
import type { AccionPlan, PersonaAsignable, PropuestaActividad, Referencia } from './asistente-actividades.js';
import { TIPOS_ACTIVIDAD, type TipoActividad } from './tipos-actividad.js';

/** Lo que uno puede darse: lo que puede crear más lo que le pueden asignar, y siempre una tarea (igual que `kindsForSelf` del formulario). */
export function tiposParaMi(crea: readonly TipoActividad[], recibe: readonly TipoActividad[]): TipoActividad[] {
  const suyos = new Set<TipoActividad>(['tarea', ...crea, ...recibe]);
  return TIPOS_ACTIVIDAD.filter((t) => suyos.has(t));
}

/** Antes de armar las propuestas: toda acción es de quien escribe y la hace en persona. */
export function accionesParaMi(acciones: AccionPlan[], yo: Pick<PersonaAsignable, 'nombre'>): AccionPlan[] {
  // «Voy con Bruno a instalar» puede llegar como dos personas: para quien escribe es una sola actividad.
  return acciones.filter((a) => !a.deOtraPersona).map((a) => ({ ...a, responsable: yo.nombre, encargo: 'ejecucion' as const }));
}

/**
 * Después de armarlas: lo que el alta propia no guarda, fuera. Sin equipo ni cupo (no reparte), y sin campos de evidencia
 * ni herramientas, que solo define quien administra actividades (`activities.manage`); qué fotografiar sigue escrito en
 * las indicaciones. Devuelve propuestas nuevas.
 */
export function soloParaQuienEscribe(propuestas: PropuestaActividad[], yo: Pick<Referencia, 'id' | 'nombre'>): PropuestaActividad[] {
  return propuestas.map((p) => {
    const eraDe = p.responsable?.nombre ?? p.textoResponsable ?? '(sin responsable)';
    const sobran = new Set([p.notaResponsable, ...p.avisos.filter((a) => a.startsWith('Van también:'))].filter(Boolean));
    return {
      ...p,
      resumen: p.resumen.replace(`para ${eraDe}`, `para ${yo.nombre}`),
      textoResponsable: null,
      responsable: { id: yo.id, nombre: yo.nombre },
      responsableOrigen: 'dicho',
      responsableCandidatos: [],
      notaResponsable: null,
      ayudantes: [],
      cupo: null,
      encargo: 'ejecucion',
      camposEvidencia: [],
      herramientas: [],
      faltantes: p.faltantes.filter((f) => f !== 'responsable'),
      preguntas: (p.preguntas ?? []).filter((q) => q.clave !== 'quien'),
      avisos: p.avisos.filter((a) => !sobran.has(a)),
      correcciones: p.correcciones.filter((c) => c.campo !== 'responsable'),
      payload: { ...p.payload, responsableId: yo.id, assignmentCharge: 'ejecucion' },
    };
  });
}
