"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type TouchEvent as ReactTouchEvent } from "react";
import { PersonaTocable } from "@/components/persona/PersonaTocable";
import styles from "./chat-v2.module.css";
import MentionTextarea from "./MentionTextarea";
import EmojiPicker from "./EmojiPicker";
import EntityCards from "./EntityCards";
import { Avatar, ReceiptTicks } from "./ChatAtoms";
import { ChatIcon } from "./ChatIcons";
import { renderMessageBody } from "./rich-text";
import { acortarFolios } from "@/lib/cotizacion-folio";
import {
  REACCIONES_RAPIDAS,
  attachmentHref,
  formatMexicoDateTime,
  isImageAttachment,
  summarizeReactors,
} from "./chat-utils";
import {
  claveDia,
  esNotaDeVoz,
  etiquetaDia,
  horaMensaje,
  indiceAutor,
  ondaDeAdorno,
  relojDuracion,
} from "./chat-visual";
import { duracionDeMensaje } from "./chat-duracion";
import { esMensajeDeVideo, esSticker } from "./chat-medios";
import { VideoRedondo } from "./MensajeDeVideo";
import medios from "./chat-medios.module.css";
import { isJumboEmoji } from "@/lib/chat-emoji";
import Presencia from "@/components/asistente/Presencia";
import { colorDeCarril, type Carril } from "@/lib/sala-cliente";
import a from "./asistente-chat.module.css";
import sala from "./sala.module.css";
import s from "./chat-info.module.css";
import { Ojo } from "./SalaCarriles";
import type { Message } from "./types";

export type MessageListCtx = {
  /** Teléfono (menos de 641 px): las palomitas del mensaje propio no son un botón de 15 px. */
  telefono?: boolean;
  currentUserId: number;
  token: string;
  readOnly: boolean;
  canDeleteMessages: boolean;
  highlightId: number | null;
  editingId: number | null;
  editDraft: string;
  onEditDraft: (value: string) => void;
  onStartEdit: (m: Message) => void;
  onSaveEdit: (id: number) => void;
  onCancelEdit: () => void;
  onReact: (id: number, emoji: string) => void;
  onOpenReactions: (id: number, emoji: string) => void;
  hoveredReaction: { messageId: number; emoji: string } | null;
  onHoverReaction: (
    next:
      | { messageId: number; emoji: string }
      | null
      | ((cur: { messageId: number; emoji: string } | null) => { messageId: number; emoji: string } | null),
  ) => void;
  emojiPickerFor: number | null;
  onEmojiPickerFor: (next: number | null | ((cur: number | null) => number | null)) => void;
  onOpenThread: (m: Message) => void;
  onTogglePin: (id: number) => void;
  onOpenReadInfo: (id: number) => void;
  onAskDelete: (m: Message) => void;
  /** Salas con carriles: pasar el mensaje a otro. Sin él, el menú no lo ofrece. */
  onPasarCarril?: (m: Message) => void;
  /** Guardar en mi colección el sticker de este mensaje. */
  onGuardarSticker?: (m: Message) => void;
  /** Leyendo «Todo»: de qué carril es cada mensaje. */
  carrilDe?: (m: Message) => Carril | null;
  /** Hilo abierto en el panel derecho, para marcar su resumen. */
  openThreadId?: number | null;
};

type ListProps = {
  list: Message[];
  ctx: MessageListCtx;
  compactStart?: boolean;
  /** Marca de tiempo de la última lectura; los mensajes ajenos posteriores van tras «Nuevos». */
  unreadBoundaryTs?: number | null;
};

/**
 * Nota de voz: reproductor con onda y duración. La onda es de adorno, estable por nota (no es el
 * audio real); marca cuánto va reproducido y al pulsarla salta a ese punto.
 */
export function NotaDeVozAdjunta({
  url,
  nombre,
  semilla,
  duracionMs,
}: {
  url: string;
  nombre: string | null | undefined;
  semilla: string;
  /** Lo que dura según la API (o el nombre del archivo): se ve desde el primer instante, sin esperar al audio. */
  duracionMs?: number | null;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [sonando, setSonando] = useState(false);
  const [duracion, setDuracion] = useState(duracionMs ? duracionMs / 1000 : 0);
  const [posicion, setPosicion] = useState(0);
  const barras = useMemo(() => ondaDeAdorno(semilla, 28), [semilla]);
  const avance = duracion > 0 ? Math.min(1, posicion / duracion) : 0;
  const tiempo = sonando || posicion > 0 ? posicion : duracion;

  const alternar = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setSonando(false));
    else a.pause();
  };
  const saltar = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const a = audioRef.current;
    if (!a || !Number.isFinite(a.duration) || a.duration <= 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * a.duration;
  };

  return (
    <div className={styles.voz}>
      <audio
        ref={audioRef}
        preload="metadata"
        src={attachmentHref(url)}
        onLoadedMetadata={(e) => setDuracion(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : duracionMs ? duracionMs / 1000 : 0)}
        onDurationChange={(e) => setDuracion(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : duracionMs ? duracionMs / 1000 : 0)}
        onTimeUpdate={(e) => setPosicion(e.currentTarget.currentTime)}
        onPlay={() => setSonando(true)}
        onPause={() => setSonando(false)}
        onEnded={() => {
          setSonando(false);
          setPosicion(0);
        }}
      />
      <button
        type="button"
        className={styles.vozPlay}
        aria-label={sonando ? "Pausar la nota de voz" : "Reproducir la nota de voz"}
        title={nombre ?? "Nota de voz"}
        onClick={alternar}
      >
        <ChatIcon name={sonando ? "pause" : "play"} size={14} />
      </button>
      <button type="button" className={styles.vozOnda} aria-label="Saltar a un punto de la nota de voz" onClick={saltar}>
        {barras.map((h, i) => (
          <i key={i} className={i / barras.length < avance ? "p" : undefined} style={{ height: `${Math.round(6 + h * 22)}px` }} />
        ))}
      </button>
      <span className={styles.vozTiempo}>{duracion > 0 || posicion > 0 ? relojDuracion(tiempo) : "—:—"}</span>
    </div>
  );
}

/** Cuánto hay que deslizar un mensaje para que haga algo, y hasta dónde se mueve (mismos valores que las apps). */
const UMBRAL_DESLIZAR = 56;
const MAXIMO_DESLIZAR = 80;

/** En el teléfono: a la izquierda, la info del mensaje; a la derecha, responder en su hilo. Como en WhatsApp. */
function useDeslizar(activo: boolean, aLaIzquierda: (() => void) | null, aLaDerecha: (() => void) | null) {
  const [dx, setDx] = useState(0);
  const inicio = useRef<{ x: number; y: number; fijo: boolean } | null>(null);
  const recorrido = useRef(0);
  if (!activo) return { dx: 0, gestos: {} };
  const terminar = (hacer: boolean) => {
    const d = recorrido.current;
    inicio.current = null;
    recorrido.current = 0;
    setDx(0);
    if (!hacer) return;
    if (d <= -UMBRAL_DESLIZAR) aLaIzquierda?.();
    else if (d >= UMBRAL_DESLIZAR) aLaDerecha?.();
  };
  return {
    dx,
    gestos: {
      onTouchStart: (e: ReactTouchEvent) => {
        const t = e.touches[0];
        inicio.current = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY, fijo: false } : null;
      },
      onTouchMove: (e: ReactTouchEvent) => {
        const t = e.touches[0];
        const i = inicio.current;
        if (!t || !i) return;
        const x = t.clientX - i.x;
        const y = t.clientY - i.y;
        if (!i.fijo) {
          if (Math.abs(x) < 16 && Math.abs(y) < 16) return;
          // Se está moviendo la lista, no el mensaje.
          if (Math.abs(x) <= Math.abs(y)) {
            inicio.current = null;
            return;
          }
          i.fijo = true;
        }
        const d = Math.min(Math.max(x, aLaIzquierda ? -MAXIMO_DESLIZAR : 0), aLaDerecha ? MAXIMO_DESLIZAR : 0);
        recorrido.current = d;
        setDx(d);
      },
      onTouchEnd: () => terminar(true),
      onTouchCancel: () => terminar(false),
    },
  };
}

function MessageRow({ m, ctx, compact }: { m: Message; ctx: MessageListCtx; compact: boolean }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const { currentUserId, readOnly, canDeleteMessages } = ctx;
  const ts = new Date(m.createdAt).getTime();
  const mine = m.authorId === currentUserId;
  const canEdit = mine && Date.now() - ts <= 60 * 60 * 1000;
  const mineReaction = (emoji: string) => m.reactions.some((r) => r.emoji === emoji && r.userIds.includes(currentUserId));
  const pinned = Boolean(m.pinnedAt) && !m.deleted;

  useEffect(() => {
    if (!moreOpen) return;
    moreRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']")?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!moreRef.current?.contains(t) && !moreBtnRef.current?.contains(t)) setMoreOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [moreOpen]);

  const showEdit = !readOnly && canEdit;
  const showInfo = !readOnly && !m.pending && m.id > 0 && !m.deleted;
  const showDelete = canDeleteMessages && !m.pending && m.id > 0;
  const showPasar = Boolean(ctx.onPasarCarril) && !readOnly && !m.parentId && !m.pending && m.id > 0;
  const carril = m.parentId ? null : (ctx.carrilDe?.(m) ?? null);
  const toolbarOpen = moreOpen || ctx.emojiPickerFor === m.id;
  const esStickerPropio = esSticker(m.attachmentUrl);
  const esVideoRedondo = esMensajeDeVideo(m.attachmentUrl);
  const esImagen = Boolean(m.attachmentUrl) && !esStickerPropio && isImageAttachment(m.attachmentName ?? "");
  const esVoz = Boolean(m.attachmentUrl) && !esImagen && esNotaDeVoz(m.attachmentName);
  const textoVisible =
    m.body && m.body !== `Archivo: ${m.attachmentName}` ? m.body : "";
  /** Un sticker o un mensaje de video solo va sin burbuja, como en WhatsApp. */
  const suelta = (esStickerPropio || esVideoRedondo) && !textoVisible && !m.deleted && !m.replyTo && !(m.replyCount ?? 0) && ctx.editingId !== m.id;
  const mostrarAutor = !mine && !compact;
  /** Respuesta de Nexi publicada en el grupo: no es de nadie del canal, y dice quién la pidió. */
  const delAsistente = m.asistente === true;
  /** De quién se abre la ficha al tocar su foto o su nombre: ni Nexi ni el cliente del portal tienen. */
  const autorConFicha = !delAsistente && !m.portalAutor && m.authorId > 0 ? m.authorId : null;
  const { dx, gestos } = useDeslizar(
    Boolean(ctx.telefono) && ctx.editingId !== m.id,
    showInfo ? () => ctx.onOpenReadInfo(m.id) : null,
    !readOnly && !m.parentId && !m.pending && m.id > 0 && !m.deleted ? () => ctx.onOpenThread(m) : null,
  );

  const moreItem = (label: string, onClick: () => void, opts?: { danger?: boolean; title?: string }) => (
    <button
      type="button"
      role="menuitem"
      title={opts?.title}
      className={`${styles.menuItem} ${opts?.danger ? styles.menuItemDanger : ""}`}
      onClick={() => {
        setMoreOpen(false);
        onClick();
      }}
      onKeyDown={(e) => {
        const items = Array.from(moreRef.current?.querySelectorAll<HTMLButtonElement>("[role='menuitem']") ?? []);
        const i = items.indexOf(e.currentTarget);
        if (e.key === "ArrowDown") {
          e.preventDefault();
          items[(i + 1) % items.length]?.focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          items[(i - 1 + items.length) % items.length]?.focus();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          setMoreOpen(false);
          moreBtnRef.current?.focus();
        }
      }}
    >
      {label}
    </button>
  );

  return (
    <article
      className={[
        styles.msg,
        compact ? styles.msgCompact : "",
        ctx.highlightId === m.id ? styles.msgHighlight : "",
        mine ? styles.msgMine : "",
        pinned ? styles.msgPinned : "",
        toolbarOpen ? styles.msgToolOpen : "",
      ]
        .filter(Boolean)
        .join(" ")}
      id={`msg-${m.id}`}
      // Cada mensaje es una unidad: el lector de pantalla los recorre uno por uno.
      aria-label={`${mine ? "Tú" : m.author.nombre}, ${horaMensaje(m.createdAt)}`}
      style={dx ? { transform: `translateX(${dx}px)` } : undefined}
      {...gestos}
      {...(!mine && m.id > 0 ? { "data-incoming-msg": String(m.id), "data-channel-id": String(m.channelId) } : {})}
    >
      {mine ? null : compact ? (
        <span className={styles.msgCara} />
      ) : (
        <span className={styles.msgCara}>
          {delAsistente ? (
            <Presencia talla={32} quieta />
          ) : (
            <PersonaTocable id={autorConFicha} nombre={m.author.nombre} avatarUrl={m.author.avatarUrl} foto="con-nombre">
              <Avatar user={m.author} size={32} />
            </PersonaTocable>
          )}
        </span>
      )}
      <div className={`${styles.bub} ${esImagen ? styles.bubFoto : ""} ${suelta ? styles.bubSuelta : ""}`}>
        {!m.deleted && (!readOnly || canDeleteMessages) ? (
          <div className={styles.mtool} data-emoji-picker role="toolbar" aria-label="Acciones del mensaje">
            {!readOnly
              ? REACCIONES_RAPIDAS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    className={`${styles.iconBtn} ${styles.mtoolEmoji}`}
                    aria-label={`Reaccionar con ${e}`}
                    aria-pressed={mineReaction(e)}
                    onClick={() => ctx.onReact(m.id, e)}
                  >
                    <span aria-hidden="true">{e}</span>
                  </button>
                ))
              : null}
            {!readOnly ? (
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="Elegir otra reacción"
                aria-expanded={ctx.emojiPickerFor === m.id}
                aria-haspopup="dialog"
                onClick={() => ctx.onEmojiPickerFor((cur) => (cur === m.id ? null : m.id))}
              >
                <ChatIcon name="smile" size={16} />
              </button>
            ) : null}
            {!readOnly && ctx.emojiPickerFor === m.id ? (
              <div data-emoji-picker>
                <EmojiPicker
                  title="Reaccionar con un emoji"
                  className={styles.reactionPickerPos}
                  onSelect={(emoji) => {
                    ctx.onReact(m.id, emoji);
                    ctx.onEmojiPickerFor(null);
                  }}
                  onClose={() => ctx.onEmojiPickerFor(null)}
                />
              </div>
            ) : null}
            {!readOnly ? <span className={styles.mtoolSep} aria-hidden="true" /> : null}
            {!readOnly && !m.parentId ? (
              <button type="button" className={styles.iconBtn} aria-label="Responder en hilo" onClick={() => ctx.onOpenThread(m)}>
                <ChatIcon name="reply" size={16} />
              </button>
            ) : null}
            {!readOnly ? (
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={m.pinnedAt ? "Quitar de fijados" : "Fijar mensaje"}
                aria-pressed={Boolean(m.pinnedAt)}
                onClick={() => ctx.onTogglePin(m.id)}
              >
                <ChatIcon name="pushpin" size={16} />
              </button>
            ) : null}
            {showEdit || showInfo || showPasar || showDelete ? (
              <span className={styles.menuAnchor}>
                <button
                  ref={moreBtnRef}
                  type="button"
                  className={`${styles.iconBtn} ${moreOpen ? styles.iconBtnOn : ""}`}
                  aria-label="Más acciones"
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <ChatIcon name="more" size={16} />
                </button>
                {moreOpen ? (
                  <div ref={moreRef} className={styles.menu} role="menu" aria-label="Más acciones">
                    {showEdit &&
                      moreItem("Editar mensaje", () => ctx.onStartEdit(m), {
                        title: "Disponible durante 1 hora después de enviar",
                      })}
                    {showInfo && moreItem("Info del mensaje", () => ctx.onOpenReadInfo(m.id))}
                    {esStickerPropio && ctx.onGuardarSticker && moreItem("Guardar en mis stickers", () => ctx.onGuardarSticker?.(m))}
                    {showPasar && moreItem("Pasar a otro carril", () => ctx.onPasarCarril?.(m))}
                    {showDelete && moreItem("Eliminar para todos", () => ctx.onAskDelete(m), { danger: true })}
                  </div>
                ) : null}
              </span>
            ) : null}
          </div>
        ) : null}

        {pinned ? (
          <div className={styles.pinNota} title={m.pinnedAt ? `Fijado el ${formatMexicoDateTime(m.pinnedAt)}` : undefined}>
            <ChatIcon name="pushpin" size={12} />
            Fijado
          </div>
        ) : null}
        {carril ? (
          <span className={sala.etiquetaCarril} style={{ ["--carril" as string]: colorDeCarril(carril.clave) }}>
            <span className={sala.punto} aria-hidden="true" />
            {carril.nombre}
            {carril.externa ? <Ojo /> : null}
          </span>
        ) : null}
        {mostrarAutor ? (
          delAsistente ? (
            <span className={`${styles.bubAutor} ${a.autorAsistente}`}>
              {m.author.nombre}
              <span className={a.ia}>IA</span>
            </span>
          ) : (
            <span className={`${styles.bubAutor} ${styles[`autor${indiceAutor(m.authorId)}` as keyof typeof styles]}`}>
              <PersonaTocable id={autorConFicha} nombre={m.author.nombre} avatarUrl={m.author.avatarUrl}>
                {m.author.nombre}
              </PersonaTocable>
            </span>
          )
        ) : null}

        {m.replyTo?.deleted && !m.deleted ? <div className={styles.replyCite}>Mensaje eliminado</div> : null}

        {m.deleted ? (
          <div className={styles.msgEliminado}>Mensaje eliminado</div>
        ) : ctx.editingId === m.id ? (
          <div className={styles.editBox}>
            <MentionTextarea value={ctx.editDraft} onChange={ctx.onEditDraft} rows={3} aria-label="Editar mensaje" />
            <div className={styles.editAcciones}>
              <button type="button" className={`${styles.btn} ${styles.btnPri}`} onClick={() => ctx.onSaveEdit(m.id)}>
                Guardar
              </button>
              <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={ctx.onCancelEdit}>
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <>
            {esStickerPropio && m.attachmentUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={medios.sticker} src={attachmentHref(m.attachmentUrl)} alt="Sticker" width={144} height={144} />
            ) : null}
            {esVideoRedondo && m.attachmentUrl ? <VideoRedondo url={m.attachmentUrl} duracionMs={m.duracionMs ?? null} /> : null}
            {esImagen && m.attachmentUrl ? (
              <a href={attachmentHref(m.attachmentUrl)} target="_blank" rel="noreferrer" className={styles.adjImg}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={attachmentHref(m.attachmentUrl)} alt={m.attachmentName ?? "Adjunto"} />
              </a>
            ) : null}
            {textoVisible ? (
              <div className={`${styles.msgBody} ${!m.attachmentUrl && isJumboEmoji(m.body) ? styles.msgBodyJumbo : ""}`}>
                {renderMessageBody(acortarFolios(textoVisible))}
              </div>
            ) : null}
          </>
        )}

        {!m.deleted && ctx.editingId !== m.id && m.body ? <EntityCards body={m.body} token={ctx.token} /> : null}

        {!m.deleted && m.attachmentUrl && ctx.editingId !== m.id && !esImagen && !esStickerPropio && !esVideoRedondo ? (
          esVoz ? (
            <NotaDeVozAdjunta url={m.attachmentUrl} nombre={m.attachmentName} semilla={`${m.id}-${m.attachmentName ?? ""}`} duracionMs={duracionDeMensaje(m)} />
          ) : (
            <a href={attachmentHref(m.attachmentUrl)} target="_blank" rel="noreferrer" className={styles.adjArchivo}>
              <span className={styles.adjIcono}>
                <ChatIcon name="file" size={18} />
              </span>
              <span className={styles.adjNombre}>{m.attachmentName ?? "Archivo"}</span>
              <span className={styles.adjBajar}>Descargar</span>
            </a>
          )
        ) : null}

        {!m.deleted && m.reactions?.length > 0 ? (
          <div className={styles.reactions}>
            {m.reactions.map((r) => (
              <div
                key={r.emoji}
                className={`${styles.reaction} ${mineReaction(r.emoji) ? styles.reactionMine : ""}`}
                onMouseEnter={() => ctx.onHoverReaction({ messageId: m.id, emoji: r.emoji })}
                onMouseLeave={() =>
                  ctx.onHoverReaction((cur) => (cur && cur.messageId === m.id && cur.emoji === r.emoji ? null : cur))
                }
              >
                <button
                  type="button"
                  className={styles.reactionEmojiBtn}
                  onClick={() => {
                    if (readOnly) return;
                    ctx.onReact(m.id, r.emoji);
                  }}
                  disabled={readOnly}
                  title={mineReaction(r.emoji) ? "Quitar tu reacción" : "Reaccionar"}
                >
                  {r.emoji}
                </button>
                <button
                  type="button"
                  className={styles.reactionCountBtn}
                  onClick={() => ctx.onOpenReactions(m.id, r.emoji)}
                  aria-label={`${r.count} · Ver quién reaccionó con ${r.emoji}`}
                >
                  {r.count}
                </button>
                {ctx.hoveredReaction?.messageId === m.id && ctx.hoveredReaction.emoji === r.emoji && r.users?.length ? (
                  <div className={styles.reactionTooltip} role="tooltip">
                    {summarizeReactors(r.users)}
                  </div>
                ) : null}
              </div>
            ))}
            {!readOnly ? (
              <button
                type="button"
                className={`${styles.reaction} ${styles.reactionAdd}`}
                aria-label="Agregar reacción"
                onClick={() => ctx.onEmojiPickerFor((cur) => (cur === m.id ? null : m.id))}
              >
                <ChatIcon name="plus" size={14} />
              </button>
            ) : null}
          </div>
        ) : null}

        {!m.parentId && m.replyCount > 0 ? (
          <button
            type="button"
            className={`${styles.hilo} ${ctx.openThreadId === m.id ? styles.hiloAbierto : ""}`}
            onClick={() => ctx.onOpenThread(m)}
          >
            <span>
              <strong>
                {m.replyCount} {m.replyCount === 1 ? "respuesta" : "respuestas"}
              </strong>
              <br />
              <span>Ver hilo</span>
            </span>
          </button>
        ) : null}

        {!m.deleted ? (
          <div className={styles.bubPie}>
            {delAsistente && m.pedidoPor ? (
              <span className={a.pedidoPor}>
                {m.pedidoPor.id === currentUserId ? "Lo pediste tú" : `Lo pidió ${m.pedidoPor.nombre}`} · lo ve todo el grupo
              </span>
            ) : null}
            {m.editedAt ? <span className={styles.editado}>editado</span> : null}
            <time dateTime={m.createdAt} title={formatMexicoDateTime(m.createdAt)}>
              {horaMensaje(m.createdAt)}
            </time>
            {mine ? (
              ctx.telefono ? (
                // En el teléfono las palomitas no son un botón de 15 px: «Info del mensaje» vive en el menú «⋯» del mensaje.
                <span className={styles.receiptBtn}>
                  <ReceiptTicks receipt={m.receipt} pending={m.pending} failed={m.failed} />
                </span>
              ) : (
                <button
                  type="button"
                  className={styles.receiptBtn}
                  title="Quién lo vio"
                  aria-label="Quién lo vio"
                  disabled={Boolean(m.pending) || m.id < 0}
                  onClick={() => ctx.onOpenReadInfo(m.id)}
                >
                  <ReceiptTicks receipt={m.receipt} pending={m.pending} failed={m.failed} />
                </button>
              )
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Lista de mensajes con separadores de día y de «Nuevos». Agrupa por autor: dentro de 5 minutos y
 * el mismo día, el siguiente mensaje de la misma persona va sin foto ni nombre y más pegado.
 */
export default function MessageList({ list, ctx, compactStart, unreadBoundaryTs }: ListProps) {
  let lastAuthor: number | null = null;
  let lastDay: string | null = null;
  let lastTs = 0;
  let dividerShown = false;
  return (
    <>
      {list.map((m) => {
        const dk = claveDia(m.createdAt);
        const showDay = dk !== lastDay;
        lastDay = dk;
        const esAviso = m.kind === "SYSTEM";
        const ts = new Date(m.createdAt).getTime();
        const showUnreadDivider =
          unreadBoundaryTs != null && !dividerShown && ts > unreadBoundaryTs && m.authorId !== ctx.currentUserId;
        if (showUnreadDivider) dividerShown = true;
        const compact =
          !showDay &&
          !showUnreadDivider &&
          lastAuthor === m.authorId &&
          ts - lastTs < 5 * 60 * 1000 &&
          !compactStart &&
          !(m.pinnedAt && !m.deleted);
        lastAuthor = esAviso ? null : m.authorId;
        lastTs = ts;
        return (
          <Fragment key={m.id}>
            {showDay ? (
              <div className={styles.dsep} role="separator" aria-label={etiquetaDia(m.createdAt)}>
                {etiquetaDia(m.createdAt)}
              </div>
            ) : null}
            {showUnreadDivider ? (
              <div className={`${styles.dsep} ${styles.dsepNuevos}`} role="separator" aria-label="Mensajes nuevos">
                Nuevos
              </div>
            ) : null}
            {esAviso ? (
              <div className={s.aviso} id={`msg-${m.id}`} title={formatMexicoDateTime(m.createdAt)}>
                {m.body}
              </div>
            ) : (
              <MessageRow m={m} ctx={ctx} compact={compact} />
            )}
          </Fragment>
        );
      })}
    </>
  );
}
