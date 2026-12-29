/**
 * Quién puede ver (y comentar) el historial de UN registro.
 *
 * El historial lo ve quien puede abrir el registro: la regla es la del detalle de cada módulo, no la de la bitácora.
 * No se llama a los servicios de esos módulos (cada lectura trae decenas de relaciones solo para decir sí o no): se
 * reutiliza lo que decide el detalle —la matriz de URL del rol, los permisos que declara el controlador, y la regla
 * por registro cuando la hay (`puedeVerDetalleActividad`, `assertCotizacionVisible`)— y la existencia se comprueba con
 * una consulta de solo el id y la empresa. La prueba compara los permisos de aquí con los decoradores reales.
 *
 * Lo que no se puede resolver sale como «no lo ve»: ante la duda, cerrado.
 */
import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { puedeVerDetalleActividad } from '../../activities/detalle-actividad-propia.js';
import { puedeVerCliente } from '../../ventas/client-access.js';
import { canAccessClientPadron } from '../../ventas/client-sectors.js';
import { PERMISSIONS } from '../permissions.js';
import { leerModoPiloto, type LectorSettings } from '../piloto/interruptor-piloto.js';
import { LEGACY_TO_V2, ROLES, type RoleKey } from '../rbac/roles.v2.js';
import { checkUrlAccess } from '../rbac/url-matrix.js';
import { TIPOS_REGISTRO, camposAnexosDe, type ClaveTipo } from '../registros/tipos-registro.js';
import { puedeVerPrecios, type Actor } from '../visibilidad/visibilidad.js';
import { accesoAlExpediente, esAdministradorConsola, type QuienConsulta } from './expediente.js';

/** El `req.user` de la sesión, con lo que miran las guardas de rol. */
export type UsuarioDeSesion = QuienConsulta & {
  /** El correo de la sesión: con él se decide el sector de clientes de quien lo tiene (`canAccessClientPadron`). */
  email?: string | null;
  roleKey?: string | null;
  orgRoleKey?: string | null;
  departmentId?: number | null;
  ingeniero?: boolean | null;
  vendedor?: boolean | null;
};

const logger = new Logger('ExpedienteAcceso');

export type AccesoRegistro =
  | {
      ver: true;
      verMontos: boolean;
      puedeComentar: boolean;
      /**
       * Campos del historial que esta persona NO ve, aunque vea el historial: entró por la puerta del propio registro y
       * esos datos son de otro modelo con su propia puerta (el padrón de clientes: RFC, datos fiscales y de facturación,
       * giro, estado y encargado). Quien consulta debe quitarlos de cada entrada, y una entrada que solo cambió estos
       * campos ni siquiera sale (ni el título delata que hubo un cambio). Ausente o vacío: ve todos.
       */
      ocultarCampos?: readonly string[];
    }
  /**
   * `lista-roja` y `sin-precios` se contestan con 403 (la persona sabe por qué); `no-visible` con 404 (no se
   * distingue «no existe» de «no es tuyo»).
   */
  | { ver: false; motivo: 'lista-roja' | 'sin-precios' | 'no-visible' };

/** Solo lo que hace falta de `VisibilidadService`. */
export type VisibilidadMinima = {
  assertCotizacionVisible(id: number, actor: Actor, companyId?: number | null): Promise<void>;
};

export type ReglaDeDetalle = {
  /** La ruta del detalle del registro: la matriz de URL del rol tiene que dejarla pasar. */
  ruta: (id: number) => string;
  /** Lo que declara `@RBAC({ permissions })` en el controlador del detalle (todos). */
  permissions?: readonly string[];
  /** Lo que declara `@RBAC({ anyPermissions })` (alguno). */
  anyPermissions?: readonly string[];
  /** La regla por registro que aplica el módulo después de las guardas. Sin ella, basta con las guardas. */
  porRegistro?: (contexto: {
    fila: Record<string, any>;
    id: number;
    user: UsuarioDeSesion;
    companyId: number;
    visibilidad: VisibilidadMinima | null | undefined;
  }) => Promise<boolean> | boolean;
  /**
   * Otra puerta que también abre este registro: la de las filas de OTRO modelo que lo muestran. Es el caso del
   * cliente: la ficha que la gente abre es la del padrón (`SalesClient`, `GET /ventas/clientes/:id`), y su historial
   * es el del cliente de operación (`ServiceClient`) al que está enlazada. Quien abre esa ficha ve el historial,
   * además de quien abre el detalle del propio registro. Nunca quita a nadie: solo suma una puerta que ya existe.
   */
  tambienPor?: {
    /** Las filas del otro modelo que muestran este registro, en la empresa. */
    buscar: (contexto: { prisma: unknown; id: number; companyId: number }) => Promise<ReadonlyArray<Record<string, any>>>;
    /** La regla del detalle de ESAS filas: su ruta (con su id), sus permisos y su regla por registro. */
    regla: ReglaDeDetalle;
    /**
     * Los campos del historial que son de ESE otro modelo (en el catálogo: `camposAnexos`). Solo los ve quien abre la
     * ficha del otro modelo o administra la consola: quien entra solo por la puerta del propio registro ve el
     * historial sin ellos. Así una puerta más ancha para un campo no le regala a la más estrecha datos que su
     * endpoint nunca le dio. Sin esta lista, las dos puertas ven lo mismo.
     */
    camposPropios?: readonly string[];
  };
};

/**
 * La ficha del padrón que la gente abre en `/erp/clientes/{id}` (`SalesClient`): lo que lee `GET /ventas/clientes/:id`.
 * Es la puerta de verdad al cliente para el personal de ventas y de coordinación, y es más ancha que la del cliente de
 * operación (`/service-clients/:id`), que pide soporte, mantenimiento, activos o consola.
 *
 * - Los permisos del controlador (alguno de ellos) y la matriz de URL del rol, igual que el detalle.
 * - `canAccessClientPadron`: la pantalla de la web manda a otra parte a quien no lleva ningún sector de clientes
 *   (por correo o por rol), aunque la API le contestara.
 * - `puedeVerCliente`: la regla que aplica `getClient` por registro (corporativo y proyecto, de toda la empresa; un
 *   comercial, su dueño, quien administra el padrón y quien lleva su sector).
 */
export const REGLA_FICHA_DEL_PADRON: ReglaDeDetalle = {
  ruta: (id) => `/api/ventas/clientes/${id}`,
  anyPermissions: [PERMISSIONS.SALES_VIEW, PERMISSIONS.PANEL_VENTAS, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE],
  porRegistro: ({ fila, user }) => canAccessClientPadron(user as never) && puedeVerCliente(fila as never, user as never),
};

/** Las fichas del padrón enlazadas a un cliente de operación (suele ser una). Solo lo que decide la regla de la ficha. */
async function fichasDelPadronDelCliente(contexto: { prisma: unknown; id: number; companyId: number }): Promise<Array<Record<string, any>>> {
  const delegado = (contexto.prisma as Record<string, any>)['salesClient'];
  if (!delegado) return [];
  const filas = await delegado.findMany({
    where: { serviceClientId: contexto.id, companyId: contexto.companyId },
    select: { id: true, ownerId: true, tipo: true, sectors: { select: { sector: true } } },
    take: 20,
  });
  return Array.isArray(filas) ? filas : [];
}

/**
 * La regla del detalle de cada tipo que la tiene. Los tipos de la lista roja no están aquí: solo los ven los
 * administradores. Un tipo que no esté aquí se queda con la regla de la bitácora (`audit.view`).
 *
 * - Actividad: `GET /activities/:id` (ver actividades o consola) y, para los roles que solo abren lo suyo, ser
 *   responsable, creador o parte del equipo.
 * - Cotización: `GET /cotizaciones/:id` (acceso a cotizaciones) y «quién ve qué»: quien la creó, a quien se la
 *   mandaron, participantes o con «ver todas».
 * - Proyecto: `GET /proyectos/:id`, la pantalla de `/erp/proyectos/{id}` (acceso a consola).
 * - Cliente: `GET /service-clients/:id` y, además, la ficha del padrón a la que está enlazado (ver `REGLA_FICHA_DEL_PADRON`).
 *   Quien entra solo por la primera no ve los datos del padrón del historial (`camposAnexos`: RFC, datos fiscales y de
 *   facturación, giro, estado, encargado): ese endpoint nunca se los dio.
 * - Vehículo: `GET /vehicles/flotilla/:id`.
 */
export const REGLAS_DE_DETALLE: Partial<Record<ClaveTipo, ReglaDeDetalle>> = {
  Activity: {
    ruta: (id) => `/api/activities/${id}`,
    anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN],
    porRegistro: ({ fila, user }) => puedeVerDetalleActividad(user as never, fila as never),
  },
  Cotizacion: {
    ruta: (id) => `/api/cotizaciones/${id}`,
    permissions: [PERMISSIONS.COTIZACIONES_ACCESS],
    porRegistro: async ({ id, user, companyId, visibilidad }) => {
      // Sin el servicio de «quién ve qué» no se puede asegurar: cerrado.
      if (!visibilidad) return false;
      try {
        await visibilidad.assertCotizacionVisible(id, user as unknown as Actor, companyId);
        return true;
      } catch (e) {
        if (e instanceof NotFoundException || e instanceof ForbiddenException) return false;
        throw e;
      }
    },
  },
  OperationalProject: {
    ruta: (id) => `/api/proyectos/${id}`,
    permissions: [PERMISSIONS.CONSOLE_ACCESS],
  },
  ServiceClient: {
    ruta: (id) => `/api/service-clients/${id}`,
    anyPermissions: [PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.SUPPORT_VIEW, PERMISSIONS.MAINTENANCE_VIEW, PERMISSIONS.ASSETS_VIEW],
    tambienPor: { buscar: fichasDelPadronDelCliente, regla: REGLA_FICHA_DEL_PADRON, camposPropios: camposAnexosDe('ServiceClient') },
  },
  VehicleAsset: {
    ruta: (id) => `/api/vehicles/flotilla/${id}`,
    anyPermissions: [PERMISSIONS.VEHICLES_VIEW, PERMISSIONS.VEHICLES_REQUEST, PERMISSIONS.VEHICLES_INVENTORY],
  },
};

/**
 * Interruptor del acceso por detalle a los historiales de DINERO (viáticos y gastos). Es un interruptor del Piloto
 * (`PUT /api/settings`, categoría `piloto`; solo la plataforma lo cambia):
 *
 * - `apagado` (sin fila: la posición de fábrica) o un valor ilegible: como hasta hoy. Estos dos tipos son de la lista
 *   roja y su historial lo ven solo los administradores de la consola.
 * - `observar`: se decide igual que hoy, pero se calcula además lo que diría la regla del detalle y, si la respuesta
 *   sería otra, queda una línea en el log (sin nombres ni correos: solo tipo, ids y número de persona).
 * - `activo`: lo ve quien puede abrir el detalle del registro (ver `REGLAS_DE_DETALLE_DINERO`) y los montos solo quien
 *   ve precios.
 */
export const CLAVE_ACCESO_DETALLE_DINERO = 'piloto.expediente.acceso_dinero';

/**
 * La regla del detalle de los tipos de dinero que NO son nómina ni personas. Viven aparte de `REGLAS_DE_DETALLE`
 * porque todavía no mandan: solo valen con `CLAVE_ACCESO_DETALLE_DINERO` en `activo`. Los tipos rojos que no están
 * aquí (pagos de nómina, personas) se quedan para administradores, pase lo que pase.
 *
 * - Viático: `GET /viatics/:id` (ver o administrar viáticos) y lo que decide `ViaticosService.findOne` por registro:
 *   quien no administra solo abre los suyos; quien administra, todos, o solo los de su departamento si tiene uno y su
 *   rol no es dirección, administración ni contabilidad.
 * - Gasto: `GET /expenses/:id` (ver contabilidad). `ExpensesService.findOne` no filtra por persona.
 */
export const REGLAS_DE_DETALLE_DINERO: Partial<Record<ClaveTipo, ReglaDeDetalle>> = {
  Viatico: {
    ruta: (id) => `/api/viatics/${id}`,
    anyPermissions: [PERMISSIONS.VIATICS_VIEW, PERMISSIONS.VIATICS_MANAGE],
    porRegistro: ({ fila, user }) => puedeVerDetalleViatico(user, fila),
  },
  Expense: {
    ruta: (id) => `/api/expenses/${id}`,
    permissions: [PERMISSIONS.CONTABILIDAD_VIEW],
  },
};

/** Lo que hay que leer del registro para aplicar su regla de detalle (más que solo el id). */
const SELECT_DETALLE_DINERO: Partial<Record<ClaveTipo, Record<string, unknown>>> = {
  Viatico: { id: true, usuarioId: true, destino: true, proyecto: { select: { responsableId: true } }, Activity: { select: { project: { select: { responsableId: true } } } }, User: { select: { departmentId: true, role: { select: { accesoConsoleAdmin: true } } } } },
};

/** El viático es de un proyecto que lleva esta persona (directo, o por su actividad si no dice destino). */
export function esDeSuProyecto(fila: Record<string, any>, userId: unknown): boolean {
  const yo = Number(userId);
  if (!yo) return false;
  return Number(fila['proyecto']?.responsableId) === yo || (fila['destino'] == null && Number(fila['Activity']?.project?.responsableId) === yo);
}

/**
 * Lo mismo que filtra `ViaticosService.buildListWhere` para ABRIR un viático. Va con las mismas cadenas que usa ese
 * método (`'CONSOLE_ADMIN'` y `viatics.manage`): copiar otra sería abrir más que el detalle.
 */
export function puedeVerDetalleViatico(user: UsuarioDeSesion, fila: Record<string, any>): boolean {
  if (user.superadmin || user.isSuperAdmin || user.role === ROLES.SUPER_ADMIN) return true;
  const permisos = user.permissions ?? [];
  const administra = permisos.includes('CONSOLE_ADMIN') || permisos.includes(PERMISSIONS.VIATICS_MANAGE);
  if (!administra) return Number(fila['usuarioId']) === Number(user.id);
  const rol = user.roleKey ?? null;
  if (rol === ROLES.ARQUITECTO) return Number(fila['usuarioId']) === Number(user.id) || esDeSuProyecto(fila, user.id);
  if (!user.departmentId || rol === ROLES.CEO || rol === ROLES.DIR_ADMIN || rol === ROLES.CONTABILIDAD) return true;
  const dueno = fila['User'] as { departmentId?: number | null; role?: { accesoConsoleAdmin?: boolean | null } | null } | null | undefined;
  return dueno?.departmentId === user.departmentId && dueno?.role?.accesoConsoleAdmin === false;
}

type Existencia = {
  /** Cómo se llama el modelo en el cliente de Prisma. */
  delegado: string;
  /** `companyId` en la fila, o por membresía (las personas pertenecen a empresas por `companyMemberships`). */
  empresa: 'companyId' | 'membresia';
  /** Se oculta lo borrado (`deletedAt`), igual que el detalle. */
  sinBorrados?: boolean;
  select?: Record<string, unknown>;
};

const EXISTENCIA: Record<ClaveTipo, Existencia> = {
  Activity: {
    delegado: 'activity',
    empresa: 'companyId',
    sinBorrados: true,
    // Lo que mira `puedeVerDetalleActividad`: responsable, quien la creó y el equipo vigente.
    select: { id: true, responsableId: true, creadoPorId: true, assignees: { where: { retiradoAt: null }, select: { userId: true } } },
  },
  Cotizacion: { delegado: 'cotizacion', empresa: 'companyId', sinBorrados: true },
  OperationalProject: { delegado: 'operationalProject', empresa: 'companyId', sinBorrados: true },
  ServiceClient: { delegado: 'serviceClient', empresa: 'companyId' },
  VehicleAsset: { delegado: 'vehicleAsset', empresa: 'companyId' },
  Viatico: { delegado: 'viatico', empresa: 'companyId', sinBorrados: true },
  Expense: { delegado: 'expense', empresa: 'companyId', sinBorrados: true },
  EmployeePayment: { delegado: 'employeePayment', empresa: 'companyId', sinBorrados: true },
  User: { delegado: 'user', empresa: 'membresia' },
};

/**
 * El registro (solo lo necesario) si existe en la empresa y no está borrado; si no, `null`. `select` pide más que el
 * id cuando la regla de su detalle lo necesita (solo los tipos de dinero con regla de detalle).
 */
export async function buscarRegistro(
  prisma: unknown,
  tipo: ClaveTipo,
  id: number,
  companyId: number,
  select?: Record<string, unknown>,
): Promise<Record<string, any> | null> {
  const e = EXISTENCIA[tipo];
  const delegado = (prisma as Record<string, any>)[e.delegado];
  // 2,147,483,647 es el mayor id que cabe en la base: más allá no existe (y Prisma lanzaría en vez de no encontrar).
  if (!delegado || !Number.isSafeInteger(id) || id <= 0 || id > 2_147_483_647) return null;
  const where: Record<string, unknown> = { id };
  if (e.empresa === 'companyId') where['companyId'] = companyId;
  else where['companyMemberships'] = { some: { companyId } };
  if (e.sinBorrados) where['deletedAt'] = null;
  return (await delegado.findFirst({ where, select: select ?? e.select ?? { id: true } })) ?? null;
}

/** El rol de la matriz de URL, igual que lo resuelve `RbacGuard`. */
function resolverRolV2(user: UsuarioDeSesion): RoleKey | null {
  const validas = Object.values(ROLES) as string[];
  if (user.roleKey && validas.includes(user.roleKey)) return user.roleKey as RoleKey;
  if (user.orgRoleKey && LEGACY_TO_V2[user.orgRoleKey]) return LEGACY_TO_V2[user.orgRoleKey]!;
  if (user.admin) return LEGACY_TO_V2['admin'] ?? null;
  if (user.ingeniero) return LEGACY_TO_V2['ingeniero'] ?? null;
  if (user.vendedor) return LEGACY_TO_V2['vendedor'] ?? null;
  return null;
}

/**
 * ¿Las guardas del detalle lo dejarían pasar? La matriz de URL del rol y los permisos que declara el controlador
 * (todos los de `permissions`, alguno de `anyPermissions`). No incluye las excepciones por correo (almacén, mesa
 * contable): esas no aplican a estos detalles, y si aplicaran, aquí quedaría más cerrado, nunca más abierto.
 */
export function puedeAbrirElDetalle(user: UsuarioDeSesion, regla: ReglaDeDetalle, id: number): boolean {
  if (user.superadmin || user.isSuperAdmin || user.role === ROLES.SUPER_ADMIN) return true;
  const rol = resolverRolV2(user);
  if (rol && !checkUrlAccess(rol, regla.ruta(id), 'GET').allowed) return false;
  const permisos = user.permissions ?? [];
  if (regla.permissions?.length && !regla.permissions.every((p) => permisos.includes(p))) return false;
  if (regla.anyPermissions?.length && !regla.anyPermissions.some((p) => permisos.includes(p))) return false;
  return true;
}

/**
 * Decide si `user` ve el historial de `tipo`/`id` en la empresa, si ve los montos y si puede comentar.
 *
 * 1. Lista roja (dinero, nómina, personas): solo administradores de la consola; los demás, 403 sin consultar nada.
 * 2. El registro tiene que existir en la empresa (404 si no, también para administradores).
 * 3. Administrador de la consola: todo, con montos.
 * 4. Tipo con regla de detalle: se ve si se puede abrir el detalle. Los montos, solo con «Ver precios». Si el tipo
 *    tiene otra puerta con datos propios (el cliente: su ficha del padrón), quien entra solo por la del propio
 *    registro lo ve sin esos campos (`ocultarCampos`).
 * 5. Tipo sin regla de detalle: se queda con la de la bitácora (`audit.view`, y sin montos no se abren los tipos con
 *    montos).
 *
 * Viáticos y gastos (rojos, con regla de detalle en `REGLAS_DE_DETALLE_DINERO`) siguen los pasos de arriba mientras
 * `CLAVE_ACCESO_DETALLE_DINERO` esté `apagado` u `observar`. En `activo` los ve quien puede abrir su detalle (ver
 * `decidirPorDetalleDeDinero`).
 */
export type ContextoDeAcceso = {
  prisma: unknown;
  visibilidad?: VisibilidadMinima | null;
  reglas?: Partial<Record<ClaveTipo, ReglaDeDetalle>>;
  /** Solo para pruebas: otras reglas de detalle de los tipos de dinero. */
  reglasDinero?: Partial<Record<ClaveTipo, ReglaDeDetalle>>;
};

export async function decidirAcceso(
  contexto: ContextoDeAcceso,
  tipo: ClaveTipo,
  id: number,
  user: UsuarioDeSesion | null | undefined,
  companyId: number,
): Promise<AccesoRegistro> {
  const reglaDinero = TIPOS_REGISTRO[tipo].rojo ? (contexto.reglasDinero ?? REGLAS_DE_DETALLE_DINERO)[tipo] : undefined;
  if (!reglaDinero) return decidirAccesoVigente(contexto, tipo, id, user, companyId);

  const modo = await leerModoPiloto(contexto.prisma as LectorSettings, CLAVE_ACCESO_DETALLE_DINERO, 'apagado');
  if (modo === 'apagado') return decidirAccesoVigente(contexto, tipo, id, user, companyId);
  if (modo === 'activo') return decidirPorDetalleDeDinero(contexto, reglaDinero, tipo, id, user, companyId);

  // Observar: manda la decisión de hoy; la nueva solo se compara y, si difiere, se anota. Nunca estorba.
  const hoy = await decidirAccesoVigente(contexto, tipo, id, user, companyId);
  try {
    const nueva = await decidirPorDetalleDeDinero(contexto, reglaDinero, tipo, id, user, companyId);
    if (sentido(hoy) !== sentido(nueva)) {
      logger.log(
        `observar: ${tipo} ${id} (empresa ${companyId}, persona ${user?.id ?? 'sin sesión'}): hoy ${resumen(hoy)}; con la regla del detalle ${resumen(nueva)}`,
      );
    }
  } catch (e) {
    logger.warn(`observar: no se pudo calcular la regla del detalle de ${tipo} ${id}: ${(e as Error)?.name ?? 'error'}`);
  }
  return hoy;
}

/** «lo ve con montos», «lo ve sin montos» o «no lo ve (motivo)»: lo que se anota en modo observar. */
function resumen(acceso: AccesoRegistro): string {
  if (!acceso.ver) return `no lo ve (${acceso.motivo})`;
  return acceso.verMontos ? 'lo ve con montos' : 'lo ve sin montos';
}

/** Lo que se compara en modo observar: ver o no ver, y con o sin montos. Dos «no» con motivos distintos son lo mismo. */
function sentido(acceso: AccesoRegistro): string {
  if (!acceso.ver) return 'no';
  return acceso.verMontos ? 'con-montos' : 'sin-montos';
}

/**
 * La regla de detalle de un viático o un gasto: se ve si se puede abrir su detalle (matriz de URL del rol, permisos del
 * controlador y la regla por registro), y los montos solo con «Ver precios». Sin administradores aparte: si el rol no
 * abre el detalle, tampoco el historial. Quien lo ve de plataforma lo ve todo. Un registro que no existe, que es de
 * otra empresa o que está borrado es 404, incluso para quien lo vería.
 */
async function decidirPorDetalleDeDinero(
  contexto: ContextoDeAcceso,
  regla: ReglaDeDetalle,
  tipo: ClaveTipo,
  id: number,
  user: UsuarioDeSesion | null | undefined,
  companyId: number,
): Promise<AccesoRegistro> {
  if (!user) return { ver: false, motivo: 'no-visible' };
  const fila = await buscarRegistro(contexto.prisma, tipo, id, companyId, SELECT_DETALLE_DINERO[tipo]);
  if (!fila) return { ver: false, motivo: 'no-visible' };
  if (user.superadmin || user.isSuperAdmin || user.role === ROLES.SUPER_ADMIN || user.roleKey === ROLES.SUPER_ADMIN) {
    return { ver: true, verMontos: true, puedeComentar: true };
  }
  if (!puedeAbrirElDetalle(user, regla, id)) return { ver: false, motivo: 'no-visible' };
  if (regla.porRegistro) {
    const permitido = await regla.porRegistro({ fila, id, user, companyId, visibilidad: contexto.visibilidad });
    if (!permitido) return { ver: false, motivo: 'no-visible' };
  }
  return { ver: true, verMontos: puedeVerPrecios(user as unknown as Actor), puedeComentar: true };
}

/** La decisión de siempre (pasos 1 a 5 de arriba), sin el acceso por detalle de los tipos de dinero. */
async function decidirAccesoVigente(
  contexto: ContextoDeAcceso,
  tipo: ClaveTipo,
  id: number,
  user: UsuarioDeSesion | null | undefined,
  companyId: number,
): Promise<AccesoRegistro> {
  if (!user) return { ver: false, motivo: 'no-visible' };
  const admin = esAdministradorConsola(user);
  if (TIPOS_REGISTRO[tipo].rojo && !admin) return { ver: false, motivo: 'lista-roja' };

  const fila = await buscarRegistro(contexto.prisma, tipo, id, companyId);
  if (!fila) return { ver: false, motivo: 'no-visible' };
  if (admin) {
    // El de plataforma ve todo. El administrador de UNA empresa también, salvo lo que el resto del sistema le
    // esconde cuando «quién ve qué» está prendido: cotizaciones ajenas y montos.
    if (user.superadmin || user.isSuperAdmin || user.role === ROLES.SUPER_ADMIN || user.roleKey === ROLES.SUPER_ADMIN) {
      return { ver: true, verMontos: true, puedeComentar: true };
    }
    const reglaAdmin = (contexto.reglas ?? REGLAS_DE_DETALLE)[tipo];
    if (tipo === 'Cotizacion' && reglaAdmin?.porRegistro) {
      const permitido = await reglaAdmin.porRegistro({ fila, id, user, companyId, visibilidad: contexto.visibilidad });
      if (!permitido) return { ver: false, motivo: 'no-visible' };
    }
    // En la lista roja (viáticos, gastos, nómina) el monto ES el registro: quien lo administra lo ve.
    const verMontosAdmin = TIPOS_REGISTRO[tipo].rojo ? true : puedeVerPrecios(user as unknown as Actor);
    return { ver: true, verMontos: verMontosAdmin, puedeComentar: true };
  }

  const regla = (contexto.reglas ?? REGLAS_DE_DETALLE)[tipo];
  const verMontos = puedeVerPrecios(user as unknown as Actor);
  if (!regla) {
    const antiguo = accesoAlExpediente(tipo, user);
    if (antiguo === 'sin-precios') return { ver: false, motivo: 'sin-precios' };
    if (antiguo !== 'ok') return { ver: false, motivo: 'lista-roja' };
    const permisos = user.permissions ?? [];
    if (!permisos.includes(PERMISSIONS.AUDIT_VIEW)) return { ver: false, motivo: 'no-visible' };
    return { ver: true, verMontos, puedeComentar: true };
  }

  const puerta = await abreElDetalle(contexto, regla, { fila, id, user, companyId });
  if (!puerta.abre) return { ver: false, motivo: 'no-visible' };
  return { ver: true, verMontos, puedeComentar: true, ...(puerta.ocultar.length ? { ocultarCampos: puerta.ocultar } : {}) };
}

/** Si abre el detalle y, cuando entra por la puerta más estrecha, qué campos del historial no ve (ver `ocultarCampos`). */
type PuertaDelDetalle = { abre: boolean; ocultar: readonly string[] };

/**
 * ¿La persona abre el detalle de este registro? Por la puerta del propio registro (matriz de URL, permisos del
 * controlador y regla por registro) o, si el tipo la declara, por la de las filas de otro modelo que lo muestran
 * (`tambienPor`: la ficha del padrón de un cliente). Tipo sin `tambienPor`: decide igual que siempre y no consulta
 * nada más. Con él, la segunda puerta se consulta cuando la primera dice que no (para abrir) y también cuando la
 * primera dice que sí y el tipo declara `camposPropios` (para saber si además ve los datos del otro modelo; no se
 * consulta si ni sus permisos ni la matriz de URL de su rol abren ninguna ficha): quien entra solo por la primera ve
 * el historial sin esos campos. Si esa segunda consulta falla, ve el historial sin ellos
 * (ante la duda, cerrado) y no se le quita lo que ya veía.
 */
async function abreElDetalle(
  contexto: ContextoDeAcceso,
  regla: ReglaDeDetalle,
  registro: { fila: Record<string, any>; id: number; user: UsuarioDeSesion; companyId: number },
): Promise<PuertaDelDetalle> {
  const { fila, id, user, companyId } = registro;
  const visibilidad = contexto.visibilidad;
  const propia = puedeAbrirElDetalle(user, regla, id) && (!regla.porRegistro || (await regla.porRegistro({ fila, id, user, companyId, visibilidad })));
  const otra = regla.tambienPor;
  if (propia && !otra?.camposPropios?.length) return { abre: true, ocultar: [] };
  if (!otra) return { abre: false, ocultar: [] };

  const porLaOtra = async (): Promise<boolean> => {
    for (const ficha of await otra.buscar({ prisma: contexto.prisma, id, companyId })) {
      const idFicha = Number(ficha['id']);
      if (!Number.isInteger(idFicha) || idFicha <= 0) continue;
      if (!puedeAbrirElDetalle(user, otra.regla, idFicha)) continue;
      if (!otra.regla.porRegistro || (await otra.regla.porRegistro({ fila: ficha, id: idFicha, user, companyId, visibilidad }))) return true;
    }
    return false;
  };

  if (!propia) return { abre: await porLaOtra(), ocultar: [] };
  // Entra por la puerta del propio registro: ve los campos del otro modelo solo si además abre su ficha. Los permisos y
  // la matriz de URL no dependen del id: si no abren ninguna ficha, ni se consulta el padrón.
  if (!puedeAbrirElDetalle(user, otra.regla, 1)) return { abre: true, ocultar: otra.camposPropios ?? [] };
  let tambienLaFicha = false;
  try {
    tambienLaFicha = await porLaOtra();
  } catch (e) {
    logger.warn(`no se pudo comprobar la otra puerta del registro ${id} (empresa ${companyId}): ${(e as Error)?.name ?? 'error'}`);
  }
  return { abre: true, ocultar: tambienLaFicha ? [] : (otra.camposPropios ?? []) };
}
