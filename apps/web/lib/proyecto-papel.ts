/**
 * Qué secciones de la ficha de proyecto ve cada quien (Adam, 18-12-2026: «que un proyecto solo vea lo que tiene que
 * ver»). La API manda `miPapel` en el detalle: quien lleva el proyecto y la dirección lo gestionan; los demás lo ven
 * sin botones y sin plan, alcance ni equipo; el dinero (cotizaciones, costos) solo quien lo lleva, la dirección y la
 * contadora. Una API vieja sin `miPapel` deja todo como estaba.
 */
export type PapelEnProyecto = { gestiona: boolean; veDinero: boolean };

const SOLO_QUIEN_GESTIONA = new Set(["alcance", "requerimientos", "historial", "planeacion", "cronograma", "equipo"]);
const DINERO = new Set(["cotizaciones", "costos"]);

export function papelDe(miPapel: Partial<PapelEnProyecto> | null | undefined): PapelEnProyecto {
  return { gestiona: miPapel?.gestiona ?? true, veDinero: miPapel?.veDinero ?? true };
}

export function gruposVisibles<G extends { id: string; titulo: string; secciones: readonly string[] }>(
  grupos: readonly G[],
  papel: PapelEnProyecto,
  veCostos: boolean,
): Array<G & { secciones: G["secciones"] }> {
  return grupos
    .map((g) => ({
      ...g,
      secciones: g.secciones.filter(
        (s) => (papel.gestiona || !SOLO_QUIEN_GESTIONA.has(s)) && (papel.veDinero || !DINERO.has(s)) && (s !== "costos" || veCostos),
      ) as unknown as G["secciones"],
    }))
    .filter((g) => g.secciones.length > 0);
}
