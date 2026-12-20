/**
 * «Tu lugar» del Inicio (Adam, 20-12-2026): en qué posición está cada quien entre los de su rango, para que haya
 * competencia sana. La regla vive en la API (`GET desempeno/mi-lugar`, `apps/api/src/desempeno`): aquí solo se lee y
 * se presenta. Nunca llega el nombre ni el dato de otra persona: solo posición, total, promedio y el mejor índice.
 */
import { erpFetch } from "@/lib/erp-api";
import type { Grupo, Nivel, Periodo } from "@/lib/desempeno-ranking";

export type MiLugar = {
  periodo: Periodo;
  desde: string;
  hasta: string;
  grupo: Grupo | null;
  tituloGrupo: string | null;
  posicion: number | null;
  total: number;
  indice: number | null;
  nivel: Nivel | null;
  promedioGrupo: number | null;
  mejorIndice: number | null;
  medidas: number;
  minimoMedidas: number;
  tendencia: { indiceAnterior: number; delta: number; sentido: "sube" | "baja" | "igual" } | null;
  sinLugar: { codigo: "no_se_mide" | "pocas_actividades"; motivo: string } | null;
};

export function miLugarApi(token: string, periodo: Periodo): Promise<MiLugar> {
  return erpFetch<MiLugar>(`desempeno/mi-lugar?periodo=${periodo}`, token);
}

/** «3.º». */
export const ordinal = (n: number) => `${n}.º`;

export type LecturaLugar = {
  /** «3.º de 8», o «Sin lugar aún» si todavía no llega al mínimo de actividades medidas. */
  principal: string;
  conLugar: boolean;
  /** Una línea que dice cómo va frente a su rango. */
  mensaje: string | null;
  motivo: string | null;
  cifras: Array<{ etiqueta: string; valor: number; destaca?: boolean }>;
  tendencia: { texto: string; lectura: string; sentido: "sube" | "baja" | "igual" } | null;
  /** Para la barra: dónde cae su índice, el promedio y el mejor (0–100 %, con 100 de índice a la mitad). */
  barra: { indice: number; promedio: number | null; mejor: number | null } | null;
};

/** Qué mostrar. null = la tarjeta no va (dirección, RH y quien no se mide no compiten). */
export function lecturaDeLugar(l: MiLugar | null | undefined): LecturaLugar | null {
  if (!l || !l.grupo || l.sinLugar?.codigo === "no_se_mide") return null;
  const conLugar = l.posicion != null && l.indice != null && !l.sinLugar;
  const anterior = l.periodo === "mes" ? "el mes pasado" : "la semana pasada";
  const anteriorCorto = l.periodo === "mes" ? "mes pasado" : "semana pasada";

  if (!conLugar) {
    return {
      principal: "Sin lugar aún",
      conLugar: false,
      mensaje: null,
      motivo: l.sinLugar?.motivo ?? null,
      cifras: [],
      tendencia: null,
      barra: null,
    };
  }

  const indice = l.indice as number;
  const posicion = l.posicion as number;
  const promedio = l.promedioGrupo;
  const mensaje =
    l.total > 1 && posicion === 1
      ? "Vas al frente de tu rango."
      : promedio == null || l.total < 2
        ? null
        : indice > promedio
          ? "Estás arriba del promedio de tu rango."
          : indice < promedio
            ? "Estás por debajo del promedio de tu rango."
            : "Vas justo en el promedio de tu rango.";

  const puntos = (n: number) => `${n} ${n === 1 ? "punto" : "puntos"}`;
  const t = l.tendencia;
  const tendencia = t
    ? t.sentido === "igual"
      ? { texto: `Igual que ${anterior}`, lectura: `Igual que ${anterior}`, sentido: t.sentido }
      : {
          texto: `${t.sentido === "sube" ? "▲" : "▼"} ${Math.abs(t.delta)} vs ${anteriorCorto}`,
          lectura: `${t.sentido === "sube" ? "Subes" : "Bajas"} ${puntos(Math.abs(t.delta))} contra ${anterior}`,
          sentido: t.sentido,
        }
    : null;

  const cifras: LecturaLugar["cifras"] = [{ etiqueta: "Tu índice", valor: indice, destaca: true }];
  if (promedio != null) cifras.push({ etiqueta: "Promedio", valor: promedio });
  if (l.mejorIndice != null && l.total > 1) cifras.push({ etiqueta: "El mejor", valor: l.mejorIndice });

  const ancho = (n: number) => Math.max(4, Math.min(100, n - 50));
  return {
    principal: `${ordinal(posicion)} de ${l.total}`,
    conLugar: true,
    mensaje,
    motivo: null,
    cifras,
    tendencia,
    barra: { indice: ancho(indice), promedio: promedio != null ? ancho(promedio) : null, mejor: l.mejorIndice != null && l.total > 1 ? ancho(l.mejorIndice) : null },
  };
}
