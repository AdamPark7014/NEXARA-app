/**
 * Soporte del Asistente NEXARA, parte 3: el caso tal como se guarda y como se copia.
 *
 * Adam (tarjeta, 16-12-2026): «Avisarme y mi Claude corrige». El asistente no cambia código: deja el caso en la
 * bandeja y este texto es lo que el botón «Copiar para Claude» pone en el portapapeles, para pegarlo en una sesión
 * de trabajo. Lleva lo que la persona escribió y lo que se encontró en los registros; nunca el cuerpo de una
 * petición ni una credencial. Puro: sin Nest ni Prisma.
 */
import type { TemaSoporte } from './soporte-intencion.js';

export type IntentoGuardado = {
  hora: string;
  ruta: string;
  metodo: string;
  ok: boolean;
  httpStatus: number | null;
  codigo: string | null;
  mensaje: string | null;
  /** Qué falló y dónde, como lo anotó el servidor (sin valores ni datos de nadie). Solo para quien lo arregla. */
  interno?: string | null;
};

/** Lo que se guarda en `soporte_casos.evidencia`. */
export type EvidenciaCaso = {
  dia: string;
  registros: Array<{ hora: string; texto: string; nota: string | null }>;
  intentos: IntentoGuardado[];
  rechazos: Array<{ hora: string; motivo: string; detalle: string | null }>;
  general: { errores: number; personas: number };
  otrosReportes: number;
};

export type CasoParaCopiar = {
  id: number;
  tipo: 'falla' | 'sugerencia';
  tema: TemaSoporte | string;
  veredicto: string;
  texto: string;
  resumen: string;
  detalle: string | null;
  insistio: boolean;
  /** Fecha y hora de la empresa, ya escrita. */
  creado: string;
  persona: { nombre: string; puesto: string | null };
  evidencia: EvidenciaCaso | null;
};

export function resumenDeIntento(i: IntentoGuardado): string {
  const estado = i.ok ? 'aceptado' : `${i.httpStatus ?? 'rechazado'}${i.codigo ? ` (${i.codigo})` : ''}${i.mensaje ? ` «${i.mensaje}»` : ''}`;
  return `${i.hora} ${i.metodo} ${i.ruta} → ${estado}${!i.ok && i.interno ? ` [${i.interno}]` : ''}`;
}

const lista = (titulo: string, lineas: string[]) => (lineas.length ? [`${titulo}:`, ...lineas.map((l) => `- ${l}`)] : [`${titulo}: ninguno.`]);

export function casoParaClaude(c: CasoParaCopiar): string {
  const quien = `${c.persona.nombre}${c.persona.puesto ? ` (${c.persona.puesto})` : ''} · ${c.creado} (hora de México)`;
  if (c.tipo === 'sugerencia') {
    return [
      `Sugerencia #${c.id} del personal para NEXARA (${c.veredicto})`,
      `La escribió: ${quien}`,
      '',
      'Lo que propone:',
      `«${c.texto}»`,
      '',
      'Qué te pido:',
      '1. Dime si ayuda a trabajar mejor y qué parte de la plataforma toca (web, API, Android, iOS).',
      '2. Si se puede resolver con un parámetro en Parámetros, propón cuál y su valor de fábrica.',
      '3. No quites controles (ubicación, fotos, evidencias, revisiones, asistencia): si la idea lo pide, dime otra forma de quitar la molestia sin quitar el control.',
      '4. No despliegues ni cambies datos de producción sin mi visto bueno.',
    ].join('\n');
  }
  const e = c.evidencia;
  return [
    `Caso de soporte #${c.id} de NEXARA (${c.tema} · ${c.veredicto})`,
    `Lo reportó: ${quien}`,
    '',
    'Lo que escribió:',
    `«${c.texto}»`,
    ...(c.insistio && c.detalle ? ['', `La persona insistió y agregó: «${c.detalle}»`] : []),
    '',
    'Lo que el asistente encontró en los registros:',
    c.resumen,
    ...(e
      ? [
          `Día revisado: ${e.dia}.`,
          ...lista('Intentos que recibió el servidor', e.intentos.map(resumenDeIntento)),
          ...lista('Registros guardados', e.registros.map((r) => `${r.hora} ${r.texto}${r.nota ? ` ${r.nota}` : ''}`)),
          ...lista('Rechazos con motivo', e.rechazos.map((r) => `${r.hora} ${r.motivo}${r.detalle ? ` · ${r.detalle}` : ''}`)),
          `Ese día, en esa parte de la plataforma: ${e.general.errores} errores del servidor con ${e.general.personas} personas.`,
          `Otras personas con el mismo reporte en 24 horas: ${e.otrosReportes}.`,
        ]
      : []),
    '',
    'Qué te pido:',
    ...(e && e.intentos.length === 0
      ? [
          '1. Al servidor no llegó ningún intento: confirma en la tabla `audit_logs` que esa persona no tiene filas ese día y empieza por la app (repositorio NEXARA-app, rama main).',
          '2. Revisa qué hace la app sin señal o si se cierra antes de enviar: si guarda el envío pendiente y si le avisa a la persona.',
        ]
      : [
          '1. Encuentra la causa en el repositorio NEXARA-app (rama main), empezando por la ruta y la hora de esos intentos en la tabla `audit_logs` (campo `changes`: httpStatus, codigo, interno).',
          '2. Si es de la app, revisa qué pasa cuando no hay señal o la app se cierra antes de enviar.',
        ]),
    '3. Propón el arreglo con su prueba y dime qué plataformas toca (web, API, Android, iOS).',
    '4. No despliegues ni cambies datos de producción sin mi visto bueno.',
  ].join('\n');
}
