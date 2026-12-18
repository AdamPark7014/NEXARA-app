/**
 * Cifras del Inicio de cuadros (fila 1.3, maqueta «Inicio» aprobada por Adam el 16-12-2026): cada cuadro grande trae
 * tres números. Salen de las mismas llamadas que ya usa cada módulo (lista de proyectos, pizarra de hoy, panel de
 * Servicios), con lo que la persona ya puede ver; aquí solo se cuentan. Sin datos no hay número: nunca un cero falso.
 *
 * Lecturas mías, no palabras de Adam: «por cerrar» = proyecto en obra con 90 % o más de avance; «en riesgo» = en obra
 * marcado en riesgo o retrasado por su salud; «por revisar» = entregas esperando aprobación.
 */
import { deQueEsDe } from "@/lib/actividades-lista";
import type { DeQueEsActividad } from "@/lib/team-board-api";

type ProyectoParaCifras = {
  status: string;
  resumen?: { enRiesgo?: boolean; salud?: string; avance?: { porcentaje?: number | null } } | null;
};

export type CifrasProyectos = { enObra: number; porCerrar: number; enRiesgo: number; programados: number };

export function cifrasDeProyectos(filas: readonly ProyectoParaCifras[]): CifrasProyectos {
  const activos = filas.filter((p) => p.status === "ACTIVE");
  return {
    enObra: activos.length,
    porCerrar: activos.filter((p) => (p.resumen?.avance?.porcentaje ?? 0) >= 90).length,
    enRiesgo: activos.filter((p) => p.resumen?.enRiesgo || p.resumen?.salud === "RETRASADO" || p.resumen?.salud === "EN_RIESGO").length,
    programados: filas.filter((p) => p.status === "PLANNED").length,
  };
}

type AbiertaParaCifras = { id: number; deQueEs?: DeQueEsActividad; vertiente?: string; atrasada?: boolean };
type PizarraParaCifras = { users?: ReadonlyArray<{ enEsperaAprobacion?: number; openActivities?: readonly AbiertaParaCifras[] }> };

export type CifrasOperativo = {
  actividades: number;
  porRevisar: number;
  vanTarde: number;
  porTipo: Record<DeQueEsActividad, number>;
  /** Traslados sin proyecto ni cliente: los de Operativo (Adam, 18-12-2026: el traslado de un proyecto va en Proyectos). */
  trasladosInternos: number;
};

export function cifrasDeOperativo(pizarra: PizarraParaCifras | null | undefined): CifrasOperativo | null {
  if (!pizarra) return null;
  const unicas = new Map<number, AbiertaParaCifras>();
  let porRevisar = 0;
  for (const u of pizarra.users ?? []) {
    porRevisar += u.enEsperaAprobacion ?? 0;
    for (const a of u.openActivities ?? []) if (!unicas.has(a.id)) unicas.set(a.id, a);
  }
  const porTipo: Record<DeQueEsActividad, number> = { PROYECTO: 0, SERVICIO: 0, COMERCIAL: 0, TRASLADO: 0, TAREA: 0 };
  let vanTarde = 0;
  let trasladosInternos = 0;
  for (const a of unicas.values()) {
    const tipo = deQueEsDe(a as never) ?? "TAREA";
    porTipo[tipo] += 1;
    if (tipo === "TRASLADO" && (a.vertiente ?? "OPERATIVO") === "OPERATIVO") trasladosInternos += 1;
    if (a.atrasada) vanTarde += 1;
  }
  return { actividades: unicas.size, porRevisar, vanTarde, porTipo, trasladosInternos };
}

export type CifrasServicios = { clientes: number; ticketsAbiertos: number; anteriores: number };

export function cifrasDeServicios(
  panel: { archivados?: number; clientes?: ReadonlyArray<{ abiertos?: number }> } | null | undefined,
): CifrasServicios | null {
  if (!panel) return null;
  const clientes = panel.clientes ?? [];
  return {
    clientes: clientes.length,
    ticketsAbiertos: clientes.reduce((s, c) => s + (c.abiertos ?? 0), 0),
    anteriores: panel.archivados ?? 0,
  };
}
