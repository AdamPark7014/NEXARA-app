"use client";

import { useMemo } from "react";
import OrgChartView from "@/components/organigrama/OrgChartView";
import { useUser } from "@/components/UserContext";
import { ROLES } from "@/lib/rbac/roles";
import { resolveV2RoleKey } from "@/lib/rbac/role-mapping";

/**
 * Organigrama de Core: lectura para todo el personal interno, sin el guard de RH.
 * Cambiar de jefe (✎) es solo de dirección, como en la API: RH lo pide desde el expediente de la persona.
 * El alta de usuarios y las fotos del equipo viven en `/erp/perfiles`, no aquí.
 */
export default function OrganigramaPage() {
  const { user } = useUser();
  const canEditOrg = useMemo(() => Boolean(user?.isSuperAdmin) || resolveV2RoleKey(user) === ROLES.CEO, [user]);
  return <OrgChartView canEditOrg={canEditOrg} />;
}
