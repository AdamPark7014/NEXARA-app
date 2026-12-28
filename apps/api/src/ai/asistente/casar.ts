/**
 * «Que se case»: cada actividad con su cliente, su proyecto y un solo tipo (Adam, 27-12-2026: «primero que busque el
 * cliente… ¿es este?… luego el proyecto: ¿uno nuevo o uno que ya está?… un solo tipo»). Reglas puras de «Asignar con IA»;
 * qué tipos hay en cada área lo dice `activities/tipos-actividad.ts` y a qué sección pertenece cada cliente,
 * `activities/seccion-del-cliente.ts`.
 */
import { llevaTrabajoEnSitio } from '../../activities/suministro.js';
import { esPropia } from '../../ventas/clientes-parecidos.js';
import { llano } from './cantidades-dichas.js';
import { palabrasUtiles, parecido } from './nombres.js';

/** Palabras que cualquiera se salta al nombrar a un cliente: no hace falta confirmarlas. */
const DE_RELLENO = new Set(['grupo', 'gobierno', 'corporativo', 'comercializadora', 'empresa', 'cliente', 'sa', 'cv', 'sapi', 'srl', 'rl', 'sc', 'ac']);

/** Dicen qué clase de lugar es, no cuál: con esto solo no se sabe de quién hablan. */
const CLASE_DE_LUGAR =
  /^(guarderias?|kinder|jardin|estancia|bibliotecas?|gimnasios?|iglesia|parroquia|condominios?|fraccionamiento|residencial|edificios?|torre|parque|museo|notaria|laboratorios?|taller|fabrica|planta|gasolineras?|despacho|consultorios?|veterinaria|super|mercado|almacen|nave|casa|local|naves|municipio|ayuntamiento|secretaria|camara)$/;

/** «guardería» por «Guardería Tlaxcala»: dijeron el giro y falta lo que distingue a ese cliente de otro. */
export function dichoAMedias(dicho: string | null | undefined, nombre: string): boolean {
  const dichas = palabrasUtiles(dicho ?? '');
  if (!dichas.length || dichas.some((w) => esPropia(w) && !CLASE_DE_LUGAR.test(w))) return false;
  return palabrasUtiles(nombre).some((n) => !DE_RELLENO.has(n) && !dichas.some((w) => parecido(w, n) > 0));
}

/** ¿Alguien ya escribió el nombre completo del cliente? Tocar la opción lo escribe. */
export function nombreCompletoDicho(textos: readonly string[], nombre: string): boolean {
  const suyas = palabrasUtiles(nombre);
  return suyas.length > 0 && textos.some((t) => {
    const dichas = new Set(palabrasUtiles(t));
    return suyas.every((w) => dichas.has(w));
  });
}

export const ES_CLIENTE_NUEVO = 'Es un cliente nuevo';
export const ES_OTRO_CLIENTE = 'Es otro cliente';
export const ES_PROYECTO_NUEVO = 'Es un proyecto nuevo';
export const ES_INTERNO = 'Es interno, de la oficina';
export const ES_DE_PROYECTO = 'Es de proyecto';
export const ES_DE_SERVICIO = 'Es de servicio';

const dijeron = (re: RegExp) => (respuestas: readonly string[]) => respuestas.some((r) => re.test(llano(r)));
export const dijeronClienteNuevo = dijeron(/\b(es|cliente) (un )?(cliente )?nuevo\b/);
export const dijeronOtroCliente = dijeron(/\bes otro( cliente)?\b/);
export const dijeronProyectoNuevo = dijeron(/\bproyecto nuevo\b|\bnuevo proyecto\b/);
export const dijeronInterno = dijeron(/\bes (algo )?intern[oa]\b/);

/** «El proyecto nuevo se llama …»: lo contestan las apps que no traen el campo del nombre. */
export function nombreDeProyectoDicho(textos: readonly string[]): string | null {
  for (const t of [...textos].reverse()) {
    const m = /^El proyecto nuevo se llama (.{3,200})$/m.exec(t.trim());
    if (m) return m[1]!.trim();
  }
  return null;
}

/**
 * Contabilidad de Nexara aunque nombre a un cliente (Adam, 27-12-2026): facturas, impuestos, nómina o IMSS van en
 * Operativo administrativo, sin cliente.
 */
export function esContabilidad(titulo: string): boolean {
  const t = llano(titulo);
  if (llevaTrabajoEnSitio(titulo) || /\b(impresoras?|equipos?|sistema|computadoras?|software)\b/.test(t)) return false;
  return /\b((pre)?facturas?|facturacion|facturar|impuestos?|declaracion(es)?|nominas?|imss|infonavit|isn|papel(es)? de trabajo|estados? de cuenta|ingresos y egresos|aguinaldos?)\b/.test(t);
}

/** Una licitación es de Comercial; si se gana, se le abre su proyecto. */
export const esLicitacion = (titulo: string): boolean => /\blicitacion(es)?\b/.test(llano(titulo));

/** Cámaras, nodos, planos u obra sin decir de quién: así caían en Operativo unas 50 al mes. */
export function pareceDeCliente(titulo: string): boolean {
  const t = llano(titulo);
  if (/\b(oficinas?|nexara|almacen|nuestr[oa]s?|pizarr\w+|herramientas?|curso|capacita\w*)\b/.test(t)) return false;
  return /\b(camaras?|cctv|nvrs?|dvrs?|grabador(es)?|nodos?|racks?|site|planos?|levantamientos?|switch(es)?|canaliz\w+|cablead\w*|cablear|tuberias?|obra|control de acceso|biometricos?)\b/.test(t);
}

/** «Traslado a oficina», «regreso a Puebla»: vienen de una obra y se carga a ese proyecto. */
export function esRegreso(titulo: string): boolean {
  const t = llano(titulo);
  return /\bregres(o|ar)\b/.test(t) || /\btraslad\w+ (a|hacia) (la |las )?oficinas?\b/.test(t);
}
