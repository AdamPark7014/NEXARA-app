"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { mensajeError, serviciosApi, type PersonaDeServicio, type TicketDetalle } from "@/lib/servicios-api";

/**
 * Un ticket y lo que se le puede hacer, para su pantalla y para el panel al lado de la lista. Cada acción vuelve a
 * pedir el ticket: el estado, las visitas y los permisos los decide la API.
 */
export function useTicket(id: number, alCambiar?: () => void) {
  const { token, user } = useUser();
  const [ticket, setTicket] = useState<TicketDetalle | null>(null);
  const [personas, setPersonas] = useState<PersonaDeServicio[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const cargar = useCallback(
    async (sigue: () => boolean = () => true) => {
      if (!token || !Number.isFinite(id)) return;
      try {
        const d = await serviciosApi.ticket(token, id);
        if (!sigue()) return;
        setTicket(d);
        setError(null);
      } catch (e) {
        if (sigue()) setError(mensajeError(e, "No se pudo abrir el ticket"));
      }
    },
    [token, id],
  );

  useEffect(() => {
    let vivo = true;
    void cargar(() => vivo);
    return () => {
      vivo = false;
    };
  }, [cargar]);

  const gestiona = Boolean(ticket?.puedeGestionar);
  useEffect(() => {
    if (!token || !gestiona) return;
    let vivo = true;
    serviciosApi
      .personas(token)
      .then((p) => vivo && setPersonas(p.filter((x) => x.atiende !== false)))
      .catch((e) => vivo && setError(mensajeError(e, "No se pudo cargar a quién asignarlo")));
    return () => {
      vivo = false;
    };
  }, [token, gestiona]);

  /** `true` si salió bien. */
  const hacer = useCallback(
    async (clave: string, fn: (token: string) => Promise<unknown>, listo: string): Promise<boolean> => {
      if (!token) return false;
      setOcupado(clave);
      setError(null);
      try {
        await fn(token);
        toast.success(listo);
        await cargar();
        alCambiar?.();
        return true;
      } catch (e) {
        setError(mensajeError(e, "No se pudo completar"));
        return false;
      } finally {
        setOcupado(null);
      }
    },
    [token, cargar, alCambiar],
  );

  return { ticket, personas, error, setError, ocupado, hacer, cargar, soyYo: Boolean(ticket?.atiende && ticket.atiende.id === user?.id) };
}

export type ControlDeTicket = ReturnType<typeof useTicket>;
