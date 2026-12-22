/**
 * «Que ya no les deje dejar actividades ambiguas» (Adam, 18-12-2026): si alguien escribe «curso», la IA no la da por
 * buena y le pregunta «¿curso de qué y para qué?». Aquí vive la red de seguridad en código (sin costo de IA) que se
 * suma a la `duda` que devuelve la IA, y el «dónde vive» de cada propuesta (proyecto, cliente de servicio, cliente
 * comercial o interna), para que la tarjeta lo diga antes de crearla.
 */
import { normalizar } from './nombres.js';
import type { TipoActividad } from './tipos-actividad.js';

/** Palabras que no dicen de qué es la actividad (verbos de arranque, relleno, «el», «lo de»). */
const SIN_CONTENIDO = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'en', 'y', 'a', 'al', 'con', 'para', 'por', 'un', 'una', 'unos', 'unas', 'lo', 'le',
  'que', 'se', 'su', 'sus', 'mi', 'mis', 'tu', 'eso', 'esto', 'esa', 'ese', 'aquello', 'algo', 'cosa', 'cosas', 'tema', 'temas',
  'asunto', 'asuntos', 'pendiente', 'pendientes', 'varios', 'varias', 'general', 'otro', 'otra', 'otros', 'otras', 'etc',
  'hacer', 'realizar', 'ver', 'revisar', 'checar', 'atender', 'dar', 'seguimiento', 'apoyar', 'apoyo', 'ayudar', 'ir',
  'tomar', 'llevar', 'cabo', 'preparar', 'terminar', 'continuar', 'seguir', 'necesito', 'tengo', 'hay', 'actividad',
  'trabajo', 'trabajar', 'hoy', 'manana', 'urgente', 'pronto',
]);

/** Sustantivos que por sí solos piden saber «de qué»: la pregunta que se le hace a quien escribió. */
const PREGUNTAS: Array<{ palabras: string[]; pregunta: string }> = [
  { palabras: ['curso', 'cursos', 'capacitacion', 'capacitar', 'taller', 'certificacion', 'diplomado'], pregunta: '¿De qué es el curso, quién lo da o a quién se le da, y para qué es?' },
  { palabras: ['junta', 'reunion', 'llamada', 'videollamada', 'cita'], pregunta: '¿Con quién es la junta y de qué tema? Si es con un cliente o un proyecto, dime cuál.' },
  { palabras: ['cotizacion', 'cotizar', 'coti', 'propuesta', 'presupuesto'], pregunta: '¿Para qué cliente o proyecto es la cotización y qué se cotiza?' },
  { palabras: ['reporte', 'informe', 'documento', 'oficio', 'carta', 'formato'], pregunta: '¿Qué reporte o documento es, de qué trabajo y para quién?' },
  { palabras: ['levantamiento', 'levantar', 'visita'], pregunta: '¿Dónde es el levantamiento, para qué cliente y de qué sistema?' },
  { palabras: ['tramite', 'pago', 'pagos', 'factura', 'facturas', 'facturar'], pregunta: '¿Qué trámite o factura es y de quién o para quién?' },
  { palabras: ['compra', 'compras', 'comprar', 'material', 'materiales', 'pedido'], pregunta: '¿Qué material se compra, cuánto y para qué trabajo?' },
  { palabras: ['mantenimiento', 'mante', 'servicio', 'instalacion', 'instalar', 'falla'], pregunta: '¿En qué cliente o sitio es y de qué equipo?' },
  { palabras: ['entrega', 'entregar', 'recoger', 'recoleccion'], pregunta: '¿Qué se entrega o se recoge, dónde y para quién?' },
];

const PREGUNTA_GENERAL = '¿Qué hay que hacer exactamente? Dime de qué es, dónde o para quién, y para qué.';

export type DatosParaDuda = {
  titulo: string;
  indicaciones?: string | null;
  tipo: TipoActividad;
  /** Lo que ya se sabe además del título: cliente, proyecto, lugar o el cliente comercial. */
  conDestino: boolean;
  /** Lo que escribió la persona (si es larguísimo, ya trae contexto). */
  instruccion?: string | null;
  /** Nombres del cliente, el lugar y las personas: «Ir a Farmacias X» no dice qué se va a hacer. */
  nombres?: ReadonlyArray<string | null | undefined>;
};

/** Palabras del texto que dicen algo (sin verbos de arranque ni relleno). */
export function palabrasConContenido(texto: string | null | undefined): string[] {
  return normalizar(texto)
    .split(' ')
    .filter((w) => w.length >= 2 && !SIN_CONTENIDO.has(w));
}

/**
 * La pregunta para quien escribió si la actividad no se entiende, o null si se entiende. Solo mira lo que la
 * actividad ya trae: título, indicaciones y si tiene cliente, proyecto o lugar.
 *
 * - «Curso», «tomar curso», «junta», «el reporte»: una sola idea sin «de qué» → pregunta según la palabra.
 * - «Cotización» sin cliente ni proyecto: ¿para quién?
 * - Con dos o más palabras con contenido además del sustantivo genérico («curso de Hik-Connect para técnicos»), se entiende.
 */
export function dudaDeActividad(d: DatosParaDuda): string | null {
  const titulo = palabrasConContenido(d.titulo);
  const extra = palabrasConContenido(d.indicaciones);
  const genericas = PREGUNTAS.filter((p) => titulo.some((w) => p.palabras.includes(w)));
  const propias = titulo.filter((w) => !PREGUNTAS.some((p) => p.palabras.includes(w)));
  // Una cotización o propuesta sin a quién no se puede crear: va siempre con cliente o proyecto.
  const esCotizacion = genericas.some((p) => p.palabras.includes('cotizacion'));
  if ((d.tipo === 'comercial' || esCotizacion) && esCotizacion && !d.conDestino) {
    return PREGUNTAS.find((p) => p.palabras.includes('cotizacion'))!.pregunta;
  }
  // Nada que diga de qué: «hacer pendientes», «ver lo de ayer».
  if (!titulo.length) return PREGUNTA_GENERAL;
  // Solo a dónde o con quién: «Ir a la sucursal Centro» no dice a qué.
  const deNombres = new Set((d.nombres ?? []).flatMap((n) => palabrasConContenido(n)));
  if (!genericas.length && deNombres.size && titulo.every((w) => deNombres.has(w)) && extra.filter((w) => !deNombres.has(w)).length < 2) return PREGUNTA_GENERAL;
  // Solo la palabra genérica (o con una sola palabra más) y sin destino ni indicaciones que la expliquen.
  const explicada = propias.length >= 2 || (propias.length >= 1 && (d.conDestino || extra.length >= 2)) || extra.length >= 4;
  if (genericas.length && !explicada) return genericas[0].pregunta;
  // Una sola palabra suelta que no es genérica («Hikvision», «Juan»): tampoco dice qué se hace.
  if (!genericas.length && titulo.length === 1 && !d.conDestino && extra.length < 2) return PREGUNTA_GENERAL;
  return null;
}

/**
 * La duda que se queda. Decide el código (medido 18-12-2026 con frases reales: la IA sola preguntaba también por la
 * fecha o quién imparte el curso en actividades que ya se entendían y frenaba de más); la IA solo pone la redacción,
 * que suele ser más precisa. Sin «?», se le pone.
 */
export function dudaFinal(deIa: string | null | undefined, delCodigo: string | null): string | null {
  if (!delCodigo) return null;
  const ia = (deIa || '').trim();
  const elegida = ia.length >= 8 ? ia : delCodigo;
  if (!elegida) return null;
  const t = elegida.trim().slice(0, 300);
  return /[?？]$/.test(t) ? t : `${t}?`;
}

/** Dónde queda la actividad al crearla (`activities/donde-vive.ts` usa los mismos nombres). */
export type DestinoPropuesta = 'PROYECTO' | 'SERVICIO' | 'COMERCIAL' | 'INTERNO';

/**
 * Las cuatro áreas de Nexara (Adam, 18-12-2026): Operativo, Proyectos, Servicios y Comercial (clientes finales,
 * ventas de suministro), con su descripción: Proyectos (obra, instalaciones, planeación, cierre: lo del cliente de
 * proyecto), Servicios (clientes y sucursales de servicio, sus tickets), Comercial (clientes a los que solo se les
 * suministra equipo) y Operativo (lo que no es de ningún cliente ni proyecto). Actividades, traslados y cotizaciones
 * van en las cuatro.
 */
export type AreaNexara = 'Operativo' | 'Proyectos' | 'Servicios' | 'Comercial';
export const AREA_DE: Record<DestinoPropuesta, AreaNexara> = {
  PROYECTO: 'Proyectos',
  SERVICIO: 'Servicios',
  COMERCIAL: 'Comercial',
  INTERNO: 'Operativo',
};
/** Traslados en las cuatro (Adam, 18-12-2026 17:47: Comercial lleva los mínimos del suministro de equipo). */
export const areaAdmiteTraslado = (_destino: DestinoPropuesta) => true;

/** La sección en la que queda por su cliente: la del tipo que se propone y, sin él, la del cliente. Sin datos, Servicios como antes. */
export function seccionParaEtiqueta(tipoClave: string | null | undefined, sectores: readonly string[] | null | undefined): 'PROYECTO' | 'SERVICIO' | 'COMERCIAL' {
  if (tipoClave?.startsWith('proyectos.')) return 'PROYECTO';
  if (tipoClave?.startsWith('comercial.')) return 'COMERCIAL';
  if (tipoClave?.startsWith('servicios.') || !sectores?.length || sectores.includes('CORPORATIVO')) return 'SERVICIO';
  return sectores.includes('PROYECTO') ? 'PROYECTO' : 'COMERCIAL';
}

export function destinoDe(p: {
  proyecto?: { nombre: string } | null;
  proyectoNuevo?: string | null;
  cliente?: { nombre: string } | null;
  /** De qué sección es ese cliente: el de un proyecto no es «Servicios» (Adam, 22-12-2026). */
  seccionDelCliente?: 'PROYECTO' | 'SERVICIO' | 'COMERCIAL';
  clienteNuevo?: string | null;
  clienteComercial?: { nombre: string } | null;
}): { destino: DestinoPropuesta; area: AreaNexara; etiqueta: string } {
  const en = (destino: DestinoPropuesta, detalle?: string) => ({
    destino,
    area: AREA_DE[destino],
    etiqueta: detalle ? `${AREA_DE[destino]} · ${detalle}` : AREA_DE[destino],
  });
  if (p.proyecto) return en('PROYECTO', `«${p.proyecto.nombre}»`);
  if (p.proyectoNuevo) return en('PROYECTO', `«${p.proyectoNuevo}» (proyecto nuevo)`);
  if (p.cliente) return en(p.seccionDelCliente ?? 'SERVICIO', `«${p.cliente.nombre}»`);
  if (p.clienteNuevo) return en('SERVICIO', `«${p.clienteNuevo}» (se da de alta al confirmar)`);
  if (p.clienteComercial) return en('COMERCIAL', `«${p.clienteComercial.nombre}»`);
  return en('INTERNO');
}
