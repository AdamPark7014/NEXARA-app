"use client";

import { useEffect, useRef, useState } from "react";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import styles from "./chat-v2.module.css";
import s from "./chat-info.module.css";
import { Avatar, MonoCanal, type EstadoPunto } from "./ChatAtoms";
import { ChatIcon } from "./ChatIcons";
import { formatClock, readableChatPreview } from "./chat-utils";
import { horaDeFila } from "./chat-visual";
import { highlightMatches } from "./rich-text";
import { useLlamadas } from "@/components/llamadas/LlamadasProvider";
import type { Channel, Message, SearchScope } from "./types";

/** Ids que une el botón «Fijados» con la vista que muestra u oculta. */
export const PANEL_IDS = {
  messages: "chat-panel-messages",
  pins: "chat-panel-pins",
} as const;

type Props = {
  detail: Channel | null;
  /** Presencia de la otra persona en un mensaje directo. */
  peerEstado: EstadoPunto;
  infoOpen: boolean;
  onToggleInfo: () => void;
  showPins: boolean;
  onTogglePins: () => void;
  pinnedCount: number;
  soundOn: boolean;
  onToggleSound: () => void;
  notifyOn: boolean;
  onToggleNotify: () => void;
  onToggleMute: () => void;
  canLeave: boolean;
  onLeave: () => void;
  onSaveTopic: (topic: string) => void;
  searchOpen: boolean;
  onSearchOpen: (open: boolean) => void;
  searchQ: string;
  onSearch: (q: string) => void;
  searchScope: SearchScope;
  onSearchScope: (scope: SearchScope) => void;
  searchHits: Message[];
  onPickHit: (hit: Message) => void;
  onMobileBack: () => void;
};

/**
 * Encabezado de la conversación: cara del canal, nombre, «13 personas · tema» (el tema se edita ahí
 * mismo) y las acciones buscar, fijados, panel de detalles y «Más». La búsqueda se despliega debajo.
 */
export default function ChannelHeaderV2({
  detail,
  peerEstado,
  infoOpen,
  onToggleInfo,
  showPins,
  onTogglePins,
  pinnedCount,
  soundOn,
  onToggleSound,
  notifyOn,
  onToggleNotify,
  onToggleMute,
  canLeave,
  onLeave,
  onSaveTopic,
  searchOpen,
  onSearchOpen,
  searchQ,
  onSearch,
  searchScope,
  onSearchScope,
  searchHits,
  onPickHit,
  onMobileBack,
}: Props) {
  /** Teléfono: el encabezado cabe en un renglón; fijados y detalles pasan al menú «Más». */
  const movil = useAnchoMenorQue(641);
  const chico = useAnchoMenorQue(380);
  const readOnly = Boolean(detail?.readOnly);
  const isDirect = detail?.kind === "DIRECT";
  const [editingTopic, setEditingTopic] = useState(false);
  const [topicDraft, setTopicDraft] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setEditingTopic(false);
    setMenuOpen(false);
  }, [detail?.id]);

  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']")?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !menuBtnRef.current?.contains(t)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const startTopicEdit = () => {
    if (readOnly) return;
    setTopicDraft(detail?.topic ?? "");
    setEditingTopic(true);
  };
  const commitTopic = () => {
    setEditingTopic(false);
    if (topicDraft.trim() !== (detail?.topic ?? "").trim()) onSaveTopic(topicDraft.trim());
  };

  const cerrarBusqueda = () => {
    onSearch("");
    onSearchOpen(false);
  };

  const menuItem = (label: string, icono: Parameters<typeof ChatIcon>[0]["name"], onClick: () => void, danger = false) => (
    <button
      type="button"
      role="menuitem"
      className={`${styles.menuItem} ${danger ? styles.menuItemDanger : ""}`}
      onClick={() => {
        setMenuOpen(false);
        onClick();
      }}
      onKeyDown={(e) => {
        const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role='menuitem']") ?? []);
        const i = items.indexOf(e.currentTarget);
        if (e.key === "ArrowDown") {
          e.preventDefault();
          items[(i + 1) % items.length]?.focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          items[(i - 1 + items.length) % items.length]?.focus();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          setMenuOpen(false);
          menuBtnRef.current?.focus();
        }
      }}
    >
      <ChatIcon name={icono} size={16} />
      {label}
    </button>
  );

  // Llamar (16-12-2026): en mensajes directos a la otra persona; en grupos de hasta 12, a todos. Si hay un cliente en
  // la conversación no se llama (Adam, 18-12-2026: llamada grupal solo entre trabajadores; al cliente se le invita aparte).
  const llamadas = useLlamadas();
  const aQuien = (() => {
    if (!llamadas?.modulo?.activo || !detail || readOnly || detail.supervised || detail.conCliente) return [] as number[];
    if (isDirect) return detail.peer?.id ? [detail.peer.id] : [];
    const ids = (detail.members ?? []).map((m) => m.id);
    return ids.length > 1 && ids.length <= 12 ? ids : [];
  })();
  const puedeLlamar = aQuien.length > 0 && !llamadas?.enLlamada;

  const personas = typeof detail?.memberCount === "number" ? detail.memberCount : null;
  const cuentaPersonas = personas == null ? "" : isDirect ? "Mensaje directo" : `${personas} ${personas === 1 ? "persona" : "personas"}`;
  const tema = detail?.topic || detail?.description || "";
  const verInfo = isDirect ? "Ver la info del contacto" : "Ver la info del grupo";
  /** Teléfono: foto, nombre y tema se tocan como uno solo. El tema se cambia desde «Más». */
  const enUnToque = movil && !editingTopic;
  // El tema solo acompaña si cabe entero; si no, queda en la info del grupo, a un toque. Cortado con «…» no decía nada.
  const cuentaYTema = [cuentaPersonas, tema].filter(Boolean).join(" · ");
  const segundo = cuentaPersonas && cuentaYTema.length > (chico ? 24 : 30) ? cuentaPersonas : cuentaYTema;
  const cara = !detail ? (
    <span className={s.lugarCara} aria-hidden="true" />
  ) : isDirect ? (
    <Avatar
      user={{ id: detail.peer?.id ?? detail.id, nombre: detail.name, avatarUrl: detail.peer?.avatarUrl }}
      size={40}
      estado={peerEstado}
    />
  ) : (
    <MonoCanal canal={detail} className={styles.cvMono} />
  );
  const marcas = (
    <>
      {detail?.kind === "PRIVATE" ? (
        <span title="Canal privado" role="img" aria-label="Canal privado" style={{ display: "inline-flex", color: "var(--ui-fg-3)" }}>
          <ChatIcon name="lock" size={13} />
        </span>
      ) : null}
      {detail?.supervised ? (
        <span className={styles.supervisaPill} title="Vista de supervisión (solo lectura)">
          Supervisión
        </span>
      ) : null}
    </>
  );

  return (
    <>
      <header className={styles.cvHead}>
        <button type="button" className={`${styles.iconBtn} ${styles.cvBack}`} aria-label="Volver a la lista de conversaciones" onClick={onMobileBack}>
          <ChatIcon name="left" size={20} />
        </button>
        {enUnToque ? (
          <>
            <h2 className="ui-sr-only">{detail?.name ?? "Abriendo la conversación"}</h2>
            <button type="button" className={s.tocaTodo} title={verInfo} disabled={!detail} onClick={onToggleInfo}>
              {cara}
              <span className={s.textos}>
                <span className={styles.cvNombre}>
                  <span>{detail?.name ?? "…"}</span>
                  {chico ? null : marcas}
                </span>
                {/* En un teléfono chico el candado va en el segundo renglón: junto al nombre lo partía en dos. */}
                <span className={s.segundo} title={tema || undefined}>
                  {segundo || "\u00a0"} {chico ? marcas : null}
                </span>
              </span>
            </button>
          </>
        ) : null}
        {/* Tocar la foto o el nombre abre la info, como en WhatsApp. Con teclado basta el nombre. */}
        {enUnToque ? null : detail ? (
          <button type="button" className={s.tocaCara} tabIndex={-1} aria-hidden="true" onClick={onToggleInfo}>
            {cara}
          </button>
        ) : (
          cara
        )}
        {enUnToque ? null : (
          <div className={styles.cvTitulo}>
            <h2 className={styles.cvNombre}>
              <span>
                {/* Mientras llega, el mismo botón apagado: el encabezado no cambia de alto. */}
                <button type="button" className={s.tocaNombre} title={verInfo} disabled={!detail} onClick={onToggleInfo}>
                  {detail?.name ?? "…"}
                </button>
              </span>
              {marcas}
            </h2>
            <div className={styles.cvSub}>
              {cuentaPersonas ? <span>{cuentaPersonas}</span> : null}
              {cuentaPersonas && (tema || !readOnly) ? <span aria-hidden="true">·</span> : null}
              {editingTopic ? (
                <input
                  className={styles.temaInput}
                  aria-label="Tema del canal"
                  value={topicDraft}
                  autoFocus
                  maxLength={250}
                  placeholder="Escribe el tema del canal"
                  onChange={(e) => setTopicDraft(e.target.value)}
                  onBlur={commitTopic}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      commitTopic();
                    } else if (e.key === "Escape") {
                      e.stopPropagation();
                      setEditingTopic(false);
                    }
                  }}
                />
              ) : readOnly ? (
                <span className={styles.cvTema}>{tema || "Sin tema"}</span>
              ) : (
                <button
                  type="button"
                  className={tema ? styles.cvTema : `${styles.cvTema} ${styles.cvTemaVacio}`}
                  style={detail ? undefined : { visibility: "hidden" }}
                  onClick={startTopicEdit}
                  aria-label={detail?.topic ? `Tema: ${detail.topic}. Editar tema` : "Añadir tema"}
                  title={detail?.topic || detail?.description || undefined}
                >
                  <span className={styles.cvTemaTxt} title={tema || undefined}>
                    {tema || "Añadir tema…"}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        <div className={styles.cvAcciones}>
          {puedeLlamar ? (
            <>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={isDirect ? `Llamar a ${detail?.name ?? ""}` : "Llamar al grupo"}
                data-tip={isDirect ? "Llamar" : "Llamar al grupo"}
                onClick={() => void llamadas?.llamar(aQuien, false)}
              >
                <ChatIcon name="phone" size={18} />
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={isDirect ? `Videollamada con ${detail?.name ?? ""}` : "Videollamada con el grupo"}
                data-tip="Videollamada"
                onClick={() => void llamadas?.llamar(aQuien, true)}
              >
                <ChatIcon name="video" size={18} />
              </button>
            </>
          ) : null}
          <button
            type="button"
            className={`${styles.iconBtn} ${searchOpen ? styles.iconBtnOn : ""}`}
            aria-label="Buscar en el canal"
            aria-pressed={searchOpen}
            data-tip="Buscar en el canal"
            onClick={() => (searchOpen ? cerrarBusqueda() : onSearchOpen(true))}
          >
            <ChatIcon name="search" size={18} />
          </button>
          {movil ? null : (
            <>
              <button
                type="button"
                className={`${styles.iconBtn} ${showPins ? styles.iconBtnOn : ""}`}
                aria-label={pinnedCount > 0 ? `Fijados, ${pinnedCount}` : "Fijados"}
                aria-pressed={showPins}
                aria-controls={showPins ? PANEL_IDS.pins : undefined}
                data-tip="Mensajes fijados"
                onClick={onTogglePins}
              >
                <ChatIcon name="pushpin" size={18} />
              </button>
              <button
                type="button"
                className={`${styles.iconBtn} ${styles.iconBtnLine} ${infoOpen ? styles.iconBtnOn : ""}`}
                aria-label={isDirect ? "Info del contacto" : "Info del grupo"}
                aria-pressed={infoOpen}
                data-tip={isDirect ? "Info del contacto" : "Info del grupo"}
                onClick={onToggleInfo}
              >
                <ChatIcon name="sidebar" size={18} />
              </button>
            </>
          )}
          <div className={styles.menuAnchor}>
            <button
              ref={menuBtnRef}
              type="button"
              className={`${styles.iconBtn} ${menuOpen ? styles.iconBtnOn : ""} ${styles.tipLeft}`}
              aria-label="Más opciones del canal"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              data-tip="Más opciones"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <ChatIcon name="more" size={18} />
            </button>
            {menuOpen ? (
              <div ref={menuRef} className={styles.menu} role="menu" aria-label="Opciones del canal">
                {movil ? (
                  <>
                    {menuItem(pinnedCount > 0 ? `Mensajes fijados (${pinnedCount})` : "Mensajes fijados", "pushpin", onTogglePins)}
                    {menuItem(isDirect ? "Info del contacto" : "Info del grupo", "sidebar", onToggleInfo)}
                    {detail && !readOnly ? menuItem(detail.topic ? "Cambiar el tema" : "Añadir tema", "edit", startTopicEdit) : null}
                    <div className={styles.menuSep} role="separator" />
                  </>
                ) : null}
                {!readOnly
                  ? menuItem(detail?.muted ? "Reactivar avisos del canal" : "Silenciar canal", detail?.muted ? "bell" : "bellOff", onToggleMute)
                  : null}
                {menuItem(soundOn ? "Desactivar sonido" : "Activar sonido", soundOn ? "volumeOff" : "volume", onToggleSound)}
                {menuItem(
                  notifyOn ? "Desactivar avisos del navegador" : "Activar avisos del navegador",
                  notifyOn ? "bellOff" : "bell",
                  onToggleNotify,
                )}
                {canLeave && !isDirect ? (
                  <>
                    <div className={styles.menuSep} role="separator" />
                    {menuItem("Salir del grupo", "logout", onLeave, true)}
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {searchOpen ? (
        <div className={styles.buscaBarra}>
          <div className={styles.buscaCampo}>
            <ChatIcon name="search" size={16} />
            <input
              autoFocus
              aria-label={searchScope === "all" ? "Buscar en todos los canales" : "Buscar en el canal"}
              placeholder={searchScope === "all" ? "Buscar en todos los canales" : "Buscar en el canal"}
              value={searchQ}
              onChange={(e) => onSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  cerrarBusqueda();
                } else if (e.key === "Enter" && searchHits[0]) {
                  e.preventDefault();
                  onPickHit(searchHits[0]);
                }
              }}
            />
          </div>
          <div className={styles.buscaAmbito} role="group" aria-label="Dónde buscar">
            <button
              type="button"
              className={`${styles.filtro} ${searchScope === "channel" ? styles.filtroOn : ""}`}
              aria-pressed={searchScope === "channel"}
              onClick={() => onSearchScope("channel")}
            >
              Este canal
            </button>
            <button
              type="button"
              className={`${styles.filtro} ${searchScope === "all" ? styles.filtroOn : ""}`}
              aria-pressed={searchScope === "all"}
              onClick={() => onSearchScope("all")}
            >
              Todos los canales
            </button>
          </div>
          <button type="button" className={styles.iconBtn} aria-label="Cerrar la búsqueda" onClick={cerrarBusqueda}>
            <ChatIcon name="x" size={16} />
          </button>
          {searchQ.length > 0 ? (
            <div className={styles.buscaPanel} role="region" aria-label="Resultados de búsqueda">
              {searchQ.trim().length < 2 ? (
                <div className={styles.buscaNota}>Escribe al menos 2 letras.</div>
              ) : searchHits.length === 0 ? (
                <div className={styles.buscaNota}>Sin resultados para «{searchQ.trim()}».</div>
              ) : (
                searchHits.map((h) => (
                  <button key={h.id} type="button" className={styles.hallazgo} onClick={() => onPickHit(h)}>
                    <span className={styles.hallazgoMeta}>
                      <strong>{h.author.nombre}</strong>
                      {h.channel && searchScope === "all" ? (
                        <span>
                          {h.channel.kind === "PUBLIC" ? "#" : ""}
                          {h.channel.name}
                        </span>
                      ) : null}
                      <span title={formatClock(h.createdAt)}>
                        {horaDeFila(h.createdAt)} {formatClock(h.createdAt)}
                      </span>
                      {h.parentId ? <span>en un hilo</span> : null}
                    </span>
                    {h.replyTo?.deleted ? <span className={styles.replyCite}>Mensaje eliminado</span> : null}
                    <span className={styles.hallazgoCuerpo}>{highlightMatches(readableChatPreview(h.body), searchQ)}</span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
