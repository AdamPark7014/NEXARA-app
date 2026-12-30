"use client";

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import styles from "./chat-v2.module.css";
import s from "./chat-info.module.css";
import MentionTextarea, { type MentionTextareaHandle } from "./MentionTextarea";
import EmojiPicker from "./EmojiPicker";
import FormatToolbar from "./FormatToolbar";
import { ChatIcon, type ChatIconName } from "./ChatIcons";
import { accionDeAtajo, aplicarFormato, type AccionFormato } from "./formato";
import { attachmentHref, formatFileSize, isImageAttachment } from "./chat-utils";
import type { StickerPropio } from "./chat-medios";
import type { Attachment, MentionEntity } from "./types";

type Props = {
  variant: "main" | "thread";
  textareaRef: RefObject<MentionTextareaHandle | null>;
  value: string;
  onChange: (markup: string) => void;
  placeholder: string;
  ariaLabel: string;
  attachment: Attachment | null;
  uploading: boolean;
  onRemoveAttachment: () => void;
  onPickFile: (file: File | undefined) => void;
  onSend: () => void;
  onSticker: (emoji: string) => void;
  /** Mis stickers, los hechos con fotos. */
  stickersPropios?: { token: string; onEnviar: (s: StickerPropio) => void };
  /** Abrir la cámara para un mensaje de video; sin él no se ofrece (el navegador no graba). */
  onVideo?: () => void;
  sendDisabled: boolean;
  sendLabel: string;
  /** En una sala con cliente: a quién le llega, escrito en el botón de enviar. */
  destino?: string | null;
  emojiOpen: boolean;
  onToggleEmoji: () => void;
  onCloseEmoji: () => void;
  onOpenEntityPicker: (kind: MentionEntity["kind"]) => void;
  /** Empieza una @. Sin él (un directo) no hay botón. */
  onMencionar?: () => void;
  /** Teclas que consume antes el autocompletado de `@`; devuelve `true` si ya la atendió. */
  onKeyDownBefore?: (e: ReactKeyboardEvent<HTMLTextAreaElement>) => boolean;
  /** Menú flotante (sugerencias de `@`). */
  menu?: ReactNode;
  hint: string;
};

/** «Adjuntar o ligar»: todo lo que no es una persona. «Más ligas» abre el selector completo. */
const LIGAS: Array<{ kind: MentionEntity["kind"]; texto: string; icono: ChatIconName }> = [
  { kind: "ACTIVITY", texto: "Actividad", icono: "task" },
  { kind: "QUOTE", texto: "Cotización", icono: "quote" },
  { kind: "EVIDENCE", texto: "Evidencia", icono: "camera" },
  { kind: "CLIENT", texto: "Cliente, proyecto y más", icono: "link" },
];

/**
 * Redactor del canal y del hilo (dirección v2): caja blanca con el mensaje arriba y, abajo, «Adjuntar o ligar»,
 * formato, la @, emoji, la pista de teclas y enviar. Enter envía, Shift+Enter hace salto de línea.
 */
export default function Composer({
  variant,
  textareaRef,
  value,
  onChange,
  placeholder,
  ariaLabel,
  attachment,
  uploading,
  onRemoveAttachment,
  onPickFile,
  onSend,
  onSticker,
  stickersPropios,
  onVideo,
  sendDisabled,
  sendLabel,
  destino,
  emojiOpen,
  onToggleEmoji,
  onCloseEmoji,
  onOpenEntityPicker,
  onMencionar,
  onKeyDownBefore,
  menu,
  hint,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const emojiBtnRef = useRef<HTMLButtonElement | null>(null);
  const [formatOpen, setFormatOpen] = useState(false);
  /** En el teléfono quedan a la vista adjuntar, emojis y enviar; lo demás sale con «Más». */
  const [masAbierto, setMasAbierto] = useState(false);
  const [adjuntarAbierto, setAdjuntarAbierto] = useState(false);
  const adjuntarRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!adjuntarAbierto) return;
    adjuntarRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']")?.focus();
    const fuera = (e: MouseEvent) => {
      if (!adjuntarRef.current?.contains(e.target as Node)) setAdjuntarAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [adjuntarAbierto]);

  const teclasDelMenu = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setAdjuntarAbierto(false);
      adjuntarRef.current?.querySelector("button")?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(adjuntarRef.current?.querySelectorAll<HTMLButtonElement>("[role='menuitem']") ?? []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  };

  const format = (accion: AccionFormato) => {
    const handle = textareaRef.current;
    if (!handle) return;
    const sel = handle.getSelection();
    const res = aplicarFormato(value, sel.start, sel.end, accion);
    handle.selectAfterChange(res.inicio, res.fin);
    onChange(res.markup);
    handle.focus();
  };

  return (
    <div className={`${styles.composer} ${variant === "thread" ? styles.composerHilo : ""}`}>
      {menu}
      {formatOpen ? <FormatToolbar onFormat={format} /> : null}
      {attachment || uploading ? (
        <div className={styles.attachChip}>
          {attachment ? (
            <>
              {isImageAttachment(attachment.name) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={attachmentHref(attachment.url)} alt={attachment.name} className={styles.attachThumb} />
              ) : (
                <span className={styles.adjIcono}>
                  <ChatIcon name="clip" size={16} />
                </span>
              )}
              <span className={styles.adjNombre}>{attachment.name}</span>
              <span className={styles.attachSize}>{formatFileSize(attachment.size)}</span>
              <button type="button" className={styles.attachQuitar} aria-label={`Quitar ${attachment.name}`} onClick={onRemoveAttachment}>
                <ChatIcon name="x" size={14} />
              </button>
            </>
          ) : (
            <span className={styles.adjNombre}>Subiendo…</span>
          )}
        </div>
      ) : null}
      <MentionTextarea
        ref={textareaRef}
        className={styles.composerTextarea}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={value}
        rows={2}
        autoGrow
        onChange={onChange}
        onPaste={(e) => {
          const file = Array.from(e.clipboardData?.files ?? [])[0];
          if (file) onPickFile(file);
        }}
        onKeyDown={(e) => {
          if (onKeyDownBefore?.(e)) return;
          const accion = accionDeAtajo(e);
          if (accion) {
            e.preventDefault();
            format(accion);
            return;
          }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSend();
          }
        }}
      />
      <div className={styles.composerBar}>
        <div className={`${styles.composerBarLeft} ${masAbierto ? styles.composerMasAbierto : ""}`}>
          <span className={styles.menuAnchor} ref={adjuntarRef}>
            <button
              type="button"
              className={`${styles.toolBtn} ${adjuntarAbierto ? styles.toolBtnOn : ""} ${styles.tipUp}`}
              aria-label="Adjuntar o ligar"
              data-tip="Adjuntar o ligar"
              aria-haspopup="menu"
              aria-expanded={adjuntarAbierto}
              onClick={() => setAdjuntarAbierto((v) => !v)}
            >
              <ChatIcon name="clip" size={18} />
            </button>
            {adjuntarAbierto ? (
              <div className={`${styles.menu} ${styles.menuUp} ${s.menuAdjuntar}`} role="menu" aria-label="Adjuntar o ligar" onKeyDown={teclasDelMenu}>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  disabled={uploading}
                  onClick={() => {
                    setAdjuntarAbierto(false);
                    fileInputRef.current?.click();
                  }}
                >
                  <ChatIcon name="image" size={16} />
                  Foto o archivo
                </button>
                {onVideo ? (
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    disabled={uploading}
                    onClick={() => {
                      setAdjuntarAbierto(false);
                      onVideo();
                    }}
                  >
                    <ChatIcon name="camera" size={16} />
                    Mensaje de video
                  </button>
                ) : null}
                {LIGAS.map((l) => (
                  <button
                    key={l.kind}
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={() => {
                      setAdjuntarAbierto(false);
                      onOpenEntityPicker(l.kind);
                    }}
                  >
                    <ChatIcon name={l.icono} size={16} />
                    {l.texto}
                  </button>
                ))}
              </div>
            ) : null}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            hidden
            onChange={(e) => {
              onPickFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.composerExtra} ${formatOpen ? styles.toolBtnOn : ""} ${styles.tipUp}`}
            aria-label="Formato del texto"
            aria-pressed={formatOpen}
            data-tip="Formato del texto"
            onClick={() => setFormatOpen((v) => !v)}
          >
            <ChatIcon name="type" size={18} />
          </button>
          {onMencionar ? (
            <button
              type="button"
              className={`${styles.toolBtn} ${styles.composerExtra} ${styles.tipUp}`}
              aria-label="Mencionar a alguien"
              data-tip="Mencionar a alguien"
              onClick={onMencionar}
            >
              <ChatIcon name="at" size={18} />
            </button>
          ) : null}
          <span className={styles.emojiAnchor}>
            <button
              ref={emojiBtnRef}
              type="button"
              className={`${styles.toolBtn} ${emojiOpen ? styles.toolBtnOn : ""} ${styles.tipUp}`}
              aria-label="Emojis y stickers"
              data-tip="Emojis y stickers"
              aria-haspopup="dialog"
              aria-expanded={emojiOpen}
              onClick={onToggleEmoji}
            >
              <ChatIcon name="smile" size={18} />
            </button>
            {emojiOpen ? (
              <EmojiPicker
                title={variant === "thread" ? "Emojis y stickers del hilo" : "Emojis y stickers"}
                className={styles.composerPickerPos}
                returnFocusTo={emojiBtnRef}
                onSelect={(emoji) => {
                  textareaRef.current?.insertText(emoji);
                  textareaRef.current?.focus();
                }}
                onSticker={onSticker}
                propios={stickersPropios}
                onClose={onCloseEmoji}
              />
            ) : null}
          </span>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.composerMas} ${masAbierto ? styles.toolBtnOn : ""}`}
            aria-label={masAbierto ? "Menos opciones" : onMencionar ? "Más opciones: formato y mencionar" : "Más opciones: formato"}
            aria-expanded={masAbierto}
            onClick={() => setMasAbierto((v) => !v)}
          >
            <ChatIcon name={masAbierto ? "x" : "plus"} size={18} />
          </button>
        </div>
        <span className={styles.composerHint}>{hint}</span>
        <button
          type="button"
          className={`${styles.sendBtn} ${destino ? styles.sendBtnDestino : ""} ${styles.tipLeft} ${styles.tipUp}`}
          aria-label={destino ? `${destino}: ${sendLabel}` : sendLabel}
          data-tip={sendLabel}
          disabled={sendDisabled}
          onClick={onSend}
        >
          {destino ? <span>{destino}</span> : null}
          <ChatIcon name="send" size={16} />
        </button>
      </div>
    </div>
  );
}
