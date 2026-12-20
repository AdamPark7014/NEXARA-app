/**
 * «Sistema» de la actividad (Adam, 20-12-2026): de qué sistema es el trabajo (cámaras, control de acceso…) o, si no está
 * en la lista, «Otro: <texto>». La lista oficial viene de la API (`GET activities/tipos` → `sistemas`); esta es la de
 * respaldo si la API todavía no la manda. Las reglas viven en la API (`sistemas-actividad.ts`): aquí solo se arma el valor.
 */

export const SISTEMAS_RESPALDO = [
  "Cámaras (CCTV)",
  "Control de acceso",
  "Red y cableado",
  "Alarma e intrusión",
  "Detección de incendio",
  "Videoportero e interfon",
  "Audio y voceo",
  "Energía y UPS",
] as const;

export const SISTEMA_OTRO_PREFIJO = "Otro: ";
export const SISTEMA_OTRO_ETIQUETA = "Otro…";
export const SISTEMA_OTRO_MIN = 3;
export const SISTEMA_OTRO_MAX = 60;
/** Lo que vale la opción «Otro…» de la lista mientras se escribe cuál. */
export const SISTEMA_OTRO_OPCION = "__otro__";

const plano = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** ¿El valor es «Otro», «Otro…» u «Otro: algo»? */
export function esOtroSistema(valor?: string | null): boolean {
  const n = plano(valor ?? "");
  return n.replace(/[….]+$/, "").trim() === "otro" || n.startsWith("otro:");
}

/** El texto escrito sin el «Otro:»; vacío si solo dice Otro. */
export function nombreOtroSistema(valor?: string | null): string {
  const t = String(valor ?? "").trim();
  const m = /^otro\s*:\s*(.*)$/i.exec(t);
  return m ? m[1].replace(/\s+/g, " ").trim() : "";
}

/** El valor que queda al escribir el nombre de un sistema «Otro». */
export function sistemaDeOtro(texto: string): string {
  return `${SISTEMA_OTRO_PREFIJO}${texto}`;
}

/** Lo que muestra la lista: el sistema de la lista, la opción «Otro…» o vacío. */
export function opcionDeSistema(valor: string, lista: readonly string[]): string {
  if (!valor) return "";
  if (lista.includes(valor)) return valor;
  return SISTEMA_OTRO_OPCION;
}

/** Mensaje si el «Otro» no se puede guardar; `null` si todo bien (o si no hay sistema). */
export function validarSistema(valor: string | null | undefined): string | null {
  if (!valor || !esOtroSistema(valor)) return null;
  const nombre = nombreOtroSistema(valor);
  if (nombre.length < SISTEMA_OTRO_MIN) return `Escribe qué sistema es (al menos ${SISTEMA_OTRO_MIN} caracteres)`;
  if (nombre.length > SISTEMA_OTRO_MAX) return `Máximo ${SISTEMA_OTRO_MAX} caracteres`;
  return null;
}

/** El valor que va a la API: limpio; vacío = ninguno. */
export function sistemaParaGuardar(valor: string | null | undefined): string | undefined {
  const t = String(valor ?? "").trim();
  if (!t) return undefined;
  return esOtroSistema(t) ? sistemaDeOtro(nombreOtroSistema(t)) : t;
}

/** Para mostrarlo en una ficha o lista: «Cercas eléctricas» en vez de «Otro: Cercas eléctricas». */
export function sistemaVisible(valor: string | null | undefined): string {
  const t = String(valor ?? "").trim();
  if (!t) return "";
  return esOtroSistema(t) ? nombreOtroSistema(t) || "Otro" : t;
}
