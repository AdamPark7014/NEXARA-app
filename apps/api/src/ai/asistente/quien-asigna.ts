/**
 * Quién usa «Asignar con IA»: todo mando con gente a cargo (Adam, 02-11-2026), más las cuentas de
 * dirección, que alcanzan a toda la empresa.
 *
 * Sale de la jerarquía real y no de una lista de nombres: el organigrama (`managerId`) y el flujo de
 * despacho que no cuelga de él (`extrasDeAsignacion`; Luis pasa a José Antonio). Un mando nuevo entra
 * solo y quien se queda sin gente sale. A quién puede asignar cada uno ya lo decide `asignablesDe`.
 *
 * Quien no tiene gente a cargo también lo usa, pero solo para autoasignarse (fila 3.17, Adam 13-12-2026: «hoy en día no
 * pueden autoasignarse las actividades con IA»): `alcanceDeAsignarConIa` dice si es para el equipo o solo para uno mismo.
 *
 * Es la única autoridad: la web pregunta a `GET ai/asistente/estado` y no repite la regla.
 */
import { isCeoEquivalentEmail, isDeveloperSuperAdminEmail, sinActividades } from '../../common/platform-accounts.js';
import { esRecursosHumanos } from '../../activities/activity-superiors.js';
import { extrasDeAsignacion } from '../../me/equipo-alcance.js';

/** Lo único que hace falta de Prisma; así la regla se prueba sin base. */
export type ConteoDePersonas = {
  user: { count(args: { where: Record<string, unknown> }): Promise<number> };
};

export async function puedeAsignarConIa(
  prisma: ConteoDePersonas,
  actor: { id?: number | string | null; email?: string | null; roleKey?: string | null } | null | undefined,
): Promise<boolean> {
  if (!actor) return false;
  if (isCeoEquivalentEmail(actor.email) || isDeveloperSuperAdminEmail(actor.email)) return true;
  // El arquitecto no tiene gente a cargo, pero asigna obra a las cuadrillas de David y José Antonio (10-11).
  if ((actor.roleKey || '').trim() === 'arquitecto') return true;
  // Tere (RH) reparte a todos menos a dirección (Adam, 24-12-2026).
  if (esRecursosHumanos(actor)) return true;
  const id = Number(actor.id);
  if (!Number.isInteger(id) || id <= 0) return false;
  const extras = extrasDeAsignacion(actor.email);
  const aCargo = await prisma.user.count({
    where: {
      isActive: true,
      id: { not: id },
      OR: [{ managerId: id }, ...(extras.length ? [{ email: { in: extras } }] : [])],
    },
  });
  return aCargo > 0;
}

/** EQUIPO: reparte a su gente. PROPIO: solo se autoasigna (lo crea `POST me/activities`). null: no lo usa. */
export type AlcanceAsignarConIa = 'EQUIPO' | 'PROPIO' | null;

export async function alcanceDeAsignarConIa(
  prisma: ConteoDePersonas,
  actor:
    | {
        id?: number | string | null;
        email?: string | null;
        roleKey?: string | null;
        isClient?: boolean | null;
        isBranchUser?: boolean | null;
      }
    | null
    | undefined,
): Promise<AlcanceAsignarConIa> {
  if (!actor || actor.isClient || actor.isBranchUser) return null;
  if (await puedeAsignarConIa(prisma, actor)) return 'EQUIPO';
  const id = Number(actor.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  // Quien no lleva actividades propias (RH, cuentas de plataforma) no tiene qué autoasignarse.
  if (sinActividades(actor)) return null;
  return 'PROPIO';
}
