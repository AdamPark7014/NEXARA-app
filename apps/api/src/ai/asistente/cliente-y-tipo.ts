/**
 * El tipo de actividad sale del cliente registrado y de lo que se va a hacer (Adam, 21-12-2026: «en cuanto hablemos de
 * algún tipo de cliente que tengamos, ya debe de detectar qué tipo de cliente es y con base a eso dar el tipo de
 * actividad»). Antes lo elegía la IA entre tarea, proyecto y servicio sin saber de qué tipo es el cliente, y luego se
 * cambiaba persona por persona según una lista de correos.
 *
 * Aquí la IA ya no decide el tipo cuando el cliente está registrado. Puro, con pruebas.
 */
import { NOMBRE_AREA, tipoEnArea, tipoPorClave, trabajoDe, type AreaClave, type TipoActividad as TipoCatalogo, type Trabajo } from '../../activities/tipos-actividad.js';
import { llevaTrabajoEnSitio } from '../../activities/suministro.js';
import { SISTEMAS } from '../../activities/sistemas-actividad.js';
import { llano, type ModoTrabajo } from './cantidades-dichas.js';
import { SUBTIPOS_TAREA, type TipoActividad } from './tipos-actividad.js';

/** Tipo del cliente en el padrón: PROYECTO, CORPORATIVO (Servicios) o COMERCIAL. Puede tener varios. */
export type SectorCliente = 'PROYECTO' | 'CORPORATIVO' | 'COMERCIAL';

/** Lo que el título dice sin lugar a duda; el orden importa. */
const POR_TITULO: Array<[RegExp, Trabajo | 'emergencia' | 'junta']> = [
  [/\b(junta|reunion|videollamada)\b/, 'junta'],
  [/\binventario\b.*\bmantenimiento\b|\bmantenimiento\b.*\binventario\b/, 'preventivo'],
  [/^mud(ar|anza)\b|\bmudanza\b/, 'traslado'],
  [/^traslad|\btraslado (de|a|hacia)\b/, 'traslado'],
  [/^(llamar|llamada|marcar|escribir|hablar|dar seguimiento|seguimiento)\b/, 'seguimiento'],
  [/^(cotiz|presupuest)|\bcotizacion(es)?\b|\bcotizar\b/, 'cotizacion'],
  [/^document|\b(reporte|informe|memoria fotografica|minuta|bitacora)\b/, 'documentacion'],
  [/^levant|\blevantamiento\b/, 'levantamiento'],
  [/\bplanos?\b|\bautocad\b|\bdwg\b|\bmemoria tecnica\b|^dibuj/, 'planos'],
  [/^supervis|\bavance de (la )?obra\b/, 'supervision'],
  [/^capacit|\bcapacitacion\b/, 'capacitacion'],
  [/\bacta de entrega\b|^cerrar\b|^cierre\b/, 'cierre'],
  [/^(retir|desmont|desinstal|reubic)/, 'retiro'],
  [/\bpuesta en marcha\b|^(prob|prueb)|^hacer (las )?pruebas\b/, 'pruebas'],
  [/\b(se cayo|caid[ao]|emergencia)\b/, 'emergencia'],
  [/^(configur|program|actualiz)/, 'soporte'],
  [/^(cable|tir|tend|met|pas|canaliz|ponch|remat|peinar)\w*\b.*\b(cable|cableado|tuberias?|canaletas?|charolas?|fibra|nodos?|puntos? de red|ductos?|m)\b|^cable|^canaliz/, 'cableado'],
  [/^(instal|mont|poner|coloc|dej|pint|reemplaz|adecu)/, 'instalacion'],
  [/\b(mantenimiento|preventivo|limpieza de (equipos|camaras))\b/, 'preventivo'],
  [/^(repar|cambi|sustitu|revis|chec|diagn|arregl|atend|corregir|ver por que)|\b(falla|dana\w*|borros\w*|no (graba|graban|funciona|funcionan|abre|prende|enciende|jala|sirve))\b/, 'correctivo'],
];

export type TrabajoLeido = Trabajo | 'emergencia' | 'junta';

/** Qué se va a hacer: lo que dice el título y, si no se sabe, el subtipo que leyó la IA. */
export function trabajoLeido(a: { titulo: string; subtipo?: string | null; tipo?: string | null }): TrabajoLeido {
  const titulo = llano(a.titulo).trim();
  const porTitulo = POR_TITULO.find(([re]) => re.test(titulo))?.[1];
  if (porTitulo) return porTitulo === 'correctivo' && a.subtipo === 'EMERGENCIA' ? 'emergencia' : porTitulo;
  const s = a.subtipo ?? '';
  if (s === 'Junta') return 'junta';
  if (s === 'EMERGENCIA') return 'emergencia';
  if (s === 'PREVENTIVO') return 'preventivo';
  if (s === 'CORRECTIVO') return 'correctivo';
  if (s === 'INSTALACION') return 'instalacion';
  return trabajoDe({ coreKind: a.tipo ?? null, ticketTypeCustom: s || null, titulo: a.titulo }) ?? 'instalacion';
}

/** ¿Con qué tarifas se cuenta lo que nombran? null: no se cuenta por piezas (un reporte, un levantamiento). */
export function modoDe(trabajo: TrabajoLeido, titulo: string): ModoTrabajo | null {
  if (trabajo === 'instalacion' || trabajo === 'cableado' || trabajo === 'retiro') return 'instalacion';
  if (trabajo === 'preventivo') return 'mantenimiento';
  if (trabajo === 'soporte' || trabajo === 'pruebas') return 'configuracion';
  // Cambiar una cámara dañada es montar otra.
  if (trabajo === 'correctivo' && /^(cambi|reemplaz|sustitu)/.test(llano(titulo))) return 'instalacion';
  return null;
}

/** Levantar, dibujar, cablear o instalar: solo existe en Proyectos. El título lo dice; «instalación» de respaldo no cuenta. */
export function esDeObra(trabajo: TrabajoLeido, titulo: string): boolean {
  if (trabajo === 'levantamiento' || trabajo === 'planos' || trabajo === 'supervision' || trabajo === 'cableado') return true;
  return trabajo === 'instalacion' && llevaTrabajoEnSitio(titulo);
}

/** ¿Dijeron de qué lado va? «es de servicio», «el ticket», «del proyecto». Lo último que dijeron manda. */
export function ladoDicho(texto: string): 'proyectos' | 'servicios' | null {
  const dichos = [...llano(texto).matchAll(/\b(poliza|tickets?|orden de servicio|(?:es|va|son) (?:un |de |en |por )?servicios?|de servicios?)\b|\b((?:es|va|son|del|de su|al|el|en) (?:un |de |en |su |el )?proyectos?)\b/g)];
  const ultimo = dichos[dichos.length - 1];
  return !ultimo ? null : ultimo[1] ? 'servicios' : 'proyectos';
}

/**
 * El área en la que vive el trabajo según el tipo del cliente. Un cliente que es de proyecto y de servicio se decide
 * por lo que se hace: mantener o reparar es servicio, instalar es de su proyecto. null: el cliente no tiene tipo.
 */
export function areaDelCliente(
  sectores: readonly string[] | null | undefined,
  x: { trabajo: TrabajoLeido; tieneProyecto: boolean; texto: string; titulo?: string; tipoIa?: string | null },
): AreaClave | null {
  const s = new Set(sectores ?? []);
  const proyecto = s.has('PROYECTO');
  const servicio = s.has('CORPORATIVO');
  if (!s.size) return x.tieneProyecto ? 'proyectos' : null;
  // Una llamada es una llamada, si el cliente también es comercial; pero el seguimiento de un proyecto se queda en su proyecto.
  if (x.trabajo === 'seguimiento' && s.has('COMERCIAL') && !(proyecto && x.tieneProyecto)) return 'comercial';
  // Con proyecto y servicio a la vez lo aclara la persona; mientras, Proyectos (Adam, 27-12-2026: «siempre se debe de
  // aclarar… casi siempre mándalos a proyectos»). El de un cliente que solo es de proyecto se queda ahí, aunque sea una falla.
  if (proyecto && servicio) return ladoDicho(x.texto) ?? 'proyectos';
  if (proyecto) return 'proyectos';
  // Un levantamiento, un plano o una obra no son de Servicios: ya hay mano de obra, es un proyecto.
  if (servicio) return ladoDicho(x.texto) ?? (esDeObra(x.trabajo, x.titulo ?? '') ? 'proyectos' : 'servicios');
  if (x.tieneProyecto && x.trabajo !== 'cotizacion') return 'proyectos';
  return 'comercial';
}

const SUBTIPO_DE: Partial<Record<TrabajoLeido, (typeof SUBTIPOS_TAREA)[number]>> = {
  levantamiento: 'Levantamiento', planos: 'Diseño, CAD y memoria técnica', instalacion: 'Instalación', cableado: 'Cableado y canalización',
  retiro: 'Instalación', pruebas: 'Configuración y soporte remoto', soporte: 'Configuración y soporte remoto', preventivo: 'Mantenimiento preventivo',
  correctivo: 'Correctivo y diagnóstico', emergencia: 'Correctivo y diagnóstico', preparacion: 'Preparación de equipo', almacen: 'Recolección',
  entrega: 'Entrega', traslado: 'Entrega', documentacion: 'Reporte / documentación', oficina: 'Reporte / documentación', cotizacion: 'Reporte / documentación',
  compra: 'Compra de material', tramite: 'Trámite', capacitacion: 'Capacitación', cierre: 'Entrega', supervision: 'Reporte / documentación',
  seguimiento: 'Reporte / documentación', visita: 'Levantamiento',
};
/** Trabajos en los que el subtipo que leyó la IA es más fino que el nuestro (Recolección, Entrega, Trámite…). */
const FINO = new Set<TrabajoLeido>(['preparacion', 'almacen', 'entrega', 'compra', 'tramite', 'oficina', 'seguimiento']);

export type TipoResuelto = {
  /** `coreKind`: el que todos los del mismo trabajo pueden recibir. */
  tipo: TipoActividad;
  subtipo: string | null;
  ticketType: string;
  ticketTypeCustom: string | undefined;
  tipoClave: string;
  catalogo: TipoCatalogo;
  /** «Proyectos · Instalación». */
  etiqueta: string;
  trabajo: TrabajoLeido;
};

/** El tipo que se propone para un cliente registrado; null si no se sabe de qué tipo es (queda lo que leyó la IA). */
export function tipoPorCliente(x: {
  sectores: readonly string[] | null | undefined;
  tieneProyecto: boolean;
  titulo: string;
  tipoIa: TipoActividad;
  subtipoIa: string | null;
  texto: string;
  /** Lo que pueden recibir TODOS los que hacen este mismo trabajo; sin dato, cualquiera. */
  recibe?: readonly TipoActividad[] | null;
}): TipoResuelto | null {
  const trabajo = trabajoLeido({ titulo: x.titulo, subtipo: x.subtipoIa, tipo: x.tipoIa });
  if (x.subtipoIa === 'Evento o guardia') return null;
  const area: AreaClave | null = areaDelCliente(x.sectores, { trabajo, tieneProyecto: x.tieneProyecto, texto: x.texto, titulo: x.titulo, tipoIa: x.tipoIa });
  if (!area) return null;
  // La junta con un cliente va en lo suyo (Adam, 27-12-2026); en Comercial es la llamada de seguimiento.
  const junta = trabajo === 'junta';
  const base: Trabajo = trabajo === 'emergencia' ? 'correctivo' : trabajo === 'junta' ? 'seguimiento' : trabajo;
  const catalogo = junta && (area === 'proyectos' || area === 'servicios') ? tipoPorClave(`${area}.junta`)! : trabajo === 'emergencia' && area === 'servicios' ? tipoEnArea('servicios', 'correctivo') : tipoEnArea(area, base);
  const clave = trabajo === 'preventivo' && area === 'servicios' && /\binventario\b/.test(llano(x.titulo)) ? 'servicios.inventario' : trabajo === 'emergencia' && area === 'servicios' ? 'servicios.emergencia' : catalogo.clave;
  const puede = (t: TipoActividad) => !x.recibe || x.recibe.includes(t);
  const orden: TipoActividad[] =
    catalogo.coreKind === 'obra' || catalogo.coreKind === 'proyecto'
      ? [...(/\bobra\b/.test(llano(x.texto)) && catalogo.coreKind === 'obra' ? (['obra'] as const) : []), 'proyecto', 'obra', 'tarea']
      : catalogo.coreKind === 'servicio'
        ? ['servicio', 'tarea']
        : catalogo.coreKind === 'comercial'
          ? ['comercial', 'administrativa', 'tarea']
          : ['tarea'];
  const tipo = orden.find(puede) ?? 'tarea';
  const subIa = (SUBTIPOS_TAREA as readonly string[]).includes(x.subtipoIa ?? '') ? x.subtipoIa : null;
  const subtipo = junta ? 'Junta' : FINO.has(trabajo) && subIa ? subIa : (SUBTIPO_DE[trabajo] ?? subIa);
  const nombre = trabajo === 'emergencia' && area === 'servicios' ? 'Emergencia' : area === 'servicios' && (trabajo === 'instalacion' || trabajo === 'cableado') ? 'Instalación' : catalogo.nombre;
  const montaje = trabajo === 'instalacion' || trabajo === 'cableado' || trabajo === 'pruebas' || trabajo === 'retiro';
  const [ticketType, ticketTypeCustom]: [string, string | undefined] =
    tipo === 'servicio'
      ? [trabajo === 'preventivo' ? 'PREVENTIVO' : trabajo === 'emergencia' ? 'EMERGENCIA' : trabajo === 'instalacion' || trabajo === 'cableado' ? 'INSTALACION' : 'CORRECTIVO', undefined]
      : tipo === 'obra'
        ? ['INSTALACION', undefined]
        : tipo === 'proyecto'
          ? montaje
            ? ['INSTALACION', undefined]
            : ['OTRO', catalogo.ticketTypeCustom ?? undefined]
          : tipo === 'comercial'
            ? ['OTRO', 'COMERCIAL']
            : tipo === 'administrativa'
              ? ['OTRO', 'ADMINISTRATIVA']
              : ['OTRO', trabajo === 'traslado' ? 'Otro: Traslado' : (subtipo ?? 'Otro')];
  return {
    tipo,
    subtipo: tipo === 'servicio' ? ticketType : subtipo,
    ticketType,
    ticketTypeCustom,
    tipoClave: clave,
    catalogo,
    etiqueta: `${NOMBRE_AREA[area]} · ${nombre}`,
    trabajo,
  };
}

const SISTEMA_POR_PALABRA: Array<[RegExp, (typeof SISTEMAS)[number]]> = [
  [/\b(camaras?|cctv|videovigilancia|nvrs?|dvrs?|grabador(es)?)\b/, 'Cámaras (CCTV)'],
  [/\b(control(es)? de acceso|lector(a|as|es)?|torniquetes?|biometricos?|checador(es)?|chapas?|electroiman(es)?|botones? de salida)\b/, 'Control de acceso'],
  [/\b(alarmas?|intrusion|paneles? de alarma)\b/, 'Alarma e intrusión'],
  [/\b(incendio|sensor(es)? de humo)\b/, 'Detección de incendio'],
  [/\b(videoporteros?|interfon(es)?)\b/, 'Videoportero e interfon'],
  [/\b(bocinas?|voceo|audio|amplificador(es)?)\b/, 'Audio y voceo'],
  [/\b(ups|no ?breaks?|planta de (luz|emergencia))\b/, 'Energía y UPS'],
  [/\b(nodos?|puntos? (nuevos? )?de red|red|redes|cableado|switch(es)?|access points?|aps?|racks?|fibra)\b/, 'Red y cableado'],
];

/** «Cámaras (CCTV)», «Control de acceso»…: el sistema del que habla el trabajo; null si no lo dice. */
export function sistemaLeido(...textos: Array<string | null | undefined>): string | null {
  for (const t of textos) {
    const n = llano(t);
    const hit = n && SISTEMA_POR_PALABRA.find(([re]) => re.test(n));
    if (hit) return hit[1];
  }
  return null;
}

const ROL_DE_CAMPO = new Set(['ing_campo', 'coord_operaciones', 'arquitecto', 'dir_operaciones']);
const ROL_DE_SOPORTE = new Set(['ing_soporte', 'enc_soporte']);

/**
 * Lo que recibe alguien técnico que nadie agregó a la lista por correo: sin esto, a un técnico nuevo solo se le podía
 * dar «Tarea», y la misma instalación salía distinta para él y para su compañero. La lista, cuando existe, manda.
 */
export function tiposDeTecnico(roleKey: string | null | undefined, puesto: string | null | undefined): TipoActividad[] {
  const rol = (roleKey ?? '').trim();
  const p = llano(puesto);
  if (ROL_DE_CAMPO.has(rol)) return ['proyecto', 'obra', 'servicio'];
  if (ROL_DE_SOPORTE.has(rol)) return ['proyecto', 'servicio'];
  return !rol && /\b(tecnic[oa]|instalador(a)?|ingenier[oa]|soporte|campo|cuadrilla|electricista)\b/.test(p) ? ['proyecto', 'obra', 'servicio'] : [];
}
