/**
 * Quién puede subir audio para la minuta de una llamada.
 *
 * Quien graba corta su última parte al colgar, así que esa parte llega cuando el servidor ya lo tiene fuera (y, si era
 * el último, con la llamada terminada). Sin esta espera se perdía el último minuto, y una llamada corta se quedaba sin
 * minuta. Pasada la espera ya no entra nada: la minuta se está escribiendo.
 */
export const ESPERA_ULTIMA_PARTE_MS = 20_000;

type FechaLlamada = Date | null;

export function aceptaParteDeAudio(
  llamada: { estado: string; contestadaAt: FechaLlamada; terminadaAt: FechaLlamada },
  yo: { estado: string; entroAt: FechaLlamada; salioAt: FechaLlamada },
  ahora: number,
): boolean {
  if (!llamada.contestadaAt || !yo.entroAt) return false;
  const reciente = (cuando: FechaLlamada) => !!cuando && ahora - cuando.getTime() <= ESPERA_ULTIMA_PARTE_MS;
  const llamadaAbierta = llamada.estado === 'EN_CURSO' || (llamada.estado === 'TERMINADA' && reciente(llamada.terminadaAt));
  const estuvoAhora = yo.estado === 'DENTRO' || (yo.estado === 'SALIO' && reciente(yo.salioAt));
  return llamadaAbierta && estuvoAhora;
}
