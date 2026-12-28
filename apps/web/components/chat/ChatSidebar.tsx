"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import styles from "./chat-v2.module.css";
import { Avatar, CanalesCargando, MonoCanal, type EstadoPunto } from "./ChatAtoms";
import { ChatIcon } from "./ChatIcons";
import { SECTIONS_KEY, formatClock, loadJson, readableChatPreview, saveJson } from "./chat-utils";
import { agruparConversaciones, horaDeFila, vistaPreviaDeFila, type FiltroLista } from "./chat-visual";
import { highlightMatches } from "./rich-text";
import type { Channel, Message } from "./types";
import Presencia from "@/components/asistente/Presencia";
import a from "./asistente-chat.module.css";

export type SectionId = "fijados" | "recientes" | "clientes" | "proyectos" | "supervision" | "anteriores";

/** Supervisión y Anteriores empiezan plegadas: la lista enseña solo lo que se está usando (Adam, 12-12-2026). */
const PLEGADAS_DE_INICIO: Partial<Record<SectionId, boolean>> = { supervision: true, anteriores: true };

type Props = {
  /** Todas las conversaciones de la persona; aquí se filtran y se agrupan. */
  channels: Channel[];
  activeId: number | null;
  loading: boolean;
  /** La lista no llegó: se dice aquí también, que en teléfono es lo único que se ve. */
  falla?: { mensaje: string; reintentar: () => void } | null;
  presence: Record<number, "online" | "away">;
  starredIds: number[];
  filtro: FiltroLista;
  onFiltro: (f: FiltroLista) => void;
  /** Lo escrito en «Buscar conversación o mensaje». */
  consulta: string;
  onConsulta: (value: string) => void;
  /** Mensajes de todos los canales que coinciden con la búsqueda. */
  hallazgos: Message[];
  buscandoMensajes: boolean;
  onPickHit: (hit: Message) => void;
  onSelect: (id: number) => void;
  onToggleStar: (id: number) => void;
  onNewChannel: () => void;
  onNewDm: () => void;
  /** Tocar la foto de una fila: la ficha de la persona o la info del grupo. */
  onFoto?: (c: Channel) => void;
  /** «@ Menciones»: los mensajes donde me arrobaron. `null`: el API todavía no las da. */
  menciones?: { abiertas: boolean; onAbrir: () => void; lista: Message[]; cargando: boolean; error: string | null; hayMas: boolean; onMas: () => void } | null;
  /** El chat privado con Nexi, fijado arriba de todo. `null`: está apagado o aún no se sabe. */
  asistente?: { abierto: boolean; onAbrir: () => void } | null;
};

function badgeText(n: number) {
  return n > 99 ? "99+" : String(n);
}

function estadoDe(c: Channel, presence: Props["presence"]): EstadoPunto {
  if (c.kind !== "DIRECT" || !c.peer) return null;
  const p = presence[c.peer.id];
  return p === "online" ? "ok" : p === "away" ? "warn" : "off";
}

const FILTROS: Array<{ id: FiltroLista; etiqueta: string }> = [
  { id: "todos", etiqueta: "Todos" },
  { id: "noleidos", etiqueta: "No leídos" },
  { id: "directos", etiqueta: "Directos" },
  { id: "canales", etiqueta: "Canales" },
];

/** Un mensaje encontrado (búsqueda o mención): quién, dónde, cuándo y qué dice. Tocarlo lleva a él. */
function Hallazgo({ h, consulta, onPickHit }: { h: Message; consulta: string; onPickHit: (hit: Message) => void }) {
  return (
    <button type="button" className={styles.hallazgo} onClick={() => onPickHit(h)}>
      <span className={styles.hallazgoMeta}>
        <strong>{h.author.nombre}</strong>
        {h.channel ? (
          <span>
            {h.channel.kind === "PUBLIC" ? "#" : ""}
            {h.channel.name}
          </span>
        ) : null}
        <span>{horaDeFila(h.createdAt)}</span>
        {h.parentId ? <span>en un hilo</span> : null}
      </span>
      <span className={styles.hallazgoCuerpo}>{highlightMatches(readableChatPreview(h.body), consulta)}</span>
    </button>
  );
}

function ListaMenciones({ lista, cargando, error, hayMas, onMas, onPickHit }: NonNullable<Props["menciones"]> & Pick<Props, "onPickHit">) {
  return (
    <nav className={styles.listScroll} aria-label="Mensajes donde te mencionaron">
      {lista.map((h) => (
        <Hallazgo key={h.id} h={h} consulta="" onPickHit={onPickHit} />
      ))}
      {error ? (
        <div className={styles.listaFalla} role="alert">
          <span>{error}</span>
          <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={onMas}>
            Reintentar
          </button>
        </div>
      ) : cargando ? (
        <div className={styles.listaNota} role="status">
          Cargando…
        </div>
      ) : lista.length === 0 ? (
        <div className={styles.listaVacia}>
          <strong>Nadie te ha mencionado</strong>
          Cuando alguien escriba tu nombre con @, el mensaje sale aquí.
        </div>
      ) : hayMas ? (
        <button type="button" className={styles.verMas} onClick={onMas}>
          Ver más
        </button>
      ) : null}
    </nav>
  );
}

/**
 * Sección plegable. Plegada, sigue enseñando la conversación abierta y las que tienen pendientes:
 * lo no leído nunca se esconde.
 */
function Grupo({
  titulo,
  icono,
  plegado,
  onToggle,
  filas,
  activeId,
  renderFila,
}: {
  titulo: string;
  icono?: ReactNode;
  plegado: boolean;
  onToggle: () => void;
  filas: Channel[];
  activeId: number | null;
  renderFila: (c: Channel) => ReactNode;
}) {
  const baseId = useId();
  const visibles = plegado ? filas.filter((c) => c.id === activeId || (c.unreadCount ?? 0) > 0) : filas;
  const ocultos = filas.length - visibles.length;
  return (
    <div role="group" aria-labelledby={`${baseId}-h`}>
      <div className={styles.grupo}>
        <button
          id={`${baseId}-h`}
          type="button"
          className={styles.grupoBtn}
          aria-expanded={!plegado}
          aria-controls={`${baseId}-l`}
          onClick={onToggle}
        >
          {icono}
          <span>{titulo}</span>
          {plegado && ocultos > 0 ? (
            <span className={styles.grupoCuenta} aria-label={`${ocultos} ocultos`}>
              +{ocultos}
            </span>
          ) : null}
        </button>
      </div>
      {/* Tarjeta agrupada con divisiones (estilo de listas v4); plegada y sin nada que enseñar, no queda una tarjeta vacía. */}
      <ul id={`${baseId}-l`} className={visibles.length > 0 ? `${styles.lista} ${styles.tarjetaLista}` : styles.lista}>
        {visibles.map(renderFila)}
      </ul>
    </div>
  );
}

/**
 * Lista de conversaciones de la dirección v2: título «Chat» con el botón de nuevo mensaje, búsqueda
 * (conversaciones y mensajes), fichas Todos · No leídos · Directos · Canales con sus conteos, y las
 * secciones «Fijados» (la estrella de siempre) y «Recientes», cada una plegable. Una fila: cara
 * (mosaico del canal o avatar con su punto), nombre, vista previa, hora y píldora de no leídos.
 */
export default function ChatSidebar({
  channels,
  activeId,
  loading,
  falla = null,
  presence,
  starredIds,
  filtro,
  onFiltro,
  consulta,
  onConsulta,
  hallazgos,
  buscandoMensajes,
  onPickHit,
  onSelect,
  onToggleStar,
  onNewChannel,
  onNewDm,
  asistente = null,
  onFoto,
  menciones = null,
}: Props) {
  const [plegados, setPlegados] = useState<Partial<Record<SectionId, boolean>>>(() =>
    ({ ...PLEGADAS_DE_INICIO, ...loadJson<Partial<Record<SectionId, boolean>>>(SECTIONS_KEY, {}) }),
  );
  const [menuAbierto, setMenuAbierto] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    saveJson(SECTIONS_KEY, plegados);
  }, [plegados]);

  useEffect(() => {
    if (!menuAbierto) return;
    menuRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']")?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !menuBtnRef.current?.contains(t)) setMenuAbierto(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuAbierto]);

  const buscando = consulta.trim().length > 0;
  const grupos = useMemo(
    () => agruparConversaciones(channels, { filtro, consulta, fijadosIds: starredIds }),
    [channels, filtro, consulta, starredIds],
  );
  const estaPlegado = (id: SectionId) => !buscando && Boolean(plegados[id]);
  const alternar = (id: SectionId) => setPlegados((prev) => ({ ...prev, [id]: !prev[id] }));
  const hayConversaciones = grupos.fijados.length + grupos.recientes.length + grupos.clientes.length + grupos.proyectos.length + grupos.supervision.length + grupos.anteriores.length > 0;

  const fila = (c: Channel) => {
    const activo = activeId === c.id;
    const sinLeer = c.unreadCount ?? 0;
    const conSinLeer = sinLeer > 0 && !activo;
    const fijado = starredIds.includes(c.id);
    const vista = vistaPreviaDeFila(c.lastMessagePreview ? readableChatPreview(c.lastMessagePreview) : null);
    const hora = horaDeFila(c.lastMessageAt);
    const cara = (
      <span className={styles.filaCara} aria-hidden="true">
        {c.kind === "DIRECT" ? (
          <Avatar
            user={{ id: c.peer?.id ?? c.id, nombre: c.name, avatarUrl: c.peer?.avatarUrl }}
            size={40}
            estado={estadoDe(c, presence)}
          />
        ) : (
          <MonoCanal canal={c} />
        )}
      </span>
    );
    return (
      <li
        key={c.id}
        className={[styles.fila, onFoto ? styles.filaConFoto : "", activo ? styles.filaOn : "", conSinLeer ? styles.filaSinLeer : "", c.muted ? styles.filaMudo : ""]
          .filter(Boolean)
          .join(" ")}
      >
        {/* La foto abre la info y el resto de la fila abre la conversación: dos botones lado a lado, sin encimarse. */}
        {onFoto ? (
          <button
            type="button"
            className={styles.filaFoto}
            aria-label={c.kind === "DIRECT" ? `Ver la ficha de ${c.name}` : `Ver la info de ${c.name}`}
            onClick={() => onFoto(c)}
          >
            {cara}
          </button>
        ) : null}
        <button
          type="button"
          className={styles.filaMain}
          onClick={() => onSelect(c.id)}
          title={vista?.texto ?? c.topic ?? c.name}
          aria-current={activo ? "page" : undefined}
        >
          {/* El nombre sale del contenido visible (axe: el nombre accesible debe contener lo que se ve); lo que no se ve va oculto. */}
          <span className="ui-sr-only">{c.kind === "DIRECT" ? "Mensaje directo con " : "Canal "}</span>
          {onFoto ? null : cara}
          <span className={styles.filaTxt}>
            <span className={styles.filaNombre}>
              <span title={c.name}>
                {c.kind === "DIRECT" ? null : <span aria-hidden="true"># </span>}
                {c.name}
              </span>
              {c.kind === "PRIVATE" ? <ChatIcon name="lock" size={12} /> : null}
              {c.supervised ? <span className={styles.supTag}>Sup</span> : null}
              {c.muted ? <ChatIcon name="bellOff" size={13} /> : null}
            </span>
            {vista ? (
              <span className={styles.filaPrev}>
                {vista.tipo === "voz" ? <ChatIcon name="mic" size={13} /> : null}
                {vista.tipo === "video" ? <ChatIcon name="camera" size={13} /> : null}
                {vista.tipo === "foto" ? <ChatIcon name="image" size={13} /> : null}
                {vista.tipo === "archivo" ? <ChatIcon name="clip" size={13} /> : null}
                <span title={vista.texto}>{vista.texto}</span>
              </span>
            ) : null}
          </span>
          <span className={styles.filaMeta}>
            {hora ? (
              <span className={styles.filaHora} title={c.lastMessageAt ? formatClock(c.lastMessageAt) : undefined}>
                {hora}
              </span>
            ) : null}
            {conSinLeer ? (
              <span className={`${styles.filaBadge} ${c.muted ? styles.filaBadgeMudo : ""}`} aria-hidden="true">
                {badgeText(sinLeer)}
              </span>
            ) : null}
          </span>
          <span className="ui-sr-only">
            {[conSinLeer ? `${sinLeer} sin leer` : null, c.muted ? "silenciado" : null, fijado ? "fijado" : null].filter(Boolean).map((t) => `, ${t}`).join("")}
          </span>
        </button>
        <button
          type="button"
          className={`${styles.filaPin} ${fijado ? styles.filaPinOn : ""}`}
          aria-label={fijado ? `Quitar ${c.name} de fijados` : `Fijar ${c.name}`}
          aria-pressed={fijado}
          title={fijado ? "Quitar de fijados" : "Fijar arriba"}
          onClick={() => onToggleStar(c.id)}
        >
          <ChatIcon name="pushpin" size={14} />
        </button>
      </li>
    );
  };

  // El asistente es una conversación de uno a uno: sale en «Todos» y «Directos», y al buscarlo por su nombre.
  const q = consulta.trim().toLowerCase();
  const asistenteALaVista =
    asistente != null &&
    (filtro === "todos" || filtro === "directos") &&
    (!q || "asistente nexara".includes(q) || "nexara asistente ia".includes(q));

  const nota = useMemo(() => {
    if (loading || falla) return null;
    if (channels.length === 0) {
      return (
        <div className={styles.listaVacia}>
          <strong>Aún no tienes conversaciones</strong>
          Abre un mensaje directo o crea un canal para empezar.
          <div>
            <button type="button" className={`${styles.btn} ${styles.btnPri}`} onClick={onNewDm}>
              Escribir a alguien
            </button>
          </div>
        </div>
      );
    }
    if (!hayConversaciones) {
      return (
        <div className={styles.listaVacia}>
          <strong>{buscando ? "Sin coincidencias" : filtro === "noleidos" ? "Estás al día" : "Nada por aquí"}</strong>
          {buscando
            ? `Ninguna conversación se llama «${consulta.trim()}».`
            : filtro === "noleidos"
              ? "No tienes mensajes sin leer."
              : "Cambia la ficha para ver otras conversaciones."}
        </div>
      );
    }
    return null;
  }, [loading, falla, channels.length, hayConversaciones, buscando, filtro, consulta, onNewDm]);

  return (
    <aside className={styles.sidebar} aria-label="Conversaciones">
      <div className={styles.listHead}>
        <h2 className={styles.listTitle}>Chat</h2>
        <div className={styles.menuAnchor}>
          <button
            ref={menuBtnRef}
            type="button"
            className={styles.nuevoBtn}
            aria-label="Nuevo mensaje"
            aria-haspopup="menu"
            aria-expanded={menuAbierto}
            onClick={() => setMenuAbierto((v) => !v)}
          >
            <ChatIcon name="pencil" size={15} />
            <span aria-hidden="true">Nuevo</span>
          </button>
          {menuAbierto ? (
            <div ref={menuRef} className={styles.menu} role="menu" aria-label="Nuevo mensaje">
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => {
                  setMenuAbierto(false);
                  onNewDm();
                }}
              >
                <ChatIcon name="user" size={16} />
                Mensaje directo
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => {
                  setMenuAbierto(false);
                  onNewChannel();
                }}
              >
                <ChatIcon name="plus" size={16} />
                Crear canal
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className={styles.listSearch}>
        <ChatIcon name="search" size={16} />
        <input
          type="search"
          aria-label="Buscar conversación o mensaje"
          placeholder="Buscar conversación o mensaje"
          value={consulta}
          onChange={(e) => onConsulta(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              const primera = grupos.fijados[0] ?? grupos.recientes[0] ?? grupos.anteriores[0] ?? grupos.supervision[0];
              if (primera) {
                e.preventDefault();
                onSelect(primera.id);
              }
            } else if (e.key === "Escape" && consulta) {
              e.stopPropagation();
              onConsulta("");
            }
          }}
        />
      </div>

      <div className={styles.filtros} role="group" aria-label="Filtrar conversaciones" data-scroll-x>
        {FILTROS.map((f) => {
          const cuenta = f.id === "noleidos" ? grupos.conteos.noleidos : null;
          return (
            <button
              key={f.id}
              type="button"
              className={`${styles.filtro} ${filtro === f.id && !menciones?.abiertas ? styles.filtroOn : ""}`}
              aria-pressed={filtro === f.id && !menciones?.abiertas}
              onClick={() => onFiltro(f.id)}
            >
              {f.etiqueta}
              {cuenta != null && cuenta > 0 ? <b>{cuenta}</b> : null}
            </button>
          );
        })}
        {menciones ? (
          <button
            type="button"
            className={`${styles.filtro} ${menciones.abiertas ? styles.filtroOn : ""}`}
            aria-pressed={menciones.abiertas}
            onClick={menciones.onAbrir}
          >
            @ Menciones
          </button>
        ) : null}
      </div>

      {menciones?.abiertas ? <ListaMenciones {...menciones} onPickHit={onPickHit} /> : null}
      <nav className={styles.listScroll} aria-label="Lista de conversaciones" hidden={menciones?.abiertas}>
        {falla ? (
          <div className={styles.listaFalla} role="alert">
            <strong>No se pudo cargar la lista</strong>
            <span>{falla.mensaje}</span>
            <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={falla.reintentar}>
              Reintentar
            </button>
          </div>
        ) : null}
        {asistenteALaVista && asistente ? (
          <div className={[styles.fila, styles.tarjetaLista, a.filaAsistente, asistente.abierto ? styles.filaOn : ""].filter(Boolean).join(" ")}>
            <button
              type="button"
              className={styles.filaMain}
              onClick={asistente.onAbrir}
              aria-current={asistente.abierto ? "page" : undefined}
            >
              <span className={styles.filaCara} aria-hidden="true">
                <Presencia talla={40} />
              </span>
              <span className={styles.filaTxt}>
                <span className={styles.filaNombre}>
                  <span>Nexi</span>
                  <span className={a.ia}>IA</span>
                </span>
                <span className={styles.filaPrev}>
                  <span>Pregúntale lo que sea</span>
                </span>
              </span>
              <span className={styles.icoAbrir}><ChatIcon name="right" size={18} /></span>
            </button>
          </div>
        ) : null}
        {loading && channels.length === 0 ? <CanalesCargando /> : null}
        {grupos.fijados.length > 0 ? (
          <Grupo
            titulo="Fijados"
            icono={<span className={styles.icoFijado}><ChatIcon name="pushpin" size={12} /></span>}
            plegado={estaPlegado("fijados")}
            onToggle={() => alternar("fijados")}
            filas={grupos.fijados}
            activeId={activeId}
            renderFila={fila}
          />
        ) : null}
        {grupos.recientes.length > 0 ? (
          <Grupo
            titulo="Recientes"
            plegado={estaPlegado("recientes")}
            onToggle={() => alternar("recientes")}
            filas={grupos.recientes}
            activeId={activeId}
            renderFila={fila}
          />
        ) : null}
        {grupos.clientes.length > 0 ? (
          <Grupo
            titulo="Clientes"
            plegado={estaPlegado("clientes")}
            onToggle={() => alternar("clientes")}
            filas={grupos.clientes}
            activeId={activeId}
            renderFila={fila}
          />
        ) : null}
        {grupos.proyectos.length > 0 ? (
          <Grupo
            titulo="Proyectos"
            plegado={estaPlegado("proyectos")}
            onToggle={() => alternar("proyectos")}
            filas={grupos.proyectos}
            activeId={activeId}
            renderFila={fila}
          />
        ) : null}
        {grupos.anteriores.length > 0 ? (
          <Grupo
            titulo="Anteriores"
            plegado={estaPlegado("anteriores")}
            onToggle={() => alternar("anteriores")}
            filas={grupos.anteriores}
            activeId={activeId}
            renderFila={fila}
          />
        ) : null}
        {grupos.supervision.length > 0 ? (
          <Grupo
            titulo="Supervisión"
            icono={<span className={styles.icoSupervision}><ChatIcon name="eye" size={12} /></span>}
            plegado={estaPlegado("supervision")}
            onToggle={() => alternar("supervision")}
            filas={grupos.supervision}
            activeId={activeId}
            renderFila={fila}
          />
        ) : null}
        {nota}
        {buscando && consulta.trim().length >= 2 ? (
          <div role="group" aria-label="Mensajes que coinciden">
            <div className={styles.grupo}>
              <span className={styles.grupoBtn} style={{ cursor: "default" }}>
                Mensajes
              </span>
            </div>
            {buscandoMensajes && hallazgos.length === 0 ? <div className={styles.listaNota}>Buscando…</div> : null}
            {!buscandoMensajes && hallazgos.length === 0 ? (
              <div className={styles.listaNota}>Sin mensajes para «{consulta.trim()}».</div>
            ) : null}
            {hallazgos.map((h) => (
              <Hallazgo key={h.id} h={h} consulta={consulta} onPickHit={onPickHit} />
            ))}
          </div>
        ) : null}
      </nav>
    </aside>
  );
}
