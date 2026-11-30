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

/**
 * Qué clase de valor guarda un campo seguido. De ella depende cómo se escribe en el historial:
 * - `instante`: fecha con hora, en hora de México («sáb 28 nov, 6:00 p.m.»).
 * - `dia`: día sin hora («sáb 28 nov»); un día guardado a medianoche UTC se lee tal cual, sin pasarlo a México.
 * - `minutos`: «45 min», «7 h», «7 h 30 min».
 * - `dinero`: «$1,234.50». Quien no ve montos no ve estos campos.
 * - `booleano`: «Sí» / «No».
 * - `estado` y `opcion`: un código o una palabra de una lista; sale con la primera en mayúscula, o con el texto de `valores`.
 * - `persona`, `proyecto`, `cliente`, `clienteVentas`, `departamento`: un id que se cambia por su nombre.
 * - `numero` y `texto`: tal cual.
 */
export type ClaseValor =
  | 'texto'
  | 'numero'
  | 'booleano'
  | 'estado'
  | 'opcion'
  | 'instante'
  | 'dia'
  | 'minutos'
  | 'dinero'
  | 'persona'
  | 'proyecto'
  | 'cliente'
  | 'clienteVentas'
  | 'departamento';

/** Cómo se llama y cómo se escribe un campo seguido. */
export type CampoDeRegistro = {
  /** Lo que ve la gente arriba de «antes → después»: «Entrega», «Estado», «La lleva». */
  etiqueta: string;
  /** Artículo con el que se nombra: «cambió la entrega», «cambió el estado». */
  articulo: 'el' | 'la' | 'los' | 'las';
  clase: ClaseValor;
  /** Lo que sigue a «cambió» cuando artículo y etiqueta no alcanzan («quién la lleva»). */
  frase?: string;
  /** Código guardado → texto para mostrar (`DRAFT` → «Borrador»). Lo que no esté aquí sale con la primera en mayúscula. */
  valores?: Readonly<Record<string, string>>;
};

export type TipoRegistro = {
  /** Clave única. Es el nombre del modelo de Prisma. */
  clave: string;
  /** Género de «la actividad», «el proyecto»: decide «la creó» o «lo creó» en los títulos del historial. */
  genero: 'f' | 'm';
  /** Cómo se le dice en singular y en plural, para pantallas y avisos. */
  etiqueta: string;
  plural: string;
  /** Campo que sirve de folio o nombre corto al listar (para no mostrar un id pelón). */
  campoFolio: string | null;
  /** Campos cuyo antes y después se guardan en el expediente. */
  camposSeguidos: readonly string[];
  /** Una entrada por cada campo seguido, con su etiqueta y su clase de valor (la prueba lo exige). */
  campos: Readonly<Record<string, CampoDeRegistro>>;
  /**
   * Campos seguidos que no son columnas de este modelo sino de OTRO que se edita en otra pantalla y se lee aquí:
   * campo → modelo de Prisma donde existe (la prueba lo comprueba contra el esquema). Solo para historiales que se
   * muestran con la clave de este tipo pero que alimenta más de un modelo.
   */
  camposAnexos?: Readonly<Record<string, string>>;
  /** Otras formas con que el código o la bitácora lo han escrito. */
  variantes: readonly string[];
  /**
   * A dónde se abre en la web (`{id}` se sustituye por el id del registro de ESTE tipo). `null` si ninguna pantalla
   * abre el registro por ese id (un enlace con otro id abriría otro registro o daría 404).
   */
  ruta: string | null;
  /** Lista roja: dinero, nómina, minutos, CFDI, bajas. Ninguna regla ni IA lo modifica. */
  rojo?: boolean;
};

const tipo = (t: TipoRegistro): TipoRegistro => t;

/** Atajo para escribir un campo seguido: artículo, etiqueta, clase y, si hace falta, su frase o sus textos. */
const campo = (
  articulo: CampoDeRegistro['articulo'],
  etiqueta: string,
  clase: ClaseValor,
  extra: Pick<CampoDeRegistro, 'frase' | 'valores'> = {},
): CampoDeRegistro => ({ etiqueta, articulo, clase, ...extra });

export const TIPOS_REGISTRO = {
  Activity: tipo({
    clave: 'Activity', genero: 'f', etiqueta: 'actividad', plural: 'actividades', campoFolio: 'anNumber',
    camposSeguidos: ['estatus', 'responsableId', 'titulo', 'prioridad', 'fechaMaxima', 'fechaEntregaEsperada', 'periodoInicio', 'periodoFin', 'tiempoEstimadoMin', 'complejidad', 'projectId', 'clientId'],
    campos: {
      estatus: campo('el', 'Estado', 'estado'),
      responsableId: campo('la', 'La lleva', 'persona', { frase: 'quién la lleva' }),
      titulo: campo('el', 'Título', 'texto'),
      prioridad: campo('la', 'Prioridad', 'opcion'),
      fechaMaxima: campo('la', 'Entrega', 'instante'),
      fechaEntregaEsperada: campo('la', 'Entrega', 'instante'),
      periodoInicio: campo('el', 'Día', 'dia'),
      periodoFin: campo('el', 'Día', 'dia'),
      tiempoEstimadoMin: campo('el', 'Tiempo', 'minutos'),
      complejidad: campo('la', 'Complejidad', 'opcion'),
      projectId: campo('el', 'Proyecto', 'proyecto'),
      clientId: campo('el', 'Cliente', 'cliente'),
    },
    variantes: ['ACTIVITY', 'activity', 'activities', 'actividad', 'actividades'],
    ruta: '/erp/actividades/{id}',
  }),
  Cotizacion: tipo({
    clave: 'Cotizacion', genero: 'f', etiqueta: 'cotización', plural: 'cotizaciones', campoFolio: 'quoteNumber',
    camposSeguidos: ['status', 'total', 'subtotal', 'validUntil', 'salesClientId', 'clientName', 'revision', 'currency', 'conIva'],
    campos: {
      status: campo('el', 'Estado', 'estado', {
        valores: { DRAFT: 'Borrador', SENT: 'Enviada', APPROVED: 'Aprobada', REJECTED: 'Rechazada', EXPIRED: 'Vencida' },
      }),
      total: campo('el', 'Total', 'dinero'),
      subtotal: campo('el', 'Subtotal', 'dinero'),
      validUntil: campo('la', 'Vigencia', 'dia'),
      salesClientId: campo('el', 'Cliente', 'clienteVentas'),
      clientName: campo('el', 'Cliente', 'texto'),
      revision: campo('la', 'Revisión', 'numero'),
      currency: campo('la', 'Moneda', 'texto'),
      conIva: campo('el', 'Con IVA', 'booleano', { frase: 'si lleva IVA' }),
    },
    variantes: ['COTIZACION', 'cotizacion', 'cotizaciones', 'quote', 'Quote'],
    ruta: '/erp/cotizaciones/{id}',
  }),
  OperationalProject: tipo({
    clave: 'OperationalProject', genero: 'm', etiqueta: 'proyecto', plural: 'proyectos', campoFolio: 'title',
    camposSeguidos: ['status', 'title', 'startDate', 'endDate', 'actualEndDate', 'responsableId', 'clientId', 'siteCount', 'budgetAmount'],
    campos: {
      status: campo('el', 'Estado', 'estado', {
        valores: { ACTIVE: 'Activo', ON_HOLD: 'En pausa', COMPLETED: 'Completado', PLANNED: 'Planeado', CANCELLED: 'Cancelado' },
      }),
      title: campo('el', 'Nombre', 'texto'),
      startDate: campo('el', 'Inicio', 'dia'),
      endDate: campo('el', 'Fin', 'dia'),
      actualEndDate: campo('el', 'Fin real', 'dia'),
      responsableId: campo('la', 'Lo lleva', 'persona', { frase: 'quién lo lleva' }),
      clientId: campo('el', 'Cliente', 'cliente'),
      siteCount: campo('los', 'Sitios', 'numero'),
      budgetAmount: campo('el', 'Presupuesto', 'dinero'),
    },
    variantes: ['project', 'Project', 'PROJECT', 'proyecto', 'proyectos', 'operational-project'],
    ruta: '/erp/proyectos/{id}',
  }),
  // El historial del cliente tiene DOS fuentes: el cliente de operación (`ServiceClient`: nombre, activo, contacto,
  // código de cuenta) y la ficha del padrón (`SalesClient`: razón social, RFC, datos fiscales y de facturación, estado,
  // encargado), que es lo que se corrige en «Editar datos». La ficha de la web muestra el historial de este tipo con el
  // id del cliente de operación, así que las dos fuentes se anotan aquí. Cada campo del padrón lleva su propia clave y
  // su propia etiqueta (no se disfrazan de campos de operación, que no cambian). `name` está en los dos modelos y
  // significa lo mismo para quien lee: el nombre del cliente. Las notas y el sitio web no se siguen.
  ServiceClient: tipo({
    clave: 'ServiceClient', genero: 'm', etiqueta: 'cliente', plural: 'clientes', campoFolio: 'name',
    camposSeguidos: [
      'name', 'isActive', 'contactName', 'contactEmail', 'contactPhone', 'accountCode',
      'legalName', 'taxId', 'fiscalAddress', 'fiscalZipCode', 'fiscalRegime', 'billingEmail', 'billingPhone', 'industry', 'status', 'ownerId',
    ],
    campos: {
      name: campo('el', 'Nombre', 'texto'),
      isActive: campo('el', 'Activo', 'booleano', { frase: 'si está activo' }),
      contactName: campo('el', 'Contacto', 'texto'),
      contactEmail: campo('el', 'Correo', 'texto'),
      contactPhone: campo('el', 'Teléfono', 'texto'),
      accountCode: campo('el', 'Código de cuenta', 'texto'),
      legalName: campo('la', 'Razón social', 'texto'),
      // Con `frase` para que el título diga «cambió el RFC» y no «cambió el rfc».
      taxId: campo('el', 'RFC', 'texto', { frase: 'el RFC' }),
      fiscalAddress: campo('la', 'Dirección fiscal', 'texto'),
      fiscalZipCode: campo('el', 'Código postal fiscal', 'texto'),
      fiscalRegime: campo('el', 'Régimen fiscal', 'texto'),
      billingEmail: campo('el', 'Correo de facturación', 'texto'),
      billingPhone: campo('el', 'Teléfono de facturación', 'texto'),
      industry: campo('el', 'Giro', 'texto'),
      status: campo('el', 'Estado en el padrón', 'estado'),
      ownerId: campo('el', 'Encargado', 'persona', { frase: 'quién lo lleva' }),
    },
    camposAnexos: {
      legalName: 'SalesClient', taxId: 'SalesClient', fiscalAddress: 'SalesClient', fiscalZipCode: 'SalesClient',
      fiscalRegime: 'SalesClient', billingEmail: 'SalesClient', billingPhone: 'SalesClient', industry: 'SalesClient',
      status: 'SalesClient', ownerId: 'SalesClient',
    },
    variantes: ['client', 'Client', 'CLIENT', 'cliente', 'clientes', 'service-client'],
    // Sin ruta a propósito. `/erp/clientes/{id}` abre un cliente del PADRÓN (`SalesClient`: la pantalla pide
    // `ventas/clientes/{id}`) y el id de este tipo es el del cliente de OPERACIÓN (`ServiceClient`): con él abriría
    // OTRO cliente o daría 404: son dos tablas con ids propios (el 29-11-2026, 33 de los 42 clientes de producción
    // tenían un id distinto en cada una). No hay otra pantalla que abra un cliente de operación por su id, y pasar de
    // uno a otro pide una consulta (`SalesClient.serviceClientId`) que esta función no hace. Quien quiera enlazar debe
    // llevar el id del padrón.
    ruta: null,
  }),
  VehicleAsset: tipo({
    clave: 'VehicleAsset', genero: 'm', etiqueta: 'vehículo', plural: 'vehículos', campoFolio: 'placas',
    camposSeguidos: ['estatus', 'activo', 'assignedToId', 'placas', 'nombre'],
    campos: {
      estatus: campo('el', 'Estado', 'estado'),
      activo: campo('el', 'Activo', 'booleano', { frase: 'si está activo' }),
      assignedToId: campo('el', 'Asignado a', 'persona', { frase: 'a quién está asignado' }),
      placas: campo('las', 'Placas', 'texto'),
      nombre: campo('el', 'Nombre', 'texto'),
    },
    variantes: ['vehicle', 'Vehicle', 'VEHICLE', 'vehiculo', 'vehiculos'],
    ruta: '/erp/vehiculos/{id}',
  }),
  Viatico: tipo({
    clave: 'Viatico', genero: 'm', etiqueta: 'viático', plural: 'viáticos', campoFolio: null,
    camposSeguidos: ['estatus', 'approvalStep', 'montoSolicitado', 'montoAprobado', 'montoComprobado', 'usuarioId'],
    campos: {
      estatus: campo('el', 'Estado', 'estado'),
      approvalStep: campo('el', 'Paso de aprobación', 'numero'),
      montoSolicitado: campo('el', 'Monto solicitado', 'dinero'),
      montoAprobado: campo('el', 'Monto aprobado', 'dinero'),
      montoComprobado: campo('el', 'Monto comprobado', 'dinero'),
      usuarioId: campo('la', 'Persona', 'persona'),
    },
    variantes: ['VIATICO', 'viatico', 'viaticos'],
    // No hay pantalla de un viático: la lista abre el que lleva `?id=` (la bandeja de aprobaciones enlaza así).
    ruta: '/erp/finance/viatics?id={id}', rojo: true,
  }),
  Expense: tipo({
    clave: 'Expense', genero: 'm', etiqueta: 'gasto', plural: 'gastos', campoFolio: 'concepto',
    camposSeguidos: ['estatusPago', 'montoSolicitado', 'categoria', 'usuarioId'],
    campos: {
      estatusPago: campo('el', 'Estado del pago', 'estado'),
      montoSolicitado: campo('el', 'Monto solicitado', 'dinero'),
      categoria: campo('la', 'Categoría', 'opcion'),
      usuarioId: campo('la', 'Persona', 'persona'),
    },
    variantes: ['EXPENSE', 'expense', 'expenses', 'gasto', 'gastos'],
    // No hay pantalla de un gasto: la lista lo marca con `?highlight=` («Mostrando el gasto #id desde un enlace directo»).
    ruta: '/erp/finance/expenses?highlight={id}', rojo: true,
  }),
  EmployeePayment: tipo({
    clave: 'EmployeePayment', genero: 'm', etiqueta: 'pago de nómina', plural: 'pagos de nómina', campoFolio: null,
    camposSeguidos: ['status', 'amount', 'paidAt'],
    campos: {
      status: campo('el', 'Estado', 'estado'),
      amount: campo('el', 'Monto', 'dinero'),
      paidAt: campo('la', 'Fecha de pago', 'instante'),
    },
    variantes: ['employee-payment', 'pago', 'nomina'],
    ruta: null, rojo: true,
  }),
  User: tipo({
    clave: 'User', genero: 'f', etiqueta: 'persona', plural: 'personas', campoFolio: 'nombre',
    camposSeguidos: ['isActive', 'estadoRRHH', 'roleKey', 'managerId', 'puesto', 'departmentId'],
    campos: {
      isActive: campo('el', 'Activo', 'booleano', { frase: 'si está activa' }),
      estadoRRHH: campo('el', 'Estado en RH', 'estado'),
      roleKey: campo('el', 'Rol', 'opcion'),
      managerId: campo('el', 'Jefe', 'persona'),
      puesto: campo('el', 'Puesto', 'texto'),
      departmentId: campo('el', 'Departamento', 'departamento'),
    },
    variantes: ['USER', 'user', 'users', 'usuario', 'usuarios', 'persona'],
    // La ficha de la persona vive en `/erp/hr/[id]`; `/erp/personal/{id}` no existe.
    ruta: '/erp/hr/{id}', rojo: true,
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

/**
 * Los campos seguidos de un tipo que vienen de OTRO modelo (`camposAnexos`). Son datos de otra pantalla con su propia
 * puerta: quien ve el historial por la puerta del propio tipo no los ve (ver `tambienPor` en `acceso-registro.ts`).
 */
export function camposAnexosDe(texto: unknown): readonly string[] {
  return Object.keys(tipoRegistro(texto)?.camposAnexos ?? {});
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
