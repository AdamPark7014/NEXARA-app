/**
 * El único aviso de la ficha de proyecto (maqueta aprobada por Adam el 30-12-2026): lo que falta para arrancar, el paso
 * que toca o lo que ya se puede hacer, una sola vez y con su botón. Antes lo mismo salía en el aviso, en «Al plan le
 * falta», en la columna de datos y junto al botón apagado.
 */
import { siguientePasoDeProyecto } from "./hilo-negocio";
import type { FlujoProyecto, PasoConActividad, ProyectoDetalle } from "./proyectos-api";

export type AccionDeAviso = "actividad" | "paso" | "equipo" | "alcance" | "cronograma" | "facturar" | "arrancar" | "terminar";
export type AvisoDeProyecto = {
  titulo: string;
  texto: string;
  /** La primera es la principal. */
  acciones: { id: AccionDeAviso; etiqueta: string }[];
  /** El paso del flujo que se asigna con la acción «paso». */
  paso?: PasoConActividad;
};

export const NOMBRE_PASO_ASIGNABLE: Record<PasoConActividad, string> = {
  levantamiento: "Levantamiento",
  planos: "Planos",
  cronologia: "Instalación",
  cierre: "Cierre y entrega",
};

type Pendiente = { frase: string; accion: AccionDeAviso; etiqueta: string };

/** Lo que pide la API para tener el plan completo, dicho como lo que hay que hacer. */
const DEL_PLAN: Record<string, Pendiente> = {
  alcance: { frase: "Capturar el objetivo y un entregable", accion: "alcance", etiqueta: "Capturar alcance" },
  cronograma: { frase: "Poner al menos dos etapas con fecha", accion: "cronograma", etiqueta: "Poner etapas" },
  actividad: { frase: "Programar la primera actividad", accion: "actividad", etiqueta: "Programar actividad" },
  equipo_con_papel: { frase: "Decir qué hará cada quien del equipo", accion: "equipo", etiqueta: "Decir qué hará cada quien" },
};

/** El paso que toca, si se trabaja como actividad y todavía no tiene una (Adam, 18-12-2026). */
export function pasoAsignable(flujo: FlujoProyecto | null | undefined): PasoConActividad | null {
  const clave = flujo?.actual;
  if (!clave || !(clave in NOMBRE_PASO_ASIGNABLE)) return null;
  const paso = flujo?.pasos.find((x) => x.clave === clave);
  if (clave === "levantamiento" && paso && /programado/i.test(paso.detalle)) return null;
  return clave as PasoConActividad;
}

export function avisoDeProyecto(p: ProyectoDetalle, flujo: FlujoProyecto | null, puedeFacturar: boolean): AvisoDeProyecto | null {
  if (p.status === "CANCELLED") return null;
  const c = p.resumen.completitud;
  // Con la ficha a medias manda su formulario, que ya dice qué falta.
  if (c && !c.fichaOk) return null;
  const siguiente = siguientePasoDeProyecto(p);
  const toca = pasoAsignable(flujo);
  // El cierre no se asigna mientras no haya trabajo programado o el proyecto no haya arrancado.
  // Con el trabajo ya repartido, «Toca: instalación» pedía asignar lo que ya está en curso o por revisar.
  const yaRepartido = toca === "cronologia" && (p.activities?.length ?? 0) > 0;
  const paso = yaRepartido || (siguiente && toca === "cierre") ? null : toca;

  if (c && !c.planOk && p.status !== "COMPLETED") {
    const pendientes = c.faltantes.flatMap((f) => (DEL_PLAN[f.clave] ? [DEL_PLAN[f.clave]] : []));
    if (pendientes.length) {
      const n = pendientes.length;
      const frases = n === 1 ? `${pendientes[0].frase}.` : pendientes.map((x, i) => `${i + 1}. ${x.frase}.`).join(" ");
      return {
        titulo: `${p.status === "PLANNED" ? "Para arrancar" : "Para seguir en curso"} ${n === 1 ? "falta 1 cosa" : `faltan ${n} cosas`}`,
        texto: frases,
        acciones: pendientes.map((x) => ({ id: x.accion, etiqueta: x.etiqueta })),
      };
    }
  }
  if (paso) {
    const nombre = NOMBRE_PASO_ASIGNABLE[paso].toLowerCase();
    return {
      titulo: `Toca: ${nombre}`,
      texto: "Asigna a la gente y diles qué documentar; la IA te ayuda a redactarlo.",
      acciones: [{ id: "paso", etiqueta: `Asignar ${nombre}` }],
      paso,
    };
  }
  if (siguiente) {
    const acciones: AvisoDeProyecto["acciones"] =
      siguiente.accion === "actividad"
        ? [{ id: "actividad", etiqueta: "Programar actividad" }]
        : siguiente.accion === "facturar"
          ? puedeFacturar
            ? [{ id: "facturar", etiqueta: "Ir a Por facturar" }]
            : []
          : p.status === "PLANNED"
            ? [{ id: "arrancar", etiqueta: "Arrancar proyecto" }]
            : [];
    return { titulo: siguiente.titulo, texto: siguiente.texto, acciones };
  }
  if (c?.listoOk && (p.status === "ACTIVE" || p.status === "ON_HOLD")) {
    return { titulo: "Todo listo para entregar", texto: "El trabajo está cerrado y el acta ya está arriba.", acciones: [{ id: "terminar", etiqueta: "Dar por terminado" }] };
  }
  return null;
}

const NUMERO = ["", "Una", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho", "Nueve"];

/** «Una etapa vencida» dice qué pasa; «En riesgo» no. Sin etapas vencidas, la etiqueta de siempre. */
export function etiquetaDeSalud(r: { salud: string; etiqueta: string; hitosVencidos: number }): string {
  if (r.salud !== "EN_RIESGO" || r.hitosVencidos <= 0) return r.etiqueta;
  return `${NUMERO[r.hitosVencidos] ?? r.hitosVencidos} ${r.hitosVencidos === 1 ? "etapa vencida" : "etapas vencidas"}`;
}
