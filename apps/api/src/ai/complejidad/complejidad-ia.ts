/**
 * Lectura del título con Claude al asignar una actividad: la complejidad sugerida y, para el
 * tiempo estándar (§8), la cantidad de lo que se cuenta en ese tipo («50 productos» → 50 partidas)
 * y el destino si el texto lo dice. La web lo enseña como sugerencia; quien asigna decide y lo que
 * sugirió la IA queda guardado (`complejidadSugerida`). Los minutos nunca salen de aquí: los
 * calcula la tabla (`estandar/tabla-estandar.ts`). Modelo y parámetros medidos con el eval
 * (`src/ai/eval/`, `--funcion complejidad`).
 */
import { COMPLEJIDADES, esComplejidad, type Complejidad } from './tiempos-tipicos.js';
import { CLAVES_TRABAJO, limpiarPartidas, type EstandarPorPartidas, type PartidaTrabajo } from '../estandar/partidas-trabajo.js';

export type SugerenciaComplejidad = {
  complejidad: Complejidad;
  motivo: string;
  /** Cuántas unidades del tipo trae el texto; null si no lo dice. */
  cantidad: number | null;
  /** A dónde hay que ir, si el texto lo dice. */
  destino: string | null;
  /**
   * Cada trabajo que trae el texto con su cantidad (`partidas-trabajo.ts`): «pintar un muro de 7 × 2.5 m y
   * rematar 2 nodos» son dos. Solo se pone cuando la IA los leyó; el tiempo lo suma la tabla.
   */
  partidas?: PartidaTrabajo[];
  /** La suma de esas partidas con la tabla, cuando manda sobre contar una sola cosa (la usa el formulario de la web). */
  porTrabajos?: EstandarPorPartidas;
};

export const ESQUEMA_COMPLEJIDAD: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['complejidad', 'motivo', 'cantidad', 'destino', 'partidas'],
  properties: {
    complejidad: { type: 'string', enum: [...COMPLEJIDADES] },
    motivo: { type: 'string' },
    cantidad: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    destino: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    partidas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['trabajo', 'cantidad', 'detalle'],
        properties: {
          trabajo: { type: 'string', enum: CLAVES_TRABAJO },
          cantidad: { anyOf: [{ type: 'number' }, { type: 'null' }] },
          detalle: { type: 'string' },
        },
      },
    },
  },
};

export const PROMPT_COMPLEJIDAD = `Lees actividades de NEXARA, empresa mexicana de seguridad electrónica e infraestructura TI (CCTV, control de acceso, redes, cableado, alarmas, soporte y servicio de campo). Recibes el tipo de trabajo, lo que se cuenta en ese tipo (si aplica), el título y, si hay, las indicaciones de una actividad que alguien va a asignar.

Niveles de complejidad, comparados con lo normal de ese mismo tipo de trabajo:
- BASICA: rutina corta y conocida, un solo punto o equipo, sin coordinar a nadie. Ej.: entregar documentos, recoger material, cambiar la contraseña de un DVR, revisar una cámara, cargar herramienta.
- ESTANDAR: lo normal del tipo. Ej.: preventivo de un sitio, instalar 2 o 3 cámaras, configurar un equipo, un reporte de servicio, una junta.
- COMPLEJA: más volumen o más difícil de lo normal: varios equipos o puntos, altura, canalización larga, varios sitios o áreas, falla sin causa clara, integrar sistemas, coordinar con el cliente u otras áreas, armar equipo. Ej.: instalar 8 cámaras con tubería, diagnosticar cámaras que fallan intermitentes, memoria técnica de un proyecto.
- CRITICA: el cliente está detenido o hay riesgo: sistema caído, sin acceso o sin grabación en operación, robo o incidente, plazo de horas con penalización, trabajo nocturno o en sitio de alto riesgo.

Reglas:
- Califica solo con lo escrito. Si no hay señales de más o menos, es ESTANDAR.
- La urgencia sola no es complejidad: «urgente» sube a CRITICA solo si el cliente está detenido o hay riesgo.
- motivo: una frase de máximo 120 caracteres, en español, que diga qué del texto te hizo elegir el nivel. Sin inventar datos ni repetir el título.
- cantidad: el número de lo que se cuenta en ese tipo (partidas o productos de una cotización, cámaras o dispositivos, nodos, metros, equipos, reportes, facturas, niveles o planos, áreas), solo si el texto lo dice con número o con palabra («cinco cámaras» = 5, «un nodo» = 1). Si no lo dice o no se cuenta nada, null. Nunca lo adivines.
- destino: el lugar al que hay que ir si el texto lo nombra (proveedor, sucursal, cliente, dirección), en pocas palabras. Si no nombra ninguno, null.
- partidas: cada trabajo físico distinto que piden el título y las indicaciones, leídos juntos, con su cantidad. Lee todo el texto aunque esté mal escrito, sin comas o con abreviaturas («mts», «x», «ponchado»). Trabajos:
  - pintura_m2: pintar una superficie con medidas; cantidad = metros cuadrados, multiplicando las medidas que diga (7 m de alto × 2.5 m de ancho = 17.5).
  - pintura_muro: pintar muros o paredes sin medidas; cantidad = número de muros.
  - nodo_completo: nodo de red nuevo con tendido de cable, rematado y prueba; cantidad = nodos.
  - rematado: rematar, ponchar, peinar o probar una punta ya tendida (nodo en patch panel o en site, jack, conector); cantidad = puntas. «Rematado y testeo de 2 nodos en site y ponchado de 2 jack» = 4.
  - faceplate: colocar faceplates, tapas o placas; cantidad = piezas.
  - tuberia_m: tubería, canaleta o charola; cantidad = metros.
  - cable_m: tender cable sin rematar; cantidad = metros.
  - dispositivo: instalar cámara, lector, sensor, bocina, control o equipo nuevo; cantidad = piezas.
  - equipo: mantenimiento, limpieza o revisión de equipos; cantidad = equipos.
  - configuracion: configurar o programar equipos; cantidad = equipos.
  - otro: un trabajo físico que no cabe arriba; cantidad = veces.
  Cantidad null si el texto no la dice (nunca la inventes; las medidas sí se multiplican). detalle: qué es, en 2 a 6 palabras. Sin trabajos físicos (cotizar, juntas, trámites, reportes, compras, traslados), lista vacía. Pasos de un mismo trabajo (peinar, rematar y probar el mismo nodo) son una sola partida.`;

export const CONFIG_COMPLEJIDAD = {
  modelo: 'claude-haiku-5-5',
  esfuerzo: 'low' as const,
  pensar: false,
  maxTokens: 600,
  timeoutMs: 6_000,
  reintentos: 0,
};

export type ActividadAClasificar = {
  /** «Tarea · Instalación», «Servicio · CORRECTIVO», «Obra»… */
  tipo: string;
  /** Lo que se cuenta en ese tipo («partidas», «dispositivos»); null si no se cuenta nada. */
  seCuenta?: string | null;
  titulo: string;
  indicaciones?: string | null;
};

/** La petición completa a Claude (el servicio y el eval mandan exactamente lo mismo). */
export function peticionComplejidad(a: ActividadAClasificar) {
  const usuario = [
    `Tipo de trabajo: ${String(a.tipo ?? '').trim() || '(sin tipo)'}`,
    `Se cuenta: ${a.seCuenta?.trim() || 'nada'}`,
    `Título: ${String(a.titulo ?? '').trim()}`,
    a.indicaciones?.trim() ? `Indicaciones: ${a.indicaciones.trim().slice(0, 1200)}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    sistema: [PROMPT_COMPLEJIDAD],
    usuario,
    esquema: ESQUEMA_COMPLEJIDAD,
    modelo: CONFIG_COMPLEJIDAD.modelo,
    esfuerzo: CONFIG_COMPLEJIDAD.esfuerzo,
    pensar: CONFIG_COMPLEJIDAD.pensar,
    maxTokens: CONFIG_COMPLEJIDAD.maxTokens,
    timeoutMs: CONFIG_COMPLEJIDAD.timeoutMs,
    reintentos: CONFIG_COMPLEJIDAD.reintentos,
  };
}

/** Solo valores válidos; si el nivel no lo es, no hay sugerencia. */
export function limpiarComplejidad(datos: Partial<SugerenciaComplejidad> | null | undefined): SugerenciaComplejidad | null {
  if (!esComplejidad(datos?.complejidad)) return null;
  const motivo = String(datos?.motivo ?? '').trim().replace(/\s+/g, ' ');
  const n = Number(datos?.cantidad);
  const cantidad = Number.isInteger(n) && n > 0 && n <= 9999 ? n : null;
  const destino = String(datos?.destino ?? '').trim().replace(/\s+/g, ' ');
  const partidas = limpiarPartidas(datos?.partidas);
  return {
    complejidad: datos.complejidad,
    motivo: motivo.slice(0, 140),
    cantidad,
    destino: destino ? destino.slice(0, 120) : null,
    ...(partidas.length ? { partidas } : {}),
  };
}
