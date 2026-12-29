import { NO_ES_TIENDA } from './tiendas-dichas.js';
import { ES_CLIENTE_NUEVO, ES_DE_PROYECTO, ES_DE_SERVICIO, ES_INTERNO, ES_OTRO_CLIENTE, ES_PROYECTO_NUEVO } from './casar.js';

/**
 * Lo que falta se pregunta junto y con palabras claras (Adam, 21-12-2026: «hacerle preguntas como: ¿va a requerir un
 * traslado, se van a trasladar a sucursal?»). Una pregunta por dato, no una por tarjeta: si dos personas van al mismo
 * lugar, el lugar se pregunta una vez. `obligatoria`: sin eso la actividad quedaría mal y no se crea. Puro.
 */
export type ClavePregunta = 'que' | 'quien' | 'cliente' | 'proyecto' | 'lugar' | 'cuando' | 'sistema' | 'cantidad' | 'falla' | 'dias';

/** Cómo se contesta: tocando una opción (o escribiendo otra), con un número o con texto. */
export type EntradaPregunta = 'opciones' | 'numero' | 'texto';

export type Pregunta = {
  clave: ClavePregunta;
  texto: string;
  /** Respuestas que se pueden tocar; también se puede escribir otra cosa. */
  opciones: string[];
  obligatoria: boolean;
  /** A qué propuestas les falta (posición en `propuestas`). */
  indices: number[];
  /** La pregunta sin la lista de opciones, que en el módulo ya se ve abajo. */
  corta?: string;
  /** Encabezado corto del módulo («Proyecto»). */
  titulo?: string;
  entrada?: EntradaPregunta;
  /** Qué escribir, de ejemplo. */
  ejemplo?: string;
  /** Cómo se manda lo contestado: `{r}` es la respuesta («Son {r} cámaras»). Sin ella, la respuesta tal cual. */
  frase?: string;
};

const ORDEN: ClavePregunta[] = ['que', 'quien', 'cliente', 'proyecto', 'lugar', 'cuando', 'sistema', 'cantidad', 'falla', 'dias'];

/** Lo que la pantalla necesita para pintar cada pregunta como un módulo (Adam, 24-12-2026: «como la encuesta que hace Claude»). */
const MODULO: Record<ClavePregunta, { titulo: string; entrada: EntradaPregunta; ejemplo: string }> = {
  que: { titulo: 'Qué se hace', entrada: 'texto', ejemplo: 'Curso de alturas para la cuadrilla' },
  quien: { titulo: 'Quién lo hace', entrada: 'opciones', ejemplo: 'Nombre de la persona' },
  cliente: { titulo: 'Cliente', entrada: 'opciones', ejemplo: 'Nombre del cliente' },
  proyecto: { titulo: 'Proyecto', entrada: 'opciones', ejemplo: 'Nombre del proyecto' },
  lugar: { titulo: 'Lugar', entrada: 'opciones', ejemplo: 'Dirección o nombre del lugar' },
  cuando: { titulo: 'Cuándo', entrada: 'opciones', ejemplo: 'El jueves a las 9' },
  sistema: { titulo: 'Sistema', entrada: 'opciones', ejemplo: 'Persianas, plumas de estacionamiento' },
  cantidad: { titulo: 'Cantidad', entrada: 'numero', ejemplo: '8' },
  falla: { titulo: 'Qué falla', entrada: 'texto', ejemplo: 'La cámara 3 no graba desde ayer' },
  dias: { titulo: 'Días', entrada: 'opciones', ejemplo: '3 días' },
};
const enModulo = (p: Pregunta): Pregunta => {
  const { titulo, entrada, ejemplo } = MODULO[p.clave];
  // «¿De qué proyecto de X es: «A» o «B»?» → «¿De qué proyecto de X es?»
  const antes = p.opciones.length > 1 ? /^(¿.+?): (.+)\?$/.exec(p.texto) : null;
  const corta = antes && p.opciones.some((o) => antes[2]!.includes(o)) ? { corta: `${antes[1]}?` } : {};
  return { ...p, ...corta, titulo: p.titulo ?? titulo, ejemplo: p.ejemplo ?? ejemplo, entrada: entrada === 'opciones' && !p.opciones.length ? 'texto' : entrada === 'texto' && p.opciones.length ? 'opciones' : entrada };
};
/** Más preguntas que estas cansan: sobran primero las que se pueden saltar. */
const MAX_PREGUNTAS = 6;

/** Junta las iguales de varias tarjetas y las pone en orden: primero lo que impide crear. */
export function juntarPreguntas(porPropuesta: ReadonlyArray<ReadonlyArray<Omit<Pregunta, 'indices'>>>): Pregunta[] {
  const vistas = new Map<string, Pregunta>();
  porPropuesta.forEach((lista, i) => {
    for (const p of lista) {
      const k = `${p.clave}|${p.texto}`;
      const ya = vistas.get(k);
      if (ya) ya.indices.push(i);
      else vistas.set(k, { ...p, indices: [i] });
    }
  });
  const todas = [...vistas.values()].sort((a, b) => Number(b.obligatoria) - Number(a.obligatoria) || ORDEN.indexOf(a.clave) - ORDEN.indexOf(b.clave));
  return todas.filter((p, i) => p.obligatoria || i < MAX_PREGUNTAS).map(enModulo);
}

/** El mensaje que se lee en el chat: una pregunta sola, o todas numeradas. */
export function mensajeDePreguntas(preguntas: readonly Pregunta[]): string | null {
  if (!preguntas.length) return null;
  if (preguntas.length === 1) return preguntas[0]!.texto;
  return ['Me falta esto para dejarlas completas:', ...preguntas.map((p, i) => `${i + 1}. ${p.texto}`)].join('\n');
}

const lista = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} o ${xs[xs.length - 1]}`);

export const preguntaProyecto = (cliente: string, proyectos: readonly string[], conNuevo = false): Omit<Pregunta, 'indices'> => ({
  clave: 'proyecto',
  texto: `¿De qué proyecto de ${cliente} es: ${lista(proyectos.map((p) => `«${p}»`))}?`,
  opciones: [...proyectos, ...(conNuevo ? [ES_PROYECTO_NUEVO] : [])],
  obligatoria: true,
});

/** Ya se propuso uno: se confirma o se cambia de un toque, sin detener a nadie. */
export const preguntaProyectoONuevo = (cliente: string, propuesto: string, proyectos: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'proyecto',
  texto: `Lo de ${cliente} va en «${propuesto}». ¿Es ese proyecto, otro o uno nuevo?`,
  opciones: [propuesto, ...proyectos.filter((x) => x !== propuesto).slice(0, 4), ES_PROYECTO_NUEVO],
  obligatoria: false,
});

export const preguntaNombreDeProyecto = (propuesto: string): Omit<Pregunta, 'indices'> => ({
  clave: 'proyecto',
  titulo: 'Proyecto nuevo',
  texto: '¿Cómo se llama el proyecto nuevo?',
  opciones: [propuesto],
  obligatoria: false,
  frase: 'El proyecto nuevo se llama {r}',
});

/** «Guardería» puede ser Guardería Tlaxcala: se confirma antes de asignar (Adam, 27-12-2026). */
export const preguntaEsEsteCliente = (dicho: string, nombre: string, obligatoria: boolean): Omit<Pregunta, 'indices'> => ({
  clave: 'cliente',
  texto: `¿«${dicho}» es ${nombre}?`,
  opciones: [nombre, ES_OTRO_CLIENTE, ES_CLIENTE_NUEVO],
  obligatoria,
});

export const preguntaCualCliente = (dicho: string, posibles: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'cliente',
  texto: `¿Con qué nombre está registrado «${dicho}»? Escríbelo o elígelo.`,
  opciones: [...posibles.slice(0, 4), ES_CLIENTE_NUEVO],
  obligatoria: true,
});

/** El cliente está en los dos lados: siempre se aclara (Adam, 27-12-2026). */
export const preguntaLado = (cliente: string): Omit<Pregunta, 'indices'> => ({
  clave: 'que',
  titulo: 'Proyecto o servicio',
  texto: `¿Lo de ${cliente} es de proyecto o de servicio?`,
  opciones: [ES_DE_PROYECTO, ES_DE_SERVICIO],
  obligatoria: true,
});

export const preguntaParaQuienEs = (titulo: string): Omit<Pregunta, 'indices'> => ({
  clave: 'cliente',
  texto: `¿Para qué cliente es «${titulo}»?`,
  opciones: [ES_INTERNO],
  obligatoria: true,
});

export const preguntaDeDondeVienen = (proyectos: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'proyecto',
  texto: '¿De qué proyecto vienen? El regreso se carga a ese.',
  opciones: [...proyectos.slice(0, 4), ES_INTERNO],
  obligatoria: true,
});

export const preguntaSucursal = (cliente: string, sucursales: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'lugar',
  texto: `¿A qué sucursal de ${cliente} se trasladan: ${lista(sucursales.slice(0, 6))}${sucursales.length > 6 ? ' u otra' : ''}?`,
  opciones: sucursales.slice(0, 6),
  obligatoria: true,
});

/** Un cliente con muchas sucursales: se escribe el número o el nombre; si dos se parecen, se elige (Adam, 29-12-2026). */
export const preguntaTienda = (cliente: string, dicho: string | null, posibles: readonly string[], obligatoria: boolean): Omit<Pregunta, 'indices'> => ({
  clave: 'lugar',
  titulo: 'Sucursal',
  texto: posibles.length
    ? `${dicho ? `¿Cuál sucursal de ${cliente} es «${dicho}»` : `¿A qué sucursal de ${cliente} van`}: ${lista(posibles.slice(0, 6))}${posibles.length > 6 ? ' u otra' : ''}?${posibles.length > 6 ? ' También puedes escribir su número.' : ''}`
    : `${dicho ? `No encontré «${dicho}» entre las sucursales de ${cliente}. ` : ''}¿A qué sucursal de ${cliente} van? Escribe su número o su nombre.`,
  opciones: [...posibles.slice(0, 6), NO_ES_TIENDA],
  ejemplo: 'Número o nombre de la sucursal',
  obligatoria,
});

export const preguntaLugar = (cliente: string | null): Omit<Pregunta, 'indices'> => ({
  clave: 'lugar',
  texto: `¿Dónde es${cliente ? ` lo de ${cliente}` : ''}? Escribe la dirección o el lugar para dejar el traslado, o «sin traslado» si ya están ahí.`,
  opciones: ['Sin traslado'],
  obligatoria: false,
});

export const preguntaCliente = (nombre: string): Omit<Pregunta, 'indices'> => ({
  clave: 'cliente',
  texto: `«${nombre}» no está registrado como cliente. ¿Es de proyecto, de servicio o comercial, o lo tienes con otro nombre?`,
  opciones: ['Es de proyecto', 'Es de servicio', 'Es comercial'],
  obligatoria: false,
});

/** El trabajo ya dice de qué lado es (instalar es de Proyectos): solo falta saber si de verdad es nuevo (Adam, 27-12-2026). */
export const preguntaSiEsNuevo = (nombre: string): Omit<Pregunta, 'indices'> => ({
  clave: 'cliente',
  texto: `«${nombre}» no está registrado. ¿Es un cliente nuevo o lo tienes con otro nombre?`,
  opciones: [ES_CLIENTE_NUEVO, ES_OTRO_CLIENTE],
  obligatoria: false,
});

export const preguntaClienteParecido = (nombre: string, parecido: string): Omit<Pregunta, 'indices'> => ({
  clave: 'cliente',
  texto: `«${nombre}» no está registrado como cliente. ¿Es ${parecido} o es un cliente nuevo?`,
  opciones: [parecido, 'Es un cliente nuevo'],
  obligatoria: true,
});

export const preguntaClienteAmbiguo = (nombre: string, posibles: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'cliente',
  texto: `¿«${nombre}» es ${lista(posibles)}?`,
  opciones: [...posibles],
  obligatoria: true,
});

export const preguntaQuien = (dicho: string | null, posibles: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'quien',
  texto: dicho ? (posibles.length > 1 ? `¿«${dicho}» es ${lista(posibles)}?` : `No encontré a «${dicho}» entre las personas que puedes asignar. ¿Quién lo hace?`) : '¿Quién lo hace?',
  opciones: posibles.slice(0, 4),
  obligatoria: true,
});

export const preguntaQuienSugerido = (propuesto: string, posibles: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'quien',
  texto: `No dijiste quién lo hace: propongo a ${propuesto}. ¿Va esa persona u otra?`,
  opciones: [...new Set([propuesto, ...posibles])].slice(0, 4),
  obligatoria: false,
});

const horas = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
};

export function preguntaDias(x: { totalMin: number; personas: number; jornadaMin: number; dicho: boolean }): Omit<Pregunta, 'indices'> {
  const cada = x.totalMin / x.personas;
  const dias = Math.max(2, Math.ceil(cada / x.jornadaMin));
  return {
    clave: 'dias',
    texto: x.dicho
      ? `Pediste ${horas(cada)} y la jornada es de ${horas(x.jornadaMin)}. ¿Lo reparto en ${dias} días o lo dejo en uno solo?`
      : `Es trabajo de unas ${Math.round(x.totalMin / 60)} h${x.personas > 1 ? ` entre ${x.personas} personas` : ''} y no cabe en un día. ¿Lo reparto en ${dias} días o lo dejo en uno solo?`,
    opciones: [`${dias} días`, 'Un solo día'],
    obligatoria: false,
  };
}

export const preguntaCuando = (): Omit<Pregunta, 'indices'> => ({ clave: 'cuando', texto: '¿Qué día y a qué hora se hace?', opciones: ['Hoy', 'Mañana'], obligatoria: false });

/** Lo que se contesta cuando el trabajo no es de ningún sistema (pintura, limpieza, obra civil). */
export const SIN_SISTEMA = 'Ninguno, es obra civil';

export const preguntaSistema = (titulo: string, sistemas: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'sistema',
  texto: `¿Sobre qué sistema es «${titulo}»?`,
  opciones: [...sistemas, SIN_SISTEMA],
  obligatoria: true,
  frase: `Sistema de «${titulo}»: {r}`,
});

export const preguntaCantidad = (titulo: string, unidad: string): Omit<Pregunta, 'indices'> => ({
  clave: 'cantidad',
  texto: `¿Cuántos ${unidad} son en «${titulo}»? Cada uno pide sus fotos.`.replace(/Cuántos (cámaras|bocinas)/, 'Cuántas $1').replace(/(cámaras|bocinas)(.*)Cada uno/, '$1$2Cada una'),
  opciones: [],
  obligatoria: false,
  frase: `En «${titulo}» son {r} ${unidad}`,
});

export const preguntaFalla = (titulo: string): Omit<Pregunta, 'indices'> => ({
  clave: 'falla',
  texto: `¿Qué falla y desde cuándo en «${titulo}»?`,
  opciones: [],
  obligatoria: false,
  frase: `Falla en «${titulo}»: {r}`,
});

/** Comercial es solo suministro (Adam, 24-12-2026): con la duda se pregunta antes de crear. Usa la clave «que», que las apps ya conocen. */
export const LLEVA_INSTALACION = 'Lleva instalación';
export const preguntaAlcance = (titulo: string): Omit<Pregunta, 'indices'> => ({
  clave: 'que',
  titulo: 'Alcance',
  texto: `¿«${titulo}» es solo suministro o lleva instalación?`,
  opciones: ['Solo suministro', LLEVA_INSTALACION],
  obligatoria: true,
  frase: `Alcance de «${titulo}»: {r}`,
});

/** Solo cuando no se pudo proponer el proyecto: hay varios, o quien asigna no puede abrirlos. */
export const preguntaProyectoDeInstalacion = (titulo: string, proyectos: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'proyecto',
  texto: `«${titulo}» lleva trabajo en sitio, así que va en un proyecto. ¿De cuál es?${proyectos.length ? '' : ' Si todavía no existe, pídele a tu encargado que lo abra.'}`,
  opciones: proyectos.slice(0, 6),
  obligatoria: true,
});

const igual = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Lo que ya contestaron en un módulo de esa clave: el de esta actividad o, si la IA le cambió el título al releer, el único
 * que haya. `undefined`: no se ha contestado.
 */
export function contestado(clave: 'sistema' | 'cantidad' | 'falla' | 'alcance', titulo: string, mensajes: readonly string[]): string | undefined {
  const re = clave === 'sistema' ? /^Sistema de «(.+)»: (.+)$/ : clave === 'alcance' ? /^Alcance de «(.+)»: (.+)$/ : clave === 'falla' ? /^Falla en «(.+)»: (.+)$/ : /^En «(.+)» son (.+)$/;
  const dichas = mensajes.flatMap((m) => m.split('\n')).flatMap((l) => {
    const m = re.exec(l.trim());
    return m ? [{ de: m[1]!, r: m[2]!.trim() }] : [];
  });
  const suya = [...dichas].reverse().find((d) => igual(d.de) === igual(titulo));
  return (suya ?? (new Set(dichas.map((d) => igual(d.de))).size === 1 ? dichas[dichas.length - 1] : undefined))?.r;
}
