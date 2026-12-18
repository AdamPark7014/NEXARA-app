import { erpFetch } from "@/lib/erp-api";
import { getAttendanceSectionConfig } from "@/lib/section-views";
import { canUserAccessPath } from "@/lib/user-access";
import { isCeoEquivalentEmail, isDeveloperSuperAdminEmail, sinChecador } from "@/lib/platform-accounts";

type Persona = { userId: number; email?: string | null; roleKey?: string | null; attendances?: Array<{ type: string }> | null };
type Quien = { email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean; id?: number | null };

/**
 * «asistencia» del Inicio (18-12-2026): antes salía del tablero de actividades, así que a Luis le decía «1 / 2»
 * mientras Asistencias le mostraba a 12, y a un técnico «1 / 1» (él mismo). Ahora es la misma gente que Asistencias.
 */
export function cifraDeAsistencia(personas: readonly Persona[], yo: number | null | undefined) {
  const equipo = personas.filter((u) => u.userId !== yo && !sinChecador({ email: u.email, roleKey: u.roleKey }));
  if (!equipo.length) return null;
  return { presentes: equipo.filter((u) => (u.attendances ?? []).some((a) => a.type === "entrada")).length, total: equipo.length };
}

export function veAsistenciaDelEquipo(user: Quien | null | undefined): boolean {
  if (!user) return false;
  return getAttendanceSectionConfig(user).canManageTeam && canUserAccessPath(user, "/erp/asistencias");
}

export async function asistenciaDeHoy(token: string, user: Quien) {
  const hoy = new Date().toLocaleDateString("sv-SE");
  const todaLaEmpresa = Boolean(user.isSuperAdmin || user.roleKey === "ceo" || isCeoEquivalentEmail(user.email) || isDeveloperSuperAdminEmail(user.email));
  const raw = await erpFetch<{ users?: Persona[] } | Persona[]>(
    `attendance/hierarchy/range?from=${hoy}&to=${hoy}${todaLaEmpresa ? "" : "&scope=subtree"}`,
    token,
  );
  return cifraDeAsistencia(Array.isArray(raw) ? raw : (raw?.users ?? []), user.id);
}
