/**
 * Comercial es solo suministro (Adam, 24-12-2026: «comercial es suministro solo, cuida que no sea proyecto o algo así»):
 * vender y entregar equipo, consumibles o licencias. Si se instala, se cablea o se levanta un sitio, es de Proyectos.
 *
 * Aquí solo decide lo que el título dice con todas sus letras. Lo que no se sabe («Cotización CCTV») lo pregunta
 * «Asignar con IA» y lo recuerda el formulario. Puro.
 */
const llano = (t: string | null | undefined) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Dice que no se instala, o habla del material con el que otros instalan. */
const SOLO_VENTA =
  /\b(sin|no (incluye|lleva)) (la )?(instalacion|mano de obra)\b|\bsolo (el )?suministro\b|\b(material(es)?|herramientas?|kits?|accesorios) (para|de) (la )?(instalacion|instalar|obra|canalizacion)\b/;
const TRABAJO_EN_SITIO =
  /\b(instal(ar|en|acion|aciones)|reinstalar|desinstalar|desmontaje|levantamientos?|canalizacion|cablear|tender|tendido|mano de obra|puesta en marcha|obra civil|infraestructura|reubicacion|reubicar|mantenimientos?|reparaci(on|ones)|reparar)\b/;
/** Un sistema completo, sin decir piezas: puede venderse solo o instalado. */
const SISTEMA = /\b(cctv|videovigilancia|control(es)? de acceso|alarmas?|red|redes|wifi|sistema)\b/;

/** «Instalar», «levantamiento», «tendido de nodos»: no es suministro. */
export function llevaTrabajoEnSitio(titulo: string | null | undefined): boolean {
  const t = llano(titulo);
  return TRABAJO_EN_SITIO.test(t) && !SOLO_VENTA.test(t);
}

/** Podría llevar instalación y no lo aclara: hay que preguntar. */
export function puedeLlevarInstalacion(titulo: string | null | undefined, detalle?: string | null): boolean {
  const t = llano(titulo);
  const todo = `${t} ${llano(detalle)}`;
  if (SOLO_VENTA.test(todo)) return false;
  return llevaTrabajoEnSitio(todo) || (SISTEMA.test(t) && !/\b\d+\b/.test(t));
}

const TICKET_EN_SITIO = new Set(['INSTALACION', 'PREVENTIVO', 'CORRECTIVO', 'EMERGENCIA']);

/** Por qué no puede quedar en Comercial y qué hacer; null si sí puede. Un traslado a la obra no se revisa. */
export function porQueNoEsSuministro(a: { titulo?: string | null; tipoClave?: string | null; ticketType?: string | null; ticketTypeCustom?: string | null }): string | null {
  const t = llano(a.titulo);
  if (a.tipoClave?.endsWith('.traslado') || /\btraslados?\b/.test(t) || SOLO_VENTA.test(t)) return null;
  // El tipo solo cuenta si no es del catálogo de Comercial, que ya es de escritorio o entrega.
  const porTipo = !a.tipoClave?.startsWith('comercial.') && (TICKET_EN_SITIO.has(a.ticketType ?? '') || llevaTrabajoEnSitio(a.ticketTypeCustom));
  if (!porTipo && !llevaTrabajoEnSitio(a.titulo)) return null;
  return 'Comercial es solo suministro: equipo, consumibles o licencias. Esto lleva trabajo en sitio, así que va en Proyectos (o en Servicios, si es mantenimiento o reparación): elige su proyecto o ábrelo primero. Si solo se vende el equipo, escribe «solo suministro» en el título.';
}
