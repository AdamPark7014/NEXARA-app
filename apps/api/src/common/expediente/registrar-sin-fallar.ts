/**
 * Anotar un cambio en el expediente sin poder tumbar la edición que lo causó.
 *
 * `ExpedienteService.registrar` ya nunca lanza. Esto es el segundo cinturón para quien lo llama: si el servicio
 * viniera de un doble de prueba, o algún día cambiara, ni un error síncrono ni una promesa rechazada (que Node
 * contaría como «rechazo sin manejar») salen de aquí. El expediente es un testigo, no un requisito.
 *
 * No espera: la edición responde sin esperar a que el historial termine de guardarse. Hay que llamarlo en el mismo
 * tramo síncrono que la edición (antes de cualquier `await` nuevo) para que el origen web/app se lea de la petición.
 */
import type { RegistroDeCambio } from './expediente.service.js';

/** Lo único que se necesita del servicio del expediente. */
export type TestigoDeExpediente = { registrar(cambio: RegistroDeCambio): unknown };

export function registrarSinFallar(expediente: TestigoDeExpediente | null | undefined, cambio: RegistroDeCambio): void {
  if (!expediente) return;
  try {
    const resultado = expediente.registrar(cambio) as PromiseLike<unknown> | undefined;
    if (resultado && typeof resultado.then === 'function') resultado.then(undefined, () => undefined);
  } catch {
    // Un fallo del historial jamás se nota en la edición.
  }
}
