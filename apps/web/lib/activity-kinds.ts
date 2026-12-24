/**
 * Tipos de actividad Core (hub Actividades / pizarra).
 *
 * Tipos visibles al asignar = intersección:
 *   lo que el CREADOR puede crear × lo que el DESTINATARIO puede recibir.
 *
 * Encargados de área (+ comercial): Christian, David, Luis, Antonio, Daniela, Mónica.
 * Campo David (Joan/Israel/Juan): solo reciben tarea/proyecto/obra.
 * Soporte Antonio (Carolina/Alejandro/Roberto): solo reciben tarea/proyecto/servicio.
 * Josué Encargado de Obra: todo menos servicio
 * Paulina (contadora): tarea, comercial y administrativa, igual que Daniela y Mónica.
 * Quien no está en los mapas: crea solo tarea; recibe tarea y administrativa.
 * Al auto-asignarse: lo que crea más lo que recibe, más lo de su rol (`kindsForSelf`).
 */
import { ROLES, type RoleKey } from '@/lib/rbac/roles';
import type { ActivityProjectMode } from '@/lib/ops-activity-form';
import { isCeoEquivalentEmail } from '@/lib/platform-accounts';

export type ActivityKind = 'tarea' | 'proyecto' | 'obra' | 'servicio' | 'comercial' | 'administrativa';

/**
 * Clave de icono (sin emojis). La UI la traduce a un icono de @mui/icons-material
 * en components/ops/ActivityKindIcon.tsx.
 */
export type ActivityIconKey = ActivityKind | TareaTipoId;

export type ActivityKindMeta = {
  id: ActivityKind;
  title: string;
  help: string;
  icon: ActivityIconKey;
  projectMode: ActivityProjectMode;
  ticketType?: string;
  ticketTypeCustom?: string;
  needsServiceClient?: boolean;
  requiresSchedule?: boolean;
};

export const ORG_EMAILS = {
  ceo: 'gerencia@nexara.com.mx',
  developer: 'developer@nexara.com.mx',
  david: 'operaciones@nexara.com.mx',
  luis: 'direccion.operaciones@nexara.com.mx',
  antonio: 'jose.ramirez@nexara.com.mx',
  carolina: 'soporte@nexara.com.mx',
  alejandro: 'alejandro.gonzalez@nexara.com.mx',
  roberto: 'roberto.vivanco@nexara.com.mx',
  daniela: 'daniela.hernandez@nexara.com.mx',
  monica: 'soluciones@nexara.com.mx',
  paulina: 'finanzas@nexara.com.mx',
  joan: 'joan.sanchez@nexara.com.mx',
  israel: 'israel.ramos@nexara.com.mx',
  juan: 'juan.gonzalez@nexara.com.mx',
  josue: 'infraestructura@nexara.com.mx',
} as const;

export const ACTIVITY_KINDS: Record<ActivityKind, ActivityKindMeta> = {
  tarea: {
    id: 'tarea',
    title: 'Tarea',
    help: 'Del día, sin proyecto ni cliente.',
    icon: 'tarea',
    projectMode: 'without_project',
    // El subtipo (Levantamiento, Junta…) viaja en ticketTypeCustom; ver TAREA_TIPOS.
    ticketType: 'OTRO',
  },
  proyecto: {
    id: 'proyecto',
    title: 'Proyecto',
    help: 'Liga a un proyecto operativo y su cliente.',
    icon: 'proyecto',
    projectMode: 'with_project',
  },
  obra: {
    id: 'obra',
    title: 'Obra',
    help: 'Instalación / obra en sitio, ligada a proyecto.',
    icon: 'obra',
    projectMode: 'with_project',
    ticketType: 'INSTALACION',
    requiresSchedule: true,
  },
  servicio: {
    id: 'servicio',
    title: 'Servicio',
    help: 'Cliente de servicio. Luis → Antonio → soporte.',
    icon: 'servicio',
    projectMode: 'without_project',
    needsServiceClient: true,
    requiresSchedule: true,
  },
  comercial: {
    id: 'comercial',
    title: 'Comercial',
    help: 'Solo encargados de área.',
    icon: 'comercial',
    projectMode: 'without_project',
    ticketType: 'OTRO',
    ticketTypeCustom: 'COMERCIAL',
  },
  administrativa: {
    id: 'administrativa',
    title: 'Administrativa',
    help: 'Facturación, contabilidad, trámites, compras, reportes. Se entrega con capturas y archivo.',
    icon: 'administrativa',
    projectMode: 'without_project',
    ticketType: 'OTRO',
    ticketTypeCustom: 'ADMINISTRATIVA',
  },
};

/**
 * Subtipos de Tarea. Se guardan como ticketType OTRO + ticketTypeCustom = label.
 * Servicio, proyecto, obra y comercial no van aquí: ya tienen su propio tipo.
 *
 * 28-10: catálogo cerrado en cuatro familias (sin texto libre en el array). El 18-11 Adam
 * pidió de vuelta «Otro…» con nombre libre: se ofrece aparte al final de la lista y se
 * guarda como `ticketTypeCustom = "Otro: <nombre>"` para que KPIs y tiempos agrupen en
 * «Otro» y la ficha muestre el nombre. `otro` en el tipo sirve para leer eso y textos viejos.
 */
export type TareaTipoId =
  | 'instalacion'
  | 'cableado'
  | 'mantenimiento'
  | 'correctivo'
  | 'levantamiento'
  | 'recoleccion'
  | 'entrega'
  | 'preparacion'
  | 'diseno'
  | 'configuracion'
  | 'tramite'
  | 'compra'
  | 'facturacion'
  | 'documentacion'
  | 'capacitacion'
  | 'junta'
  | 'evento'
  | 'otro';

export type FamiliaTarea = 'campo' | 'oficina' | 'administracion' | 'transversal';

export const FAMILIAS_TAREA: ReadonlyArray<{ id: FamiliaTarea; label: string }> = [
  { id: 'campo', label: 'En campo' },
  { id: 'oficina', label: 'Oficina técnica' },
  { id: 'administracion', label: 'Administración' },
  { id: 'transversal', label: 'Para todos' },
];

export const TAREA_TIPOS: ReadonlyArray<{ id: TareaTipoId; label: string; icon: ActivityIconKey; familia: FamiliaTarea }> = [
  { id: 'instalacion', label: 'Instalación', icon: 'instalacion', familia: 'campo' },
  { id: 'cableado', label: 'Cableado y canalización', icon: 'cableado', familia: 'campo' },
  { id: 'mantenimiento', label: 'Mantenimiento preventivo', icon: 'mantenimiento', familia: 'campo' },
  { id: 'correctivo', label: 'Correctivo y diagnóstico', icon: 'correctivo', familia: 'campo' },
  { id: 'levantamiento', label: 'Levantamiento', icon: 'levantamiento', familia: 'campo' },
  { id: 'recoleccion', label: 'Recolección', icon: 'recoleccion', familia: 'campo' },
  { id: 'entrega', label: 'Entrega', icon: 'entrega', familia: 'campo' },
  { id: 'preparacion', label: 'Preparación de equipo', icon: 'preparacion', familia: 'campo' },
  { id: 'diseno', label: 'Diseño, CAD y memoria técnica', icon: 'diseno', familia: 'oficina' },
  { id: 'configuracion', label: 'Configuración y soporte remoto', icon: 'configuracion', familia: 'oficina' },
  { id: 'tramite', label: 'Trámite', icon: 'tramite', familia: 'administracion' },
  { id: 'compra', label: 'Compra de material', icon: 'compra', familia: 'administracion' },
  { id: 'facturacion', label: 'Facturación y contabilidad', icon: 'facturacion', familia: 'administracion' },
  { id: 'documentacion', label: 'Reporte / documentación', icon: 'documentacion', familia: 'transversal' },
  { id: 'capacitacion', label: 'Capacitación', icon: 'capacitacion', familia: 'transversal' },
  { id: 'junta', label: 'Junta', icon: 'junta', familia: 'transversal' },
  { id: 'evento', label: 'Evento o guardia', icon: 'evento', familia: 'transversal' },
];

/** Chip «Otro…» fuera del catálogo medible; el id `otro` no va en `TAREA_TIPOS`. */
export const TAREA_OTRO_ID = 'otro' as const;
export const TAREA_OTRO_CHIP = 'Otro…';
export const TAREA_OTRO_PREFIX = 'Otro: ';
export const TAREA_OTRO_NOMBRE_MIN = 3;
export const TAREA_OTRO_NOMBRE_MAX = 60;

/** Sin acentos ni mayúsculas, espacios colapsados. */
export function normalizarTextoTarea(valor: string | null | undefined): string {
  return (valor ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** `ticketTypeCustom` es «Otro» o «Otro: …». */
export function esOtroLibre(ticketTypeCustom?: string | null): boolean {
  const n = normalizarTextoTarea(ticketTypeCustom);
  return n === 'otro' || n.startsWith('otro:');
}

/** Nombre libre sin el prefijo «Otro:»; vacío si solo decía Otro. */
export function nombreOtroLibre(ticketTypeCustom?: string | null): string {
  const raw = (ticketTypeCustom ?? '').trim();
  const m = /^otro\s*:\s*(.*)$/i.exec(raw);
  if (m) return m[1].trim();
  return '';
}

export function ticketTypeCustomDeOtro(nombre: string): string {
  return `${TAREA_OTRO_PREFIX}${nombre.trim()}`;
}

/** `null` si vale; mensaje si no (3–60 caracteres). */
export function validarNombreOtro(nombre: string): string | null {
  const t = nombre.trim();
  if (t.length < TAREA_OTRO_NOMBRE_MIN) return 'Escribe al menos 3 caracteres';
  if (t.length > TAREA_OTRO_NOMBRE_MAX) return 'Máximo 60 caracteres';
  return null;
}

/** Si el nombre libre coincide con un subtipo del catálogo (sin acentos/mayúsculas). */
export function subtipoExistentePorNombre(nombre: string): (typeof TAREA_TIPOS)[number] | null {
  const n = normalizarTextoTarea(nombre.replace(/^otro\s*:\s*/i, ''));
  if (!n) return null;
  return TAREA_TIPOS.find((t) => normalizarTextoTarea(t.label) === n) ?? null;
}

/** Para ficha/lista: nombre visible y si lleva etiqueta discreta «Otro». */
export function subtipoTareaVista(ticketTypeCustom?: string | null): { label: string; badgeOtro: boolean } {
  const raw = (ticketTypeCustom ?? '').trim();
  if (!raw) return { label: '', badgeOtro: false };
  if (esOtroLibre(raw)) {
    const nombre = nombreOtroLibre(raw);
    return { label: nombre || 'Otro', badgeOtro: true };
  }
  return { label: raw, badgeOtro: false };
}

const ALL: ActivityKind[] = ['tarea', 'proyecto', 'obra', 'servicio', 'comercial', 'administrativa'];
const ORDER = ALL;

function norm(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

function intersect(a: ActivityKind[], b: ActivityKind[]): ActivityKind[] {
  const setB = new Set(b);
  return ORDER.filter((k) => a.includes(k) && setB.has(k));
}

/** Qué puede crear / mandar el logueado. */
const CREATE_BY_EMAIL: Record<string, ActivityKind[]> = {
  [ORG_EMAILS.ceo]: ALL,
  [ORG_EMAILS.developer]: ALL,
  [ORG_EMAILS.david]: ['tarea', 'proyecto', 'obra', 'comercial', 'administrativa'],
  [ORG_EMAILS.luis]: ['tarea', 'proyecto', 'servicio', 'comercial', 'administrativa'],
  [ORG_EMAILS.antonio]: ['tarea', 'proyecto', 'servicio', 'comercial', 'administrativa'],
  [ORG_EMAILS.daniela]: ['tarea', 'comercial', 'administrativa'],
  [ORG_EMAILS.monica]: ['tarea', 'comercial', 'administrativa'],
  // Paulina (contadora): lo comercial es parte de su trabajo. Sin estar aquí caía en el
  // respaldo de «solo tarea» y en Auto-asignarme no veía otro tipo.
  [ORG_EMAILS.paulina]: ['tarea', 'comercial', 'administrativa'],
  [ORG_EMAILS.joan]: ['tarea'],
  [ORG_EMAILS.israel]: ['tarea'],
  [ORG_EMAILS.juan]: ['tarea'],
  [ORG_EMAILS.carolina]: ['tarea'],
  [ORG_EMAILS.alejandro]: ['tarea'],
  [ORG_EMAILS.roberto]: [],
  [ORG_EMAILS.josue]: ['tarea', 'proyecto', 'obra', 'comercial', 'administrativa'],
};

/** Qué se le puede asignar a esa persona. */
const RECEIVE_BY_EMAIL: Record<string, ActivityKind[]> = {
  [ORG_EMAILS.ceo]: ALL,
  [ORG_EMAILS.developer]: ALL,
  [ORG_EMAILS.david]: ['tarea', 'proyecto', 'obra', 'comercial', 'administrativa'],
  [ORG_EMAILS.luis]: ['tarea', 'proyecto', 'servicio', 'comercial', 'administrativa'],
  [ORG_EMAILS.antonio]: ['tarea', 'proyecto', 'servicio', 'comercial', 'administrativa'],
  // Campo de David
  [ORG_EMAILS.joan]: ['tarea', 'proyecto', 'obra'],
  [ORG_EMAILS.israel]: ['tarea', 'proyecto', 'obra'],
  [ORG_EMAILS.juan]: ['tarea', 'proyecto', 'obra'],
  // Soporte de Antonio
  [ORG_EMAILS.carolina]: ['tarea', 'proyecto', 'servicio'],
  [ORG_EMAILS.alejandro]: ['tarea', 'proyecto', 'servicio'],
  [ORG_EMAILS.roberto]: ['tarea', 'proyecto', 'servicio'],
  // Cuadrilla nueva de David (10-11).
  'salvador.hernandez@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'erick.juarez@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'ricardo.flores@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'genaro.salazar@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  // Adam 20-12-2026: Oscar también, como el resto de la cuadrilla.
  'oscar.munoz@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  // Comercial / admin
  [ORG_EMAILS.daniela]: ['tarea', 'comercial', 'administrativa'],
  [ORG_EMAILS.monica]: ['tarea', 'comercial', 'administrativa'],
  [ORG_EMAILS.paulina]: ['tarea', 'comercial', 'administrativa'],
  // Josué Encargado de Obra
  [ORG_EMAILS.josue]: ['tarea', 'proyecto', 'obra', 'comercial', 'administrativa'], // Encargado de obra (Josué): todo menos servicio
};

export function servicioBridgeEmail(): string {
  return ORG_EMAILS.antonio;
}

export function isServicioBridgeEmail(email?: string | null): boolean {
  return norm(email) === ORG_EMAILS.antonio;
}

export function servicioDelegateEmails(): string[] {
  return [ORG_EMAILS.carolina, ORG_EMAILS.alejandro, ORG_EMAILS.roberto];
}

export function soporteTeamEmails(): string[] {
  return [ORG_EMAILS.antonio, ORG_EMAILS.carolina, ORG_EMAILS.alejandro];
}

export function fieldInstallerEmails(): string[] {
  return [ORG_EMAILS.joan, ORG_EMAILS.israel, ORG_EMAILS.juan];
}

/** Encargo al responsable (encargados con gente a cargo). */
export type AssignmentCharge = 'ejecucion' | 'despacho';

export type AssignmentChargeMeta = {
  id: AssignmentCharge;
  title: string;
  help: string;
  badge: string;
};

export const ASSIGNMENT_CHARGES: Record<AssignmentCharge, AssignmentChargeMeta> = {
  ejecucion: {
    id: 'ejecucion',
    title: 'Ejecución directa',
    help: 'Queda a su cargo personal: la realiza él mismo.',
    badge: 'Ejecución',
  },
  despacho: {
    id: 'despacho',
    title: 'Despacho a equipo',
    help: 'Queda a su cargo coordinar: la asigna a alguien de su subordinación.',
    badge: 'Despacho',
  },
};

/** Encargados a quienes dirección asigna como despacho (siempre coordinan, no ejecutan). */
const CHARGE_MANAGER_EMAILS = new Set<string>([
  ORG_EMAILS.david,
  ORG_EMAILS.luis,
  ORG_EMAILS.antonio,
  ORG_EMAILS.josue,
]);

/**
 * Encargados de área: se auto-asignan (solo a sí mismos) y ordenan su cola en
 * Mis actividades con justificación. Espejo de AREA_MANAGER_EMAILS en la API
 * (apps/api/src/me/my-activities.service.ts).
 */
const AREA_MANAGER_EMAILS = new Set<string>([
  ORG_EMAILS.developer,
  ORG_EMAILS.david,
  ORG_EMAILS.luis,
  ORG_EMAILS.antonio,
  ORG_EMAILS.josue,
  ORG_EMAILS.daniela,
  ORG_EMAILS.monica,
]);

export function isAreaManagerEmail(email?: string | null): boolean {
  return AREA_MANAGER_EMAILS.has(norm(email));
}

/** Christian y su equivalente de permisos (Claudia, tester) — ver platform-accounts.ts. */
export function isCeoEmail(email?: string | null): boolean {
  return isCeoEquivalentEmail(email);
}

export function canOfferAssignmentCharge(email?: string | null): boolean {
  return CHARGE_MANAGER_EMAILS.has(norm(email));
}

/**
 * Siempre «Despacho a equipo», sin elegir a quien la ejecuta:
 * - Luis + servicio: cupo; él se lo pasa a Antonio.
 * - Antonio + servicio: quien asigna se lo deja a Antonio; Antonio elige al ingeniero.
 * David y Josué siguen eligiendo con canOfferAssignmentCharge.
 */
export function forcesDespachoOnly(
  email?: string | null,
  kind?: ActivityKind | null,
): boolean {
  if (kind !== 'servicio') return false;
  const e = norm(email);
  return e === ORG_EMAILS.luis || e === ORG_EMAILS.antonio;
}

/**
 * Solo Luis + Tarea / Proyecto / Comercial: ejecución directa (actividad personal),
 * sin paso de despacho ni picker de equipo.
 */
export function forcesEjecucionOnly(
  email?: string | null,
  kind?: ActivityKind | null,
): boolean {
  if (norm(email) !== ORG_EMAILS.luis || !kind) return false;
  return kind === 'tarea' || kind === 'proyecto' || kind === 'comercial' || kind === 'administrativa';
}

/** Prefijo en indicaciones LEAD para el cupo de personas del despacho. */
export function formatDispatchHeadcountNote(n: number, extra?: string): string {
  const cupo = Math.max(1, Math.min(50, Math.round(Number(n) || 1)));
  const base = `Cupo: ${cupo} persona${cupo === 1 ? '' : 's'}.`;
  const more = (extra || '').trim();
  return more ? `${base} ${more}` : base;
}

export function parseDispatchHeadcount(text?: string | null): number | null {
  if (!text) return null;
  const m = text.match(/Cupo:\s*(\d+)\s*persona/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Pool típico de subordinados para despacho (por email del encargado). */
export function dispatchPoolEmails(managerEmail?: string | null): string[] {
  const e = norm(managerEmail);
  if (e === ORG_EMAILS.david) return fieldInstallerEmails();
  if (e === ORG_EMAILS.antonio) return servicioDelegateEmails();
  if (e === ORG_EMAILS.josue) return fieldInstallerEmails();
  // Luis solo manda a Antonio; Antonio decide el soporte.
  if (e === ORG_EMAILS.luis) return [ORG_EMAILS.antonio];
  return [];
}

/** Encargado de área del miembro (instaladores → David, soporte → Antonio). */
export function coordinatorEmailForMember(email?: string | null): string | null {
  const e = norm(email);
  if (!e) return null;
  if (
    e === ORG_EMAILS.david ||
    e === ORG_EMAILS.antonio ||
    e === ORG_EMAILS.josue ||
    e === ORG_EMAILS.luis
  ) {
    return e;
  }
  if (fieldInstallerEmails().includes(e)) return ORG_EMAILS.david;
  if (servicioDelegateEmails().includes(e)) return ORG_EMAILS.antonio;
  return null;
}

/**
 * Pool de equipo al asignar: en despacho une subordinados del encargado +
 * extras del tipo (p. ej. Proyecto = instaladores + soporte).
 * Devuelve [] si no hay filtro (usar roster completo).
 */
export function teamPoolEmailsForAssignment(opts: {
  managerEmail?: string | null;
  kind?: ActivityKind | null;
  charge?: AssignmentCharge | null;
}): string[] {
  const manager = norm(opts.managerEmail);
  const fromCharge =
    opts.charge === 'despacho' ? dispatchPoolEmails(opts.managerEmail) : [];
  const fromKind = extrasEmailsForKind(opts.kind ?? null) ?? [];
  if (!fromCharge.length && !fromKind.length) return [];

  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...fromCharge, ...fromKind]) {
    const e = norm(raw);
    if (!e || e === manager || seen.has(e)) continue;
    seen.add(e);
    out.push(e);
  }
  return out;
}

/** Coordinadores ajenos al responsable primario que hay que sumar (LEAD). */
export function peerCoordinatorEmails(opts: {
  primaryEmail?: string | null;
  memberEmails: string[];
}): string[] {
  const primary = norm(opts.primaryEmail);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of opts.memberEmails) {
    const coord = coordinatorEmailForMember(raw);
    if (!coord || coord === primary || seen.has(coord)) continue;
    seen.add(coord);
    out.push(coord);
  }
  return out;
}

export function labelForAssignmentCharge(charge?: string | null): AssignmentChargeMeta | null {
  if (charge === 'ejecucion' || charge === 'despacho') return ASSIGNMENT_CHARGES[charge];
  return null;
}

export function extrasEmailsForKind(kind: ActivityKind | null | undefined): string[] | null {
  // Roberto solo atiende servicios: entra aquí y no en proyectos.
  if (kind === 'servicio') return [...soporteTeamEmails(), ORG_EMAILS.roberto];
  if (kind === 'obra') return fieldInstallerEmails();
  if (kind === 'proyecto') return [...fieldInstallerEmails(), ...soporteTeamEmails()];
  if (kind === 'tarea' || kind === 'comercial' || kind === 'administrativa' || kind === null || kind === undefined) return null;
  return null;
}

export function canCreateServicio(email?: string | null, v2?: RoleKey | null, isSuperAdmin?: boolean): boolean {
  if (isSuperAdmin || v2 === ROLES.CEO || v2 === ROLES.SUPER_ADMIN || isCeoEquivalentEmail(email)) return true;
  const e = norm(email);
  return e === ORG_EMAILS.luis || e === ORG_EMAILS.antonio;
}

export function kindsForCreator(opts: {
  v2Role: RoleKey | null | undefined;
  email?: string | null;
  isSuperAdmin?: boolean;
}): ActivityKind[] {
  if (
    opts.isSuperAdmin ||
    opts.v2Role === ROLES.CEO ||
    opts.v2Role === ROLES.SUPER_ADMIN ||
    isCeoEquivalentEmail(opts.email)
  ) {
    return ALL;
  }
  const email = norm(opts.email);
  if (CREATE_BY_EMAIL[email]) return CREATE_BY_EMAIL[email];
  // Cualquier arquitecto asigna obra (Jorge Leonardo, 10-11). Sin comercial: eso abriría Clientes a todo el rol.
  if (opts.v2Role === ROLES.ARQUITECTO) return ['tarea', 'proyecto', 'obra'];
  return ['tarea'];
}

export function kindsForTarget(email?: string | null): ActivityKind[] {
  const e = norm(email);
  if (!e) return ['tarea'];
  if (isCeoEquivalentEmail(e)) return ALL;
  if (RECEIVE_BY_EMAIL[e]) return RECEIVE_BY_EMAIL[e];
  return ['tarea', 'administrativa'];
}

/** Lo propio de cada rol, para quien entra nuevo y todavía no está en los mapas por correo. */
const SELF_BY_ROLE: Partial<Record<RoleKey, ActivityKind[]>> = {
  [ROLES.ING_CAMPO]: ['tarea', 'proyecto', 'obra'],
  [ROLES.ING_SOPORTE]: ['tarea', 'proyecto', 'servicio'],
  [ROLES.ENC_SOPORTE]: ['tarea', 'proyecto', 'servicio'],
  [ROLES.VENDEDOR]: ['tarea', 'comercial', 'administrativa'],
  [ROLES.COORD_VENTAS]: ['tarea', 'comercial', 'administrativa'],
};

/**
 * Lo que alguien puede darse a sí mismo: todo lo de su trabajo (Adam, 24-12-2026: «todos los perfiles deben poder crear
 * todo lo que conlleva su trabajo»). Si se lo pueden asignar, también puede registrarlo él: antes los técnicos solo veían
 * «Tarea» y sus levantamientos y correctivos quedaban como trabajo de oficina, sin cliente ni proyecto.
 * Espejo: `CoreActivityKinds.kindsForSelf` (Android), `CoreActivityRules.kindsForSelf` (iPhone) y `tiposParaMi` (API).
 */
export function kindsForSelf(opts: { v2Role?: RoleKey | null; email?: string | null; isSuperAdmin?: boolean }): ActivityKind[] {
  const suyos = new Set<ActivityKind>([
    'tarea',
    ...kindsForCreator({ v2Role: opts.v2Role, email: opts.email, isSuperAdmin: opts.isSuperAdmin }),
    ...kindsForTarget(opts.email),
    ...((opts.v2Role && SELF_BY_ROLE[opts.v2Role]) || []),
  ]);
  return ORDER.filter((k) => suyos.has(k));
}

/**
 * Tipos de actividad Core (hub Actividades / pizarra).
 *
 * Tipos visibles al asignar = intersección:
 *   lo que el CREADOR puede crear × lo que el DESTINATARIO puede recibir.
 *
 * Encargados de área (+ comercial): Christian, David, Luis, Antonio, Daniela, Mónica.
 * Campo David (Joan/Israel/Juan): solo reciben tarea/proyecto/obra.
 * Soporte Antonio (Carolina/Alejandro/Roberto): solo reciben tarea/proyecto/servicio.
 * Josué Encargado de Obra: todo menos servicio
 */
export function kindsForAssignment(opts: {
  creatorEmail?: string | null;
  targetEmail?: string | null;
  v2Role?: RoleKey | null;
  isSuperAdmin?: boolean;
}): ActivityKind[] {
  const create = kindsForCreator({
    v2Role: opts.v2Role,
    email: opts.creatorEmail,
    isSuperAdmin: opts.isSuperAdmin,
  });
  if (!opts.targetEmail) return create.length ? create : ['tarea'];
  if (norm(opts.creatorEmail) && norm(opts.creatorEmail) === norm(opts.targetEmail)) {
    return kindsForSelf({ v2Role: opts.v2Role, email: opts.creatorEmail, isSuperAdmin: opts.isSuperAdmin });
  }
  // El arquitecto también deja obra a la gente de sistemas de José Antonio (Adam, 10-11); el servidor
  // decide a quién llega (`arquitectoAlcanzaA`), aquí solo se suma el tipo.
  const recibe = kindsForTarget(opts.targetEmail);
  return intersect(
    create,
    opts.v2Role === ROLES.ARQUITECTO && !recibe.includes('obra') ? [...recibe, 'obra'] : recibe,
  );
}

export function metaForKind(kind: ActivityKind): ActivityKindMeta {
  return ACTIVITY_KINDS[kind];
}

export function servicioShouldGoToBridge(opts: {
  creatorEmail?: string | null;
  targetEmail?: string | null;
  isSuperAdmin?: boolean;
  isCeo?: boolean;
}): boolean {
  // Christian / Claudia (equivalente) / superadmin: asignan servicio directo a cualquiera.
  if (opts.isSuperAdmin || opts.isCeo || isCeoEquivalentEmail(opts.creatorEmail)) return false;
  const creator = norm(opts.creatorEmail);
  const target = norm(opts.targetEmail);
  if (!creator || !target) return false;
  if (creator === ORG_EMAILS.developer) {
    return false;
  }
  if (creator === ORG_EMAILS.antonio) return false;
  if (target === ORG_EMAILS.antonio) return false;
  // Luis (coord servicios) debe pasar primero por Antonio.
  return creator === ORG_EMAILS.luis;
}
