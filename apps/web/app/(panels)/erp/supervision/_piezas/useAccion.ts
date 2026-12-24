"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "@/components/Toast";
import { formatApiError } from "@/lib/erp-api";

/**
 * Una acción a la vez: el doble toque no manda dos. Al terminar vuelve a leer la pantalla, también si falló, porque lo
 * más común es que alguien más ya lo hubiera hecho.
 */
export default function useAccion(recargar: () => Promise<void> | void) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const corriendo = useRef(false);

  const hacer = useCallback(
    async <T,>(clave: string, fn: () => Promise<T>, listo?: string | ((r: T) => string | null)): Promise<T | null> => {
      if (corriendo.current) return null;
      corriendo.current = true;
      setOcupado(clave);
      setError(null);
      try {
        const r = await fn();
        const texto = typeof listo === "function" ? listo(r) : listo;
        if (texto) toast.success(texto);
        await recargar();
        return r;
      } catch (e) {
        setError(formatApiError(e));
        await recargar();
        return null;
      } finally {
        corriendo.current = false;
        setOcupado(null);
      }
    },
    [recargar],
  );
  return { ocupado, error, setError, hacer };
}
