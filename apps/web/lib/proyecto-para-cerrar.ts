/**
 * «Para cerrar el proyecto» (maqueta de la ficha, tanda 2): lo que tiene que estar listo antes
 * de entregar. Son los requerimientos del proyecto (los que aplican) más las dos reglas de cierre
 * que ya exige la API (`proyecto-completitud.ts`): todo el trabajo cerrado y el acta de entrega.
 * Aquí solo se enseña; quien decide si se puede cerrar sigue siendo la API.
 */
import { formatoFecha } from "@/lib/proyectos-api";

type PersonaCorta = { id: number; nombre: string };

export type EntradaParaCerrar = {
  requirements: ReadonlyArray<{
    id: number;
    titulo: string;
    status: string;
    responsable?: PersonaCorta | null;
    dueDate?: string | null;
    completedAt?: string | null;
  }>;
  documents: ReadonlyArray<{ kind?: string | null; nombre?: string | null; createdAt?: string | null }>;
  resumen: { avance: { total: number; cerradas: number; abiertas: number } };
};

export type DestinoParaCerrar = "requerimientos" | "actividades" | "documentos";

export type ItemParaCerrar = {
  id: string;
  titulo: string;
  detalle: string;
  hecho: boolean;
  ir: DestinoParaCerrar;
};

export type ParaCerrar = { items: ItemParaCerrar[]; listos: number; total: number; texto: string };

/** Mismo criterio que la API para reconocer el acta: por tipo o por el nombre del archivo. */
const ACTA = /\b(acta|entrega|cierre|acceptance)\b/i;

function dia(valor?: string | null): string {
  return formatoFecha(valor, false).replace(/\.$/, "");
}

export function paraCerrar(e: EntradaParaCerrar): ParaCerrar {
  const items: ItemParaCerrar[] = [];

  for (const r of e.requirements) {
    if (r.status === "NO_APLICA") continue;
    const hecho = r.status === "CUMPLIDO";
    const detalle = hecho
      ? [r.responsable?.nombre, r.completedAt ? dia(r.completedAt) : null].filter(Boolean).join(" · ") || "Listo"
      : r.dueDate
        ? `Para el ${dia(r.dueDate)}`
        : r.responsable?.nombre ?? "Pendiente";
    items.push({ id: `req-${r.id}`, titulo: r.titulo, detalle, hecho, ir: "requerimientos" });
  }

  const { total, cerradas } = e.resumen.avance;
  const trabajoCerrado = total > 0 && cerradas >= total;
  items.push({
    id: "trabajo",
    titulo: "Todas las actividades cerradas",
    detalle: total === 0 ? "Todavía no hay actividades" : trabajoCerrado ? `Las ${total} cerradas` : `Van ${cerradas} de ${total}`,
    hecho: trabajoCerrado,
    ir: "actividades",
  });

  const acta = e.documents.find(
    (d) => String(d.kind ?? "").toUpperCase() === "ACTA" || ACTA.test([d.kind, d.nombre].filter(Boolean).join(" ")),
  );
  items.push({
    id: "acta",
    titulo: "Acta de entrega firmada",
    detalle: acta ? `Subida el ${dia(acta.createdAt)}` : "Súbela en Documentos",
    hecho: Boolean(acta),
    ir: "documentos",
  });

  const listos = items.filter((i) => i.hecho).length;
  return {
    items,
    listos,
    total: items.length,
    texto: listos === items.length ? "Todo listo para cerrar" : `${listos} de ${items.length} · no se puede cerrar con pendientes`,
  };
}
