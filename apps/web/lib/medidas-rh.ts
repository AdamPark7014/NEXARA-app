/** Lo que sigue para una medida disciplinaria, igual que `medidas-disciplinarias.service.ts`. */
export type PasoMedida = { estado: string; etiqueta: string; pideDocumento?: boolean };

const SIGUIENTE: Record<string, PasoMedida> = {
  BORRADOR: { estado: "NOTIFICADA", etiqueta: "Ya se le notificó" },
  NOTIFICADA: { estado: "FIRMADA", etiqueta: "Subir la hoja firmada", pideDocumento: true },
  FIRMADA: { estado: "CERRADA", etiqueta: "Cerrar" },
};

/** Una suspensión sin reglamento interior no avanza: solo se puede anular. */
export function siguientePaso(m: { estado: string; tipo: string; avisoReglamento?: string | null }): PasoMedida | null {
  if (m.tipo === "SUSPENSION" && m.avisoReglamento) return null;
  return SIGUIENTE[m.estado] ?? null;
}

export const puedeAnularse = (estado: string) => estado in SIGUIENTE;
