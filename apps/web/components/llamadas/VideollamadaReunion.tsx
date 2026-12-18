"use client";

/**
 * Reuniones › una reunión: volverla videollamada (a la hora les suena a todos los convocados en la app) y el
 * link para los de fuera, que vale solo ese día. Entrar a la videollamada desde aquí en cualquier momento.
 * «Invitar cliente» (18-12-2026): a la reunión puede ir cualquiera, pero a un cliente solo lo invita dirección, quien
 * lleva su cuenta o quien ya lo atiende en su sala; le llega a su portal y a su correo.
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/base";
import { avisoDeInvitacion, comoLlegaInvitacion, llamadasApi, type ClienteInvitable } from "@/lib/llamadas-api";
import { useLlamadas } from "./LlamadasProvider";

export default function VideollamadaReunion({
  token,
  meetingId,
  activa,
  salaCodigo,
  puedeCambiar,
  cancelada,
  onCambio,
  onInvitado,
}: {
  token: string;
  meetingId: number;
  activa: boolean;
  salaCodigo: string | null;
  puedeCambiar: boolean;
  cancelada: boolean;
  onCambio: (v: { videollamada: boolean; salaCodigo: string | null }) => void;
  /** Al invitar a un cliente se recarga la reunión (su lista de invitados de fuera). */
  onInvitado?: () => void;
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
          <input
            type="checkbox"
            checked={activa}
            disabled={guardando}
            onChange={(e) => void cambiar(e.target.checked)}
            style={{ width: 20, height: 20, minHeight: 0, flex: "none", margin: 0, padding: 0, accentColor: "#17806a" }}
          />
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
      <InvitarClienteReunion
        token={token}
        meetingId={meetingId}
        onInvitado={(codigo) => {
          onCambio({ videollamada: true, salaCodigo: codigo });
          onInvitado?.();
        }}
      />
      {error ? <span style={{ fontSize: 13, color: "var(--ui-danger, #c0392b)" }}>{error}</span> : null}
    </div>
  );
}

/** Solo aparece si quien mira puede invitar a algún cliente. Al invitar, la reunión se vuelve videollamada. */
function InvitarClienteReunion({ token, meetingId, onInvitado }: { token: string; meetingId: number; onInvitado: (codigo: string) => void }) {
  const [clientes, setClientes] = useState<ClienteInvitable[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const [elegido, setElegido] = useState<ClienteInvitable | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void llamadasApi
      .clientesInvitables(token)
      .then((l) => vivo && setClientes(l))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [token]);
  if (!clientes.length) return null;

  const sinAcentos = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const filtro = sinAcentos(q.trim());
  const lista = clientes.filter((c) => !filtro || sinAcentos(`${c.nombre} ${c.contacto ?? ""}`).includes(filtro)).slice(0, 30);

  const invitar = async () => {
    if (!elegido) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await llamadasApi.invitarClienteAReunion(token, meetingId, elegido.clienteId);
      setAviso(avisoDeInvitacion(r));
      setElegido(null);
      setAbierto(false);
      onInvitado(r.codigo);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo invitar.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 8, marginTop: 4 }}>
      {!abierto ? (
        <div>
          <Button size="sm" variant="secondary" onClick={() => (setAbierto(true), setAviso(null))}>
            Invitar cliente
          </Button>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8, padding: 12, borderRadius: 14, border: "1px solid var(--ui-border)", background: "var(--ui-surface)" }}>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar cliente"
            aria-label="Buscar cliente"
            autoFocus
            style={{ minHeight: 44, padding: "0 12px", borderRadius: 10, border: "1px solid var(--ui-border)", background: "var(--ui-bg)", color: "var(--ui-fg)", font: "inherit" }}
          />
          <div role="listbox" aria-label="Clientes que puedes invitar" style={{ display: "grid", gap: 2, maxHeight: 240, overflowY: "auto" }}>
            {lista.length ? (
              lista.map((c) => (
                <button
                  key={c.clienteId}
                  type="button"
                  role="option"
                  aria-selected={elegido?.clienteId === c.clienteId}
                  onClick={() => setElegido(c)}
                  style={{
                    display: "grid",
                    gap: 2,
                    textAlign: "left",
                    minHeight: 48,
                    padding: "8px 10px",
                    borderRadius: 10,
                    border: 0,
                    cursor: "pointer",
                    font: "inherit",
                    color: "var(--ui-fg)",
                    background: elegido?.clienteId === c.clienteId ? "var(--ui-hover)" : "transparent",
                    outline: elegido?.clienteId === c.clienteId ? "2px solid var(--ui-brand)" : "none",
                  }}
                >
                  <b style={{ fontWeight: 600 }}>{c.nombre}</b>
                  <small style={{ color: "var(--ui-fg-3)" }}>{[c.contacto, comoLlegaInvitacion(c)].filter(Boolean).join(" · ")}</small>
                </button>
              ))
            ) : (
              <span style={{ fontSize: 13, color: "var(--ui-fg-3)", padding: 8 }}>Ningún cliente tuyo con ese nombre.</span>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button size="sm" variant="primary" disabled={!elegido || enviando} onClick={() => void invitar()}>
              {enviando ? "Invitando…" : elegido ? `Invitar a ${elegido.nombre}` : "Elige al cliente"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => (setAbierto(false), setElegido(null), setError(null))}>
              Cancelar
            </Button>
          </div>
          <span style={{ fontSize: 12.5, color: "var(--ui-fg-3)" }}>
            Se invita a su cuenta principal. Le llega el enlace a su portal y a su correo, y entra sin sala de espera desde su portal.
          </span>
        </div>
      )}
      {aviso ? (
        <span role="status" style={{ fontSize: 13, color: "var(--ui-fg-2)" }}>
          {aviso}
        </span>
      ) : null}
      {error ? <span style={{ fontSize: 13, color: "var(--ui-danger, #c0392b)" }}>{error}</span> : null}
    </div>
  );
}
