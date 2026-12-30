/** Cuentas de plataforma NEXARA — dueño vs desarrollador técnico. */

export const PLATFORM_OWNER_EMAIL = 'gerencia@nexara.com.mx';
export const PLATFORM_DEVELOPER_EMAIL = 'developer@nexara.com.mx';

/** Iván Camargo: administra herramientas y almacén por correo (sin cambiarle el rol). Una sola definición. */
export const ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL = 'administracion.ventas@nexara.com.mx';

export const PLATFORM_SUPER_ADMIN_EMAILS = [
  PLATFORM_OWNER_EMAIL,
  PLATFORM_DEVELOPER_EMAIL,
] as const;

export function normalizePlatformEmail(email?: string | null): string {
  return email?.trim().toLowerCase() ?? '';
}

export function isPlatformOwnerEmail(email?: string | null): boolean {
  return normalizePlatformEmail(email) === PLATFORM_OWNER_EMAIL;
}

export function isDeveloperSuperAdminEmail(email?: string | null): boolean {
  return normalizePlatformEmail(email) === PLATFORM_DEVELOPER_EMAIL;
}

/** Cuenta de pruebas (Claudia Bernal): mismos permisos que el CEO, pero no es empleada. */
export const TESTER_CEO_EMAIL = 'claudia.bernal@nexara.com.mx';
/** Cuenta demo para la revisión de las tiendas de apps. */
export const STORE_REVIEWER_EMAIL = 'play.review@nexara.com.mx';

/** Getzemani Del Valle (Dirección General, 17-11-2026): hace todo lo del CEO y no es personal operativo. */
export const DIRECCION_GENERAL_EMAIL = 'getzemani.delvalle@nexara.com.mx';

/** Quienes se comportan como el CEO en las reglas por correo (Christian, Getzemani y la cuenta de pruebas). */
export const CEO_EQUIVALENT_EMAILS: readonly string[] = [PLATFORM_OWNER_EMAIL, DIRECCION_GENERAL_EMAIL, TESTER_CEO_EMAIL];

export function isCeoEquivalentEmail(email?: string | null): boolean {
  return CEO_EQUIVALENT_EMAILS.includes(normalizePlatformEmail(email));
}

/**
 * Cuentas que NO son empleados: nunca aparecen en la pizarra, en «asignar a», en asistencia ni en
 * comidas (ni como pendientes). Christian (CEO), Adam (desarrollo), Claudia (pruebas) y la cuenta demo.
 */
export const NON_EMPLOYEE_EMAILS: readonly string[] = [
  PLATFORM_OWNER_EMAIL,
  DIRECCION_GENERAL_EMAIL,
  PLATFORM_DEVELOPER_EMAIL,
  TESTER_CEO_EMAIL,
  STORE_REVIEWER_EMAIL,
];

export function isNonEmployeeEmail(email?: string | null): boolean {
  return NON_EMPLOYEE_EMAILS.includes(normalizePlatformEmail(email));
}

/** Liz (gestora de vehículos, viáticos, caja chica y gastos). */
export const COORD_ADMIN_KPI_EMAIL = 'lizeth.antonio@nexara.com.mx';

/**
 * Externas (Adam, 17-12-2026): Tere (rol rh) y Liz. No checan, no registran comidas ni llevan
 * actividades o salidas propias. Tere supervisa a todos; Liz atiende y aprueba vehículos,
 * viáticos y caja chica, y se le califica por qué tan rápido responde.
 */
export function esExterna(user: {
  email?: string | null;
  roleKey?: string | null;
} | null | undefined): boolean {
  if (!user) return false;
  if (String(user.roleKey ?? '').trim().toLowerCase() === 'rh') return true;
  return normalizePlatformEmail(user.email) === COORD_ADMIN_KPI_EMAIL;
}

/**
 * Quien supervisa sin llevar actividades propias: dirección/plataforma
 * (`isNonEmployeeEmail`) o las externas (Tere y Liz, `esExterna`). Siguen en nómina
 * y expediente; no salen en pizarra, asignables ni KPIs de actividades.
 */
export function sinActividades(user: {
  email?: string | null;
  roleKey?: string | null;
} | null | undefined): boolean {
  if (!user) return false;
  if (isNonEmployeeEmail(user.email)) return true;
  return esExterna(user);
}


/**
 * Externos y dirección: no salen en KPIs / Desempeño (ranking, promedios, denominador).
 * Tere (rol rh) y Liz (coord_admin).
 */
export function noSeMide(user: {
  email?: string | null;
  roleKey?: string | null;
} | null | undefined): boolean {
  if (!user) return false;
  if (isNonEmployeeEmail(user.email)) return true;
  const rol = String(user.roleKey ?? '').trim().toLowerCase();
  if (rol === 'rh' || rol === 'coord_admin') return true;
  return normalizePlatformEmail(user.email) === COORD_ADMIN_KPI_EMAIL;
}

/**
 * A quien se le paga por nómina aunque no se mida ni cheque (Adam, 29-12-2026: «A Lizeth sí se le paga ahí»).
 * Tere queda fuera hasta que él lo diga («Tere no se, luego te digo»).
 */
export function enNominaSinMedirse(user: { email?: string | null } | null | undefined): boolean {
  return normalizePlatformEmail(user?.email) === COORD_ADMIN_KPI_EMAIL;
}

/**
 * Quién no registra checada ni comidas: dirección/plataforma y las externas (Tere y Liz).
 */
export function sinChecador(user: {
  email?: string | null;
  roleKey?: string | null;
} | null | undefined): boolean {
  if (!user) return false;
  if (isNonEmployeeEmail(user.email)) return true;
  return esExterna(user);
}

/** Acceso técnico total (API/JWT) — dueño + desarrollador. */
export function isSuperAdminEmail(email?: string | null): boolean {
  const normalized = normalizePlatformEmail(email);
  return PLATFORM_SUPER_ADMIN_EMAILS.includes(normalized as (typeof PLATFORM_SUPER_ADMIN_EMAILS)[number]);
}
