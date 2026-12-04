"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatApiError } from "@/lib/erp-api";
import { esSinPermiso } from "@/lib/inicio-api";

export type Carga<T> = {
  datos: T | null;
  /** Primera carga en curso: aquí va el esqueleto con la forma real. */
  cargando: boolean;
  /** Ya hay datos y se están refrescando (se dejan a la vista, sin parpadeo). */
  actualizando: boolean;
  /** El mensaje de la API en español; con datos viejos a la vista, es un aviso suave. */
  error: string | null;
  sinPermiso: boolean;
  recargar: () => Promise<void>;
};

type Opciones = {
  /** Refresco automático mientras la pestaña está a la vista. */
  cadaMs?: number;
  /** Sin esto (p. ej. sin sesión) no se pide nada. */
  activo?: boolean;
  /** Texto cuando la API no trae un mensaje propio. */
  fallo?: string;
};

/**
 * Un bloque, una carga: cada uno vive su estado (cargando · con datos · error · sin permiso) sin tumbar a los
 * demás. Una respuesta vieja nunca pisa a una nueva (cambio de periodo) y, al refrescar, los datos no se van.
 */
export function useCarga<T>(cargar: () => Promise<T>, claves: ReadonlyArray<unknown>, opciones: Opciones = {}): Carga<T> {
  const { cadaMs, activo = true, fallo = "No pudimos cargar esto. Intenta de nuevo." } = opciones;
  const [datos, setDatos] = useState<T | null>(null);
  const [cargando, setCargando] = useState(activo);
  const [actualizando, setActualizando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const secuencia = useRef(0);
  const cargarRef = useRef(cargar);
  cargarRef.current = cargar;
  const hayDatos = useRef(false);
  hayDatos.current = datos !== null;
  const vivo = useRef(true);

  const pedir = useCallback(async () => {
    const mia = ++secuencia.current;
    if (hayDatos.current) setActualizando(true);
    else setCargando(true);
    try {
      const r = await cargarRef.current();
      if (!vivo.current || mia !== secuencia.current) return;
      setDatos(r);
      setError(null);
      setSinPermiso(false);
    } catch (e) {
      if (!vivo.current || mia !== secuencia.current) return;
      if (esSinPermiso(e)) {
        setSinPermiso(true);
        setDatos(null);
        setError(null);
      } else {
        setError(formatApiError(e, fallo));
      }
    } finally {
      if (vivo.current && mia === secuencia.current) {
        setCargando(false);
        setActualizando(false);
      }
    }
  }, [fallo]);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  useEffect(() => {
    if (!activo) {
      setCargando(false);
      return;
    }
    void pedir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, pedir, ...claves]);

  useEffect(() => {
    if (!activo || !cadaMs) return;
    const t = window.setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") void pedir();
    }, cadaMs);
    return () => window.clearInterval(t);
  }, [activo, cadaMs, pedir]);

  return { datos, cargando, actualizando, error, sinPermiso, recargar: pedir };
}
