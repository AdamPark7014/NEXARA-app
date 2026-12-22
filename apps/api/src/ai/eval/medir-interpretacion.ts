/**
 * Cómo se califica el estudio de `casos-interpretacion.ts`. Puro: sin IA, sin base y sin red.
 * Un pedido pasa solo si TODO lo que se espera se cumple; además se cuenta punto por punto para ver qué falla.
 */
import { tipoParaGuardar } from '../../activities/tipos-actividad.js';
import { construirPropuestas, jornadaNetaDe, planDeSalida, preguntasDe, type AccionIA, type AccionPlan, type CatalogosNexara, type PropuestaActividad } from '../asistente/asistente-actividades.js';
import { tiposDeTecnico } from '../asistente/cliente-y-tipo.js';
import { AHORA_INTERPRETACION, CATALOGO_INTERPRETACION, EQUIPO, type CasoInterpretacion, type ClavePregunta } from './casos-interpretacion.js';

export type Revision = { punto: string; bien: boolean; detalle: string };
export type ResultadoMedido = {
  propuestas: PropuestaActividad[];
  preguntas: Array<{ clave: ClavePregunta; obligatoria: boolean }>;
};

/** Cómo se ensucia la lectura escrita a mano, para ver si el código la sostiene cuando el modelo se equivoca. */
export const LECTURAS = ['correcta', 'tipo tarea', 'tipo cruzado', 'sin cantidades', 'sin tiempo', 'distinta por persona'] as const;
export type VarianteLectura = (typeof LECTURAS)[number];

const TAREA_DE: Record<string, AccionIA['sub']> = {
  PREVENTIVO: 'Mantenimiento preventivo', CORRECTIVO: 'Correctivo y diagnóstico', EMERGENCIA: 'Correctivo y diagnóstico', INSTALACION: 'Instalación',
};

function ensuciar(a: AccionIA, variante: VarianteLectura): AccionIA {
  const tecnico = a.tipo === 'proyecto' || a.tipo === 'obra' || a.tipo === 'servicio';
  if (variante === 'tipo tarea' && tecnico) {
    return { ...a, tipo: 'tarea', sub: a.tipo === 'servicio' ? TAREA_DE[a.sub ?? ''] ?? 'Correctivo y diagnóstico' : /^(instal|poner|montar|dejar)/i.test(a.titulo) ? 'Instalación' : /^(config)/i.test(a.titulo) ? 'Configuración y soporte remoto' : null };
  }
  if (variante === 'tipo cruzado' && tecnico) return a.tipo === 'servicio' ? { ...a, tipo: 'proyecto', sub: null } : { ...a, tipo: 'servicio', sub: 'INSTALACION' };
  if (variante === 'sin cantidades') return { ...a, cant: null, elem: null };
  if (variante === 'sin tiempo') return { ...a, min: null };
  return a;
}

export function lecturaDe(caso: CasoInterpretacion, variante: VarianteLectura): AccionIA[] {
  return caso.lectura.flatMap((l): AccionIA[] => {
    const { quien, ...resto } = l;
    // El modelo manda una acción con todas las personas; solo la lectura «distinta por persona» las separa y las cambia.
    if (variante !== 'distinta por persona') return [ensuciar({ ...resto, quien: quien.length ? quien : null }, variante)];
    return (quien.length ? quien : [null]).map((p, i): AccionIA => {
      const a: AccionIA = { ...resto, quien: p };
      if (i === 0) return a;
      const tecnico = a.tipo === 'proyecto' || a.tipo === 'obra' || a.tipo === 'servicio';
      return { ...a, tipo: tecnico ? (a.tipo === 'servicio' ? 'tarea' : 'servicio') : a.tipo, sub: tecnico ? (a.tipo === 'servicio' ? TAREA_DE[a.sub ?? ''] ?? null : 'INSTALACION') : a.sub, titulo: `${a.titulo} (apoyo)`, detalle: null, cant: null, elem: null, min: null };
    });
  });
}

const diaDe = (iso: unknown) => (typeof iso === 'string' ? new Date(new Date(iso).getTime() - 6 * 3_600_000).toISOString().slice(0, 10) : null);
const horaDe = (iso: unknown) => (typeof iso === 'string' ? new Date(new Date(iso).getTime() - 6 * 3_600_000).toISOString().slice(11, 16) : null);

/** El tipo con el que quedaría guardada: la misma cuenta del alta. */
export function claveGuardada(p: PropuestaActividad, catalogo: CatalogosNexara): string {
  const x = p.payload as Record<string, any>;
  const cliente = (catalogo.clientes as Array<{ id: number; sectores?: readonly string[] }>).find((c) => c.id === x.clientId);
  return tipoParaGuardar({
    tipoClave: x.tipoClave, coreKind: x.coreKind, ticketType: x.ticketType, ticketTypeCustom: x.ticketTypeCustom, titulo: x.titulo,
    projectId: x.projectId ?? null, clientId: String(x.tipoClave ?? '').startsWith('comercial.') ? null : x.clientId ?? null,
    clienteDeServicio: cliente ? Boolean(cliente.sectores?.includes('CORPORATIVO')) : null,
    clienteFinalId: x.clienteFinalId ?? p.clienteComercial?.id ?? null,
  }).clave;
}

/** Lo que quedó documentado entre todas las propuestas, sin contar dos veces la misma pieza. */
export function cantidadesDe(todas: PropuestaActividad[]): Record<string, number> {
  // Trabajos distintos se suman («6 cámaras» de uno y «5» de otro); lo repartido de un mismo trabajo, no.
  const grupos = new Map<string, PropuestaActividad[]>();
  for (const p of todas) {
    const k = p.titulo.replace(/ · día \d+ de \d+$/, '');
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }
  const total: Record<string, number> = {};
  for (const g of grupos.values()) for (const [k, n] of Object.entries(cantidadesDelTrabajo(g))) total[k] = (total[k] ?? 0) + n;
  return total;
}

function cantidadesDelTrabajo(propuestas: PropuestaActividad[]): Record<string, number> {
  const piezas = new Map<string, Set<string>>();
  const sumas = new Map<string, Set<string>>();
  const agregar = (m: Map<string, Set<string>>, k: string, v: string) => m.set(k, (m.get(k) ?? new Set()).add(v));
  for (const p of propuestas) {
    for (const c of p.camposEvidencia) {
      const tramo = /^(.+?) · tramo \d+ \((\d+) a (\d+) m\)$/.exec(c.nombre);
      const enMetros = /^(.+?) \((?:(\d+) a )?(\d+) m[,)]/.exec(c.nombre);
      const varios = /^(.+?)s? \((?:del )?(?:(\d+) al )?(\d+)\)$/.exec(c.nombre);
      const uno = /^(.+?) (\d+)$/.exec(c.nombre);
      if (tramo) for (let m = Number(tramo[2]); m < Number(tramo[3]); m++) agregar(piezas, tramo[1]!, String(m));
      else if (enMetros) for (let m = Number(enMetros[2] ?? 0); m < Number(enMetros[3]); m++) agregar(piezas, enMetros[1]!, String(m));
      else if (varios) for (let i = Number(varios[2] ?? 1); i <= Number(varios[3]); i++) agregar(piezas, varios[1]!, String(i));
      else if (uno) agregar(piezas, uno[1]!, uno[2]!);
      else agregar(sumas, c.nombre, '1');
    }
  }
  const salida: Record<string, number> = {};
  // Una configuración se documenta con capturas: las cantidades van escritas en las indicaciones.
  for (const m of (/Equipos: (.+)\./.exec(propuestas[0]?.indicaciones ?? '')?.[1] ?? '').matchAll(/([\p{L} ]+?)(?:es|s)? \((\d+)\)/gu)) salida[m[1]!.replace(/^ ?y /, '').trim()] = Number(m[2]);
  for (const [k, v] of sumas) salida[k] = v.size;
  for (const [k, v] of piezas) salida[k] = v.size;
  return salida;
}

export function calificar(caso: CasoInterpretacion, r: ResultadoMedido, catalogo: CatalogosNexara, topeDe: (personaId: number | null) => number): Revision[] {
  const out: Revision[] = [];
  const ver = (punto: string, bien: boolean, detalle: string) => out.push({ punto, bien, detalle });
  const libres = [...r.propuestas];
  if (caso.esperado.length) ver('una por persona', libres.length === caso.esperado.length, `${libres.length} de ${caso.esperado.length}`);
  const suyas: PropuestaActividad[] = [];
  for (const x of caso.esperado) {
    const candidatas = libres.filter((p) => p.responsable?.id === x.persona);
    const p = candidatas.find((c) => !x.dia || diaDe(c.payload.fechaInicio) === x.dia) ?? candidatas[0];
    if (!p) {
      ver('una por persona', false, `falta la persona ${x.persona}`);
      continue;
    }
    libres.splice(libres.indexOf(p), 1);
    suyas.push(p);
    const clave = claveGuardada(p, catalogo);
    if (x.clave) ver('tipo según el cliente', ([] as string[]).concat(x.clave).includes(clave), `${clave}`);
    if (x.cliente !== undefined) ver('cliente', (p.cliente?.id ?? null) === x.cliente, String(p.cliente?.nombre ?? null));
    if (x.proyecto !== undefined) ver('proyecto', (p.proyecto?.id ?? null) === x.proyecto, String(p.proyecto?.nombre ?? null));
    if (x.sucursal !== undefined) ver('sucursal', (p.sucursal?.id ?? null) === x.sucursal, String(p.sucursal?.nombre ?? null));
    if (x.dia) ver('día y hora', diaDe(p.payload.fechaInicio) === x.dia, String(diaDe(p.payload.fechaInicio)));
    if (x.hora) ver('día y hora', horaDe(p.payload.fechaInicio) === x.hora, String(horaDe(p.payload.fechaInicio)));
    const min = Number(p.payload.tiempoEstimadoMin);
    if (x.min !== undefined) ver('tiempo', Array.isArray(x.min) ? min >= x.min[0] && min <= x.min[1] : min === x.min, `${min} min`);
    ver('se puede crear', min <= topeDe(p.responsable?.id ?? null), `${min} min`);
  }
  if (caso.igual && suyas.length > 1) {
    const huella = (p: PropuestaActividad) => [p.payload.coreKind, claveGuardada(p, catalogo), p.titulo, p.payload.tiempoEstimadoMin].join(' | ');
    ver('misma actividad para el mismo trabajo', new Set(suyas.map(huella)).size === 1, suyas.map(huella).join('  ≠  '));
  }
  if (caso.cantidades) {
    const hay = cantidadesDe(r.propuestas);
    for (const [k, n] of Object.entries(caso.cantidades)) ver('cantidades completas', hay[k] === n, `${k}: ${hay[k] ?? 0} de ${n}`);
  }
  if (caso.pregunta) {
    for (const k of caso.pregunta) ver('pregunta lo que falta', r.preguntas.some((q) => q.clave === k), `esperaba «${k}», hizo: ${r.preguntas.map((q) => q.clave).join(', ') || 'ninguna'}`);
    const demas = r.preguntas.filter((q) => q.obligatoria && !caso.pregunta!.includes(q.clave));
    ver('no pregunta de más', demas.length === 0, demas.map((q) => q.clave).join(', ') || 'nada de más');
  }
  return out;
}

export type Resumen = {
  pedidos: number; pasan: number;
  puntos: Record<string, { bien: number; total: number }>;
  grupos: Record<string, { pasan: number; total: number }>;
  fallas: Array<{ id: string; lectura: string; punto: string; detalle: string }>;
};

export function medir(casos: CasoInterpretacion[], variantes: readonly VarianteLectura[], motor: (caso: CasoInterpretacion, acciones: AccionIA[]) => ResultadoMedido, catalogo: CatalogosNexara, topeDe: (id: number | null) => number): Resumen {
  const r: Resumen = { pedidos: 0, pasan: 0, puntos: {}, grupos: {}, fallas: [] };
  for (const v of variantes) for (const c of casos) {
    const revisiones = calificar(c, motor(c, lecturaDe(c, v)), catalogo, topeDe);
    const pasa = revisiones.every((x) => x.bien);
    r.pedidos += 1;
    if (pasa) r.pasan += 1;
    const g = (r.grupos[c.grupo] ??= { pasan: 0, total: 0 });
    g.total += 1;
    if (pasa) g.pasan += 1;
    for (const x of revisiones) {
      const p = (r.puntos[x.punto] ??= { bien: 0, total: 0 });
      p.total += 1;
      if (x.bien) p.bien += 1;
      else r.fallas.push({ id: c.id, lectura: v, punto: x.punto, detalle: x.detalle });
    }
  }
  return r;
}

/** Con lo que recibe cada quien según el servicio (`recibeEnAsistente`): la lista y, si no está en ella, su puesto. */
export function catalogoConRecibe(): CatalogosNexara {
  return {
    ...CATALOGO_INTERPRETACION,
    personas: CATALOGO_INTERPRETACION.personas.map((p) => {
      const lista = p.recibe ?? [];
      return { ...p, recibe: lista.some((t) => t === 'proyecto' || t === 'comercial') ? lista : [...new Set([...lista, ...tiposDeTecnico(p.roleKey, p.puesto)])] };
    }),
  };
}

export const topeDe = (id: number | null) => jornadaNetaDe(EQUIPO.find((p) => p.id === id));

/** Lo que hace el asistente con una lectura: las propuestas y las preguntas. */
export function interpretar(caso: CasoInterpretacion, acciones: AccionPlan[]): ResultadoMedido {
  const propuestas = construirPropuestas(acciones, catalogoConRecibe(), {
    creadoPorId: 99, ahora: AHORA_INTERPRETACION, instruccion: caso.mensajes.join('. '), mensajes: caso.mensajes,
  });
  return { propuestas, preguntas: preguntasDe(propuestas) };
}

export const interpretarLectura = (caso: CasoInterpretacion, acciones: AccionIA[]) => interpretar(caso, planDeSalida({ acciones, aclaracion: null }).acciones);
