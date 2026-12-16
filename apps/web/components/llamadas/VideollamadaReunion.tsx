"use client";

/**
 * Reuniones › una reunión: volverla videollamada (a la hora les suena a todos los convocados en la app) y el
 * link para los de fuera, que vale solo ese día. Entrar a la videollamada desde aquí en cualquier momento.
 */
import { useState } from "react";
import { Button } from "@/components/base";
import { llamadasApi } from "@/lib/llamadas-api";
import { useLlamadas } from "./LlamadasProvider";

export default function VideollamadaReunion({
  token,
  meetingId,
  activa,
  salaCodigo,
  puedeCambiar,
  cancelada,
  onCambio,
}: {
  token: string;
  meetingId: number;
  activa: boolean;
  salaCodigo: string | null;
  puedeCambiar: boolean;
  cancelada: boolean;
  onCambio: (v: { videollamada: boolean; salaCodigo: string | null }) => void;
}) {
  const llamadas = useLlamadas();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  if (!llamadas?.modulo?.activo || cancelada) return null;

  const link = salaCodigo ? `https://nexara.com.mx/sala/${salaCodigo}` : null;

  const cambiar = async (v: boolean) => {
    setGuardando(true);
    setError(null);
    try {
      const r = await llamadasApi.videollamadaReunion(token, meetingId, v);
      onCambio({ videollamada: r.videollamada, salaCodigo: r.salaCodigo });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cambiar.");
    } finally {
      setGuardando(false);
    }
  };

  const copiar = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      setError("No se pudo copiar: selecciona el link y cópialo a mano.");
    }
  };

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ui-fg-3)", textTransform: "uppercase", letterSpacing: ".06em" }}>Videollamada</span>
      {puedeCambiar ? (
        <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, minHeight: 44 }}>
          <input type="checkbox" checked={activa} disabled={guardando} onChange={(e) => void cambiar(e.target.checked)} />
          A la hora, que les suene a todos en la app
        </label>
      ) : null}
      {activa ? (
        <>
          {link ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <code style={{ fontSize: 13, padding: "6px 10px", borderRadius: 8, background: "var(--ui-bg-2, rgba(0,0,0,.05))", userSelect: "all" }}>{link}</code>
              <Button size="sm" variant="secondary" onClick={() => void copiar()}>
                {copiado ? "Copiado" : "Copiar link para invitados"}
              </Button>
            </div>
          ) : null}
          <div>
            <Button size="sm" variant="primary" disabled={llamadas.enLlamada} onClick={() => void llamadas.entrarReunion(meetingId)}>
              Entrar a la videollamada
            </Button>
          </div>
          <span style={{ fontSize: 12.5, color: "var(--ui-fg-3)" }}>El link vale solo el día de la reunión; los de fuera esperan a que alguien de dentro los deje pasar.</span>
        </>
      ) : null}
      {error ? <span style={{ fontSize: 13, color: "var(--ui-danger, #c0392b)" }}>{error}</span> : null}
    </div>
  );
}
