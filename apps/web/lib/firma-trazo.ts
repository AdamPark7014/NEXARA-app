/**
 * Firma de conformidad en pantalla (recibos de nómina, 20-12-2026): la parte que no necesita canvas.
 *
 * El lienzo guarda siempre 1200 × 480 px (5:2) sin importar cuánto mida en pantalla, así que la imagen que
 * llega al API cumple el mínimo de 600 × 200 en cualquier teléfono o monitor, y en el teléfono el recuadro
 * queda lo bastante alto para firmar con el dedo. Aquí viven las cuentas del trazo (qué punto del lienzo es
 * un toque, cuánto trazo basta, qué se le dice a la persona) para probarlas sin navegador;
 * `components/recibos/LienzoFirma.tsx` solo pinta.
 */

export const FIRMA_ANCHO = 1200;
export const FIRMA_ALTO = 480;
/** Grosor del trazo en píxeles del lienzo (≈ 3 px en pantalla de escritorio): firma oscura y legible. */
export const FIRMA_GROSOR = 7;
export const FIRMA_COLOR = "#0f172a";
/** El API rechaza PNG de menos de 600 bytes («lienzo vacío») o de más de 1 MB. */
export const FIRMA_MIN_BYTES = 600;
export const FIRMA_MAX_BYTES = 1024 * 1024;
/** Trazo mínimo para que cuente como firma: un toque suelto o una raya diminuta no firman. */
export const FIRMA_MIN_LARGO = 160;

export type Punto = { x: number; y: number };
export type Caja = { left: number; top: number; width: number; height: number };

/** Del punto de la pantalla (`clientX/clientY`) al punto del lienzo de 1200 × 400, dentro de sus bordes. */
export function puntoEnLienzo(clientX: number, clientY: number, caja: Caja): Punto {
  const ancho = caja.width > 0 ? caja.width : FIRMA_ANCHO;
  const alto = caja.height > 0 ? caja.height : FIRMA_ALTO;
  const x = ((clientX - caja.left) / ancho) * FIRMA_ANCHO;
  const y = ((clientY - caja.top) / alto) * FIRMA_ALTO;
  return { x: Math.min(FIRMA_ANCHO, Math.max(0, x)), y: Math.min(FIRMA_ALTO, Math.max(0, y)) };
}

/** Largo de un trazo (suma de los tramos entre sus puntos). */
export function largoDeTrazo(puntos: ReadonlyArray<Punto>): number {
  let total = 0;
  for (let i = 1; i < puntos.length; i += 1) {
    total += Math.hypot(puntos[i]!.x - puntos[i - 1]!.x, puntos[i]!.y - puntos[i - 1]!.y);
  }
  return total;
}

/** ¿Lo dibujado alcanza como firma? Cuenta el largo de todos los trazos juntos. */
export function firmaSuficiente(trazos: ReadonlyArray<ReadonlyArray<Punto>>): boolean {
  return trazos.reduce((suma, t) => suma + largoDeTrazo(t), 0) >= FIRMA_MIN_LARGO;
}

/**
 * Lo que falta para poder firmar, en palabras de la persona; `null` si ya se puede mandar.
 * El orden es el de la pantalla: primero la casilla, luego el trazo.
 */
export function faltaParaFirmar(p: { acepto: boolean; trazos: ReadonlyArray<ReadonlyArray<Punto>> }): string | null {
  if (!p.acepto) return "Marca «Recibí el pago y estoy de acuerdo» para poder firmar.";
  if (!p.trazos.length || !firmaSuficiente(p.trazos)) return "Traza tu firma en el recuadro, con el dedo o el mouse.";
  return null;
}

/** El PNG ya exportado: el mismo filtro del API, para avisar antes de mandar. */
export function errorDeArchivoDeFirma(bytes: number): string | null {
  if (bytes < FIRMA_MIN_BYTES) return "Tu firma quedó muy corta. Bórrala y trázala de nuevo, un poco más grande.";
  if (bytes > FIRMA_MAX_BYTES) return "La firma pesa más de 1 MB. Bórrala y trázala de nuevo.";
  return null;
}
