"use client";

import SolicitudesRhPendientes from "@/components/hr/SolicitudesRhPendientes";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PageChrome from "@/components/ui/PageChrome";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import InlineAlert from "@/components/ui/InlineAlert";
import MetricStrip from "@/components/ui/MetricStrip";
import Modal from "@/components/ui/Modal";
import { useUser } from "@/components/UserContext";
import { getApprovalsSectionConfig } from "@/lib/section-views";
import FilterToolbar from "@/components/FilterToolbar";
import { exportToExcel } from "@/lib/export-excel";
import { formatApiError } from "@/lib/erp-api";
import { MENSAJE_SIN_CONEXION } from "@/lib/red-caida";
import {
  listMyPendingApprovals,
  decideApproval,
  buildApprovalChain,
  labelForEntityType,
  formatRequestedAt,
  entityApprovalHref,
  type PendingApproval,
  type ApprovalChainStep,
} from "@/lib/workflow-api";
import BandejaUnica from "@/components/approvals/BandejaUnica";
import EnlaceCuandoNoEste from "@/components/approvals/EnlaceCuandoNoEste";
import { textoCubres } from "@/lib/delegaciones-reglas";
import { faltanDePersonal, type GrupoBandeja } from "@/lib/bandeja";
import s from "./approvals.module.css";

/**
 * Bandeja de aprobaciones jerárquicas: todo lo que requiere tu firma según tu nivel.
 * GET /api/workflow/my-pending · POST /api/workflow/approvals/:id/decide.
 */

type Prioridad = "Alta" | "Media" | "Baja";
type Filtro = "all" | Prioridad;

type ApprovalRow = {
  key: string;
  approvalId: number;
  instanceId: number;
  type: string;
  titulo: string;
  detalle: string;
  folio: string;
  /** Importe de lo que se aprueba; `null` si el tipo no lo tiene o el API no lo trae. */
  monto: number | null;
  moneda: string;
  href: string | null;
  solicita: string;
  solicitaRol: string;
  /** «Cubres a Luis · hasta el 14 dic» cuando llega por una delegación (API v2); `null` si te toca a ti. */
  cubres: string | null;
  pasos: ApprovalChainStep[];
  prioridad: Prioridad;
  fechaSolicitud: string;
  createdAt: string;
};

const DAY_MS = 86_400_000;

const toApprovalRow = (approval: PendingApproval): ApprovalRow => {
  const inst = approval.instance;
  const decidedCount = (inst.approvals || []).filter((a) => a.status !== "PENDING").length;
  const totalSteps = inst.workflow?.steps?.length ?? (inst.approvals?.length || 1);
  const ratio = totalSteps > 0 ? decidedCount / totalSteps : 0;
  const prioridad: Prioridad = ratio >= 0.66 ? "Alta" : ratio >= 0.33 ? "Media" : "Baja";
  const tipo = labelForEntityType(inst.entityType);
  const href = entityApprovalHref(inst.entityType, inst.entityId);

  return {
    key: `AP-${approval.id}`,
    approvalId: approval.id,
    instanceId: inst.id,
    type: tipo,
    // Con resumen: «Orden de compra OC-0012», «CT», $48,250. Sin él (API antiguo, entidad borrada): como siempre.
    titulo: approval.resumen?.titulo ?? inst.workflow?.name ?? tipo,
    detalle: approval.resumen
      ? [tipo, approval.resumen.detalle].filter(Boolean).join(" · ")
      : `${tipo} con folio ${inst.entityId}, en espera de tu decisión.`,
    folio: String(inst.entityId),
    monto: approval.resumen?.monto ?? null,
    moneda: approval.resumen?.moneda ?? "MXN",
    href: href && href.startsWith("/erp/") ? href : null,
    solicita: inst.startedBy?.nombre ?? "Sin nombre",
    solicitaRol: inst.startedBy?.role?.nombre ?? "",
    cubres: textoCubres(approval.delegadoDe),
    pasos: buildApprovalChain(inst, approval.id),
    prioridad,
    fechaSolicitud: formatRequestedAt(approval.createdAt),
    createdAt: approval.createdAt,
  };
};

const formatMonto = (monto: number, moneda: string) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: moneda === "USD" ? "USD" : "MXN", maximumFractionDigits: 2 }).format(monto);

const daysWaiting = (iso: string) => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((Date.now() - t) / DAY_MS));
};

const STEP_COLOR: Record<ApprovalChainStep["estado"], string> = {
  Aprobado: "var(--success)",
  Rechazado: "var(--danger)",
  Pendiente: "var(--warning)",
  "En espera": "var(--text-tertiary)",
};

/** El texto del estado usa la tinta de TEXTO (4.5:1), no la de relleno de la bolita (naranja #e08a0b daba 2.6:1; capataz 19-12). */
const STEP_TEXT: Record<ApprovalChainStep["estado"], string> = {
  Aprobado: "var(--ui-success-text)",
  Rechazado: "var(--ui-danger-text)",
  Pendiente: "var(--ui-warning-text)",
  "En espera": "var(--ui-fg-3)",
};

const FILTERS: Array<{ key: Filtro; label: string }> = [
  { key: "all", label: "Todas" },
  { key: "Alta", label: "Alta" },
  { key: "Media", label: "Media" },
  { key: "Baja", label: "Baja" },
];

function ApprovalChain({ pasos }: { pasos: ApprovalChainStep[] }) {
  return (
    <div className={s.chain}>
      <h4 className={s.chainTitle}>Cadena de aprobación</h4>
      <ol className={s.chainList}>
        {pasos.map((paso, idx) => {
          const color = STEP_COLOR[paso.estado] ?? "var(--text-tertiary)";
          const filled = paso.estado === "Aprobado" || paso.estado === "Rechazado";
          return (
            <li key={idx} className={s.step}>
              <div className={s.stepRail} aria-hidden="true">
                <span
                  className={s.stepDot}
                  style={{
                    color,
                    background: filled ? color : "transparent",
                    boxShadow: paso.isCurrent ? `0 0 0 4px color-mix(in srgb, ${color} 22%, transparent)` : undefined,
                  }}
                />
                {idx < pasos.length - 1 && (
                  <span className={`${s.stepLine} ${paso.estado === "Aprobado" ? s.stepLineDone : ""}`} />
                )}
              </div>
              <div>
                <div className={s.stepRole}>
                  {paso.rol}
                  {paso.isCurrent && <span className={s.stepNow}>En curso</span>}
                </div>
                <div className={s.stepInfo}>
                  <span style={{ color: STEP_TEXT[paso.estado] ?? "var(--ui-fg-3)", fontWeight: 600 }}>{paso.estado}</span>
                  {paso.quien && <span>{paso.quien}</span>}
                  {paso.fecha && <span>{paso.fecha}</span>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function ApprovalsPage() {
  const { user } = useUser();
  const token = user?.token;
  const cfg = useMemo(() => getApprovalsSectionConfig(user), [user]);
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const highlightRef = useRef<HTMLElement | null>(null);
  const [filter, setFilter] = useState<Filtro>("all");
  const [searchQ, setSearchQ] = useState("");
  const [data, setData] = useState<ApprovalRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Sin conexión fallan los tres bloques por lo mismo: se dice una sola vez.
  const [sinRed, setSinRed] = useState(false);
  const [decidingId, setDecidingId] = useState<number | null>(null);
  const [decideError, setDecideError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ApprovalRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [infoTarget, setInfoTarget] = useState<ApprovalRow | null>(null);
  const [infoMessage, setInfoMessage] = useState("");

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("highlight");
    const id = raw ? Number(raw) : NaN;
    if (!Number.isNaN(id)) setHighlightId(id);
  }, []);

  const fetchPending = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await listMyPendingApprovals(token);
      setData(list.map(toApprovalRow));
      setSinRed(false);
    } catch (e: unknown) {
      const texto = formatApiError(e, "No pudimos cargar tus aprobaciones.");
      setError(texto);
      setSinRed(texto === MENSAJE_SIN_CONEXION);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchPending();
  }, [fetchPending]);

  const rows = useMemo(() => data ?? [], [data]);

  const list = useMemo(() => {
    let out = filter === "all" ? rows : rows.filter((a) => a.prioridad === filter);
    const q = searchQ.trim().toLowerCase();
    if (q) {
      out = out.filter(
        (a) =>
          a.titulo.toLowerCase().includes(q) ||
          a.type.toLowerCase().includes(q) ||
          a.solicita.toLowerCase().includes(q) ||
          a.folio.includes(q),
      );
    }
    if (highlightId !== null) {
      out = [...out].sort((a, b) => Number(b.instanceId === highlightId) - Number(a.instanceId === highlightId));
    }
    return out;
  }, [rows, filter, searchQ, highlightId]);

  useEffect(() => {
    if (highlightId !== null && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightId, list]);

  const counts = useMemo(() => {
    const c = { all: rows.length, Alta: 0, Media: 0, Baja: 0, late: 0, oldest: 0, monto: 0, sinImporte: 0 };
    for (const a of rows) {
      c[a.prioridad]++;
      if (a.monto == null) c.sinImporte++;
      else if (a.moneda !== "USD") c.monto += a.monto;
      const d = daysWaiting(a.createdAt);
      if (d >= 3) c.late++;
      if (d > c.oldest) c.oldest = d;
    }
    return c;
  }, [rows]);

  const approve = async (row: ApprovalRow) => {
    if (!token) return;
    setDecidingId(row.approvalId);
    setDecideError(null);
    setNotice(null);
    try {
      const res = await decideApproval(token, row.approvalId, "APPROVED", undefined);
      setNotice(res?.enNombreDe ? `Aprobaste «${row.titulo}» en nombre de ${res.enNombreDe.nombre}.` : `Aprobaste «${row.titulo}».`);
      await fetchPending();
    } catch (e: unknown) {
      setDecideError(formatApiError(e, "No se pudo registrar la aprobación. Intenta de nuevo."));
    } finally {
      setDecidingId(null);
    }
  };

  const openReject = (row: ApprovalRow) => {
    setRejectTarget(row);
    setRejectReason("");
    setDecideError(null);
  };

  const submitReject = async () => {
    if (!token || !rejectTarget) return;
    const target = rejectTarget;
    setDecidingId(target.approvalId);
    setDecideError(null);
    setNotice(null);
    try {
      const res = await decideApproval(token, target.approvalId, "REJECTED", rejectReason.trim() || undefined);
      setRejectTarget(null);
      setNotice(res?.enNombreDe ? `Rechazaste «${target.titulo}» en nombre de ${res.enNombreDe.nombre}.` : `Rechazaste «${target.titulo}».`);
      await fetchPending();
    } catch (e: unknown) {
      setDecideError(formatApiError(e, "No se pudo registrar el rechazo. Intenta de nuevo."));
    } finally {
      setDecidingId(null);
    }
  };

  const copyInfoRequest = async () => {
    if (!infoTarget) return;
    const text = `Hola ${infoTarget.solicita}, sobre «${infoTarget.titulo}» (folio ${infoTarget.folio}): ${infoMessage.trim()}`;
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`Mensaje copiado. Pégalo en el Chat para enviárselo a ${infoTarget.solicita}.`);
    } catch {
      setNotice("No pudimos copiar el mensaje automáticamente. Escríbelo directamente en el Chat.");
    }
    setInfoTarget(null);
  };

  const [gruposBandeja, setGruposBandeja] = useState<GrupoBandeja[] | null>(null);
  // Lo de arriba (la bandeja única) llega más tarde que la lista de abajo: si todo se pinta a la vez, la lista brinca
  // (capataz 19-12: CLS 0.68). Lo de abajo espera a que arriba tenga su altura, con tope de 2.5 s si arriba falla.
  const [esperaVencida, setEsperaVencida] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setEsperaVencida(true), 2500);
    return () => window.clearTimeout(t);
  }, []);
  const showSkeleton = loading && data === null;
  const todoCaido = sinRed && data === null;
  const arribaListo = !token || todoCaido || gruposBandeja !== null || esperaVencida;
  /** Todo lo que se ve pasa junto: un solo esqueleto hasta tener la bandeja y la lista, y luego la página ya armada. */
  const listo = arribaListo && !showSkeleton;
  const hasFilters = filter !== "all" || searchQ.trim() !== "";
  // Firmas de flujo: sus cifras, filtros y buscador solo cuando hay alguna (15-11: «módulos sin info»).
  const hayFirmas = counts.all > 0 || hasFilters;
  const bandejaVacia = gruposBandeja !== null && gruposBandeja.length === 0;

  return (
    <PageChrome
      eyebrow="Hoy"
      title={cfg.title}
      subtitle={cfg.subtitle}
      secondaryActions={
        <>
          <EnlaceCuandoNoEste token={token ?? ""} className={`${s.entityLink} ${s.enlaceMarca}`} />
          <Button variant="ghost" iconLeft="↻" onClick={() => void fetchPending()} loading={loading && data !== null} disabled={loading}>
            Actualizar
          </Button>
        </>
      }
      filters={
        !(hayFirmas && listo) ? undefined : <FilterToolbar
          search={{ value: searchQ, onChange: setSearchQ, placeholder: "Buscar por tipo, título, folio o solicitante…" }}
          onClear={() => {
            setSearchQ("");
            setFilter("all");
          }}
          resultCount={showSkeleton ? null : list.length}
          rightActions={
            list.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                iconLeft="⬇"
                onClick={() =>
                  exportToExcel(list, [
                    { key: "type", label: "Tipo" },
                    { key: "titulo", label: "Solicitud" },
                    { key: "folio", label: "Folio" },
                    { key: "monto", label: "Importe" },
                    { key: "moneda", label: "Moneda" },
                    { key: "solicita", label: "Solicita" },
                    { key: "prioridad", label: "Prioridad" },
                    { key: "fechaSolicitud", label: "Fecha" },
                  ], "aprobaciones-pendientes")
                }
              >
                Excel
              </Button>
            ) : undefined
          }
        />
      }
    >
      {/* Sin datos previos el fallo lo cuenta el estado de abajo, una sola vez. */}
      {error && data && (
        <InlineAlert
          variant="warning"
          message={`No pudimos actualizar la bandeja; mostramos la última versión. ${error}`}
          action={<Button size="sm" variant="secondary" onClick={() => void fetchPending()}>Reintentar</Button>}
        />
      )}
      {decideError && !rejectTarget && (
        <InlineAlert variant="danger" message={decideError} onDismiss={() => setDecideError(null)} />
      )}
      {notice && <InlineAlert variant="success" message={notice} onDismiss={() => setNotice(null)} />}

      {!listo && token && !todoCaido ? (
        <div className={s.list} role="status" aria-busy="true" aria-label="Cargando aprobaciones">
          <div className={s.skeletonCard} />
          <div className={s.skeletonCard} />
        </div>
      ) : null}
      <div hidden={!listo}>
        {token && !todoCaido ? <BandejaUnica token={token} onGrupos={setGruposBandeja} /> : null}
        {/* La bandeja ya trae los permisos y cambios de personal con sus botones: la lista aparte solo sale si no caben todos
            ahí o si la API no manda cómo decidirlos (antes la misma solicitud salía dos veces). */}
        {token && !todoCaido && faltanDePersonal(gruposBandeja) ? <SolicitudesRhPendientes token={token} /> : null}
      </div>

      {hayFirmas && listo ? <h2 id="firmas" className={s.subtitulo}>Firmas de flujo</h2> : null}

      {listo && data && hayFirmas && (
        <div className={s.resumenFirmas} style={{ marginBottom: 14 }}>
          <MetricStrip
            ariaLabel="Resumen de la bandeja"
            metrics={[
              { label: "pendientes", value: counts.all, hint: counts.all === 0 ? "bandeja al día" : "esperan tu decisión", tone: counts.all > 0 ? "warning" : "success" },
              { label: "importe por aprobar", value: counts.monto > 0 ? formatMonto(counts.monto, "MXN") : "—", hint: counts.sinImporte > 0 ? `${counts.sinImporte} sin importe` : "en pesos" },
              { label: "prioridad alta", value: counts.Alta, hint: counts.Alta > 0 ? "atiéndelas primero" : "sin urgentes", tone: counts.Alta > 0 ? "danger" : "default", onClick: counts.Alta > 0 ? () => setFilter("Alta") : undefined },
              { label: "esperando 3 días o más", value: counts.late, tone: counts.late > 0 ? "warning" : "default" },
              { label: "la más antigua", value: counts.all > 0 ? (counts.oldest === 0 ? "hoy" : `${counts.oldest} ${counts.oldest === 1 ? "día" : "días"}`) : "—" },
            ]}
          />
        </div>
      )}

      {hayFirmas && listo ? <div className={s.chips} role="group" aria-label="Filtrar por prioridad" data-scroll-x>
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={s.chip}
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
            <span className={s.chipCount}>{counts[f.key]}</span>
          </button>
        ))}
      </div> : null}

      {!listo ? null : !token ? (
        <EmptyState icon="🔒" title="Inicia sesión" description="Necesitas iniciar sesión para ver tus aprobaciones." />
      ) : list.length === 0 ? (
        data === null ? (
          <EmptyState
            icon="⚠️"
            title="No pudimos cargar la bandeja"
            description={error ?? "Revisa tu conexión e intenta de nuevo."}
            action={<Button variant="primary" onClick={() => void fetchPending()}>Reintentar</Button>}
          />
        ) : hasFilters ? (
          <EmptyState
            icon="🔍"
            title="Sin coincidencias"
            description="Ninguna solicitud coincide con la búsqueda o el filtro."
            action={<Button variant="secondary" onClick={() => { setFilter("all"); setSearchQ(""); }}>Ver todas</Button>}
          />
        ) : bandejaVacia ? (
          <EmptyState icon="✅" title="Todo al día" description="Nada espera tu firma: ni evidencias, ni viáticos, ni horas extra, ni solicitudes. Buen trabajo." />
        ) : null
      ) : (
        <div className={s.list}>
          {highlightId !== null && rows.some((r) => r.instanceId === highlightId) && (
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
              Abriste esta bandeja desde un enlace: la solicitud señalada aparece primero.
            </p>
          )}
          {list.map((a) => {
            const isHighlighted = highlightId !== null && a.instanceId === highlightId;
            const days = daysWaiting(a.createdAt);
            const busy = decidingId === a.approvalId;
            return (
              <article
                key={a.key}
                ref={isHighlighted ? highlightRef : undefined}
                className={`${s.card} ${isHighlighted ? s.cardHighlighted : ""}`}
                aria-labelledby={`${a.key}-title`}
              >
                <div className={s.cardCuerpo}>
                  <div className={s.cardMeta}>
                    <span className={s.tag}>{a.type}</span>
                    <span className={`${s.tag} ${a.prioridad === "Alta" ? s.tagHigh : a.prioridad === "Media" ? s.tagMedium : ""}`}>
                      <span className={s.palabraPrioridad}>Prioridad </span>{a.prioridad.toLowerCase()}
                    </span>
                    {a.cubres ? <span className={`${s.tag} ${s.tagCubres}`}>{a.cubres}</span> : null}
                    <span className={`${s.waiting} ${days >= 3 ? s.waitingVeryLate : days >= 1 ? s.waitingLate : ""}`}>
                      <span className={days >= 1 ? s.fechaSolicitud : undefined}>{a.fechaSolicitud}</span>
                      {days >= 1 ? <span className={s.fechaSolicitud}> · </span> : null}
                      {days >= 1 ? <span className={s.diasEsperando}>{`${days} ${days === 1 ? "día" : "días"} esperando`}</span> : null}
                    </span>
                  </div>

                  <h3 id={`${a.key}-title`} className={s.cardTitle}>{a.titulo}</h3>
                  {a.monto != null && <div className={s.cardAmount}>{formatMonto(a.monto, a.moneda)}</div>}
                  <p className={s.cardDetail}>{a.detalle}</p>

                  <div className={s.solicita}>
                    <div className={s.fieldLabel}>Solicita</div>
                    <div className={s.fieldValue}>
                      {a.solicita}
                      {a.solicitaRol && <span className={s.solicitaRol}> · {a.solicitaRol}</span>}
                    </div>
                  </div>

                  <div className={s.actions}>
                    <Button variant="primary" iconLeft="✓" onClick={() => void approve(a)} loading={busy} disabled={decidingId !== null}>
                      {busy ? "Aprobando…" : "Aprobar"}
                    </Button>
                    <Button variant="ghost" iconLeft="✕" onClick={() => openReject(a)} disabled={decidingId !== null} style={{ color: "var(--ui-danger-text, var(--danger))" }}>
                      Rechazar
                    </Button>
                    <Button variant="ghost" iconLeft="💬" onClick={() => { setInfoTarget(a); setInfoMessage(""); }}>
                      Pedir más info
                    </Button>
                    {a.href && (
                      <Link href={a.href} className={s.entityLink}>
                        Ver solicitud →
                      </Link>
                    )}
                  </div>
                </div>

                <ApprovalChain pasos={a.pasos} />
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={rejectTarget !== null}
        onClose={() => setRejectTarget(null)}
        title="Rechazar solicitud"
        dirty={rejectReason.trim().length > 0 && decidingId === null}
        maxWidth={460}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancelar</Button>
            <Button
              variant="danger"
              onClick={() => void submitReject()}
              loading={rejectTarget !== null && decidingId === rejectTarget.approvalId}
            >
              Confirmar rechazo
            </Button>
          </>
        }
      >
        {rejectTarget && (
          <>
            <p className={s.modalLead}>
              <strong>{rejectTarget.titulo}</strong> · solicitada por {rejectTarget.solicita}
            </p>
            <label style={{ display: "grid", gap: 6 }}>
              <span className={s.fieldLabel}>Motivo (lo verá quien solicitó)</span>
              <textarea
                className={s.textarea}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={4}
                placeholder="Explica por qué la rechazas para que puedan corregirla…"
              />
            </label>
            {decideError && <div style={{ marginTop: 12 }}><InlineAlert variant="danger" message={decideError} /></div>}
          </>
        )}
      </Modal>

      <Modal
        open={infoTarget !== null}
        onClose={() => setInfoTarget(null)}
        title="Pedir más información"
        maxWidth={460}
        footer={
          <>
            <Button variant="secondary" onClick={() => setInfoTarget(null)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void copyInfoRequest()} disabled={!infoMessage.trim()}>
              Copiar mensaje
            </Button>
          </>
        }
      >
        {infoTarget && (
          <>
            <p className={s.modalLead}>
              Para <strong>{infoTarget.solicita}</strong>
              {infoTarget.solicitaRol ? ` (${infoTarget.solicitaRol})` : ""}
            </p>
            <label style={{ display: "grid", gap: 6 }}>
              <span className={s.fieldLabel}>¿Qué necesitas saber?</span>
              <textarea
                className={s.textarea}
                value={infoMessage}
                onChange={(e) => setInfoMessage(e.target.value)}
                rows={4}
                placeholder={`Escribe tu pregunta para ${infoTarget.solicita}…`}
              />
            </label>
            <div className={s.modalNote}>
              La solicitud seguirá en tu bandeja hasta que la apruebes o rechaces. Copiaremos el mensaje para que lo
              envíes por el <Link href="/erp/chat">Chat</Link>.
            </div>
          </>
        )}
      </Modal>
    </PageChrome>
  );
}
