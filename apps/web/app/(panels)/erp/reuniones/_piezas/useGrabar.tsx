"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useGrabacionActiva } from "@/components/reuniones/GrabacionProvider";
import { toast } from "@/components/Toast";
import { formatApiError } from "@/lib/erp-api";
import { createMeeting, suggestedTypeForToday, todayInput } from "@/lib/meetings-api";
import { abrirMicrofono } from "@/lib/use-grabadora";
import { usePermisoMicrofono } from "@/lib/use-permiso-microfono";
import PermisoMicrofono from "../PermisoMicrofono";

/** Qué se graba: una reunión que ya existe (o su grabación, donde se quedó) o una nueva con quienes están. */
export type QueGrabar = { reunion: { id: number; titulo: string; baseMs?: number; baseParte?: number } } | { presentes: number[] };

const horaAhora = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/**
 * Empezar a grabar. El micrófono se pide en el mismo toque (Safari lo exige); si falta el permiso, antes sale la
 * tarjeta que explica para qué es. La grabación vive en el layout de `/erp`: aquí solo arranca.
 */
export default function useGrabar(
  token: string,
  alEmpezar: (id: number) => void,
): { grabar: (q: QueGrabar) => Promise<void>; empezando: boolean; grabando: number | null; tarjeta: ReactNode } {
  const { sesion, comenzar, otraPestana } = useGrabacionActiva();
  const permiso = usePermisoMicrofono();
  const [empezando, setEmpezando] = useState(false);
  const [pendiente, setPendiente] = useState<QueGrabar | null>(null);

  const grabar = async (q: QueGrabar, desdeTarjeta = false) => {
    if (!token || empezando) return;
    if (sesion || otraPestana) {
      toast.error(
        otraPestana ? "Ya se está grabando una reunión en otra pestaña: concluye esa primero." : "Ya hay una reunión grabándose: concluye esa primero.",
      );
      return;
    }
    if (!desdeTarjeta && (permiso.estado === "prompt" || permiso.estado === "denied")) {
      setPendiente(q);
      return;
    }
    setEmpezando(true);
    const { stream, error } = await abrirMicrofono();
    if (!stream) {
      setEmpezando(false);
      if ((await permiso.reconsultar()) === "denied") setPendiente(q);
      else toast.error(error ?? "No se pudo abrir el micrófono.");
      return;
    }
    setPendiente(null);
    try {
      const r =
        "reunion" in q
          ? q.reunion
          : await createMeeting(token, { tipo: suggestedTypeForToday(), fecha: todayInput(), horaInicio: horaAhora(), asistentes: q.presentes });
      comenzar({
        meetingId: r.id,
        titulo: r.titulo,
        stream,
        baseMs: "baseMs" in r ? r.baseMs : undefined,
        baseParte: "baseParte" in r ? r.baseParte : undefined,
      });
      alEmpezar(r.id);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      toast.error(formatApiError(e, "No se pudo empezar la reunión."));
    } finally {
      setEmpezando(false);
    }
  };

  // Se permitió desde el candado del navegador mientras la tarjeta seguía abierta: ya no hay nada que explicar.
  useEffect(() => {
    if (permiso.estado === "granted") setPendiente(null);
  }, [permiso.estado]);

  const tarjeta =
    pendiente && (permiso.estado === "prompt" || permiso.estado === "denied") ? (
      <PermisoMicrofono
        estado={permiso.estado}
        onPermitir={() => grabar(pendiente, true)}
        onReconsultar={async () => {
          if ((await permiso.reconsultar()) === "granted") await grabar(pendiente, true);
          else toast.error("El navegador sigue bloqueando el micrófono. Revisa el candado junto a la dirección y recarga.");
        }}
        onCerrar={() => setPendiente(null)}
      />
    ) : null;

  return { grabar: (q) => grabar(q), empezando, grabando: sesion?.meetingId ?? null, tarjeta };
}
