/**
 * Lo que el Asistente NEXARA sabe de la empresa (tabla `asistente_conocimiento`): reglas y políticas que
 * escriben dirección y RH en la plataforma. Es lo que lo hace «a la medida»: sin un texto aquí, el asistente
 * contesta «No tengo ese dato» en vez de inventar una política. Puro: sin Nest ni Prisma.
 */
export const AMBITOS = ['PERSONAL', 'CLIENTES'] as const;
export type Ambito = (typeof AMBITOS)[number];

export const AUDIENCIAS = ['TODOS', 'JEFES', 'RH', 'DIRECCION'] as const;
export type Audiencia = (typeof AUDIENCIAS)[number];

export const NOMBRE_AUDIENCIA: Record<Audiencia, string> = {
  TODOS: 'Todo el personal',
  JEFES: 'Jefes con equipo',
  RH: 'Recursos Humanos',
  DIRECCION: 'Dirección',
};

/** Tope de lo que viaja a la IA en cada pregunta (≈ 6,000 tokens; va en caché). */
export const TOPE_BLOQUE = 24_000;
/** Textos activos por ámbito y empresa. */
export const TOPE_TEXTOS = 60;

/** Qué audiencias alcanza quien pregunta. En un grupo se usa solo `['TODOS']`. */
export function audienciasDe(quien: { esDireccion: boolean; esRh: boolean; tieneEquipo: boolean }): Audiencia[] {
  if (quien.esDireccion) return [...AUDIENCIAS];
  const a: Audiencia[] = ['TODOS'];
  if (quien.tieneEquipo) a.push('JEFES');
  if (quien.esRh) a.push('RH');
  return a;
}

/** Los textos como un solo bloque para la IA. Un texto que ya no cabe entero se deja fuera (no se corta). */
export function bloqueConocimiento(filas: ReadonlyArray<{ titulo: string; contenido: string }>, tope = TOPE_BLOQUE): string {
  const partes: string[] = [];
  let usado = 0;
  for (const f of filas) {
    const parte = `## ${f.titulo.trim()}\n${f.contenido.trim()}`;
    const costo = parte.length + (partes.length ? 2 : 0);
    if (usado + costo > tope) continue;
    partes.push(parte);
    usado += costo;
  }
  return partes.join('\n\n');
}

export type ConocimientoLimpio = { ambito: Ambito; titulo: string; contenido: string; audiencia: Audiencia; activo: boolean };

export function limpiarConocimiento(
  entrada: Record<string, unknown> | null | undefined,
): { ok: true; valor: ConocimientoLimpio } | { ok: false; error: string } {
  const ambito = String(entrada?.ambito ?? 'PERSONAL').toUpperCase() as Ambito;
  if (!AMBITOS.includes(ambito)) return { ok: false, error: 'El ámbito debe ser PERSONAL o CLIENTES.' };
  const titulo = String(entrada?.titulo ?? '').replace(/\s+/g, ' ').trim();
  if (titulo.length < 3 || titulo.length > 160) return { ok: false, error: 'El título va de 3 a 160 caracteres.' };
  const contenido = String(entrada?.contenido ?? '').replace(/\r\n/g, '\n').trim();
  if (contenido.length < 10) return { ok: false, error: 'El texto es muy corto: escribe la regla completa.' };
  if (contenido.length > 8000) return { ok: false, error: 'El texto pasa de 8,000 caracteres: divídelo en dos temas.' };
  const audiencia = (ambito === 'CLIENTES' ? 'TODOS' : String(entrada?.audiencia ?? 'TODOS').toUpperCase()) as Audiencia;
  if (!AUDIENCIAS.includes(audiencia)) return { ok: false, error: 'La audiencia no es válida.' };
  return { ok: true, valor: { ambito, titulo, contenido, audiencia, activo: entrada?.activo !== false } };
}
