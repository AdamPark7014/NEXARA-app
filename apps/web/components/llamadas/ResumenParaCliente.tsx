"use client";

/**
 * Reuniones › la reunión de una llamada de cliente: el resumen corto que se le manda a su sala. Sale de la minuta;
 * quien atendió lo revisa, lo corrige y lo manda. Si el guardia ve algo delicado (precios, contraseñas, notas
 * internas), avisa antes y pide confirmar.
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/base";
import { llamadasApi, type ResumenCliente } from "@/lib/llamadas-api";

export default function ResumenParaCliente({ token, meetingId }: { token: string; meetingId: number }) {
  const [vista, setVista] = useState<ResumenCliente | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardia, setGuardia] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    llamadasApi
      .resumenDeReunion(token, meetingId)
      .then((v) => {
        if (!vivo) return;
        setVista(v);
        setTexto(v.borrador);
      })
      .catch(() => undefined); // no es llamada de cliente o no la atendió: no se muestra
    return () => {
      vivo = false;
    };
  }, [token, meetingId]);

  if (!vista || !vista.terminada) return null;

  const mandar = async (confirmar: boolean) => {
    setEnviando(true);
    setAviso(null);
    try {
      const r = await llamadasApi.enviarResumen(token, vista.llamadaId, texto, confirmar);
      setEnviado(r.carril);
      setGuardia(null);
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 409 && !/ya se mandó/.test(err.message)) setGuardia(err.message);
      else setAviso(err.message || "No se pudo mandar.");
    } finally {
      setEnviando(false);
    }
  };

  const yaSeMando = !!vista.enviadoAt || !!enviado;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ui-fg-3)", textTransform: "uppercase", letterSpacing: ".06em" }}>Resumen para el cliente</span>
      {yaSeMando ? (
        <span style={{ fontSize: 14 }}>
          Ya se le mandó{enviado ? ` en «${enviado}»` : vista.enviadoAt ? ` el ${new Date(vista.enviadoAt).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}` : ""}.
        </span>
      ) : (
        <>
          <span style={{ fontSize: 12.5, color: "var(--ui-fg-3)" }}>
            {vista.minuta === "LISTA"
              ? "Sale de la minuta. Revísalo: el cliente lo verá en su sala; la minuta completa se queda interna."
              : "La minuta aún no está lista; puedes esperar a que termine o mandarlo así."}
          </span>
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value.slice(0, 2000))}
            rows={8}
            aria-label="Resumen para el cliente"
            style={{ width: "100%", fontSize: 14, lineHeight: 1.45, padding: 10, borderRadius: 10, border: "1px solid var(--ui-border, rgba(0,0,0,.15))", resize: "vertical" }}
          />
          {guardia ? (
            <div style={{ display: "grid", gap: 6, padding: 10, borderRadius: 10, background: "var(--ui-warning-bg, rgba(255,170,0,.12))", fontSize: 13.5 }}>
              <span>{guardia}</span>
              <div style={{ display: "flex", gap: 8 }}>
                <Button size="sm" variant="secondary" onClick={() => setGuardia(null)}>
                  Corregirlo
                </Button>
                <Button size="sm" variant="primary" loading={enviando} onClick={() => void mandar(true)}>
                  Mandarlo así
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button size="sm" variant="primary" loading={enviando} disabled={texto.trim().length < 10} onClick={() => void mandar(false)}>
                Mandar al cliente
              </Button>
            </div>
          )}
        </>
      )}
      {aviso ? <span style={{ fontSize: 13, color: "var(--ui-danger, #c0392b)" }}>{aviso}</span> : null}
    </div>
  );
}
