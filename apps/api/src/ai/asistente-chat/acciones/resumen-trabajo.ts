/**
 * El cuerpo del informe que arma Nexi con las actividades de un tema (cliente, proyecto o sitio). Todo sale de los datos
 * con reglas; la IA, si está, solo aporta el párrafo de arriba (`parrafoIA`). Escribe en el formato de Documentos
 * (`## ` apartado, `- ` viñeta), así el PDF sale con la misma portada y hoja que una cotización. Puro.
 */
import { createHash } from 'node:crypto';

export type ActividadResumen = {
  anNumber: string;
  titulo: string;
  estatus: string;
  responsable: string | null;
  fechaAsignacion: Date;
  fechaFinalizacion: Date | null;
  limite: Date | null;
  proyecto: string | null;
  sitio: string | null;
};

export type GrupoEstatus = 'terminadas' | 'revision' | 'curso' | 'canceladas';

/** Estatus de Core → grupo del informe. Lo que no se reconoce cuenta como «en curso». */
export function grupoDe(estatus: string): GrupoEstatus {
  const e = estatus.toUpperCase();
  if (/CANCEL/.test(e)) return 'canceladas';
  if (/FINALIZ|COMPLET|CERRAD|TERMINAD|APROBAD/.test(e)) return 'terminadas';
  if (/VALID|REVIS/.test(e)) return 'revision';
  return 'curso';
}

const FECHA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' });
const FECHA_LARGA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });

export type Cifras = { total: number; terminadas: number; revision: number; curso: number; canceladas: number; vencidas: number; personas: string[] };

export function cifrasDe(filas: ActividadResumen[], ahora: Date = new Date()): Cifras {
  const c: Cifras = { total: filas.length, terminadas: 0, revision: 0, curso: 0, canceladas: 0, vencidas: 0, personas: [] };
  const personas = new Map<string, number>();
  for (const a of filas) {
    const g = grupoDe(a.estatus);
    c[g] += 1;
    if (g === 'curso' && a.limite && a.limite < ahora) c.vencidas += 1;
    if (a.responsable) personas.set(a.responsable, (personas.get(a.responsable) ?? 0) + 1);
  }
  c.personas = [...personas.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([p]) => p);
  return c;
}

/** El párrafo de arriba sin IA: lo mismo que diría una persona leyendo las cifras. */
export function parrafoPorReglas(tema: string, periodo: string, c: Cifras): string {
  const partes = [`En ${periodo} se registraron ${c.total} ${c.total === 1 ? 'actividad' : 'actividades'} de ${tema}`];
  const detalle = [
    c.terminadas ? `${c.terminadas} terminadas` : null,
    c.revision ? `${c.revision} en revisión` : null,
    c.curso ? `${c.curso} en curso` : null,
    c.canceladas ? `${c.canceladas} canceladas` : null,
  ].filter(Boolean);
  if (detalle.length) partes.push(`: ${detalle.join(', ')}`);
  let texto = `${partes.join('')}.`;
  if (c.vencidas) texto += ` ${c.vencidas} ${c.vencidas === 1 ? 'pasó' : 'pasaron'} su fecha límite sin cerrarse.`;
  if (c.personas.length) texto += ` Participaron ${listaHumana(c.personas.slice(0, 6))}${c.personas.length > 6 ? ' y otras personas' : ''}.`;
  return texto;
}

const TOPE_POR_GRUPO = 40;

/** El cuerpo completo del informe. `parrafo`: el de la IA o el de reglas. */
export function cuerpoDeResumen(p: {
  tema: string;
  periodo: string;
  filas: ActividadResumen[];
  parrafo: string;
  pedidoPor: string;
  ahora?: Date;
}): string {
  const ahora = p.ahora ?? new Date();
  const c = cifrasDe(p.filas, ahora);
  const linea = (a: ActividadResumen) => {
    const extra = [
      a.responsable,
      a.fechaFinalizacion ? `cerrada ${FECHA.format(a.fechaFinalizacion)}` : a.limite ? `límite ${FECHA.format(a.limite)}` : null,
      a.sitio,
    ].filter(Boolean);
    return `- ${a.anNumber} · ${a.titulo}${extra.length ? ` (${extra.join(' · ')})` : ''}`;
  };
  const grupo = (g: GrupoEstatus) => p.filas.filter((a) => grupoDe(a.estatus) === g);
  const apartado = (titulo: string, filas: ActividadResumen[]) => {
    if (!filas.length) return [];
    const vistas = filas.slice(0, TOPE_POR_GRUPO).map(linea);
    if (filas.length > TOPE_POR_GRUPO) vistas.push(`- …y ${filas.length - TOPE_POR_GRUPO} más.`);
    return [`## ${titulo} (${filas.length})`, ...vistas, ''];
  };
  const proyectos = [...new Set(p.filas.map((a) => a.proyecto).filter((x): x is string => Boolean(x)))];
  return [
    '## Resumen',
    p.parrafo,
    '',
    // Las cifras ya van en el párrafo y en cada apartado: aquí solo lo que no se ve de un vistazo.
    ...(c.vencidas ? [`- Vencidas sin cerrar: ${c.vencidas}`] : []),
    ...(proyectos.length ? [`- Proyectos: ${proyectos.slice(0, 6).join(', ')}`] : []),
    '',
    ...apartado('Terminadas', grupo('terminadas')),
    ...apartado('En revisión', grupo('revision')),
    ...apartado('En curso', grupo('curso')),
    ...apartado('Canceladas', grupo('canceladas')),
    ...(c.personas.length ? ['## Equipo', ...c.personas.slice(0, 20).map((x) => `- ${x}`), ''] : []),
    '## Nota',
    `Informe preparado por Nexi el ${FECHA_LARGA.format(ahora)} a pedido de ${p.pedidoPor}, con lo que su perfil permite ver en NEXARA Core (${p.periodo}).`,
  ].join('\n');
}

/** Lo que ve la IA: cifras y hasta 30 títulos cortos. Sin montos, teléfonos ni correos. ~400 tokens. */
export function entradaParaIA(tema: string, periodo: string, filas: ActividadResumen[], ahora: Date = new Date()): string {
  const c = cifrasDe(filas, ahora);
  const titulos = filas.slice(0, 30).map((a) => `${grupoDe(a.estatus)}: ${a.titulo.slice(0, 80)}`);
  return [
    `Tema: ${tema}. Periodo: ${periodo}.`,
    `Total ${c.total}; terminadas ${c.terminadas}; en revisión ${c.revision}; en curso ${c.curso}; canceladas ${c.canceladas}; vencidas ${c.vencidas}.`,
    `Personas: ${c.personas.length}.`,
    'Actividades:',
    ...titulos,
  ].join('\n');
}

/** Llave de la memoria del párrafo: el mismo informe pedido dos veces no vuelve a la IA. */
export function huellaDe(tema: string, periodo: string, filas: ActividadResumen[]): string {
  const base = `${tema}|${periodo}|${filas.map((a) => `${a.anNumber}:${a.estatus}`).join(',')}`;
  return createHash('sha1').update(base).digest('hex');
}

export function listaHumana(xs: string[]): string {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
}

/** Nombre de archivo sin acentos ni signos: `Informe-IPADE-2026-12-19.pdf`. */
export function nombreArchivo(tema: string, ahora: Date = new Date()): string {
  const limpio = tema
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(ahora);
  return `Informe-${limpio || 'Nexi'}-${dia}.pdf`;
}
