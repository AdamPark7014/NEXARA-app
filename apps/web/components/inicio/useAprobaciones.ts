"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatApiError } from "@/lib/erp-api";
import { aprobarEspera } from "@/lib/inicio-api";
import { importeTexto, totalDeEsperas, pesos, type Espera } from "@/lib/inicio-reglas";
import type { Carga } from "./useCarga";

/** Lo que se aprobó y aún se puede deshacer: nada ha salido al servidor hasta que pasen los 5 s. */
export type Pendiente = { id: number; esperas: Espera[]; mensaje: string; detalle: string | null };

/**
 * Aprobar lo rutinario desde el Inicio, con 5 s para deshacer (como Android: `Deshacer.ofrecerLocal`).
 *
 * El «deshacer» del servidor (`POST /deshacer`) solo conoce actividades y viáticos, no firmas de flujo; por eso la
 * firma NO sale hasta que vence el plazo: «Deshacer» solo la regresa a la lista. Si llega otra aprobación, la
 * anterior se confirma en ese momento; si la persona se va de la pantalla, también.
 * Si el servidor rechaza (no es su firma, ya la decidió otro…), la fila vuelve con el mensaje de la API.
 */
export function useAprobaciones(carga: Carga<Espera[]>, token: string | null) {
  const [ocultas, setOcultas] = useState<ReadonlySet<string>>(new Set());
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendienteRef = useRef<Pendiente | null>(null);
  const vivo = useRef(true);
  const recargarRef = useRef(carga.recargar);
  recargarRef.current = carga.recargar;
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const visibles = useMemo(() => (carga.datos ? carga.datos.filter((e) => !ocultas.has(e.clave)) : null), [carga.datos, ocultas]);

  const soltar = useCallback((claves: string[]) => {
    setOcultas((prev) => {
      const n = new Set(prev);
      claves.forEach((c) => n.delete(c));
      return n;
    });
  }, []);

  /** Manda las firmas una por una (nunca en paralelo: una cadena de flujo avanza paso a paso). */
  const confirmar = useCallback(
    async (p: Pendiente) => {
      const t = tokenRef.current;
      if (!t) return;
      const fallos: string[] = [];
      for (const e of p.esperas) {
        if (e.aprobacionId == null) continue;
        try {
          await aprobarEspera(t, e.aprobacionId);
        } catch (err) {
          fallos.push(`${e.titulo}: ${formatApiError(err, "No se pudo aprobar.")}`);
        }
      }
      if (!vivo.current) return;
      if (fallos.length > 0) {
        setError(fallos.length === 1 ? `No se pudo aprobar ${fallos[0]}` : `No se pudieron aprobar ${fallos.length} de ${p.esperas.length}. ${fallos[0]}`);
      }
      await recargarRef.current();
      if (vivo.current) soltar(p.esperas.map((e) => e.clave));
    },
    [soltar],
  );

  const aprobar = useCallback(
    (lista: Espera[]) => {
      if (lista.length === 0) return;
      const previo = pendienteRef.current;
      if (previo) void confirmar(previo);
      const total = totalDeEsperas(lista);
      const una = lista[0]!;
      const p: Pendiente = {
        id: Date.now() + Math.random(),
        esperas: lista,
        mensaje: lista.length === 1 ? `Aprobaste ${una.titulo}` : `Aprobaste ${lista.length} rutinarias`,
        detalle: total != null ? pesos(total) : una.importe != null ? importeTexto(una.importe, una.moneda) : null,
      };
      pendienteRef.current = p;
      setPendiente(p);
      setError(null);
      setOcultas((prev) => {
        const n = new Set(prev);
        lista.forEach((e) => n.add(e.clave));
        return n;
      });
    },
    [confirmar],
  );

  const deshacer = useCallback(() => {
    const p = pendienteRef.current;
    if (!p) return;
    pendienteRef.current = null;
    setPendiente(null);
    soltar(p.esperas.map((e) => e.clave));
  }, [soltar]);

  const vencer = useCallback(() => {
    const p = pendienteRef.current;
    if (!p) return;
    pendienteRef.current = null;
    setPendiente(null);
    void confirmar(p);
  }, [confirmar]);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      // Se fue de la pantalla con una aprobación sin deshacer: se manda ya, no se pierde.
      const p = pendienteRef.current;
      const t = tokenRef.current;
      if (p && t) {
        pendienteRef.current = null;
        void (async () => {
          for (const e of p.esperas) {
            if (e.aprobacionId != null) await aprobarEspera(t, e.aprobacionId).catch(() => undefined);
          }
        })();
      }
    };
  }, []);

  return { visibles, pendiente, error, cerrarError: () => setError(null), aprobar, deshacer, vencer };
}
