/**
 * El mismo trabajo para dos personas es la misma actividad (Adam, 21-12-2026: «a los dos les está dando cosas distintas
 * cuando no debería de ser así… a menos de que le digas: uno va a documentar y los otros van a instalar»).
 *
 * La IA puede leer a una persona como proyecto y a la otra como tarea, o escribir dos títulos. Aquí se junta lo que es
 * el mismo trabajo y se deja igual para todos; lo que reparte papeles se queda separado. Puro, con pruebas.
 */
import { claveDe, elementosDichos, elementosFinales, numerosADigitos } from './cantidades-dichas.js';
import { trabajoLeido } from './cliente-y-tipo.js';
import { dondeEnPrimeraPersona } from './quien-escribe.js';
import { buscar, normalizar, palabrasUtiles } from './nombres.js';
import type { AccionPlan, PersonaAsignable } from './asistente-actividades.js';

const RELLENO = new Set(['apoyo', 'apoyar', 'con', 'junto', 'tambien']);

function palabrasDelTitulo(a: AccionPlan, personas: readonly PersonaAsignable[]): Set<string> {
  const deNombres = new Set(personas.flatMap((p) => palabrasUtiles(p.nombre)));
  // Las cantidades se comparan aparte: «24 cámaras» y «las cámaras» pueden ser lo mismo.
  return new Set(palabrasUtiles(a.titulo).filter((w) => !deNombres.has(w) && !RELLENO.has(w) && !/^\d+$/.test(w)));
}

const cifras = (t: string) => (numerosADigitos(t).match(/\d+/g) ?? []).join(',');
const compatibles = (a: unknown, b: unknown) => a == null || b == null || a === b;
const texto = (t: string | null | undefined) => normalizar(t) || null;

function mismoTrabajo(a: AccionPlan, b: AccionPlan, personas: readonly PersonaAsignable[]): boolean {
  if (!a.responsable || !b.responsable || normalizar(a.responsable) === normalizar(b.responsable)) return false;
  if (!compatibles(texto(a.cliente), texto(b.cliente)) || !compatibles(texto(a.sitio), texto(b.sitio))) return false;
  if (!compatibles(a.fecha, b.fecha) || !compatibles(a.hora, b.hora) || !compatibles(a.fechaLimite, b.fechaLimite)) return false;
  if (!compatibles(a.duracionMin, b.duracionMin) || !compatibles(a.cantidad, b.cantidad)) return false;
  // «El piso 1» y «el piso 2», «4 cámaras» y «6 cámaras»: son partes distintas.
  if (!compatibles(cifras(a.titulo) || null, cifras(b.titulo) || null)) return false;
  if (trabajoLeido({ titulo: a.titulo }) !== trabajoLeido({ titulo: b.titulo })) return false;
  const ta = palabrasDelTitulo(a, personas);
  const tb = palabrasDelTitulo(b, personas);
  const comunes = [...ta].filter((w) => tb.has(w)).length;
  return comunes / Math.max(1, Math.min(ta.size, tb.size)) >= 0.6;
}

/** «Héctor la cámara de la entrada y Bruno la de la salida»: el pedido le da a cada quien algo suyo. */
function reparteElPedido(a: AccionPlan, b: AccionPlan, personas: readonly PersonaAsignable[], mensajes: readonly string[]): boolean {
  const [ta, tb] = [palabrasDelTitulo(a, personas), palabrasDelTitulo(b, personas)];
  const suyas = (x: AccionPlan, y: AccionPlan, propias: Set<string>, otras: Set<string>) =>
    mensajes.some((m) => {
      const mio = palabrasUtiles(tramoDelGrupo(m, [x], [y], personas) ?? '');
      const ajeno = palabrasUtiles(tramoDelGrupo(m, [y], [x], personas) ?? '');
      return [...propias].some((w) => !otras.has(w) && mio.includes(w) && !ajeno.includes(w));
    });
  return suyas(a, b, ta, tb) && suyas(b, a, tb, ta);
}

const cantidadesDe = (a: AccionPlan) => new Map(elementosFinales(a.elementos, { titulo: a.titulo, indicaciones: a.indicaciones }, []).map((e) => [claveDe(e), e.cantidad]));

/** «16 nodos: la mitad Bruno y la otra mitad entre Héctor y Ulises»: dos partes de 8 que juntas dan los 16. */
function sonPartes(acciones: readonly AccionPlan[], mensajes: readonly string[]): boolean {
  const distintas = acciones.filter((a) => !a.deOtraPersona);
  if (distintas.length < 2) return false;
  const cada = distintas.map(cantidadesDe);
  return elementosDichos(mensajes).some((e) => {
    const xs = cada.map((c) => c.get(claveDe(e)) ?? 0).filter(Boolean);
    return xs.length > 1 && xs.every((n) => n < e.cantidad) && xs.reduce((n, x) => n + x, 0) === e.cantidad;
  });
}

/** Lo que el texto cuenta y es de otra actividad del mismo pedido («tubería en uno y access points en el otro»). */
export function deOtrasActividades(grupo: readonly AccionPlan[], otros: readonly AccionPlan[], mensajes: readonly string[]): Set<string> {
  const mias = new Set(grupo.flatMap((a) => [...cantidadesDe(a).keys()]));
  const partes = sonPartes([...grupo.slice(0, 1).map((a) => ({ ...a, deOtraPersona: false })), ...otros], mensajes);
  const ajenas = new Set(otros.flatMap((a) => [...cantidadesDe(a).keys()]));
  return new Set([...ajenas].filter((k) => !mias.has(k) || partes));
}

const riqueza = (a: AccionPlan) =>
  (a.elementos?.length ? 4 : 0) + (a.indicaciones ? 2 : 0) + (a.duracionMin ? 2 : 0) + (a.cantidad ? 1 : 0) + (a.cliente ? 1 : 0) + (a.sitio ? 1 : 0);

/** «Bruno y Ulises» en una acción → una por persona; las que ya venían separadas se agrupan si son lo mismo. */
export function agruparMismoTrabajo(acciones: readonly AccionPlan[], personas: readonly PersonaAsignable[], mensajes: readonly string[] = []): AccionPlan[][] {
  const grupos: AccionPlan[][] = [];
  const partes = sonPartes(acciones, mensajes);
  let original = 0;
  const deCual = new Map<AccionPlan, number>();
  for (const a of acciones) {
    deCual.set(a, a.deOtraPersona ? original : ++original);
    const suyo = grupos.find((g) => g.every((b) => mismoTrabajo(a, b, personas) && !(partes && deCual.get(a) !== deCual.get(b)) && !reparteElPedido(a, b, personas, mensajes)));
    if (suyo) suyo.push(a);
    else grupos.push([a]);
  }
  return grupos;
}

/** Todos con la lectura más completa: mismo tipo, título, detalle, cantidades, tiempo y lugar. Solo cambia la persona. */
export function igualar(grupo: readonly AccionPlan[]): AccionPlan[] {
  if (grupo.length < 2) return [...grupo];
  const guia = grupo.reduce((m, a) => (riqueza(a) > riqueza(m) ? a : m));
  const primero = <K extends keyof AccionPlan>(k: K): AccionPlan[K] => guia[k] ?? grupo.find((a) => a[k] != null)?.[k] ?? guia[k];
  return grupo.map((a) => ({
    ...guia,
    indicaciones: primero('indicaciones'),
    cliente: primero('cliente'),
    sitio: primero('sitio'),
    fecha: primero('fecha'),
    hora: primero('hora'),
    fechaLimite: primero('fechaLimite'),
    horaLimite: primero('horaLimite'),
    duracionMin: primero('duracionMin'),
    cantidad: primero('cantidad'),
    elementos: primero('elementos'),
    complejidad: primero('complejidad'),
    prioridad: grupo.some((x) => x.prioridad === 'Alta') ? 'Alta' : guia.prioridad,
    responsable: a.responsable,
    deQuienEscribe: a.deQuienEscribe,
    encargo: a.encargo,
  }));
}

/** «Cada uno instala 4 cámaras»: la cantidad ya es por persona y no se divide. */
export function esPorPersona(pedido: string): boolean {
  // «Foto de cada una» habla de las cámaras, no de las personas.
  return /(?<!\b(?:de|en) )\bcada (?:uno|quien|cual|tecnico|persona)\b|(?<!\b(?:de|en|a) )\bcada una\b|\b(por persona|(4|\d+|una?) y (4|\d+|una?) cada)\b/.test(normalizar(pedido));
}

/**
 * El pedazo del pedido que habla de este grupo: desde que se nombra a alguien suyo hasta que se nombra a alguien de otro
 * grupo. «Héctor tira 60 metros de tubería y Nadia configura el NVR»: los 60 metros son de Héctor.
 */
export function tramoDelGrupo(mensaje: string, grupo: readonly AccionPlan[], otros: readonly AccionPlan[], personas: readonly PersonaAsignable[]): string | null {
  if (!otros.length) return mensaje;
  const t = numerosADigitos(mensaje);
  const donde = (a: AccionPlan): number[] => {
    const nombre = buscar(a.responsable, [...personas], (p) => p.nombre, 1, { aproximado: true }).elegido?.nombre ?? a.responsable ?? '';
    const palabras = palabrasUtiles(nombre).filter((w) => w.length >= 3);
    const hits: number[] = [];
    if (a.deQuienEscribe) hits.push(...dondeEnPrimeraPersona(t));
    for (const w of palabras) for (const m of t.matchAll(new RegExp(`\\b${w}\\b`, 'g'))) hits.push(m.index!);
    return hits;
  };
  const suyos = grupo.flatMap(donde);
  if (!suyos.length) return null;
  const ajenos = otros.flatMap(donde).sort((a, b) => a - b);
  const desde = Math.min(...suyos);
  const hasta = ajenos.find((x) => x > Math.max(desde, ...suyos.filter((s) => !ajenos.some((y) => y > desde && y < s)))) ?? t.length;
  return t.slice(desde, hasta);
}
