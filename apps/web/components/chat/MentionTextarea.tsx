"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { applyDisplayEdit, insertTokenAt, mentionAtCaret, toDisplay } from "@/lib/chat-mentions";
import styles from "./MentionTextarea.module.css";

export type MentionTextareaHandle = {
  focus: () => void;
  /** Inserta texto plano (un emoji, por ejemplo) donde está el cursor. */
  insertText: (text: string) => void;
  /**
   * Inserta una liga o mención (`[…](…)`) donde está el cursor, devuelve el foco y deja el cursor
   * justo detrás, para seguir escribiendo. `desde` y `hasta` (texto visible) dicen qué se reemplaza: lo escrito
   * después de la @.
   */
  insertarToken: (token: string, opts?: { desde?: number; hasta?: number }) => void;
  /** Texto visible, como lo ve quien escribe. */
  getTexto: () => string;
  /** Markdown guardado, por si el padre lo necesita fuera del estado. */
  getMarkup: () => string;
  /** Selección actual en coordenadas del texto visible. */
  getSelection: () => { start: number; end: number };
  /** Selección a reponer en cuanto el texto visible cambie (la usa la barra de formato). */
  selectAfterChange: (start: number, end: number) => void;
};

type Props = {
  /** Markdown guardado — el formato que viaja a la API, sin tocar. */
  value: string;
  onChange: (markup: string) => void;
  onKeyDown?: (e: ReactKeyboardEvent<HTMLTextAreaElement>) => void;
  onPaste?: (e: ReactClipboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  /** Clase del `textarea` — la hereda del compositor que lo usa. */
  className?: string;
  /** Crece con el texto hasta el `max-height` de su clase (el compositor), como WhatsApp. */
  autoGrow?: boolean;
  "aria-label"?: string;
  id?: string;
};

/**
 * Propiedades que el espejo copia del `textarea` para que cada carácter caiga en
 * el mismo píxel. Se copian en vez de duplicarse en CSS porque el compositor del
 * canal y el del hilo traen su propia clase y su propio relleno.
 */
const METRICAS = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontVariant",
  "letterSpacing",
  "wordSpacing",
  "lineHeight",
  "textTransform",
  "textIndent",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "boxSizing",
] as const;

/**
 * Compositor con menciones en pastilla.
 *
 * El `textarea` conserva el texto **visible** (`@Adam Pozo`, `AN-0015 · …`) y el
 * markdown guardado vive en el estado del padre. Encima se pinta un espejo con
 * las mismas métricas que dibuja el fondo redondeado de cada mención; el
 * `textarea` va con la tinta transparente y el cursor visible, así que el
 * cuidado de la selección, el IME, el deshacer y el lector de pantalla siguen
 * siendo los nativos.
 *
 * La pastilla se borra como una unidad: eso pasa en `applyDisplayEdit`, que
 * expande cualquier borrado que roce una mención al token entero.
 */
const MentionTextarea = forwardRef<MentionTextareaHandle, Props>(function MentionTextarea(
  {
    value,
    onChange,
    onKeyDown,
    onPaste,
    placeholder,
    rows = 2,
    disabled,
    className,
    autoGrow,
    id,
    "aria-label": ariaLabel,
  },
  ref,
) {
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const espejoRef = useRef<HTMLDivElement | null>(null);
  const caretPendiente = useRef<number | null>(null);
  const seleccionPendiente = useRef<{ start: number; end: number } | null>(null);
  const [aviso, setAviso] = useState("");

  const display = useMemo(() => toDisplay(value), [value]);

  // El espejo hereda tipografía y relleno del textarea real: sin esto, el texto
  // pintado y el texto escrito se separan en cuanto cambia un padding.
  const sincronizarMetricas = useCallback(() => {
    const area = areaRef.current;
    const espejo = espejoRef.current;
    if (!area || !espejo || typeof window.getComputedStyle !== "function") return;
    const cs = window.getComputedStyle(area);
    const destino = espejo.style as unknown as Record<string, string>;
    for (const prop of METRICAS) {
      const valor = cs[prop];
      if (typeof valor === "string" && valor) destino[prop] = valor;
    }
    // Con texto largo el textarea saca barra de desplazamiento y su renglón se angosta; el espejo no
    // la tiene. Sin este relleno extra cortan las líneas en otro punto y el texto se encima.
    const px = (v: string) => Number.parseFloat(v) || 0;
    const barra = Math.max(
      0,
      area.offsetWidth - area.clientWidth - px(cs.borderLeftWidth) - px(cs.borderRightWidth),
    );
    if (barra > 0) espejo.style.paddingRight = `${px(cs.paddingRight) + barra}px`;
    espejo.scrollTop = area.scrollTop;
  }, []);

  /** Alto según el contenido, con el tope del `max-height` de la clase. */
  const ajustarAlto = useCallback(() => {
    const area = areaRef.current;
    if (!autoGrow || !area || typeof window.getComputedStyle !== "function") return;
    const cs = window.getComputedStyle(area);
    const px = (v: string) => Number.parseFloat(v) || 0;
    area.style.height = "auto";
    const borde = px(cs.borderTopWidth) + px(cs.borderBottomWidth);
    const relleno = px(cs.paddingTop) + px(cs.paddingBottom);
    const alto = cs.boxSizing === "border-box" ? area.scrollHeight + borde : area.scrollHeight - relleno;
    area.style.height = `${Math.max(alto, 0)}px`;
  }, [autoGrow]);

  useLayoutEffect(() => {
    sincronizarMetricas();
    if (typeof window === "undefined") return;
    window.addEventListener("resize", sincronizarMetricas);
    return () => window.removeEventListener("resize", sincronizarMetricas);
  }, [sincronizarMetricas]);

  // Cada cambio de texto puede sacar o quitar la barra y mover el renglón: alto, métricas y scroll.
  useLayoutEffect(() => {
    ajustarAlto();
    sincronizarMetricas();
  }, [display.text, ajustarAlto, sincronizarMetricas]);

  // Reponer el cursor: React reescribe el valor entero del textarea y sin esto
  // el cursor salta al final en cuanto se escribe en medio de una frase.
  useLayoutEffect(() => {
    const area = areaRef.current;
    const sel = seleccionPendiente.current;
    seleccionPendiente.current = null;
    if (area && sel) {
      caretPendiente.current = null;
      const largo = area.value.length;
      area.setSelectionRange(Math.min(sel.start, largo), Math.min(sel.end, largo));
      return;
    }
    const pos = caretPendiente.current;
    caretPendiente.current = null;
    if (!area || pos == null) return;
    const limite = Math.min(pos, area.value.length);
    if (area.selectionStart !== limite || area.selectionEnd !== limite) {
      area.setSelectionRange(limite, limite);
    }
  }, [display.text]);

  // El aviso al lector de pantalla se limpia solo; si se queda, lo repite al
  // siguiente cambio de foco y estorba.
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 2500);
    return () => clearTimeout(t);
  }, [aviso]);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => areaRef.current?.focus(),
      getMarkup: () => value,
      getTexto: () => display.text,
      getSelection: () => {
        const area = areaRef.current;
        const start = area?.selectionStart ?? display.text.length;
        return { start, end: area?.selectionEnd ?? start };
      },
      selectAfterChange: (start: number, end: number) => {
        seleccionPendiente.current = { start, end };
      },
      insertText: (texto: string) => {
        const area = areaRef.current;
        const caret = area?.selectionStart ?? display.text.length;
        const fin = area?.selectionEnd ?? caret;
        const siguiente = display.text.slice(0, caret) + texto + display.text.slice(fin);
        const res = applyDisplayEdit({
          markup: value,
          prevDisplay: display.text,
          nextDisplay: siguiente,
          caret: caret + texto.length,
        });
        caretPendiente.current = res.caret;
        onChange(res.markup);
      },
      insertarToken: (token: string, opts?: { desde?: number; hasta?: number }) => {
        const area = areaRef.current;
        // El textarea guarda su selección aunque el selector se haya llevado el foco.
        const inicio = opts?.desde ?? area?.selectionStart ?? display.text.length;
        const fin = opts?.hasta ?? area?.selectionEnd ?? inicio;
        const res = insertTokenAt(value, inicio, fin, token);
        caretPendiente.current = res.caret;
        onChange(res.markup);
        // El selector se cierra en este mismo clic: el foco vuelve aquí en el siguiente cuadro, con el
        // cursor detrás de la liga (antes se quedaba en el <body> y lo tecleado no llegaba a ningún lado).
        const devolverFoco = () => {
          const el = areaRef.current;
          if (!el) return;
          el.focus();
          const pos = Math.min(res.caret, el.value.length);
          el.setSelectionRange(pos, pos);
        };
        if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
          window.requestAnimationFrame(devolverFoco);
        } else {
          devolverFoco();
        }
      },
    }),
    [value, display.text, onChange],
  );

  const alEscribir = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    // Anunciar la mención antes de que desaparezca: el borrado lo hace el
    // manejador de cambio, que se la lleva entera.
    if (e.key === "Backspace" || e.key === "Delete") {
      const area = e.currentTarget;
      const inicio = area.selectionStart ?? 0;
      const fin = area.selectionEnd ?? inicio;
      const objetivo =
        inicio !== fin
          ? mentionAtCaret(value, inicio, fin)
          : e.key === "Backspace"
            ? mentionAtCaret(value, inicio, inicio)
            : mentionAtCaret(value, inicio, inicio + 1);
      if (objetivo) setAviso(`Mención ${objetivo.label} eliminada`);
    }
    onKeyDown?.(e);
  };

  const nodos = useMemo<ReactNode[]>(() => {
    const out: ReactNode[] = [];
    let cursor = 0;
    display.mentions.forEach((m, i) => {
      if (m.start > cursor) out.push(display.text.slice(cursor, m.start));
      out.push(
        <span
          key={`m-${i}`}
          className={`${styles.pill} ${m.kind === "user" ? styles.pillUser : styles.pillEntity}`}
          title={m.label}
        >
          {m.display}
        </span>,
      );
      cursor = m.end;
    });
    if (cursor < display.text.length) out.push(display.text.slice(cursor));
    // Ancla sin ancho: mantiene el alto del último renglón cuando termina en salto.
    out.push("​");
    return out;
  }, [display]);

  return (
    <div className={styles.wrap}>
      <div ref={espejoRef} className={styles.mirror} aria-hidden="true">
        {nodos}
      </div>
      <textarea
        ref={areaRef}
        id={id}
        aria-label={ariaLabel}
        className={`${className ?? ""} ${styles.input}`.trim()}
        placeholder={placeholder}
        rows={rows}
        disabled={disabled}
        value={display.text}
        spellCheck
        onChange={(e) => {
          const el = e.currentTarget;
          const siguiente = el.value;
          const caret = el.selectionStart ?? siguiente.length;
          const res = applyDisplayEdit({
            markup: value,
            prevDisplay: display.text,
            nextDisplay: siguiente,
            caret,
          });
          caretPendiente.current = res.caret;
          if (res.removed.length) {
            setAviso(`Mención ${res.removed.map((m) => m.label).join(", ")} eliminada`);
          }
          onChange(res.markup);
        }}
        onKeyDown={alEscribir}
        onPaste={onPaste}
        onScroll={(e) => {
          const espejo = espejoRef.current;
          if (espejo) espejo.scrollTop = e.currentTarget.scrollTop;
        }}
      />
      <span className={styles.announce} role="status" aria-live="polite">
        {aviso}
      </span>
    </div>
  );
});

export default MentionTextarea;
