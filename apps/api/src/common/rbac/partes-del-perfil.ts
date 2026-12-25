import type { RoleKey } from './roles.v2.js';

/**
 * Partes del perfil: lo que se le puede quitar a una persona sin cambiarle el puesto (Adam, 25-12-2026: «que vea todo lo
 * que tiene un rol de arquitecto menos diseño de cámaras»).
 *
 * Solo restan. Lo que está en `User.partesOcultas` sale del menú (web y apps), la página contesta «Sin acceso» y su API
 * responde 403 (`partes-ocultas.interceptor.ts`). Lo que un puesto no trae no se puede agregar por aquí.
 *
 * Inicio, Actividades, Asistencias, Chat, Avisos y Mi perfil no están en la lista: son el trabajo de todos.
 */
export type ParteDelPerfil = {
  id: string;
  /** Como se llama en el menú. */
  etiqueta: string;
  ayuda: string;
  /** Otras formas de decirlo, sin acentos: para entender el pedido cuando la IA no contesta. */
  dichos: string[];
  /** Los puestos cuyo menú la trae. `partes-del-perfil.spec.ts` lo compara con la matriz y con la lectura de cada módulo. */
  roles: RoleKey[];
  /** Claves del menú de la web y de las apps que se van con ella. */
  web: string[];
  app: string[];
  /** Rutas de la API que dejan de contestarle. */
  api: string[];
  /** De esas rutas, las que siguen porque viven dentro de Actividades. */
  siguen?: string[];
};

const DIRECCION_Y_OBRA: RoleKey[] = ['arquitecto', 'dir_operaciones', 'dir_admin', 'coord_admin', 'administrativo', 'coord_operaciones'];
const COTIZAN: RoleKey[] = [...DIRECCION_Y_OBRA, 'enc_soporte', 'coord_ventas', 'vendedor'];
const CAMPO: RoleKey[] = ['ing_campo', 'ing_soporte', 'enc_soporte'];
const TODOS: RoleKey[] = [...DIRECCION_Y_OBRA, ...CAMPO, 'coord_ventas', 'vendedor', 'lider_diseno', 'disenador', 'rh', 'contabilidad'];
const menos = (lista: RoleKey[], ...fuera: RoleKey[]) => lista.filter((r) => !fuera.includes(r));

export const PARTES_DEL_PERFIL: readonly ParteDelPerfil[] = [
  {
    id: 'erp-proyectos',
    etiqueta: 'Proyectos',
    ayuda: 'Fechas, cronograma, equipo y documentos de cada proyecto',
    dichos: ['proyectos', 'proyecto', 'obras'],
    roles: [...DIRECCION_Y_OBRA, 'coord_ventas'],
    web: ['erp-proyectos', 'activities-projects'],
    app: ['erp-proyectos'],
    api: ['/api/proyectos'],
  },
  {
    id: 'erp-videovigilancia',
    etiqueta: 'Diseños de cámaras',
    ayuda: 'Cámaras sobre el plano, cobertura y propuesta',
    dichos: ['diseno de camaras', 'disenos de camaras', 'disenar camaras', 'diseno de cctv', 'videovigilancia', 'camaras', 'cctv'],
    roles: menos(COTIZAN, 'vendedor'),
    web: ['erp-videovigilancia'],
    app: ['erp-videovigilancia'],
    api: ['/api/cctv-disenos'],
  },
  {
    id: 'erp-servicios',
    etiqueta: 'Servicios',
    ayuda: 'Clientes con sucursales, tickets y visitas',
    dichos: ['servicios', 'servicio', 'tickets'],
    roles: [...menos(DIRECCION_Y_OBRA, 'arquitecto'), ...CAMPO],
    web: ['erp-servicios', 'activities-services'],
    app: ['erp-servicios'],
    api: ['/api/servicios'],
  },
  {
    id: 'erp-operativo',
    etiqueta: 'Operativo',
    ayuda: 'Clientes finales y tareas de la oficina',
    dichos: ['operativo', 'clientes finales'],
    roles: COTIZAN,
    web: ['erp-operativo'],
    app: ['erp-operativo'],
    api: ['/api/operativo'],
  },
  {
    id: 'erp-ventas',
    etiqueta: 'Ventas',
    ayuda: 'Prospectos y embudo',
    dichos: ['ventas', 'prospectos', 'embudo'],
    roles: ['dir_operaciones', 'dir_admin', 'coord_ventas', 'vendedor'],
    web: ['erp-ventas'],
    app: ['erp-ventas'],
    api: ['/api/crm'],
  },
  {
    id: 'erp-cotizaciones',
    etiqueta: 'Cotizaciones',
    ayuda: 'Hacer, enviar y seguir propuestas',
    dichos: ['cotizaciones', 'cotizacion', 'cotizar', 'propuestas'],
    // La contadora las abre en la app.
    roles: [...COTIZAN, 'contabilidad'],
    web: ['erp-cotizaciones', 'crm-quotes'],
    app: ['erp-cotizaciones', 'cotizaciones'],
    api: ['/api/cotizaciones', '/api/ventas/cotizaciones'],
  },
  {
    id: 'erp-documentos',
    etiqueta: 'Documentos',
    ayuda: 'Cartas, oficios e informes',
    dichos: ['documentos', 'cartas', 'oficios'],
    roles: COTIZAN,
    web: ['erp-documentos'],
    app: ['erp-documentos'],
    api: ['/api/documentos'],
  },
  {
    id: 'erp-almacen',
    etiqueta: 'Almacén',
    ayuda: 'Inventario, entradas, salidas y compras',
    dichos: ['almacen', 'inventario', 'compras', 'existencias'],
    roles: DIRECCION_Y_OBRA,
    web: ['erp-almacen', 'warehouse', 'procurement'],
    app: ['erp-almacen', 'warehouse', 'stock', 'procurement'],
    api: ['/api/stock', '/api/warehouse', '/api/procurement'],
  },
  {
    id: 'erp-herramientas',
    etiqueta: 'Herramientas',
    ayuda: 'Pedir herramienta o material y ver su kit',
    dichos: ['herramientas', 'herramienta', 'kit'],
    roles: TODOS,
    web: ['erp-herramientas', 'ops-tools'],
    app: ['erp-herramientas', 'tools'],
    // Pedir material vive en la misma página, aunque sea del almacén.
    api: ['/api/tool-requests', '/api/stock/material'],
  },
  {
    id: 'erp-vehiculos',
    etiqueta: 'Vehículos',
    ayuda: 'Pedir un vehículo, entregarlo y recibirlo',
    dichos: ['vehiculos', 'vehiculo', 'autos', 'coches', 'camionetas', 'carros'],
    roles: menos(TODOS, 'rh'),
    web: ['erp-vehiculos', 'ops-vehicles', 'ops-my-vehicles'],
    app: ['erp-vehiculos', 'vehicles', 'my-vehicles'],
    api: ['/api/vehicles'],
    siguen: ['/api/vehicles/por-actividad/*', '/api/vehicles/captura-guiada'],
  },
  {
    id: 'viatics-admin',
    etiqueta: 'Viáticos',
    ayuda: 'Pedir, repartir y comprobar viáticos',
    dichos: ['viaticos', 'viatico'],
    roles: menos(TODOS, 'rh'),
    web: ['viatics-admin', 'gestion-viaticos', 'ops-viatics', 'ops-my-viatics'],
    app: ['viatics', 'my-viatics', 'gestion-viaticos'],
    api: ['/api/viatics', '/api/gestion-viaticos'],
  },
  {
    id: 'expenses-admin',
    etiqueta: 'Gastos',
    ayuda: 'Capturar y autorizar gastos',
    dichos: ['gastos', 'caja chica'],
    roles: ['dir_admin', 'coord_admin', 'administrativo', 'contabilidad'],
    web: ['expenses-admin', 'erp-gastos'],
    app: ['expenses', 'erp-gastos'],
    api: ['/api/expenses'],
  },
  {
    id: 'employee-payments',
    etiqueta: 'Nómina',
    ayuda: 'Control semanal y pagos al personal',
    dichos: ['nomina', 'sueldos', 'pagos al personal'],
    roles: ['dir_admin', 'rh'],
    web: ['employee-payments', 'erp-pagos-empleados'],
    app: ['employee-payments', 'erp-pagos-empleados'],
    api: ['/api/employee-payments'],
  },
  {
    id: 'erp-contabilidad',
    etiqueta: 'Contabilidad',
    ayuda: 'Cobrar, pagar, bancos y cierre del mes',
    dichos: ['contabilidad', 'bancos', 'polizas'],
    roles: ['dir_admin', 'coord_admin', 'contabilidad'],
    web: ['erp-contabilidad', 'accounting', 'banking'],
    app: ['accounting', 'banking'],
    api: ['/api/accounting'],
  },
  {
    id: 'invoicing',
    etiqueta: 'Facturación',
    ayuda: 'Facturas, notas de crédito y complementos',
    dichos: ['facturacion', 'facturas', 'factura'],
    roles: ['dir_admin', 'administrativo', 'contabilidad'],
    web: ['invoicing'],
    app: ['invoicing'],
    api: ['/api/accounting/invoices'],
  },
  {
    id: 'erp-costos',
    etiqueta: 'Costos',
    ayuda: 'Costo real por proyecto y tarifas',
    dichos: ['costos', 'costo', 'tarifas'],
    roles: [...DIRECCION_Y_OBRA, 'enc_soporte', 'contabilidad'],
    web: ['erp-costos'],
    app: ['erp-costos'],
    api: ['/api/costos'],
  },
  {
    id: 'approvals',
    etiqueta: 'Aprobaciones',
    ayuda: 'Lo que espera su visto bueno',
    dichos: ['aprobaciones', 'aprobar', 'autorizaciones'],
    roles: [...DIRECCION_Y_OBRA, 'coord_ventas', 'rh', 'contabilidad'],
    web: ['approvals', 'erp-aprobaciones'],
    app: ['approvals', 'erp-aprobaciones'],
    api: ['/api/workflow'],
  },
  {
    id: 'supervision',
    etiqueta: 'Supervisión',
    ayuda: 'Plan de mañana y cierre del día, si lleva gente o un proyecto',
    dichos: ['supervision', 'plan de manana', 'cierre del dia'],
    roles: TODOS,
    web: ['supervision'],
    app: ['supervision'],
    api: ['/api/supervision'],
  },
  {
    id: 'kpis-equipo',
    etiqueta: 'Desempeño',
    ayuda: 'Ranking contra lo planeado',
    dichos: ['desempeno', 'ranking', 'kpis', 'indicadores'],
    roles: TODOS,
    web: ['kpis-equipo'],
    app: ['kpis-equipo'],
    api: ['/api/desempeno'],
  },
  {
    id: 'reuniones',
    etiqueta: 'Reuniones',
    ayuda: 'Agenda, minutas y acuerdos',
    dichos: ['reuniones', 'juntas', 'minutas'],
    roles: TODOS,
    web: ['reuniones'],
    app: ['reuniones'],
    api: ['/api/reuniones', '/api/grabaciones-reuniones'],
  },
  {
    id: 'erp-organigrama',
    etiqueta: 'Organigrama',
    ayuda: 'Quién le reporta a quién',
    dichos: ['organigrama'],
    roles: TODOS,
    web: ['erp-organigrama', 'orgchart'],
    app: ['erp-organigrama', 'orgchart'],
    api: ['/api/users/orgchart'],
  },
  {
    id: 'hr',
    etiqueta: 'Plantilla',
    ayuda: 'Expedientes del personal',
    dichos: ['plantilla', 'expedientes', 'recursos humanos'],
    roles: ['dir_admin', 'coord_admin', 'rh'],
    web: ['hr', 'kpis-hr'],
    app: ['hr', 'kpis-hr'],
    api: ['/api/hr'],
  },
  {
    id: 'fines',
    etiqueta: 'Incidencias y sanciones',
    ayuda: 'Faltas, retardos y medidas',
    dichos: ['incidencias', 'sanciones', 'multas'],
    roles: ['dir_admin', 'rh'],
    web: ['fines'],
    app: ['fines'],
    api: ['/api/hr/incidencias', '/api/fines'],
  },
  {
    id: 'users',
    etiqueta: 'Usuarios',
    ayuda: 'Cuentas, puestos y accesos',
    dichos: ['usuarios', 'cuentas'],
    roles: ['dir_admin'],
    web: ['users'],
    app: ['users'],
    api: ['/api/roles', '/api/users/iam', '/api/users/roles'],
  },
  {
    id: 'executive',
    etiqueta: 'Vista ejecutiva',
    ayuda: 'Tablero de dirección',
    dichos: ['vista ejecutiva', 'tablero ejecutivo', 'ejecutivo'],
    roles: ['dir_operaciones', 'dir_admin'],
    web: ['executive', 'bi'],
    app: ['executive', 'bi', 'analytics'],
    api: ['/api/executive'],
  },
];

const POR_ID = new Map(PARTES_DEL_PERFIL.map((p) => [p.id, p]));

export function parteDelPerfil(id: string | null | undefined): ParteDelPerfil | null {
  return POR_ID.get(String(id ?? '')) ?? null;
}

/** Las que trae ese puesto: lo único que se le puede quitar. */
export function partesDelRol(roleKey: string | null | undefined): ParteDelPerfil[] {
  return PARTES_DEL_PERFIL.filter((p) => (p.roles as string[]).includes(String(roleKey ?? '')));
}

/** Lista guardada o recibida → ids que existen, sin repetir y en el orden del catálogo. */
export function limpiarPartesOcultas(valor: unknown): string[] {
  const pedidas = new Set(Array.isArray(valor) ? valor.map((v) => String(v ?? '').trim()) : []);
  return PARTES_DEL_PERFIL.filter((p) => pedidas.has(p.id)).map((p) => p.id);
}

/** Claves de menú que se van con esas partes. */
export function clavesDePartes(ocultas: readonly string[]): { web: string[]; app: string[] } {
  const partes = limpiarPartesOcultas(ocultas).map((id) => POR_ID.get(id)!);
  return { web: [...new Set(partes.flatMap((p) => p.web))], app: [...new Set(partes.flatMap((p) => p.app))] };
}

/** Quien entra, con lo que `JwtStrategy` lee de la base en cada petición. */
export type QuienTienePartes = { isSuperAdmin?: boolean; superadmin?: boolean; partesOcultas?: readonly string[] | null } | null | undefined;

export function tieneOculta(quien: QuienTienePartes, id: string): boolean {
  if (!quien || quien.isSuperAdmin || quien.superadmin) return false;
  return Boolean(quien.partesOcultas?.includes(id));
}

const cubre = (base: string, ruta: string) => ruta === base || ruta.startsWith(`${base}/`);

function sigue(patron: string, ruta: string): boolean {
  return patron.endsWith('/*') ? ruta.startsWith(patron.slice(0, -1)) : ruta === patron;
}

/** De qué parte es una ruta de la API: gana la más específica (Facturación vive dentro de Contabilidad). */
export function parteDeRuta(ruta: string): ParteDelPerfil | null {
  let mejor: { parte: ParteDelPerfil; largo: number } | null = null;
  for (const parte of PARTES_DEL_PERFIL) {
    for (const base of parte.api) {
      if (cubre(base, ruta) && (!mejor || base.length > mejor.largo)) mejor = { parte, largo: base.length };
    }
  }
  if (!mejor || mejor.parte.siguen?.some((p) => sigue(p, ruta))) return null;
  return mejor.parte;
}
