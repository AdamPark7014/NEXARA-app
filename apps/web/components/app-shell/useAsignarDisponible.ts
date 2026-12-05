"use client";

import { useEffect, useState } from "react";
import { estadoAsistente } from "@/lib/asistente-ia-api";

/**
 * ¿A esta persona le toca ver «Asignar» en la barra superior? Lo dice la API (`ai/asistente/estado`): a quien no puede
 * usar el asistente le llega `{ disponible: false }` y el botón no aparece; a quien sí puede y hoy no hay IA también le llega
 * `disponible: false` (con una frase en `mensaje` que la pizarra sí muestra): un botón que abre un cajón vacío no ayuda,
 * así que tampoco aparece y queda «Nueva actividad». La regla vive allá, aquí no se repite.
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
        if (vivo) setDisponible(r.disponible === true);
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
