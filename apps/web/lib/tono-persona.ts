/**
 * Tono propio de cada persona para sus iniciales cuando no hay foto.
 * El mismo nombre da siempre el mismo tono en toda la web (menú, tablas,
 * chat): así se reconoce a alguien de un vistazo aunque no haya subido foto.
 * Sin rojos ni ámbar puros, para no confundirse con alertas.
 */
const TONOS = [168, 192, 212, 232, 262, 288, 316, 24, 142, 46] as const;

export function tonoPersona(nombre: string | null | undefined): number {
  const clave = (nombre ?? "").trim().toLowerCase();
  if (!clave) return TONOS[0];
  let h = 0;
  for (let i = 0; i < clave.length; i += 1) {
    h = (h * 31 + clave.charCodeAt(i)) >>> 0;
  }
  return TONOS[h % TONOS.length];
}
