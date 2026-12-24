/**
 * «Pegar texto libre» (Supervisión): un plan que llega por WhatsApp o dictado se parte en renglones con persona, proyecto
 * y horario. La IA solo propone; lo revisa quien lo manda. Si no hay IA, se parte por líneas y se buscan los nombres.
 */
import { horaDe } from './plan-choques.js';
import { renglonesDesdeTextoLibre, renglonVacio, type PlanRenglon } from './plan-renglones.js';

export type CatalogoPlan = {
  personas: Array<{ id: number; nombre: string; puesto?: string | null }>;
  proyectos: Array<{ id: number; nombre: string; cliente?: string | null }>;
  clientes: Array<{ id: number; nombre: string }>;
};

type RenglonIa = {
  personaId?: number | null;
  persona?: string | null;
  actividad?: string | null;
  como?: string | null;
  proyectoId?: number | null;
  clienteId?: number | null;
  desde?: string | null;
  hasta?: string | null;
  prioridad?: string | null;
};
export type SalidaPlanIa = { renglones?: RenglonIa[] };

const numeroONulo = { anyOf: [{ type: 'integer' }, { type: 'null' }] };
const textoONulo = { anyOf: [{ type: 'string' }, { type: 'null' }] };

export const ESQUEMA_PLAN: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['renglones'],
  properties: {
    renglones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['personaId', 'persona', 'actividad', 'como', 'proyectoId', 'clienteId', 'desde', 'hasta', 'prioridad'],
        properties: {
          personaId: numeroONulo,
          persona: textoONulo,
          actividad: { type: 'string' },
          como: textoONulo,
          proyectoId: numeroONulo,
          clienteId: numeroONulo,
          desde: textoONulo,
          hasta: textoONulo,
          prioridad: { type: 'string', enum: ['alta', 'media', 'baja'] },
        },
      },
    },
  },
};

export const PROMPT_PLAN = `Partes en renglones el plan de trabajo de un día de NEXARA, empresa mexicana de seguridad electrónica. El texto viene de un mensaje de WhatsApp o de un dictado.

- Un renglón por persona y por trabajo. «Iván e Israel a Cuautitlán» son dos renglones. «Los dos», «ambos» o «ellos» son las personas que se nombraron antes.
- personaId: el id de la lista PERSONAS. Si el nombre no está o puede ser más de una persona, null y escribe en persona el nombre tal cual lo dijeron. Si no dicen quién, los dos van en null.
- actividad: qué va a hacer, en una frase corta con verbo o sustantivo de trabajo, como un título («Instalación día 2: cámaras 11 a 20»). No repitas a la persona ni la hora.
- como: alcance o detalle que dijeron y no cabe en el título; si no hay, null.
- proyectoId: el id de la lista PROYECTOS cuando nombran su lugar, su cliente o su nombre. clienteId: el id de CLIENTES DE SERVICIO si es de uno de ellos y no de un proyecto. Si es de la oficina, compras, trámites o no se sabe, los dos en null. No adivines.
- desde y hasta: horas en formato 24 h HH:MM solo si las dicen. «En la mañana» o «en la tarde» no son una hora: null.
- prioridad: alta solo si dicen que urge; baja si dicen que puede esperar; si no, media.
- No inventes trabajo que no esté en el texto y no te saltes ninguno.`;

export const CONFIG_PLAN = { modelo: 'claude-haiku-5-5', esfuerzo: 'low' as const, pensar: false, maxTokens: 4000, timeoutMs: 25_000 };

export function peticionPlan(texto: string, catalogo: CatalogoPlan) {
  const personas = catalogo.personas.map((p) => `${p.id}: ${p.nombre}${p.puesto ? ` (${p.puesto})` : ''}`).join('\n');
  const proyectos = catalogo.proyectos.map((p) => `${p.id}: ${p.nombre}${p.cliente && p.cliente !== p.nombre ? ` · ${p.cliente}` : ''}`).join('\n');
  const clientes = catalogo.clientes.map((c) => `${c.id}: ${c.nombre}`).join('\n');
  return {
    sistema: [PROMPT_PLAN, `PERSONAS\n${personas || '(ninguna)'}\n\nPROYECTOS\n${proyectos || '(ninguno)'}\n\nCLIENTES DE SERVICIO\n${clientes || '(ninguno)'}`],
    usuario: texto,
    esquema: ESQUEMA_PLAN,
    ...CONFIG_PLAN,
  };
}

/** De la salida de la IA a renglones: un id que no está en la lista se descarta y queda el nombre para elegirlo a mano. */
export function renglonesDeIa(salida: SalidaPlanIa | null | undefined, catalogo: CatalogoPlan): PlanRenglon[] {
  const personas = new Map(catalogo.personas.map((p) => [p.id, p]));
  const proyectos = new Map(catalogo.proyectos.map((p) => [p.id, p]));
  const clientes = new Map(catalogo.clientes.map((c) => [c.id, c]));
  return (salida?.renglones ?? [])
    .filter((r) => String(r?.actividad ?? '').trim())
    .slice(0, 60)
    .map((r) => {
      const persona = r.personaId != null ? personas.get(r.personaId) : undefined;
      const proyecto = r.proyectoId != null ? proyectos.get(r.proyectoId) : undefined;
      const cliente = !proyecto && r.clienteId != null ? clientes.get(r.clienteId) : undefined;
      const desde = horaDe(r.desde);
      const hasta = horaDe(r.hasta);
      return renglonVacio({
        personaId: persona?.id ?? null,
        personaNombre: persona?.nombre ?? r.persona ?? '',
        actividad: r.actividad ?? '',
        como: r.como ?? '',
        proyectoId: proyecto?.id ?? null,
        proyectoNombre: proyecto?.nombre ?? '',
        clienteId: cliente?.id ?? null,
        clienteNombre: cliente?.nombre ?? '',
        horarioEstimado: desde ?? '',
        horarioFin: desde && hasta && hasta > desde ? hasta : '',
        prioridad: r.prioridad === 'alta' || r.prioridad === 'baja' ? r.prioridad : 'media',
      });
    });
}

const llano = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** La persona a la que se refiere un nombre suelto («Iván»), solo si es una y no más. */
function personaPorNombre(dicho: string, personas: CatalogoPlan['personas']) {
  const partes = llano(dicho).split(' ').filter(Boolean);
  if (!partes.length) return null;
  const caben = personas.filter((p) => {
    const suyas = llano(p.nombre).split(' ');
    return partes.every((x) => suyas.includes(x));
  });
  return caben.length === 1 ? caben[0] : null;
}

/** «Israel recoge material»: el nombre va al principio y sin dos puntos. Se toma lo más largo que sea una sola persona. */
function personaAlPrincipio(linea: string, personas: CatalogoPlan['personas']) {
  const palabras = linea.split(/\s+/);
  for (let n = Math.min(4, palabras.length - 1); n > 0; n -= 1) {
    const persona = personaPorNombre(palabras.slice(0, n).join(' '), personas);
    // Que empiece por su nombre de pila: «Cruz Roja…» no es alguien de apellido Cruz.
    if (persona && llano(persona.nombre).split(' ')[0] === llano(palabras[0]!)) return { persona, resto: palabras.slice(n).join(' ') };
  }
  return null;
}

const TRAMO = /\s*(?:de|desde)?\s*(?:las?)?\s*(\d{1,2}:\d{2})\s*(?:a|-|–|hasta)\s*(?:las?)?\s*(\d{1,2}:\d{2})/i;
const UNA_HORA = /\s*(?:a|desde)?\s*(?:las?)?\s*\d{1,2}:\d{2}(?:\s*(?:hrs?|h)\b\.?)?/i;

/** Sin IA: una línea, un renglón. Se reconoce quién («Nombre: qué» o al principio), el horario y el proyecto si se llama igual. */
export function renglonesPorLineas(texto: string, catalogo: CatalogoPlan): PlanRenglon[] {
  return renglonesDesdeTextoLibre(texto).map((r) => {
    const suelto = r.personaNombre ? null : personaAlPrincipio(r.actividad, catalogo.personas);
    const persona = suelto?.persona ?? personaPorNombre(r.personaNombre, catalogo.personas);
    const dicho = suelto?.resto ?? r.actividad;
    const linea = ` ${llano(dicho)} `;
    const caben = catalogo.proyectos.filter((p) => linea.includes(` ${llano(p.nombre)} `));
    const proyecto = caben.length === 1 ? caben[0] : null;
    const tramo = TRAMO.exec(dicho);
    const desde = horaDe(tramo?.[1] ?? dicho);
    const hasta = horaDe(tramo?.[2]);
    const sinHora = (desde ? dicho.replace(tramo ? TRAMO : UNA_HORA, '') : dicho).replace(/^\s*mañana\s+/i, '').trim();
    const actividad = sinHora.length >= 3 ? sinHora : dicho;
    return {
      ...r,
      personaId: persona?.id ?? null,
      personaNombre: persona?.nombre ?? r.personaNombre,
      actividad: actividad.charAt(0).toUpperCase() + actividad.slice(1),
      proyectoId: proyecto?.id ?? null,
      proyectoNombre: proyecto?.nombre ?? '',
      horarioEstimado: desde ?? '',
      horarioFin: desde && hasta && hasta > desde ? hasta : '',
    };
  });
}
