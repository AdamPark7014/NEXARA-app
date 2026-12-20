/**
 * Aprender de lo que se corrige en «Asignar con IA» (13-12-2026). Sin IA, puro y con pruebas.
 *
 * Hasta hoy nadie sabía qué tanto acertaba el asistente: la tarjeta se corregía y se creaba, y la
 * propuesta original se perdía. Ahora cada propuesta queda en la bitácora (`audit_logs`,
 * `entityType = AsistenteIaPropuesta`) y aquí se empata con la actividad que de verdad se creó (misma
 * persona que asignó, minutos después, título parecido) para ver campo por campo qué se cambió.
 * Con eso se decide qué regla de código mejorar, en vez de adivinar.
 */
export const ENTIDAD_PROPUESTA_IA = 'AsistenteIaPropuesta';

/** Lo que se guarda de cada propuesta: solo lo que se compara (nada de catálogos ni candidatos). */
export type PropuestaGuardada = {
  titulo: string;
  coreKind: string;
  subtipo: string | null;
  responsableId: number | null;
  responsableOrigen: string | null;
  clientId: number | null;
  projectId: number | null;
  /** `AAAA-MM-DD` del inicio en hora de México. */
  dia: string | null;
  tiempoEstimadoMin: number | null;
  prioridad: string | null;
};

/** La actividad creada, con los mismos campos. */
export type ActividadCreada = PropuestaGuardada & { id: number; creadaEn: Date };

export const CAMPOS_COMPARADOS = ['tipo', 'subtipo', 'responsable', 'cliente', 'proyecto', 'dia', 'duracion', 'prioridad'] as const;
export type CampoComparado = (typeof CAMPOS_COMPARADOS)[number];

const sinAcentos = (s: string | null | undefined) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Parecido de títulos por palabras (Jaccard), 0 a 1. */
export function parecidoTitulo(a: string, b: string): number {
  const pa = new Set(sinAcentos(a).split(' ').filter((w) => w.length > 2));
  const pb = new Set(sinAcentos(b).split(' ').filter((w) => w.length > 2));
  if (!pa.size || !pb.size) return 0;
  let comunes = 0;
  for (const w of pa) if (pb.has(w)) comunes++;
  return comunes / (pa.size + pb.size - comunes);
}

/** Ventana después de proponer en la que se considera que la actividad salió de la propuesta. */
export const VENTANA_EMPATE_MS = 30 * 60_000;

/**
 * La actividad creada que corresponde a una propuesta: después de proponer, dentro de la ventana, y la
 * de título más parecido (mínimo 0.34) que no se haya usado ya. null si la propuesta se descartó.
 */
export function empatar(
  propuesta: PropuestaGuardada,
  propuestaEn: Date,
  creadas: ActividadCreada[],
  usadas: Set<number>,
): ActividadCreada | null {
  let mejor: { a: ActividadCreada; p: number } | null = null;
  for (const a of creadas) {
    if (usadas.has(a.id)) continue;
    const dt = a.creadaEn.getTime() - propuestaEn.getTime();
    if (dt < 0 || dt > VENTANA_EMPATE_MS) continue;
    const p = parecidoTitulo(propuesta.titulo, a.titulo) + (propuesta.responsableId && propuesta.responsableId === a.responsableId ? 0.15 : 0);
    if (p >= 0.34 && (!mejor || p > mejor.p)) mejor = { a, p };
  }
  return mejor?.a ?? null;
}

/** Qué campos cambió quien asignó antes de crear. */
export function camposCorregidos(p: PropuestaGuardada, a: PropuestaGuardada): CampoComparado[] {
  const cambio: CampoComparado[] = [];
  if (p.coreKind !== a.coreKind) cambio.push('tipo');
  else if (sinAcentos(p.subtipo) !== sinAcentos(a.subtipo)) cambio.push('subtipo');
  if ((p.responsableId ?? null) !== (a.responsableId ?? null)) cambio.push('responsable');
  if ((p.clientId ?? null) !== (a.clientId ?? null)) cambio.push('cliente');
  if ((p.projectId ?? null) !== (a.projectId ?? null)) cambio.push('proyecto');
  if ((p.dia ?? null) !== (a.dia ?? null)) cambio.push('dia');
  // Diferencias de menos de 15 min o 20 % no son corrección: es redondeo.
  const dp = p.tiempoEstimadoMin ?? 0;
  const da = a.tiempoEstimadoMin ?? 0;
  if (Math.abs(dp - da) > Math.max(15, 0.2 * Math.max(dp, da))) cambio.push('duracion');
  if (sinAcentos(p.prioridad) !== sinAcentos(a.prioridad)) cambio.push('prioridad');
  return cambio;
}

export type ReporteAprendizaje = {
  propuestas: number;
  creadas: number;
  descartadas: number;
  /** Creadas sin cambiar ningún campo. */
  sinCambios: number;
  /** Por campo: cuántas veces se corrigió entre las creadas. */
  porCampo: Record<CampoComparado, number>;
  /** Responsable sugerido (nadie dijo quién) que se cambió: la regla de elegir persona falló. */
  sugeridoCambiado: number;
  /** Hasta 20 ejemplos para revisar a mano (sin la instrucción completa). */
  ejemplos: Array<{ titulo: string; campos: CampoComparado[] }>;
};

export function reporteAprendizaje(
  lotes: Array<{ en: Date; userId: number | null; propuestas: PropuestaGuardada[] }>,
  creadasPorUsuario: Map<number, ActividadCreada[]>,
): ReporteAprendizaje {
  const porCampo = Object.fromEntries(CAMPOS_COMPARADOS.map((c) => [c, 0])) as Record<CampoComparado, number>;
  const r: ReporteAprendizaje = { propuestas: 0, creadas: 0, descartadas: 0, sinCambios: 0, porCampo, sugeridoCambiado: 0, ejemplos: [] };
  const usadas = new Set<number>();
  for (const lote of [...lotes].sort((a, b) => a.en.getTime() - b.en.getTime())) {
    const creadas = (lote.userId != null && creadasPorUsuario.get(lote.userId)) || [];
    for (const p of lote.propuestas) {
      r.propuestas++;
      const a = empatar(p, lote.en, creadas, usadas);
      if (!a) {
        r.descartadas++;
        continue;
      }
      usadas.add(a.id);
      r.creadas++;
      const campos = camposCorregidos(p, a);
      if (!campos.length) r.sinCambios++;
      for (const c of campos) porCampo[c]++;
      if (p.responsableOrigen === 'sugerido' && campos.includes('responsable')) r.sugeridoCambiado++;
      if (campos.length && r.ejemplos.length < 20) r.ejemplos.push({ titulo: p.titulo.slice(0, 120), campos });
    }
  }
  return r;
}

/** Una propuesta que alguien corrigió antes de crearla: lo propuesto, lo creado y qué cambió. */
export type Correccion = { en: Date; propuesta: PropuestaGuardada; creada: ActividadCreada; campos: CampoComparado[] };

/** Las propuestas corregidas, más recientes primero (las mismas reglas de empate que el reporte). */
export function correcciones(
  lotes: Array<{ en: Date; userId: number | null; propuestas: PropuestaGuardada[] }>,
  creadasPorUsuario: Map<number, ActividadCreada[]>,
): Correccion[] {
  const usadas = new Set<number>();
  const out: Correccion[] = [];
  for (const lote of [...lotes].sort((a, b) => a.en.getTime() - b.en.getTime())) {
    const creadas = (lote.userId != null && creadasPorUsuario.get(lote.userId)) || [];
    for (const p of lote.propuestas) {
      const a = empatar(p, lote.en, creadas, usadas);
      if (!a) continue;
      usadas.add(a.id);
      const campos = camposCorregidos(p, a);
      if (campos.length) out.push({ en: lote.en, propuesta: p, creada: a, campos });
    }
  }
  return out.reverse();
}

/** Campos que sí enseñan algo al modelo (fecha y cliente dependen del día y del texto, no de un criterio). */
const CAMPOS_QUE_ENSENAN: CampoComparado[] = ['tipo', 'subtipo', 'responsable', 'duracion', 'prioridad'];
export const MAX_LECCIONES = 15;

const tipoDe = (p: PropuestaGuardada) => (p.subtipo ? `${p.coreKind} / ${p.subtipo}` : p.coreKind);
const horas = (min: number | null) => (min == null ? 'sin tiempo' : min % 60 === 0 ? `${min / 60} h` : `${min} min`);

/**
 * Las correcciones recientes convertidas en ejemplos para el prompt (20-12-2026): así el asistente aprende el
 * criterio de la empresa (qué tipo, quién, cuánto tarda) sin reentrenar nada. Una lección por título parecido; solo
 * los campos que enseñan; nombres de persona solo si se conocen. Puro: el servicio lo cachea por empresa.
 */
export function bloqueLecciones(lista: Correccion[], nombres: Map<number, string>, max = MAX_LECCIONES): string {
  const lineas: string[] = [];
  const vistos: string[] = [];
  for (const c of lista) {
    const campos = c.campos.filter((x) => CAMPOS_QUE_ENSENAN.includes(x));
    if (!campos.length) continue;
    if (vistos.some((t) => parecidoTitulo(t, c.creada.titulo) >= 0.6)) continue;
    const cambios: string[] = [];
    if (campos.includes('tipo') || campos.includes('subtipo')) cambios.push(`tipo ${tipoDe(c.propuesta)} → ${tipoDe(c.creada)}`);
    if (campos.includes('responsable')) {
      const quien = c.creada.responsableId != null ? nombres.get(c.creada.responsableId) : null;
      if (quien) cambios.push(`responsable → ${quien}`);
    }
    if (campos.includes('duracion')) cambios.push(`duración ${horas(c.propuesta.tiempoEstimadoMin)} → ${horas(c.creada.tiempoEstimadoMin)}`);
    if (campos.includes('prioridad') && c.creada.prioridad) cambios.push(`prioridad → ${c.creada.prioridad}`);
    if (!cambios.length) continue;
    vistos.push(c.creada.titulo);
    lineas.push(`- «${c.creada.titulo.slice(0, 90)}»: ${cambios.join('; ')}`);
    if (lineas.length >= max) break;
  }
  if (!lineas.length) return '';
  return [
    'Correcciones recientes de esta empresa a tus propuestas (lo que propusiste → lo que la persona dejó). Úsalas como criterio para casos parecidos; la instrucción de hoy manda si dice otra cosa:',
    ...lineas,
  ].join('\n');
}

/** Día `AAAA-MM-DD` en hora de México. */
export function diaMexico(f: Date | string | null | undefined): string | null {
  if (!f) return null;
  const d = new Date(f);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Lo comparable del cuerpo de alta (`payload` de la propuesta o una fila de `Activity`). */
export function guardable(cuerpo: Record<string, unknown>, responsableOrigen: string | null = null): PropuestaGuardada {
  const coreKind = str(cuerpo.coreKind) ?? 'tarea';
  return {
    titulo: String(cuerpo.titulo ?? '').slice(0, 200),
    coreKind,
    subtipo: coreKind === 'servicio' ? str(cuerpo.ticketType) : str(cuerpo.ticketTypeCustom),
    responsableId: num(cuerpo.responsableId),
    responsableOrigen,
    clientId: num(cuerpo.clientId),
    projectId: num(cuerpo.projectId),
    dia: diaMexico(cuerpo.fechaInicio as string | Date | null | undefined),
    tiempoEstimadoMin: num(cuerpo.tiempoEstimadoMin),
    prioridad: str(cuerpo.prioridad),
  };
}
