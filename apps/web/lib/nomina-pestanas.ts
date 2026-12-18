import { hasAnyPermission, PERMISSIONS, type UserPermissions } from "@/lib/permissions";

export type PestanaNomina = "lista" | "analytics" | "sugerencia" | "control";

const TODAS: Array<{ id: PestanaNomina; label: string }> = [
  { id: "lista", label: "Lista" },
  { id: "analytics", label: "Análisis" },
  { id: "sugerencia", label: "Sugerencia de nómina" },
  { id: "control", label: "Control semanal" },
];

/**
 * Las pestañas de «Pagos a empleados» según lo que la API deja leer. Lista, análisis y sugerencia piden
 * `contabilidad.view`; el control semanal también lo lee RH (`hr.manage`). Sin pagos, la pantalla no los pide y abre
 * en el control: antes Tere caía en «No tienes permisos para esta acción».
 */
export function pestanasDeNomina(user: UserPermissions | null | undefined): {
  pestanas: Array<{ id: PestanaNomina; label: string }>;
  inicial: PestanaNomina;
  vePagos: boolean;
} {
  const vePagos = hasAnyPermission(user, [PERMISSIONS.CONTABILIDAD_VIEW]);
  return vePagos ? { pestanas: TODAS, inicial: "lista", vePagos } : { pestanas: TODAS.filter((p) => p.id === "control"), inicial: "control", vePagos };
}
