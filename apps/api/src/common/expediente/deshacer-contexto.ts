/**
 * «Estoy deshaciendo una entrada del Historial»: el hilo que une el deshacer con la entrada nueva que deja el servicio
 * de cada tipo.
 *
 * Deshacer un cambio desde el Historial pasa por el MISMO camino de edición que usa la pantalla (el servicio de la
 * actividad, del proyecto o del vehículo). Ese servicio, igual que siempre, anota su propio cambio en el expediente con
 * `ExpedienteService.registrar` (antes → después, quién lo hizo). Para que esa anotación diga además «esto deshace la
 * entrada N» sin duplicar entradas ni tocar los servicios de otros módulos, quien deshace corre la edición dentro de
 * este contexto (`AsyncLocalStorage`), y `registrar` lo lee ANTES de su primer `await`:
 *
 *   - si el cambio que anota es del mismo registro (tipo e id), le pone `revierteId` y la nota del motivo;
 *   - y le avisa a quien deshace cuál fue la entrada nueva (o que no se guardó nada), para contestarle con ella.
 *
 * Sin contexto (todo lo demás: ediciones normales, crons, reglas) `registrar` se porta exactamente como siempre.
 *
 * El `id` de la entrada que se deshace es el VISIBLE, el mismo que ve la gente en el Historial: el de `audit_logs` o el
 * de la tabla más `DESPLAZAMIENTO_ID_TABLA` (ver `expediente.ts`). `registrar` lo devuelve a la fila que toca según el
 * lado donde escribe.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { normalizarTipo } from '../registros/tipos-registro.js';

/** Lo que pasó cuando el servicio anotó su cambio. */
export type AnotacionDeDeshacer = {
  /** Cuántos campos quedaron registrados (0 = no se guardó nada: apagado, sin cambio seguido o la base falló). */
  n: number;
  /** El id VISIBLE de la entrada nueva, si se guardó. */
  entradaId: number | null;
};

export type ContextoDeshacer = {
  /** Clave canónica del tipo (`Activity`, `OperationalProject`, `VehicleAsset`…). */
  readonly tipo: string;
  readonly registroId: number;
  /** El id visible de la entrada que se deshace. */
  readonly revierteId: number;
  /** El motivo que escribió la persona (ya recortado), o `null`. Queda como la nota de la entrada nueva. */
  readonly motivo: string | null;
  /** La primera anotación del servicio sobre este registro. Se cumple cuando `registrar` la termina (o la falla). */
  readonly primera: Promise<AnotacionDeDeshacer>;
  /** Lo llama `registrar`: la primera anotación gana; las demás solo llevan el vínculo. */
  anotar(anotacion: Promise<AnotacionDeDeshacer>): void;
};

const almacen = new AsyncLocalStorage<ContextoDeshacer>();

export function crearContextoDeshacer(datos: {
  tipo: string;
  registroId: number;
  revierteId: number;
  motivo?: string | null;
}): ContextoDeshacer {
  let resolver!: (valor: Promise<AnotacionDeDeshacer>) => void;
  const primera = new Promise<AnotacionDeDeshacer>((alResolver) => {
    resolver = alResolver;
  });
  let ya = false;
  return {
    tipo: normalizarTipo(datos.tipo) ?? datos.tipo,
    registroId: datos.registroId,
    revierteId: datos.revierteId,
    motivo: datos.motivo?.trim() ? datos.motivo.trim().slice(0, 500) : null,
    primera,
    anotar(anotacion) {
      if (ya) return;
      ya = true;
      resolver(anotacion);
    },
  };
}

/** Corre `trabajo` (la edición por el camino de siempre) con el contexto puesto. */
export function correrDeshaciendo<T>(contexto: ContextoDeshacer, trabajo: () => Promise<T>): Promise<T> {
  return almacen.run(contexto, trabajo);
}

/**
 * El contexto vigente SOLO si lo que se va a anotar es del mismo registro. Una anotación de otro registro que se
 * dispare dentro de la misma edición (un evento, otro servicio) no se toca. Se llama antes del primer `await`.
 */
export function vinculoDeDeshacer(cambio: { tipo: unknown; registroId: number }): ContextoDeshacer | null {
  const contexto = almacen.getStore();
  if (!contexto) return null;
  if (normalizarTipo(cambio.tipo) !== contexto.tipo || cambio.registroId !== contexto.registroId) return null;
  return contexto;
}

/**
 * Espera la primera anotación hasta `ms`. `null` = no llegó a tiempo (el servicio anota sin esperar, a veces después de
 * contestar). El temporizador se suelta siempre.
 */
export async function esperarAnotacion(contexto: ContextoDeshacer, ms: number): Promise<AnotacionDeDeshacer | null> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      contexto.primera,
      new Promise<null>((alVencer) => {
        temporizador = setTimeout(() => alVencer(null), ms);
      }),
    ]);
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}
