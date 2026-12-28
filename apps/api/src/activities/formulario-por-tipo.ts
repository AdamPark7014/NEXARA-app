/**
 * Campos del paso «Formulario» de la evidencia según el tipo de actividad (auditoría 19-12-2026: el formulario era el
 * mismo por clase y no pedía lo que cierra cada trabajo: medidas en un levantamiento, quién recibió en una entrega,
 * folio en una compra…). La API los sirve en el catálogo y en el flujo de evidencia; web y apps los pintan tal cual.
 *
 * Las llaves viejas (`queSeHizo`, `sucursal`, `gerenteEncargado`, `observaciones`) se conservan donde aplican para que
 * lo ya guardado se siga leyendo igual.
 */
export type CampoFormulario = {
  clave: string;
  etiqueta: string;
  obligatorio: boolean;
  /** Texto de ejemplo dentro del campo. */
  ejemplo?: string;
  /** Varias líneas. */
  largo?: boolean;
};

const c = (clave: string, etiqueta: string, obligatorio = false, ejemplo?: string, largo = false): CampoFormulario => ({
  clave,
  etiqueta,
  obligatorio,
  ...(ejemplo ? { ejemplo } : {}),
  ...(largo ? { largo } : {}),
});

const QUE_SE_HIZO = c('queSeHizo', 'Qué se hizo', true, undefined, true);
const OBSERVACIONES = c('observaciones', 'Observaciones', false, undefined, true);
const PENDIENTES = c('pendientes', 'Qué quedó pendiente', false, 'Nada', true);

const COTIZACION = [c('folioCotizacion', 'Folio de la cotización', true, 'COT-0123'), c('queSeCotizo', 'Qué se cotizó', false, undefined, true)];
const DOCUMENTO = [QUE_SE_HIZO, c('dondeQuedo', 'Dónde quedó el archivo', false, 'Drive del proyecto, carpeta Reportes')];
const TRASLADO = [
  c('origen', 'De dónde saliste', false, 'Oficina'),
  c('destino', 'A dónde llegaste', true),
  c('vehiculo', 'Vehículo', false, 'Placas o nombre'),
  c('queSeLlevo', 'Qué o a quién llevaste', false),
];
const SERVICIO = (conFalla: boolean) => [
  c('sucursal', 'Sucursal', true),
  c('gerenteEncargado', 'Gerente o encargado que recibió', true),
  ...(conFalla ? [c('fallaEncontrada', 'Falla encontrada', true, undefined, true)] : []),
  QUE_SE_HIZO,
  OBSERVACIONES,
];

const JUNTA = [
  c('conQuien', 'Con quién fue', true),
  c('acuerdos', 'Qué se acordó', true, undefined, true),
  c('siguientePaso', 'Siguiente paso', false),
];
/** Por clave completa (`proyectos.levantamiento`). Lo que no esté aquí usa `PREDETERMINADO`. */
const POR_TIPO: Record<string, CampoFormulario[]> = {
  'proyectos.levantamiento': [
    c('puntosYMedidas', 'Puntos y medidas tomadas', true, 'Cámara 1: 12 m de cable a rack…', true),
    c('materialNecesario', 'Material que se necesita', false, undefined, true),
    c('encargadoSitio', 'Encargado en sitio', false),
    OBSERVACIONES,
  ],
  'proyectos.cotizacion': COTIZACION,
  'proyectos.planos': DOCUMENTO,
  'proyectos.documentacion': DOCUMENTO,
  'proyectos.preparacion': [c('materialListo', 'Qué equipo o material quedó listo', true, undefined, true), PENDIENTES],
  'proyectos.instalacion': [c('encargadoSitio', 'Encargado en sitio', false), QUE_SE_HIZO, PENDIENTES],
  'proyectos.cableado': [
    c('metrosYPuntos', 'Metros y puntos cableados', true, 'Cámara 1: 25 m de cable cat 6 al rack', true),
    c('materialUsado', 'Material que se usó', false, 'Cable, tubería, conectores', true),
    PENDIENTES,
  ],
  'proyectos.configuracion': [
    c('queSeConfiguro', 'Qué se configuró', true, 'Grabador, cuentas, red y aplicación', true),
    c('dondeQuedoRespaldo', 'Dónde quedó el respaldo de la configuración', false, 'Drive del proyecto'),
    PENDIENTES,
  ],
  'proyectos.capacitacion': [
    c('aQuienSeEnseno', 'A quién se capacitó', true, 'Nombres', true),
    c('temasVistos', 'Qué se vio', true, 'Ver en vivo, buscar grabaciones, usar la app', true),
    OBSERVACIONES,
  ],
  'proyectos.supervision': [
    c('avanceObservado', 'Avance que se vio', true, 'Canalización lista en planta baja', true),
    c('hallazgos', 'Hallazgos o correcciones', false, 'Nada', true),
    c('encargadoSitio', 'Encargado en sitio', false),
  ],
  'proyectos.correccion': [
    c('fallaEncontrada', 'Qué fallaba', true, 'La cámara 3 no grababa', true),
    QUE_SE_HIZO,
    c('encargadoSitio', 'Encargado en sitio', false),
    PENDIENTES,
  ],
  'proyectos.junta': JUNTA,
  'servicios.junta': JUNTA,
  'servicios.capacitacion': [
    c('temasVistos', 'Qué se vio', true, 'Cómo se entra a la tienda y cómo se abre el equipo', true),
    c('asistentes', 'Quién se capacitó', true, 'Nombres', true),
    c('reglasDelCliente', 'Reglas del cliente que hay que cumplir', false, 'Avisar al gerente antes de entrar', true),
  ],
  'servicios.levantamiento': [
    c('sucursal', 'Sucursal', true),
    c('equiposEncontrados', 'Equipos que hay', true, '8 cámaras, 1 grabador, 1 switch', true),
    OBSERVACIONES,
  ],
  'servicios.accesos': [c('queSeTramito', 'Qué acceso o requisito quedó listo', true, 'Credencial de 3 técnicos', true), PENDIENTES],
  'proyectos.retiro': [
    c('queSeRetiro', 'Qué equipo se retiró o movió', true, 'Cámara 3, de la entrada a la bodega', true),
    c('aDondeSeLlevo', 'A dónde se llevó o dónde quedó', true),
    c('estadoDelEquipo', 'Estado del equipo', false, 'Bueno, con falla…'),
  ],
  'proyectos.pruebas': [c('resultadoPruebas', 'Resultado de las pruebas', true, 'Todas las cámaras graban y se ven en el NVR', true), PENDIENTES],
  'proyectos.cierre': [
    c('quienRecibio', 'Quién recibió', true),
    c('actaFirmada', '¿Se firmó el acta de entrega?', true, 'Sí, se subió como archivo'),
    c('capacitacion', 'A quién se capacitó', false),
    OBSERVACIONES,
  ],
  'proyectos.traslado': TRASLADO,
  'servicios.preventivo': SERVICIO(false),
  'servicios.correctivo': SERVICIO(true),
  'servicios.emergencia': SERVICIO(true),
  'servicios.mantenimiento': [
    c('sucursal', 'Sucursal', true),
    c('gerenteEncargado', 'Gerente o encargado que recibió', true),
    c('diagnosticoGeneral', 'Diagnóstico general del sistema', true, 'Todo funciona; la cámara 4 tiene el lente rayado', true),
    c('equiposConFalla', 'Equipos con falla o que necesitan cambio', false, 'Ninguno', true),
    c('recomendaciones', 'Recomendaciones al cliente', false, 'Cambiar el disco del NVR en 6 meses', true),
    OBSERVACIONES,
  ],
  'servicios.inventario': [
    c('sucursal', 'Sucursal', true),
    c('gerenteEncargado', 'Gerente o encargado que recibió', true),
    c('equiposNoListados', 'Equipos que había y no estaban en la lista', false, 'Ninguno', true),
    c('diagnosticoGeneral', 'Diagnóstico general del sistema', true, 'Todo funciona; la cámara 4 tiene el lente rayado', true),
    c('equiposConFalla', 'Equipos con falla o que necesitan cambio', false, 'Ninguno', true),
    c('recomendaciones', 'Recomendaciones al cliente', false, 'Cambiar el disco del NVR en 6 meses', true),
    OBSERVACIONES,
  ],
  'servicios.cotizacion': COTIZACION,
  'servicios.documentacion': DOCUMENTO,
  'servicios.traslado': TRASLADO,
  'comercial.cotizacion': COTIZACION,
  'comercial.seguimiento': [
    c('conQuien', 'Con quién hablaste', true),
    c('medio', 'Por dónde', false, 'Llamada, correo o WhatsApp'),
    c('queSeAcordo', 'Qué se acordó', true, undefined, true),
    c('siguientePaso', 'Siguiente paso', false),
  ],
  'comercial.entrega': [c('quienRecibio', 'Quién recibió', true), c('queSeEntrego', 'Qué se entregó', true, undefined, true), OBSERVACIONES],
  'comercial.visita': [c('conQuien', 'Con quién te reuniste', true), c('queSeAcordo', 'Qué se acordó', true, undefined, true), c('siguientePaso', 'Siguiente paso', false)],
  'comercial.traslado': TRASLADO,
  'operativo.oficina': [QUE_SE_HIZO],
  'operativo.compra': [
    c('proveedor', 'Proveedor', true),
    c('folioCompra', 'Folio de factura u orden de compra', true),
    c('monto', 'Monto', false, '$0.00'),
    c('queSeCompro', 'Qué se compró', false, undefined, true),
  ],
  'operativo.almacen': [c('queSeMovio', 'Qué se recogió o acomodó', true, undefined, true), c('deDondeADonde', 'De dónde a dónde', false)],
  'operativo.sitio': [QUE_SE_HIZO, OBSERVACIONES],
  'operativo.soporte': [c('equipoOSistema', 'Equipo o sistema', true), QUE_SE_HIZO],
  'operativo.tramite': [c('dependencia', 'Dependencia, banco o proveedor', true), c('folioTramite', 'Folio o comprobante', true), OBSERVACIONES],
  'operativo.capacitacion': [c('tema', 'Tema', true), c('asistentes', 'Asistentes', true, 'Nombres', true), c('acuerdos', 'Acuerdos', false, undefined, true)],
  'operativo.traslado': TRASLADO,
};

const PREDETERMINADO: CampoFormulario[] = [QUE_SE_HIZO];

/** Llaves del formulario de antes (por clase): una app vieja las manda y no se le exige el del tipo. */
const LLAVES_VIEJAS = new Set(['sucursal', 'gerenteEncargado', 'queSeHizo', 'observaciones', 'lugar', 'encargadoSitio', 'queHiciste', 'clienteOProyecto']);

export function formularioDeTipo(clave: string | null | undefined): CampoFormulario[] {
  return (clave && POR_TIPO[clave]) || PREDETERMINADO;
}

/**
 * Campos obligatorios que faltan. Solo se exige si quien envía usa el formulario del tipo (manda alguna de sus llaves);
 * una app vieja que manda el formulario de antes no se bloquea.
 */
export function faltantesDelFormulario(clave: string | null | undefined, datos: unknown): string[] {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return [];
  const campos = formularioDeTipo(clave);
  const d = datos as Record<string, unknown>;
  // Quien pinta el formulario del tipo manda `_formulario: 'tipo'` (web y apps nuevas); si no, basta una llave nueva.
  const usaElDelTipo = d._formulario === 'tipo' || campos.some((x) => !LLAVES_VIEJAS.has(x.clave) && x.clave in d);
  if (!usaElDelTipo) return [];
  return campos.filter((x) => x.obligatorio && String(d[x.clave] ?? '').trim().length < 2).map((x) => x.etiqueta);
}
