"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import HandshakeOutlinedIcon from "@mui/icons-material/HandshakeOutlined";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import CheckIcon from "@mui/icons-material/Check";
import { Alert, Button, EmptyState, Input, Select, SkeletonRows, StatusBadge, Textarea, type Tone } from "@/components/base";
import PersonaPhotoCard from "@/components/pizarra/PersonaPhotoCard";
import { formatApiError } from "@/lib/erp-api";
import {
  acceptPeerRequest,
  cancelPeerRequest,
  createPeerRequest,
  fetchPeerCandidates,
  fetchPeerRequests,
  rejectPeerRequest,
  type PeerCandidate,
  type PeerRequestItem,
} from "@/lib/peer-requests-api";
import s from "./SolicitudesEquipoView.module.css";

function estadoLabel(estado: PeerRequestItem["status"]): string {
  if (estado === "PENDING") return "Pendiente";
  if (estado === "ACCEPTED") return "Aceptada";
  return "Rechazada";
}

/**
 * Tono del estado (regla 3 del contrato): color solo cuando el renglón pide
 * acción o algo salió mal. Una solicitud que yo envié y sigue pendiente no me
 * pide nada; una que me llegó, sí.
 */
function estadoTono(estado: PeerRequestItem["status"], lado: "recibida" | "enviada"): Tone {
  if (estado === "ACCEPTED") return "success";
  if (estado === "REJECTED") return "danger";
  return lado === "recibida" ? "warning" : "neutral";
}

function fechaCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

/**
 * Cuarta pestaña: pedirle a un compañero que haga una actividad (no es el
 * rechazo 403 de OT del jefe). Se le puede pedir a cualquiera de la empresa.
 */
export default function SolicitudesEquipoView({ token }: { token: string | null }) {
  const [sent, setSent] = useState<PeerRequestItem[]>([]);
  const [received, setReceived] = useState<PeerRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [primeraCarga, setPrimeraCarga] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [peers, setPeers] = useState<PeerCandidate[]>([]);
  const [toUserId, setToUserId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [intento, setIntento] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [formMsg, setFormMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rechazando, setRechazando] = useState<number | null>(null);
  const [rejectDraft, setRejectDraft] = useState<Record<number, string>>({});
  const [motivoCorto, setMotivoCorto] = useState<number | null>(null);
  const paraQuienRef = useRef<HTMLSelectElement>(null);
  const tituloRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setPrimeraCarga(false);
      setError("Inicia sesión para ver las solicitudes.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [req, candidatos] = await Promise.all([
        fetchPeerRequests(token),
        fetchPeerCandidates(token).catch(() => null),
      ]);
      setSent(Array.isArray(req?.sent) ? req.sent : []);
      setReceived(Array.isArray(req?.received) ? req.received : []);
      // Si la lista falla, se queda la de compañeros que ya teníamos: un error
      // al refrescar no puede dejar el selector vacío.
      if (Array.isArray(candidatos)) setPeers(candidatos);
    } catch (e) {
      // Sin tocar `sent`/`received`: lo que ya estaba en pantalla sigue ahí.
      setError(formatApiError(e, "No se pudieron cargar las solicitudes"));
    } finally {
      setLoading(false);
      setPrimeraCarga(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const faltaPersona = toUserId === "";
  const faltaTitulo = title.trim().length < 3;
  const errPersona =
    intento && faltaPersona ? "Elige al compañero a quien le pides la actividad." : null;
  const errTitulo = intento && faltaTitulo ? "Escríbelo en tres letras o más." : null;
  const cargandoCompaneros = primeraCarga && peers.length === 0;

  const onCreate = async () => {
    if (!token) return;
    setFormMsg(null);
    setIntento(true);
    // El botón no se queda muerto: si falta algo, se dice bajo el campo que falta.
    if (faltaPersona || faltaTitulo) {
      (faltaPersona ? paraQuienRef.current : tituloRef.current)?.focus();
      return;
    }
    setEnviando(true);
    try {
      await createPeerRequest(token, {
        toUserId: Number(toUserId),
        title: title.trim(),
        description: description.trim() || undefined,
      });
      setTitle("");
      setDescription("");
      setToUserId("");
      setIntento(false);
      setFormMsg({ kind: "ok", text: "Solicitud enviada" });
      await load();
    } catch (e) {
      setFormMsg({ kind: "error", text: formatApiError(e, "No se pudo enviar") });
    } finally {
      setEnviando(false);
    }
  };

  const onAccept = async (id: number) => {
    if (!token) return;
    setBusyId(id);
    try {
      await acceptPeerRequest(token, id);
      await load();
    } catch (e) {
      setError(formatApiError(e, "No se pudo aceptar"));
    } finally {
      setBusyId(null);
    }
  };

  const onCancel = async (id: number) => {
    if (!token) return;
    setBusyId(id);
    try {
      await cancelPeerRequest(token, id);
      await load();
    } catch (e) {
      setError(formatApiError(e, "No se pudo cancelar"));
    } finally {
      setBusyId(null);
    }
  };

  const onReject = async (id: number) => {
    if (!token) return;
    const reason = (rejectDraft[id] ?? "").trim();
    if (reason.length < 3) {
      setMotivoCorto(id);
      return;
    }
    setMotivoCorto(null);
    setBusyId(id);
    try {
      await rejectPeerRequest(token, id, reason);
      setRechazando(null);
      setRejectDraft((d) => {
        const resto = { ...d };
        delete resto[id];
        return resto;
      });
      await load();
    } catch (e) {
      setError(formatApiError(e, "No se pudo rechazar"));
    } finally {
      setBusyId(null);
    }
  };

  const meta = (r: PeerRequestItem, lado: "recibida" | "enviada") => (
    <div className={s.bloqueMeta}>
      <StatusBadge size="sm" label={estadoLabel(r.status)} tone={estadoTono(r.status, lado)} />
      <span className={s.pista} data-fecha-folio="">
        <span>
          {lado === "recibida" ? "Te la pidieron" : "La enviaste"} el {fechaCorta(r.createdAt)}
        </span>
        {r.activity ? (
          <>
            <span data-sep=""> · </span>
            <span>{r.activity.anNumber}</span>
          </>
        ) : null}
      </span>
      {r.rejectReason ? <span className={s.pista}>Motivo: {r.rejectReason}</span> : null}
    </div>
  );

  const acciones = (r: PeerRequestItem) => {
    if (r.status !== "PENDING") return null;
    if (rechazando !== r.id) {
      return (
        <>
          <Button variant="tonal" iconStart={<CheckIcon />} onClick={() => void onAccept(r.id)} disabled={busyId === r.id}>
            Aceptar
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setMotivoCorto(null);
              setRechazando(r.id);
            }}
            disabled={busyId === r.id}
          >
            Rechazar
          </Button>
        </>
      );
    }
    const corto = motivoCorto === r.id;
    return (
      <div className={s.rechazo}>
        <label className={s.etiqueta} htmlFor={`motivo-${r.id}`}>
          Motivo del rechazo
        </label>
        <Input
          id={`motivo-${r.id}`}
          autoFocus
          invalid={corto}
          value={rejectDraft[r.id] ?? ""}
          onChange={(e) => setRejectDraft((d) => ({ ...d, [r.id]: e.target.value }))}
          aria-describedby={corto ? `motivo-msg-${r.id}` : undefined}
        />
        {corto ? (
          <span id={`motivo-msg-${r.id}`} className={s.error} role="alert">
            Escríbelo en tres letras o más.
          </span>
        ) : null}
        <div className={s.rechazoBotones}>
          <Button
            variant="ghost"
            onClick={() => {
              setRechazando(null);
              setMotivoCorto(null);
            }}
            disabled={busyId === r.id}
          >
            Cancelar
          </Button>
          <Button onClick={() => void onReject(r.id)} disabled={busyId === r.id}>
            Confirmar rechazo
          </Button>
        </div>
      </div>
    );
  };

  const sinSolicitudes = received.length === 0 && sent.length === 0;

  return (
    <div className={s.vista}>
      {/* A 390 px la fecha y el folio van en renglones distintos. En escritorio siguen juntos. */}
      <style>{`
        @media (max-width: 390px) {
          [data-fecha-folio] {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: var(--ui-s1);
          }
          [data-fecha-folio] [data-sep] {
            display: none;
          }
        }
      `}</style>
      {error ? (
        <Alert
          tone="danger"
          role="alert"
          action={
            <Button onClick={() => void load()} disabled={loading}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}

      <section className={s.bloque} aria-labelledby="pedir-apoyo">
        <h3 id="pedir-apoyo" className={s.titulo}>
          Pedirle una actividad a un compañero
        </h3>
        <p className={s.intro}>
          Aquí le pides a cualquier compañero de la empresa que haga una actividad y, si acepta, la
          actividad queda a su nombre y tú la sigues en «Enviadas».
        </p>
        <div className={s.formulario}>
          <div className={s.rejilla}>
            <div className={s.campo}>
              <label className={s.etiqueta} htmlFor="solicitud-para">
                Para quién
              </label>
              <Select
                id="solicitud-para"
                ref={paraQuienRef}
                invalid={Boolean(errPersona)}
                value={toUserId}
                onChange={(e) => setToUserId(e.target.value)}
                disabled={!token || cargandoCompaneros}
                aria-describedby="solicitud-para-msg"
              >
                <option value="">{cargandoCompaneros ? "Cargando compañeros…" : "Elige a alguien…"}</option>
                {peers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                    {p.puesto ? ` · ${p.puesto}` : ""}
                  </option>
                ))}
              </Select>
              <span
                id="solicitud-para-msg"
                className={errPersona ? s.error : s.pista}
                role={errPersona ? "alert" : undefined}
              >
                {errPersona ?? "Cualquier compañero de la empresa."}
              </span>
            </div>

            <div className={s.campo}>
              <label className={s.etiqueta} htmlFor="solicitud-titulo">
                ¿Qué actividad le pides?
              </label>
              <Input
                id="solicitud-titulo"
                ref={tituloRef}
                invalid={Boolean(errTitulo)}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Apoyo en instalación de cámara"
                aria-describedby={errTitulo ? "solicitud-titulo-msg" : undefined}
              />
              {errTitulo ? (
                <span id="solicitud-titulo-msg" className={s.error} role="alert">
                  {errTitulo}
                </span>
              ) : null}
            </div>

            <div className={`${s.campo} ${s.campoFull}`}>
              <label className={s.etiqueta} htmlFor="solicitud-detalle">
                Detalle
                <span className={s.opcional}> · opcional</span>
              </label>
              <Textarea
                id="solicitud-detalle"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Cuándo, dónde y qué hace falta."
              />
            </div>
          </div>

          {formMsg?.kind === "error" ? (
            <Alert tone="danger" role="alert">
              {formMsg.text}
            </Alert>
          ) : null}

          <div className={s.pie}>
            {formMsg?.kind === "ok" ? (
              <span className={s.ok} role="status">
                {formMsg.text}
              </span>
            ) : null}
            <Button
              variant="primary"
              iconStart={<SendOutlinedIcon />}
              loading={enviando}
              onClick={() => void onCreate()}
              disabled={!token}
            >
              {enviando ? "Enviando…" : "Enviar solicitud"}
            </Button>
          </div>
        </div>
      </section>

      {primeraCarga ? (
        <SkeletonRows rows={3} label="Cargando solicitudes" />
      ) : sinSolicitudes ? (
        // Regla 7: dos encabezados con dos vacíos no informan. Uno solo, con el
        // primer paso a la mano.
        <EmptyState
          icon={<HandshakeOutlinedIcon />}
          title="Todavía no hay solicitudes"
          description="Aquí aparecen las actividades que les pides a tus compañeros y las que ellos te piden a ti."
          action={
            <Button onClick={() => paraQuienRef.current?.focus()}>
              Pedirle una actividad a un compañero
            </Button>
          }
        />
      ) : (
        <>
          {received.length > 0 ? (
            <section className={s.bloque} aria-labelledby="solicitudes-recibidas">
              <h3 id="solicitudes-recibidas" className={s.titulo}>
                Recibidas
                <span className={s.conteo}>{received.length}</span>
              </h3>
              <div className={s.tarjetas}>
                {received.map((r) => (
                  <PersonaPhotoCard
                    key={r.id}
                    nombre={r.fromUser.nombre}
                    puesto={r.fromUser.puesto}
                    avatarUrl={r.fromUser.avatarUrl}
                    photoSize={200}
                    title={r.title}
                    subtitle={r.description}
                    meta={meta(r, "recibida")}
                    href={r.activity ? `/erp/actividades/${r.activity.id}` : undefined}
                    actions={acciones(r)}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {sent.length > 0 ? (
            <section className={s.bloque} aria-labelledby="solicitudes-enviadas">
              <h3 id="solicitudes-enviadas" className={s.titulo}>
                Enviadas
                <span className={s.conteo}>{sent.length}</span>
              </h3>
              <div className={s.tarjetas}>
                {sent.map((r) => (
                  <PersonaPhotoCard
                    key={r.id}
                    nombre={r.toUser.nombre}
                    puesto={r.toUser.puesto}
                    avatarUrl={r.toUser.avatarUrl}
                    photoSize={200}
                    title={r.title}
                    subtitle={r.description}
                    meta={meta(r, "enviada")}
                    href={r.activity ? `/erp/actividades/${r.activity.id}` : undefined}
                    actions={
                      r.status === "PENDING" ? (
                        <Button variant="ghost" onClick={() => void onCancel(r.id)} disabled={busyId === r.id}>
                          Cancelar solicitud
                        </Button>
                      ) : null
                    }
                  />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
