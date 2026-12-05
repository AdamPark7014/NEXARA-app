"use client";

import { useEffect, useState } from "react";
import { estadoAsistente } from "@/lib/asistente-ia-api";

/**
 * ¿A esta persona le toca ver «Asignar» en la barra superior? Lo dice la API (`ai/asistente/estado`): a quien no puede
 * usar el asistente le llega `{ disponible: false }` y el botón no aparece; a quien sí puede y hoy no hay IA le llega
 * una frase (`mensaje`) y el botón aparece para que el cajón se la diga. La regla vive allá, aquí no se repite.
 */
export function useAsignarDisponible(token: string | null | undefined, activo: boolean): boolean {
  const [disponible, setDisponible] = useState(false);
  useEffect(() => {
    if (!token || !activo) {
      setDisponible(false);
      return;
    }
    let vivo = true;
    estadoAsistente(token)
      .then((r) => {
        if (vivo) setDisponible(Boolean(r.disponible || (typeof r.mensaje === "string" && r.mensaje.trim())));
      })
      .catch(() => {
        if (vivo) setDisponible(false);
      });
    return () => {
      vivo = false;
    };
  }, [token, activo]);
  return disponible;
}
