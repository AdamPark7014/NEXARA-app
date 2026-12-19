/**
 * Justificaciones con IA (Adam, 16-12-2026): cuando alguien escribe su motivo a mano («Otro motivo»), la IA decide si
 * es una razón real (pasa a dirección, además de a su jefe) o una excusa (no calla los avisos y le pide ser proactivo).
 * Solo para el texto libre: la lista cerrada ya la decide el código. Si la IA falla, todo sigue como antes.
 */
export const VEREDICTOS_JUSTIFICACION = ['real', 'excusa', 'sin_asignar'] as const;
export type VeredictoJustificacion = (typeof VEREDICTOS_JUSTIFICACION)[number];

export type LecturaJustificacion = {
  veredicto: VeredictoJustificacion;
  /** Una frase para dirección: qué pasó, sin adornos. */
  resumen: string;
  /** Lo que se le contesta a la persona cuando es excusa. */
  respuesta: string;
};

export const ESQUEMA_JUSTIFICACION: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['veredicto', 'resumen', 'respuesta'],
  properties: {
    veredicto: { type: 'string', enum: [...VEREDICTOS_JUSTIFICACION] },
    resumen: { type: 'string' },
    respuesta: { type: 'string' },
  },
};

export const PROMPT_JUSTIFICACION = `Lees el motivo que escribe una persona de NEXARA (empresa mexicana de seguridad electrónica: CCTV, control de acceso, redes, servicio de campo) cuando la app le avisa que no ha registrado su entrada o que no tiene una actividad en curso dentro de su horario.

Decide el veredicto:
- real: una causa concreta y comprobable que le impide checar o trabajar en una actividad: enfermedad, accidente, cita médica, trámite o visita autorizada, cliente que no da acceso, falta de material o de vehículo, falla de la app con detalle, junta o capacitación con quién o de qué, trabajo en otra área por indicación.
- excusa: no explica nada o es una promesa: «ahorita lo hago», «se me olvidó», «ya voy», «estoy en eso», «luego lo registro», «tráfico» sin más, texto vago o de relleno.
- sin_asignar: dice que no tiene trabajo, que no le han asignado nada o que está esperando a que le digan qué hacer.

resumen: una frase de máximo 140 caracteres para dirección, en tercera persona y sin inventar datos.
respuesta: solo si es excusa, una frase amable y directa de máximo 160 caracteres que le pida registrar lo que está haciendo o iniciar una de sus actividades; si no es excusa, cadena vacía.`;

export const CONFIG_JUSTIFICACION = {
  modelo: 'claude-haiku-5-5',
  esfuerzo: 'low' as const,
  pensar: false,
  maxTokens: 300,
  timeoutMs: 8_000,
  reintentos: 0,
};

export function peticionJustificacion(entrada: { aviso: 'sin_entrada' | 'sin_actividad'; detalle: string }) {
  const situacion = entrada.aviso === 'sin_entrada' ? 'No ha registrado su entrada.' : 'No tiene una actividad en curso.';
  return {
    sistema: [PROMPT_JUSTIFICACION],
    usuario: `Aviso: ${situacion}\nMotivo que escribió: ${entrada.detalle.trim().slice(0, 600)}`,
    esquema: ESQUEMA_JUSTIFICACION,
    modelo: CONFIG_JUSTIFICACION.modelo,
    esfuerzo: CONFIG_JUSTIFICACION.esfuerzo,
    pensar: CONFIG_JUSTIFICACION.pensar,
    maxTokens: CONFIG_JUSTIFICACION.maxTokens,
    timeoutMs: CONFIG_JUSTIFICACION.timeoutMs,
    reintentos: CONFIG_JUSTIFICACION.reintentos,
  };
}

/** Solo valores válidos; cualquier cosa rara devuelve `null` y se sigue como si no hubiera IA. */
export function limpiarJustificacion(datos: Partial<LecturaJustificacion> | null | undefined): LecturaJustificacion | null {
  const veredicto = datos?.veredicto;
  if (!veredicto || !(VEREDICTOS_JUSTIFICACION as readonly string[]).includes(veredicto)) return null;
  const resumen = String(datos?.resumen ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const respuesta = String(datos?.respuesta ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  return { veredicto, resumen, respuesta };
}

/** Lo que ve la persona cuando su motivo no justifica el aviso. */
export function respuestaExcusa(lectura: LecturaJustificacion, aviso: 'sin_entrada' | 'sin_actividad'): string {
  if (lectura.respuesta) return lectura.respuesta;
  return aviso === 'sin_entrada'
    ? 'Ese motivo no justifica no checar. Registra tu entrada ahora o escribe la causa concreta.'
    : 'Ese motivo no justifica estar sin actividad. Inicia una de tus actividades o escribe la causa concreta.';
}

/** El aviso a dirección cuando el motivo libre es real. */
export function avisoADireccion(entrada: { nombre: string; aviso: 'sin_entrada' | 'sin_actividad'; resumen: string; detalle: string }) {
  const que = entrada.aviso === 'sin_entrada' ? 'no checó entrada' : 'está sin actividad';
  return {
    title: `${entrada.nombre} ${que}: motivo por revisar`,
    message: entrada.resumen || entrada.detalle.slice(0, 160),
  };
}
