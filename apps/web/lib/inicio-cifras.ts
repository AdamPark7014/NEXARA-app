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
  endDate?: string | null;
  resumen?: { enRiesgo?: boolean; salud?: string; avance?: { porcentaje?: number | null } } | null;
};

export type CifrasProyectos = { enObra: number; porCerrar: number; enRiesgo: number; programados: number; /** En obra y sin fechas: no se sabe si va en riesgo. */ sinFecha: number };

export function cifrasDeProyectos(filas: readonly ProyectoParaCifras[]): CifrasProyectos {
  const activos = filas.filter((p) => p.status === "ACTIVE");
  return {
    enObra: activos.length,
    porCerrar: activos.filter((p) => (p.resumen?.avance?.porcentaje ?? 0) >= 90).length,
    enRiesgo: activos.filter((p) => p.resumen?.enRiesgo || p.resumen?.salud === "RETRASADO" || p.resumen?.salud === "EN_RIESGO").length,
    programados: filas.filter((p) => p.status === "PLANNED").length,
    // A quien ve la ficha completa le llega INCOMPLETO en vez de SIN_PLAN: es la misma obra sin fecha.
    sinFecha: activos.filter((p) => p.resumen?.salud === "SIN_PLAN" || (p.resumen?.salud === "INCOMPLETO" && !p.endDate)).length,
  };
}

type AbiertaParaCifras = { id: number; deQueEs?: DeQueEsActividad; vertiente?: string; atrasada?: boolean };
type PizarraParaCifras = { users?: ReadonlyArray<{ openActivities?: readonly AbiertaParaCifras[] }> };

export type CifrasOperativo = {
  actividades: number;
  vanTarde: number;
  /** De las que van tarde, las internas: las que están en Operativo. Lo de un proyecto, servicio o venta se ve en su área. */
  vanTardeInternas: number;
  porTipo: Record<DeQueEsActividad, number>;
  /** Traslados sin proyecto ni cliente: los de Operativo (Adam, 18-12-2026: el traslado de un proyecto va en Proyectos). */
  trasladosInternos: number;
};

/**
 * Las evidencias que ESTA persona puede revisar, con la misma cuenta de «En espera de revisión». La del tablero incluía
 * las propias: a un técnico le decía «1 evidencia por revisar» de lo que él mismo acababa de enviar.
 */
export function evidenciasQueTeTocan(r: { pendientes?: ReadonlyArray<{ paraTi?: boolean }> } | null | undefined): number | null {
  return r?.pendientes ? r.pendientes.filter((p) => p.paraTi !== false).length : null;
}

export function cifrasDeOperativo(pizarra: PizarraParaCifras | null | undefined): CifrasOperativo | null {
  if (!pizarra) return null;
  const unicas = new Map<number, AbiertaParaCifras>();
  for (const u of pizarra.users ?? []) {
    for (const a of u.openActivities ?? []) if (!unicas.has(a.id)) unicas.set(a.id, a);
  }
  const porTipo: Record<DeQueEsActividad, number> = { PROYECTO: 0, SERVICIO: 0, COMERCIAL: 0, TRASLADO: 0, TAREA: 0 };
  let vanTarde = 0;
  let vanTardeInternas = 0;
  let trasladosInternos = 0;
  for (const a of unicas.values()) {
    const tipo = deQueEsDe(a as never) ?? "TAREA";
    porTipo[tipo] += 1;
    const interna = (a.vertiente ?? "OPERATIVO") === "OPERATIVO" && (tipo === "TRASLADO" || tipo === "TAREA");
    if (tipo === "TRASLADO" && interna) trasladosInternos += 1;
    if (a.atrasada) {
      vanTarde += 1;
      if (interna) vanTardeInternas += 1;
    }
  }
  return { actividades: unicas.size, vanTarde, vanTardeInternas, porTipo, trasladosInternos };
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
