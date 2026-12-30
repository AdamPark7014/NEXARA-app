import type { ConfirmState } from "@/components/ui/ConfirmDialog";
import type { ConflictoEdicion } from "@/lib/edicion-simultanea";
import type { ProyectoDetalle } from "@/lib/proyectos-api";
import type { OpcionPersona } from "./personas";

/** Cómo quiere una pestaña enterarse del 409 de edición simultánea. Sin esto, un 409 se trata como cualquier error. */
export type OpcionesMutar = {
  /** «Guardar de todos modos»: la versión nueva (o `null`, sin versión) en lugar de la que se cargó. */
  versionForzada?: string | null;
  /** Se llama con lo que dijo la API en vez de mostrar el error de siempre. */
  alConflicto?: (conflicto: ConflictoEdicion) => void;
};

/** Lo que recibe cada pestaña del detalle. Toda mutación pasa por `mutar`. */
export type SeccionProps = {
  proyecto: ProyectoDetalle;
  token: string;
  hoy: string;
  ocupado: boolean;
  personas: OpcionPersona[];
  /**
   * Ejecuta una llamada que devuelve el proyecto completo, reemplaza el estado con la respuesta
   * y muestra el error de la API si falla. Devuelve `true` si salió bien. A `accion` le llega la
   * `versionForzada` de las opciones (sin ella, `undefined`: se manda la versión que se cargó).
   */
  mutar: (
    accion: (versionForzada?: string | null) => Promise<ProyectoDetalle>,
    exito?: string,
    opciones?: OpcionesMutar,
  ) => Promise<boolean>;
  /** Vuelve a leer el proyecto. Devuelve el detalle nuevo, o `null` si no se pudo leer. */
  recargar?: () => Promise<ProyectoDetalle | null>;
  confirmar: (estado: ConfirmState) => void;
  /** Quien no lleva el proyecto lo ve sin botones de edición (Adam, 18-12-2026: «solo vea lo que tiene que ver»). */
  soloLectura?: boolean;
  /** Abre otra pestaña del proyecto. */
  irA?: (pestana: "resumen" | "alcance" | "cronograma" | "actividades" | "documentos" | "equipo" | "requerimientos" | "historial" | "costos") => void;
};
