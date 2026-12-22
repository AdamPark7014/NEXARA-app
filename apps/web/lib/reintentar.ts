/**
 * Pregunta algo que la pantalla necesita para mostrarse y, si falla la conexión, lo vuelve a intentar: un corte de un
 * segundo al abrir ya no deja a la persona sin el botón hasta recargar. Espera cada vez más y, además, vuelve a preguntar
 * en cuanto regresa la señal o la pestaña. Un «no» del servidor (sesión o permiso) no se repite.
 */
export const ESPERAS_REINTENTO_MS = [2_000, 8_000, 30_000];

/** `pedir` lanza `Error("HTTP 403")` o con el cuerpo de Nest (`"statusCode":403`). */
export function esNegativa(error: unknown): boolean {
  const texto = error instanceof Error ? error.message : String(error ?? "");
  return /^HTTP 40[134]$/.test(texto) || /"statusCode"\s*:\s*40[134]\b/.test(texto);
}

/** Devuelve cómo dejar de intentar (al desmontar). `alFallar` se llama una sola vez, con el primer fallo. */
export function conReintentos<T>(pedir: () => Promise<T>, alLlegar: (valor: T) => void, alFallar?: () => void): () => void {
  let vivo = true;
  let enCurso = false;
  let intento = 0;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const quitar = () => {
    clearTimeout(reloj);
    window.removeEventListener("online", otraVez);
    document.removeEventListener("visibilitychange", otraVez);
  };
  const intentar = () => {
    if (!vivo || enCurso) return;
    enCurso = true;
    clearTimeout(reloj);
    pedir().then(
      (valor) => {
        enCurso = false;
        if (!vivo) return;
        quitar();
        alLlegar(valor);
      },
      (error) => {
        enCurso = false;
        if (!vivo) return;
        if (intento === 0) alFallar?.();
        if (esNegativa(error)) return quitar();
        const espera = ESPERAS_REINTENTO_MS[intento];
        intento += 1;
        if (espera != null) reloj = setTimeout(intentar, espera);
      },
    );
  };
  function otraVez() {
    if (document.visibilityState !== "hidden" && intento > 0) intentar();
  }
  window.addEventListener("online", otraVez);
  document.addEventListener("visibilitychange", otraVez);
  intentar();
  return () => {
    vivo = false;
    quitar();
  };
}
