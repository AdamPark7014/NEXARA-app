"use client";

import { useEffect, useState } from "react";
import { estadoAsistente } from "@/lib/asistente-ia-api";
import { conReintentos } from "@/lib/reintentar";

/** `equipo`: reparte a su gente. `propio`: solo se autoasigna (no tiene gente a cargo). `null`: no le toca o no hay IA. */
export type AlcanceAsignar = "equipo" | "propio" | null;

/**
 * ¿A esta persona le toca ver «Asignar» en la barra superior, y para qué? Lo dice la API (`ai/asistente/estado`): a quien no
 * puede usar el asistente le llega `{ disponible: false }` y el botón no aparece; a quien sí puede y hoy no hay IA también le
 * llega `disponible: false` (con una frase en `mensaje` que la pizarra sí muestra): un botón que abre un cajón vacío no
 * ayuda, así que tampoco aparece y queda «Nueva actividad». Quien no tiene gente a cargo recibe `paraMi` y lo usa para
 * autoasignarse (fila 3.17). La regla vive allá, aquí no se repite. Si la conexión falla se vuelve a preguntar
 * (`conReintentos`): antes el botón no salía hasta recargar.
 */
export function useAlcanceAsignar(token: string | null | undefined, activo: boolean): AlcanceAsignar {
  const [alcance, setAlcance] = useState<AlcanceAsignar>(null);
  useEffect(() => {
    if (!token || !activo) {
      setAlcance(null);
      return;
    }
    // Otra sesión no hereda el botón de la anterior mientras contesta la API.
    setAlcance(null);
    return conReintentos(
      () => estadoAsistente(token),
      (r) => setAlcance(r.disponible === true ? "equipo" : r.paraMi === true ? "propio" : null),
    );
  }, [token, activo]);
  return alcance;
}
