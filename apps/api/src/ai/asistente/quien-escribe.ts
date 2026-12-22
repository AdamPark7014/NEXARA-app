/**
 * «Yo voy a…», «me toca…», «agéndame…»: quien reparte trabajo también se asigna el suyo (Adam, 22-12-2026: «que todos
 * puedan asignar con AI sus actividades»). La lista de a quién puede asignar nunca lo trae a él, así que «yo» se quedaba
 * sin responsable o se le proponía a otra persona. Se resuelve aquí, con lo que dijo, sin tocar el prompt. Puro.
 *
 * Nunca se le da a quien escribe algo que no dijo suyo: la IA lee su nombre en el mensaje («Quien escribe») y a veces lo
 * pone de responsable aunque nadie haya dicho quién.
 */
import { llano } from './cantidades-dichas.js';
import { buscar, normalizar, palabrasUtiles } from './nombres.js';
import type { AccionPlan, PersonaAsignable } from './asistente-actividades.js';

/** Lo que la IA puede escribir en `quien` cuando es quien escribe. */
const ES_YO = /^(?:(?:a |para |con )?(?:yo|mi|mi mismo|mi misma|conmigo)|yo mism[oa]|me|quien escribe|el autor|la autora)$/;

/** Habla de lo que hará quien escribe. Sin acentos y en minúsculas (`llano`). «Yo quiero que…» pide, no hace. */
const NO_ES_HACER = '(?!\\s+(?:quier|quisier|necesit|ocup|requier|cre[oi]|pienso|digo|estar|estoy|se\\b|les?\\b|te\\b|ya\\b|mand|pid|voy a (?:estar|necesit|ocup|quer|requer|mand|pedir|ped|decir)))';
const PRIMERA_PERSONA = new RegExp(
  [
    `\\byo\\b${NO_ES_HACER}`,
    '\\bvoy a(?!\\s+(?:estar|necesit|ocup|quer|requer|mand|pedir|decir|avisar)\\w*)',
    '\\bvoy al\\b',
    '\\bire a(?:l)?\\b',
    '\\bme (?:toca|encargo|asigno|agendo|pongo|apunto|anoto|llevo)\\b',
    '\\basigname\\b',
    // «Agéndame revisar…» o «una junta» es suyo; «agéndame una instalación» suele ser para la cuadrilla: se pregunta.
    '\\b(?:agenda|apunta|anota|pon|programa|recuerda)me (?:que )?(?:\\w+ ){0,2}?(?:\\w{2,}(?:ar|er|ir)\\b|juntas?\\b|citas?\\b|reunion|visita|llamada)',
    '\\btengo (?:que|junta|visita|cita|reunion|levantamiento)\\b',
    '\\b(?:a|para) mi(?=\\s*(?:$|[,.;:!?\\n]|me\\b|que\\b|hoy\\b|manana\\b|el\\b|la\\b|lo\\b))',
    '\\bconmigo\\b',
  ].join('|'),
  'g',
);

/** Dónde se habla en primera persona (posiciones en el texto ya sin acentos). */
export function dondeEnPrimeraPersona(texto: string): number[] {
  return [...llano(texto).matchAll(PRIMERA_PERSONA)].map((m) => m.index!);
}

/** Alguien más lo hace, aunque no digan quién: «necesito que vayan», «que alguien revise», «hay que mandar a alguien». */
const LO_ENCARGA = /\b(?:mandar|mande|enviar|pedir|decir|encargar|asignar|poner)(?:l[eoa]s?)? a\b|\b(?:pedir|decir|encargar|asignar)les?\b/;
const LO_HACE_OTRO = /\b(?:alguien|quien pueda|algun tecnico|la cuadrilla|los (?:muchachos|chavos|tecnicos))\b|\bque (?:se |me |nos |le |les |lo |la |los |las )*\w+(?:en|an)\b/;

/** Los pedazos que habla en primera persona: «voy a revisar el NVR y configurar las cámaras» sigue siendo suyo. */
function tramosSuyos(mensaje: string): string[] {
  const salida: string[] = [];
  let suyo = false;
  for (const parte of llano(mensaje).split(/[.;,\n]+|\s+y\s+(?:luego |despues |tambien )?|\s+(?:luego|despues)\s+/)) {
    const t = parte.trim();
    if (!t) continue;
    const enPrimera = dondeEnPrimeraPersona(t).length > 0 && !LO_HACE_OTRO.test(t) && !LO_ENCARGA.test(t);
    const sigue: boolean = suyo && /^\w+(?:ar|er|ir)(?:l[eoa]s?)?\b/.test(t);
    suyo = enPrimera || sigue;
    if (suyo) salida.push(t);
  }
  return salida;
}

/** Contestó «yo», «a mí», «yo voy» a la pregunta de quién. */
const SOLO_YO = /^(?:no,? )?(?:a mi|para mi|yo(?: mism[oa])?(?: (?:voy|la hago|lo hago|las hago|los hago|me encargo))?|me toca(?: a mi)?|ponme a mi|asigname(?:la|lo|las|los)?(?: a mi)?)[.! ]*$/;

const raiz = (w: string) => w.slice(0, 5);

function hablaDe(tramo: string, a: AccionPlan): boolean {
  const dichas = new Set(palabrasUtiles(tramo).map(raiz));
  return palabrasUtiles(a.titulo).some((w) => dichas.has(raiz(w)));
}

/**
 * Las acciones de quien escribe quedan marcadas (`deQuienEscribe`) y a su nombre. Las demás se quedan igual, salvo la que
 * la IA puso a su nombre sin que lo dijera: esa vuelve a «no dijeron quién».
 */
export function conQuienEscribe(acciones: readonly AccionPlan[], yo: PersonaAsignable, personas: readonly PersonaAsignable[], mensajes: readonly string[]): AccionPlan[] {
  const suyos = mensajes.flatMap(tramosSuyos);
  const todas = mensajes.slice(1).some((m) => SOLO_YO.test(llano(m).trim()));
  const nombre = normalizar(yo.nombre);
  const dijoSuNombre = () => {
    const dichas = new Set(mensajes.flatMap((m) => palabrasUtiles(m)));
    return palabrasUtiles(yo.nombre).some((w) => dichas.has(w) && !personas.some((p) => palabrasUtiles(p.nombre).includes(w)));
  };
  const mia = (a: AccionPlan): AccionPlan => ({ ...a, responsable: yo.nombre, deQuienEscribe: true, encargo: 'ejecucion' });
  // «Bruno y yo» puede llegar en un solo texto.
  const sueltas = acciones.flatMap((a) => {
    const partes = (a.responsable ?? '').split(/\s*(?:,|;|\by\b|\be\b)\s*/i).map((x) => x.trim()).filter(Boolean);
    return partes.length > 1 && partes.some((x) => ES_YO.test(normalizar(x))) ? partes.map((responsable, i) => ({ ...a, responsable, ...(i ? { deOtraPersona: true } : {}) })) : [a];
  });
  const sinNadie = sueltas.filter((a) => !a.responsable || normalizar(a.responsable) === nombre).length;
  const salida = sueltas.map((a): AccionPlan => {
    const quien = normalizar(a.responsable);
    if (quien && ES_YO.test(quien)) return mia(a);
    const suNombre = quien === nombre;
    if (quien && !suNombre) {
      // «Que Fernando revise…», escrito por Fernando: nadie más se llama así.
      const deOtro = buscar(a.responsable, [...personas], (p) => p.nombre, 5, { aproximado: true });
      if (deOtro.elegido || deOtro.empatados.length || deOtro.candidatos.length) return a;
      return buscar(a.responsable, [yo], (p) => p.nombre).elegido ? mia(a) : a;
    }
    const tramo = suyos.some((t) => hablaDe(t, a));
    const unica = sinNadie === 1 && suyos.length > 0 && !LO_HACE_OTRO.test(llano(mensajes.join('. ')));
    if (todas || tramo || unica || (suNombre && dijoSuNombre())) return mia(a);
    return suNombre ? { ...a, responsable: null } : a;
  });
  // «Voy con Bruno» puede llegar como dos nombres y uno repetido: para quien escribe es una sola actividad.
  return salida.filter((a, i) => !a.deQuienEscribe || !salida.slice(0, i).some((b) => b.deQuienEscribe && b.titulo === a.titulo && b.fecha === a.fecha && b.hora === a.hora && b.cliente === a.cliente));
}
