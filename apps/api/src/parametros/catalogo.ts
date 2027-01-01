/**
 * Catálogo de parámetros de empresa (ola 2 de «módulos por perfil», PAR-03 y PAR-07). Cada clave
 * tiene tipo, valor por omisión (el que estaba fijo en el código), rango y grupo de pantalla. Se
 * guardan en `system_settings` (el valor de la empresa manda sobre el de plataforma); sin fila, rige
 * el valor por omisión y nada cambia. Puro: sin Nest ni Prisma.
 */
/** `lista`: varias opciones de `opciones`, guardadas como claves separadas por coma. */
export type TipoParametro = 'hora' | 'entero' | 'decimal' | 'lista';

export type DefParametro = {
  clave: string;
  etiqueta: string;
  ayuda: string;
  grupo: 'Jornada' | 'Asistencia' | 'Actividades' | 'Evidencias' | 'Herramientas' | 'Avisos' | 'Desempeño' | 'Proyectos' | 'Cotizaciones' | 'Asistente' | 'Traslados';
  tipo: TipoParametro;
  porOmision: string | number;
  min?: number;
  max?: number;
  unidad?: string;
  /** Solo `lista`: lo que se puede elegir. */
  opciones?: ReadonlyArray<{ valor: string; etiqueta: string }>;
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
  { clave: 'evidencias.tramo_max_m', activo: true, etiqueta: 'Tramo máximo de cable y tubería', ayuda: 'Cada cuántos metros se pide un antes y un después al documentar cable o tubería.', grupo: 'Evidencias', tipo: 'entero', porOmision: 30, min: 5, max: 100, unidad: 'm' },
  { clave: 'evidencias.lote_max', activo: true, etiqueta: 'Evidencias por lote al aprobar', ayuda: 'Cuántas se aprueban de una vez en la bandeja.', grupo: 'Evidencias', tipo: 'entero', porOmision: 100, min: 10, max: 500, publico: true },
  { clave: 'evidencias.prerevision_ia', activo: true, etiqueta: 'Revisión previa con IA', ayuda: 'Con 1, la IA mira las fotos de cada evidencia enviada (borrosa o no corresponde a lo pedido) antes que el jefe. Con 0 solo cuenta la regla (fotos y hora). Cuesta menos de US$1 al mes.', grupo: 'Evidencias', tipo: 'entero', porOmision: 1, min: 0, max: 1 },
  { clave: 'activities.overdue_reminder_hours', activo: true, etiqueta: 'Recordar una actividad atrasada', ayuda: 'Cada cuántas horas se vuelve a avisar de una actividad que sigue atrasada. Con 0 se avisa una sola vez, al atrasarse.', grupo: 'Actividades', tipo: 'entero', porOmision: 0, min: 0, max: 168, unidad: 'h' },
  { clave: 'herramientas.codigo_vigencia_h', activo: true, etiqueta: 'Vigencia del código de recogida', ayuda: 'Horas que vale el código para recoger herramienta, desde que se aprueba la solicitud.', grupo: 'Herramientas', tipo: 'entero', porOmision: 48, min: 1, max: 168, unidad: 'h' },
  { clave: 'avisos.plan_hora', activo: true, etiqueta: 'Aviso del plan del día siguiente', ayuda: 'Hora, de lunes a viernes, en que se le recuerda a cada encargado que falta su plan del día siguiente. Sale en la vuelta de 5 minutos que sigue a esa hora.', grupo: 'Avisos', tipo: 'hora', porOmision: '17:00' },
  // Desempeño (Adam, 11-12-2026): los pesos del índice y la meta de Rendimiento. Los pesos son relativos: lo que
  // se ve es su parte del total (si suman 100, cada uno es su porcentaje).
  { clave: 'desempeno.peso_confiabilidad', activo: true, etiqueta: 'Peso de Confiabilidad', ayuda: 'Cuánto cuenta entregar a tiempo.', grupo: 'Desempeño', tipo: 'entero', porOmision: 30, min: 0, max: 100, unidad: '%' },
  { clave: 'desempeno.peso_calidad', activo: true, etiqueta: 'Peso de Calidad', ayuda: 'Cuánto cuenta que se apruebe a la primera y la calificación del revisor.', grupo: 'Desempeño', tipo: 'entero', porOmision: 25, min: 0, max: 100, unidad: '%' },
  { clave: 'desempeno.peso_rendimiento', activo: true, etiqueta: 'Peso de Rendimiento', ayuda: 'Cuánto cuentan las horas estándar ganadas contra las horas en jornada.', grupo: 'Desempeño', tipo: 'entero', porOmision: 30, min: 0, max: 100, unidad: '%' },
  { clave: 'desempeno.peso_disciplina', activo: true, etiqueta: 'Peso de Disciplina', ayuda: 'Cuánto cuentan la puntualidad, el registro completo y el uniforme.', grupo: 'Desempeño', tipo: 'entero', porOmision: 15, min: 0, max: 100, unidad: '%' },
  { clave: 'desempeno.meta_campo', activo: true, etiqueta: 'Meta de Rendimiento en campo', ayuda: 'Horas estándar ganadas ÷ horas en jornada que se esperan de quien sale a campo.', grupo: 'Desempeño', tipo: 'entero', porOmision: 60, min: 20, max: 100, unidad: '%' },
  { clave: 'desempeno.meta_oficina', activo: true, etiqueta: 'Meta de Rendimiento en oficina', ayuda: 'Lo mismo para quien trabaja en oficina.', grupo: 'Desempeño', tipo: 'entero', porOmision: 70, min: 20, max: 100, unidad: '%' },
  // Ranking de Desempeño (Adam, 12 y 13-12-2026): contra lo planeado, por rango. Todo lo que era fijo se ajusta aquí.
  { clave: 'desempeno.holgura_pct', activo: true, etiqueta: 'Holgura de «en tiempo»', ayuda: 'Cuánto arriba o abajo de las horas planeadas todavía cuenta como en tiempo. Menos es alto rendimiento; más, bajo. Rige igual para el ranking de personas y para el avance de cada proyecto.', grupo: 'Desempeño', tipo: 'entero', porOmision: 10, min: 0, max: 50, unidad: '%' },
  { clave: 'desempeno.minimo_actividades', activo: true, etiqueta: 'Actividades para entrar al ranking', ayuda: 'Cuántas actividades medidas hacen falta en el periodo para tener lugar.', grupo: 'Desempeño', tipo: 'entero', porOmision: 3, min: 1, max: 50 },
  { clave: 'desempeno.castigo_no_cumplida', activo: true, etiqueta: 'Peso de una «No cumplida»', ayuda: 'Cuenta como si hubiera tardado estas veces lo planeado (2 = el doble). Con 1 no castiga.', grupo: 'Desempeño', tipo: 'decimal', porOmision: 2, min: 1, max: 10, unidad: 'veces' },
  { clave: 'desempeno.tope_actividad', activo: true, etiqueta: 'Tope por actividad', ayuda: 'Una sola actividad no cuenta más de estas veces su plan ni menos de esa fracción: un dato raro no mueve el ranking.', grupo: 'Desempeño', tipo: 'decimal', porOmision: 3, min: 1.5, max: 10, unidad: 'veces' },
  {
    clave: 'desempeno.roles_campo', activo: true, etiqueta: 'Quién compite en «Campo y soporte»',
    ayuda: 'Los puestos marcados se comparan entre sí. Los demás compiten en «Administración y mandos». Dirección, RH y la gestora de viáticos no se miden.',
    grupo: 'Desempeño', tipo: 'lista', porOmision: 'ing_campo, ing_soporte',
    opciones: [
      { valor: 'ing_campo', etiqueta: 'Ingeniero de Campo' },
      { valor: 'ing_soporte', etiqueta: 'Ingeniero de Soporte' },
      { valor: 'enc_soporte', etiqueta: 'Encargado de Soporte' },
      { valor: 'coord_operaciones', etiqueta: 'Coordinador de Operaciones' },
      { valor: 'arquitecto', etiqueta: 'Encargado de Obra' },
      { valor: 'administrativo', etiqueta: 'Administrativo' },
      { valor: 'dir_operaciones', etiqueta: 'Director de Operaciones' },
      { valor: 'dir_admin', etiqueta: 'Director Administrativo' },
      { valor: 'coord_ventas', etiqueta: 'Coordinador de Ventas' },
      { valor: 'vendedor', etiqueta: 'Vendedor' },
      { valor: 'lider_diseno', etiqueta: 'Líder de Diseño' },
      { valor: 'disenador', etiqueta: 'Diseñador' },
      { valor: 'contabilidad', etiqueta: 'Contabilidad' },
    ],
  },
  // Planeación de proyectos (ola del 15-12-2026): lo que rige cuando el proyecto no pacta otra cosa. La holgura de
  // «en tiempo» es la misma de Desempeño (`desempeno.holgura_pct`): una sola regla para la persona y para el proyecto.
  { clave: 'proyectos.jornada_h', activo: true, etiqueta: 'Jornada de un proyecto', ayuda: 'Horas por día con las que se planea un proyecto que no pactó otra jornada.', grupo: 'Proyectos', tipo: 'entero', porOmision: 8, min: 4, max: 12, unidad: 'h' },
  { clave: 'proyectos.jornada_maxima_h', activo: true, etiqueta: 'Tope de horas por día', ayuda: 'Ningún proyecto se planea con más horas por día que estas (12 es el tope legal de trabajo continuo).', grupo: 'Proyectos', tipo: 'entero', porOmision: 12, min: 8, max: 12, unidad: 'h' },
  { clave: 'proyectos.dias_semana', activo: true, etiqueta: 'Días de trabajo por semana', ayuda: 'Con cuántos días por semana se calculan las semanas de un proyecto que no dijo otra cosa.', grupo: 'Proyectos', tipo: 'entero', porOmision: 6, min: 1, max: 7, unidad: 'días' },
  { clave: 'proyectos.h_camara', activo: true, etiqueta: 'Horas por cámara', ayuda: 'Horas-persona que se proponen por cada cámara al planear. Cada proyecto las puede cambiar.', grupo: 'Proyectos', tipo: 'decimal', porOmision: 1.5, min: 0.1, max: 24, unidad: 'h' },
  { clave: 'proyectos.h_tuberia_m', activo: true, etiqueta: 'Horas por metro de tubería', ayuda: 'Horas-persona que se proponen por cada metro de tubería.', grupo: 'Proyectos', tipo: 'decimal', porOmision: 0.2, min: 0.01, max: 5, unidad: 'h' },
  { clave: 'proyectos.h_cable_m', activo: true, etiqueta: 'Horas por metro de cable', ayuda: 'Horas-persona que se proponen por cada metro de cable.', grupo: 'Proyectos', tipo: 'decimal', porOmision: 0.05, min: 0.005, max: 5, unidad: 'h' },
  { clave: 'proyectos.h_monitor', activo: true, etiqueta: 'Horas por monitor', ayuda: 'Horas-persona que se proponen por cada monitor.', grupo: 'Proyectos', tipo: 'decimal', porOmision: 1, min: 0.1, max: 24, unidad: 'h' },
  { clave: 'proyectos.h_nvr_rack', activo: true, etiqueta: 'Horas por grabador o rack', ayuda: 'Horas-persona que se proponen por cada NVR o rack.', grupo: 'Proyectos', tipo: 'decimal', porOmision: 4, min: 0.1, max: 48, unidad: 'h' },
  // Insistencia de los avisos (ola del 15-12-2026). De fábrica, lo que Adam aprobó el 03-12 («presionar con insistencia»).
  // Punto 3.9 (Adam, 13-12-2026): «cada uno tiene que tener un rol asignado dentro del proyecto, qué van a hacer cada quien desde un inicio».
  { clave: 'proyectos.exigir_papel_equipo', activo: true, etiqueta: 'Exigir el papel de cada persona', ayuda: 'Con 1, un proyecto no pasa a En curso ni se da por terminado sin su equipo y sin decir qué hará cada persona. Con 0 no se exige.', grupo: 'Proyectos', tipo: 'entero', porOmision: 1, min: 0, max: 1 },
  { clave: 'proyectos.alerta_margen_pct', activo: true, etiqueta: 'Margen crítico de un proyecto', ayuda: 'Debajo de este margen real (presupuesto menos costos) se avisa a dirección. Aplica a los proyectos de venta que aún no pasan a operación.', grupo: 'Proyectos', tipo: 'entero', porOmision: 10, min: 0, max: 50, unidad: '%' },
  { clave: 'avisos.sin_actividad_cada_min', activo: true, etiqueta: 'Repetir «sin actividad»', ayuda: 'Después de los avisos de los 5 y 10 minutos, cada cuánto se le repite a quien está en jornada sin una actividad corriendo. De fábrica cada hora (Adam, 16-12-2026).', grupo: 'Avisos', tipo: 'entero', porOmision: 60, min: 5, max: 120, unidad: 'min' },
  { clave: 'avisos.sin_entrada_cada_min', activo: true, etiqueta: 'Repetir «sin entrada»', ayuda: 'Cada cuánto se le repite «No has registrado tu entrada» a quien no ha checado ni dejó un motivo. De fábrica cada hora (Adam, 16-12-2026).', grupo: 'Avisos', tipo: 'entero', porOmision: 60, min: 2, max: 120, unidad: 'min' },
  { clave: 'avisos.sin_actividad_tope_dia', activo: true, etiqueta: 'Tope de avisos «sin actividad» al día', ayuda: 'Cuántos avisos de «sin actividad» recibe una persona en un día, como máximo.', grupo: 'Avisos', tipo: 'entero', porOmision: 60, min: 1, max: 200 },
  { clave: 'avisos.por_vencer_cada_min', activo: true, etiqueta: 'Repetir «por vencer»', ayuda: 'Cada cuánto se insiste a quien tiene una actividad por vencer o vencida sin entregar.', grupo: 'Avisos', tipo: 'entero', porOmision: 30, min: 10, max: 240, unidad: 'min' },
  { clave: 'avisos.jefe_sin_actividad_desde', activo: true, etiqueta: 'Avisar al jefe: sin actividad', ayuda: 'Desde qué aviso sin respuesta se entera el jefe directo de que su persona sigue sin actividad.', grupo: 'Avisos', tipo: 'entero', porOmision: 4, min: 1, max: 20, unidad: 'avisos' },
  { clave: 'avisos.jefe_sin_entrada_min', activo: true, etiqueta: 'Avisar al jefe: sin entrada', ayuda: 'Minutos después de su hora de entrada, sin checar ni dejar motivo, a los que se entera el jefe directo.', grupo: 'Avisos', tipo: 'entero', porOmision: 30, min: 5, max: 240, unidad: 'min' },
  { clave: 'avisos.tope_diario', activo: true, etiqueta: 'Avisos que suenan al día por persona', ayuda: 'Después de este número, los avisos normales de esa persona esperan al resumen. Lo que le toca hacer y los recordatorios suenan siempre.', grupo: 'Avisos', tipo: 'entero', porOmision: 15, min: 5, max: 100 },
  { clave: 'cotizaciones.borrador_aviso_h', activo: true, etiqueta: 'Preguntar por un borrador', ayuda: 'Horas que una cotización puede seguir en borrador antes de preguntarle a quien la hizo si ya la mandó. Se pregunta una vez por cotización, a las 10 de la mañana.', grupo: 'Cotizaciones', tipo: 'entero', porOmision: 48, min: 12, max: 240, unidad: 'h' },
  { clave: 'cotizaciones.seguimiento_1_dias', activo: true, etiqueta: 'Primer seguimiento', ayuda: 'Días desde que la cotización salió al cliente en que se le pregunta a quien la hizo si ya hubo respuesta.', grupo: 'Cotizaciones', tipo: 'entero', porOmision: 3, min: 1, max: 30, unidad: 'días' },
  { clave: 'cotizaciones.seguimiento_2_dias', activo: true, etiqueta: 'Segundo seguimiento', ayuda: 'Días desde que salió en que se vuelve a preguntar si sigue sin respuesta. Debe ser mayor que el primero; si no, se pregunta un día después del primero.', grupo: 'Cotizaciones', tipo: 'entero', porOmision: 7, min: 2, max: 60, unidad: 'días' },
  { clave: 'cotizaciones.alerta_costo_pct', activo: true, etiqueta: 'Aviso de costo distinto en CT', ayuda: 'Desde qué diferencia entre el costo guardado de una partida y lo que hoy cuesta en CT se avisa a quien cotiza. Solo avisa: no cambia costos ni precios.', grupo: 'Cotizaciones', tipo: 'decimal', porOmision: 3, min: 1, max: 20, unidad: '%' },
  // Punto 8.2 (Adam, 13-12-2026): «tienen que a fuerzas… cotizarlo para un proyecto o un servicio, o un cliente final». El borrador sigue libre.
  { clave: 'cotizaciones.exigir_destino', activo: true, etiqueta: 'Exigir para qué es antes de enviar', ayuda: 'Con 1, una cotización no sale al cliente ni se aprueba sin decir si es de un proyecto, de un cliente de servicio o de un cliente final; el borrador sigue libre. Con 0 no se exige.', grupo: 'Cotizaciones', tipo: 'entero', porOmision: 1, min: 0, max: 1, publico: true },
  // Traslados (Adam, 16-12-2026): «el pasaje creo que cuesta $8.50 de pesos en Puebla… y que se le genere exactamente ese tema en viáticos», «y que si se desvía te diga».
  { clave: 'traslados.pasaje_tarifa', activo: true, etiqueta: 'Pasaje de un camión', ayuda: 'Lo que cuesta subirse a un camión. Se usa cuando Google no publica la tarifa de la ruta: cada camión del trayecto cuenta una vez.', grupo: 'Traslados', tipo: 'decimal', porOmision: 8.5, min: 0, max: 200, unidad: '$' },
  { clave: 'traslados.pasaje_a_viaticos', activo: true, etiqueta: 'Mandar el pasaje a viáticos', ayuda: 'Con 1, al terminar un trayecto en transporte su pasaje queda como solicitud de viáticos de esa persona, pendiente de aprobar como cualquier otra. Con 0 solo se calcula y se enseña.', grupo: 'Traslados', tipo: 'entero', porOmision: 1, min: 0, max: 1 },
  { clave: 'traslados.desvio_metros', activo: true, etiqueta: 'Aviso de desvío', ayuda: 'A cuántos metros de la ruta, en dos ubicaciones seguidas, se le avisa a la persona que se salió del camino. Con 0 no se avisa.', grupo: 'Traslados', tipo: 'entero', porOmision: 300, min: 0, max: 5000, unidad: 'm' },
  // Adam (16-12-2026): «el tema de traslado sí déjalo en operativo, pero que sí tengan que ponerle de dónde, o sea, de qué proyecto es o de qué servicio».
  { clave: 'traslados.exigir_destino', activo: true, etiqueta: 'Exigir de qué proyecto es el traslado', ayuda: 'Con 1, un traslado no se guarda sin su proyecto o servicio: el título propone uno («Traslado Tlaxcala») y, si no hay a cuál, se pide. Con 0 se guarda sin dueño y su pasaje queda en Operativo.', grupo: 'Traslados', tipo: 'entero', porOmision: 1, min: 0, max: 1, publico: true },
  { clave: 'avisos.cierre_hora', activo: true, etiqueta: 'Aviso de cierre del día', ayuda: 'Hora, de lunes a viernes, en que se le recuerda al supervisor que falta entregar el cierre del día a dirección.', grupo: 'Avisos', tipo: 'hora', porOmision: '18:30' },
  // Asistente NEXARA (Adam, 16-12-2026): dónde contesta y cuánto puede gastar. La página pública nace apagada: se
  // enciende aquí cuando dirección ya revisó lo que el asistente dice a los clientes.
  {
    clave: 'asistente.donde', activo: true, etiqueta: 'Dónde contesta el asistente',
    ayuda: 'El chat privado con Nexi de cada persona, la mención @Nexi en los grupos y el panel para clientes de la página pública. Lo que no esté marcado queda apagado.',
    grupo: 'Asistente', tipo: 'lista', porOmision: 'privado, grupos',
    opciones: [
      { valor: 'privado', etiqueta: 'Chat privado del personal' },
      { valor: 'grupos', etiqueta: '@Nexi en los grupos' },
      { valor: 'publico', etiqueta: 'Página pública (clientes)' },
    ],
  },
  { clave: 'asistente.tope_persona_dia', activo: true, etiqueta: 'Preguntas abiertas por persona al día', ayuda: 'Cuántas preguntas de cada persona pueden ir a la IA en un día. Lo que contestan las reglas (pendientes, asistencia, folios, cómo se hace algo) no cuenta.', grupo: 'Asistente', tipo: 'entero', porOmision: 20, min: 5, max: 200 },
  { clave: 'asistente.publico_tope_visitante_dia', activo: true, etiqueta: 'Preguntas por visitante al día', ayuda: 'Cuántas preguntas puede hacer un mismo visitante de la página pública en un día. Al llegar al tope se le ofrece WhatsApp.', grupo: 'Asistente', tipo: 'entero', porOmision: 25, min: 5, max: 200 },
  { clave: 'asistente.publico_tope_dia', activo: true, etiqueta: 'Preguntas de la página pública al día', ayuda: 'Tope de todas las preguntas de visitantes en un día: protege el gasto si alguien abusa. Al llegar al tope el panel solo ofrece WhatsApp y el formulario.', grupo: 'Asistente', tipo: 'entero', porOmision: 400, min: 50, max: 5000 },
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
  if (def.tipo === 'lista') {
    const validas = new Set((def.opciones ?? []).map((o) => o.valor));
    const elegidas = [...new Set(texto.split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
    if (!elegidas.length) return { ok: false, error: `${def.etiqueta}: elige al menos una opción` };
    const ajena = elegidas.find((x) => !validas.has(x));
    if (ajena) return { ok: false, error: `${def.etiqueta}: «${ajena}» no es una opción` };
    // Se guarda en el orden del catálogo, para que dos capturas iguales den el mismo texto.
    return { ok: true, valor: [...validas].filter((v) => elegidas.includes(v)).join(', ') };
  }
  const n = Number(texto.replace(',', '.'));
  if (!Number.isFinite(n)) return { ok: false, error: `${def.etiqueta}: escribe un número` };
  if (def.tipo === 'entero' && !Number.isInteger(n)) return { ok: false, error: `${def.etiqueta}: sin decimales` };
  if (def.min != null && n < def.min) return { ok: false, error: `${def.etiqueta}: mínimo ${def.min}${def.unidad ? ` ${def.unidad}` : ''}` };
  if (def.max != null && n > def.max) return { ok: false, error: `${def.etiqueta}: máximo ${def.max}${def.unidad ? ` ${def.unidad}` : ''}` };
  return { ok: true, valor: n };
}
