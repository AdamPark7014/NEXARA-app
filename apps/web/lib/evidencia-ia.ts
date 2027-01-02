/**
 * Evidencia a la medida con IA al crear una actividad (Adam, 21-12-2026): la descripción es obligatoria; la IA dice si
 * alcanza (y qué falta) y nombra cada foto («Inicio del curso», «Primeras 2 horas del curso»…). Contrato:
 * `POST ai/evidencia/sugerir` → `{ suficiente, faltan, campos, archivo, origen }`. Mismo contrato en Android e iOS.
 */
import { erpFetch } from "@/lib/erp-api";
import type { CampoBorrador, Momento } from "@/lib/evidencia-campos";

export const MIN_DESCRIPCION = 20;

export type CampoSugerido = { nombre: string; momentos: Momento[]; notas: string };
export type EvidenciaSugerida = {
  suficiente: boolean;
  faltan: string[];
  campos: CampoSugerido[];
  archivo: string | null;
  origen: "ia" | "regla";
};

/** Igual que la API: menos de 20 letras o de 4 palabras no describe nada. */
export function descripcionCorta(descripcion: string | null | undefined): boolean {
  const d = String(descripcion ?? "").trim();
  return d.length < MIN_DESCRIPCION || d.split(/\s+/).length < 4;
}

export function sugerirEvidencia(
  token: string,
  body: { tipoClave?: string | null; titulo: string; descripcion: string },
): Promise<EvidenciaSugerida> {
  return erpFetch<EvidenciaSugerida>("ai/evidencia/sugerir", token, {
    method: "POST",
    body: JSON.stringify({ tipoClave: body.tipoClave || undefined, titulo: body.titulo.trim(), descripcion: body.descripcion.trim() }),
  });
}

/** Los campos sugeridos como borradores del editor (cada uno editable). */
export function aBorradores(campos: CampoSugerido[], semilla = Date.now()): CampoBorrador[] {
  return campos.map((c, i) => ({ key: `ia-${semilla}-${i}`, id: null, nombre: c.nombre, momentos: [...c.momentos], notas: c.notas }));
}

/**
 * Cuánto se espera sin teclear antes de preguntarle a la IA. Con 1.2 s, en producción cada pausa al escribir era una
 * llamada (175 de 197 en dos días) y las fotos propuestas cambiaban frente a la persona. Guardar no espera esto: pide
 * la lectura en ese momento si falta.
 */
export const ESPERA_EVIDENCIA_MS = 3500;

/** El motivo que frena el guardado, o null si se puede guardar. Sin respuesta todavía solo cuenta el largo. */
export function motivoDeBloqueo(descripcion: string, sugerida: EvidenciaSugerida | null): string | null {
  if (descripcionCorta(descripcion)) return "Describe la actividad: qué vas a hacer, dónde y cuánto (piezas, horas o entregable).";
  if (sugerida && !sugerida.suficiente && sugerida.faltan.length) return `Falta detalle en la descripción: ${sugerida.faltan.join(" ")}`;
  return null;
}
