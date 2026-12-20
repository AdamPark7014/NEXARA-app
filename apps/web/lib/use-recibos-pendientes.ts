"use client";

import { useEffect, useState } from "react";
import { misRecibos } from "@/lib/recibos-nomina";

/** Las pantallas de recibos avisan con este evento que algo cambió (firmaron, llegó uno): el contador se refresca. */
export const EVENTO_RECIBOS = "nx:recibos-cambio";

export function avisarCambioDeRecibos() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_RECIBOS));
}

const CADA_MS = 5 * 60_000;

/**
 * Cuántos recibos de nómina tiene la persona por firmar (`pendientes` de `GET me/recibos-nomina`), para el
 * contador del menú de su cuenta. Se lee al entrar, cada cinco minutos, al volver a la pestaña y cuando una
 * pantalla de recibos avisa. Si el API no contesta, el contador queda en cero: es un adorno, no estorba.
 */
export function useRecibosPendientes(token: string | null | undefined, activo = true): number {
  const [pendientes, setPendientes] = useState(0);

  useEffect(() => {
    if (!token || !activo) {
      setPendientes(0);
      return;
    }
    let vivo = true;
    const leer = async () => {
      if (document.hidden) return;
      try {
        const r = await misRecibos(token);
        if (vivo) setPendientes(Math.max(0, Number(r?.pendientes) || 0));
      } catch {
        /* sin dato: no se enseña contador */
      }
    };
    void leer();
    const id = window.setInterval(leer, CADA_MS);
    const alVolver = () => void leer();
    window.addEventListener(EVENTO_RECIBOS, alVolver);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vivo = false;
      window.clearInterval(id);
      window.removeEventListener(EVENTO_RECIBOS, alVolver);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [token, activo]);

  return pendientes;
}
