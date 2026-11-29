/**
 * Catálogo único de tipos de registro.
 *
 * Hasta hoy el tipo de un registro se escribía de varias formas según quién lo guardara (`Activity`, `ACTIVITY`,
 * `activity`; `Cotizacion`, `COTIZACION`, `cotizaciones`). Sin un nombre único no se puede armar el historial de un
 * registro, ni una bandeja de pendientes, ni una regla «cuando cambie el estado de X». Los ERP grandes tienen esto
 * como base de todo (el «modelo» de Odoo, el «doctype» de ERPNext).
 *
 * Aquí cada tipo tiene UNA clave (igual al nombre del modelo de Prisma), cómo se le dice a la gente, qué campos se
 * siguen en su expediente y con qué otras formas se le ha escrito. Agregar un tipo es agregar una fila.
 *
 * `camposSeguidos`: solo estos entran al expediente con su antes y su después. Son los que alguien pregunta
 * «¿quién lo cambió y cuándo?». No se sigue todo, para no llenar el disco ni guardar datos de más.
 *
 * LISTA ROJA: ningún motor automático (reglas, IA) puede escribir en los tipos con `rojo: true`. Ahí solo personas.
 */

export type TipoRegistro = {
  /** Clave única. Es el nombre del modelo de Prisma. */
  clave: string;
  /** Cómo se le dice en singular y en plural, para pantallas y avisos. */
  etiqueta: string;
  plural: string;
  /** Campo que sirve de folio o nombre corto al listar (para no mostrar un id pelón). */
  campoFolio: string | null;
  /** Campos cuyo antes y después se guardan en el expediente. */
  camposSeguidos: readonly string[];
  /** Otras formas con que el código o la bitácora lo han escrito. */
  variantes: readonly string[];
  /** A dónde se abre en la web (`{id}` se sustituye). */
  ruta: string | null;
  /** Lista roja: dinero, nómina, minutos, CFDI, bajas. Ninguna regla ni IA lo modifica. */
  rojo?: boolean;
};

const tipo = (t: TipoRegistro): TipoRegistro => t;

export const TIPOS_REGISTRO = {
  Activity: tipo({
    clave: 'Activity', etiqueta: 'actividad', plural: 'actividades', campoFolio: 'anNumber',
    camposSeguidos: ['estatus', 'responsableId', 'titulo', 'prioridad', 'fechaMaxima', 'fechaEntregaEsperada', 'periodoInicio', 'periodoFin', 'tiempoEstimadoMin', 'complejidad', 'projectId', 'clientId'],
    variantes: ['ACTIVITY', 'activity', 'activities', 'actividad', 'actividades'],
    ruta: '/erp/actividades/{id}',
  }),
  Cotizacion: tipo({
    clave: 'Cotizacion', etiqueta: 'cotización', plural: 'cotizaciones', campoFolio: 'quoteNumber',
    camposSeguidos: ['status', 'total', 'subtotal', 'validUntil', 'salesClientId', 'clientName', 'revision', 'currency', 'conIva'],
    variantes: ['COTIZACION', 'cotizacion', 'cotizaciones', 'quote', 'Quote'],
    ruta: '/erp/cotizaciones/{id}',
  }),
  OperationalProject: tipo({
    clave: 'OperationalProject', etiqueta: 'proyecto', plural: 'proyectos', campoFolio: 'title',
    camposSeguidos: ['status', 'title', 'startDate', 'endDate', 'actualEndDate', 'responsableId', 'clientId', 'siteCount', 'budgetAmount'],
    variantes: ['project', 'Project', 'PROJECT', 'proyecto', 'proyectos', 'operational-project'],
    ruta: '/erp/proyectos/{id}',
  }),
  ServiceClient: tipo({
    clave: 'ServiceClient', etiqueta: 'cliente', plural: 'clientes', campoFolio: 'name',
    camposSeguidos: ['name', 'isActive', 'contactName', 'contactEmail', 'contactPhone', 'accountCode'],
    variantes: ['client', 'Client', 'CLIENT', 'cliente', 'clientes', 'service-client'],
    ruta: '/erp/clientes/{id}',
  }),
  VehicleAsset: tipo({
    clave: 'VehicleAsset', etiqueta: 'vehículo', plural: 'vehículos', campoFolio: 'placas',
    camposSeguidos: ['estatus', 'activo', 'assignedToId', 'placas', 'nombre'],
    variantes: ['vehicle', 'Vehicle', 'VEHICLE', 'vehiculo', 'vehiculos'],
    ruta: '/erp/vehiculos/{id}',
  }),
  Viatico: tipo({
    clave: 'Viatico', etiqueta: 'viático', plural: 'viáticos', campoFolio: null,
    camposSeguidos: ['estatus', 'approvalStep', 'montoSolicitado', 'montoAprobado', 'montoComprobado', 'usuarioId'],
    variantes: ['VIATICO', 'viatico', 'viaticos'],
    ruta: '/erp/viaticos/{id}', rojo: true,
  }),
  Expense: tipo({
    clave: 'Expense', etiqueta: 'gasto', plural: 'gastos', campoFolio: 'concepto',
    camposSeguidos: ['estatusPago', 'montoSolicitado', 'categoria', 'usuarioId'],
    variantes: ['EXPENSE', 'expense', 'expenses', 'gasto', 'gastos'],
    ruta: '/erp/gastos/{id}', rojo: true,
  }),
  EmployeePayment: tipo({
    clave: 'EmployeePayment', etiqueta: 'pago de nómina', plural: 'pagos de nómina', campoFolio: null,
    camposSeguidos: ['status', 'amount', 'paidAt'],
    variantes: ['employee-payment', 'pago', 'nomina'],
    ruta: null, rojo: true,
  }),
  User: tipo({
    clave: 'User', etiqueta: 'persona', plural: 'personas', campoFolio: 'nombre',
    camposSeguidos: ['isActive', 'estadoRRHH', 'roleKey', 'managerId', 'puesto', 'departmentId'],
    variantes: ['USER', 'user', 'users', 'usuario', 'usuarios', 'persona'],
    ruta: '/erp/personal/{id}', rojo: true,
  }),
} as const satisfies Record<string, TipoRegistro>;

export type ClaveTipo = keyof typeof TIPOS_REGISTRO;
export const CLAVES_TIPO = Object.keys(TIPOS_REGISTRO) as ClaveTipo[];

const sinAcentos = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const llave = (s: string): string => sinAcentos(s).trim().toLowerCase().replace(/[\s_]+/g, '-');

const INDICE: Map<string, ClaveTipo> = (() => {
  const mapa = new Map<string, ClaveTipo>();
  for (const clave of CLAVES_TIPO) {
    const t: TipoRegistro = TIPOS_REGISTRO[clave];
    for (const forma of [clave, t.etiqueta, t.plural, ...t.variantes]) {
      const k = llave(forma);
      const previo = mapa.get(k);
      if (previo && previo !== clave) throw new Error(`tipos-registro: «${forma}» está en ${previo} y en ${clave}`);
      mapa.set(k, clave);
    }
  }
  return mapa;
})();

/** Cualquier forma de escribir el tipo → su clave única; `null` si no está en el catálogo. */
export function normalizarTipo(texto: unknown): ClaveTipo | null {
  if (typeof texto !== 'string' || !texto.trim()) return null;
  return INDICE.get(llave(texto)) ?? null;
}

export function tipoRegistro(texto: unknown): TipoRegistro | null {
  const clave = normalizarTipo(texto);
  return clave ? TIPOS_REGISTRO[clave] : null;
}

/** ¿Un motor automático (regla, IA) puede escribir en este tipo? Lo desconocido tampoco: falla cerrado. */
export function permiteEscrituraAutomatica(texto: unknown): boolean {
  const t = tipoRegistro(texto);
  return Boolean(t && !t.rojo);
}

/** La dirección de la web para abrir un registro, o `null`. */
export function rutaDeRegistro(texto: unknown, id: number): string | null {
  const t = tipoRegistro(texto);
  if (!t?.ruta || !Number.isInteger(id) || id <= 0) return null;
  return t.ruta.replace('{id}', String(id));
}
