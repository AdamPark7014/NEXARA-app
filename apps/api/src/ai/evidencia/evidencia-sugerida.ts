/**
 * Evidencia a la medida de cada actividad (Adam, 21-12-2026): en vez de «Evidencia 1, 2…», la IA lee el tipo, el
 * título y la descripción y propone qué foto se pide en cada momento («Foto de inicio del curso», «Primeras 2 horas
 * del curso», «Final del curso») y si hay que adjuntar un archivo. Si la descripción no alcanza, dice qué falta.
 * Solo propone: quien crea la actividad lo ve y lo edita antes de guardar (principio de la plataforma).
 * Las fotos de entrada y salida ya las pide el flujo: aquí nunca se repiten.
 */
import { tipoPorClave, type TipoActividad } from '../../activities/tipos-actividad.js';
import { firmaDeTexto } from '../firma-texto.js';

export type MomentoSugerido = 'ANTES' | 'EN_PROGRESO' | 'DESPUES';
export type CampoSugerido = { nombre: string; momentos: MomentoSugerido[]; notas: string };
export type EvidenciaSugerida = {
  /** ¿La descripción alcanza para saber qué se va a hacer y cómo se comprueba? */
  suficiente: boolean;
  /** Preguntas cortas de lo que falta (vacío si alcanza). */
  faltan: string[];
  campos: CampoSugerido[];
  /** Si además hay que adjuntar un archivo (plano, cotización, reporte…) y cuál. */
  archivo: string | null;
};

export const MIN_DESCRIPCION = 20;
const MAX_CAMPOS = 8;
const MOMENTOS: readonly MomentoSugerido[] = ['ANTES', 'EN_PROGRESO', 'DESPUES'];

export const ESQUEMA_EVIDENCIA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['suficiente', 'faltan', 'campos', 'archivo'],
  properties: {
    suficiente: { type: 'boolean' },
    faltan: { type: 'array', items: { type: 'string' } },
    campos: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nombre', 'momentos', 'notas'],
        properties: {
          nombre: { type: 'string' },
          momentos: { type: 'array', items: { type: 'string', enum: [...MOMENTOS] } },
          notas: { type: 'string' },
        },
      },
    },
    archivo: { anyOf: [{ type: 'string' }, { type: 'null' }] },
  },
};

export const PROMPT_EVIDENCIA = `Ayudas a armar la evidencia de actividades de NEXARA, empresa mexicana de seguridad electrónica e infraestructura TI (CCTV, control de acceso, redes, cableado, soporte, proyectos de obra, servicio de campo, cotizaciones, planos y trabajo de oficina). Recibes el tipo de actividad (con su área y si es de campo o de escritorio), el título y la descripción que escribió quien la crea.

Haz dos cosas:
1. Decide si la descripción alcanza (suficiente). Alcanza si dice QUÉ se va a hacer, DÓNDE o para QUIÉN (cuando aplica) y lo necesario para saber cuántas fotos pedir (cuántas piezas, cuánto dura, qué entregable). Si no alcanza, en faltan pon de 1 a 3 preguntas cortas y concretas (máximo 90 caracteres cada una), en español, de lo que falta. Ej.: «¿Cuántas horas dura el curso?», «¿Cuántas cámaras son y en qué áreas?», «¿Qué planos se entregan y de qué sitio?». Si alcanza, faltan va vacío.
2. Propón los campos de evidencia (aunque no alcance, propón lo mejor que puedas con lo escrito). Cada campo es una cosa que se documenta con foto, con los momentos en que se pide: ANTES, EN_PROGRESO, DESPUES.
   - nombre: lo que se ve en la foto, claro y específico, máximo 60 caracteres, sin numerar en abstracto. Nunca «Evidencia 1». Ej.: «Inicio del curso», «Primeras 2 horas del curso», «Cierre del curso con asistentes», «Cámara 1 · acceso principal», «Rack terminado», «Plano en AutoCAD (captura)».
   - momentos: solo los que tienen sentido para ese campo.
   - notas: qué debe verse en la foto, máximo 140 caracteres.
   - Campo (instalación, servicio, levantamiento, obra): una foto por pieza o punto (cámara, nodo, lector, tramo), ANTES y DESPUES, y EN_PROGRESO cuando el trabajo es largo. Si dicen la cantidad, un campo por pieza (hasta 8; si son más, agrupa por área).
   - Escritorio (planos, cotización, reporte, oficina, compras, trámites): capturas de pantalla del avance (no fotos de la pantalla con el teléfono): inicio, avance y final. Y en archivo di qué se adjunta («El plano en PDF o DWG», «La cotización enviada»); si no aplica, null.
   - Algo con duración (curso, capacitación, junta, guardia): inicio, un corte a mitad que diga las horas (si dura 5 h, «Primeras 2 horas»), y cierre.
   - Nunca pidas la foto de entrada ni la de salida: el flujo ya las pide.
   - De 1 a 8 campos. Sin inventar datos que el texto no dice.`;

export function peticionEvidencia(a: { tipo: TipoActividad | null; titulo: string; descripcion: string }) {
  const tipo = a.tipo
    ? `${a.tipo.nombre} (área ${a.tipo.area}, ${a.tipo.lugar === 'escritorio' ? 'de escritorio' : 'de campo'}; se cierra con: ${a.tipo.cierre})`
    : '(sin tipo)';
  return {
    sistema: [PROMPT_EVIDENCIA],
    usuario: [`Tipo: ${tipo}`, `Título: ${a.titulo.slice(0, 200)}`, `Descripción: ${a.descripcion.slice(0, 1500) || '(vacía)'}`].join('\n'),
    esquema: ESQUEMA_EVIDENCIA,
    modelo: 'claude-haiku-5-5',
    esfuerzo: 'low' as const,
    pensar: false,
    maxTokens: 900,
    timeoutMs: 9_000,
    reintentos: 0,
  };
}

const limpio = (s: unknown, max: number) => String(s ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const ES_GENERICO = /^(evidencia|foto)\s*\d*$/i;
const ES_ENTRADA_SALIDA = /^foto de (entrada|salida)\b/i;

/** Solo valores válidos; nombres genéricos y fotos de entrada/salida fuera. */
export function limpiarEvidencia(datos: Partial<EvidenciaSugerida> | null | undefined): EvidenciaSugerida | null {
  if (!datos || !Array.isArray(datos.campos)) return null;
  const vistos = new Set<string>();
  const campos: CampoSugerido[] = [];
  for (const c of datos.campos) {
    const nombre = limpio(c?.nombre, 60);
    const clave = nombre.toLowerCase();
    if (!nombre || ES_GENERICO.test(nombre) || ES_ENTRADA_SALIDA.test(nombre) || vistos.has(clave)) continue;
    const momentos = MOMENTOS.filter((m) => Array.isArray(c?.momentos) && c.momentos.includes(m));
    if (!momentos.length) continue;
    vistos.add(clave);
    campos.push({ nombre, momentos, notas: limpio(c?.notas, 140) });
    if (campos.length >= MAX_CAMPOS) break;
  }
  const faltan = (Array.isArray(datos.faltan) ? datos.faltan : []).map((f) => limpio(f, 90)).filter(Boolean).slice(0, 3);
  const archivo = limpio(datos.archivo, 120) || null;
  return { suficiente: Boolean(datos.suficiente) && faltan.length === 0, faltan, campos, archivo };
}

/** ¿La descripción es demasiado corta para siquiera preguntarle a la IA? */
export function descripcionCorta(descripcion: string | null | undefined): boolean {
  const d = String(descripcion ?? '').trim();
  return d.length < MIN_DESCRIPCION || d.split(/\s+/).length < 4;
}

/**
 * Sin IA (o con descripción corta): campos por regla con lo que dice el tipo, para que nunca quede «Evidencia 1».
 * Escritorio: inicio, avance y entregable; campo: antes, durante y después del trabajo.
 */
export function evidenciaPorRegla(tipoClave: string | null | undefined, titulo: string, corta: boolean): EvidenciaSugerida {
  const tipo = tipoPorClave(tipoClave);
  const que = limpio(titulo.replace(/^[^:]{0,40}:\s*/, ''), 40) || tipo?.nombre || 'el trabajo';
  const escritorio = tipo?.lugar === 'escritorio';
  const campos: CampoSugerido[] = escritorio
    ? [
        { nombre: `Inicio: ${que}`.slice(0, 60), momentos: ['ANTES'], notas: 'Captura de pantalla al empezar.' },
        { nombre: `Avance: ${que}`.slice(0, 60), momentos: ['EN_PROGRESO'], notas: 'Captura de pantalla a mitad del trabajo.' },
        { nombre: `Terminado: ${que}`.slice(0, 60), momentos: ['DESPUES'], notas: tipo?.cierre ?? 'Captura del resultado.' },
      ]
    : [{ nombre: que.slice(0, 60), momentos: ['ANTES', 'EN_PROGRESO', 'DESPUES'], notas: tipo?.cierre ?? 'Antes, durante y al terminar.' }];
  return {
    suficiente: !corta,
    faltan: corta ? ['Describe qué vas a hacer, dónde y cuánto (piezas, horas o entregable).'] : [],
    campos,
    archivo: escritorio ? tipo?.cierre ?? null : null,
  };
}

// ── Lo que la IA ya propuso, por texto ────────────────────────────────────────────────────────────

const MEMORIA_MS = 6 * 3600_000;
const MEMORIA_MAX = 1000;
const memoria = new Map<string, { hasta: number; r: EvidenciaSugerida }>();

/** Misma empresa, mismo tipo y mismo texto (por su firma: una letra o un espacio no lo hacen otro). */
export function claveDeEvidencia(companyId: number, tipoClave: string | null | undefined, titulo: string, descripcion: string): string {
  return [companyId, String(tipoClave ?? '').toLowerCase(), firmaDeTexto(titulo), firmaDeTexto(descripcion)].join('|');
}

export function recordarEvidencia(clave: string, r: EvidenciaSugerida, ahora = Date.now()): void {
  if (memoria.size >= MEMORIA_MAX) memoria.delete(memoria.keys().next().value as string);
  memoria.set(clave, { hasta: ahora + MEMORIA_MS, r });
}

/** Lo que la IA propuso para ese texto en las últimas 6 h, o null. */
export function evidenciaRecordada(clave: string, ahora = Date.now()): EvidenciaSugerida | null {
  const e = memoria.get(clave);
  return e && e.hasta > ahora ? e.r : null;
}

/** Solo para pruebas. */
export function olvidarEvidencias(): void {
  memoria.clear();
}

/**
 * Red al crear (02-01-2027): en producción, 5 de 13 actividades creadas desde la app llegaron sin las fotos que la IA
 * ya había propuesto (se guardó antes de que la app recibiera la respuesta) y quedaron con fotos sueltas. Si el alta no
 * trae campos y la IA ya leyó ese mismo texto, se usan los que propuso. Con campos en el alta, mandan los del alta.
 */
export function camposDeRespaldo(
  companyId: number,
  a: { tipoClave?: string | null; titulo?: string | null; indicaciones?: string | null },
  ahora = Date.now(),
): CampoSugerido[] {
  const titulo = String(a.titulo ?? '').trim();
  const descripcion = String(a.indicaciones ?? '').trim();
  if (!titulo || descripcionCorta(descripcion)) return [];
  return evidenciaRecordada(claveDeEvidencia(companyId, a.tipoClave, titulo, descripcion), ahora)?.campos ?? [];
}
