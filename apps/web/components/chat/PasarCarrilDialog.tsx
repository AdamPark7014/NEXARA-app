"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, Field, Selector, Textarea } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import type { Carril, MotivoGuardia } from "@/lib/sala-cliente";
import { apiFetch } from "./chat-utils";
import type { Message } from "./types";
import styles from "./sala.module.css";

type Propuesta = {
  modo: "mueve" | "copia";
  via: "ia" | "original" | "interno";
  texto: string;
  original: string;
  adjunto: string | null;
  motivos: MotivoGuardia[];
};

/**
 * Pasar un mensaje a otro carril. Entre carriles del equipo se mueve con sus respuestas; hacia uno que ve el cliente sale
 * un mensaje nuevo con el texto que se revisa aquí (la IA propone la redacción, no envía). Las reglas viven en la API
 * (`chat/pasar-de-carril.ts`).
 */
export default function PasarCarrilDialog({
  mensaje,
  carriles,
  token,
  onCerrar,
  onHecho,
}: {
  mensaje: Message;
  carriles: Carril[];
  token: string;
  onCerrar: () => void;
  onHecho: (r: { modo: "mueve" | "copia"; mensaje: Message }, destino: Carril) => void;
}) {
  const destinos = carriles.filter((c) => c.id !== mensaje.audienciaId);
  const [destinoId, setDestinoId] = useState("");
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  const [texto, setTexto] = useState("");
  const [conAdjunto, setConAdjunto] = useState(false);
  const [motivos, setMotivos] = useState<MotivoGuardia[]>([]);
  const [cargando, setCargando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const enCurso = useRef(false);
  const destino = destinos.find((c) => String(c.id) === destinoId) ?? null;

  useEffect(() => {
    setPropuesta(null);
    setMotivos([]);
    setError(null);
    if (!destinoId) return;
    let vivo = true;
    setCargando(true);
    apiFetch(`chat/messages/${mensaje.id}/carril/propuesta`, token, { method: "POST", body: JSON.stringify({ audienciaId: Number(destinoId) }) })
      .then((p: Propuesta) => {
        if (!vivo) return;
        setPropuesta(p);
        setTexto(p.texto);
        setMotivos(p.motivos ?? []);
        // El archivo no sale por omisión: lo decide quien lo pasa.
        setConAdjunto(false);
      })
      .catch((e) => vivo && setError(formatApiError(e, "No se pudo preparar el mensaje.")))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [destinoId, mensaje.id, token, intento]);

  const copia = propuesta?.modo === "copia";
  const vacio = copia && !texto.trim() && !conAdjunto;

  const pasar = async (confirmarGuardia: boolean) => {
    if (!destino || !propuesta || vacio || enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    setError(null);
    try {
      if (copia && destino.externa && !confirmarGuardia && texto.trim()) {
        const r = (await apiFetch("chat/guardia-cliente", token, { method: "POST", body: JSON.stringify({ texto }) })) as { motivos?: MotivoGuardia[] } | null;
        if (r?.motivos?.length) {
          setMotivos(r.motivos);
          return;
        }
      }
      const r = await apiFetch(`chat/messages/${mensaje.id}/carril`, token, {
        method: "POST",
        body: JSON.stringify({ audienciaId: destino.id, ...(copia ? { texto: texto.trim(), conAdjunto, confirmarGuardia } : {}) }),
      });
      onHecho(r, destino);
    } catch (e) {
      setError(formatApiError(e, "No se pudo pasar el mensaje."));
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  const avisado = motivos.length > 0;
  return (
    <Modal
      open
      onClose={onCerrar}
      dirty={Boolean(propuesta && copia && texto !== propuesta.texto) && !enviando}
      title="Pasar a otro carril"
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={enviando}>
            Cancelar
          </Button>
          <Button variant={avisado ? "danger" : "primary"} loading={enviando} disabled={!propuesta || vacio} onClick={() => void pasar(avisado)}>
            {avisado ? "Enviar así" : copia ? "Enviar" : "Mover"}
          </Button>
        </>
      }
    >
      <div className={styles.pase}>
        <Field label="A qué carril">
          <Selector value={destinoId} onChange={(e) => setDestinoId(e.target.value)} disabled={enviando}>
            <option value="">Elige un carril</option>
            {destinos.map((c) => (
              <option key={c.id} value={c.id}>
                {`${c.nombre} (${c.externa ? "lo ve el cliente" : "solo el equipo"})`}
              </option>
            ))}
          </Selector>
        </Field>
        {cargando ? <p role="status">Preparando el mensaje…</p> : null}
        {propuesta && !copia ? <p>Se mueve con sus respuestas. En el carril de antes deja de verse.</p> : null}
        {propuesta && copia ? (
          <>
            {propuesta.via === "interno" ? <Alert tone="info">Parece un mensaje solo del equipo. Si quieres decirle algo al cliente, escríbelo aquí.</Alert> : null}
            <Field
              label={destino?.externa ? "Lo que verá el cliente" : "Lo que verá el equipo"}
              hint={propuesta.via === "ia" ? "Redactado con IA. Revísalo antes de enviar; el original se queda donde está." : "El original se queda donde está."}
            >
              <Textarea
                rows={5}
                maxLength={4000}
                value={texto}
                disabled={enviando}
                onChange={(e) => {
                  setTexto(e.target.value);
                  setMotivos([]);
                }}
              />
            </Field>
            {propuesta.via !== "original" && texto !== propuesta.original ? (
              <button
                type="button"
                className={styles.paseOriginal}
                disabled={enviando}
                onClick={() => {
                  setTexto(propuesta.original);
                  setMotivos([]);
                }}
              >
                Usar el texto original
              </button>
            ) : null}
            {propuesta.adjunto ? (
              <Checkbox label={`Enviar también «${propuesta.adjunto}»`} checked={conAdjunto} disabled={enviando} onChange={(e) => setConAdjunto(e.target.checked)} />
            ) : null}
          </>
        ) : null}
        {avisado ? (
          <Alert tone="warning">
            {motivos.map((m) => (
              <span key={m.clave + m.fragmento} className={styles.paseMotivo}>
                {m.texto} («{m.fragmento}»)
              </span>
            ))}
          </Alert>
        ) : null}
        {error ? (
          <Alert tone="danger">
            {error}{" "}
            {!propuesta ? (
              <button type="button" className={styles.paseOriginal} onClick={() => setIntento((n) => n + 1)}>
                Reintentar
              </button>
            ) : null}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
