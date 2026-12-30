"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import ModuloTile from "@/components/ui/ModuloTile";
import { PersonaTocable, useFichaPersona } from "@/components/persona/PersonaTocable";
import styles from "./chat-v2.module.css";
import { Avatar, MonoCanal, type EstadoPunto } from "./ChatAtoms";
import { ChatIcon } from "./ChatIcons";
import { ResumenCompartido, VistaCompartido, type TipoCompartido } from "./Compartido";
import { pedirTarjeta } from "./EntityCards";
import MessageList, { type MessageListCtx } from "./MessageList";
import { readableChatPreview } from "./chat-utils";
import { horaMensaje } from "./chat-visual";
import { refsDelMensaje, type TarjetaLiga } from "@/lib/ligas";
import type { Channel, ChannelMember, Message } from "./types";

/** Personas que se enseñan antes de «Ver las N restantes». */
export const PERSONAS_VISIBLES = 5;
/** Actividades ligadas que se enseñan en el panel (las más recientes del canal). */
export const LIGADAS_VISIBLES = 4;

/** «Administrador» solo para quien creó el canal (el API le da `owner`); el resto no lleva rótulo. */
export function rolDeMiembro(m: Pick<ChannelMember, "role">): string | null {
  return m.role === "owner" ? "Administrador" : null;
}

/** Quién creó el canal: el único miembro con `owner` (se asigna solo al crearlo). */
export function creadorDe(detail: Pick<Channel, "members"> | null): string | null {
  const owner = detail?.members?.find((m) => m.role === "owner");
  return owner?.nombre ?? null;
}

/**
 * Actividades que el canal tiene ligadas: las que se mencionan en sus mensajes cargados (pastilla
 * del selector «Ligar» o folio escrito), de la más reciente a la más vieja y sin repetir.
 */
export function refsDeActividadesLigadas(messages: Message[], max = 12) {
  const vistas = new Set<string>();
  const out: ReturnType<typeof refsDelMensaje> = [];
  for (let i = messages.length - 1; i >= 0 && out.length < max; i -= 1) {
    const m = messages[i]!;
    if (m.deleted || !m.body) continue;
    for (const r of refsDelMensaje(m.body)) {
      if (r.tipo !== "actividad" || vistas.has(r.ref)) continue;
      vistas.add(r.ref);
      out.push(r);
      if (out.length >= max) break;
    }
  }
  return out;
}

function ActividadesLigadas({ messages, token }: { messages: Message[]; token: string }) {
  const refsCrudas = useMemo(() => refsDeActividadesLigadas(messages), [messages]);
  // Mientras no cambie la lista de ligas, no se vuelve a pedir ni a parpadear.
  const clave = refsCrudas.map((r) => r.ref).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const refs = useMemo(() => refsCrudas, [clave]);
  const [tarjetas, setTarjetas] = useState<Record<string, TarjetaLiga>>({});
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    let vivo = true;
    if (!refs.length || !token) {
      setTarjetas({});
      setCargando(false);
      return;
    }
    setCargando(true);
    void Promise.all(refs.map((r) => pedirTarjeta(r, token))).then((lista) => {
      if (!vivo) return;
      setTarjetas(Object.fromEntries(lista.map((t) => [t.ref, t])));
      setCargando(false);
    });
    return () => {
      vivo = false;
    };
  }, [refs, token]);

  const visibles = refs
    .map((r) => tarjetas[r.ref])
    .filter((t): t is TarjetaLiga => Boolean(t?.acceso))
    .slice(0, LIGADAS_VISIBLES);

  return (
    <>
      <h3 className={styles.panelSec}>
        Actividades ligadas <small>{visibles.length}</small>
      </h3>
      {cargando && visibles.length === 0 ? (
        <div className={styles.listaNota} role="status">
          Buscando…
        </div>
      ) : visibles.length === 0 ? (
        <div className={styles.listaNota}>Nada ligado todavía. Usa «Adjuntar o ligar» al escribir.</div>
      ) : (
        visibles.map((t) => (
          <a key={t.ref} className={styles.ligada} href={t.href}>
            <ModuloTile tinta="actividades" glifo="task" size={28} />
            <span>
              <span className={styles.ligadaA}>{t.titulo}</span>
              <span className={styles.ligadaB} style={{ display: "block" }}>
                {[t.estado, ...t.detalle.slice(0, 1)].filter(Boolean).join(" · ")}
              </span>
            </span>
          </a>
        ))
      )}
    </>
  );
}

/**
 * Info del grupo o del contacto (derecha): cara y nombre, «13 personas · creado por …», Silenciar y Fijar, las fotos,
 * links y archivos que se han mandado, las actividades ligadas, lo fijado y las personas (agregar y quitar). Colapsable desde el
 * encabezado; en teléfono sube como hoja.
 */
export function ChannelPanel({
  detail,
  currentUserId,
  presence,
  messages,
  pinned,
  token,
  starred,
  onToggleStar,
  onToggleMute,
  onCambiarFoto,
  onClose,
  onInvite,
  onQuitar,
  onOpenDm,
  onGoToMessage,
  onOpenPins,
}: {
  detail: Channel | null;
  currentUserId: number;
  presence: Record<number, "online" | "away">;
  messages: Message[];
  pinned: Message[];
  token: string;
  starred: boolean;
  onToggleStar: () => void;
  onToggleMute: () => void;
  /** Poner (archivo) o quitar (`null`) la foto del canal. */
  onCambiarFoto?: (file: File | null) => void;
  onClose: () => void;
  /** Abre «Agregar al grupo». */
  onInvite: () => void;
  /** Quitar a alguien del grupo (la pantalla lo confirma antes). */
  onQuitar?: (m: ChannelMember) => void;
  onOpenDm: (userId: number) => void;
  onGoToMessage: (id: number) => void;
  onOpenPins: () => void;
}) {
  const [verTodos, setVerTodos] = useState(false);
  const [q, setQ] = useState("");
  const [compartido, setCompartido] = useState<TipoCompartido | null>(null);
  useEffect(() => {
    setVerTodos(false);
    setQ("");
    setCompartido(null);
  }, [detail?.id]);
  const abrirFicha = useFichaPersona();
  // Lo último que trae foto, archivo o link: al cambiar se vuelve a contar lo compartido.
  const pulso = useMemo(() => messages.filter((m) => m.id > 0 && (m.attachmentUrl || /https?:\/\/|\]\(\//.test(m.body))).at(-1)?.id ?? 0, [messages]);

  const miembros = detail?.members ?? [];
  const aguja = q.trim().toLowerCase();
  const filtrados = aguja
    ? miembros.filter((m) => m.nombre.toLowerCase().includes(aguja) || m.email.toLowerCase().includes(aguja))
    : miembros;
  const visibles = verTodos || aguja ? filtrados : filtrados.slice(0, PERSONAS_VISIBLES);
  const restantes = filtrados.length - visibles.length;
  const esDirecto = detail?.kind === "DIRECT";
  const creador = creadorDe(detail);
  const personas = detail?.memberCount ?? miembros.length;
  const cuenta = esDirecto
    ? "Mensaje directo"
    : `${personas} ${personas === 1 ? "persona" : "personas"}${creador ? ` · creado por ${creador}` : ""}`;
  const estadoDe = (id: number): EstadoPunto => (presence[id] === "online" ? "ok" : presence[id] === "away" ? "warn" : "off");
  const puedeAgregar = Boolean(detail && !esDirecto && !detail.readOnly && (detail.puedeAgregar ?? true));

  if (detail && compartido) {
    return <VistaCompartido canalId={detail.id} token={token} inicial={compartido} onVolver={() => setCompartido(null)} onIrAlMensaje={onGoToMessage} />;
  }

  return (
    <>
      <div className={styles.panelScroll}>
        <button type="button" className={`${styles.iconBtn} ${styles.panelCerrar}`} aria-label="Cerrar el panel" onClick={onClose}>
          <ChatIcon name="x" size={18} />
        </button>
        <div className={styles.panelHero}>
          {detail ? (
            esDirecto ? (
              <PersonaTocable id={detail.peer?.id} nombre={detail.name} avatarUrl={detail.peer?.avatarUrl} foto="sola">
                <Avatar
                  user={{ id: detail.peer?.id ?? detail.id, nombre: detail.name, avatarUrl: detail.peer?.avatarUrl }}
                  size={44}
                  estado={detail.peer ? estadoDe(detail.peer.id) : null}
                />
              </PersonaTocable>
            ) : (
              <>
                <MonoCanal canal={detail} grande />
                {onCambiarFoto && !detail.readOnly ? (
                  <span className={styles.panelFoto}>
                    <label className={`${styles.btn} ${styles.btnOut}`}>
                      <ChatIcon name="image" size={14} />
                      {detail.fotoUrl ? "Cambiar foto" : "Poner foto"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="ui-sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) onCambiarFoto(f);
                        }}
                      />
                    </label>
                    {detail.fotoUrl ? (
                      <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={() => onCambiarFoto(null)}>
                        Quitar foto
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </>
            )
          ) : null}
          <h3 className={styles.panelNombre}>{detail?.name ?? "…"}</h3>
          <div className={styles.panelSub}>{cuenta}</div>
          {detail && !detail.readOnly ? (
            <div className={styles.panelAcciones}>
              {esDirecto && detail.peer && abrirFicha ? (
                <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={() => abrirFicha(detail.peer!)}>
                  <ChatIcon name="user" size={16} />
                  Ver ficha
                </button>
              ) : null}
              <button
                type="button"
                className={`${styles.btn} ${styles.btnOut} ${detail.muted ? styles.btnOn : ""}`}
                aria-pressed={Boolean(detail.muted)}
                onClick={onToggleMute}
              >
                <ChatIcon name={detail.muted ? "bellOff" : "bell"} size={16} />
                {detail.muted ? "Silenciado" : "Silenciar"}
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnOut} ${starred ? styles.btnOn : ""}`}
                aria-pressed={starred}
                onClick={onToggleStar}
              >
                <ChatIcon name="pushpin" size={16} />
                {starred ? "Fijado" : "Fijar"}
              </button>
            </div>
          ) : null}
          {detail?.topic && detail.topic !== detail.description ? <p className={styles.panelAcerca}>{detail.topic}</p> : null}
          {detail?.description ? <p className={styles.panelAcerca}>{detail.description}</p> : null}
        </div>

        {detail ? <ResumenCompartido canalId={detail.id} token={token} pulso={pulso} onAbrir={setCompartido} /> : null}

        <ActividadesLigadas messages={messages} token={token} />

        <h3 className={styles.panelSec}>
          Fijado <small>{pinned.length}</small>
        </h3>
        {pinned.length === 0 ? (
          <div className={styles.listaNota}>Fija un mensaje desde su barra de acciones y quedará aquí.</div>
        ) : (
          <>
            {pinned.slice(0, 2).map((p) => (
              <button key={p.id} type="button" className={styles.fijadoCaja} onClick={() => onGoToMessage(p.id)}>
                <small>
                  {p.author.nombre} · {horaMensaje(p.createdAt)}
                </small>
                <span>{p.attachmentName && !p.body ? `Adjunto: ${p.attachmentName}` : readableChatPreview(p.body)}</span>
              </button>
            ))}
            {pinned.length > 2 ? (
              <button type="button" className={styles.verMas} onClick={onOpenPins}>
                Ver los {pinned.length} fijados
                <ChatIcon name="right" size={14} />
              </button>
            ) : null}
          </>
        )}

        <h3 className={styles.panelSec}>
          Personas <small>{personas}</small>
          {puedeAgregar ? (
            <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={onInvite}>
              <ChatIcon name="userPlus" size={14} />
              Agregar al grupo
            </button>
          ) : null}
        </h3>
        {verTodos || miembros.length > PERSONAS_VISIBLES ? (
          <div className={styles.panelBuscar}>
            <ChatIcon name="search" size={14} />
            <input aria-label="Buscar miembro" placeholder="Buscar miembro" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        ) : null}
        <ul className={styles.lista}>
        {visibles.map((m) => {
          const rol = rolDeMiembro(m);
          return (
            <li key={m.id} className={styles.persona}>
              <PersonaTocable id={m.id} nombre={m.nombre} avatarUrl={m.avatarUrl} puesto={m.puesto} foto="con-nombre">
                <Avatar user={m} size={28} estado={estadoDe(m.id)} />
              </PersonaTocable>
              <span className={styles.personaNombre} title={m.puesto || m.email}>
                <PersonaTocable id={m.id} nombre={m.nombre} avatarUrl={m.avatarUrl} puesto={m.puesto}>
                  {`${m.nombre}${m.id === currentUserId ? " (tú)" : ""}`}
                </PersonaTocable>
              </span>
              {rol ? <span className={styles.personaRol}>{rol}</span> : null}
              {m.id !== currentUserId ? (
                <button
                  type="button"
                  className={`${styles.iconBtn} ${styles.personaMsg}`}
                  aria-label={`Mensaje directo a ${m.nombre}`}
                  onClick={() => onOpenDm(m.id)}
                >
                  <ChatIcon name="chat" size={16} />
                </button>
              ) : null}
              {m.sePuedeQuitar && onQuitar ? (
                <button type="button" className={`${styles.iconBtn} ${styles.personaMsg}`} aria-label={`Quitar a ${m.nombre} del grupo`} title="Quitar del grupo" onClick={() => onQuitar(m)}>
                  <ChatIcon name="x" size={16} />
                </button>
              ) : null}
            </li>
          );
        })}
        </ul>
        {filtrados.length === 0 ? <div className={styles.listaNota}>Sin coincidencias</div> : null}
        {restantes > 0 ? (
          <button type="button" className={styles.verMas} onClick={() => setVerTodos(true)}>
            Ver las {restantes} restantes
            <ChatIcon name="right" size={14} />
          </button>
        ) : null}
      </div>
    </>
  );
}

export function ThreadPanel({
  detail,
  root,
  replies,
  ctx,
  onClose,
  composer,
}: {
  detail: Channel | null;
  root: Message;
  replies: Message[];
  ctx: MessageListCtx;
  onClose: () => void;
  composer: ReactNode;
}) {
  return (
    <>
      <div className={styles.panelHead}>
        <button type="button" className={`${styles.iconBtn} ${styles.mobileBack}`} aria-label="Volver a la conversación" onClick={onClose}>
          <ChatIcon name="left" size={20} />
        </button>
        <div className={styles.panelHeadTitulo}>
          <h3 className={styles.panelTitle}>Hilo</h3>
          {detail ? (
            <div className={styles.panelSubDatos}>
              {detail.kind === "PUBLIC" ? "#" : ""}
              {detail.name}
            </div>
          ) : null}
        </div>
        <button type="button" className={styles.iconBtn} aria-label="Cerrar el hilo" data-tip="Cerrar" onClick={onClose}>
          <ChatIcon name="x" size={18} />
        </button>
      </div>
      <div className={styles.panelScroll} style={{ padding: 0 }}>
        <div className={styles.hiloLista}>
          <MessageList list={[root]} ctx={ctx} compactStart />
          {replies.length > 0 ? (
            <div className={styles.hiloCuenta}>
              {replies.length} {replies.length === 1 ? "respuesta" : "respuestas"}
            </div>
          ) : null}
          <MessageList list={replies} ctx={ctx} />
        </div>
      </div>
      <div className={styles.composerWrapHilo}>
        {detail?.readOnly ? (
          <div className={styles.superviseBanner} role="status">
            Solo lectura en supervisión
          </div>
        ) : (
          composer
        )}
      </div>
    </>
  );
}
