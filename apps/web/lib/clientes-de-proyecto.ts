/**
 * Clientes de proyecto actuales, programados y anteriores (puntos 2.3 y 2.7 de la reestructura; programados, Adam 16-12-2026).
 *
 * Adam, 13-12-2026: «Si se desaprueba, pues archivas el cliente… ya cortamos contratos, se archiva… en cuanto
 * acabe el proyecto… proyectos anteriores». La regla la calcula la API (`cliente-de-proyecto-situacion.ts`):
 * aquí se lee con cuidado y se decide qué pintar cuando no llegó.
 */
import { isInactiveClient } from "@/lib/sales-api";

export type GrupoCliente = "ACTUAL" | "PROGRAMADO" | "ANTERIOR";

/** En el orden en que se ven los chips. */
export const GRUPOS_CLIENTE: readonly GrupoCliente[] = ["ACTUAL", "PROGRAMADO", "ANTERIOR"];

export const NOMBRE_GRUPO_CLIENTE: Record<GrupoCliente, { uno: string; varios: string; titulo: string }> = {
  ACTUAL: { uno: "actual", varios: "actuales", titulo: "Actuales" },
  PROGRAMADO: { uno: "programado", varios: "programados", titulo: "Programados" },
  ANTERIOR: { uno: "anterior", varios: "anteriores", titulo: "Anteriores" },
};
export type MotivoAnterior = "ARCHIVADO" | "PROYECTOS_TERMINADOS" | "COTIZACION_RECHAZADA";
export type SituacionCliente = { grupo: GrupoCliente; motivo: MotivoAnterior | null; texto: string | null };

const ACTUAL: SituacionCliente = { grupo: "ACTUAL", motivo: null, texto: null };
const ARCHIVADO: SituacionCliente = { grupo: "ANTERIOR", motivo: "ARCHIVADO", texto: "Archivado" };
const MOTIVOS: readonly string[] = ["ARCHIVADO", "PROYECTOS_TERMINADOS", "COTIZACION_RECHAZADA"];

/** Lo que contestó `GET proyectos/clientes/situacion`, por id del padrón. Lo que no es una situación se ignora. */
export function leerSituaciones(data: unknown): Map<number, SituacionCliente> {
  const mapa = new Map<number, SituacionCliente>();
  if (!Array.isArray(data)) return mapa;
  for (const fila of data as Array<Record<string, unknown> | null>) {
    if (!fila || typeof fila.salesClientId !== "number") continue;
    if (!GRUPOS_CLIENTE.includes(fila.grupo as GrupoCliente)) continue;
    const motivo = typeof fila.motivo === "string" && MOTIVOS.includes(fila.motivo) ? (fila.motivo as MotivoAnterior) : null;
    mapa.set(fila.salesClientId, {
      grupo: fila.grupo as GrupoCliente,
      motivo,
      texto: typeof fila.texto === "string" && fila.texto.trim() ? fila.texto : null,
    });
  }
  return mapa;
}

/**
 * La situación de un cliente del padrón. El «Inactivo» que ya trae la ficha manda (pudo archivarse o reactivarse en
 * esta misma pantalla después de leer la situación); sin dato de la API, lo demás queda en actuales.
 */
export function situacionDe(
  mapa: ReadonlyMap<number, SituacionCliente>,
  cliente: { id: number; status?: string | null },
): SituacionCliente {
  if (isInactiveClient(cliente.status)) return ARCHIVADO;
  const leida = mapa.get(cliente.id);
  // Se reactivó aquí y la lectura todavía decía «archivado»: ya no lo está.
  if (!leida || leida.motivo === "ARCHIVADO") return ACTUAL;
  return leida;
}

export type CasaDeLaFicha = {
  /** La ficha se abrió dentro de Proyectos (clientes de proyecto), no desde el padrón. */
  enProyectos: boolean;
  /** A dónde regresa su flecha cuando la URL no dice otra cosa. */
  lista: { href: string; label: string };
  ficha: (id: number) => string;
};

/** La misma ficha del cliente vive en el padrón y dentro de Proyectos: la ruta dice en cuál de las dos está. */
export function casaDeLaFicha(pathname: string | null | undefined): CasaDeLaFicha {
  if ((pathname ?? "").startsWith("/erp/proyectos/")) {
    return {
      enProyectos: true,
      lista: { href: "/erp/proyectos?vista=clientes", label: "Clientes de proyecto" },
      ficha: (id) => `/erp/proyectos/clientes/${id}`,
    };
  }
  return { enProyectos: false, lista: { href: "/erp/clientes", label: "Clientes" }, ficha: (id) => `/erp/clientes/${id}` };
}
