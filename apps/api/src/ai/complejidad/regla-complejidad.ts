/**
 * Complejidad por regla, antes de preguntarle a Claude (13-12-2026). Sin IA, puro y con pruebas.
 *
 * Medido con 540 actividades reales de producción (90 días) que ya traían la sugerencia de la IA:
 * la regla decide el 19 % y coincide con la IA en 100 de 101 (la que no: «curso Fortinet», que la IA
 * llamó ESTANDAR). Solo decide lo que es rutina sin lugar a duda: traslados, entregas, recolecciones,
 * trámites, pagos, cursos, limpieza y acomodo de bodega, búsquedas y altas de proveedor. Cualquier
 * señal de trabajo técnico, de riesgo o de varias tareas en el mismo texto se deja a la IA.
 *
 * Se descartó a propósito decidir COMPLEJA por regla (charola, excavación, varias líneas): coincidía
 * con la IA solo 83 % y quien asigna dejó ESTANDAR en esos casos.
 */
import { cantidadDelTitulo } from '../../activities/tiempo-entrega.js';
import type { SugerenciaComplejidad } from './complejidad-ia.js';

const sinAcentos = (s: string | null | undefined) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** El título empieza con un trabajo de rutina. */
const RUTINA_AL_INICIO =
  /^\s*(entrega|llevar|recog|recoj|recolec|traslad|transporte|regreso|tramit|pago|curso|continuacion (?:(?:a|de|del) )?curso|capacitacion|webinar|modulo \d+|limpieza|linpieza|acomodo|seguir limpiando|impresion|busqueda|alta (?:de )?partner|solicitud de alta)/;

/** Subtipos de rutina en los que basta que el texto diga el verbo en cualquier parte. */
const SUBTIPO_RUTINA = /^(entrega|recoleccion|tramite|compra de material|capacitacion|evento o guardia)$/;
const VERBO_RUTINA = /\b(entreg|recolec|traslad|tramit|curso)/;

/** Cualquier trabajo técnico en el texto: lo decide la IA aunque empiece con «traslado». */
const TRABAJO_TECNICO =
  /\b(instal|tuber|rack|excav|peinad|cablead|cablear|armad|compact|charola|nodo|montaje|soldad|registro|configur|diagnost|revis|repar|falla|pint|ponch|remat|faceplate|jack)/;

/** Señales de riesgo o cliente detenido: CRITICA solo la decide la IA. */
const RIESGO = /\b(caid[oa]s?|sin grabar|no graba|sin acceso|robo|detenid[oa]|emergencia|sin sistema|no abre|sin internet|urgent)/;

/** «Traslado a Biblioteca Tlaxcala» → «Biblioteca Tlaxcala»: el lugar al que hay que ir, si el título lo dice. */
export function destinoDelTitulo(titulo: string | null | undefined): string | null {
  const t = String(titulo ?? '').replace(/\s+/g, ' ').trim();
  const m = /\b(?:a|al|hacia|en|hasta)\s+(?!las?\s+\d)([A-ZÁÉÍÓÚÑa-záéíóúñ0-9][^.,;()\n]{2,80})$/i.exec(t);
  if (!m) return null;
  const lugar = m[1].replace(/\s+y\s+.*$/i, '').trim();
  if (/^(la |el )?(oficina|bodega|almacen|almacén|nexara)\b/i.test(lugar)) return null; // volver a casa no es salida
  return lugar.length >= 3 ? lugar.slice(0, 120) : null;
}

export type ActividadParaRegla = {
  coreKind?: string | null;
  /** Subtipo de tarea o tipo de servicio, tal como llega del formulario. */
  tipo?: string | null;
  titulo: string;
  indicaciones?: string | null;
};

/** La sugerencia si la regla está segura; null para preguntarle a la IA. */
export function complejidadPorRegla(a: ActividadParaRegla): SugerenciaComplejidad | null {
  const titulo = sinAcentos(a.titulo).trim();
  const texto = `${titulo} ${sinAcentos(a.indicaciones)}`;
  if (!titulo || RIESGO.test(texto) || TRABAJO_TECNICO.test(texto)) return null;
  // Dos o más trabajos escritos en renglones: la IA ve si se suman.
  const renglones = `${a.titulo}\n${a.indicaciones ?? ''}`.split(/\n|;/).filter((x) => x.trim().length > 8).length;
  if (renglones >= 2) return null;
  const subtipo = sinAcentos(a.tipo).trim();
  const esTarea = !a.coreKind || a.coreKind === 'tarea';
  const rutina = RUTINA_AL_INICIO.test(titulo) || (esTarea && SUBTIPO_RUTINA.test(subtipo) && VERBO_RUTINA.test(texto));
  if (!rutina) return null;
  return {
    complejidad: 'BASICA',
    motivo: 'Rutina conocida de un solo punto, sin trabajo técnico.',
    cantidad: cantidadDelTitulo(a.titulo),
    destino: destinoDelTitulo(a.titulo),
  };
}

/** Lugares distintos a los que hay que ir o que hay que trabajar por separado. */
const SITIO = 'bodegas?|sitios?|sucursales|sucursal|tiendas?|sedes?|plantas?|edificios?|inmuebles?|oficinas?|locales|ubicaciones|escuelas?|planteles|plantel|clinicas?|almacenes';
const NUMERO_CON_LETRA: Record<string, number> = { tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };
const SITIOS_CON_NUMERO = new RegExp(`\\b(\\d{1,3}|${Object.keys(NUMERO_CON_LETRA).join('|')})\\s+(?:(?!(?:en|de|del|para|por|a|con|y)\\b)[a-z]+\\s+)?(?:${SITIO})\\b`, 'g');
/** Desde cuántos sitios el trabajo es COMPLEJA («varios sitios o áreas» del prompt, dicho con número). */
export const SITIOS_PARA_COMPLEJA = 3;

/** Cuántos sitios dice el texto («las 8 bodegas», «cinco sucursales»): el mayor que nombre; null si no dice. */
export function sitiosEnTexto(texto: string | null | undefined): number | null {
  let mayor: number | null = null;
  for (const m of sinAcentos(texto).matchAll(SITIOS_CON_NUMERO)) {
    const n = NUMERO_CON_LETRA[m[1]] ?? Number(m[1]);
    if (Number.isInteger(n) && n > 0 && n <= 500 && (mayor == null || n > mayor)) mayor = n;
  }
  return mayor;
}

/**
 * Piso por cantidad de sitios (02-01-2027). En producción, con «8 bodegas» escrito, la IA dio ESTANDAR y COMPLEJA
 * según la última tecla (10 cambios en 42 lecturas). Con 3 sitios o más el nivel es al menos COMPLEJA; CRITICA se respeta.
 */
export function pisoPorSitios<T extends SugerenciaComplejidad | null>(sugerencia: T, texto: string | null | undefined): T {
  if (!sugerencia || sugerencia.complejidad === 'COMPLEJA' || sugerencia.complejidad === 'CRITICA') return sugerencia;
  const sitios = sitiosEnTexto(texto);
  if (sitios == null || sitios < SITIOS_PARA_COMPLEJA) return sugerencia;
  return { ...sugerencia, complejidad: 'COMPLEJA', motivo: `Son ${sitios} sitios: más volumen de lo normal.` };
}
