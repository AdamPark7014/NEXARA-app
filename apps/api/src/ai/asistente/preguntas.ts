/**
 * Lo que falta se pregunta junto y con palabras claras (Adam, 21-12-2026: «hacerle preguntas como: ¿va a requerir un
 * traslado, se van a trasladar a sucursal?»). Una pregunta por dato, no una por tarjeta: si dos personas van al mismo
 * lugar, el lugar se pregunta una vez. `obligatoria`: sin eso la actividad quedaría mal y no se crea. Puro.
 */
export type ClavePregunta = 'que' | 'quien' | 'cliente' | 'proyecto' | 'lugar' | 'dias';

export type Pregunta = {
  clave: ClavePregunta;
  texto: string;
  /** Respuestas que se pueden tocar; también se puede escribir otra cosa. */
  opciones: string[];
  obligatoria: boolean;
  /** A qué propuestas les falta (posición en `propuestas`). */
  indices: number[];
};

const ORDEN: ClavePregunta[] = ['que', 'quien', 'cliente', 'proyecto', 'lugar', 'dias'];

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
  return [...vistas.values()].sort((a, b) => Number(b.obligatoria) - Number(a.obligatoria) || ORDEN.indexOf(a.clave) - ORDEN.indexOf(b.clave));
}

/** El mensaje que se lee en el chat: una pregunta sola, o todas numeradas. */
export function mensajeDePreguntas(preguntas: readonly Pregunta[]): string | null {
  if (!preguntas.length) return null;
  if (preguntas.length === 1) return preguntas[0]!.texto;
  return ['Me falta esto para dejarlas completas:', ...preguntas.map((p, i) => `${i + 1}. ${p.texto}`)].join('\n');
}

const lista = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} o ${xs[xs.length - 1]}`);

export const preguntaProyecto = (cliente: string, proyectos: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'proyecto',
  texto: `¿De qué proyecto de ${cliente} es: ${lista(proyectos.map((p) => `«${p}»`))}?`,
  opciones: [...proyectos],
  obligatoria: true,
});

export const preguntaSucursal = (cliente: string, sucursales: readonly string[]): Omit<Pregunta, 'indices'> => ({
  clave: 'lugar',
  texto: `¿A qué sucursal de ${cliente} se trasladan: ${lista(sucursales.slice(0, 6))}${sucursales.length > 6 ? ' u otra' : ''}?`,
  opciones: sucursales.slice(0, 6),
  obligatoria: true,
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
