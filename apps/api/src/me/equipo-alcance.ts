/**
 * A quién alcanza cada persona: la misma regla para ver a alguien en la pizarra y para asignarle
 * trabajo. Se reparte así:
 *
 * - Christian (y cuentas de dirección/desarrollo): toda la empresa.
 * - Cada quien: su organigrama hacia abajo (`managerId`).
 * - Además, el flujo de despacho que no cuelga del organigrama: Luis (servicios) pasa a José
 *   Antonio, y este reparte a soporte (Carolina, Alejandro, Roberto) aunque en el organigrama
 *   Antonio reporte a Christian.
 *
 * Por eso David (instaladores) no alcanza a soporte: no es su organigrama ni su despacho.
 */
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';
import { soloSusTareas } from '../common/rbac/solo-lo-suyo.js';

export type Alcanzador = {
  id: number;
  email?: string | null;
  roleKey?: string | null;
  isSuperAdmin?: boolean;
};

/** Gente que debe verse (y poder recibir trabajo) aunque `managerId` no la cuelgue de quien mira. */
const EXTRAS_POR_CORREO: Record<string, string[]> = {
  'direccion.operaciones@nexara.com.mx': [
    'jose.ramirez@nexara.com.mx',
    'soporte@nexara.com.mx',
    'alejandro.gonzalez@nexara.com.mx',
    'roberto.vivanco@nexara.com.mx',
  ],
  'jose.ramirez@nexara.com.mx': [
    'soporte@nexara.com.mx',
    'alejandro.gonzalez@nexara.com.mx',
    'roberto.vivanco@nexara.com.mx',
  ],
  // David: instaladores de campo (por si managerId no coincide).
  'operaciones@nexara.com.mx': [
    'joan.sanchez@nexara.com.mx',
    'israel.ramos@nexara.com.mx',
    'juan.gonzalez@nexara.com.mx',
  ],
};

export function extrasDeTablero(email?: string | null): string[] {
  return EXTRAS_POR_CORREO[(email || '').trim().toLowerCase()] ?? [];
}

/**
 * Para **asignar** trabajo, el flujo de despacho por correo sigue siendo estrecho.
 * Antonio (encargado, aunque su rol diga ingeniero) asigna a su soporte
 * (Carolina, Alejandro, Roberto) aunque el organigrama no los cuelgue de él.
 * Coordinación y gerencia asignan a cualquiera por rol (`asignaEnTodaLaEmpresa`),
 * no por estos correos.
 */
const EXTRAS_ASIGNACION_POR_CORREO: Record<string, string[]> = {
  'direccion.operaciones@nexara.com.mx': ['jose.ramirez@nexara.com.mx'],
  'jose.ramirez@nexara.com.mx': [
    'soporte@nexara.com.mx',
    'alejandro.gonzalez@nexara.com.mx',
    'roberto.vivanco@nexara.com.mx',
  ],
};

export function extrasDeAsignacion(email?: string | null): string[] {
  return EXTRAS_ASIGNACION_POR_CORREO[(email || '').trim().toLowerCase()] ?? [];
}

export function esDeTodaLaEmpresa(viewer: Alcanzador): boolean {
  if (viewer.isSuperAdmin) return true;
  if (viewer.roleKey === 'ceo') return true;
  // RH (Tere): nómina y métricas de personal de toda la empresa, sin filtro de árbol.
  if (viewer.roleKey === 'rh') return true;
  const email = (viewer.email || '').toLowerCase();
  return isCeoEquivalentEmail(email) || email === 'developer@nexara.com.mx';
}

/**
 * Dirección para DECIDIR (tiempo extra) y para ver juntas de solo dirección: lo mismo que `esDeTodaLaEmpresa` pero sin
 * RH. RH ve métricas y nómina de todos, pero no decide la extra de quien no es su gente ni entra a las juntas de
 * dirección (Adam, 29-10-2026; confirmado el 30-11-2026). Un super administrador siempre es dirección.
 */
export function esDireccion(viewer: Alcanzador): boolean {
  if (viewer.isSuperAdmin) return true;
  if (viewer.roleKey === 'rh') return false;
  return esDeTodaLaEmpresa(viewer);
}

/**
 * Coordinación y gerencia asignan entre departamentos, a cualquiera.
 * No abre la pizarra de toda la empresa (`esDeTodaLaEmpresa` / `alcanzaA`).
 * El encargado de soporte y el de obra se quedan en su organigrama.
 */
const ROLES_ASIGNAN_A_CUALQUIERA = new Set([
  'ceo',
  'dir_admin',
  'dir_operaciones',
  'coord_admin',
  'coord_operaciones',
  'coord_ventas',
]);

export function asignaEnTodaLaEmpresa(viewer: Alcanzador): boolean {
  if (esDeTodaLaEmpresa(viewer)) return true;
  return ROLES_ASIGNAN_A_CUALQUIERA.has((viewer.roleKey || '').trim());
}

/** Quien mira y todo su organigrama hacia abajo. */
export function subarbolIds(rootId: number, users: Array<{ id: number; managerId: number | null }>): Set<number> {
  const root = Number(rootId);
  const hijos = new Map<number, number[]>();
  for (const u of users) {
    if (u.managerId == null) continue;
    const padre = Number(u.managerId);
    const hijo = Number(u.id);
    const lista = hijos.get(padre) ?? [];
    lista.push(hijo);
    hijos.set(padre, lista);
  }
  const out = new Set<number>([root]);
  const cola = [root];
  while (cola.length) {
    const id = cola.shift()!;
    for (const hijo of hijos.get(id) ?? []) {
      if (out.has(hijo)) continue;
      out.add(hijo);
      cola.push(hijo);
    }
  }
  return out;
}

/** ¿`viewer` alcanza a `targetId`? `users` = personas activas con id, correo y jefe. */
export function alcanzaA(
  viewer: Alcanzador,
  users: Array<{ id: number; email: string; managerId: number | null }>,
  targetId: number,
): boolean {
  if (targetId === viewer.id || esDeTodaLaEmpresa(viewer)) return true;
  if (subarbolIds(viewer.id, users).has(targetId)) return true;
  const target = users.find((u) => u.id === targetId);
  return Boolean(target && extrasDeTablero(viewer.email).includes(target.email.toLowerCase()));
}

/**
 * Tipos de actividad (`coreKind`) que un coordinador ve del trabajo de *otras* personas en la pizarra; `null` = todos.
 * Desde el 17-12-2026 nadie tiene recorte: Luis era «solo servicios» y Adam lo confirmó como supervisor de todas las
 * actividades («Sí, los cuatro»). Ver actividades no le abre dinero de proyectos ni cotizaciones (`visibilidad/`).
 * Se deja la tabla por si vuelve a hacer falta un recorte por persona.
 */
const TIPOS_POR_CORREO: Record<string, string[]> = {};

export function tiposVisibles(viewer: Alcanzador): string[] | null {
  if (esDeTodaLaEmpresa(viewer)) return null;
  return TIPOS_POR_CORREO[(viewer.email || '').trim().toLowerCase()] ?? null;
}

/** Reportes directos de alguien (a quienes reparte su trabajo). */
export function reportesDirectos(
  jefeId: number,
  users: Array<{ id: number; managerId: number | null }>,
): number[] {
  return users.filter((u) => u.managerId === jefeId).map((u) => u.id);
}

/** ¿Tiene gente a su cargo? Quien no, no reparte trabajo. */
export function esJefe(userId: number, users: Array<{ id: number; managerId: number | null }>): boolean {
  return users.some((u) => u.managerId === userId);
}

/**
 * ¿`viewer` puede **asignarle** trabajo a `targetId`? Su organigrama hacia abajo (no él mismo) más
 * el flujo de despacho. Dirección puede con todos.
 */
/**
 * Arquitectos (Josué Teódulo, Jorge Leonardo): asignan obra a los instaladores de David y a la gente de
 * sistemas de José Antonio (Adam, 10-11-2026). Se mira el jefe de cada quien, así entra la gente nueva.
 */
const JEFES_DE_QUIEN_ASIGNA_EL_ARQUITECTO = new Set(['operaciones@nexara.com.mx', 'jose.ramirez@nexara.com.mx']);

export function arquitectoAlcanzaA(
  viewer: Alcanzador,
  users: Array<{ id: number; email: string; managerId: number | null }>,
  targetId: number,
): boolean {
  if ((viewer.roleKey || '').trim() !== 'arquitecto') return false;
  const target = users.find((u) => Number(u.id) === Number(targetId));
  if (!target || target.managerId == null) return false;
  const jefe = users.find((u) => Number(u.id) === Number(target.managerId));
  return Boolean(jefe && JEFES_DE_QUIEN_ASIGNA_EL_ARQUITECTO.has((jefe.email || '').toLowerCase()));
}

export function puedeAsignarA(
  viewer: Alcanzador,
  users: Array<{ id: number; email: string; managerId: number | null }>,
  targetId: number,
): boolean {
  return !soloSusTareas(viewer) && alcanzaParaIntegrar(viewer, users, targetId);
}

/** El mismo alcance sin el recorte de «solo sus tareas»: armar el equipo de un proyecto no es asignar actividades. */
export function alcanzaParaIntegrar(
  viewer: Alcanzador,
  users: Array<{ id: number; email: string; managerId: number | null }>,
  targetId: number,
): boolean {
  if (Number(targetId) === Number(viewer.id)) return false;
  if (asignaEnTodaLaEmpresa(viewer)) return true;
  if (subarbolIds(viewer.id, users).has(Number(targetId))) return true;
  if (arquitectoAlcanzaA(viewer, users, targetId)) return true;
  const target = users.find((u) => Number(u.id) === Number(targetId));
  return Boolean(target && extrasDeAsignacion(viewer.email).includes(target.email.toLowerCase()));
}

/** A quién puede asignarle, en orden: primero quienes reparten (jefes), luego el resto. */
export function asignablesDe(
  viewer: Alcanzador,
  users: Array<{ id: number; email: string; nombre?: string | null; managerId: number | null }>,
): Array<{ id: number; esJefe: boolean }> {
  return users
    // Esta lista también sirve para viáticos, proyectos y cotizaciones: el recorte de «solo sus tareas» va en el alta.
    .filter((u) => alcanzaParaIntegrar(viewer, users, u.id))
    .map((u) => ({ id: u.id, esJefe: esJefe(u.id, users) }))
    .sort((a, b) => Number(b.esJefe) - Number(a.esJefe));
}
