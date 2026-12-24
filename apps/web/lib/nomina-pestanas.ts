import { isCeoEquivalentEmail } from "@/lib/platform-accounts";
import { hasAnyPermission, PERMISSIONS, type UserPermissions } from "@/lib/permissions";

export type PestanaNomina = "lista" | "analytics" | "sugerencia" | "control" | "periodo";

const TODAS: Array<{ id: PestanaNomina; label: string }> = [
  { id: "periodo", label: "Pagar" },
  { id: "lista", label: "Lista" },
  { id: "analytics", label: "Análisis" },
  { id: "sugerencia", label: "Sugerencia de nómina" },
  { id: "control", label: "Control semanal" },
];

/**
 * «Pagar» es solo de quien paga la nómina (dirección; el API lo vuelve a exigir).
 *
 * Las pestañas de «Pagos a empleados» según lo que la API deja leer. Lista, análisis y sugerencia piden
 * `contabilidad.view`; el control semanal también lo lee RH (`hr.manage`). Sin pagos, la pantalla no los pide y abre
 * en el control: antes Tere caía en «No tienes permisos para esta acción».
 */
export function pestanasDeNomina(user: (UserPermissions & { email?: string | null }) | null | undefined): {
  pestanas: Array<{ id: PestanaNomina; label: string }>;
  inicial: PestanaNomina;
  vePagos: boolean;
} {
  const vePagos = hasAnyPermission(user, [PERMISSIONS.CONTABILIDAD_VIEW]);
  const paga = vePagos && (Boolean(user?.isSuperAdmin) || isCeoEquivalentEmail(user?.email));
  return vePagos
    ? { pestanas: TODAS.filter((p) => p.id !== "periodo" || paga), inicial: paga ? "periodo" : "lista", vePagos }
    : { pestanas: TODAS.filter((p) => p.id === "control"), inicial: "control", vePagos };
}
