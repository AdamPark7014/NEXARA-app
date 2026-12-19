/**
 * Modelo único de actividades (Adam, 18-12-2026): toda actividad es Área → Tipo → Equipos.
 * «Estandarizar un modelo de actividades… contemplando los 4 parámetros que tenemos y sus subdivisiones como
 * traslados y cotizaciones… pero no todos tienen las mismas».
 *
 * El catálogo es fijo en el código: la web y las apps lo leen de `GET activities/tipos`. Cada tipo se traduce a
 * las piezas que ya usa el sistema (`coreKind`, `ticketType`, `ticketTypeCustom`), así permisos, flujos de
 * evidencia, KPIs y apps viejas siguen funcionando; la clave (`tipoClave`) queda guardada en la actividad.
 */

export const AREAS = ['proyectos', 'servicios', 'comercial', 'operativo'] as const;
export type AreaClave = (typeof AREAS)[number];

export type CoreKindTipo = 'tarea' | 'proyecto' | 'obra' | 'servicio' | 'comercial' | 'administrativa';

/** Lo que el formulario pide para ese tipo, además de qué, quién y cuándo. */
export type PideTipo = 'proyecto' | 'clienteServicio' | 'clienteFinal' | 'horario' | 'equipos';

export type TipoActividad = {
  clave: string;
  area: AreaClave;
  nombre: string;
  /** Una línea para quien asigna. */
  ayuda: string;
  coreKind: CoreKindTipo;
  ticketType: 'OTRO' | 'INSTALACION' | 'PREVENTIVO' | 'CORRECTIVO' | 'EMERGENCIA';
  ticketTypeCustom: string | null;
  /** Arranque del título que se propone («Traslado a »). */
  titulo: string | null;
  pide: PideTipo[];
  /** Con qué se da por terminada. */
  cierre: string;
  /**
   * Dónde se hace (Adam, 18-12-2026: «todo lo que sea en un escritorio debe poder adjuntar archivos… y en campo
   * solo fotos»). En escritorio la evidencia puede ser un archivo (PDF, Excel, Word) o una foto.
   */
  lugar: LugarTipo;
};

export type LugarTipo = 'escritorio' | 'campo';

export const NOMBRE_AREA: Record<AreaClave, string> = {
  proyectos: 'Proyectos',
  servicios: 'Servicios',
  comercial: 'Comercial',
  operativo: 'Operativo',
};

export const AYUDA_AREA: Record<AreaClave, string> = {
  proyectos: 'Obra de un proyecto: levantamiento, planos, instalación y entrega.',
  servicios: 'Clientes de servicio: preventivos, correctivos y emergencias.',
  comercial: 'Clientes finales: suministro, cotizaciones y entregas.',
  operativo: 'Interno, sin cliente: oficina, compras, trámites y traslados.',
};

/** Lo que se hace en la computadora: cotizar, planos, oficina, compras, trámites y juntas. */
const DE_ESCRITORIO = new Set([
  'proyectos.cotizacion', 'proyectos.planos', 'servicios.cotizacion', 'comercial.cotizacion',
  'operativo.oficina', 'operativo.compra', 'operativo.tramite', 'operativo.capacitacion',
]);
const t = (x: Omit<TipoActividad, 'lugar'>): TipoActividad => ({ ...x, lugar: DE_ESCRITORIO.has(x.clave) ? 'escritorio' : 'campo' });

export const TIPOS_ACTIVIDAD: readonly TipoActividad[] = [
  // Proyectos
  t({ clave: 'proyectos.levantamiento', area: 'proyectos', nombre: 'Levantamiento', ayuda: 'Ir al sitio a medir y documentar lo que se va a cotizar.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Levantamiento', titulo: 'Levantamiento: ', pide: ['proyecto', 'equipos'], cierre: 'Fotos y medidas de cada punto' }),
  t({ clave: 'proyectos.cotizacion', area: 'proyectos', nombre: 'Cotización', ayuda: 'Armar y enviar la cotización del proyecto.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Cotización: ', pide: ['proyecto'], cierre: 'La cotización enviada' }),
  t({ clave: 'proyectos.planos', area: 'proyectos', nombre: 'Planos', ayuda: 'Plano, rutas de cableado y memoria técnica.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Diseño, CAD y memoria técnica', titulo: 'Planos: ', pide: ['proyecto'], cierre: 'El plano o la memoria en archivo' }),
  t({ clave: 'proyectos.instalacion', area: 'proyectos', nombre: 'Instalación', ayuda: 'Instalar en sitio los equipos del proyecto.', coreKind: 'obra', ticketType: 'INSTALACION', ticketTypeCustom: null, titulo: null, pide: ['proyecto', 'horario', 'equipos'], cierre: 'Fotos antes y después de cada equipo' }),
  t({ clave: 'proyectos.pruebas', area: 'proyectos', nombre: 'Pruebas y puesta en marcha', ayuda: 'Probar y configurar lo instalado.', coreKind: 'obra', ticketType: 'INSTALACION', ticketTypeCustom: null, titulo: 'Pruebas y puesta en marcha: ', pide: ['proyecto', 'horario', 'equipos'], cierre: 'Prueba de cada equipo funcionando' }),
  t({ clave: 'proyectos.cierre', area: 'proyectos', nombre: 'Cierre y entrega', ayuda: 'Entregar al cliente, capacitar y firmar el acta.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Cierre y entrega', titulo: 'Cierre y entrega: ', pide: ['proyecto'], cierre: 'Acta de entrega firmada' }),
  t({ clave: 'proyectos.traslado', area: 'proyectos', nombre: 'Traslado', ayuda: 'Llevar gente, equipo o material al proyecto.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Otro: Traslado', titulo: 'Traslado a ', pide: [], cierre: 'Salida y llegada registradas' }),
  // Servicios
  t({ clave: 'servicios.preventivo', area: 'servicios', nombre: 'Preventivo', ayuda: 'Mantenimiento programado de la póliza.', coreKind: 'servicio', ticketType: 'PREVENTIVO', ticketTypeCustom: null, titulo: null, pide: ['clienteServicio', 'horario', 'equipos'], cierre: 'Hoja de servicio firmada' }),
  t({ clave: 'servicios.correctivo', area: 'servicios', nombre: 'Correctivo', ayuda: 'Algo falla y hay que repararlo.', coreKind: 'servicio', ticketType: 'CORRECTIVO', ticketTypeCustom: null, titulo: null, pide: ['clienteServicio', 'horario', 'equipos'], cierre: 'Hoja de servicio firmada' }),
  t({ clave: 'servicios.emergencia', area: 'servicios', nombre: 'Emergencia', ayuda: 'Atención urgente, el mismo día.', coreKind: 'servicio', ticketType: 'EMERGENCIA', ticketTypeCustom: null, titulo: null, pide: ['clienteServicio', 'horario', 'equipos'], cierre: 'Hoja de servicio firmada' }),
  t({ clave: 'servicios.cotizacion', area: 'servicios', nombre: 'Cotización', ayuda: 'Cotizar a un cliente de servicio.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Cotización: ', pide: ['clienteServicio'], cierre: 'La cotización enviada' }),
  t({ clave: 'servicios.traslado', area: 'servicios', nombre: 'Traslado', ayuda: 'Ir con un cliente de servicio.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Otro: Traslado', titulo: 'Traslado a ', pide: [], cierre: 'Salida y llegada registradas' }),
  // Comercial
  t({ clave: 'comercial.cotizacion', area: 'comercial', nombre: 'Cotización de suministro', ayuda: 'Equipo, consumibles o licencias para un cliente final.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Cotización: ', pide: ['clienteFinal'], cierre: 'La cotización enviada' }),
  t({ clave: 'comercial.entrega', area: 'comercial', nombre: 'Entrega de suministro', ayuda: 'Entregar lo que el cliente compró.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Entrega de suministro: ', pide: ['clienteFinal', 'equipos'], cierre: 'Acuse de recibido del cliente' }),
  t({ clave: 'comercial.visita', area: 'comercial', nombre: 'Visita o seguimiento', ayuda: 'Visitar o dar seguimiento a un cliente.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Seguimiento: ', pide: ['clienteFinal'], cierre: 'Nota de lo que se acordó' }),
  t({ clave: 'comercial.traslado', area: 'comercial', nombre: 'Traslado', ayuda: 'Ir con un cliente final.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Otro: Traslado', titulo: 'Traslado a ', pide: [], cierre: 'Salida y llegada registradas' }),
  // Operativo
  t({ clave: 'operativo.oficina', area: 'operativo', nombre: 'Oficina o administrativa', ayuda: 'Facturas, reportes, captura y pendientes de oficina.', coreKind: 'administrativa', ticketType: 'OTRO', ticketTypeCustom: 'ADMINISTRATIVA', titulo: null, pide: [], cierre: 'Captura o archivo de lo hecho' }),
  t({ clave: 'operativo.compra', area: 'operativo', nombre: 'Compra o almacén', ayuda: 'Comprar, recoger o acomodar material.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Compra de material', titulo: 'Compra: ', pide: [], cierre: 'Factura o foto del material' }),
  t({ clave: 'operativo.tramite', area: 'operativo', nombre: 'Trámite', ayuda: 'Gestión con gobierno, banco o proveedor.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Trámite', titulo: 'Trámite: ', pide: [], cierre: 'Comprobante del trámite' }),
  t({ clave: 'operativo.capacitacion', area: 'operativo', nombre: 'Capacitación o junta', ayuda: 'Curso, capacitación o junta interna.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Capacitación', titulo: null, pide: [], cierre: 'Lista de asistentes o minuta' }),
  t({ clave: 'operativo.traslado', area: 'operativo', nombre: 'Traslado interno', ayuda: 'Mover gente, vehículo o material entre oficinas.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Otro: Traslado', titulo: 'Traslado a ', pide: [], cierre: 'Salida y llegada registradas' }),
];

const POR_CLAVE = new Map(TIPOS_ACTIVIDAD.map((x) => [x.clave, x]));

export function tipoPorClave(clave: unknown): TipoActividad | null {
  return typeof clave === 'string' ? POR_CLAVE.get(clave) ?? null : null;
}

export function catalogoDeTipos() {
  return {
    areas: AREAS.map((a) => ({ clave: a, nombre: NOMBRE_AREA[a], ayuda: AYUDA_AREA[a] })),
    tipos: TIPOS_ACTIVIDAD,
  };
}

function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * El tipo de una actividad que no lo trae guardado (las de antes del 18-12-2026), con lo que sí trae.
 * Solo lectura: no se escribe en la base sin el OK de Adam.
 */
export function tipoDeActividad(a: {
  tipoClave?: string | null;
  coreKind?: string | null;
  ticketType?: string | null;
  ticketTypeCustom?: string | null;
  titulo?: string | null;
  /** Proyecto operativo. */
  projectId?: number | null;
  /** Cliente de servicio. */
  clientId?: number | null;
  clienteFinalId?: number | null;
}): TipoActividad | null {
  const guardado = tipoPorClave(a.tipoClave);
  if (guardado) return guardado;
  const titulo = sinAcentos(a.titulo ?? '');
  const custom = sinAcentos(a.ticketTypeCustom ?? '');
  const area: AreaClave = a.projectId
    ? 'proyectos'
    : a.clienteFinalId
      ? 'comercial'
      : a.clientId || a.coreKind === 'servicio'
        ? 'servicios'
        : a.coreKind === 'proyecto' || a.coreKind === 'obra'
          ? 'proyectos'
          : 'operativo';
  const de = (sufijo: string) => tipoPorClave(`${area}.${sufijo}`);
  if (/^traslado|\btraslado\b/.test(titulo) || custom.endsWith('traslado')) return de('traslado');
  if (a.coreKind === 'comercial' || /^cotiza/.test(titulo)) {
    if (area === 'comercial') return /entrega/.test(titulo) ? de('entrega') : /seguimiento|visita/.test(titulo) ? de('visita') : de('cotizacion');
    return de('cotizacion') ?? tipoPorClave('comercial.cotizacion');
  }
  if (area === 'servicios') {
    if (a.ticketType === 'PREVENTIVO') return de('preventivo');
    if (a.ticketType === 'EMERGENCIA') return de('emergencia');
    return de('correctivo');
  }
  if (area === 'proyectos') {
    if (custom.startsWith('levant') || /levantamiento/.test(titulo)) return de('levantamiento');
    if (custom.startsWith('diseno') || /^planos?\b/.test(titulo)) return de('planos');
    if (custom.startsWith('cierre') || /entrega|acta/.test(titulo)) return de('cierre');
    if (/prueba|puesta en marcha/.test(titulo)) return de('pruebas');
    if (a.coreKind === 'obra' || a.ticketType === 'INSTALACION') return de('instalacion');
    return null;
  }
  if (a.coreKind === 'administrativa') return de('oficina');
  if (custom.startsWith('compra')) return de('compra');
  if (custom.startsWith('tramite')) return de('tramite');
  if (custom.startsWith('capacitacion') || custom.startsWith('junta')) return de('capacitacion');
  return null;
}

/**
 * ¿La evidencia de esta actividad puede ser un archivo? Con tipo, lo dice su `lugar`. Sin tipo reconocible (las de
 * antes del catálogo): administrativa, comercial y tarea son de escritorio; lo demás (obra, servicio, proyecto) es campo.
 */
export function esDeEscritorio(a: Parameters<typeof tipoDeActividad>[0]): boolean {
  const tipo = tipoDeActividad(a);
  if (tipo) return tipo.lugar === 'escritorio';
  return a.coreKind === 'administrativa' || a.coreKind === 'comercial' || a.coreKind === 'tarea';
}
