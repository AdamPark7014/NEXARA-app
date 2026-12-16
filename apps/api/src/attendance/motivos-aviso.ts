/**
 * Motivo del aviso (Adam, 03-12-2026): «que el sistema presione con insistencia a quien esté en horario laboral sin
 * actividad o sin haber entrado… hasta que registre una justificación válida (día libre otorgado, turno nocturno,
 * etc.). Excusas tipo "ahorita lo agrego" o "se me olvidó" no cuentan».
 *
 * Cómo funciona:
 * - Los avisos de «No has registrado tu entrada» (`recordatorio-entrada`) y «No tienes ninguna actividad en curso»
 *   (`activities/recordatorios-jornada`) siguen insistiendo hasta que la persona checa / inicia una actividad, o
 *   registra aquí un MOTIVO de una lista cerrada, con detalle concreto.
 * - El motivo calla los avisos mientras esté pendiente o aceptado; su jefe directo lo acepta u objeta (la misma
 *   regla que Adam aprobó el 30-11 para la justificación de zona). Objetado: los avisos vuelven en el siguiente turno.
 * - Un motivo NO es una falta justificada para nómina: esa sigue siendo solo de Christian
 *   (`attendance-justifications.service.ts`). Tampoco inventa checadas.
 *
 * Módulo puro: sin Nest ni Prisma.
 */

export type AvisoConMotivo = 'sin_entrada' | 'sin_actividad';
export type EstadoMotivo = 'pendiente' | 'aceptado' | 'objetado';

type Categoria = {
  clave: string;
  etiqueta: string;
  /** Pide a quién lo autorizó (no puede ser la misma persona). */
  pideAutorizo?: boolean;
  /** Solo «sin actividad»: cuánto calla los avisos como máximo (min). «Sin entrada» calla el día. */
  pausaMaxMin?: number;
  /** Mínimo de caracteres del detalle (por omisión `DETALLE_MINIMO`). */
  detalleMinimo?: number;
};

export const DETALLE_MINIMO = 15;
export const DETALLE_MAXIMO = 500;
/** Más de tres motivos del mismo aviso en un día ya no se aceptan: que lo vea su jefe en persona. */
export const TOPE_MOTIVOS_POR_DIA = 3;

export const CATEGORIAS: Record<AvisoConMotivo, Categoria[]> = {
  sin_entrada: [
    { clave: 'dia_libre_otorgado', etiqueta: 'Día libre otorgado', pideAutorizo: true },
    { clave: 'turno_nocturno', etiqueta: 'Hoy me toca turno nocturno u otro horario' },
    { clave: 'incapacidad', etiqueta: 'Incapacidad o enfermedad' },
    { clave: 'permiso_autorizado', etiqueta: 'Permiso autorizado por mi jefe', pideAutorizo: true },
    { clave: 'trabajo_fuera', etiqueta: 'Trabajo fuera, autorizado (cliente, proveedor, trámite)', pideAutorizo: true },
    { clave: 'falla_app', etiqueta: 'La app no me deja checar', detalleMinimo: 20 },
    { clave: 'otro', etiqueta: 'Otro motivo', detalleMinimo: 30 },
  ],
  sin_actividad: [
    { clave: 'junta', etiqueta: 'En junta o reunión', pausaMaxMin: 120 },
    { clave: 'traslado', etiqueta: 'En traslado a un sitio', pausaMaxMin: 90 },
    { clave: 'capacitacion', etiqueta: 'En capacitación', pausaMaxMin: 240 },
    { clave: 'apoyo_otra_area', etiqueta: 'Apoyando a otra área (por indicación)', pausaMaxMin: 120, pideAutorizo: true },
    { clave: 'esperando_material', etiqueta: 'Esperando material, acceso o al cliente', pausaMaxMin: 60 },
    { clave: 'falla_app', etiqueta: 'La app no me deja iniciar la actividad', pausaMaxMin: 30, detalleMinimo: 20 },
    { clave: 'otro', etiqueta: 'Otro motivo', pausaMaxMin: 30, detalleMinimo: 30 },
  ],
};

/**
 * Excusas que no explican nada: prometen hacerlo después u olvidaron. Se comparan sin acentos ni mayúsculas.
 * La lista es corta a propósito: rechaza lo obvio y el jefe decide lo demás.
 */
const VERBO = '(agrego|subo|pongo|registro|hago|checo|capturo|meto|inicio|cargo)';
const DESPUES = '(ahorita|orita|al rato|alrato|en un (rato|momento|ratito)|mas tarde|ya mero)';
const EXCUSAS: RegExp[] = [
  new RegExp(String.raw`\b${DESPUES}\s+((lo|la|los|las|le)\s+)?${VERBO}\b`),
  new RegExp(String.raw`\b(lo|la|los|las)\s+${VERBO}\s+(${DESPUES}|luego|despues)\b`),
  /\bse me (olvido|paso|fue)\b/,
  /\b(me|lo|la) olvide\b/,
  /\bno me acorde\b/,
  /\bno tengo (ganas|tiempo)\b/,
  /^(ok|okay|si|ya|nada|na|x+|\.+|-+|prueba|test|n\/a)$/,
];
/** Solo para «sin entrada»: llegar tarde no es motivo; se checa al llegar. */
const EXCUSAS_ENTRADA: RegExp[] = [
  /\b(ya voy|ya casi llego|ando llegando|estoy llegando|voy llegando|voy tarde|se me hizo tarde)\b/,
];

/** Sin acentos, minúsculas y espacios simples. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function esExcusa(detalle: string, aviso: AvisoConMotivo = 'sin_actividad'): boolean {
  const t = normalizar(detalle);
  if (aviso === 'sin_entrada' && EXCUSAS_ENTRADA.some((r) => r.test(t))) return true;
  return EXCUSAS.some((r) => r.test(t));
}

/**
 * «Todavía no me asignan nada» (Adam, 16-12-2026): no justifica estar sin actividad; se le pide ser proactivo y se le
 * enseñan sus pendientes. Se compara sin acentos ni mayúsculas.
 */
const SIN_ASIGNAR: RegExp[] = [
  /\bno me (han |habian |)(asignan|asignado|asignaron|dan|han dado|dieron)\b/,
  /\bno tengo (nada|actividad(es)?|tareas?|pendientes?)( asignad[oa]s?)?( que hacer| para (hoy|mi))?\b/,
  /\bno hay (nada|actividad(es)?|tareas?) (que hacer|para mi|asignad[oa]s?)\b/,
  /\b(espero|esperando|estoy esperando) (a )?que me (asignen|den|digan que hacer)\b/,
  /\bsin asignacion\b/,
];

export function esperaAsignacion(detalle: string): boolean {
  const t = normalizar(detalle);
  return SIN_ASIGNAR.some((r) => r.test(t));
}

/** Respuesta a «no me asignan nada»: proactividad y sus pendientes, en una frase. */
export function respuestaSinAsignar(pendientes: Array<{ anNumber: string | null; titulo: string }>): string {
  const base = 'Eso no justifica estar sin actividad: sé proactivo.';
  if (!pendientes.length) return `${base} No tienes pendientes abiertos: asígnate una con «Asignarme» o pídele trabajo a tu jefe.`;
  const nombres = pendientes.map((p) => (p.anNumber ? `${p.anNumber} «${p.titulo}»` : `«${p.titulo}»`));
  const lista = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
  const cuantos = pendientes.length === 1 ? 'Tienes 1 pendiente' : `Tienes ${pendientes.length} pendientes`;
  return `${base} ${cuantos}: ${lista}. Inicia ${pendientes.length === 1 ? 'ese' : 'uno'} ahora.`;
}

/** Pocas letras distintas o una sola palabra repetida: «aaaaaaaaaaaaaaaa», «nada nada nada». */
function esRelleno(detalle: string): boolean {
  const t = normalizar(detalle).replace(/[^a-z0-9 ]/g, '');
  const letras = new Set(t.replace(/ /g, ''));
  const palabras = new Set(t.split(' ').filter(Boolean));
  return letras.size < 5 || palabras.size < 3;
}

export function categoriaDe(aviso: AvisoConMotivo, clave: string): Categoria | null {
  return CATEGORIAS[aviso].find((c) => c.clave === clave) ?? null;
}

export type MotivoPedido = {
  aviso: string;
  categoria: string;
  detalle: string;
  autorizoId: number | null;
};

export type MotivoValido = {
  aviso: AvisoConMotivo;
  categoria: string;
  etiqueta: string;
  detalle: string;
  autorizoId: number | null;
};

/** Valida lo que escribe la persona. Devuelve el motivo limpio o el texto del error (para un 400). */
export function validarMotivo(
  pedido: MotivoPedido,
  ctx: { userId: number; motivosHoy: number },
): { ok: true; motivo: MotivoValido } | { ok: false; error: string } {
  const aviso = pedido.aviso === 'sin_entrada' || pedido.aviso === 'sin_actividad' ? pedido.aviso : null;
  if (!aviso) return { ok: false, error: 'Indica de qué aviso es el motivo' };
  const cat = categoriaDe(aviso, String(pedido.categoria ?? ''));
  if (!cat) return { ok: false, error: 'Elige un motivo de la lista' };
  if (ctx.motivosHoy >= TOPE_MOTIVOS_POR_DIA) {
    return { ok: false, error: `Ya registraste ${TOPE_MOTIVOS_POR_DIA} motivos hoy: habla con tu jefe directo` };
  }
  const detalle = String(pedido.detalle ?? '').replace(/\s+/g, ' ').trim();
  const minimo = cat.detalleMinimo ?? DETALLE_MINIMO;
  if (detalle.length < minimo) {
    return { ok: false, error: `Explica el motivo con al menos ${minimo} caracteres (qué, dónde y con quién)` };
  }
  if (esExcusa(detalle, aviso) || esRelleno(detalle)) {
    return {
      ok: false,
      error: 'Eso no es un motivo válido. Si puedes trabajar, registra tu entrada o inicia tu actividad ahora',
    };
  }
  let autorizoId: number | null = null;
  if (cat.pideAutorizo) {
    autorizoId = Number.isInteger(pedido.autorizoId) && Number(pedido.autorizoId) > 0 ? Number(pedido.autorizoId) : null;
    if (autorizoId == null) return { ok: false, error: 'Indica quién te lo autorizó' };
    if (autorizoId === ctx.userId) return { ok: false, error: 'No puedes autorizarte a ti mismo' };
  }
  return {
    ok: true,
    motivo: { aviso, categoria: cat.clave, etiqueta: cat.etiqueta, detalle: detalle.slice(0, DETALLE_MAXIMO), autorizoId },
  };
}

/**
 * Hasta cuándo calla el aviso. «Sin entrada»: el resto del día (null = todo el día). «Sin actividad»: la pausa
 * máxima de su categoría, sin pasar del fin del día.
 */
export function pausaHasta(aviso: AvisoConMotivo, categoria: string, ahora: Date, finDelDia: Date): Date | null {
  if (aviso === 'sin_entrada') return null;
  const max = categoriaDe(aviso, categoria)?.pausaMaxMin ?? 30;
  const hasta = new Date(ahora.getTime() + max * 60_000);
  return hasta.getTime() > finDelDia.getTime() ? finDelDia : hasta;
}

export type MotivoGuardado = {
  aviso: string;
  estado: string;
  hasta: Date | null;
};

/** ¿Este motivo calla el aviso ahora? Objetado nunca; vencido tampoco. */
export function callaElAviso(m: MotivoGuardado, aviso: AvisoConMotivo, ahora: Date): boolean {
  if (m.aviso !== aviso) return false;
  if (m.estado !== 'pendiente' && m.estado !== 'aceptado') return false;
  return m.hasta == null || m.hasta.getTime() > ahora.getTime();
}

/** Ids de quienes tienen un motivo que calla ese aviso ahora. */
export function callados(motivos: Array<MotivoGuardado & { userId: number }>, aviso: AvisoConMotivo, ahora: Date): Set<number> {
  return new Set(motivos.filter((m) => callaElAviso(m, aviso, ahora)).map((m) => m.userId));
}

/** Quién decide: su jefe directo; sin jefe, la dirección (la resuelve quien llama). Nunca la misma persona. */
export function puedeDecidir(p: {
  decideId: number;
  personaId: number;
  jefeDirectoId: number | null;
  esDireccion: boolean;
}): boolean {
  if (p.decideId === p.personaId) return false;
  return p.decideId === p.jefeDirectoId || p.esDireccion;
}

/** Texto de la campana del jefe. */
export function avisoAlJefe(p: { nombre: string; aviso: AvisoConMotivo; etiqueta: string; detalle: string }): {
  title: string;
  message: string;
} {
  const que = p.aviso === 'sin_entrada' ? 'no registró entrada' : 'no tiene actividad en curso';
  return {
    title: `${p.nombre} ${que}: ${p.etiqueta}`,
    message: `«${p.detalle}». Acéptalo u objétalo: si lo objetas, le vuelven los avisos.`,
  };
}

/** Texto para la persona cuando su jefe lo objeta. */
export function avisoObjetado(p: { etiqueta: string; nota: string | null }): { title: string; message: string } {
  const nota = p.nota ? ` Nota: «${p.nota}».` : '';
  return {
    title: 'Tu jefe no aceptó tu motivo',
    message: `«${p.etiqueta}» fue objetado.${nota} Los avisos vuelven hasta que registres tu entrada o actividad.`,
  };
}

/**
 * Al jefe también le llega aviso cuando su gente no responde (Adam: «presionar con insistencia»):
 * - sin entrada: una vez al día, a los 30 min de su hora de entrada, si no checó ni dejó motivo;
 * - sin actividad: una vez por racha, desde el cuarto aviso sin respuesta.
 */
export const JEFE_SIN_ENTRADA_TRAS_MIN = 30;
export const JEFE_SIN_ACTIVIDAD_DESDE_AVISO = 4;

export function avisoJefeSinEntrada(p: { nombre: string; horario: string; minutosTarde: number }): {
  title: string;
  message: string;
} {
  return {
    title: `${p.nombre} no ha registrado su entrada`,
    message: `Su horario empezó a las ${p.horario} (van ${p.minutosTarde} min) y no ha dejado motivo. Le seguirán llegando avisos hasta que la registre.`,
  };
}

export function avisoJefeSinActividad(p: { nombre: string; avisos: number }): { title: string; message: string } {
  return {
    title: `${p.nombre} sigue sin actividad en curso`,
    message: `Está en jornada y lleva ${p.avisos} avisos sin iniciar una actividad ni dejar motivo.`,
  };
}
