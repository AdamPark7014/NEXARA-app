import { formularioDeTipo, type CampoFormulario } from './formulario-por-tipo.js';
import { SISTEMA_OTRO_CATALOGO, SISTEMAS } from './sistemas-actividad.js';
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
  /** Campos del paso «Formulario» de la evidencia (`formulario-por-tipo.ts`). */
  formulario: CampoFormulario[];
  /**
   * ¿Pide «Sistema» (Cámaras, Control de acceso…)? (Adam, 20-12-2026). Se contesta con un valor de `sistemas` o
   * «Otro: <texto>»; se guarda en `Activity.sistema`. Opcional: el tipo se puede asignar sin decirlo.
   */
  pideSistema: boolean;
  /**
   * División dentro del área (Adam, 27-12-2026): Operativo es administrativo o de campo, y Servicios tiene el arranque de un
   * cliente nuevo. null: sin división.
   */
  grupo: GrupoDeTipo | null;
};

export type GrupoDeTipo = 'administrativo' | 'campo' | 'arranque';
export const NOMBRE_GRUPO: Record<GrupoDeTipo, string> = { administrativo: 'Administrativo', campo: 'De campo', arranque: 'Arranque del cliente' };

export type LugarTipo = 'escritorio' | 'campo';

export const NOMBRE_AREA: Record<AreaClave, string> = {
  proyectos: 'Proyectos',
  servicios: 'Servicios',
  comercial: 'Comercial',
  operativo: 'Operativo',
};

export const AYUDA_AREA: Record<AreaClave, string> = {
  proyectos: 'Obra de un proyecto: levantamiento, planos, cableado, instalación, configuración y entrega.',
  servicios: 'Clientes de servicio: preventivos, correctivos y emergencias.',
  comercial: 'Solo suministro: equipo, consumibles o licencias. Si se instala o hay que ir a levantar, va en Proyectos.',
  operativo: 'Interno, sin cliente: oficina, compras, trámites y traslados.',
};

/**
 * Lo que se hace en la computadora: cotizar, planos, reportes, oficina, compras, trámites, juntas y soporte remoto.
 * Medido con las 1,129 actividades reales de producción (19-12-2026): todo lo demás se hace en sitio y pide fotos.
 */
const DE_ESCRITORIO = new Set([
  'proyectos.cotizacion', 'proyectos.planos', 'proyectos.documentacion',
  'servicios.cotizacion', 'servicios.documentacion', 'servicios.accesos', 'servicios.junta', 'proyectos.junta',
  'comercial.cotizacion', 'comercial.seguimiento',
  'operativo.oficina', 'operativo.compra', 'operativo.tramite', 'operativo.capacitacion', 'operativo.soporte',
]);
/**
 * Los tipos que dicen sobre qué sistema se trabaja (Adam, 20-12-2026): el levantamiento, el cableado, la instalación,
 * la configuración, las pruebas y la capacitación de un proyecto; el retiro de equipo; y los tres servicios en sitio.
 */
const PIDE_SISTEMA = new Set([
  'proyectos.levantamiento', 'proyectos.cableado', 'proyectos.instalacion', 'proyectos.configuracion',
  'proyectos.pruebas', 'proyectos.capacitacion', 'proyectos.retiro', 'proyectos.correccion',
  'servicios.preventivo', 'servicios.correctivo', 'servicios.emergencia',
  'servicios.mantenimiento', 'servicios.inventario',
]);
/** Lo primero con un cliente de servicio: cada uno opera distinto y hay que aprenderlo antes de atenderlo. */
const ARRANQUE = new Set(['servicios.capacitacion', 'servicios.levantamiento', 'servicios.accesos']);
const t = (x: Omit<TipoActividad, 'lugar' | 'formulario' | 'pideSistema' | 'grupo'>): TipoActividad => ({
  ...x,
  lugar: DE_ESCRITORIO.has(x.clave) ? 'escritorio' : 'campo',
  formulario: formularioDeTipo(x.clave),
  pideSistema: PIDE_SISTEMA.has(x.clave),
  grupo: ARRANQUE.has(x.clave) ? 'arranque' : x.area !== 'operativo' ? null : DE_ESCRITORIO.has(x.clave) ? 'administrativo' : 'campo',
});

export const TIPOS_ACTIVIDAD: readonly TipoActividad[] = [
  // Proyectos
  t({ clave: 'proyectos.levantamiento', area: 'proyectos', nombre: 'Levantamiento', ayuda: 'Ir al sitio a medir y documentar lo que se va a cotizar.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Levantamiento', titulo: 'Levantamiento: ', pide: ['proyecto', 'horario', 'equipos'], cierre: 'Fotos y medidas de cada punto' }),
  t({ clave: 'proyectos.cotizacion', area: 'proyectos', nombre: 'Cotización', ayuda: 'Armar y enviar la cotización del proyecto.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Cotización: ', pide: ['proyecto'], cierre: 'La cotización enviada' }),
  t({ clave: 'proyectos.planos', area: 'proyectos', nombre: 'Planos', ayuda: 'Plano, rutas de cableado y memoria técnica.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Diseño, CAD y memoria técnica', titulo: 'Planos: ', pide: ['proyecto'], cierre: 'El plano o la memoria en archivo' }),
  t({ clave: 'proyectos.preparacion', area: 'proyectos', nombre: 'Preparación y material', ayuda: 'Preparar equipo, recoger o llevar material del proyecto.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Preparación de equipo', titulo: null, pide: ['proyecto'], cierre: 'Fotos del equipo o material listo' }),
  t({ clave: 'proyectos.cableado', area: 'proyectos', nombre: 'Cableado y canalización', ayuda: 'Tender cable, tubería y registros antes de montar los equipos.', coreKind: 'obra', ticketType: 'INSTALACION', ticketTypeCustom: null, titulo: 'Cableado y canalización: ', pide: ['proyecto', 'horario', 'equipos'], cierre: 'Fotos de la ruta y de cada punto rematado' }),
  t({ clave: 'proyectos.instalacion', area: 'proyectos', nombre: 'Instalación', ayuda: 'Montar y dejar instalados los equipos del proyecto.', coreKind: 'obra', ticketType: 'INSTALACION', ticketTypeCustom: null, titulo: null, pide: ['proyecto', 'horario', 'equipos'], cierre: 'Fotos antes y después de cada equipo' }),
  t({ clave: 'proyectos.configuracion', area: 'proyectos', nombre: 'Configuración y programación', ayuda: 'Programar grabadores, controladores, red y aplicaciones de lo instalado.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Configuración y soporte remoto', titulo: 'Configuración: ', pide: ['proyecto', 'horario', 'equipos'], cierre: 'Captura de lo configurado' }),
  t({ clave: 'proyectos.pruebas', area: 'proyectos', nombre: 'Pruebas y puesta en marcha', ayuda: 'Probar y configurar lo instalado.', coreKind: 'obra', ticketType: 'INSTALACION', ticketTypeCustom: null, titulo: 'Pruebas y puesta en marcha: ', pide: ['proyecto', 'horario', 'equipos'], cierre: 'Prueba de cada equipo funcionando' }),
  t({ clave: 'proyectos.capacitacion', area: 'proyectos', nombre: 'Capacitación al cliente', ayuda: 'Enseñarle al cliente a usar lo que se instaló.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Capacitación', titulo: 'Capacitación al cliente: ', pide: ['proyecto', 'horario'], cierre: 'Lista de quién se capacitó y foto de la sesión' }),
  t({ clave: 'proyectos.supervision', area: 'proyectos', nombre: 'Supervisión de obra', ayuda: 'Ir a revisar el avance y la calidad de lo que hace otro equipo.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Supervisión de obra', titulo: 'Supervisión de obra: ', pide: ['proyecto', 'horario'], cierre: 'Fotos del avance y lo que se encontró' }),
  t({ clave: 'proyectos.retiro', area: 'proyectos', nombre: 'Retiro o reubicación de equipo', ayuda: 'Desmontar equipo y llevarlo a otro punto o devolverlo.', coreKind: 'obra', ticketType: 'INSTALACION', ticketTypeCustom: null, titulo: 'Retiro o reubicación: ', pide: ['proyecto', 'horario', 'equipos'], cierre: 'Fotos antes y después de cada equipo movido' }),
  // Adam 27-12-2026: «la falla o garantía se queda en proyectos a fuerza… un servicio dentro de un proyecto, pero no se llama
  // servicio, si no se van a confundir».
  t({ clave: 'proyectos.correccion', area: 'proyectos', nombre: 'Corrección o soporte', ayuda: 'Falla, garantía o ajuste de algo que se instaló en el proyecto, aunque ya se haya entregado.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Corrección o soporte', titulo: 'Corrección: ', pide: ['proyecto', 'horario', 'equipos'], cierre: 'Fotos de la falla y de cómo quedó' }),
  t({ clave: 'proyectos.cierre', area: 'proyectos', nombre: 'Cierre y entrega', ayuda: 'Entregar al cliente, capacitar y firmar el acta.', coreKind: 'proyecto', ticketType: 'OTRO', ticketTypeCustom: 'Cierre y entrega', titulo: 'Cierre y entrega: ', pide: ['proyecto'], cierre: 'Acta de entrega firmada' }),
  t({ clave: 'proyectos.documentacion', area: 'proyectos', nombre: 'Reporte o presupuesto', ayuda: 'Reporte, presupuesto o catálogo de conceptos del proyecto.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Reporte / documentación', titulo: null, pide: ['proyecto'], cierre: 'El archivo del reporte o presupuesto' }),
  t({ clave: 'proyectos.junta', area: 'proyectos', nombre: 'Junta con el cliente', ayuda: 'Reunión o llamada con el cliente del proyecto.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Junta con el cliente', titulo: 'Junta: ', pide: ['proyecto', 'horario'], cierre: 'Minuta o acuerdos' }),
  t({ clave: 'proyectos.traslado', area: 'proyectos', nombre: 'Traslado', ayuda: 'Llevar gente, equipo o material al proyecto.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Otro: Traslado', titulo: 'Traslado a ', pide: ['proyecto', 'horario'], cierre: 'Salida y llegada registradas' }),
  // Servicios
  t({ clave: 'servicios.preventivo', area: 'servicios', nombre: 'Preventivo', ayuda: 'Mantenimiento programado de la póliza.', coreKind: 'servicio', ticketType: 'PREVENTIVO', ticketTypeCustom: null, titulo: null, pide: ['clienteServicio', 'horario', 'equipos'], cierre: 'Hoja de servicio firmada' }),
  t({ clave: 'servicios.correctivo', area: 'servicios', nombre: 'Correctivo', ayuda: 'Algo falla y hay que repararlo.', coreKind: 'servicio', ticketType: 'CORRECTIVO', ticketTypeCustom: null, titulo: null, pide: ['clienteServicio', 'horario', 'equipos'], cierre: 'Hoja de servicio firmada' }),
  t({ clave: 'servicios.emergencia', area: 'servicios', nombre: 'Emergencia', ayuda: 'Atención urgente, el mismo día.', coreKind: 'servicio', ticketType: 'EMERGENCIA', ticketTypeCustom: null, titulo: null, pide: ['clienteServicio', 'horario', 'equipos'], cierre: 'Hoja de servicio firmada' }),
  // Adam 21-12-2026: «un campo que diga mantenimiento… cuántos equipos y qué tipo… y se les generan los campos para
  // todos. Lo mismo con inventarios… inventarían todo y al mismo tiempo generan mantenimiento de cada uno».
  t({ clave: 'servicios.mantenimiento', area: 'servicios', nombre: 'Mantenimiento de equipos', ayuda: 'Di cuántos equipos y de qué tipo: cada uno pide sus fotos y su revisión.', coreKind: 'servicio', ticketType: 'PREVENTIVO', ticketTypeCustom: 'Mantenimiento de equipos', titulo: 'Mantenimiento: ', pide: ['clienteServicio', 'horario', 'equipos'], cierre: 'Fotos antes y después y la revisión de cada equipo' }),
  t({ clave: 'servicios.inventario', area: 'servicios', nombre: 'Inventario y mantenimiento', ayuda: 'Levantar el inventario del cliente (marca, modelo, serie) y dar mantenimiento a cada equipo.', coreKind: 'servicio', ticketType: 'PREVENTIVO', ticketTypeCustom: 'Inventario y mantenimiento', titulo: 'Inventario y mantenimiento: ', pide: ['clienteServicio', 'horario', 'equipos'], cierre: 'Inventario completo y mantenimiento de cada equipo' }),
  t({ clave: 'servicios.cotizacion', area: 'servicios', nombre: 'Cotización', ayuda: 'Cotizar a un cliente de servicio.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Cotización: ', pide: ['clienteServicio'], cierre: 'La cotización enviada' }),
  t({ clave: 'servicios.documentacion', area: 'servicios', nombre: 'Reporte del servicio', ayuda: 'Reporte, inventario o archivos del cliente de servicio.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Reporte / documentación', titulo: null, pide: ['clienteServicio'], cierre: 'El archivo del reporte' }),
  t({ clave: 'servicios.traslado', area: 'servicios', nombre: 'Traslado', ayuda: 'Ir con un cliente de servicio.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Otro: Traslado', titulo: 'Traslado a ', pide: ['clienteServicio', 'horario'], cierre: 'Salida y llegada registradas' }),
  t({ clave: 'servicios.junta', area: 'servicios', nombre: 'Junta con el cliente', ayuda: 'Reunión o llamada con un cliente de servicio.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Junta con el cliente', titulo: 'Junta: ', pide: ['clienteServicio', 'horario'], cierre: 'Minuta o acuerdos' }),
  // Adam 27-12-2026: «es muy importante que cuando iniciemos con un cliente haya capacitaciones para poder operar en sus
  // instalaciones… cada uno maneja estándares distintos». El levantamiento inicial es el único que cabe en Servicios.
  t({ clave: 'servicios.capacitacion', area: 'servicios', nombre: 'Capacitación de arranque', ayuda: 'Aprender a operar en las instalaciones del cliente antes de darle servicio.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Capacitación de arranque', titulo: 'Capacitación: ', pide: ['clienteServicio', 'horario'], cierre: 'Lista de quién se capacitó y foto de la sesión' }),
  t({ clave: 'servicios.levantamiento', area: 'servicios', nombre: 'Levantamiento inicial', ayuda: 'Conocer el sitio y los equipos de un cliente de servicio que empieza.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Levantamiento inicial', titulo: 'Levantamiento inicial: ', pide: ['clienteServicio', 'horario'], cierre: 'Fotos del sitio y lista de equipos' }),
  t({ clave: 'servicios.accesos', area: 'servicios', nombre: 'Accesos y requisitos', ayuda: 'Permisos, credenciales, seguro y uniforme que pide el cliente para entrar.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Accesos y requisitos', titulo: 'Accesos: ', pide: ['clienteServicio'], cierre: 'Comprobante de los accesos' }),
  // Comercial
  t({ clave: 'comercial.cotizacion', area: 'comercial', nombre: 'Cotización de suministro', ayuda: 'Solo la venta de equipo, consumibles o licencias. Si lleva instalación, va en Proyectos.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Cotización: ', pide: ['clienteFinal'], cierre: 'La cotización enviada' }),
  t({ clave: 'comercial.seguimiento', area: 'comercial', nombre: 'Llamada o correo', ayuda: 'Llamar, escribir o dar seguimiento a un cliente desde la oficina.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Seguimiento: ', pide: ['clienteFinal'], cierre: 'Nota de lo que se acordó' }),
  t({ clave: 'comercial.entrega', area: 'comercial', nombre: 'Entrega de suministro', ayuda: 'Entregar lo que el cliente compró.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Entrega de suministro: ', pide: ['clienteFinal', 'horario', 'equipos'], cierre: 'Acuse de recibido del cliente' }),
  t({ clave: 'comercial.visita', area: 'comercial', nombre: 'Visita al cliente', ayuda: 'Ir con el cliente a presentar, revisar o dar seguimiento.', coreKind: 'comercial', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', titulo: 'Visita: ', pide: ['clienteFinal', 'horario'], cierre: 'Foto de la visita y nota de lo acordado' }),
  t({ clave: 'comercial.traslado', area: 'comercial', nombre: 'Traslado', ayuda: 'Ir con un cliente final.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Otro: Traslado', titulo: 'Traslado a ', pide: ['clienteFinal', 'horario'], cierre: 'Salida y llegada registradas' }),
  // Operativo
  t({ clave: 'operativo.oficina', area: 'operativo', nombre: 'Oficina o administrativa', ayuda: 'Facturas, reportes, captura y pendientes de oficina.', coreKind: 'administrativa', ticketType: 'OTRO', ticketTypeCustom: 'ADMINISTRATIVA', titulo: null, pide: [], cierre: 'Captura o archivo de lo hecho' }),
  t({ clave: 'operativo.compra', area: 'operativo', nombre: 'Compra de material', ayuda: 'Comprar o pedir material al proveedor.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Compra de material', titulo: 'Compra: ', pide: [], cierre: 'Factura u orden de compra' }),
  t({ clave: 'operativo.almacen', area: 'operativo', nombre: 'Recolección o almacén', ayuda: 'Recoger con el proveedor, acomodar bodega o preparar equipo.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Recolección', titulo: null, pide: [], cierre: 'Fotos del material recogido o acomodado' }),
  t({ clave: 'operativo.sitio', area: 'operativo', nombre: 'Trabajo en oficina o bodega', ayuda: 'Instalar, cablear, reparar o dar mantenimiento en nuestras instalaciones.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Instalación', titulo: null, pide: [], cierre: 'Fotos antes y después' }),
  t({ clave: 'operativo.soporte', area: 'operativo', nombre: 'Soporte o configuración', ayuda: 'Equipos, redes y sistemas internos, en la computadora o a distancia.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Configuración y soporte remoto', titulo: null, pide: [], cierre: 'Captura de lo configurado' }),
  t({ clave: 'operativo.tramite', area: 'operativo', nombre: 'Trámite', ayuda: 'Gestión con gobierno, banco o proveedor.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Trámite', titulo: 'Trámite: ', pide: [], cierre: 'Comprobante del trámite' }),
  t({ clave: 'operativo.capacitacion', area: 'operativo', nombre: 'Capacitación o junta', ayuda: 'Curso, capacitación o junta interna.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Capacitación', titulo: null, pide: [], cierre: 'Lista de asistentes o minuta' }),
  t({ clave: 'operativo.traslado', area: 'operativo', nombre: 'Traslado interno', ayuda: 'Mover gente, vehículo o material entre oficinas.', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Otro: Traslado', titulo: 'Traslado a ', pide: ['horario'], cierre: 'Salida y llegada registradas' }),
];

const POR_CLAVE = new Map(TIPOS_ACTIVIDAD.map((x) => [x.clave, x]));

export function tipoPorClave(clave: unknown): TipoActividad | null {
  return typeof clave === 'string' ? POR_CLAVE.get(clave) ?? null : null;
}

export function catalogoDeTipos() {
  return {
    areas: AREAS.map((a) => ({ clave: a, nombre: NOMBRE_AREA[a], ayuda: AYUDA_AREA[a] })),
    tipos: TIPOS_ACTIVIDAD,
    grupos: (Object.keys(NOMBRE_GRUPO) as GrupoDeTipo[]).map((g) => ({ clave: g, nombre: NOMBRE_GRUPO[g] })),
    /** Sistemas que se pueden elegir en los tipos con `pideSistema`; además, «Otro» con texto (`sistemaOtro`). */
    sistemas: [...SISTEMAS],
    sistemaOtro: SISTEMA_OTRO_CATALOGO,
  };
}

function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Lo que la actividad trae para deducir su tipo. */
export type DatosParaTipo = {
  tipoClave?: string | null;
  coreKind?: string | null;
  ticketType?: string | null;
  ticketTypeCustom?: string | null;
  titulo?: string | null;
  /** Proyecto operativo. */
  projectId?: number | null;
  /** Cliente de operación (`service_clients`): puede ser de servicio o el de un proyecto. */
  clientId?: number | null;
  /**
   * ¿El cliente de operación es de Servicios (corporativo)? Si no se sabe, lo dicen `coreKind` o `ticketType`. Un
   * cliente de proyecto sin proyecto ligado (IPADE, Ánfora…) cuenta como Proyectos, no como servicio correctivo.
   */
  clienteDeServicio?: boolean | null;
  clienteFinalId?: number | null;
};

const SERVICIO_TICKET = new Set(['PREVENTIVO', 'CORRECTIVO', 'EMERGENCIA']);

/** El área por dónde vive la actividad: proyecto, cliente de servicio, cliente final o nada. */
export function areaDeActividad(a: DatosParaTipo): AreaClave {
  if (a.projectId) return 'proyectos';
  if (a.clienteFinalId) return 'comercial';
  if (a.clientId) {
    if (a.clienteDeServicio === true || a.coreKind === 'servicio' || SERVICIO_TICKET.has(a.ticketType ?? '')) return 'servicios';
    // Cliente de un proyecto (o sin saber): el trabajo es del proyecto aunque aún no esté ligado.
    return 'proyectos';
  }
  if (a.coreKind === 'servicio') return 'servicios';
  if (a.coreKind === 'proyecto' || a.coreKind === 'obra') return 'proyectos';
  // Una cotización o venta sin cliente todavía vive en Comercial (Operativo › Comercial), no en lo interno.
  if (a.coreKind === 'comercial') return 'comercial';
  return 'operativo';
}

/** Qué se hizo, por el subtipo de tarea guardado o por las palabras del título. */
export type Trabajo =
  | 'traslado' | 'cotizacion' | 'levantamiento' | 'planos' | 'cierre' | 'pruebas' | 'instalacion' | 'preparacion'
  | 'almacen' | 'preventivo' | 'correctivo' | 'documentacion' | 'oficina' | 'compra' | 'tramite' | 'capacitacion'
  | 'soporte' | 'seguimiento' | 'entrega' | 'visita' | 'cableado' | 'supervision' | 'retiro';

const POR_SUBTIPO: Array<[RegExp, Trabajo]> = [
  [/traslad/, 'traslado'],
  [/^comercial|^cotiza|^presupuesto/, 'cotizacion'],
  [/^levant/, 'levantamiento'],
  [/^diseno|^dibujo|^plano|cad\b/, 'planos'],
  [/^cierre/, 'cierre'],
  [/^supervis/, 'supervision'],
  [/^retiro|^reubica|^desmont|^desinstal/, 'retiro'],
  [/^cablead|canaliz|tuberia/, 'cableado'],
  [/^instala|^migraci|^adecuaci|^montaj|^trabajo en (obra|campo|sitio)|^colocaci/, 'instalacion'],
  [/^preparaci/, 'preparacion'],
  [/^recolec|^bodega|almacen|^acomodo/, 'almacen'],
  [/^entrega/, 'entrega'],
  [/^mantenimiento/, 'preventivo'],
  [/^correctivo|^correccion|^diagnost|^revision de equipo|^revision/, 'correctivo'],
  [/^configuraci|soporte remoto/, 'soporte'],
  [/^reporte|documentaci/, 'documentacion'],
  [/^facturaci|^administrativa|^tarea en oficina|^pago/, 'oficina'],
  [/^compra/, 'compra'],
  [/^tramite/, 'tramite'],
  [/^capacitaci|^junta|^curso|^continuacion/, 'capacitacion'],
  [/^evento|^apoyo/, 'instalacion'],
];

const POR_TITULO: Array<[RegExp, Trabajo]> = [
  [/^traslad|\btraslado\b|^llevar\b|^transporte\b/, 'traslado'],
  [/^cotiza|\bcotizaci/, 'cotizacion'],
  [/^llamar\b|^escribir|^escribirle|\bseguimiento\b|\bcorreo a\b/, 'seguimiento'],
  [/levantamiento/, 'levantamiento'],
  [/^planos?\b|\bplanos?\b|\bdwg\b|autocad|memoria tecnica/, 'planos'],
  [/acta de entrega|^cierre\b/, 'cierre'],
  [/supervis|inspeccion de obra|avance de obra/, 'supervision'],
  [/retiro de|reubic|desmont|desinstal/, 'retiro'],
  [/prueba|puesta en marcha/, 'pruebas'],
  [/^instala|montaj/, 'instalacion'],
  [/cablead|canaliz|tuberi|charola|\bnodos?\b|ponch|rematad|faceplate/, 'cableado'],
  [/instala|\bpintad|\bpintura|\bpintar|migracion de site|adecuaci/, 'instalacion'],
  [/recolec|acomodo|\bbodega\b|almacen|insumos|recoger/, 'almacen'],
  [/mantenimiento|sensores de humo/, 'preventivo'],
  [/limpieza|reparaci|excavaci|descarga de/, 'instalacion'],
  [/\bfalla\b|correcci|diagnost|revisar|revision de/, 'correctivo'],
  [/^entregar?\b|\bentrega de\b/, 'entrega'],
  [/configur|drivers|soporte/, 'soporte'],
  [/factura|declaraci|nomina|captura|\breporte|\barchivo|excel|inventario de|actualiza|mapeo|buscar|busqueda|catalogo/, 'oficina'],
  [/^compras?\b|orden de compra/, 'compra'],
  [/tramite|\bsat\b|\bimss\b/, 'tramite'],
  [/curso|capacita|junta\b|reunion/, 'capacitacion'],
];

export function trabajoDe(a: DatosParaTipo): Trabajo | null {
  const custom = sinAcentos(a.ticketTypeCustom ?? '').replace(/^otro:\s*/, '').trim();
  const titulo = sinAcentos(a.titulo ?? '');
  if (a.coreKind === 'comercial') {
    if (/factur|ingresos|egresos|impuestos|papel de trabajo|declaraci|registro de/.test(titulo)) return 'oficina';
    if (/^entrega/.test(titulo)) return 'entrega';
    if (/^visita/.test(titulo)) return 'visita';
    if (/^llamar\b|^escribir|seguimiento/.test(titulo)) return 'seguimiento';
    return 'cotizacion';
  }
  if (a.coreKind === 'administrativa') return /traslad/.test(titulo) ? 'traslado' : 'oficina';
  // El título manda en traslado y cotización (los formularios proponen ese arranque); luego el subtipo guardado.
  if (/^traslad|\btraslado\b/.test(titulo) || custom.endsWith('traslado')) return 'traslado';
  if (/^cotiza/.test(titulo)) return 'cotizacion';
  // Subtipos que la gente usa para todo («Reporte / documentación», «Otra tarea», «Apoyo»): primero el título.
  const debil = !custom || /^reporte|documentaci|^otra tarea|^apoyo|^continuaci|^trabajo en/.test(custom);
  if (debil) for (const [re, tr] of POR_TITULO) if (re.test(titulo)) return tr;
  for (const [re, tr] of POR_SUBTIPO) if (custom && re.test(custom)) return tr;
  if (!debil) for (const [re, tr] of POR_TITULO) if (re.test(titulo)) return tr;
  if (a.ticketType === 'INSTALACION' || a.coreKind === 'obra') return 'instalacion';
  if (a.ticketType === 'PREVENTIVO') return 'preventivo';
  if (a.ticketType === 'CORRECTIVO' || a.ticketType === 'EMERGENCIA') return 'correctivo';
  return null;
}

/** El tipo que le toca a cada trabajo dentro de cada área. */
const TIPO_POR_AREA: Record<AreaClave, Record<Trabajo, string>> = {
  proyectos: {
    traslado: 'traslado', cotizacion: 'cotizacion', levantamiento: 'levantamiento', planos: 'planos', cierre: 'cierre',
    pruebas: 'pruebas', instalacion: 'instalacion', preparacion: 'preparacion', almacen: 'preparacion',
    entrega: 'preparacion', preventivo: 'correccion', correctivo: 'correccion', soporte: 'configuracion',
    documentacion: 'documentacion', oficina: 'documentacion', compra: 'preparacion', tramite: 'documentacion',
    capacitacion: 'capacitacion', seguimiento: 'documentacion', visita: 'levantamiento',
    cableado: 'cableado', supervision: 'supervision', retiro: 'retiro',
  },
  servicios: {
    traslado: 'traslado', cotizacion: 'cotizacion', levantamiento: 'correctivo', planos: 'documentacion',
    cierre: 'documentacion', pruebas: 'correctivo', instalacion: 'correctivo', preparacion: 'correctivo',
    almacen: 'correctivo', entrega: 'correctivo', preventivo: 'preventivo', correctivo: 'correctivo',
    soporte: 'correctivo', documentacion: 'documentacion', oficina: 'documentacion', compra: 'documentacion',
    tramite: 'accesos', capacitacion: 'capacitacion', seguimiento: 'documentacion', visita: 'correctivo',
    cableado: 'correctivo', supervision: 'correctivo', retiro: 'correctivo',
  },
  comercial: {
    traslado: 'traslado', cotizacion: 'cotizacion', levantamiento: 'visita', planos: 'cotizacion', cierre: 'entrega',
    pruebas: 'entrega', instalacion: 'entrega', preparacion: 'entrega', almacen: 'entrega', entrega: 'entrega',
    preventivo: 'visita', correctivo: 'visita', soporte: 'seguimiento', documentacion: 'seguimiento',
    oficina: 'seguimiento', compra: 'cotizacion', tramite: 'seguimiento', capacitacion: 'seguimiento',
    seguimiento: 'seguimiento', visita: 'visita',
    cableado: 'entrega', supervision: 'visita', retiro: 'visita',
  },
  operativo: {
    traslado: 'traslado', cotizacion: 'oficina', levantamiento: 'sitio', planos: 'oficina', cierre: 'oficina',
    pruebas: 'sitio', instalacion: 'sitio', preparacion: 'almacen', almacen: 'almacen', entrega: 'almacen',
    preventivo: 'sitio', correctivo: 'sitio', soporte: 'soporte', documentacion: 'oficina', oficina: 'oficina',
    compra: 'compra', tramite: 'tramite', capacitacion: 'capacitacion', seguimiento: 'oficina', visita: 'traslado',
    cableado: 'sitio', supervision: 'sitio', retiro: 'sitio',
  },
};

/** Respaldo de cada área cuando no se reconoce qué se hizo. */
const RESPALDO: Record<AreaClave, string> = {
  proyectos: 'instalacion',
  servicios: 'correctivo',
  comercial: 'cotizacion',
  operativo: 'oficina',
};

/**
 * El tipo de una actividad: el guardado si es del catálogo; si no, se deduce de dónde vive y de qué se hizo. Siempre
 * regresa un tipo (antes quedaban sin tipo 6 de cada 10 actividades reales y se trataban como de escritorio).
 */
export function tipoDeActividad(a: DatosParaTipo): TipoActividad {
  const guardado = tipoPorClave(a.tipoClave);
  if (guardado) return guardado;
  const area = areaDeActividad(a);
  const trabajo = trabajoDe(a);
  const sufijo = trabajo ? TIPO_POR_AREA[area][trabajo] : RESPALDO[area];
  return tipoPorClave(`${area}.${sufijo}`) ?? (tipoPorClave(`${area}.${RESPALDO[area]}`) as TipoActividad);
}

/** El tipo de un trabajo dentro de un área que ya se conoce (la del cliente registrado): «Asignar con IA». */
export function tipoEnArea(area: AreaClave, trabajo: Trabajo): TipoActividad {
  return tipoPorClave(`${area}.${TIPO_POR_AREA[area][trabajo]}`) as TipoActividad;
}

/**
 * El tipo tras moverla a otro lugar (Ligar): el mismo trabajo dentro del área nueva. Si el área no cambia, se queda.
 */
export function tipoTrasMover(antes: DatosParaTipo, despues: DatosParaTipo): TipoActividad {
  const previo = tipoDeActividad(antes);
  const area = areaDeActividad(despues);
  if (previo.area === area) return previo;
  const sufijo = previo.clave.slice(previo.area.length + 1);
  const mismo = tipoPorClave(`${area}.${sufijo}`);
  if (mismo) return mismo;
  return tipoDeActividad({ ...despues, tipoClave: null });
}

/** ¿El tipo pedido cabe donde vive la actividad? Lo de un proyecto necesita proyecto (o su cliente), etc. */
export function tipoEncaja(tipo: TipoActividad, a: DatosParaTipo): boolean {
  switch (tipo.area) {
    case 'proyectos':
      return Boolean(a.projectId || (a.clientId && a.clienteDeServicio !== true));
    case 'servicios':
      return Boolean((a.clientId && a.clienteDeServicio !== false && !a.projectId) || (!a.projectId && !a.clientId && !a.clienteFinalId && a.coreKind === 'servicio'));
    case 'comercial':
      return !a.projectId && !a.clientId;
    case 'operativo':
      return !a.projectId && !a.clientId && !a.clienteFinalId;
  }
}

/**
 * Lo que se guarda en `tipoClave`: la clave pedida si es del catálogo y cabe donde vive la actividad; si no, se
 * deduce (un «proyectos.instalacion» sin proyecto no queda como de un proyecto; una clave inventada no se guarda).
 */
export function tipoParaGuardar(a: DatosParaTipo): TipoActividad {
  const pedido = tipoPorClave(a.tipoClave);
  if (pedido && tipoEncaja(pedido, a)) return pedido;
  return tipoDeActividad({ ...a, tipoClave: null });
}

/** ¿La evidencia de esta actividad puede ser un archivo? Lo dice el `lugar` de su tipo. */
export function esDeEscritorio(a: DatosParaTipo): boolean {
  return tipoDeActividad(a).lugar === 'escritorio';
}
