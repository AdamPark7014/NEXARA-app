/**
 * Cronología del proyecto: las etapas reales (levantamiento, planos, planeación, ejecución, entrega…) como pasos
 * de la cabecera, en lugar del genérico «Planeado → En curso → Entregado». Reestructura por vertientes, ola 1
 * (Adam, 12-12-2026: «cómo está de la estructura de cada cosa»): al abrir un proyecto se ve en qué etapa va
 * sin entrar a la pestaña Cronograma.
 *
 * Regla pura: no pinta nada ni lee la hora por su cuenta (recibe `hoy` en `AAAA-MM-DD`).
 */
import { formatoFecha, type HitoProyecto } from "@/lib/proyectos-api";

export type PasoDeCronologia = { id: string; label: string; hint: string; state: "done" | "current" | "pending" };

/** Con menos de dos etapas no hay cronología que enseñar; con más de seis no cabe en un renglón. */
export const MIN_ETAPAS = 2;
export const MAX_ETAPAS = 6;

type Etapa = Pick<HitoProyecto, "id" | "name" | "orden" | "plannedDate" | "actualDate" | "status">;

const dia = (valor?: string | null) => (valor ? String(valor).slice(0, 10) : "");

/** Las etapas vivas (sin las canceladas), en su orden. */
export function etapasVivas<T extends Etapa>(etapas: ReadonlyArray<T>): T[] {
  return etapas.filter((e) => e.status !== "CANCELADO").sort((a, b) => a.orden - b.orden || a.id - b.id);
}

/** ¿Las etapas del proyecto alcanzan (y caben) para ser su cronología? */
export function tieneCronologia(etapas: ReadonlyArray<Etapa>): boolean {
  const n = etapasVivas(etapas).length;
  return n >= MIN_ETAPAS && n <= MAX_ETAPAS;
}

/**
 * Un paso por etapa. Cumplida = hecha. La que está en curso es la actual; si ninguna lo está, la actual es la
 * primera pendiente (lo que sigue). En un proyecto ya entregado o cancelado no hay etapa actual.
 */
export function cronologiaDeEtapas(etapas: ReadonlyArray<Etapa>, hoy: string, cerrado = false): PasoDeCronologia[] {
  const vivas = etapasVivas(etapas);
  const enCurso = vivas.find((e) => e.status === "EN_CURSO");
  const actual = cerrado ? undefined : (enCurso ?? vivas.find((e) => e.status !== "CUMPLIDO"));
  return vivas.map((e) => {
    const cumplida = e.status === "CUMPLIDO";
    const plan = dia(e.plannedDate);
    const hint = cumplida
      ? `Cumplida el ${formatoFecha(e.actualDate || e.plannedDate, false)}`
      : !plan
        ? "Sin fecha"
        : plan < hoy
          ? `Venció el ${formatoFecha(e.plannedDate, false)}`
          : formatoFecha(e.plannedDate, false);
    return {
      id: `etapa-${e.id}`,
      label: e.name,
      hint: cumplida && !e.actualDate && !e.plannedDate ? "Cumplida" : hint,
      state: cumplida ? "done" : actual && e.id === actual.id ? "current" : "pending",
    };
  });
}
