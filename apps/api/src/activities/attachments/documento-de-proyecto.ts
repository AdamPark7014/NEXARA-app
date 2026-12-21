/**
 * Lo que se adjunta a una actividad de un proyecto también queda en la sección de ese proyecto (Adam, 21-12-2026:
 * «cuando elaboren un plano se vaya a la sección de planos en el proyecto correspondiente»). Solo para el personal:
 * los documentos del proyecto no salen en ningún portal de cliente. Sin tabla nueva: el vínculo es la misma `fileUrl`.
 */
import { tipoDeActividad, type DatosParaTipo } from '../tipos-actividad.js';

export type KindDocumentoProyecto = 'PLANO' | 'REPORTE' | 'ACTA' | 'COTIZACION';

/**
 * Tipo de actividad → sección del proyecto. Lo que no está aquí (fotos de obra) no se copia. La cotización lleva precios:
 * su sección se protege como el contrato (`DOCUMENTOS_CON_PRECIOS`, Adam «Si» 21-12-2026).
 */
const SECCION_POR_TIPO: Record<string, KindDocumentoProyecto> = {
  'proyectos.planos': 'PLANO',
  'proyectos.documentacion': 'REPORTE',
  'proyectos.cierre': 'ACTA',
  'proyectos.cotizacion': 'COTIZACION',
};

/** La sección del proyecto donde va el archivo; null si la actividad no es de un proyecto o su tipo no deja archivo. */
export function seccionDeProyecto(a: DatosParaTipo): KindDocumentoProyecto | null {
  if (!a.projectId) return null;
  return SECCION_POR_TIPO[tipoDeActividad(a).clave] ?? null;
}
