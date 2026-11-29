/**
 * ¿La API le deja ver el historial de este registro a quien tiene la pantalla abierta?
 *
 * Lo decide la API (`GET expediente/:tipo/:id`), no una copia de su regla en la web: hay roles que abren la
 * ficha de un registro y a los que el historial les dice que no (clientes), y viáticos y gastos son hoy lista
 * roja (solo administradores). Con la pregunta hecha, a quien no puede verlo no se le enseña nada: ni la
 * pestaña ni un «no puedes verlo».
 *
 * Se pregunta con UNA entrada (`limite=1`): lo mínimo para que la API conteste que sí o que no.
 *
 * Qué cuenta como «no»: la API contesta que no hay permiso (403), que no existe o no es visible (404) o que ese
 * tipo no tiene historial (400). Cualquier otro fallo (sin red, servidor caído, sesión vencida) no dice nada
 * del permiso: se deja pasar y el historial, ya abierto, muestra el aviso y deja reintentar.
 */
import { useEffect, useRef, useState } from "react";
import { ErrorExpediente, obtenerHistorial, type MotivoError, type TipoExpediente } from "@/lib/expediente-api";

/** Lo que contesta la API cuando NO deja ver el historial. */
const MOTIVOS_SIN_HISTORIAL: ReadonlyArray<MotivoError> = ["sin-permiso", "no-existe", "sin-historial"];

/** ¿Este fallo es la API diciendo que ese historial no es para esta persona? */
export function esFalloDeSinHistorial(e: unknown): boolean {
  return e instanceof ErrorExpediente && MOTIVOS_SIN_HISTORIAL.includes(e.motivo);
}

function esAborto(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { name?: unknown }).name === "AbortError";
}

/**
 * Le pregunta a la API una sola vez. `true` si se puede ver (o si no se pudo saber), `false` si la API dijo que no.
 * Si se cancela con `signal`, rechaza con el aborto: quien llama decide qué hacer con una pregunta cancelada.
 */
export async function preguntarHistorialPermitido(
  token: string | null | undefined,
  tipo: TipoExpediente,
  registroId: number,
  signal?: AbortSignal,
): Promise<boolean> {
  try {
    await obtenerHistorial(token, tipo, registroId, { limite: 1, signal });
    return true;
  } catch (e) {
    if (signal?.aborted || esAborto(e)) throw e;
    return !esFalloDeSinHistorial(e);
  }
}

function idValido(registroId: number | null | undefined): registroId is number {
  return typeof registroId === "number" && Number.isInteger(registroId) && registroId > 0;
}

/**
 * La pregunta de arriba, lista para una pantalla.
 *
 * - `null`: todavía no se sabe (se está preguntando), no hay sesión o no hay registro a quien preguntarle.
 * - `true` / `false`: la respuesta para ESTE registro.
 *
 * Solo se vuelve a preguntar si cambia el registro (o el tipo) o si se pierde y se recupera la sesión. Que el
 * token se renueve con la misma sesión no cuenta: la persona es la misma y el registro también, así que la
 * respuesta no se borra ni se pregunta otra vez (antes la pestaña desaparecía y reaparecía en cada renovación).
 * Una respuesta que llega tarde de un registro anterior nunca se aplica al actual.
 */
export function useHistorialPermitido(
  token: string | null | undefined,
  tipo: TipoExpediente,
  registroId: number | null | undefined,
): boolean | null {
  const id = idValido(registroId) ? registroId : null;
  const clave = id === null ? null : `${tipo}:${id}`;
  const haySesion = Boolean(token);

  // El token vigente se lee al preguntar; no es parte de lo que dispara la pregunta.
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const [respuesta, setRespuesta] = useState<{ clave: string; permitido: boolean } | null>(null);

  useEffect(() => {
    if (clave === null || id === null || !haySesion) {
      setRespuesta(null);
      return;
    }
    const control = new AbortController();
    preguntarHistorialPermitido(tokenRef.current, tipo, id, control.signal).then(
      (permitido) => {
        if (!control.signal.aborted) setRespuesta({ clave, permitido });
      },
      () => {
        /* cancelada: ya no hace falta la respuesta */
      },
    );
    return () => control.abort();
  }, [clave, id, tipo, haySesion]);

  return clave !== null && haySesion && respuesta?.clave === clave ? respuesta.permitido : null;
}
