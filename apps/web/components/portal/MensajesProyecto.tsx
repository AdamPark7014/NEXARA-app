"use client";

import { useCallback, useMemo } from "react";
import SalaPortal, { type SalaPortalApi } from "@/components/servicios/SalaPortal";
import { buildApiUrl } from "@/lib/api-base";

/** Conversación del cliente con el equipo de un proyecto suyo (`client-portal/projects/:id/sala`). */
export default function MensajesProyecto({ token, proyecto }: { token: string; proyecto: { id: number; title: string } }) {
  const api = useMemo<SalaPortalApi>(() => {
    const ruta = `client-portal/projects/${proyecto.id}/sala`;
    const llamar = async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const res = await fetch(buildApiUrl(url), {
        ...init,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      const datos = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof datos?.message === "string" ? datos.message : "No se pudieron cargar los mensajes.");
      return datos as T;
    };
    return {
      ver: (desde) => llamar(`${ruta}${desde ? `?desde=${desde}` : ""}`),
      escribir: (_carril, texto) => llamar(ruta, { method: "POST", body: JSON.stringify({ texto }) }),
    };
  }, [token, proyecto.id]);
  const fallo = useCallback((e: unknown) => (e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sin conexión. Intenta de nuevo."), []);
  return <SalaPortal api={api} token={token} fallo={fallo} esSucursal={false} titulo={proyecto.title} nota="" compacta />;
}
