/**
 * A quién le llega «Solicitar» cuando quien asigna no puede dar de alta un cliente o un proyecto (Adam, 27-12-2026:
 * «solicitar… y ya se lo manda a su superior… proyectos es David»). Proyectos: coordinación de operaciones. Servicios:
 * encargado de soporte. Comercial: la encargada comercial, que comparte rol con administración y se reconoce por su puesto.
 * Si lo pide esa misma persona, o nadie tiene ese encargo, sube por su línea de mando y al final va a dirección.
 */
import { ROLES } from '../common/rbac/roles.v2.js';
import { esDireccion } from '../me/equipo-alcance.js';
import { isDeveloperSuperAdminEmail } from '../common/platform-accounts.js';
import { puedeAltaRapidaDeProyecto } from '../projects/alta-rapida-access.js';
import { canManageClients } from '../ventas/client-permissions.js';
import type { AreaClave } from './tipos-actividad.js';

export type PersonaDeAlta = { id: number; nombre: string | null; email: string | null; roleKey: string | null; managerId: number | null; puesto: string | null };
type Encargado = { id: number; nombre: string };

const llano = (t: string | null) => (t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const LE_TOCA: Partial<Record<AreaClave, (p: PersonaDeAlta) => boolean>> = {
  proyectos: (p) => p.roleKey === ROLES.COORD_OPERACIONES,
  servicios: (p) => p.roleKey === ROLES.ENC_SOPORTE,
  comercial: (p) => /\bcomercial\b/.test(llano(p.puesto)) && p.roleKey === ROLES.ADMINISTRATIVO,
};

export function quienDaDeAlta(gente: readonly PersonaDeAlta[], deQuien: number): Partial<Record<AreaClave, Encargado>> {
  const conGente = new Set(gente.map((g) => g.managerId));
  const porId = new Map(gente.map((g) => [g.id, g]));
  const puede = (p: PersonaDeAlta, area: AreaClave) =>
    p.id !== deQuien && (canManageClients(p, conGente.has(p.id)) || esDireccion(p)) && (area !== 'proyectos' || puedeAltaRapidaDeProyecto(p));
  const jefeQuePuede = (area: AreaClave) => {
    const vistos = new Set([deQuien]);
    let jefe = porId.get(porId.get(deQuien)?.managerId ?? 0);
    while (jefe && !vistos.has(jefe.id)) {
      if (puede(jefe, area)) return jefe;
      vistos.add(jefe.id);
      jefe = porId.get(jefe.managerId ?? 0);
    }
    return undefined;
  };
  const r: Partial<Record<AreaClave, Encargado>> = {};
  for (const area of ['proyectos', 'servicios', 'comercial'] as const) {
    const quien =
      gente.find((g) => LE_TOCA[area]!(g) && puede(g, area)) ??
      jefeQuePuede(area) ??
      gente.find((g) => esDireccion(g) && !isDeveloperSuperAdminEmail(g.email) && puede(g, area));
    if (quien) r[area] = { id: quien.id, nombre: corto(quien.nombre) };
  }
  return r;
}

export async function leerQuienDaDeAlta(prisma: unknown, deQuien: number, companyId: number) {
  const db = prisma as { user: { findMany(a: unknown): Promise<PersonaDeAlta[]> } };
  const gente = await db.user.findMany({
    where: { isActive: true, companyMemberships: { some: { companyId } } },
    select: { id: true, nombre: true, email: true, roleKey: true, managerId: true, puesto: true },
    orderBy: { id: 'asc' },
  });
  return quienDaDeAlta(gente, deQuien);
}

function corto(nombre: string | null): string {
  const p = (nombre ?? '').trim().split(/\s+/).filter(Boolean);
  return (p.length >= 4 ? `${p[0]} ${p[p.length - 2]}` : p.slice(0, 2).join(' ')) || 'tu superior';
}
