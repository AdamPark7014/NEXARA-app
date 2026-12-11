/**
 * Catálogo de parámetros de empresa (ola 2 de «módulos por perfil», PAR-03 y PAR-07). Cada clave
 * tiene tipo, valor por omisión (el que estaba fijo en el código), rango y grupo de pantalla. Se
 * guardan en `system_settings` (el valor de la empresa manda sobre el de plataforma); sin fila, rige
 * el valor por omisión y nada cambia. Puro: sin Nest ni Prisma.
 */
export type TipoParametro = 'hora' | 'entero' | 'decimal';

export type DefParametro = {
  clave: string;
  etiqueta: string;
  ayuda: string;
  grupo: 'Jornada' | 'Asistencia' | 'Actividades' | 'Evidencias' | 'Herramientas' | 'Avisos' | 'Desempeño';
  tipo: TipoParametro;
  porOmision: string | number;
  min?: number;
  max?: number;
  unidad?: string;
  /** Se manda a web y apps en `/me/navigation` (lo que el teléfono necesita sin red). */
  publico?: boolean;
  /**
   * Ya lo lee el sistema. Si no, la pantalla lo enseña como «aún fijo» y no deja guardarlo: un valor
   * que nadie lee haría creer que algo cambió.
   */
  activo?: boolean;
};

export const CATALOGO_PARAMETROS: readonly DefParametro[] = [
  { clave: 'jornada.entrada', activo: true, etiqueta: 'Hora de entrada', ayuda: 'A partir de esta hora cuenta el retardo.', grupo: 'Jornada', tipo: 'hora', porOmision: '10:00', publico: true },
  { clave: 'jornada.salida', activo: true, etiqueta: 'Hora de salida', ayuda: 'Lo trabajado después cuenta como extra (con autorización).', grupo: 'Jornada', tipo: 'hora', porOmision: '18:00', publico: true },
  { clave: 'jornada.gracia_min', activo: true, etiqueta: 'Tolerancia de entrada', ayuda: 'Minutos después de la entrada que aún no son retardo.', grupo: 'Jornada', tipo: 'entero', porOmision: 15, min: 0, max: 60, unidad: 'min', publico: true },
  { clave: 'asistencia.radio_sitio_m', activo: true, etiqueta: 'Radio del sitio al checar', ayuda: 'Distancia máxima al sitio para que la checada cuente como en el lugar.', grupo: 'Asistencia', tipo: 'entero', porOmision: 300, min: 50, max: 2000, unidad: 'm', publico: true },
  { clave: 'actividades.radio_geocerca_m', activo: true, etiqueta: 'Radio de la zona de la actividad', ayuda: 'Quien inicia una actividad debe terminarla dentro de este radio.', grupo: 'Actividades', tipo: 'entero', porOmision: 500, min: 100, max: 5000, unidad: 'm', publico: true },
  { clave: 'evidencias.foto_max_px', etiqueta: 'Tamaño máximo de foto', ayuda: 'Lado mayor al que se reduce cada foto antes de subirla.', grupo: 'Evidencias', tipo: 'entero', porOmision: 1280, min: 640, max: 4096, unidad: 'px', publico: true },
  { clave: 'evidencias.foto_calidad', etiqueta: 'Calidad de foto', ayuda: 'Compresión JPEG (0.3 a 1).', grupo: 'Evidencias', tipo: 'decimal', porOmision: 0.6, min: 0.3, max: 1, publico: true },
  { clave: 'evidencias.lote_max', activo: true, etiqueta: 'Evidencias por lote al aprobar', ayuda: 'Cuántas se aprueban de una vez en la bandeja.', grupo: 'Evidencias', tipo: 'entero', porOmision: 100, min: 10, max: 500, publico: true },
  { clave: 'herramientas.codigo_vigencia_h', etiqueta: 'Vigencia del código de recogida', ayuda: 'Horas que vale el código para recoger herramienta.', grupo: 'Herramientas', tipo: 'entero', porOmision: 48, min: 1, max: 168, unidad: 'h' },
  { clave: 'avisos.plan_hora', etiqueta: 'Aviso del plan del día siguiente', ayuda: 'Hora en que se recuerda armar el plan.', grupo: 'Avisos', tipo: 'hora', porOmision: '17:00' },
  // Desempeño (Adam, 11-12-2026): los pesos del índice y la meta de Rendimiento. Los pesos son relativos: lo que
  // se ve es su parte del total (si suman 100, cada uno es su porcentaje).
  { clave: 'desempeno.peso_confiabilidad', activo: true, etiqueta: 'Peso de Confiabilidad', ayuda: 'Cuánto cuenta entregar a tiempo.', grupo: 'Desempeño', tipo: 'entero', porOmision: 30, min: 0, max: 100, unidad: '%' },
  { clave: 'desempeno.peso_calidad', activo: true, etiqueta: 'Peso de Calidad', ayuda: 'Cuánto cuenta que se apruebe a la primera y la calificación del revisor.', grupo: 'Desempeño', tipo: 'entero', porOmision: 25, min: 0, max: 100, unidad: '%' },
  { clave: 'desempeno.peso_rendimiento', activo: true, etiqueta: 'Peso de Rendimiento', ayuda: 'Cuánto cuentan las horas estándar ganadas contra las horas en jornada.', grupo: 'Desempeño', tipo: 'entero', porOmision: 30, min: 0, max: 100, unidad: '%' },
  { clave: 'desempeno.peso_disciplina', activo: true, etiqueta: 'Peso de Disciplina', ayuda: 'Cuánto cuentan la puntualidad, el registro completo y el uniforme.', grupo: 'Desempeño', tipo: 'entero', porOmision: 15, min: 0, max: 100, unidad: '%' },
  { clave: 'desempeno.meta_campo', activo: true, etiqueta: 'Meta de Rendimiento en campo', ayuda: 'Horas estándar ganadas ÷ horas en jornada que se esperan de quien sale a campo.', grupo: 'Desempeño', tipo: 'entero', porOmision: 60, min: 20, max: 100, unidad: '%' },
  { clave: 'desempeno.meta_oficina', activo: true, etiqueta: 'Meta de Rendimiento en oficina', ayuda: 'Lo mismo para quien trabaja en oficina.', grupo: 'Desempeño', tipo: 'entero', porOmision: 70, min: 20, max: 100, unidad: '%' },
  { clave: 'avisos.cierre_hora', etiqueta: 'Aviso de cierre del día', ayuda: 'Hora del resumen de cierre a dirección.', grupo: 'Avisos', tipo: 'hora', porOmision: '18:30' },
];

export const CLAVES_PARAMETROS = new Set(CATALOGO_PARAMETROS.map((p) => p.clave));

export function defDe(clave: string): DefParametro | undefined {
  return CATALOGO_PARAMETROS.find((p) => p.clave === clave);
}

/** Lee lo guardado; si no sirve (vacío, fuera de rango, mal escrito), regresa el valor por omisión. */
export function leerValor(def: DefParametro, crudo: string | null | undefined): string | number {
  if (crudo == null || crudo.trim() === '') return def.porOmision;
  const r = validarValor(def, crudo);
  return r.ok ? r.valor : def.porOmision;
}

export function validarValor(def: DefParametro, crudo: unknown): { ok: true; valor: string | number } | { ok: false; error: string } {
  const texto = String(crudo ?? '').trim();
  if (def.tipo === 'hora') {
    const m = texto.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (!m) return { ok: false, error: `${def.etiqueta}: escribe la hora en 24 h, como 09:30` };
    return { ok: true, valor: `${m[1].padStart(2, '0')}:${m[2]}` };
  }
  const n = Number(texto.replace(',', '.'));
  if (!Number.isFinite(n)) return { ok: false, error: `${def.etiqueta}: escribe un número` };
  if (def.tipo === 'entero' && !Number.isInteger(n)) return { ok: false, error: `${def.etiqueta}: sin decimales` };
  if (def.min != null && n < def.min) return { ok: false, error: `${def.etiqueta}: mínimo ${def.min}${def.unidad ? ` ${def.unidad}` : ''}` };
  if (def.max != null && n > def.max) return { ok: false, error: `${def.etiqueta}: máximo ${def.max}${def.unidad ? ` ${def.unidad}` : ''}` };
  return { ok: true, valor: n };
}
