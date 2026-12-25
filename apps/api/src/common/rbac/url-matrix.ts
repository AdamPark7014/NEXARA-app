/**
 * NEXARA · RBAC v2 — Matriz de URLs por Rol
 * ------------------------------------------
 * Define EXPLÍCITAMENTE qué URLs (rutas web y endpoints API) puede tocar
 * cada rol. Es una whitelist por prefijo + patrón regex.
 *
 *   ✅ Whitelist por defecto (todo lo no listado se NIEGA).
 *   ✅ Un mismo path se puede declarar con scopes: read / write / approve.
 *   ✅ Soporta comodines: ":id", "*", "**".
 *
 * Esta es la única fuente que consulta:
 *   - `UrlAccessGuard` (backend) — para endpoints API
 *   - `middleware.ts` (Next.js)  — para páginas web
 *   - `useCanAccess()` (frontend) — para esconder botones/secciones en UI
 *
 * Convención de paths (canónica, alineada con `apps/web/app/(panels)/*`):
 *   /erp/...     → ERP (CEO, directores, admin, RH, contabilidad)
 *   /crm/...     → CRM (vendedores, coord. ventas)
 *   /ops/...     → Operación (ingenieros campo, soporte, NOC)
 *   /studio/...  → Web/Marketing (diseñadores)
 *   /tickets/... → Cliente externo
 *   /api/...     → Endpoints API (backend)
 *
 * Aliases legacy (`/core`, `/sales`, `/portal`) se normalizan vía
 * `normalizeUrlToCanonical()` para no romper bookmarks viejos.
 */
import { ROLES, type RoleKey } from './roles.v2.js';

export type Scope = 'read' | 'write' | 'approve' | 'admin';

export type UrlRule = {
  /** Prefijo de ruta o patrón. Ej: "/api/activities", "/erp/users", "/erp/users/:id" */
  path: string;
  /** Métodos HTTP permitidos. Omitir = todos. */
  methods?: Array<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>;
  /** Scope semántico (informativo + para UI). */
  scope?: Scope;
};

/**
 * Plan de mañana y cierre diario del Supervisor General. Lo abre todo el personal porque depende de la persona y no del
 * rol: quien tiene gente a cargo manda plan, y quien lleva un proyecto decide si alguien se mueve. El servicio decide, y
 * `me/navigation` se lo quita del menú a quien no le toca (`abreSupervision`).
 */
export const SUPERVISION_URL_RULES: UrlRule[] = [
  { path: '/erp/supervision', scope: 'write' },
  { path: '/erp/supervision/**', scope: 'write' },
  { path: '/api/supervision/**', methods: ['GET', 'POST'], scope: 'write' },
];

/**
 * Reportes (Excel y PDF). La puerta la abre todo el personal porque depende de la persona: quien lleva gente o un proyecto,
 * quien cotiza, factura, atiende viáticos o vehículos… Qué descarga cada quien lo decide `exports/reportes`, y a quien
 * no le toca ninguno `me/navigation` se lo quita del menú (`alcanceDeReportes`).
 */
export const REPORTES_URL_RULES: UrlRule[] = [
  { path: '/erp/exports', methods: ['GET'], scope: 'read' },
  { path: '/api/exports/reportes', methods: ['GET'], scope: 'read' },
  { path: '/api/exports/reportes/**', methods: ['GET'], scope: 'read' },
];

/**
 * Mesa de la gestora de viáticos/vehículos (Liz) y lista «Por facturar» de la contadora.
 * Quién ve o muta cada ticket lo decide el servicio (`esGestora` / `esContadora`).
 */
export const GESTION_VIATICOS_URL_RULES: UrlRule[] = [
  { path: '/erp/gestion-viaticos', scope: 'write' },
  { path: '/erp/gestion-viaticos/**', scope: 'write' },
  { path: '/api/gestion-viaticos/**', methods: ['GET', 'POST'], scope: 'write' },
];

/**
 * Subir y ver tickets propios: todo el personal interno. Autorizar / facturar sigue
 * en `GESTION_VIATICOS_URL_RULES` y en el servicio.
 */
export const GESTION_VIATICOS_SELF_URL_RULES: UrlRule[] = [
  { path: '/api/gestion-viaticos/tickets', methods: ['POST'], scope: 'write' },
  { path: '/api/gestion-viaticos/mis-tickets', methods: ['GET'], scope: 'read' },
  { path: '/api/gestion-viaticos/leer-ticket', methods: ['POST'], scope: 'write' },
  // Cuánto lleva comprobado y cuánto falta (el servicio deja ver solo al dueño y a la gestora).
  { path: '/api/gestion-viaticos/viaticos/*/comprobacion', methods: ['GET'], scope: 'read' },
  // Corregir, quitar o juntar un ticket propio que nadie ha revisado (el servicio valida dueño y estado).
  { path: '/api/gestion-viaticos/tickets/*/corregir', methods: ['POST'], scope: 'write' },
  { path: '/api/gestion-viaticos/tickets/*/quitar', methods: ['POST'], scope: 'write' },
  { path: '/api/gestion-viaticos/tickets/*/mismo-gasto', methods: ['POST'], scope: 'write' },
  { path: '/api/gestion-viaticos/tickets/*/otro-gasto', methods: ['POST'], scope: 'write' },
];

/** API + páginas de asistencia personal (check-in propio). Alineado con `SELF_ATTENDANCE_PATHS` web. */
export const SELF_ATTENDANCE_URL_RULES: UrlRule[] = [
  { path: '/erp/hr/attendance', scope: 'write' },
  { path: '/erp/hr/lunch-breaks', scope: 'write' },
  { path: '/api/attendance/**', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/lunch-breaks/**', methods: ['GET', 'POST', 'PUT'], scope: 'write' },
  // Aprobar o rechazar una comida a destiempo: el servicio solo deja a los jefes de esa persona. Estaba en la regla del
  // personal y a Luis (jefe de todos) le salía el botón y luego «Tu rol no puede acceder» (24-12-2026).
  { path: '/api/lunch-breaks/*/revision', methods: ['PATCH'], scope: 'approve' },
  // Tras checada: consent + punto GPS propio (campo / self-attendance).
  { path: '/api/gps', methods: ['POST'], scope: 'write' },
  { path: '/api/gps/consent', methods: ['PATCH'], scope: 'write' },
  { path: '/api/gps/me', methods: ['GET'], scope: 'read' },
  { path: '/api/gps/trajectory', methods: ['GET'], scope: 'read' },
  { path: '/api/gps/heartbeat', methods: ['POST'], scope: 'write' },
];

/**
 * Deshacer la salida de otra persona y ver su bitácora: para quien no checa asistencia. El servicio
 * exige que sea su jefe, dirección o RH.
 */
export const SALIDA_DE_OTRO_URL_RULES: UrlRule[] = [
  { path: '/api/attendance/*/deshacer-salida', methods: ['POST'], scope: 'approve' },
  { path: '/api/attendance/salidas-deshechas', methods: ['GET'], scope: 'read' },
  // Correcciones de dirección y RH (20-12-2026): el servicio lo vuelve a exigir.
  { path: '/api/attendance/correccion/permisos', methods: ['GET'], scope: 'read' },
  { path: '/api/attendance/correccion/bitacora', methods: ['GET'], scope: 'read' },
  { path: '/api/attendance/*/quitar-entrada', methods: ['POST'], scope: 'approve' },
  // Motivos de los avisos insistentes de su gente: el servicio exige jefe directo o dirección.
  { path: '/api/attendance/motivos-aviso/por-decidir', methods: ['GET'], scope: 'read' },
  { path: '/api/attendance/motivos-aviso/*/decidir', methods: ['POST'], scope: 'approve' },
];

/**
 * Formatos de actividades: abre el camino a todo el personal. Quién los usa lo decide
 * `FormatosActividadService`, con la misma regla de asignar a otra persona.
 */
export const FORMATOS_ACTIVIDAD_URL_RULES: UrlRule[] = [
  { path: '/api/formatos-actividad', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/formatos-actividad/**', methods: ['GET', 'POST', 'PUT'], scope: 'write' },
  // Decir cuánto tomó de verdad: lo mismo, todo el personal; solo quien la ejecutó, lo decide el servicio.
  { path: '/api/activities/*/tiempo-dicho', methods: ['POST'], scope: 'write' },
  // Ligar obra a un proyecto: lo mismo; quién puede lo decide `DireccionService`.
  { path: '/api/me/obra/ligar', methods: ['POST'], scope: 'write' },
  // Trabajar una sola cotización abierta: lo decide `CotizacionAbiertaService`, por persona y actividad.
  { path: '/api/activities/*/cotizacion-abierta', methods: ['GET', 'PUT'], scope: 'write' },
  { path: '/api/activities/*/cotizacion-abierta/cerrar', methods: ['POST'], scope: 'write' },
  // Mis festivos en «Mi día» de las apps: todo el personal, y solo lo suyo. No abre el resto de `/api/festivos`.
  { path: '/api/festivos/mio', methods: ['GET'], scope: 'read' },
  // «¿Qué sigue?» y Mis pendientes: todo el personal, y solo lo suyo (`QueSigueService`).
  { path: '/api/me/que-sigue', methods: ['GET'], scope: 'read' },
  // «Lo que me toca decidir»: cada grupo se filtra por los permisos de quien pregunta.
  { path: '/api/me/decisiones', methods: ['GET'], scope: 'read' },
  { path: '/api/me/que-sigue/empezar', methods: ['POST'], scope: 'write' },
  { path: '/api/me/pendientes', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/me/pendientes/**', methods: ['POST', 'DELETE'], scope: 'write' },
];

/**
 * Ritmo operativo — reuniones, acuerdos y lecciones aprendidas.
 *
 * Todo el personal interno ve las reuniones a las que se le convoca y mueve sus
 * propios acuerdos; convocar, cerrar la junta y registrar acuerdos ajenos es de
 * quien la conduce. `cliente` NO recibe ninguna de las dos: son reuniones
 * internas, y por eso esto no vive en `SHARED_SESSION_URL_RULES`.
 */
export const MEETINGS_STAFF_URL_RULES: UrlRule[] = [
  // Grabar, transcribir y el acta con IA son solo de los encargados de área (Adam, 12-10):
  // van en MEETINGS_LEAD_URL_RULES. Instaladores, soporte y contabilidad no los tienen.
  { path: '/api/reuniones/mis-acuerdos/**', methods: ['GET', 'PATCH'], scope: 'write' },
  { path: '/api/reuniones/mis-acuerdos', methods: ['GET'], scope: 'read' },
  { path: '/api/reuniones/lecciones', methods: ['GET'], scope: 'read' },
  { path: '/api/reuniones/**', methods: ['GET'], scope: 'read' },
  { path: '/api/reuniones', methods: ['GET'], scope: 'read' },
];

/**
 * Voz a texto con el transcriptor propio (whisper en nuestro servidor): dictar en «Asignar con
 * IA» y en las actas. Va con el asistente y con las reuniones.
 */
export const VOZ_IA_URL_RULES: UrlRule[] = [
  { path: '/api/ai/voz/estado', methods: ['GET'], scope: 'read' },
  { path: '/api/ai/voz/transcribir', methods: ['POST'], scope: 'write' },
];

/** Quien conduce la reunión: convoca, cierra y deja los acuerdos por escrito. */
export const MEETINGS_LEAD_URL_RULES: UrlRule[] = [
  ...VOZ_IA_URL_RULES,
  // Audio y transcripción de la junta: fuera de `/api/reuniones/**`, que todo el personal lee.
  { path: '/api/grabaciones-reuniones/**', scope: 'write' },
  { path: '/api/reuniones/**', scope: 'write' },
  { path: '/api/reuniones', scope: 'write' },
];

/**
 * Cotizaciones en Core (contrato del viernes, D).
 *
 * Quien cotiza necesita escribir, no solo leer: sin esto, un director podía abrir la lista pero no
 * crear ni enviar, porque su única regla sobre `/api/**` es de lectura.
 */
/**
 * Ventas (`/erp/ventas`, 9.1): prospectos y embudo de quien vende. Vendedor y coordinación de ventas lo traen por
 * su puesto; a cualquier otra persona se lo abre el acceso «También vende» (`crm/crm-reglas.ts`, `me.service.ts`).
 * La API de Ventas (`/api/crm/**`) no pasa por esta matriz: la cuida `VendedorGuard`.
 */
export const VENTAS_URL_RULES: UrlRule[] = [
  { path: '/erp/ventas', scope: 'write' },
  { path: '/erp/ventas/**', scope: 'write' },
];

export const COTIZACIONES_CORE_URL_RULES: UrlRule[] = [
  { path: '/erp/cotizaciones', scope: 'write' },
  { path: '/erp/cotizaciones/**', scope: 'write' },
  { path: '/api/cotizaciones/**', methods: ['GET', 'POST', 'PUT', 'PATCH'], scope: 'write' },
  // Catálogo de productos para armar las partidas.
  { path: '/api/smart-quote/search', methods: ['GET'], scope: 'read' },
  // Operativo (clientes finales, ventas sueltas y tareas) y Documentos: el mismo público que cotiza (13-12-2026).
  { path: '/erp/operativo', scope: 'write' },
  { path: '/erp/operativo/**', scope: 'write' },
  { path: '/api/operativo/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
  { path: '/erp/documentos', scope: 'write' },
  { path: '/erp/documentos/**', scope: 'write' },
  { path: '/api/documentos', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/documentos/**', methods: ['GET', 'POST', 'PATCH', 'DELETE'], scope: 'write' },
  // Elegir a qué cliente o ticket de servicio va un documento o una cotización: solo nombres y folios.
  { path: '/api/servicios/opciones', methods: ['GET'], scope: 'read' },
];

/**
 * Vista previa en vivo del PDF de una cotización (`POST /api/cotizaciones/:id/pdf/vista-previa`).
 *
 * Es un POST, pero solo lee: arma el PDF del borrador en memoria y no guarda nada. Va donde ya se
 * permite descargar el PDF (`GET /api/cotizaciones/**`) aunque el puesto no pueda escribir; quien
 * escribe ya la tiene por `COTIZACIONES_CORE_URL_RULES`.
 */
export const VISTA_PREVIA_COTIZACION_URL_RULE: UrlRule = {
  path: '/api/cotizaciones/:id/pdf/vista-previa',
  methods: ['POST'],
  scope: 'read',
};

/**
 * Control de nómina semanal: ajustar el lugar de un día, la nota o el sueldo (PATCH), quitar un
 * descuento (DELETE), cerrar y reabrir (POST). Solo abre el camino: el controlador vuelve a
 * exigir CONTABILIDAD_MANAGE y la política del módulo «Pagos a personal» de la empresa.
 */
export const CONTROL_NOMINA_URL_RULE: UrlRule = {
  path: '/api/employee-payments/control-semanal/**',
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  scope: 'write',
};

/**
 * Costos (`/erp/costos`): libro de costos, tarifas y bandeja de horas sin proyecto. La matriz abre la
 * puerta a quien coordina y a quien lleva las cuentas; el controlador afina: sueldos y tarifas solo
 * para CEO y contadora (`costos/costos-acceso.ts`). La contadora tiene rol `administrativo`.
 */
export const COSTOS_URL_RULES: UrlRule[] = [
  { path: '/erp/costos', scope: 'write' },
  { path: '/erp/costos/**', scope: 'write' },
  { path: '/api/costos/**', methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], scope: 'write' },
  // El estándar de vehículos se captura en Tarifas: a quien lleva las cuentas sin administrar vehículos le respondía 403.
  { path: '/api/vehicles/ficha/omisiones', methods: ['GET'], scope: 'read' },
  { path: '/api/vehicles/ficha/estandar', methods: ['PUT'], scope: 'write' },
];

/** Ventas ve los totales del proyecto que vendió, en su pestaña «Costos». Ni tarifas ni bandeja. */
export const COSTOS_PROYECTO_URL_RULES: UrlRule[] = [
  { path: '/api/costos/acceso', methods: ['GET'], scope: 'read' },
  { path: '/api/costos/proyectos/*', methods: ['GET'], scope: 'read' },
];

/**
 * Proyectos en Core (`/erp/proyectos`): mismo público que las cotizaciones de Core.
 *
 * Las páginas van aquí para que `/me/navigation` no recorte el módulo del menú. La escritura en
 * `/api/proyectos` hace falta porque, para varios de estos puestos, su única regla sobre `/api/**`
 * es de lectura y el alta respondía 403. Quién puede de verdad crear o editar lo sigue decidiendo
 * el controlador (`ACTIVITIES_MANAGE`) y el alcance de equipo del servicio.
 */
/**
 * Servicios (vertiente 2, 14-12-2026): clientes con sucursales, tickets con folio, visitas, fotos y
 * viáticos. Quién gestiona y quién solo ve sus tickets lo decide `servicios-reglas.ts`. El portal del
 * cliente (`/api/servicios/portal/**`) no pasa por aquí: tiene su propia sesión.
 */
export const SERVICIOS_CORE_URL_RULES: UrlRule[] = [
  { path: '/erp/servicios', scope: 'write' },
  { path: '/erp/servicios/**', scope: 'write' },
  { path: '/api/servicios/**', methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], scope: 'write' },
];

export const PROYECTOS_CORE_URL_RULES: UrlRule[] = [
  { path: '/erp/proyectos', scope: 'write' },
  { path: '/erp/proyectos/**', scope: 'write' },
  // PUT: la planeación (3.10/3.11) y el reparto por persona (3.5) se guardan así; sin él, quien edita el proyecto
  // recibía 403 en «Guardar planeación».
  { path: '/api/proyectos/**', methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], scope: 'write' },
];

/**
 * Diseñador de videovigilancia (`/erp/videovigilancia`, `docs/DISENADOR-CCTV.md` §8).
 *
 * Va a los encargados de área, al arquitecto y a dirección, y también a soporte, RH, contabilidad
 * y diseño: de esos solo entra quien tiene gente a cargo (José Antonio sí; Carolina y Alejandro
 * no), y eso lo decide el servicio con `puedeDisenarCctv` (403 con el motivo) y `/me/navigation`
 * esconde el módulo a quien no. Instaladores, vendedores y el cliente no lo tienen.
 * `GET /api/cctv-disenos/acceso` está en `SHARED_SESSION_URL_RULES`: todo el personal pregunta.
 */
export const CCTV_DISENOS_URL_RULES: UrlRule[] = [
  { path: '/erp/videovigilancia', scope: 'write' },
  { path: '/erp/videovigilancia/**', scope: 'write' },
  // `/**` también cubre `/api/cctv-disenos` (la lista y el alta).
  { path: '/api/cctv-disenos/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
];

/**
 * Revisar el uniforme en la foto de entrada (KPI del equipo). Se abre a quien revisa checadas
 * ajenas; quién puede de verdad (sus jefes, dirección y RH, nunca él mismo) lo decide el servicio.
 */
export const ATTENDANCE_UNIFORME_URL_RULES: UrlRule[] = [
  { path: '/api/attendance/*/uniforme', methods: ['PATCH'], scope: 'approve' },
];

/**
 * Recursos de Core para todo el personal interno: herramientas (pedir y ver su kit), vehículos
 * (pedir, entregar y recibir) y el organigrama de solo lectura.
 *
 * Son páginas: están aquí para que `/me/navigation` no recorte los módulos del menú ni de «Más»
 * en las apps. Quién aprueba lo siguen decidiendo los permisos de cada controlador
 * (`TOOLS_MANAGE`, `VEHICLES_REVIEW`, `USERS_MANAGE` para mover a alguien en el organigrama).
 * `/erp/vehiculos/gps` cae dentro de `/erp/vehiculos/**`: la página solo se la muestra a
 * Dirección General (`puedeVerGpsDireccion`).
 */
export const CORE_RECURSOS_URL_RULES: UrlRule[] = [
  { path: '/erp/almacen/herramientas', scope: 'write' },
  { path: '/erp/almacen/herramientas/**', scope: 'write' },
  { path: '/erp/vehiculos', scope: 'write' },
  { path: '/erp/vehiculos/**', scope: 'write' },
  { path: '/erp/organigrama', methods: ['GET'], scope: 'read' },
  // Pedir herramienta y usar un vehículo: todo el personal (Adam, 04-11-2026). Las apps ya ofrecían
  // salida, regreso y gasolina a todos, y aquí solo pasaba `coord_operaciones`. Cada servicio revisa
  // que sea lo propio; aprobar, entregar y dar de alta siguen aparte.
  { path: '/api/tool-requests', methods: ['POST'], scope: 'write' },
  { path: '/api/tool-requests/*/renewal-request', methods: ['POST'], scope: 'write' },
  { path: '/api/tool-requests/*/comprobar', methods: ['POST'], scope: 'write' },
  { path: '/api/tool-requests/kits/*/report', methods: ['POST'], scope: 'write' },
  { path: '/api/tool-requests/kits/my', methods: ['GET'], scope: 'read' },
  { path: '/api/tool-requests/my-requests', methods: ['GET'], scope: 'read' },
  { path: '/api/tool-requests/my-active', methods: ['GET'], scope: 'read' },
  { path: '/api/tool-requests/my-stats', methods: ['GET'], scope: 'read' },
  { path: '/api/tool-requests/notifications/my', methods: ['GET'], scope: 'read' },
  { path: '/api/tool-requests/mis-actividades', methods: ['GET'], scope: 'read' },
  { path: '/api/tool-requests/destinos', methods: ['GET'], scope: 'read' },
  { path: '/api/tool-requests/busqueda-rapida', methods: ['GET'], scope: 'read' },
  { path: '/api/tool-requests/inventory/search', methods: ['GET'], scope: 'read' },
  { path: '/api/vehicles', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/mis-vehiculos', methods: ['GET'], scope: 'read' },
  // Quien pidió el vehículo lo cancela mientras nadie lo haya tocado (el servicio revisa que sea suyo y siga pendiente).
  { path: '/api/vehicles/*/cancelar', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/*/start-use', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/*/end-use', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/inventory/*/checkout', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/inventory/*/return', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/ficha/leer-foto', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/ficha/*/cargas', methods: ['POST'], scope: 'write' },
  // Captura guiada (21-11-2026): pasos y último km, bloque «Vehículo» de la actividad y firmas en
  // pantalla. Cada servicio revisa que sea lo propio (o de su actividad).
  { path: '/api/vehicles/captura-guiada', methods: ['GET'], scope: 'read' },
  { path: '/api/vehicles/por-actividad/*', methods: ['GET'], scope: 'read' },
  { path: '/api/vehicles/*/firmas', methods: ['POST'], scope: 'write' },
  // Viáticos: todo el personal pide, reparte y comprueba lo suyo (el servicio lo revisa). Autorizar y
  // asignar siguen aparte. El arquitecto no podía ni abrirlos, y nadie de campo podía repartir.
  { path: '/api/viatics', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/viatics/*', methods: ['GET'], scope: 'read' },
  { path: '/api/viatics/*/comprobar', methods: ['PATCH'], scope: 'write' },
  // Quien pidió el viático lo corrige o lo cancela mientras nadie lo haya tocado (el servicio revisa que sea suyo).
  { path: '/api/viatics/*', methods: ['PATCH'], scope: 'write' },
  { path: '/api/viatics/*/cancelar', methods: ['POST'], scope: 'write' },
  { path: '/api/viatics/*/reparto', methods: ['PUT'], scope: 'write' },
  // Viáticos y vehículos del personal (paquete G, 14-12-2026): lo suyo, rubros, destinos, préstamo y gasolina.
  { path: '/api/viatics/panel/mio', methods: ['GET'], scope: 'read' },
  { path: '/api/viatics/panel/rubros', methods: ['GET'], scope: 'read' },
  { path: '/api/viatics/panel/destinos', methods: ['GET'], scope: 'read' },
  { path: '/api/vehicles/prestamos/mio', methods: ['GET'], scope: 'read' },
  { path: '/api/vehicles/estatus', methods: ['GET'], scope: 'read' },
  { path: '/api/vehicles/prestamos/*/gasolina', methods: ['POST'], scope: 'write' },
  // Pedir más tiempo y reportar un daño (24-12-2026): quien trae la unidad; el servicio revisa que sea suya.
  { path: '/api/vehicles/prestamos/*/pedir-extension', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/prestamos/*/liberar', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/unidades/*/reportar', methods: ['POST'], scope: 'write' },
  // Asignar sin solicitud (25-12-2026): qué puede asignar quien pregunta y las actividades de la persona. El
  // controlador revisa que asigne algo; al resto le contesta que nada.
  { path: '/api/asignaciones/**', methods: ['GET'], scope: 'read' },
  // Asignar herramienta: solo dirección e Iván (`assertCanManageTools`), que comparte rol con todo campo.
  { path: '/api/tool-requests/asignar', methods: ['POST'], scope: 'write' },
  // Material de almacén (25-12-2026): todos piden, ven lo suyo, lo cancelan y comprueban en qué se usó. El catálogo va
  // sin precios. Aprobar, asignar, entregar y recibir siguen siendo de quien opera el almacén.
  { path: '/api/stock/material', methods: ['POST'], scope: 'write' },
  { path: '/api/stock/material/catalogo', methods: ['GET'], scope: 'read' },
  { path: '/api/stock/material/mio', methods: ['GET'], scope: 'read' },
  { path: '/api/stock/material/*/comprobar', methods: ['POST'], scope: 'write' },
  { path: '/api/stock/material/*/cancelar', methods: ['POST'], scope: 'write' },
  ...GESTION_VIATICOS_SELF_URL_RULES,
];

/**
 * Almacén en Core (`/erp/almacen`) para quien lo opera: almacén y administración. Sus API de
 * stock, almacenes y catálogo ya estaban en sus reglas; mover existencias lo sigue decidiendo
 * `RbacGuard` (`STOCK_MANAGE`).
 */
export const ALMACEN_CORE_URL_RULES: UrlRule[] = [
  { path: '/erp/almacen', scope: 'write' },
  { path: '/erp/almacen/**', scope: 'write' },
];

/**
 * Almacén de consulta: dirección de operaciones y coordinadores de campo revisan existencias
 * para planear la OT. Sin las GET de stock, almacenes y catálogo, `UrlAccessGuard` les
 * respondía 403 al abrir la página.
 */
export const ALMACEN_CORE_READ_URL_RULES: UrlRule[] = [
  { path: '/erp/almacen', methods: ['GET'], scope: 'read' },
  { path: '/erp/almacen/**', methods: ['GET'], scope: 'read' },
  { path: '/api/stock/**', methods: ['GET'], scope: 'read' },
  { path: '/api/warehouse/**', methods: ['GET'], scope: 'read' },
  { path: '/api/catalog/**', methods: ['GET'], scope: 'read' },
];

/**
 * Desempeño (`/erp/desempeno`, rehecho el 14-12-2026): lo ve todo el personal; la API de
 * `/desempeno` decide qué rango le toca a cada quien. Va también en `CORE_OLA1_URL_RULES`.
 */
export const KPIS_EQUIPO_URL_RULES: UrlRule[] = [
  { path: '/erp/desempeno', methods: ['GET'], scope: 'read' },
  { path: '/erp/desempeno/**', methods: ['GET'], scope: 'read' },
  { path: '/api/desempeno', methods: ['GET'], scope: 'read' },
  { path: '/api/desempeno/**', methods: ['GET'], scope: 'read' },
];

/** Core ola1 — páginas shell (Pizarra / Asistencias / Chat / Actividades). */
export const CORE_OLA1_URL_RULES: UrlRule[] = [
  { path: '/erp/mis-actividades', scope: 'write' },
  { path: '/erp/mis-actividades/**', scope: 'write' },
  { path: '/erp/actividades', scope: 'write' },
  { path: '/erp/actividades/**', scope: 'write' },
  { path: '/erp/pizarra', scope: 'write' },
  { path: '/erp/pizarra/**', scope: 'write' },
  { path: '/erp/asistencias', scope: 'write' },
  { path: '/erp/asistencias/**', scope: 'write' },
  { path: '/erp/desempeno', methods: ['GET'], scope: 'read' },
  { path: '/erp/desempeno/**', methods: ['GET'], scope: 'read' },
  { path: '/api/desempeno', methods: ['GET'], scope: 'read' },
  { path: '/api/desempeno/**', methods: ['GET'], scope: 'read' },
  { path: '/erp/chat', scope: 'write' },
  { path: '/erp/chat/**', scope: 'write' },
  { path: '/erp/actividades/tareas', scope: 'write' },
  { path: '/erp/actividades/tareas/**', scope: 'write' },
  { path: '/erp/actividades/diarias', scope: 'write' },
  { path: '/erp/actividades/diarias/**', scope: 'write' },
  { path: '/erp/activities/diarias', scope: 'write' },
  { path: '/erp/activities/diarias/**', scope: 'write' },
  { path: '/erp/actividades/proyectos', scope: 'write' },
  { path: '/erp/actividades/proyectos/**', scope: 'write' },
  { path: '/erp/actividades/servicios', scope: 'write' },
  { path: '/erp/actividades/servicios/**', scope: 'write' },
  { path: '/api/chat/**', scope: 'write' },
  { path: '/api/me/**', methods: ['GET'], scope: 'read' },
  // Autoasignarse: el POST no cabe en el GET de arriba. El servicio fuerza responsable = quien crea.
  { path: '/api/me/activities', methods: ['POST'], scope: 'write' },
  // APIs que usan las apps y la web Core para cualquier persona del equipo. Lo fino (solo lo
  // propio, solo jefes aprueban, solo quien ejecuta sube evidencia) lo decide cada servicio.
  ...SELF_ATTENDANCE_URL_RULES,
  ...ATTENDANCE_UNIFORME_URL_RULES,
  { path: '/api/integra/identity/me', methods: ['GET'], scope: 'read' },
  { path: '/api/activities/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
  { path: '/api/equipos-catalogo', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/activity-evidence/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
  { path: '/api/operational-projects/**', methods: ['GET'], scope: 'read' },
  { path: '/api/proyectos/**', methods: ['GET'], scope: 'read' },
];

/**
 * Clientes Core — coordinación, gerencia y comercial.
 * Ingenieros y operativos no entran: el alta la vuelve a comprobar `client-permissions.ts`.
 */
export const CLIENTES_CORE_URL_RULES: UrlRule[] = [
  { path: '/erp/clientes', scope: 'write' },
  { path: '/erp/clientes/**', scope: 'write' },
  { path: '/api/ventas/clientes', scope: 'write' },
  { path: '/api/ventas/clientes/**', scope: 'write' },
];

/**
 * Alta y edición de clientes para roles administrativos sin panel de ventas (RH, contabilidad).
 * Quién puede de verdad (jefes con personal a cargo, administración, dirección) y qué clientes ve
 * cada quien lo deciden `client-permissions.ts` y las reglas de sector del servicio.
 */
export const CLIENT_ADMIN_WRITE_URL_RULES: UrlRule[] = [
  { path: '/api/ventas/clientes/permisos', methods: ['GET'], scope: 'read' },
  { path: '/api/ventas/clientes', methods: ['POST'], scope: 'write' },
  { path: '/api/ventas/clientes/parecidos', methods: ['POST'], scope: 'read' },
  { path: '/api/ventas/clientes/*', methods: ['PATCH'], scope: 'write' },
];

/**
 * Asignar con IA: la IA solo propone; crear sigue pasando por `POST /api/activities`
 * con sus permisos. Además del CEO, entra todo mando con gente a cargo: lo decide `rbac.guard.ts`
 * con `ai/asistente/quien-asigna.ts`, porque depende de la jerarquía y no del rol.
 */
export const ASISTENTE_IA_URL_RULES: UrlRule[] = [
  ...VOZ_IA_URL_RULES,
  { path: '/api/ai/asistente/estado', methods: ['GET'], scope: 'read' },
  { path: '/api/ai/asistente/interpretar', methods: ['POST'], scope: 'write' },
];

/**
 * Cancelar una actividad, registrarla como no cumplida, reprogramarla o pasarla a otro compañero,
 * para roles de dirección y administración que no tienen escritura general sobre actividades. El
 * servicio exige ser superior de quien la ejecuta.
 */
/**
 * Escrituras de actividades para quien tiene ACTIVITIES_MANAGE por ser gerente de operación (18-11-2026:
 * Luis y Liz creaban la actividad pero el PUT de «qué fotografiar», herramientas, adjuntos, editar y
 * ejecutar daban 403 en la matriz). Igual que coord_operaciones: el controlador y el servicio deciden.
 */
export const ACTIVIDADES_GESTION_URL_RULES: UrlRule[] = [
  { path: '/api/activities/**', scope: 'approve' },
  { path: '/api/evidences/**', scope: 'approve' },
];

export const ACTIVITY_SUPERIOR_URL_RULES: UrlRule[] = [
  { path: '/api/activities/*/acciones', methods: ['GET'], scope: 'read' },
  { path: '/api/activities/*/cancelar', methods: ['POST'], scope: 'approve' },
  { path: '/api/activities/*/reasignar', methods: ['POST'], scope: 'approve' },
  // Registrar que no se cumplió y reabrirla con fecha nueva: mismos superiores que cancelar.
  { path: '/api/activities/*/no-cumplida', methods: ['POST'], scope: 'approve' },
  { path: '/api/activities/*/reprogramar', methods: ['POST'], scope: 'approve' },
  { path: '/api/activities/*/incumplimientos', methods: ['GET'], scope: 'read' },
  // No cumplidas por reprogramar y reprogramar en lote (20-12-2026): el servicio filtra por mando.
  { path: '/api/activities/no-cumplidas/por-reprogramar', methods: ['GET'], scope: 'read' },
  { path: '/api/activities/no-cumplidas/reprogramar-lote', methods: ['POST'], scope: 'approve' },
  // «Ligar» a proyecto, servicio o ninguno (17-12-2026): el servicio decide (quien la tiene, quien la asignó, su jefe).
  { path: '/api/activities/*/ligar', methods: ['GET', 'POST'], scope: 'write' },
];

/**
 * Alta de una actividad a nombre propio y autoasignación.
 *
 * Asignar a otra persona lo sigue decidiendo el controlador (`ACTIVITIES_MANAGE`
 * y el candado de departamento). El folio (`GET /api/activities/next-an`) va aquí
 * porque el formulario lo pide al guardar: sin esa GET, el alta dejaba un 403
 * («No tienes permisos para esta acción») aunque la actividad ya existiera.
 * El listado de proyectos y su cronograma son lo otro que ese formulario lee.
 */
export const ACTIVIDAD_PROPIA_URL_RULES: UrlRule[] = [
  { path: '/api/activities', methods: ['POST'], scope: 'write' },
  ...FORMATOS_ACTIVIDAD_URL_RULES,
  { path: '/api/activities/next-an', methods: ['GET'], scope: 'read' },
  // Equipos del formulario: faltaba en la matriz y todos, menos dirección, veían «No se pudo cargar el catálogo» (24-12-2026).
  { path: '/api/equipos-catalogo', methods: ['GET', 'POST'], scope: 'write' },
  // Detalle de su propia actividad (07-11): «Mis actividades» enlaza ahí. El controlador
  // (`puedeVerDetalleActividad`) solo deja abrir la que tiene asignada, creó o comparte en equipo.
  { path: '/api/activities/*', methods: ['GET'], scope: 'read' },
  { path: '/api/activities/*/ligar', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/me/activities', methods: ['POST'], scope: 'write' },
  { path: '/api/operational-projects', methods: ['GET'], scope: 'read' },
  { path: '/api/operational-projects/*', methods: ['GET'], scope: 'read' },
  { path: '/api/proyectos/*/programacion', methods: ['GET'], scope: 'read' },
  // Foto de entrada/salida de lo propio. El servicio exige estar en la actividad.
  { path: '/api/activity-evidence/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
  { path: '/api/gps', methods: ['POST'], scope: 'write' },
  { path: '/api/gps/me', methods: ['GET'], scope: 'read' },
  { path: '/api/gps/consent', methods: ['PATCH'], scope: 'write' },
  { path: '/api/gps/heartbeat', methods: ['POST'], scope: 'write' },
  { path: '/erp/mis-actividades', scope: 'write' },
  { path: '/erp/mis-actividades/**', scope: 'write' },
  { path: '/erp/pizarra', scope: 'write' },
  { path: '/erp/pizarra/**', scope: 'write' },
];

/** Quien asigna actividades necesita el selector. No abre el resto de `/api/users`. */
export const USERS_ASSIGNABLE_URL_RULES: UrlRule[] = [
  { path: '/api/users/assignable', methods: ['GET'], scope: 'read' },
];

/**
 * «¿No está el proyecto? Créalo aquí», en el formulario de actividad y en «Asignar con IA»: quien ya puede dar de alta
 * un proyecto completo también crea el mínimo (nombre y cliente).
 */
export const ALTA_RAPIDA_PROYECTO_URL_RULE: UrlRule = {
  path: '/api/operational-projects/alta-rapida',
  methods: ['POST'],
  scope: 'write',
};

/**
 * La actividad de un paso (levantamiento, planos…) desde la ficha del proyecto, y sus indicaciones. `EditaElProyectoGuard`
 * solo deja a quien lleva el proyecto.
 */
export const ACTIVIDAD_DEL_PROYECTO_URL_RULES: UrlRule[] = [
  { path: '/api/operational-projects/*/activities', methods: ['POST'], scope: 'write' },
  { path: '/api/operational-projects/*/pasos/*/indicaciones', methods: ['POST'], scope: 'write' },
];

/** Proyectos operativos OPS (`/ops/projects`). Distinto de `/api/projects` (Studio). */
export const OPS_OPERATIONAL_PROJECTS_URL_RULES: UrlRule[] = [
  { path: '/api/operational-projects/**', scope: 'write' },
  { path: '/api/proyectos/**', scope: 'write' },
];

/**
 * Lo que alcanza todo el personal y nunca una cuenta de cliente (`checkUrlAccess` la salta). Quién puede de verdad lo
 * decide cada servicio.
 */
export const PERSONAL_URL_RULES: UrlRule[] = [
  // «Pedir compra» en Almacén: quién puede lo decide `puedePedirCompra`; cada quien ve solo lo suyo.
  { path: '/api/me/pedidos-compra', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/me/pedidos-compra/*/cancelar', methods: ['POST'], scope: 'write' },
  // Recorrido por perfil (24-12-2026): los tres botones ya salían y la matriz contestaba 403. Quitar un adjunto (quien lo
  // subió o lleva la actividad) y definir los equipos de lo propio lo deciden sus servicios.
  { path: '/api/activities/*/adjuntos/*', methods: ['DELETE'], scope: 'write' },
  { path: '/api/activities/*/equipos', methods: ['PUT'], scope: 'write' },
  // «Faltó material»: la registra quien ejecuta la actividad y la resuelve su encargado; lo decide `alcanceIncidencias`.
  { path: '/api/activities/*/incidencias', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/activities/*/incidencias/**', methods: ['PATCH'], scope: 'write' },
  // «¿No está el proyecto? Créalo aquí» del formulario de actividad: solo nombre y cliente; no abre editar ni cerrar proyectos.
  // Quién puede lo decide `projects/alta-rapida-access.ts` (y lo dice con palabras); la respuesta pasa por `OcultarMontosInterceptor`.
  { path: '/api/operational-projects/alta-rapida', methods: ['POST'], scope: 'write' },
  // Guardias de fin de semana: cada quien ve las suyas; un jefe, las de su gente, y solo a ella le programa o le quita.
  { path: '/api/guardias', methods: ['GET', 'POST'], scope: 'write' },
  { path: '/api/guardias/cobertura', methods: ['GET'], scope: 'read' },
  { path: '/api/guardias/*', methods: ['DELETE'], scope: 'write' },
  // Lo que el formulario de actividad pide mientras se llena: tiempo típico, tiempo estándar, complejidad y qué foto
  // pedir. Solo contestaba a dirección y a Luis; a los demás que crean se les quedaba en blanco (24-12-2026).
  { path: '/api/ai/complejidad/tiempos', methods: ['GET'], scope: 'read' },
  { path: '/api/ai/complejidad/sugerir', methods: ['POST'], scope: 'read' },
  { path: '/api/ai/evidencia/sugerir', methods: ['POST'], scope: 'read' },
  { path: '/api/ai/estandar/tabla', methods: ['GET'], scope: 'read' },
  { path: '/api/ai/estandar/ruta', methods: ['POST'], scope: 'read' },
  // «Días festivos» en Asistencias: los ve todo el equipo. Marcarlos es solo de dirección (`puedeEditarFestivos`).
  { path: '/api/festivos', methods: ['GET'], scope: 'read' },
  // «Actividad reciente» del centro de avisos: a quien no es dirección solo le trae sus propios avisos.
  { path: '/api/activity-feed', methods: ['GET'], scope: 'read' },
];

/** APIs de sesión propias — todo rol autenticado (deny-by-default no las bloquea). */
export const SHARED_SESSION_URL_RULES: UrlRule[] = [
  // Vacaciones y permisos (24-12-2026): cada quien pide y ve los suyos; asignar, quitar y decidir los de otros lo
  // revisa `AusenciasService` (dirección y RH). `StaffOnlyGuard` deja fuera al portal del cliente.
  { path: '/erp/ausencias', scope: 'read' },
  { path: '/api/ausencias/**', methods: ['GET', 'POST'], scope: 'write' },
  // Mis recibos de nómina (docs/RECIBOS-NOMINA.md): cada quien ve y firma los suyos; dirección y contabilidad con
  // montos abren los ajenos. Lo decide `RecibosNominaService`, no la matriz.
  { path: '/erp/recibos-nomina', scope: 'read' },
  { path: '/erp/recibos-nomina/**', scope: 'read' },
  { path: '/api/me/recibos-nomina', methods: ['GET'], scope: 'read' },
  { path: '/api/me/recibos-nomina/**', methods: ['GET'], scope: 'read' },
  { path: '/api/me/recibos-nomina/*/firmar', methods: ['POST'], scope: 'write' },
  // Mis incidencias (24-12-2026): cada quien ve las suyas y escribe su versión; su jefe consulta las de su gente. Lo
  // decide `IncidenciasTableroService`, no la matriz.
  { path: '/erp/mis-incidencias', scope: 'read' },
  { path: '/api/me/incidencias', methods: ['GET'], scope: 'read' },
  { path: '/api/me/incidencias/*', methods: ['GET'], scope: 'read' },
  { path: '/api/me/incidencias/*/version', methods: ['POST'], scope: 'write' },
  // «Revisar con IA» en la ficha de la actividad: el controlador lo limita a quien revisa evidencia o asigna. Sin esta
  // fila le contestaba 403 a todos los jefes.
  { path: '/api/ai/revision/actividad/*', methods: ['POST'], scope: 'read' },
  // «Tu lugar» del Inicio: cada quien pregunta por el suyo; a quien no se mide le contesta `sinLugar`.
  { path: '/api/desempeno/mi-lugar', methods: ['GET'], scope: 'read' },
  // La ficha del vehículo pregunta si puede enseñar «Costos»; a quien no le toca se le contesta que no, sin error.
  { path: '/api/costos/acceso', methods: ['GET'], scope: 'read' },
  // Llamadas y videollamadas (16-12-2026): todo el personal llama y contesta, como el chat. Cada quien ve solo las
  // suyas; la config y las cuentas clave las cambia dirección (`esDireccion` en el servicio). `StaffOnlyGuard`
  // deja fuera al portal del cliente, que tiene sus propias rutas.
  { path: '/api/llamadas', scope: 'write' },
  { path: '/api/llamadas/**', scope: 'write' },
  // Expediente propio/equipo y decisiones: el servicio valida empresa, jerarquía y aprobador.
  { path: '/api/hr/expediente/*', methods: ['GET'], scope: 'read' },
  { path: '/api/hr/expediente/documentos', methods: ['POST'], scope: 'write' },
  { path: '/api/hr/expediente/documentos/*', methods: ['DELETE'], scope: 'write' },
  { path: '/api/hr/expediente/solicitudes/*/decidir', methods: ['POST'], scope: 'approve' },
  { path: '/api/hr/solicitudes-aprobacion/mis-pendientes', methods: ['GET'], scope: 'read' },
  // Regresar un permiso ya decidido: el servicio exige RH, dirección o quien lo decidió en 24 h.
  { path: '/api/hr/solicitudes-aprobacion/*/regresar', methods: ['POST'], scope: 'approve' },
  { path: '/api/hr/leaves/*/regresar', methods: ['POST'], scope: 'approve' },
  // Todos preguntan si les toca «Asignar con IA»; a quien no, le responde que no está disponible.
  { path: '/api/ai/asistente/estado', methods: ['GET'], scope: 'read' },
  { path: '/api/notifications/**', scope: 'write' },
  { path: '/api/user-preferences/**', scope: 'write' },
  // Cronómetro: cada quien manda su propio tiempo (Programa Velocidad Core).
  { path: '/api/proceso-tiempos', methods: ['POST'], scope: 'write' },
  // «Deshacer» de los primeros segundos (o de un superior): quién puede lo decide `DeshacerService`.
  { path: '/api/deshacer', methods: ['POST'], scope: 'write' },
  // «Corregir» (24-12-2026): cada quien arregla lo suyo o lo pide; quién puede qué lo decide `CorreccionesService` con la
  // misma regla de cada módulo. `StaffOnlyGuard` deja fuera al portal del cliente.
  { path: '/api/correcciones/**', methods: ['GET', 'POST'], scope: 'write' },
  // Historial de un registro y sus notas: quién ve cada registro lo decide `ExpedienteService` (la regla del detalle
  // de ese registro), no la matriz. Sin estas dos líneas solo dirección podía abrirlo.
  { path: '/api/expediente/*/*', methods: ['GET'], scope: 'read' },
  { path: '/api/expediente/*/*/notas', methods: ['POST'], scope: 'write' },
  // Deshacer un cambio desde el Historial (`piloto.historial_deshacer`): el servicio decide por registro (ve el registro,
  // hoy podría editarlo y la regla del «Deshacer»), no la matriz. Sin apagado, la ruta responde 404.
  { path: '/api/expediente/*/*/entradas/*/deshacer', methods: ['POST'], scope: 'write' },
  { path: '/api/users/me', methods: ['GET', 'PATCH'], scope: 'write' },
  { path: '/api/users/profile/**', scope: 'write' },
  // Alta delegada: la ve todo el personal interno, pero el API solo deja pasar a quien tiene
  // subordinados y dirección le concedió algún tipo (`users.creation_grants`).
  { path: '/api/users/delegated', methods: ['POST'], scope: 'write' },
  { path: '/api/users/delegated/roles', methods: ['GET'], scope: 'read' },
  { path: '/api/users/delegated/contexto', methods: ['GET'], scope: 'read' },
  { path: '/api/users/delegated/*', methods: ['PATCH'], scope: 'write' },
  // El formulario de alta lleno a partir de una frase: `PerfilPropuestoService` lo deja a dirección y Recursos Humanos.
  { path: '/api/ai/perfil/proponer', methods: ['POST'], scope: 'read' },
  // Activar o desactivar un perfil: el servicio deja solo a dirección y a RH (Tere, 17-12-2026), nunca sobre
  // las cuentas de dirección ni de la plataforma.
  { path: '/api/users/delegated/*/activo', methods: ['PATCH'], scope: 'write' },
  { path: '/api/me/**', methods: ['GET'], scope: 'read' },
  // Perfil de las apps (20-12-2026): avisos, equipos con sesión, foto y contraseña. Cada endpoint trabaja solo con el
  // usuario de la sesión (y rechaza al portal del cliente y a las cuentas de sucursal): no abre nada de nadie más.
  { path: '/api/me/avisos', methods: ['PATCH'], scope: 'write' },
  { path: '/api/me/dispositivos/*', methods: ['DELETE'], scope: 'write' },
  { path: '/api/me/foto', methods: ['POST'], scope: 'write' },
  { path: '/api/me/contrasena', methods: ['POST'], scope: 'write' },
  { path: '/api/devices/**', methods: ['GET', 'POST', 'PATCH', 'DELETE'], scope: 'write' },
  { path: '/api/company/mine', methods: ['GET'], scope: 'read' },
  // ¿Entra al diseñador de videovigilancia? Solo la bandera: responde `{ puede }`, nunca 403.
  { path: '/api/cctv-disenos/acceso', methods: ['GET'], scope: 'read' },
  // Los comunicados internos son PARA el personal: todos leen, solo
  // Administracion y Direccion publican.
  { path: '/api/internal-comunicados/**', methods: ['GET'], scope: 'read' },
  // Lo propio de cada quien (11-11: a Jorge, arquitecto, «Mi perfil» le decía que su rol no podía ver
  // su verificación en dos pasos). Cada endpoint trabaja solo con el usuario de la sesión.
  { path: '/api/users/mfa/status', methods: ['GET'], scope: 'read' },
  { path: '/api/users/mfa/setup', methods: ['POST'], scope: 'write' },
  { path: '/api/users/mfa/confirm', methods: ['POST'], scope: 'write' },
  { path: '/api/users/mfa/disable', methods: ['POST'], scope: 'write' },
  { path: '/api/workflow/my-pending', methods: ['GET'], scope: 'read' },
  // «Tu firma»: lo que la propia persona decidió en el flujo (el servicio solo mira sus decisiones). A quien no aprueba nada le contesta en ceros.
  { path: '/api/workflow/mi-firma', methods: ['GET'], scope: 'read' },
  { path: '/api/ai/voz/estado', methods: ['GET'], scope: 'read' },
  // Su gafete y su huella en el control de acceso (`getMyIdentity` solo lee al usuario de la sesión). 07-12: «Mi perfil»
  // de 7 roles recibía 403 aquí y la tarjeta de acceso se quedaba vacía.
  { path: '/api/integra/identity/me', methods: ['GET'], scope: 'read' },
];

/**
 * Matriz Rol → reglas de URL.
 */
export const URL_MATRIX: Record<RoleKey, UrlRule[]> = {
  // ─────────────────────────────────────────────────────────────────
  // SUPER ADMIN — bypass total (la guard cortocircuita antes de leer esto)
  // ─────────────────────────────────────────────────────────────────
  [ROLES.SUPER_ADMIN]: [
    { path: '/**', scope: 'admin' },
  ],

  // ─────────────────────────────────────────────────────────────────
  // CEO — ve TODO (lectura) + aprobaciones de tope
  // ─────────────────────────────────────────────────────────────────
  [ROLES.CEO]: [
    ...SERVICIOS_CORE_URL_RULES,
    ...ACTIVIDADES_GESTION_URL_RULES,
    // Dirección también opera el expediente y la importación de RH.
    { path: '/api/hr/expediente/cambios', methods: ['POST'], scope: 'write' },
    { path: '/api/hr/expediente/solicitudes/*/cancelar', methods: ['POST'], scope: 'write' },
    { path: '/api/hr/expediente/*/perfil', methods: ['PATCH'], scope: 'write' },
    { path: '/api/hr/expediente/*/sensibles', methods: ['PATCH'], scope: 'write' },
    { path: '/api/hr/personal-import/**', methods: ['POST'], scope: 'write' },
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...GESTION_VIATICOS_URL_RULES,
    ...SALIDA_DE_OTRO_URL_RULES,
    ...COSTOS_URL_RULES,
    // «Asignar con IA» es solo del CEO (Adam, 12-10). Trae el selector de personas.
    ...ASISTENTE_IA_URL_RULES,
    { path: '/api/users/assignable', methods: ['GET'], scope: 'read' },
    ...ACTIVIDAD_PROPIA_URL_RULES,
    // «Acceso a cuentas»: el API solo deja pasar al dueño de la plataforma; aquí solo se permite el camino.
    { path: '/api/account-access/**', methods: ['GET', 'POST'], scope: 'write' },
    ...COTIZACIONES_CORE_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...PROYECTOS_CORE_URL_RULES,
    // Alta y corrección de clientes: el servicio ya deja a dirección (`client-permissions.ts`); sin esto la matriz
    // regresaba 403 al dar de alta un cliente desde «Nuevo proyecto» o al cotizar (cuenta `ceo` sin correo de dirección).
    ...CLIENT_ADMIN_WRITE_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    ...ACTIVITY_SUPERIOR_URL_RULES,
    // Eliminar actividad: la matriz solo abre el DELETE al CEO. El servicio vuelve
    // a exigir el usuario 1 (403 al resto, aunque otro rol ya tuviera la ruta).
    { path: '/api/activities/*', methods: ['DELETE'], scope: 'approve' },
    // Faltas justificadas: solo Christian (el servicio lo vuelve a exigir por correo).
    // Horarios del equipo: quién puede programar a quién lo decide el servicio (jerarquía, RH y dirección).
    { path: '/api/attendance/horarios/**', methods: ['GET', 'POST'], scope: 'write' },
    { path: '/api/attendance/justificaciones', methods: ['GET', 'POST'], scope: 'approve' },
    { path: '/api/attendance/justificaciones/*', methods: ['DELETE'], scope: 'approve' },
    // Corregir la hora de una checada: dirección y RH (el servicio lo vuelve a exigir).
    { path: '/api/attendance/*/correccion', methods: ['PATCH'], scope: 'approve' },
    ...ATTENDANCE_UNIFORME_URL_RULES,
    // Quien ve el chat lo usa: sin esto dirección lo abría pero no podía escribir ni marcar leído.
    { path: '/api/chat/**', scope: 'write' },
    // Rutas específicas primero (first-match-wins)
    { path: '/erp/approvals/**', scope: 'approve' },
    { path: '/api/workflow/**', methods: ['POST'], scope: 'approve' },
    { path: '/api/executive/**', scope: 'read' },
    // Escalación de aprobaciones: solo la plataforma (el controlador exige además ser super administrador).
    { path: '/api/escalacion/resumen', methods: ['GET'], scope: 'read' },
    // Centro de control de Piloto: solo la plataforma (el controlador exige además ser super administrador).
    { path: '/api/control/resumen', methods: ['GET'], scope: 'read' },
    { path: '/api/control/ajuste', methods: ['PUT'], scope: 'write' },
    // Wildcards amplios al final
    { path: '/erp/**', scope: 'read' },
    { path: '/crm/**', scope: 'read' },
    { path: '/ops/**', scope: 'read' },
    { path: '/studio/**', scope: 'read' },
    { path: '/lab/**', scope: 'write' },
    { path: '/integra/**', scope: 'read' },
    // Direccion: gestion de contenido y comunicados internos.
    { path: '/api/hero-slides/**', scope: 'write' },
    { path: '/api/hero-video/**', scope: 'write' },
    { path: '/api/social-posts/**', scope: 'write' },
    { path: '/api/internal-comunicados/**', scope: 'write' },
    { path: '/api/access-control/**', scope: 'write' },
    { path: '/api/integra/**', scope: 'write' },
    { path: '/api/lab/**', scope: 'write' },
    { path: '/api/**', methods: ['GET'], scope: 'read' },
  ],

  // ─────────────────────────────────────────────────────────────────
  // ARQUITECTO / DIRECTOR TÉCNICO — Josué
  // Supervisa OPS, valida trabajos antes de reportar a Admin + Dirección
  // ─────────────────────────────────────────────────────────────────
  [ROLES.ARQUITECTO]: [
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...FORMATOS_ACTIVIDAD_URL_RULES,
    ...COSTOS_URL_RULES,
    ...USERS_ASSIGNABLE_URL_RULES,
    ...CORE_RECURSOS_URL_RULES, ...ALMACEN_CORE_READ_URL_RULES, ...KPIS_EQUIPO_URL_RULES,
    ...COTIZACIONES_CORE_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...PROYECTOS_CORE_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    ...CORE_OLA1_URL_RULES,
    // OPS — lectura total + aprobación de actividades y evidencias
    { path: '/ops/**',                      scope: 'approve' },
    { path: '/api/activities/**',           scope: 'approve' },
    { path: '/api/activity-evidence/**',    scope: 'approve' },
    { path: '/api/evidences/**',            scope: 'approve' },
    { path: '/api/projects/**',             scope: 'write'   },
    { path: '/api/service-sheets/**',       scope: 'write'   },
    { path: '/api/maintenance/**',          scope: 'write'   },
    { path: '/api/maintenance-contracts/**', scope: 'write'   },
    { path: '/api/gps/**',    methods: ['GET'], scope: 'read' },
    // Firma primero los viáticos de los proyectos que lleva (24-12-2026); cuáles, lo dice el servicio.
    { path: '/api/viatics/*/approve', methods: ['PATCH'], scope: 'approve' },
    { path: '/api/vehicles/**', methods: ['GET'], scope: 'read' },
    // Tenía `tools.inventory` y esta lista lo dejaba fuera: consulta el inventario y los préstamos, sin administrarlos.
    { path: '/api/tool-requests', methods: ['GET'], scope: 'read' },
    { path: '/api/tool-requests/inventory', methods: ['GET'], scope: 'read' },
    { path: '/api/tool-requests/resumen', methods: ['GET'], scope: 'read' },
    // Asigna actividades: ve qué herramienta trae la persona a la que asigna.
    { path: '/api/tool-requests/kits/users', methods: ['GET'], scope: 'read' },
    // ERP parcial — ve lo operacional, no finanzas ni usuarios
    { path: '/erp',                         scope: 'read' },
    { path: '/erp/dashboard',               scope: 'read' },
    { path: '/erp/architecture',            scope: 'write' },
    { path: '/erp/calendar',                scope: 'read'  },
    { path: '/erp/chat',                    scope: 'write' },
    { path: '/erp/documents/**',            scope: 'read'  },
    { path: '/api/chat/**',                 scope: 'write' },
    { path: '/api/documents/**',            methods: ['GET'], scope: 'read' },
    { path: '/erp/notifications-center',    scope: 'read'  },
    { path: '/erp/my-profile',              scope: 'write' },
    { path: '/erp/kb/**',                   scope: 'read'  },
    { path: '/erp/hr/orgchart', methods: ['GET'], scope: 'read' },
    // INTEGRA — el director técnico supervisa CCTV/ACS. `PAGE_MATRIX` ya se lo
    // daba; sin la regla aquí, `/me/navigation` le borraba los 18 módulos.
    { path: '/integra/**',                  scope: 'read'  },
    { path: '/api/integra/**', methods: ['GET'], scope: 'read' },
    // CRM parcial — ve proyectos y cotizaciones (aprueba técnicamente)
    { path: '/crm/projects/**',             scope: 'write' },
    { path: '/crm/quotes/**', methods: ['GET'], scope: 'read' },
    // API lectura general para reportes
    { path: '/api/users',   methods: ['GET'], scope: 'read' },
    { path: '/api/clients', methods: ['GET'], scope: 'read' },
    { path: '/api/ventas/proyectos/**', methods: ['GET'], scope: 'read' },
    ...CLIENTES_CORE_URL_RULES,
    ...SELF_ATTENDANCE_URL_RULES,
    ...OPS_OPERATIONAL_PROJECTS_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // DIRECTOR DE OPERACIONES — aprueba viáticos/proyectos nivel alto
  // ─────────────────────────────────────────────────────────────────
  [ROLES.DIR_OPERACIONES]: [
    // Vehículos: su rol ya trae `vehicles.review` e inventario y la pantalla le ofrecía aprobar, prestar y dar de alta,
    // pero la matriz contestaba 403 (24-12-2026). Firmar la solicitud lo sigue decidiendo la cadena de aprobación.
    { path: '/api/vehicles/**', scope: 'approve' },
    ...SERVICIOS_CORE_URL_RULES,
    ...ACTIVIDADES_GESTION_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    // 07-11: el tablero de asistencias de su gente (su modo en `section-views` es gestionar).
    { path: '/erp/asistencias', scope: 'write' },
    { path: '/erp/asistencias/**', scope: 'write' },
    ...KPIS_EQUIPO_URL_RULES,
    ...COSTOS_URL_RULES,
    ...ACTIVIDAD_PROPIA_URL_RULES,
    ...CORE_RECURSOS_URL_RULES, ...ALMACEN_CORE_READ_URL_RULES,
    ...COTIZACIONES_CORE_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...PROYECTOS_CORE_URL_RULES,
    ALTA_RAPIDA_PROYECTO_URL_RULE,
    ...ACTIVIDAD_DEL_PROYECTO_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    ...ACTIVITY_SUPERIOR_URL_RULES,
    // Revisa el uniforme en la entrada de su gente (el servicio decide a quién).
    ...ATTENDANCE_UNIFORME_URL_RULES,
    { path: '/erp', scope: 'read' },
    { path: '/erp/dashboard', scope: 'read' },
    { path: '/erp/executive', scope: 'read' },
    { path: '/erp/approvals/**', scope: 'approve' },
    { path: '/erp/architecture', scope: 'read' },
    { path: '/erp/companies/**', scope: 'write' },
    { path: '/erp/calendar', scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/documents/**', scope: 'read' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/finance/**', scope: 'approve' },
    { path: '/erp/procurement/**', scope: 'approve' },
    { path: '/erp/warehouse/**', scope: 'read' },
    { path: '/erp/analytics/**', scope: 'read' },
    { path: '/erp/kb/**', scope: 'read' },
    { path: '/erp/news', scope: 'read' },
    { path: '/erp/hr/orgchart', methods: ['GET'], scope: 'read' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/ops/**', scope: 'read' },
    { path: '/crm/dashboard', scope: 'read' },
    { path: '/crm/quotes/**', scope: 'approve' },
    { path: '/crm/projects/**', scope: 'read' },
    { path: '/crm/tenders/**', scope: 'read' },
    { path: '/crm/pipeline', scope: 'read' },
    { path: '/crm/reports', scope: 'read' },
    { path: '/api/**', methods: ['GET'], scope: 'read' },
    { path: '/api/workflow/**', scope: 'approve' },
    { path: '/api/projects/**', scope: 'write' },
    { path: '/api/viaticos/**', scope: 'approve' },
    { path: '/api/viatics/**', scope: 'approve' },
    { path: '/api/cotizaciones/**', scope: 'approve' },
    { path: '/api/smart-quote/**', scope: 'approve' },
    { path: '/erp/facilities/**', scope: 'write' },
    { path: '/integra/**', scope: 'write' },
    { path: '/api/access-control/**', scope: 'write' },
    { path: '/api/integra/**', scope: 'write' },
    ...CLIENTES_CORE_URL_RULES,
    ...SELF_ATTENDANCE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // DIRECTOR ADMINISTRATIVO — finanzas, compras, RH (alto nivel)
  // ─────────────────────────────────────────────────────────────────
  [ROLES.DIR_ADMIN]: [
    // Vehículos: su rol ya trae `vehicles.review` e inventario y la pantalla le ofrecía aprobar, prestar y dar de alta,
    // pero la matriz contestaba 403 (24-12-2026). Firmar la solicitud lo sigue decidiendo la cadena de aprobación.
    { path: '/api/vehicles/**', scope: 'approve' },
    ...SERVICIOS_CORE_URL_RULES,
    ...ACTIVIDADES_GESTION_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...GESTION_VIATICOS_URL_RULES,
    ...CORE_RECURSOS_URL_RULES,
    ...SALIDA_DE_OTRO_URL_RULES,
    ...COSTOS_URL_RULES,
    ...ACTIVIDAD_PROPIA_URL_RULES,
    ...COTIZACIONES_CORE_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...PROYECTOS_CORE_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    ...ACTIVITY_SUPERIOR_URL_RULES,
    // Revisa el uniforme en la entrada de su gente (el servicio decide a quién).
    ...ATTENDANCE_UNIFORME_URL_RULES,
    // Quien ve el chat lo usa (escribir y marcar leído), igual que dirección.
    { path: '/api/chat/**', scope: 'write' },
    { path: '/erp/**', scope: 'admin' },
    { path: '/crm/dashboard', scope: 'read' },
    { path: '/crm/quotes/**', scope: 'approve' },
    { path: '/crm/reports', scope: 'read' },
    // Seguimiento comercial completo: `PAGE_MATRIX` y `section-views` ya la
    // tratan como gerencia de ventas; esta capa la dejaba en dashboard+quotes.
    { path: '/crm/leads/**', scope: 'read' },
    { path: '/crm/opportunities/**', scope: 'read' },
    { path: '/crm/clients/**', scope: 'read' },
    { path: '/crm/products/**', scope: 'read' },
    { path: '/crm/projects/**', scope: 'read' },
    { path: '/crm/templates/**', scope: 'read' },
    { path: '/crm/tenders/**', scope: 'read' },
    { path: '/crm/team', scope: 'read' },
    { path: '/crm/targets', scope: 'read' },
    { path: '/crm/pipeline', scope: 'read' },
    { path: '/crm/agenda', scope: 'read' },
    // Reportes de campo → facturación y seguimiento a cliente.
    { path: '/ops/activities/**', methods: ['GET'], scope: 'read' },
    { path: '/ops/projects/**', methods: ['GET'], scope: 'read' },
    { path: '/api/**', methods: ['GET'], scope: 'read' },
    { path: '/api/accounting/**', scope: 'approve' },
    { path: '/api/procurement/**', scope: 'approve' },
    { path: '/api/smart-quote/**', scope: 'approve' },
    { path: '/api/hr/**', scope: 'approve' },
    { path: '/api/users/**', scope: 'admin' },
    { path: '/api/workflow/**', scope: 'approve' },
    { path: '/api/access-control/**', scope: 'write' },
    ...CLIENTES_CORE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // COORD ADMINISTRATIVO — segundo nivel de aprobación
  // ─────────────────────────────────────────────────────────────────
  [ROLES.COORD_ADMIN]: [
    ...SERVICIOS_CORE_URL_RULES,
    // Liz es la gestora de vehículos: aprueba solicitudes, revisa daños e incidencias. Su rol ya trae
    // `vehicles.review` y la cadena de aprobación pasa por ella, pero la matriz le negaba `/api/vehicles`.
    { path: '/api/vehicles/**', scope: 'approve' },
    ...ACTIVIDADES_GESTION_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...GESTION_VIATICOS_URL_RULES,
    // 07-11: el tablero de asistencias de su gente (su modo en `section-views` es gestionar).
    { path: '/erp/asistencias', scope: 'write' },
    { path: '/erp/asistencias/**', scope: 'write' },
    ...KPIS_EQUIPO_URL_RULES,
    ...COSTOS_URL_RULES,
    ...USERS_ASSIGNABLE_URL_RULES,
    ...ACTIVIDAD_PROPIA_URL_RULES,
    ...CORE_RECURSOS_URL_RULES, ...ALMACEN_CORE_URL_RULES,
    ...COTIZACIONES_CORE_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...PROYECTOS_CORE_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    ...ACTIVITY_SUPERIOR_URL_RULES,
    // Revisa el uniforme en la entrada de su gente (el servicio decide a quién).
    ...ATTENDANCE_UNIFORME_URL_RULES,
    { path: '/erp', scope: 'read' },
    { path: '/erp/dashboard', scope: 'read' },
    { path: '/erp/approvals/**', scope: 'approve' },
    { path: '/erp/companies/**', scope: 'write' },
    { path: '/erp/calendar', scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/documents/**', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/erp/accounting/**', scope: 'write' },
    { path: '/erp/banking/**', scope: 'write' },
    { path: '/erp/contabilidad/**', scope: 'write' },
    { path: '/erp/contabilidad', scope: 'write' },
    { path: '/erp/finance/**', scope: 'approve' },
    { path: '/erp/procurement/**', scope: 'approve' },
    { path: '/erp/warehouse/**', scope: 'write' },
    { path: '/erp/users', methods: ['GET'], scope: 'read' },
    // HR_MANAGERS en `section-views`: plantilla, incidencias, KPIs y organigrama.
    { path: '/erp/hr', methods: ['GET'], scope: 'read' },
    { path: '/erp/hr/fines', scope: 'write' },
    { path: '/erp/hr/kpis', methods: ['GET'], scope: 'read' },
    { path: '/erp/hr/orgchart', methods: ['GET'], scope: 'read' },
    { path: '/erp/kb/**', scope: 'read' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/erp/news', scope: 'read' },
    { path: '/api/users', methods: ['GET'], scope: 'read' },
    { path: '/api/users/profile/**', scope: 'write' },
    { path: '/api/company/**', scope: 'write' },
    { path: '/api/accounting/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    // Quien liga un pago con su gasto también lo desliga si se equivocó.
    { path: '/api/accounting/workspace/mesa/vinculos/*', methods: ['DELETE'], scope: 'write' },
    { path: '/api/procurement/**', scope: 'approve' },
    { path: '/api/viaticos/**', scope: 'approve' },
    { path: '/api/viatics/**', scope: 'approve' },
    { path: '/api/expenses/**', scope: 'write' },
    { path: '/api/clients/**', scope: 'write' },
    { path: '/api/inventories/**', scope: 'write' },
    { path: '/api/warehouse/**', scope: 'write' },
    { path: '/api/stock/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/catalog/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/documents/**', scope: 'write' },
    { path: '/api/internal-comunicados/**', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/workflow/**', scope: 'approve' },
    { path: '/crm/dashboard', scope: 'read' },
    { path: '/crm/leads/**', scope: 'write' },
    { path: '/crm/clients/**', scope: 'write' },
    { path: '/crm/opportunities/**', scope: 'write' },
    { path: '/crm/quotes/**', scope: 'write' },
    { path: '/crm/pipeline', scope: 'read' },
    { path: '/crm/products/**', scope: 'write' },
    { path: '/crm/projects/**', scope: 'read' },
    { path: '/crm/agenda', scope: 'read' },
    { path: '/ops/tools/**', scope: 'read' },
    // Reportes de campo → facturación y seguimiento a cliente.
    { path: '/ops/activities/**', methods: ['GET'], scope: 'read' },
    { path: '/ops/projects/**', methods: ['GET'], scope: 'read' },
    { path: '/api/tool-requests/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/ventas/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/cotizaciones/**', methods: ['GET', 'POST', 'PATCH', 'PUT'], scope: 'write' },
    { path: '/api/smart-quote/**', methods: ['GET', 'POST', 'PUT'], scope: 'write' },
    { path: '/api/accounting/invoices/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    ...CLIENTES_CORE_URL_RULES,
    ...SELF_ATTENDANCE_URL_RULES,
    ...OPS_OPERATIONAL_PROJECTS_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // ADMINISTRATIVO — primer nivel (operación día a día)
  // ─────────────────────────────────────────────────────────────────
  [ROLES.ADMINISTRATIVO]: [
    ...SERVICIOS_CORE_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...GESTION_VIATICOS_URL_RULES,
    ...FORMATOS_ACTIVIDAD_URL_RULES,
    ...COSTOS_URL_RULES,
    ...CORE_RECURSOS_URL_RULES, ...ALMACEN_CORE_URL_RULES,
    ...COTIZACIONES_CORE_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...PROYECTOS_CORE_URL_RULES,
    ALTA_RAPIDA_PROYECTO_URL_RULE,
    ...ACTIVIDAD_DEL_PROYECTO_URL_RULES,
    ...MEETINGS_STAFF_URL_RULES,
    ...CORE_OLA1_URL_RULES,
    { path: '/erp', scope: 'read' },
    { path: '/erp/dashboard', scope: 'read' },
    { path: '/erp/approvals', methods: ['GET'], scope: 'read' },
    { path: '/erp/companies/**', scope: 'write' },
    { path: '/erp/calendar', scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/documents/**', scope: 'write' },
    // Facturar es parte del puesto (Adam, 24-12-2026).
    { path: '/erp/invoicing/**', scope: 'write' },
    { path: '/erp/finance/viatics/**', scope: 'write' },
    { path: '/erp/finance/expenses/**', scope: 'write' },
    // Nómina: la web solo la muestra a finanzas@ (section-views); el controlador afina alcance.
    { path: '/erp/finance/employee-payments/**', scope: 'write' },
    { path: '/erp/finance/prenomina/**', scope: 'write' },
    { path: '/erp/finance/prenomina', methods: ['GET'], scope: 'write' },
    { path: '/erp/procurement/**', scope: 'write' },
    { path: '/erp/warehouse/**', scope: 'write' },
    { path: '/erp/hr/attendance', scope: 'write' },
    { path: '/erp/hr/lunch-breaks', scope: 'write' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/erp/news', scope: 'read' },
    { path: '/crm/quotes/**', scope: 'write' },
    { path: '/crm/clients/**', scope: 'write' },
    // Seguimiento a clientes (organigrama §2): leads, kanban y agenda comercial.
    { path: '/crm/leads/**', scope: 'write' },
    { path: '/crm/pipeline', scope: 'read' },
    { path: '/crm/agenda', scope: 'write' },
    // Flotilla: `resolveOpsPairNav(vehicles)` le da vista de equipo.
    { path: '/ops/vehicles/**', scope: 'read' },
    { path: '/api/vehicles/**', methods: ['GET'], scope: 'read' },
    { path: '/api/attendance/**', methods: ['GET', 'POST'], scope: 'write' },
    { path: '/api/lunch-breaks/**', methods: ['GET', 'POST', 'PUT'], scope: 'write' },
    { path: '/api/expenses/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/workflow/**', methods: ['GET', 'POST'], scope: 'read' },
    { path: '/api/viaticos/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/viatics/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    // Solo el control semanal: el servicio deja ver a la contadora (finanzas@) su alcance y a nadie más
    // del rol administrativo. Pagos (`/api/employee-payments`) siguen siendo de dirección y RH.
    CONTROL_NOMINA_URL_RULE,
    { path: '/api/documents/**', scope: 'write' },
    { path: '/api/internal-comunicados/**', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/clients/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/cotizaciones/**', methods: ['GET', 'POST', 'PATCH', 'PUT'], scope: 'write' },
    { path: '/api/smart-quote/**', methods: ['GET', 'POST', 'PUT'], scope: 'write' },
    { path: '/api/ventas/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/accounting/invoices/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    // Descartar un borrador que hizo mal. El servicio solo deja borradores y canceladas, sin pagos y en un mes abierto.
    { path: '/api/accounting/invoices/*', methods: ['DELETE'], scope: 'write' },
    { path: '/api/procurement/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/inventories/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/warehouse/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/stock/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/catalog/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/company/**', methods: ['GET'], scope: 'read' },
    { path: '/api/users', methods: ['GET'], scope: 'read' },
    { path: '/api/users/profile/**', scope: 'write' },
    ...CLIENTES_CORE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // COORD OPERACIONES — supervisa ing. de campo, project manager
  // ─────────────────────────────────────────────────────────────────
  [ROLES.COORD_OPERACIONES]: [
    // Preautoriza las multas (primer paso de la cadena `multas`); cuál le toca lo dice el servicio.
    { path: '/api/fines/*/approve', methods: ['PATCH'], scope: 'approve' },
    ...SERVICIOS_CORE_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    // 07-11: despacha las solicitudes aprobadas de clientes al asignar una OT.
    { path: '/api/client-ticket-requests', methods: ['GET'], scope: 'read' },
    { path: '/api/client-ticket-requests/**', methods: ['GET'], scope: 'read' },
    ...FORMATOS_ACTIVIDAD_URL_RULES,
    ...COSTOS_URL_RULES,
    ...USERS_ASSIGNABLE_URL_RULES,
    ...CORE_RECURSOS_URL_RULES, ...ALMACEN_CORE_READ_URL_RULES, ...KPIS_EQUIPO_URL_RULES,
    ...COTIZACIONES_CORE_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...PROYECTOS_CORE_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    ...CORE_OLA1_URL_RULES,
    { path: '/ops', scope: 'read' },
    { path: '/ops/dashboard', scope: 'read' },
    { path: '/ops/activities/**', scope: 'approve' },
    { path: '/ops/evidences/**', scope: 'approve' },
    { path: '/ops/projects/**', scope: 'write' },
    { path: '/ops/vehicles/**', scope: 'approve' },
    { path: '/ops/maintenance/**', scope: 'write' },
    { path: '/ops/support/**', scope: 'write' },
    { path: '/ops/noc/**', scope: 'read' },
    { path: '/ops/gps/**', scope: 'read' },
    { path: '/ops/assets/**', scope: 'write' },
    { path: '/ops/service-clients/**', scope: 'write' },
    { path: '/ops/tools/**', scope: 'read' },
    { path: '/ops/recruiting/**', scope: 'read' },
    { path: '/erp/calendar', scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/ops/chat', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/erp/dashboard', scope: 'read' },
    // Aprueba viáticos y cierres de OT; consulta expedientes y procedimientos.
    { path: '/erp/approvals/**', scope: 'approve' },
    { path: '/erp/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/kb/**', scope: 'read' },
    { path: '/erp/hr/orgchart', methods: ['GET'], scope: 'read' },
    { path: '/api/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/crm/quotes/**', methods: ['GET'], scope: 'read' },
    { path: '/api/activities/**', scope: 'approve' },
    { path: '/api/evidences/**', scope: 'approve' },
    { path: '/api/projects/**', scope: 'write' },
    { path: '/api/maintenance/**', scope: 'write' },
    { path: '/api/maintenance-contracts/**', scope: 'write' },
    { path: '/api/vehicles/**', scope: 'approve' },
    // Dónde está su gente, y solo su gente (Adam, 24-12-2026): lo recorta `GpsService`. Sin /api/gps/** amplio.
    { path: '/api/gps/team', methods: ['GET'], scope: 'read' },
    { path: '/api/service-sheets/**', scope: 'write' },
    { path: '/api/tool-requests/**', methods: ['GET', 'POST', 'PUT', 'PATCH'], scope: 'write' },
    // PAGE_MATRIX ya da `/ops/**` (incl. viáticos de equipo). Sin estas reglas
    // la web/app abrían el dashboard y reventaban en GET /api/viatics (403).
    { path: '/ops/viatics/**', scope: 'approve' },
    { path: '/api/viaticos/**', scope: 'approve' },
    { path: '/api/viatics/**', scope: 'approve' },
    { path: '/integra/**', scope: 'write' },
    { path: '/api/integra/**', scope: 'write' },
    ...CLIENTES_CORE_URL_RULES,
    ...SELF_ATTENDANCE_URL_RULES,
    ...OPS_OPERATIONAL_PROJECTS_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // INGENIERO DE CAMPO — solo lo suyo
  // ─────────────────────────────────────────────────────────────────
  [ROLES.ING_CAMPO]: [
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...SERVICIOS_CORE_URL_RULES,
    ...FORMATOS_ACTIVIDAD_URL_RULES,
    ...CORE_RECURSOS_URL_RULES,
    ...MEETINGS_STAFF_URL_RULES,
    ...CORE_OLA1_URL_RULES,
    // Páginas frontend
    { path: '/ops', scope: 'read' },
    { path: '/ops/dashboard', scope: 'read' },
    { path: '/ops/chat', scope: 'write' },
    { path: '/ops/activities/**', scope: 'read' },
    { path: '/ops/evidences/**', scope: 'write' },
    { path: '/ops/viatics/**', scope: 'write' },
    { path: '/ops/vehicles', scope: 'read' },
    { path: '/ops/tools', scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    // El técnico consulta manuales y su calendario de servicios: `PAGE_MATRIX`
    // y `section-views` ya se los daban, esta capa los borraba.
    { path: '/erp/calendar', methods: ['GET'], scope: 'read' },
    { path: '/erp/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/api/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/erp/hr/attendance', scope: 'write' },
    { path: '/erp/hr/lunch-breaks', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/activities/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/activity-evidence/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/evidences/**', methods: ['GET', 'POST', 'PATCH', 'DELETE'], scope: 'write' },
    { path: '/api/viaticos/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/viatics/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/attendance/**', methods: ['GET', 'POST'], scope: 'write' },
    { path: '/api/lunch-breaks/**', methods: ['GET', 'POST', 'PUT'], scope: 'write' },
    { path: '/api/gps/heartbeat', methods: ['POST'], scope: 'write' },
    { path: '/api/vehicles/**', methods: ['GET'], scope: 'read' },
    { path: '/api/tool-requests/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/service-sheets/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    ...OPS_OPERATIONAL_PROJECTS_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // INGENIERO DE SOPORTE — tickets, NOC, mantenimiento
  // ─────────────────────────────────────────────────────────────────
  [ROLES.ING_SOPORTE]: [
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...SERVICIOS_CORE_URL_RULES,
    ...FORMATOS_ACTIVIDAD_URL_RULES,
    ...CORE_RECURSOS_URL_RULES, ...KPIS_EQUIPO_URL_RULES,
    ...MEETINGS_STAFF_URL_RULES,
    ...CORE_OLA1_URL_RULES,
    ...SELF_ATTENDANCE_URL_RULES,
    // Sin Cotizaciones (Adam, 03-11): trae costos y deja enviar. Si le piden apoyo, entra solo a esa
    // por `cotizacion-abierta`.
    ...CCTV_DISENOS_URL_RULES,
    { path: '/ops', scope: 'read' },
    { path: '/ops/dashboard', scope: 'read' },
    { path: '/ops/chat', scope: 'write' },
    { path: '/ops/support/**', scope: 'write' },
    { path: '/ops/noc/**', scope: 'write' },
    { path: '/ops/maintenance/**', scope: 'write' },
    { path: '/ops/assets/**', scope: 'read' },
    { path: '/ops/service-clients/**', scope: 'read' },
    { path: '/ops/activities/**', scope: 'read' },
    { path: '/ops/evidences/**', scope: 'read' },
    { path: '/ops/my-viatics/**', scope: 'write' },
    { path: '/ops/tools/**', scope: 'read' },
    { path: '/erp/hr/attendance', scope: 'write' },
    { path: '/erp/hr/lunch-breaks', scope: 'write' },
    { path: '/erp/kb/**', scope: 'write' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/calendar', methods: ['GET'], scope: 'read' },
    { path: '/erp/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/api/documents/**', methods: ['GET'], scope: 'read' },
    // Cotiza refacciones y renovaciones de contrato.
    { path: '/crm/quotes/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/activities/**', scope: 'write' },
    { path: '/api/activities', scope: 'write' },
    { path: '/api/activity-evidence/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/evidences/**', methods: ['GET', 'POST', 'PATCH', 'DELETE'], scope: 'write' },
    { path: '/api/client-ticket-requests/**', scope: 'write' },
    { path: '/api/sla/**', scope: 'read' },
    { path: '/api/sla-tracker/**', scope: 'write' },
    { path: '/api/maintenance/**', scope: 'write' },
    { path: '/api/maintenance-contracts/**', scope: 'read' },
    { path: '/api/devices/**', scope: 'read' },
    { path: '/api/noc/**', scope: 'write' },
    { path: '/api/inventories/**', methods: ['GET', 'POST', 'PATCH'], scope: 'read' },
    { path: '/api/service-clients/**', methods: ['GET', 'POST', 'PUT', 'PATCH'], scope: 'write' },
    { path: '/api/assets/**', scope: 'read' },
    { path: '/api/tool-requests/**', methods: ['GET'], scope: 'read' },
    { path: '/api/kb/**', scope: 'write' },
    { path: '/api/attendance/**', methods: ['GET', 'POST'], scope: 'write' },
    { path: '/api/lunch-breaks/**', methods: ['GET', 'POST', 'PUT'], scope: 'write' },
    // GPS propio al fichar (SELF_ATTENDANCE); sin /api/gps/** amplio → no live team.
    { path: '/api/viaticos/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/viatics/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    // Flotilla / detalle: soporte debe ver igual que ing_campo
    { path: '/api/vehicles/**', methods: ['GET'], scope: 'read' },
    { path: '/integra/**', scope: 'write' },
    { path: '/api/integra/**', scope: 'write' },
  ],
  // ─────────────────────────────────────────────────────────────────
  // ENCARGADO DE SOPORTE — coordina soporte (puede asignar OT)
  // ─────────────────────────────────────────────────────────────────
  [ROLES.ENC_SOPORTE]: [
    ...SERVICIOS_CORE_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...FORMATOS_ACTIVIDAD_URL_RULES,
    ...COSTOS_URL_RULES,
    ...USERS_ASSIGNABLE_URL_RULES,
    ...CORE_RECURSOS_URL_RULES, ...KPIS_EQUIPO_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    ...CORE_OLA1_URL_RULES,
    ...SELF_ATTENDANCE_URL_RULES,
    ...COTIZACIONES_CORE_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    { path: '/ops', scope: 'read' },
    { path: '/ops/dashboard', scope: 'read' },
    { path: '/ops/chat', scope: 'write' },
    { path: '/ops/support/**', scope: 'write' },
    { path: '/ops/noc/**', scope: 'write' },
    { path: '/ops/maintenance/**', scope: 'write' },
    { path: '/ops/assets/**', scope: 'read' },
    { path: '/ops/service-clients/**', scope: 'read' },
    { path: '/ops/activities/**', scope: 'read' },
    { path: '/ops/evidences/**', scope: 'read' },
    { path: '/ops/my-viatics/**', scope: 'write' },
    { path: '/ops/tools/**', scope: 'read' },
    { path: '/erp/hr/attendance', scope: 'write' },
    { path: '/erp/hr/lunch-breaks', scope: 'write' },
    { path: '/erp/kb/**', scope: 'write' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/calendar', methods: ['GET'], scope: 'read' },
    { path: '/erp/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/api/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/crm/quotes/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/activities/**', scope: 'approve' }, // API valida ACTIVITIES_MANAGE
    { path: '/api/activities', scope: 'approve' },
    { path: '/api/activity-evidence/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/evidences/**', methods: ['GET', 'POST', 'PATCH', 'DELETE'], scope: 'write' },
    { path: '/api/client-ticket-requests/**', scope: 'write' },
    { path: '/api/sla/**', scope: 'read' },
    { path: '/api/sla-tracker/**', scope: 'write' },
    { path: '/api/maintenance/**', scope: 'write' },
    { path: '/api/maintenance-contracts/**', scope: 'read' },
    { path: '/api/devices/**', scope: 'read' },
    { path: '/api/noc/**', scope: 'write' },
    { path: '/api/inventories/**', methods: ['GET', 'POST', 'PATCH'], scope: 'read' },
    { path: '/api/service-clients/**', methods: ['GET', 'POST', 'PUT', 'PATCH'], scope: 'write' },
    { path: '/api/assets/**', scope: 'read' },
    { path: '/api/tool-requests/**', methods: ['GET'], scope: 'read' },
    { path: '/api/kb/**', scope: 'write' },
    { path: '/api/attendance/**', methods: ['GET', 'POST'], scope: 'write' },
    { path: '/api/lunch-breaks/**', methods: ['GET', 'POST', 'PUT'], scope: 'write' },
    { path: '/api/viaticos/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/viatics/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    // Flotilla / detalle: encargado de soporte no debe tener menos que soporte
    { path: '/api/vehicles/**', methods: ['GET'], scope: 'read' },
    { path: '/integra/**', scope: 'write' },
    { path: '/api/integra/**', scope: 'write' },
    ...CLIENTES_CORE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // COORD VENTAS — gerente comercial
  // ─────────────────────────────────────────────────────────────────
  [ROLES.COORD_VENTAS]: [
    ...KPIS_EQUIPO_URL_RULES,
    ...VENTAS_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...COSTOS_PROYECTO_URL_RULES,
    ...USERS_ASSIGNABLE_URL_RULES,
    ...ACTIVIDAD_PROPIA_URL_RULES,
    ...CORE_RECURSOS_URL_RULES,
    ...CLIENTES_CORE_URL_RULES,
    ...COTIZACIONES_CORE_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...PROYECTOS_CORE_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    ...ACTIVITY_SUPERIOR_URL_RULES,
    { path: '/crm/**', scope: 'approve' },
    { path: '/crm/chat', scope: 'write' },
    { path: '/erp/dashboard', scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    // Le faltaba hasta su propio calendario. Aprobaciones (descuentos, cierres)
    // y KB corresponden a su nivel; los leads del sitio son materia de ventas.
    { path: '/erp/calendar', methods: ['GET'], scope: 'read' },
    { path: '/erp/approvals/**', scope: 'approve' },
    { path: '/erp/kb/**', scope: 'read' },
    { path: '/erp/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/hr/orgchart', methods: ['GET'], scope: 'read' },
    { path: '/studio/contacts', methods: ['GET'], scope: 'read' },
    { path: '/studio/leads', methods: ['GET'], scope: 'read' },
    { path: '/api/documents/**', methods: ['GET'], scope: 'read' },
    { path: '/api/contact-messages/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/ventas/**', scope: 'approve' },
    { path: '/api/cotizaciones/**', scope: 'approve' },
    { path: '/api/smart-quote/**', scope: 'approve' },
    { path: '/api/tenders/**', scope: 'write' },
    { path: '/api/sales-targets/**', scope: 'write' },
    { path: '/api/clients/**', scope: 'write' },
    { path: '/api/crm-activities/**', scope: 'write' },
    ...SELF_ATTENDANCE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // VENDEDOR — CRM (sus leads, clientes, cotizaciones)
  // ─────────────────────────────────────────────────────────────────
  [ROLES.VENDEDOR]: [
    ...KPIS_EQUIPO_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...VENTAS_URL_RULES,
    ...COSTOS_PROYECTO_URL_RULES,
    ...ACTIVIDAD_PROPIA_URL_RULES,
    // 07-11: cotiza desde Core (`ROLES_QUE_COTIZAN`); la página `/erp/cotizaciones` le faltaba.
    ...COTIZACIONES_CORE_URL_RULES,
    ...CORE_RECURSOS_URL_RULES,
    ...MEETINGS_STAFF_URL_RULES,
    ...CLIENTES_CORE_URL_RULES,
    // 17-11: «Proyectos» del CRM abre el listado único /erp/proyectos (maestro). Solo páginas:
    // qué proyectos ve lo sigue decidiendo el alcance del servicio.
    { path: '/erp/proyectos', scope: 'read' },
    { path: '/erp/proyectos/**', scope: 'read' },
    { path: '/crm', scope: 'read' },
    { path: '/crm/dashboard', scope: 'read' },
    { path: '/crm/chat', scope: 'write' },
    { path: '/crm/leads/**', scope: 'write' },
    { path: '/crm/clients/**', scope: 'write' },
    { path: '/crm/opportunities/**', scope: 'write' },
    { path: '/crm/quotes/**', scope: 'write' },
    { path: '/crm/quotes/builder', scope: 'write' },
    { path: '/crm/templates/**', scope: 'read' },
    { path: '/crm/agenda', scope: 'write' },
    { path: '/crm/products', scope: 'read' },
    { path: '/crm/targets', scope: 'read' },
    { path: '/crm/pipeline', scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/calendar', methods: ['GET'], scope: 'read' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/ventas/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/cotizaciones/**', methods: ['GET', 'POST', 'PATCH', 'PUT'], scope: 'write' },
    { path: '/api/smart-quote/**', methods: ['GET', 'POST', 'PUT'], scope: 'write' },
    { path: '/api/clients/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/catalog/**', methods: ['GET'], scope: 'read' },
    { path: '/api/crm-activities/**', methods: ['GET', 'POST', 'PATCH', 'DELETE'], scope: 'write' },
    ...SELF_ATTENDANCE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // LÍDER DISEÑO — Studio completo
  // ─────────────────────────────────────────────────────────────────
  [ROLES.LIDER_DISENO]: [
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...FORMATOS_ACTIVIDAD_URL_RULES,
    ...CORE_RECURSOS_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    // Daniela (diseño) también es personal Core: actividades, asistencia, comida y chat.
    ...CORE_OLA1_URL_RULES,
    { path: '/studio/**', scope: 'admin' },
    { path: '/erp/dashboard', scope: 'read' },
    // Material comercial: cotiza y mantiene catálogo y plantillas de marca.
    { path: '/crm/quotes/**', methods: ['GET'], scope: 'read' },
    { path: '/crm/products/**', scope: 'write' },
    { path: '/crm/templates/**', scope: 'write' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/calendar', methods: ['GET'], scope: 'read' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/cotizaciones/**', methods: ['GET'], scope: 'read' },
    VISTA_PREVIA_COTIZACION_URL_RULE,
    { path: '/api/catalog/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/api/projects/**', scope: 'write' },
    { path: '/api/hero-slides/**', scope: 'write' },
    { path: '/api/hero-video/**', scope: 'write' },
    { path: '/api/social-posts/**', scope: 'write' },
    { path: '/api/case-studies/**', scope: 'write' },
    { path: '/api/studio/page-content/**', scope: 'write' },
    { path: '/api/news/**', scope: 'write' },
    { path: '/api/newsletter/**', scope: 'write' },
    { path: '/api/contact-messages/**', scope: 'read' },
    { path: '/api/company/**', scope: 'write' },
    ...SELF_ATTENDANCE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // DISEÑADOR — solo sus tareas en Studio
  // ─────────────────────────────────────────────────────────────────
  [ROLES.DISENADOR]: [
    ...KPIS_EQUIPO_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...ACTIVIDAD_PROPIA_URL_RULES,
    ...CORE_RECURSOS_URL_RULES,
    ...MEETINGS_STAFF_URL_RULES,
    { path: '/studio', scope: 'read' },
    { path: '/studio/dashboard', scope: 'read' },
    { path: '/studio/pages/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/studio/news/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/studio/social/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/studio/cases/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/studio/contacts', methods: ['GET'], scope: 'read' },
    { path: '/studio/leads', methods: ['GET'], scope: 'read' },
    // Apoya en cotizaciones y catálogo (`PAGE_MATRIX` ya se los concede).
    { path: '/crm/quotes/**', methods: ['GET'], scope: 'read' },
    { path: '/crm/products/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/calendar', methods: ['GET'], scope: 'read' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/cotizaciones/**', methods: ['GET'], scope: 'read' },
    VISTA_PREVIA_COTIZACION_URL_RULE,
    { path: '/api/catalog/**', methods: ['GET'], scope: 'read' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/api/projects/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/hero-slides/**', methods: ['GET', 'POST', 'PUT', 'PATCH'], scope: 'write' },
    { path: '/api/hero-video/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/social-posts/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/case-studies/**', methods: ['GET', 'POST', 'PATCH', 'DELETE'], scope: 'write' },
    { path: '/api/studio/page-content/**', methods: ['GET', 'PUT', 'POST'], scope: 'write' },
    { path: '/api/news/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    ...SELF_ATTENDANCE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // RH
  // ─────────────────────────────────────────────────────────────────
  [ROLES.RH]: [
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    // 07-11: el tablero de asistencias de su gente (su modo en `section-views` es gestionar).
    { path: '/erp/asistencias', scope: 'write' },
    { path: '/erp/asistencias/**', scope: 'write' },
    ...KPIS_EQUIPO_URL_RULES,
    // Dónde está cada quien y su recorrido (Adam, 21-12-2026: «CEO y Tere todos»); lo exige también el servicio.
    { path: '/api/gps/team', methods: ['GET'], scope: 'read' },
    { path: '/api/gps/trajectory', methods: ['GET'], scope: 'read' },
    // La evidencia de lo que supervisa, solo lectura: la decide el jefe de cada quien.
    { path: '/api/activity-evidence/*/campos', methods: ['GET'], scope: 'read' },
    { path: '/api/activity-evidence/*/geocerca', methods: ['GET'], scope: 'read' },
    // Mueve el trabajo de todos menos el de dirección (Adam, 24-12-2026): asignar, corregir y cambiar de fecha. Cancelar,
    // reasignar y reprogramar van en ACTIVITY_SUPERIOR_URL_RULES. Lo decide `puede-gestionar.ts` y la cadena de mando.
    { path: '/api/activities', methods: ['POST'], scope: 'write' },
    { path: '/api/activities/*', methods: ['PATCH'], scope: 'write' },
    { path: '/api/activities/*/evidencia-campos', methods: ['PUT'], scope: 'write' },
    { path: '/api/activities/*/herramientas', methods: ['PUT'], scope: 'write' },
    { path: '/api/activities/*/adjuntos', methods: ['POST'], scope: 'write' },
    { path: '/api/activities/*/incidencias', methods: ['POST'], scope: 'write' },
    { path: '/api/activities/*/incidencias/**', methods: ['PATCH'], scope: 'write' },
    { path: '/api/activities/*/recomendaciones', methods: ['POST'], scope: 'write' },
    { path: '/api/activities/*/recomendaciones/*', methods: ['PATCH'], scope: 'write' },
    { path: '/api/equipos-catalogo', methods: ['GET', 'POST'], scope: 'write' },
    { path: '/api/activity-evidence/*/evidencia.zip', methods: ['GET'], scope: 'read' },
    // Lo que pide el formulario de asignar: la lista de proyectos (sin montos, `OcultarMontosInterceptor`) y el kit de la persona.
    { path: '/api/operational-projects', methods: ['GET'], scope: 'read' },
    { path: '/api/tool-requests/kits/users', methods: ['GET'], scope: 'read' },
    // Tere supervisa sin actividades propias: pizarra sí, «Mis actividades» no.
    // Sus festivos en «Mi día» (antes llegaban por FORMATOS_ACTIVIDAD_URL_RULES, que RH ya no tiene).
    { path: '/api/festivos/mio', methods: ['GET'], scope: 'read' },
    { path: '/erp/pizarra', scope: 'write' },
    { path: '/erp/pizarra/**', scope: 'write' },
    // 18-12-2026 (Adam): supervisa «tipo Christian»: qué hace cada quien ahora, solo lectura.
    { path: '/erp/actividades/ahora', scope: 'read' },
    { path: '/api/actividades-panel/en-curso', methods: ['GET'], scope: 'read' },
    { path: '/api/activities/**', methods: ['GET'], scope: 'read' },
    { path: '/api/me/**', methods: ['GET'], scope: 'read' },
    ...USERS_ASSIGNABLE_URL_RULES,
    ...CORE_RECURSOS_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...MEETINGS_LEAD_URL_RULES,
    ...ACTIVITY_SUPERIOR_URL_RULES,
    { path: '/erp', scope: 'read' },
    { path: '/erp/dashboard', scope: 'read' },
    { path: '/erp/hr/**', scope: 'write' },
    { path: '/erp/finance/employee-payments/**', scope: 'write' },
    { path: '/erp/finance/prenomina/**', scope: 'write' },
    { path: '/erp/finance/prenomina', methods: ['GET'], scope: 'write' },
    // `resolveViaticsSidebarHome` manda a RH al home de viáticos en finanzas ERP.
    { path: '/erp/finance/viatics/**', scope: 'read' },
    // Autoriza permisos, vacaciones e incidencias del personal.
    { path: '/erp/approvals/**', scope: 'approve' },
    { path: '/erp/kb/**', scope: 'read' },
    { path: '/api/workflow/**', methods: ['GET', 'POST'], scope: 'approve' },
    { path: '/erp/calendar', scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/documents/**', scope: 'write' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    { path: '/ops/recruiting/**', scope: 'write' },
    { path: '/api/hr/**', scope: 'write' },
    { path: '/api/employee-payments/**', scope: 'write' },
    { path: '/api/overtime-approvals/**', scope: 'write' },
    { path: '/api/attendance-rejections/**', methods: ['GET'], scope: 'read' },
    { path: '/api/attendance/**', scope: 'write' },
    { path: '/api/cvs/**', scope: 'write' },
    { path: '/api/fines/**', scope: 'write' },
    { path: '/api/lunch-breaks/**', scope: 'write' },
    { path: '/api/users', methods: ['GET'], scope: 'read' },
    { path: '/api/users/bajas', methods: ['GET', 'POST'], scope: 'write' },
    { path: '/api/users/bajas/*', methods: ['GET', 'POST'], scope: 'write' },
    // Expediente digital, import Base_Personal y solicitudes RH (cola-03).
    { path: '/api/hr/expediente/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    { path: '/api/hr/personal-import/**', methods: ['POST'], scope: 'write' },
    { path: '/api/hr/solicitudes-aprobacion/**', methods: ['GET'], scope: 'write' },
    { path: '/api/documents/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    // 18-11 (Tere): Plantilla RRHH, ficha y KPIs. Lee personas, roles y áreas; solo escribe campos de RRHH
    // (PATCH :id/hr). No administra cuentas: PATCH/DELETE /api/users/:id siguen cerrados.
    { path: '/api/users/hr-staff', methods: ['GET'], scope: 'read' },
    { path: '/api/users/roles', methods: ['GET'], scope: 'read' },
    { path: '/api/users/departments', methods: ['GET'], scope: 'read' },
    { path: '/api/users/*', methods: ['GET'], scope: 'read' },
    { path: '/api/users/*/hr', methods: ['GET', 'PATCH'], scope: 'write' },
    { path: '/api/analytics/bi/engineers', methods: ['GET'], scope: 'read' },
    ...CLIENT_ADMIN_WRITE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // CONTABILIDAD
  // ─────────────────────────────────────────────────────────────────
  [ROLES.CONTABILIDAD]: [
    ...KPIS_EQUIPO_URL_RULES,
    ...SUPERVISION_URL_RULES,
    ...REPORTES_URL_RULES,
    ...GESTION_VIATICOS_URL_RULES,
    ...COSTOS_URL_RULES,
    ...ACTIVIDAD_PROPIA_URL_RULES,
    ...CORE_RECURSOS_URL_RULES,
    ...CCTV_DISENOS_URL_RULES,
    ...MEETINGS_STAFF_URL_RULES,
    ...ACTIVITY_SUPERIOR_URL_RULES,
    { path: '/erp', scope: 'read' },
    { path: '/erp/dashboard', scope: 'read' },
    { path: '/erp/contabilidad/**', scope: 'write' },
    { path: '/erp/contabilidad', scope: 'write' },
    { path: '/erp/accounting/**', scope: 'write' },
    { path: '/erp/banking/**', scope: 'write' },
    { path: '/erp/invoicing/**', scope: 'write' },
    { path: '/erp/finance/**', scope: 'write' },
    { path: '/erp/calendar', scope: 'read' },
    { path: '/erp/chat', scope: 'write' },
    { path: '/erp/documents/**', scope: 'read' },
    { path: '/api/chat/**', scope: 'write' },
    { path: '/api/documents/**', methods: ['GET'], scope: 'read' },
    // Autoriza gastos y comprobaciones (tier 60, ya previsto en `section-views`).
    { path: '/erp/approvals/**', scope: 'approve' },
    { path: '/erp/kb/**', scope: 'read' },
    { path: '/api/workflow/**', methods: ['GET', 'POST'], scope: 'approve' },
    { path: '/erp/notifications-center', scope: 'read' },
    { path: '/erp/my-profile', scope: 'write' },
    // Hacía falta abrir la cotización, no solo verla en el listado.
    { path: '/crm/quotes/**', methods: ['GET'], scope: 'read' },
    { path: '/crm/projects/**', methods: ['GET'], scope: 'read' },
    { path: '/api/cotizaciones/**', methods: ['GET'], scope: 'read' },
    VISTA_PREVIA_COTIZACION_URL_RULE,
    // Mesa contable (29-10): abrir la cotización que se factura (en Core `/crm/quotes` lleva a
    // `/erp/cotizaciones`) y la ficha del cliente para completar RFC, régimen y CP. Editar el
    // cliente ya lo da `CLIENT_ADMIN_WRITE_URL_RULES`; la cotización sigue siendo solo lectura.
    { path: '/erp/cotizaciones/*', methods: ['GET'], scope: 'read' },
    { path: '/erp/clientes', methods: ['GET'], scope: 'read' },
    { path: '/erp/clientes/**', methods: ['GET'], scope: 'read' },
    { path: '/api/ventas/clientes', methods: ['GET'], scope: 'read' },
    { path: '/api/ventas/clientes/**', methods: ['GET'], scope: 'read' },
    { path: '/api/accounting/**', scope: 'write' },
    // Preparación del timbrado (solo lectura; el controlador además restringe por rol).
    { path: '/api/pac/readiness', methods: ['GET'], scope: 'read' },
    { path: '/api/ventas/proyectos/**', methods: ['GET'], scope: 'read' },
    { path: '/api/expenses/**', scope: 'write' },
    CONTROL_NOMINA_URL_RULE,
    { path: '/api/employee-payments/**', methods: ['GET', 'POST'], scope: 'write' },
    { path: '/api/overtime-approvals/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
    ...CLIENT_ADMIN_WRITE_URL_RULES,
    ...SELF_ATTENDANCE_URL_RULES,
  ],

  // ─────────────────────────────────────────────────────────────────
  // CLIENTE EXTERNO — portal
  // ─────────────────────────────────────────────────────────────────
  [ROLES.CLIENTE]: [
    { path: '/tickets/**', scope: 'write' },
    { path: '/api/client-portal/**', scope: 'write' },
    { path: '/api/client-ticket-requests/**', scope: 'write' },
    { path: '/api/branch-portal/**', scope: 'read' },
    // Integra: solo su company (TenantInterceptor). Sin settings/sites write.
    { path: '/integra', scope: 'read' },
    { path: '/integra/**', scope: 'read' },
    { path: '/api/integra/health', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/dashboard', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/portfolio', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/capabilities', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/regions', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/sites', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/cameras', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/cameras/**', methods: ['GET', 'POST'], scope: 'read' },
    { path: '/api/integra/doors', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/doors/*/open', methods: ['POST'], scope: 'write' },
    { path: '/api/integra/devices', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/events', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/events/**', methods: ['POST'], scope: 'read' },
    { path: '/api/integra/push/events', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/push/events/**', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/push/stream', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/attendance', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/occupancy', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/presence/**', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/orgs', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/people', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/people/*/access', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/access-schedules', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/access-schedules/**', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/spaces', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/spaces/**', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/privilege-groups', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/vehicles', methods: ['GET'], scope: 'read' },
    { path: '/api/integra/alarms/**', methods: ['GET', 'POST'], scope: 'read' },
    { path: '/api/integra/event-router/**', methods: ['GET', 'POST'], scope: 'read' },
    { path: '/api/integra/visitors/**', methods: ['POST'], scope: 'write' },
    { path: '/api/integra/anpr/**', methods: ['POST'], scope: 'read' },
    { path: '/api/integra/sync/last', methods: ['GET'], scope: 'read' },
  ],
};

/* ──────────────────────────────────────────────────────────────────
 *  Normalización de paths legacy → canónicos
 * ────────────────────────────────────────────────────────────────── */

const LEGACY_PANEL_PREFIX_MAP: Record<string, string> = {
  '/core': '/erp',
  '/sales': '/crm',
  '/portal': '/tickets',
};

/** Normaliza un pathname/url al prefijo de panel canónico. */
export function normalizeUrlToCanonical(url: string): string {
  const clean = url.split('?')[0].replace(/\/+$/, '') || '/';
  for (const [legacy, canonical] of Object.entries(LEGACY_PANEL_PREFIX_MAP)) {
    if (clean === legacy) return canonical;
    if (clean.startsWith(`${legacy}/`)) return `${canonical}${clean.slice(legacy.length)}`;
  }
  return clean;
}

/* ──────────────────────────────────────────────────────────────────
 *  Matcher
 * ────────────────────────────────────────────────────────────────── */

function compilePattern(path: string): RegExp {
  const escaped = path
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\/\*\*/g, '(/.*)?')
    .replace(/\/\*/g, '/[^/]+')
    .replace(/:[a-zA-Z_]+/g, '[^/]+');
  return new RegExp(`^${escaped}$`);
}

const compiledCache = new Map<string, RegExp>();

function regexFor(path: string): RegExp {
  let r = compiledCache.get(path);
  if (!r) {
    r = compilePattern(path);
    compiledCache.set(path, r);
  }
  return r;
}

/**
 * Verifica si un rol puede acceder a una URL+método.
 *
 * @returns objeto con `allowed`, `scope` y la regla que matcheó (para auditoría).
 */
export function checkUrlAccess(
  role: RoleKey,
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
): { allowed: boolean; scope?: Scope; matchedRule?: string } {
  if (role === ROLES.SUPER_ADMIN) return { allowed: true, scope: 'admin' };

  // Normaliza: quita query, trailing slash, y mapea paths legacy → canónicos.
  const path = normalizeUrlToCanonical(url);

  const delPersonal = role === ROLES.CLIENTE ? [] : PERSONAL_URL_RULES;
  const rules = [...(URL_MATRIX[role] ?? []), ...delPersonal, ...SHARED_SESSION_URL_RULES];
  for (const rule of rules) {
    if (rule.methods && !rule.methods.includes(method)) continue;
    if (regexFor(rule.path).test(path)) {
      return { allowed: true, scope: rule.scope, matchedRule: rule.path };
    }
  }
  return { allowed: false };
}

/**
 * Almacén concedido por persona (`warehouse/almacen-access.ts`): la página y mover existencias,
 * almacenes y catálogo, igual que quien lo opera por su rol.
 */
export const ALMACEN_POR_CORREO_URL_RULES: UrlRule[] = [
  ...ALMACEN_CORE_URL_RULES,
  { path: '/api/stock/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
  { path: '/api/warehouse/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
  { path: '/api/catalog/**', methods: ['GET', 'POST', 'PATCH'], scope: 'write' },
  // «El que debe dar de alta es Iván, todo en el sistema» (Adam, 04-11-2026): unidades también, sin borrar.
  { path: '/api/vehicles/inventory', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/inventory/*', methods: ['PATCH'], scope: 'write' },
  // La ficha es la misma alta: sin esto corregía la unidad pero no podía anotarle un servicio ni un documento.
  { path: '/api/vehicles/ficha', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/ficha/leer-manual', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/ficha/rendimiento-oficial', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/ficha/*', methods: ['GET', 'PUT'], scope: 'write' },
  { path: '/api/vehicles/ficha/*/plan', methods: ['PUT'], scope: 'write' },
  { path: '/api/vehicles/ficha/*/servicios', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/ficha/*/documentos', methods: ['POST'], scope: 'write' },
  { path: '/api/vehicles/ficha/*/documentos/*', methods: ['PATCH'], scope: 'write' },
];

/**
 * Herramientas concedidas por persona (`tool-requests/tools-access.ts`): dar de alta, corregir y
 * llevar préstamos. Sin borrar: eso sigue siendo de dirección.
 */
export const HERRAMIENTAS_POR_CORREO_URL_RULES: UrlRule[] = [
  { path: '/api/tool-requests/**', methods: ['GET', 'POST', 'PUT', 'PATCH'], scope: 'write' },
];

/**
 * Mesa contable concedida por persona (`accounting/mesa-contable/mesa-por-correo.ts`): el dinero de
 * la empresa y sus bancos. No lleva `/api/employee-payments`: Nómina no se abre por aquí.
 */
export const MESA_CONTABLE_POR_CORREO_URL_RULES: UrlRule[] = [
  { path: '/erp/contabilidad', scope: 'write' },
  { path: '/erp/contabilidad/**', scope: 'write' },
  { path: '/erp/accounting/**', scope: 'write' },
  { path: '/erp/banking', scope: 'write' },
  { path: '/erp/banking/**', scope: 'write' },
  { path: '/api/accounting/**', scope: 'write' },
  // Facturas (desde el 24-12-2026 también las abre el rol administrativo).
  { path: '/erp/invoicing', scope: 'write' },
  { path: '/erp/invoicing/**', scope: 'write' },
];

/** Igual que `checkUrlAccess`, contra una lista de reglas dada (concesiones por persona). */
export function checkUrlRules(
  rules: UrlRule[],
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
): { allowed: boolean; scope?: Scope; matchedRule?: string } {
  const path = normalizeUrlToCanonical(url);
  for (const rule of rules) {
    if (rule.methods && !rule.methods.includes(method)) continue;
    if (regexFor(rule.path).test(path)) return { allowed: true, scope: rule.scope, matchedRule: rule.path };
  }
  return { allowed: false };
}

/** Devuelve todas las URLs permitidas para un rol (útil para introspección/UI). */
export function listAllowedUrls(role: RoleKey): UrlRule[] {
  return URL_MATRIX[role] ?? [];
}

