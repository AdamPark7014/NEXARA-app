import { veQueHaceCadaQuien } from "@/lib/actividades-panel-api";
import { veAsistenciaDelEquipo } from "@/lib/inicio-asistencia";
import type { OrgChartNode } from "@/lib/orgchart-layout";
import { canAccessHrManagement } from "@/lib/section-views";
import { canUserAccessPath } from "@/lib/user-access";

/** Lo que cualquier compañero puede ver de otro: lo mismo que ya enseña el organigrama. */
export type PersonaDeFicha = {
  id: number;
  nombre: string;
  avatarUrl?: string | null;
  puesto?: string | null;
  area?: string | null;
  jefe?: { id: number; nombre: string; avatarUrl?: string | null } | null;
  equipo?: Array<{ id: number; nombre: string; avatarUrl?: string | null }>;
};

type Quien = { id?: number | null; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean };
export type EnlaceDePersona = { clave: "actividades" | "asistencia" | "desempeno" | "expediente" | "perfil"; texto: string; href: string };

function buscar(nodos: readonly OrgChartNode[], id: number): OrgChartNode | null {
  for (const n of nodos) {
    if (n.id === id) return n;
    const dentro = buscar(n.children ?? [], id);
    if (dentro) return dentro;
  }
  return null;
}

/** La persona como está en el organigrama, con su jefe y su gente directa. `null` si no aparece ahí. */
export function personaDelOrganigrama(raices: readonly OrgChartNode[], id: number): PersonaDeFicha | null {
  const n = buscar(raices, id);
  if (!n) return null;
  const jefe = n.managerId ? buscar(raices, n.managerId) : null;
  return {
    id: n.id,
    nombre: n.nombre,
    avatarUrl: n.avatarUrl,
    puesto: n.puesto?.trim() || null,
    area: n.department?.nombre ?? null,
    jefe: jefe ? { id: jefe.id, nombre: jefe.nombre, avatarUrl: jefe.avatarUrl } : null,
    equipo: (n.children ?? []).map((h) => ({ id: h.id, nombre: h.nombre, avatarUrl: h.avatarUrl })),
  };
}

/** ¿`id` depende de `jefeId`, directo o más abajo? */
export function esDeSuEquipo(raices: readonly OrgChartNode[], jefeId: number, id: number): boolean {
  if (jefeId === id) return false;
  const jefe = buscar(raices, jefeId);
  return Boolean(jefe && buscar(jefe.children ?? [], id));
}

/**
 * Qué más puede abrir quien mira. Solo enlaces que sí le van a contestar: dirección y RH ven a todos; un jefe, a su
 * gente; los demás, nada más la ficha. La API vuelve a revisarlo; esto evita ofrecer una puerta cerrada.
 */
export function enlacesDePersona(quien: Quien | null | undefined, id: number, raices: readonly OrgChartNode[]): EnlaceDePersona[] {
  if (!quien) return [];
  const yo = Number(quien.id ?? 0);
  const enlaces: EnlaceDePersona[] =
    yo === id
      ? [
          { clave: "perfil", texto: "Mi perfil", href: "/erp/my-profile" },
          { clave: "actividades", texto: "Mis actividades", href: "/erp/mis-actividades" },
          { clave: "desempeno", texto: "Mi desempeño", href: `/erp/desempeno/${id}` },
        ]
      : [];
  if (yo !== id) {
    const todos = veQueHaceCadaQuien(quien);
    const suyo = veAsistenciaDelEquipo(quien) && esDeSuEquipo(raices, yo, id);
    if (todos || suyo) {
      enlaces.push(
        { clave: "actividades", texto: "Sus actividades", href: `/erp/pizarra/${id}` },
        { clave: "asistencia", texto: "Su asistencia", href: `/erp/asistencias/indicadores/${id}` },
        { clave: "desempeno", texto: "Su desempeño", href: `/erp/desempeno/${id}` },
      );
    }
    if (canAccessHrManagement(quien)) enlaces.push({ clave: "expediente", texto: "Su expediente", href: `/erp/hr/${id}` });
  }
  return enlaces.filter((e) => canUserAccessPath(quien, e.href));
}
