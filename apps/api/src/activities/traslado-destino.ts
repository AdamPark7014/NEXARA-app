/**
 * Traslados con dueño (Adam, 16-12-2026): «el tema de traslado sí déjalo en operativo, pero que sí tengan que
 * ponerle de dónde, o sea, de qué proyecto es o de qué servicio… que le pongan el título traslado, Tlaxcala, y que
 * en automático la IA detecte qué cliente es y puedan cambiarlo si está mal».
 *
 * La propuesta es determinista (sin costo de IA): las palabras del título contra el nombre de los proyectos abiertos,
 * su cliente y sus lugares. Si no hay un ganador claro no se adivina: la persona elige.
 */

export type CandidatoDeTraslado = {
  proyectoId: number;
  titulo: string;
  clienteId: number;
  cliente: string;
  /** Ciudad, sitio o dirección del proyecto, si se conocen. */
  lugares: string[];
};

export type PropuestaDeTraslado = {
  /** null = el cliente es claro pero no cuál de sus proyectos. */
  proyectoId: number | null;
  clienteId: number;
  cliente: string;
  /** Las palabras del título que dieron con él, tal como se escribieron. */
  porque: string;
  /** Frase para enseñar en el formulario. */
  texto: string;
};

import type { PrismaService } from '../prisma/prisma.service.js';

/** Los proyectos abiertos de la empresa, con su cliente y su ciudad, para proponer el dueño de un traslado. */
export async function cargarCandidatosDeTraslado(
  prisma: Pick<PrismaService, 'operationalProject'>,
  companyId: number,
): Promise<CandidatoDeTraslado[]> {
  const filas = await prisma.operationalProject.findMany({
    where: { companyId, deletedAt: null, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
    select: { id: true, title: true, clientId: true, client: { select: { name: true, city: true, state: true } } },
    take: 300,
  });
  return filas.map((f) => ({
    proyectoId: f.id,
    titulo: f.title,
    clienteId: f.clientId,
    cliente: f.client?.name ?? '',
    lugares: [f.client?.city, f.client?.state].filter((x): x is string => !!x),
  }));
}

/** Palabras que no dicen a dónde se va: relleno y genéricas de cualquier sitio. */
const RELLENO = new Set([
  'traslado', 'traslados', 'trayecto', 'ida', 'vuelta', 'regreso', 'hacia', 'para', 'por', 'con', 'del', 'los', 'las',
  'una', 'uno', 'unos', 'unas', 'que', 'sus', 'planta', 'oficina', 'sitio', 'obra', 'proyecto', 'cliente', 'material',
  'equipo', 'herramienta', 'bodega', 'bodegas', 'llevar', 'recoger', 'ir', 'visita',
]);

function normal(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function palabras(s: string): string[] {
  return normal(s).split(/[^a-z0-9ñ]+/).filter(Boolean);
}

/** ¿El título habla de un traslado? */
export function esTraslado(titulo: string | null | undefined): boolean {
  return palabras(titulo ?? '').some((p) => p === 'traslado' || p === 'traslados');
}

function coincide(token: string, palabra: string): boolean {
  if (token === palabra) return true;
  // «bodega» ↔ «bodegas», «monitoreo» ↔ «monitoreos»: misma raíz de al menos cuatro letras.
  return token.length >= 4 && palabra.length >= 4 && (palabra.startsWith(token) || token.startsWith(palabra));
}

/**
 * El título manda. Si no alcanza («traslado para capacitación»), se busca en las indicaciones, pero solo el nombre del
 * cliente: ahí se escribe de todo y un lugar o una palabra suelta ligaría el traslado a quien no es.
 */
export function proponerDestinoDeTraslado(titulo: string, candidatos: CandidatoDeTraslado[], indicaciones?: string | null): PropuestaDeTraslado | null {
  const delTitulo = proponerDeTexto(titulo, candidatos);
  if (delTitulo || !indicaciones?.trim()) return delTitulo;
  const nombrados = candidatos.filter((c) => nombraAlCliente(indicaciones, c.cliente));
  if (!nombrados.length || new Set(nombrados.map((c) => c.clienteId)).size > 1) return null;
  const { clienteId, cliente, proyectoId, titulo: proyecto } = nombrados[0];
  const comun = { clienteId, cliente, porque: cliente };
  return nombrados.length > 1
    ? { ...comun, proyectoId: null, texto: `Cliente ${cliente} (lo dicen las indicaciones): elige cuál de sus proyectos` }
    : { ...comun, proyectoId, texto: `Proyecto «${proyecto}» de ${cliente} (lo dicen las indicaciones)` };
}

/** El nombre completo del cliente, seguido y por palabras enteras. */
function nombraAlCliente(texto: string, cliente: string): boolean {
  const nombre = palabras(cliente).join(' ');
  return nombre.length >= 4 && ` ${palabras(texto).join(' ')} `.includes(` ${nombre} `);
}

function proponerDeTexto(titulo: string, candidatos: CandidatoDeTraslado[]): PropuestaDeTraslado | null {
  const originales = (titulo ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const tokens = originales
    .map((original) => ({ original, token: normal(original) }))
    .filter(({ token }) => token.length >= 3 && !RELLENO.has(token));
  if (!tokens.length || !candidatos.length) return null;

  const puntuados = candidatos.map((c) => {
    const suyas = palabras([c.titulo, c.cliente, ...c.lugares].join(' '));
    const dieron = tokens.filter(({ token }) => suyas.some((p) => coincide(token, p)));
    return { c, dieron };
  });
  const mejor = Math.max(...puntuados.map((p) => p.dieron.length));
  if (mejor === 0) return null;
  const ganadores = puntuados.filter((p) => p.dieron.length === mejor);
  const clientes = new Set(ganadores.map((g) => g.c.clienteId));
  if (clientes.size > 1) return null;

  const { c, dieron } = ganadores[0];
  const porque = [...new Set(dieron.map((d) => d.original))].join(' y ');
  if (ganadores.length > 1) {
    return { proyectoId: null, clienteId: c.clienteId, cliente: c.cliente, porque, texto: `Cliente ${c.cliente} (por «${porque}»): elige cuál de sus proyectos` };
  }
  return { proyectoId: c.proyectoId, clienteId: c.clienteId, cliente: c.cliente, porque, texto: `Proyecto «${c.titulo}» de ${c.cliente} (por «${porque}»)` };
}
