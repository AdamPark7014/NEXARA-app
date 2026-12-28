"use client";

import { Fragment, type ReactNode } from "react";
import type { SvgIconComponent } from "@mui/icons-material";
import PersonOutlineIcon from "@mui/icons-material/PersonOutline";
import AssignmentOutlinedIcon from "@mui/icons-material/AssignmentOutlined";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import BusinessOutlinedIcon from "@mui/icons-material/BusinessOutlined";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import HowToRegOutlinedIcon from "@mui/icons-material/HowToRegOutlined";
import FlightTakeoffOutlinedIcon from "@mui/icons-material/FlightTakeoffOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import InlineAlert from "@/components/ui/InlineAlert";
import { useFichaPersona } from "@/components/persona/PersonaTocable";
import styles from "./chat-v2.module.css";
import s from "./chat-info.module.css";
import { Avatar, ReactorAvatar, type EstadoPunto } from "./ChatAtoms";
import { formatMexicoDateTime, formatRelativeTime, readableChatPreview } from "./chat-utils";
import type { ChatUser, MentionEntity, Message, ReactionUser, ReadPerson } from "./types";
import { PESTANAS_LIGAR } from "@/lib/ligas";

export const MENTION_KIND_ICON: Record<MentionEntity["kind"], SvgIconComponent> = {
  USER: PersonOutlineIcon,
  ACTIVITY: AssignmentOutlinedIcon,
  EVIDENCE: PhotoCameraOutlinedIcon,
  QUOTE: DescriptionOutlinedIcon,
  CLIENT: BusinessOutlinedIcon,
  PROJECT: AccountTreeOutlinedIcon,
  ATTENDANCE: HowToRegOutlinedIcon,
  VIATIC: FlightTakeoffOutlinedIcon,
  INVOICE: ReceiptLongOutlinedIcon,
  PAYROLL_RECEIPT: PaymentsOutlinedIcon,
};

function Modal({
  labelledBy,
  onClose,
  className,
  children,
}: {
  labelledBy: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.modalBackdrop} role="presentation" onClick={onClose}>
      <div
        className={`${styles.modal} ${className ?? ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

export function NewChannelDialog({
  name,
  onName,
  topic,
  onTopic,
  description,
  onDescription,
  isPrivate,
  onPrivate,
  error,
  creating,
  onCreate,
  onClose,
}: {
  name: string;
  onName: (v: string) => void;
  topic: string;
  onTopic: (v: string) => void;
  description: string;
  onDescription: (v: string) => void;
  isPrivate: boolean;
  onPrivate: (v: boolean) => void;
  error: string | null;
  creating: boolean;
  onCreate: () => void;
  onClose: () => void;
}) {
  return (
    <Modal labelledBy="chat-modal-new-channel" onClose={onClose}>
      <div className={styles.modalTitle} id="chat-modal-new-channel">
        Crear canal
      </div>
      <p className={styles.modalHint}>
        Un canal reúne a un equipo o a un tema. Los públicos los ve toda la empresa; los privados, solo quien agregues.
      </p>
      <label className={styles.fieldLabel} htmlFor="chat-new-channel-name">
        Nombre
      </label>
      <input
        id="chat-new-channel-name"
        className={styles.modalInput}
        placeholder="Nombre del canal, por ejemplo: operaciones"
        aria-label="Nombre del canal"
        value={name}
        onChange={(e) => onName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onCreate();
          }
        }}
        autoFocus
      />
      <label className={styles.fieldLabel} htmlFor="chat-new-channel-topic">
        Tema <small>(opcional)</small>
      </label>
      <input
        id="chat-new-channel-topic"
        className={styles.modalInput}
        placeholder="De qué se habla aquí, por ejemplo: material y evidencias"
        value={topic}
        maxLength={250}
        onChange={(e) => onTopic(e.target.value)}
      />
      <label className={styles.fieldLabel} htmlFor="chat-new-channel-description">
        Descripción <small>(opcional)</small>
      </label>
      <textarea
        id="chat-new-channel-description"
        className={`${styles.modalInput} ${styles.modalTextarea}`}
        placeholder="Para qué sirve el canal y quién debería estar"
        rows={3}
        value={description}
        maxLength={1000}
        onChange={(e) => onDescription(e.target.value)}
      />
      <label className={styles.optionRow}>
        <input type="checkbox" checked={isPrivate} onChange={(e) => onPrivate(e.target.checked)} />
        <span className={styles.optionText}>
          Canal privado
          <small>Solo lo ven y entran quienes agregues.</small>
        </span>
      </label>
      {error ? (
        <p className={styles.modalError} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.modalActions}>
        <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnPri}`} onClick={onCreate} disabled={!name.trim() || creating}>
          {creating ? "Creando…" : "Crear canal"}
        </button>
      </div>
    </Modal>
  );
}

function ColleagueButton({
  user,
  presence,
  onClick,
}: {
  user: ChatUser;
  presence: Record<number, "online" | "away">;
  onClick: () => void;
}) {
  const p = presence[user.id];
  const estado: EstadoPunto = p === "online" ? "ok" : p === "away" ? "warn" : "off";
  return (
    <button type="button" className={styles.colleagueBtn} onClick={onClick}>
      <Avatar user={user} size={36} estado={estado} />
      <div className={styles.colleagueMeta}>
        <div className={styles.colleagueName}>{user.nombre}</div>
        <div className={styles.colleagueEmail}>{user.email}</div>
      </div>
    </button>
  );
}

export function ColleaguesDialog({
  id,
  title,
  query,
  onQuery,
  colleagues,
  presence,
  onPick,
  onClose,
}: {
  id: string;
  title: string;
  query: string;
  onQuery: (q: string) => void;
  colleagues: ChatUser[];
  presence: Record<number, "online" | "away">;
  onPick: (userId: number) => void;
  onClose: () => void;
}) {
  return (
    <Modal labelledBy={id} onClose={onClose}>
      <div className={styles.modalTitle} id={id}>
        {title}
      </div>
      <input
        className={styles.modalInput}
        placeholder="Buscar compañero…"
        aria-label="Buscar compañero"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        autoFocus
      />
      <div className={styles.colleagueList}>
        {colleagues.map((u) => (
          <ColleagueButton key={u.id} user={u} presence={presence} onClick={() => onPick(u.id)} />
        ))}
        {colleagues.length === 0 && (
          <div className={styles.notaVacia}>Sin resultados</div>
        )}
      </div>
      <div className={styles.modalActions}>
        <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={onClose}>
          Cerrar
        </button>
      </div>
    </Modal>
  );
}

export function EntityPickerDialog({
  kind,
  onKind,
  query,
  onQuery,
  results,
  loading,
  onPick,
  onClose,
}: {
  kind: MentionEntity["kind"];
  onKind: (kind: MentionEntity["kind"]) => void;
  query: string;
  onQuery: (q: string) => void;
  results: MentionEntity[];
  loading: boolean;
  onPick: (entity: MentionEntity) => void;
  onClose: () => void;
}) {
  return (
    <Modal labelledBy="chat-modal-entity" onClose={onClose} className={styles.entityPickerModal}>
      <div className={styles.modalTitle} id="chat-modal-entity">
        Ligar al mensaje
      </div>
      <div className={styles.entityTabs} role="group" aria-label="Qué ligar">
        {PESTANAS_LIGAR.map(({ kind: k, etiqueta }) => {
          const TabIcon = MENTION_KIND_ICON[k];
          return (
            <button
              key={k}
              type="button"
              className={`${styles.entityTab} ${kind === k ? styles.entityTabActive : ""}`}
              aria-pressed={kind === k}
              onClick={() => onKind(k)}
            >
              <TabIcon aria-hidden="true" sx={{ fontSize: 16 }} />
              {etiqueta}
            </button>
          );
        })}
      </div>
      <input
        className={styles.modalInput}
        aria-label="Buscar"
        placeholder={PESTANAS_LIGAR.find((p) => p.kind === kind)?.buscar ?? "Buscar…"}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        autoFocus
      />
      <div className={styles.entityResults}>
        {loading && <div className={styles.loadingLine}>Buscando…</div>}
        {!loading &&
          results.map((entity) => {
            const KindIcon = MENTION_KIND_ICON[entity.kind];
            return (
              <button
                key={`${entity.kind}-${entity.id}`}
                type="button"
                className={styles.entityResult}
                onClick={() => onPick(entity)}
              >
                <span className={styles.entityResultIcon}>
                  <KindIcon aria-hidden="true" sx={{ fontSize: 18 }} />
                </span>
                <span className={styles.entityResultText}>
                  <strong>{entity.label}</strong>
                  <small>{entity.subtitle}</small>
                </span>
                <span className={styles.entityResultAdd}>Ligar</span>
              </button>
            );
          })}
        {!loading && results.length === 0 && (
          <div className={styles.entityEmpty}>Nada que ligar aquí: no hay resultados o tu rol no tiene acceso a este módulo.</div>
        )}
      </div>
      <div className={styles.modalActions}>
        <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={onClose}>
          Cerrar
        </button>
      </div>
    </Modal>
  );
}

/** Una persona dentro de una ventana del chat: tocarla cierra la ventana y abre su ficha. */
function FilaPersona({ user, tiempo, onClose, children }: { user: ReactionUser | ReadPerson; tiempo: string; onClose: () => void; children?: ReactNode }) {
  const abrir = useFichaPersona();
  const contenido = (
    <>
      <ReactorAvatar user={user} />
      <div className={styles.reactorMeta}>
        <span className={styles.reactorName}>{user.nombre}</span>
        <span className={styles.reactorTime}>{tiempo}</span>
      </div>
      {children}
    </>
  );
  if (!abrir || user.id <= 0) return <div className={styles.reactorRow}>{contenido}</div>;
  return (
    <button
      type="button"
      className={`${styles.reactorRow} ${s.filaPersona}`}
      title={`Ver la ficha de ${user.nombre}`}
      onClick={() => {
        onClose();
        abrir({ id: user.id, nombre: user.nombre, avatarUrl: user.avatarUrl });
      }}
    >
      {contenido}
    </button>
  );
}

/** «Info del mensaje»: qué se mandó y cuándo; en lo propio, quién lo vio, a quién le llegó y a quién no. */
export function ReadInfoDialog({
  mensaje,
  propio = true,
  loading,
  error,
  info,
  onClose,
}: {
  mensaje?: Message;
  /** Quién lo vio solo lo sabe quien lo escribió. */
  propio?: boolean;
  loading: boolean;
  error: string | null;
  info: { seen: ReadPerson[]; pending: ReadPerson[] } | null;
  onClose: () => void;
}) {
  return (
    <Modal labelledBy="chat-modal-reads" onClose={onClose} className={styles.reactorsModal}>
      <div className={styles.modalTitle} id="chat-modal-reads">
        Info del mensaje
      </div>
      {mensaje ? (
        <p className={s.infoMensaje}>
          {mensaje.attachmentName ? `Adjunto: ${mensaje.attachmentName}` : readableChatPreview(mensaje.body).slice(0, 200)}
          <small>
            {propio ? "Lo enviaste" : `De ${mensaje.author.nombre}`} · {formatMexicoDateTime(mensaje.createdAt)}
            {mensaje.editedAt ? ` · editado ${formatMexicoDateTime(mensaje.editedAt)}` : ""}
          </small>
        </p>
      ) : null}
      {!propio ? <p className={styles.modalHint}>Quién ya lo vio solo lo puede ver quien lo escribió.</p> : null}
      {loading && <div className={styles.loadingLine}>Cargando…</div>}
      {error && <InlineAlert variant="danger" dense message={error} />}
      {!loading && info && (
        <div className={styles.reactorsList}>
          {[
            { titulo: "Lo vieron", personas: info.seen, tiempo: (p: ReadPerson) => (p.readAt ? formatMexicoDateTime(p.readAt) : "") },
            { titulo: "Les llegó, no lo han visto", personas: info.pending.filter((p) => p.delivered), tiempo: () => "" },
            { titulo: "Todavía no les llega", personas: info.pending.filter((p) => !p.delivered), tiempo: () => "" },
          ]
            .filter((g) => g.personas.length > 0)
            .map((g) => (
              <Fragment key={g.titulo}>
                <div className={styles.readSectionLabel}>
                  {g.titulo} · {g.personas.length}
                </div>
                {g.personas.map((p) => (
                  <FilaPersona key={p.id} user={p} tiempo={g.tiempo(p)} onClose={onClose} />
                ))}
              </Fragment>
            ))}
          {info.seen.length + info.pending.length === 0 ? <div className={styles.readEmpty}>No hay nadie más en esta conversación.</div> : null}
        </div>
      )}
      <div className={styles.modalActions}>
        <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={onClose}>
          Cerrar
        </button>
      </div>
    </Modal>
  );
}

export function ReactionsDialog({
  target,
  emoji,
  onEmoji,
  onClose,
}: {
  target: Message | undefined;
  emoji: string;
  onEmoji: (emoji: string) => void;
  onClose: () => void;
}) {
  const reactions = target?.reactions ?? [];
  if (!target || !reactions.length) return null;
  const activeEmoji = reactions.some((r) => r.emoji === emoji) ? emoji : "__all__";
  const totalCount = reactions.reduce((sum, r) => sum + r.count, 0);
  const activeReactors: Array<ReactionUser & { emoji: string }> =
    activeEmoji === "__all__"
      ? reactions
          .flatMap((r) => (r.users ?? []).map((u) => ({ ...u, emoji: r.emoji })))
          .sort((a, b) => {
            const ta = a.reactedAt ? new Date(a.reactedAt).getTime() : 0;
            const tb = b.reactedAt ? new Date(b.reactedAt).getTime() : 0;
            return ta - tb;
          })
      : (reactions.find((r) => r.emoji === activeEmoji)?.users ?? []).map((u) => ({
          ...u,
          emoji: activeEmoji,
        }));

  return (
    <Modal labelledBy="chat-modal-reactions" onClose={onClose} className={styles.reactorsModal}>
      <div className={styles.modalTitle} id="chat-modal-reactions">
        Reacciones
      </div>
      <div className={styles.entityTabs}>
        <button
          type="button"
          className={`${styles.entityTab} ${activeEmoji === "__all__" ? styles.entityTabActive : ""}`}
          onClick={() => onEmoji("__all__")}
        >
          Todas · {totalCount}
        </button>
        {reactions.map((r) => (
          <button
            key={r.emoji}
            type="button"
            className={`${styles.entityTab} ${activeEmoji === r.emoji ? styles.entityTabActive : ""}`}
            onClick={() => onEmoji(r.emoji)}
          >
            <span>{r.emoji}</span> {r.count}
          </button>
        ))}
      </div>
      <div className={styles.reactorsList}>
        {activeReactors.map((u, i) => (
          <FilaPersona key={`${u.emoji}-${u.id}-${i}`} user={u} tiempo={formatRelativeTime(u.reactedAt) || "—"} onClose={onClose}>
            {activeEmoji === "__all__" && <span className={styles.reactorEmoji}>{u.emoji}</span>}
          </FilaPersona>
        ))}
        {activeReactors.length === 0 && (
          <div className={styles.notaVacia}>Sin reacciones</div>
        )}
      </div>
      <div className={styles.modalActions}>
        <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={onClose}>
          Cerrar
        </button>
      </div>
    </Modal>
  );
}
