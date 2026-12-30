"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useSearchParams } from "next/navigation";
import { type Socket } from "socket.io-client";
import { buildApiUrl, getSocketBaseUrl } from "@/lib/api-base";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import { siguePegadoAlFinal } from "./chat/seguir-final";
import styles from "./chat/chat-v2.module.css";
import { createRealtimeSocket } from '@/lib/realtime-socket';
import { type MentionTextareaHandle } from "./chat/MentionTextarea";
import { esCeoChristian } from "@/lib/ceo-user";
import { formatApiError } from "@/lib/erp-api";
import InlineAlert from "@/components/ui/InlineAlert";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import {
  entityMentionToken,
  insertMentionToken,
} from "@/lib/chat-mentions";
import type {
  Attachment,
  Channel,
  ChannelMember,
  ChatUser,
  DeletedPayload,
  MentionEntity,
  Message,
  MessageReceipt,
  ReadPerson,
  SearchScope,
} from "./chat/types";
import {
  DRAFTS_KEY,
  FAVORITES_KEY,
  apiFetch,
  channelPrefix,
  esSinPermiso,
  findMessageInLists,
  formatMexicoDateTime,
  loadJson,
  mergeMessage,
  readableChatPreview,
  saveJson,
} from "./chat/chat-utils";
import { Avatar, MensajesCargando, type EstadoPunto } from "./chat/ChatAtoms";
import ChatSidebar from "./chat/ChatSidebar";
import ChannelHeaderV2, { PANEL_IDS } from "./chat/ChannelHeaderV2";
import MessageList, { type MessageListCtx } from "./chat/MessageList";
import Composer from "./chat/Composer";
import { ChannelPanel, ThreadPanel } from "./chat/ChatSidePanel";
import { ChatIcon } from "./chat/ChatIcons";
import { useArroba } from "./chat/useArroba";
import type { Mencionable } from "./chat/arroba";
import { useFichaPersona } from "./persona/PersonaTocable";
import { duracionValida, leerDuracionDeArchivo } from "./chat/chat-duracion";
import { formatoDeVideo, stickerComoAdjunto, subirVideo } from "./chat/chat-medios";
import { GrabarVideo } from "./chat/MensajeDeVideo";
import { esNotaDeVoz, horaMensaje, type FiltroLista } from "./chat/chat-visual";
import AsistentePanel, { type ItemAsistente } from "./chat/AsistentePanel";
import AsistenteChat from "./chat/AsistenteChat";
import MesaClientes from "./chat/MesaClientes";
import SalaCarriles, { DondeEscribes, ElegirDestino, LugarDeCarriles, LugarDeDonde } from "./chat/SalaCarriles";
import { toast } from "@/components/Toast";
import PasarCarrilDialog from "@/components/chat/PasarCarrilDialog";
import { carrilDeDestino, carrilInicial, elegidoTrasEnviar, esSalaConCarriles, mensajesDelCarril, destinoDelBoton, type Carril, type MotivoGuardia } from "@/lib/sala-cliente";
import { esMesaDeClientes } from "@/lib/mesa-clientes";
import Presencia from "@/components/asistente/Presencia";
import { ID_ASISTENTE, MENCION_ASISTENTE, estadoAsistente, preguntarAsistente, type EstadoAsistenteChat } from "@/lib/asistente-chat-api";
import {
  ColleaguesDialog,
  EntityPickerDialog,
  NewChannelDialog,
  ReactionsDialog,
  ReadInfoDialog,
} from "./chat/ChatDialogs";

/** Preferencia del panel de detalles en este navegador. */
const INFO_KEY = "nexara.chat.info";

/** `matchMedia` con red de seguridad (no existe en pruebas ni en navegadores muy viejos). */
function coincide(consulta: string): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(consulta).matches;
}

/** «Escribirle» desde la ficha de alguien cambia `?channel=` sin volver a montar el chat: aquí se atiende. */
function SigueLaLiga({ onCanal }: { onCanal: (id: number) => void }) {
  const canal = Number(useSearchParams()?.get("channel") ?? 0);
  const alCambiar = useRef(onCanal);
  alCambiar.current = onCanal;
  useEffect(() => {
    if (Number.isInteger(canal) && canal > 0) alCambiar.current(canal);
  }, [canal]);
  return null;
}

type Props = {
  token: string;
  currentUserId: number;
  currentUserName?: string;
  /** En la burbuja de la esquina: una columna a la vez (lista o conversación), como en el teléfono. */
  compacta?: boolean;
  /** En la burbuja el asistente tiene su propia pestaña: su fila fijada lleva allá en vez de abrir otra copia aquí. */
  onAsistente?: () => void;
};

export default function WorkspaceChat({
  token,
  currentUserId,
  currentUserName = "Tú",
  compacta = false,
  onAsistente,
}: Props) {
  const enTelefono = useAnchoMenorQue(641);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Channel | null>(null);
  const esGeneral = detail?.slug === "general";
  // Sala del cliente (servicio-<id>) o del proyecto (proyecto-<id>): carriles con quién ve qué. La API filtra; aquí se elige dónde leer y escribir.
  const esSala = esSalaConCarriles(detail?.slug);
  const [carriles, setCarriles] = useState<Carril[]>([]);
  // Canal cuyos carriles ya contestaron: mientras tanto se aparta su lugar para que los mensajes no brinquen.
  const [carrilesDe, setCarrilesDe] = useState<number | null>(null);
  const [carril, setCarril] = useState<number | null>(null);
  // En «Todo» no hay destino por omisión: la persona lo elige y, sin él, no sale nada.
  const [destinoElegido, setDestinoElegido] = useState<number | null>(null);
  const [faltaDestino, setFaltaDestino] = useState(false);
  /** Teléfono: mientras solo se lee, la conversación ocupa la pantalla; al tocar el redactor sale a quién le llega y ya no se quita. */
  const [redactando, setRedactando] = useState(false);
  const elegirDestino = useCallback((id: number | null) => {
    setDestinoElegido(id);
    setFaltaDestino(false);
  }, []);
  const [porPasar, setPorPasar] = useState<Message | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La lista de conversaciones no llegó. Sin esto el chat se veía vacío y en
  // calma, como si nadie hubiera escrito nunca.
  const [fallaCanales, setFallaCanales] = useState<string | null>(null);
  /** La falla de la lista es un 403: no tiene «Reintentar», se explica. */
  const [listaSinPermiso, setListaSinPermiso] = useState(false);
  const [threadRoot, setThreadRoot] = useState<Message | null>(null);
  const [threadReplies, setThreadReplies] = useState<Message[]>([]);
  const [threadDraft, setThreadDraft] = useState("");
  const [showNewChannel, setShowNewChannel] = useState(false);
  const [showDm, setShowDm] = useState(false);
  /** Panel de detalles del canal (derecha). En escritorio ancho arranca abierto; la elección se recuerda. */
  const [infoOpen, setInfoOpen] = useState(false);
  /** Ficha de filtro de la lista: Todos · No leídos · Directos · Canales. */
  const [listFilter, setListFilter] = useState<FiltroLista>("todos");
  /** Mensajes de todos los canales que coinciden con lo escrito en la búsqueda de la lista. */
  const [listHits, setListHits] = useState<Message[]>([]);
  const [listSearching, setListSearching] = useState(false);
  /** La API negó el acceso a la conversación abierta (403). */
  const [sinAcceso, setSinAcceso] = useState<number | null>(null);
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelTopic, setNewChannelTopic] = useState("");
  const [newChannelDescription, setNewChannelDescription] = useState("");
  const [newChannelPrivate, setNewChannelPrivate] = useState(false);
  /** Errores del alta de canal van dentro del modal: antes salían detrás del fondo y parecía que no pasaba nada. */
  const [newChannelError, setNewChannelError] = useState<string | null>(null);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [colleagueQ, setColleagueQ] = useState("");
  const [colleagues, setColleagues] = useState<ChatUser[]>([]);
  const [sidebarFilter, setSidebarFilter] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [searchHits, setSearchHits] = useState<Message[]>([]);
  const [searchScope, setSearchScope] = useState<SearchScope>("channel");
  const [typingUsers, setTypingUsers] = useState<Record<number, { nombre: string; at: number }>>({});
  const [presence, setPresence] = useState<Record<number, "online" | "away">>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [showJump, setShowJump] = useState(false);
  /** A quién se puede arrobar en la conversación abierta. */
  const [mencionables, setMencionables] = useState<Mencionable[]>([]);
  const [verMenciones, setVerMenciones] = useState(false);
  const [misMenciones, setMisMenciones] = useState<{ lista: Message[]; cargando: boolean; error: string | null; hayMas: boolean }>({
    lista: [],
    cargando: false,
    error: null,
    hayMas: false,
  });
  const abrirFicha = useFichaPersona();
  const [soundOn, setSoundOn] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("nexara.chat.sound") !== "0";
  });
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [threadAttachment, setThreadAttachment] = useState<Attachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [emojiPickerFor, setEmojiPickerFor] = useState<number | null>(null);
  /** Selector de emoji del compositor: `"main"` el del canal, `"thread"` el del hilo. */
  const [composerEmojiFor, setComposerEmojiFor] = useState<"main" | "thread" | null>(null);
  const [hoveredReaction, setHoveredReaction] = useState<{ messageId: number; emoji: string } | null>(null);
  const [reactionsDialog, setReactionsDialog] = useState<{ messageId: number; emoji: string } | null>(null);
  const [readInfoId, setReadInfoId] = useState<number | null>(null);
  const [readInfo, setReadInfo] = useState<{ seen: ReadPerson[]; pending: ReadPerson[] } | null>(null);
  const [readInfoLoading, setReadInfoLoading] = useState(false);
  const [readInfoError, setReadInfoError] = useState<string | null>(null);
  /** Confirmaciones de la pantalla (eliminar mensaje, salir del canal). */
  const [confirmAction, setConfirmAction] = useState<ConfirmState | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [unreadBoundary, setUnreadBoundary] = useState<{ channelId: number; before: string } | null>(null);
  const [notifyOn, setNotifyOn] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("nexara.chat.notify") === "1";
  });
  const [starredIds, setStarredIds] = useState<number[]>(() => loadJson<number[]>(FAVORITES_KEY, []));
  const [pinned, setPinned] = useState<Message[]>([]);
  const [dragOver, setDragOver] = useState(false);
  /** Pestaña «Fijados» de la cabecera; `false` es la pestaña «Mensajes». */
  const [showPins, setShowPins] = useState(false);
  const [entityPickerOpen, setEntityPickerOpen] = useState(false);
  const [entityKind, setEntityKind] = useState<MentionEntity["kind"]>("ACTIVITY");
  const [entityTarget, setEntityTarget] = useState<"main" | "thread">("main");
  /** Lo que el asistente contestó en privado dentro de un canal: solo en esta pestaña, nunca en el canal. */
  const [asistente, setAsistente] = useState<Array<ItemAsistente & { canalId: number }>>([]);
  /**
   * Qué tiene encendido el asistente (Parámetros › Asistente). `null`: aún no se sabe o el API es anterior; entonces
   * queda lo de siempre (`@asistente` en #general, con respuesta privada y sin publicar).
   */
  const [estadoAsist, setEstadoAsist] = useState<EstadoAsistenteChat | null>(null);
  /** La conversación privada con el asistente ocupa el lugar del canal. */
  const [asistenteAbierto, setAsistenteAbierto] = useState(false);
  const asistenteAbiertoRef = useRef(false);
  /** Canales donde el asistente está contestando una mención (para el «está contestando…»). */
  const [asistenteContesta, setAsistenteContesta] = useState<number[]>([]);
  const [entityQ, setEntityQ] = useState("");
  const [entityResults, setEntityResults] = useState<MentionEntity[]>([]);
  const [entityLoading, setEntityLoading] = useState(false);
  const [mobilePane, setMobilePane] = useState<"list" | "chat" | "panel">("list");
  const deepChannelRef = useRef<number | null>(null);
  const deepMsgRef = useRef<number | null>(null);
  const deepLinkBootstrapped = useRef(false);
  const skipAutoScrollRef = useRef(false);
  /** Mensaje al que saltar en cuanto llegue a la lista (búsqueda o fijados de un mensaje no cargado). */
  const pendingJumpRef = useRef<number | null>(null);
  const searchSeqRef = useRef(0);
  const listSearchSeqRef = useRef(0);
  const shellRef = useRef<HTMLDivElement | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<MentionTextareaHandle | null>(null);
  const threadComposerRef = useRef<MentionTextareaHandle | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const activeIdRef = useRef<number | null>(null);
  const threadRootRef = useRef<Message | null>(null);
  const deletedSeenRef = useRef(new Set<number>());
  const applyDeletedRef = useRef<(payload: DeletedPayload) => void>(() => {});
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nearBottomRef = useRef(true);
  const topAnteriorRef = useRef(0);
  const draftsRef = useRef<Record<number, string>>(loadJson<Record<number, string>>(DRAFTS_KEY, {}));
  const mutedIdsRef = useRef<Set<number>>(new Set());
  const audioCtxRef = useRef<AudioContext | null>(null);

  const syncChatUrl = useCallback((channelId: number | null, msgId?: number | null) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (channelId != null) {
      url.searchParams.set("channel", String(channelId));
      // Un canal abierto y el asistente abierto no van juntos en la dirección.
      url.searchParams.delete("asistente");
    } else url.searchParams.delete("channel");
    if (msgId != null) url.searchParams.set("msg", String(msgId));
    else url.searchParams.delete("msg");
    const next = `${url.pathname}${url.search}${url.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(null, "", next);
    }
  }, []);

  useEffect(() => {
    if (deepLinkBootstrapped.current || typeof window === "undefined") return;
    deepLinkBootstrapped.current = true;
    const sp = new URLSearchParams(window.location.search);
    const ch = Number(sp.get("channel"));
    const msg = Number(sp.get("msg"));
    if (Number.isFinite(ch) && ch > 0) deepChannelRef.current = ch;
    if (Number.isFinite(msg) && msg > 0) deepMsgRef.current = msg;
    // `?asistente=1`: se recargó (o se llegó por liga) con la conversación del asistente abierta.
    if (!deepChannelRef.current && sp.get("asistente") === "1") {
      asistenteAbiertoRef.current = true;
      setAsistenteAbierto(true);
      setMobilePane("chat");
    }
  }, []);

  const visibles = useMemo(() => (esSala ? mensajesDelCarril(messages, carril) : messages), [esSala, messages, carril]);
  const carrilDeEnvio = useMemo(
    () => (esSala ? carrilDeDestino(carriles, carril, destinoElegido) : null),
    [esSala, carriles, carril, destinoElegido],
  );
  const sinDestino = esSala && carriles.length > 0 && !carrilDeEnvio;
  const verDestino = !enTelefono || redactando || faltaDestino || destinoElegido != null || Boolean(draft.trim() || attachment);
  useEffect(() => setRedactando(false), [activeId]);
  /** El carril de lo que se contesta: la respuesta siempre va a ese. */
  const carrilDeRespuesta = (parentId: number) => {
    const padre = threadRoot?.id === parentId ? threadRoot : messages.find((m) => m.id === parentId);
    return (esSala && carriles.find((c) => c.id === padre?.audienciaId)) || null;
  };
  const salaCanalId = esSala ? detail?.id ?? null : null;
  // Otra sala u otra pestaña: lo elegido en «Todo» no se arrastra.
  useEffect(() => elegirDestino(null), [activeId, salaCanalId, carril, elegirDestino]);
  useEffect(() => {
    if (salaCanalId == null) {
      setCarriles([]);
      setCarril(null);
      return;
    }
    let vivo = true;
    apiFetch(`chat/channels/${salaCanalId}/audiencias`, token)
      .then((lista: Carril[]) => {
        if (!vivo) return;
        const l = Array.isArray(lista) ? lista : [];
        setCarriles(l);
        setCarril(carrilInicial(l));
        setCarrilesDe(salaCanalId);
      })
      .catch(() => {
        if (!vivo) return;
        setCarriles([]);
        setCarrilesDe(salaCanalId);
      });
    return () => {
      vivo = false;
    };
  }, [salaCanalId, token]);
  // La lista ya dice si el canal es una sala: su lugar se aparta desde que se abre, sin esperar al detalle. Solo es el
  // dibujo; a qué carril se escribe lo sigue decidiendo el detalle.
  const abriendoSala =
    loadingMessages && detail?.id !== activeId && esSalaConCarriles(channels.find((c) => c.id === activeId)?.slug);
  const cargandoCarriles = abriendoSala || (salaCanalId != null && carrilesDe !== salaCanalId);

  const refrescarEstadoAsistente = useCallback(async () => {
    if (!token) return;
    try {
      const e = await estadoAsistente(token);
      if (e && typeof e === "object" && typeof e.grupos === "boolean") setEstadoAsist(e);
    } catch {
      // API anterior o sin red: se queda lo que ya se sabía.
    }
  }, [token]);

  useEffect(() => {
    void refrescarEstadoAsistente();
  }, [refrescarEstadoAsistente]);

  // En cuanto un canal queda abierto (por la lista, una liga, una búsqueda o un directo), el asistente se cierra.
  useEffect(() => {
    if (activeId != null && asistenteAbiertoRef.current) {
      asistenteAbiertoRef.current = false;
      setAsistenteAbierto(false);
    }
  }, [activeId]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    threadRootRef.current = threadRoot;
  }, [threadRoot]);

  const canDeleteMessages = esCeoChristian(currentUserId);
  applyDeletedRef.current = (payload) => {
    const id = Number(payload?.id);
    if (!Number.isFinite(id) || id <= 0 || deletedSeenRef.current.has(id)) return;
    deletedSeenRef.current.add(id);
    const parentId = payload.parentId ?? null;
    const cite = (m: Message): Message =>
      m.parentId === id || m.replyTo?.id === id
        ? { ...m, replyTo: { id, deleted: true, body: "Mensaje eliminado" } }
        : m;
    const dropReply = (m: Message): Message =>
      parentId != null && m.id === parentId
        ? { ...m, replyCount: Math.max(0, (m.replyCount ?? 0) - 1) }
        : m;

    setMessages((prev) => prev.filter((m) => m.id !== id).map((m) => dropReply(cite(m))));
    setThreadReplies((prev) => prev.filter((m) => m.id !== id).map(cite));
    setPinned((prev) => prev.filter((m) => m.id !== id));
    setSearchHits((prev) => prev.filter((m) => m.id !== id).map(cite));
    setThreadRoot((prev) => {
      if (!prev) return prev;
      if (prev.id === id) {
        return {
          ...prev,
          body: "Mensaje eliminado",
          attachmentUrl: null,
          attachmentName: null,
          reactions: [],
          pinnedAt: null,
          deleted: true,
        };
      }
      return dropReply(cite(prev));
    });
    setEditingId((cur) => (cur === id ? null : cur));
    setReadInfoId((cur) => (cur === id ? null : cur));

    if (parentId != null) return;
    setChannels((prev) =>
      prev.map((c) => {
        if (c.id !== payload.channelId) return c;
        let unreadCount = c.unreadCount ?? 0;
        const created = payload.createdAt ? new Date(payload.createdAt).getTime() : 0;
        const readAt = c.lastReadAt ? new Date(c.lastReadAt).getTime() : 0;
        const wasUnread =
          payload.authorId !== currentUserId &&
          !c.supervised &&
          created > 0 &&
          payload.channelId !== activeIdRef.current &&
          (c.lastReadAt ? created > readAt : true);
        if (wasUnread) unreadCount = Math.max(0, unreadCount - 1);
        return {
          ...c,
          unreadCount,
          unread: unreadCount > 0,
          lastMessagePreview:
            payload.lastMessagePreview === undefined ? c.lastMessagePreview : payload.lastMessagePreview,
          lastMessageAt: payload.lastMessageAt === undefined ? c.lastMessageAt : payload.lastMessageAt,
        };
      }),
    );
  };

  useEffect(() => {
    localStorage.setItem("nexara.chat.sound", soundOn ? "1" : "0");
  }, [soundOn]);

  useEffect(() => {
    localStorage.setItem("nexara.chat.notify", notifyOn ? "1" : "0");
  }, [notifyOn]);

  useEffect(() => {
    saveJson(FAVORITES_KEY, starredIds);
  }, [starredIds]);

  // Panel de detalles: abierto por omisión solo con pantalla ancha, y se recuerda lo que la persona elija.
  const infoListoRef = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const ancha = !compacta && coincide("(min-width: 1181px)");
    let guardado: string | null = null;
    try {
      guardado = localStorage.getItem(INFO_KEY);
    } catch {
      /* sin almacenamiento: queda el valor por omisión */
    }
    setInfoOpen(ancha && guardado !== "0");
    infoListoRef.current = true;
  }, []);
  useEffect(() => {
    if (!infoListoRef.current || typeof window === "undefined") return;
    if (compacta || !coincide("(min-width: 1181px)")) return;
    try {
      localStorage.setItem(INFO_KEY, infoOpen ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [infoOpen]);

  // Teléfono: con el teclado abierto la altura útil es la del viewport visible, para que el redactor
  // quede pegado arriba del teclado y no debajo.
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    const el = shellRef.current;
    if (!vv || !el) return;
    const ajustar = () => {
      const telefono = compacta || coincide("(max-width: 900px)");
      if (telefono && vv.height < window.innerHeight - 120) {
        const arriba = Math.max(0, el.getBoundingClientRect().top);
        el.style.setProperty("--chat-vvh", `${Math.max(220, Math.round(vv.offsetTop + vv.height - arriba))}px`);
      } else {
        el.style.removeProperty("--chat-vvh");
      }
    };
    ajustar();
    vv.addEventListener("resize", ajustar);
    vv.addEventListener("scroll", ajustar);
    return () => {
      vv.removeEventListener("resize", ajustar);
      vv.removeEventListener("scroll", ajustar);
      el.style.removeProperty("--chat-vvh");
    };
  }, []);

  useEffect(() => {
    mutedIdsRef.current = new Set(channels.filter((c) => c.muted).map((c) => c.id));
  }, [channels]);

  useEffect(() => {
    if (!entityPickerOpen) return;
    const timer = window.setTimeout(() => {
      setEntityLoading(true);
      const qs = new URLSearchParams({ kind: entityKind });
      if (entityQ.trim()) qs.set("q", entityQ.trim());
      void apiFetch(`chat/mentions?${qs}`, token)
        .then((data) => setEntityResults(Array.isArray(data) ? data : []))
        .catch(() => setEntityResults([]))
        .finally(() => setEntityLoading(false));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [entityPickerOpen, entityKind, entityQ, token]);

  const persistDrafts = useCallback(() => {
    saveJson(DRAFTS_KEY, draftsRef.current);
  }, []);

  const toggleStar = (id: number, e?: ReactMouseEvent) => {
    e?.stopPropagation();
    setStarredIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleNotify = () => {
    if (notifyOn) {
      setNotifyOn(false);
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "granted") {
      setNotifyOn(true);
      return;
    }
    void Notification.requestPermission().then((perm) => {
      if (perm === "granted") setNotifyOn(true);
    });
  };

  const notify = useCallback(
    (msg: Message) => {
      if (!notifyOn || typeof window === "undefined") return;
      if (document.visibilityState === "visible") return;
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      try {
        const n = new Notification(`${msg.author.nombre} · NEXARA Chat`, {
          body: msg.attachmentName ? `Adjunto: ${msg.attachmentName}` : msg.body.slice(0, 140),
          tag: `nexara-chat-${msg.channelId}`,
        });
        n.onclick = () => {
          window.focus();
          n.close();
        };
      } catch {
        /* ignore */
      }
    },
    [notifyOn],
  );

  const playPing = useCallback(() => {
    if (!soundOn || typeof window === "undefined") return;
    if (document.visibilityState === "visible") return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = audioCtxRef.current ?? new Ctx();
      audioCtxRef.current = ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.value = 0.04;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
      osc.stop(ctx.currentTime + 0.2);
    } catch {
      /* ignore */
    }
  }, [soundOn]);

  const playPingRef = useRef(playPing);
  const notifyRef = useRef(notify);
  useEffect(() => {
    playPingRef.current = playPing;
  }, [playPing]);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  const deliveredAckRef = useRef<Set<string>>(new Set());
  const seenAckRef = useRef<Set<string>>(new Set());
  const receiptQueueRef = useRef<Map<string, { channelId: number; messageId: number; seen: boolean }>>(new Map());
  const receiptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readOnlyRef = useRef(false);
  readOnlyRef.current = Boolean(detail?.readOnly);
  const readInfoIdRef = useRef<number | null>(null);
  readInfoIdRef.current = readInfoId;

  const applyReceipts = useCallback(
    (receipts: Array<MessageReceipt & { messageId: number }> | undefined) => {
      if (!receipts?.length) return;
      const byId = new Map(receipts.map((r) => [r.messageId, r]));
      const patch = (m: Message): Message => {
        const next = byId.get(m.id);
        if (!next) return m;
        return {
          ...m,
          receipt: {
            state: next.state,
            readCount: next.readCount,
            recipientCount: next.recipientCount,
          },
        };
      };
      setMessages((prev) => prev.map(patch));
      setThreadReplies((prev) => prev.map(patch));
      setThreadRoot((prev) => (prev && byId.has(prev.id) ? patch(prev) : prev));
    },
    [],
  );

  const reloadReadInfo = useCallback(
    async (messageId: number) => {
      setReadInfoLoading(true);
      try {
        const data = await apiFetch(`chat/messages/${messageId}/reads`, token);
        if (readInfoIdRef.current !== messageId) return;
        setReadInfo({
          seen: Array.isArray(data?.seen) ? data.seen : [],
          pending: Array.isArray(data?.pending) ? data.pending : [],
        });
        setReadInfoError(null);
      } catch (e) {
        if (readInfoIdRef.current !== messageId) return;
        setReadInfoError(formatApiError(e, "No se pudo cargar quién lo vio"));
      } finally {
        if (readInfoIdRef.current === messageId) setReadInfoLoading(false);
      }
    },
    [token],
  );

  const flushReceipts = useCallback(() => {
    if (readOnlyRef.current) {
      receiptQueueRef.current.clear();
      return;
    }
    const queued = [...receiptQueueRef.current.values()];
    receiptQueueRef.current.clear();
    const byChannel = new Map<number, { delivered: number[]; seen: number[] }>();
    for (const item of queued) {
      const key = `${item.channelId}:${item.messageId}`;
      const bucket = byChannel.get(item.channelId) ?? { delivered: [], seen: [] };
      if (item.seen) {
        if (!seenAckRef.current.has(key)) bucket.seen.push(item.messageId);
      } else if (!deliveredAckRef.current.has(key) && !seenAckRef.current.has(key)) {
        bucket.delivered.push(item.messageId);
      }
      byChannel.set(item.channelId, bucket);
    }
    for (const [channelId, bucket] of byChannel) {
      const seen = [...new Set(bucket.seen)];
      const delivered = [...new Set(bucket.delivered)].filter((id) => !seen.includes(id));
      if (delivered.length) {
        for (const id of delivered) deliveredAckRef.current.add(`${channelId}:${id}`);
        void apiFetch(`chat/channels/${channelId}/delivered`, token, {
          method: "POST",
          body: JSON.stringify({ messageIds: delivered }),
        }).catch(() => {
          for (const id of delivered) deliveredAckRef.current.delete(`${channelId}:${id}`);
        });
      }
      if (seen.length && document.visibilityState === "visible") {
        for (const id of seen) seenAckRef.current.add(`${channelId}:${id}`);
        void apiFetch(`chat/channels/${channelId}/reads`, token, {
          method: "POST",
          body: JSON.stringify({ messageIds: seen }),
        }).catch(() => {
          for (const id of seen) seenAckRef.current.delete(`${channelId}:${id}`);
        });
      }
    }
  }, [token]);

  const queueReceipt = useCallback(
    (channelId: number, messageId: number, seen: boolean) => {
      if (readOnlyRef.current || !Number.isInteger(messageId) || messageId <= 0) return;
      const key = `${channelId}:${messageId}`;
      if (seen && seenAckRef.current.has(key)) return;
      if (!seen && (deliveredAckRef.current.has(key) || seenAckRef.current.has(key))) return;
      const prev = receiptQueueRef.current.get(key);
      receiptQueueRef.current.set(key, { channelId, messageId, seen: Boolean(prev?.seen || seen) });
      if (receiptTimerRef.current) clearTimeout(receiptTimerRef.current);
      receiptTimerRef.current = setTimeout(() => {
        receiptTimerRef.current = null;
        flushReceipts();
      }, 280);
    },
    [flushReceipts],
  );
  const queueReceiptRef = useRef(queueReceipt);
  const applyReceiptsRef = useRef(applyReceipts);
  const reloadReadInfoRef = useRef(reloadReadInfo);
  useEffect(() => {
    queueReceiptRef.current = queueReceipt;
    applyReceiptsRef.current = applyReceipts;
    reloadReadInfoRef.current = reloadReadInfo;
  }, [queueReceipt, applyReceipts, reloadReadInfo]);

  const openReadInfo = useCallback(
    (messageId: number) => {
      setReadInfoId(messageId);
      setReadInfo(null);
      setReadInfoError(null);
      void reloadReadInfo(messageId);
    },
    [reloadReadInfo],
  );

  const selectChannel = useCallback((id: number) => {
    if (activeId != null) {
      draftsRef.current[activeId] = draft;
      persistDrafts();
    }
    setActiveId(id);
    setDraft(draftsRef.current[id] ?? "");
    setThreadRoot(null);
    setSinAcceso(null);
    setMobilePane("chat");
    deepMsgRef.current = null;
    syncChatUrl(id, null);
  }, [activeId, draft, persistDrafts, syncChatUrl]);

  /** Abre la conversación privada con Nexi en el lugar del canal. */
  const abrirAsistente = useCallback(() => {
    if (activeId != null) {
      draftsRef.current[activeId] = draft;
      persistDrafts();
    }
    asistenteAbiertoRef.current = true;
    setAsistenteAbierto(true);
    setActiveId(null);
    setDraft("");
    setThreadRoot(null);
    setInfoOpen(false);
    setSinAcceso(null);
    setMobilePane("chat");
    deepMsgRef.current = null;
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("channel");
      url.searchParams.delete("msg");
      url.searchParams.set("asistente", "1");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, [activeId, draft, persistDrafts]);

  const loadChannels = useCallback(async () => {
    if (!token) return;
    setLoadingChannels(true);
    setError(null);
    setFallaCanales(null);
    setListaSinPermiso(false);
    try {
      const data = await apiFetch("chat/channels", token);
      const list: Channel[] = (Array.isArray(data) ? data : []).filter(
        (c: Channel) => c.kind === "PUBLIC" || c.kind === "PRIVATE" || c.kind === "DIRECT",
      );
      setChannels(list);
      setActiveId((prev) => {
        const deep = deepChannelRef.current;
        if (deep && list.some((c) => c.id === deep)) {
          deepChannelRef.current = null;
          setMobilePane("chat");
          syncChatUrl(deep, deepMsgRef.current);
          return deep;
        }
        if (prev && list.some((c) => c.id === prev)) return prev;
        // Con el asistente abierto no se elige un canal por la persona.
        if (asistenteAbiertoRef.current) return null;
        const general = list.find((c) => c.slug === "general");
        const next = general?.id ?? list[0]?.id ?? null;
        if (next) syncChatUrl(next, deepMsgRef.current);
        return next;
      });
    } catch (e) {
      setListaSinPermiso(esSinPermiso(e));
      const texto = esSinPermiso(e)
        ? "Tu rol no tiene acceso al chat del equipo. Si lo necesitas, pídelo a quien administra los permisos."
        : formatApiError(e, "No se pudo cargar el chat");
      setError(texto);
      setFallaCanales(texto);
    } finally {
      setLoadingChannels(false);
    }
  }, [token, syncChatUrl]);

  // keep draft restore when activeId set from loadChannels initial pick
  useEffect(() => {
    if (activeId == null) return;
    if (draftsRef.current[activeId] != null && draft === "") {
      setDraft(draftsRef.current[activeId]);
    }
  }, [activeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMessages = useCallback(
    async (channelId: number, opts?: { beforeId?: number; aroundId?: number; append?: boolean }) => {
      if (!opts?.append) setLoadingMessages(true);
      try {
        const qs = new URLSearchParams({ limit: "60" });
        if (opts?.beforeId) qs.set("beforeId", String(opts.beforeId));
        const around =
          opts?.aroundId ??
          (!opts?.append && deepMsgRef.current != null ? deepMsgRef.current : undefined);
        if (around != null && !opts?.beforeId) qs.set("aroundId", String(around));
        const [msgs, ch] = await Promise.all([
          apiFetch(`chat/channels/${channelId}/messages?${qs}`, token),
          opts?.append ? Promise.resolve(null) : apiFetch(`chat/channels/${channelId}`, token),
        ]);
        const batch: Message[] = Array.isArray(msgs?.messages) ? msgs.messages : [];
        setHasMore(Boolean(msgs?.hasMore));
        setMessages((prev) => {
          if (!opts?.append) return batch;
          const ids = new Set(prev.map((m) => m.id));
          return [...batch.filter((m) => !ids.has(m.id)), ...prev];
        });
        if (ch) {
          setDetail(ch);
          const self = ch.members?.find((m: ChatUser & { lastReadAt?: string | null }) => m.id === currentUserId);
          setUnreadBoundary(self?.lastReadAt ? { channelId, before: self.lastReadAt } : null);
        }
        if (!opts?.append) {
          try {
            const pins = await apiFetch(`chat/channels/${channelId}/pins`, token);
            setPinned(Array.isArray(pins?.messages) ? pins.messages : []);
          } catch {
            setPinned([]);
          }
        }
        await apiFetch(`chat/channels/${channelId}/read`, token, { method: "PATCH" });
        setChannels((prev) =>
          prev.map((c) =>
            c.id === channelId
              ? { ...c, unread: false, unreadCount: 0, lastReadAt: new Date().toISOString() }
              : c,
          ),
        );
      } catch (e) {
        if (esSinPermiso(e)) setSinAcceso(channelId);
        else setError(formatApiError(e, "No se pudieron cargar los mensajes"));
      } finally {
        setLoadingMessages(false);
      }
    },
    [token, currentUserId],
  );

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  // Antes de pintar: si no, se veía un instante «Canal listo» y sin carriles, y todo brincaba al empezar a cargar.
  useLayoutEffect(() => {
    if (!activeId) return;
    setThreadRoot(null);
    setThreadReplies([]);
    setSearchHits([]);
    setSearchQ("");
    setShowPins(false);
    setPinned([]);
    void loadMessages(activeId);
  }, [activeId, loadMessages]);

  useEffect(() => {
    const target = deepMsgRef.current;
    if (target == null || loadingMessages || !activeId) return;
    if (!messages.some((m) => m.id === target)) {
      deepMsgRef.current = null;
      return;
    }
    deepMsgRef.current = null;
    skipAutoScrollRef.current = true;
    setHighlightId(target);
    syncChatUrl(activeId, target);
    nearBottomRef.current = false;
    requestAnimationFrame(() => {
      document.getElementById(`msg-${target}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const t = window.setTimeout(() => setHighlightId((cur) => (cur === target ? null : cur)), 2800);
    return () => window.clearTimeout(t);
  }, [messages, loadingMessages, activeId, syncChatUrl]);

  useEffect(() => {
    if (skipAutoScrollRef.current || deepMsgRef.current != null) return;
    if (!nearBottomRef.current) {
      setShowJump(true);
      return;
    }
    scrollMessagesToBottom();
    setShowJump(false);
  }, [messages, activeId]);

  // Las tarjetas ligadas (cotización, actividad…) se cargan después del mensaje y alargan la lista: sin esto el canal se
  // abría con el último globo cortado. Mientras la persona esté al final, el final se queda a la vista.
  useEffect(() => {
    const lista = messagesRef.current;
    const interior = lista?.firstElementChild;
    if (!lista || !interior || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (nearBottomRef.current && !skipAutoScrollRef.current && deepMsgRef.current == null) lista.scrollTop = lista.scrollHeight;
    });
    ro.observe(interior);
    // También cuando se achica la ventana de la lista: sale el teclado, crece el redactor o aparece «¿A quién le llega?».
    ro.observe(lista);
    return () => ro.disconnect();
  }, [activeId]);

  useEffect(() => {
    if (!token) return;
    const socket = createRealtimeSocket(getSocketBaseUrl(), {
      transports: ["polling", "websocket"],
      auth: { token },
    });
    socketRef.current = socket;
    socket.emit("chat:presence", { status: "online" });

    socket.on("chat:message", (msg: Message) => {
      const isMine = msg.authorId === currentUserId;
      const isMuted = mutedIdsRef.current.has(msg.channelId);
      if (!isMine && msg.id > 0) {
        queueReceiptRef.current(msg.channelId, msg.id, false);
        const looking =
          document.visibilityState === "visible" &&
          ((msg.channelId === activeIdRef.current && !msg.parentId && nearBottomRef.current) ||
            (msg.parentId != null && threadRootRef.current?.id === msg.parentId));
        if (looking) queueReceiptRef.current(msg.channelId, msg.id, true);
      }
      const mergeIncoming = (prev: Message[]) => {
        const existing = prev.find((m) => m.id === msg.id);
        if (existing) return prev.map((m) => (m.id === msg.id ? mergeMessage(m, msg) : m));
        const withoutOptimistic = prev.filter(
          (m) =>
            !(
              m.pending &&
              m.authorId === msg.authorId &&
              m.parentId === msg.parentId &&
              m.body === msg.body
            ),
        );
        return [...withoutOptimistic, msg];
      };
      if (msg.channelId === activeIdRef.current && !msg.parentId) {
        setMessages(mergeIncoming);
        void apiFetch(`chat/channels/${msg.channelId}/read`, token, { method: "PATCH" });
        setChannels((prev) =>
          prev.map((c) =>
            c.id === msg.channelId ? { ...c, lastReadAt: msg.createdAt || new Date().toISOString() } : c,
          ),
        );
        // La respuesta del asistente que yo pedí no me suena como mensaje de otra persona.
        if (!isMine && !isMuted && msg.pedidoPor?.id !== currentUserId) {
          playPingRef.current();
          notifyRef.current(msg);
        }
      } else if (
        msg.channelId === activeIdRef.current &&
        threadRootRef.current &&
        msg.parentId === threadRootRef.current.id
      ) {
        setThreadReplies(mergeIncoming);
      } else {
        if (!isMine && !isMuted) {
          playPingRef.current();
          notifyRef.current(msg);
        }
        setChannels((prev) =>
          prev.map((c) =>
            c.id === msg.channelId
              ? {
                  ...c,
                  unread: true,
                  unreadCount: (c.unreadCount ?? 0) + 1,
                  lastMessageAt: msg.createdAt,
                  lastMessagePreview: msg.body,
                }
              : c,
          ),
        );
      }
    });

    socket.on("chat:message-updated", (msg: Message) => {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? mergeMessage(m, msg) : m)));
      setThreadReplies((prev) => prev.map((m) => (m.id === msg.id ? mergeMessage(m, msg) : m)));
      if (threadRootRef.current?.id === msg.id) {
        setThreadRoot((prev) => (prev ? mergeMessage(prev, msg) : msg));
      }
      setPinned((prev) => {
        const exists = prev.some((m) => m.id === msg.id);
        if (msg.pinnedAt) {
          return exists ? prev.map((m) => (m.id === msg.id ? msg : m)) : [msg, ...prev];
        }
        return prev.filter((m) => m.id !== msg.id);
      });
    });

    const onDeleted = (payload: DeletedPayload) => applyDeletedRef.current(payload);
    socket.on("chat:message-deleted", onDeleted);
    socket.on("chat:message:deleted", onDeleted);

    socket.on(
      "chat:channel-activity",
      (payload: { channelId: number; messageId?: number; authorId?: number; preview?: string; at?: string }) => {
      if (
        payload.messageId &&
        payload.authorId !== currentUserId &&
        payload.channelId !== activeIdRef.current
      ) {
        queueReceiptRef.current(payload.channelId, payload.messageId, false);
      }
      if (payload.channelId === activeIdRef.current) return;
      setChannels((prev) =>
        prev.map((c) =>
          c.id === payload.channelId
            ? {
                ...c,
                unread: true,
                unreadCount: (c.unreadCount ?? 0) + 1,
                lastMessageAt: payload.at ?? c.lastMessageAt,
                lastMessagePreview: payload.preview ?? c.lastMessagePreview,
              }
            : c,
        ),
      );
    });

    socket.on("chat:typing", (payload: { channelId: number; userId: number; nombre: string; at: number }) => {
      if (payload.channelId !== activeIdRef.current || payload.userId === currentUserId) return;
      setTypingUsers((prev) => ({ ...prev, [payload.userId]: { nombre: payload.nombre, at: payload.at } }));
    });

    socket.on("chat:presence", (payload: { userId: number; status: "online" | "away" }) => {
      setPresence((prev) => ({ ...prev, [payload.userId]: payload.status }));
    });

    // Trae solo lo que cambió (tema, foto o ícono): se mezcla sin borrar lo demás.
    socket.on(
      "chat:channel-updated",
      (payload: { id: number } & Partial<Pick<Channel, "topic" | "fotoUrl" | "icono" | "iconoColor">>) => {
        const { id, ...cambios } = payload;
        setDetail((prev) => (prev && prev.id === id ? { ...prev, ...cambios } : prev));
        setChannels((prev) => prev.map((c) => (c.id === id ? { ...c, ...cambios } : c)));
      },
    );

    socket.on(
      "chat:receipt",
      (payload: { receipts?: Array<MessageReceipt & { messageId: number }> }) => {
        applyReceiptsRef.current(payload.receipts);
        const openId = readInfoIdRef.current;
        if (openId != null && payload.receipts?.some((r) => r.messageId === openId)) {
          void reloadReadInfoRef.current(openId);
        }
      },
    );

    socket.on("chat:members-changed", (payload: { channelId: number; retirado?: boolean }) => {
      if (payload.retirado) {
        // Me quitaron: la conversación sale de la lista y, si la tenía abierta, se cierra.
        if (payload.channelId === activeIdRef.current) {
          setActiveId(null);
          setDetail(null);
          setInfoOpen(false);
          setMobilePane("list");
          toast.info("Ya no estás en este grupo.");
        }
        setChannels((prev) => prev.filter((c) => c.id !== payload.channelId));
        return;
      }
      if (payload.channelId === activeIdRef.current) {
        void apiFetch(`chat/channels/${payload.channelId}`, token)
          .then((ch) => ch && setDetail(ch))
          .catch(() => {});
      }
      void loadChannels();
    });

    const gapFill = () => {
      const chId = activeIdRef.current;
      if (chId != null) void loadMessages(chId);
    };
    socket.on("connect", gapFill);
    socket.on("reconnect", gapFill);

    const onVis = () => {
      socket.emit("chat:presence", { status: document.visibilityState === "visible" ? "online" : "away" });
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      document.removeEventListener("visibilitychange", onVis);
      socket.off("connect", gapFill);
      socket.off("reconnect", gapFill);
      socket.emit("chat:presence", { status: "away" });
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, currentUserId, loadChannels, loadMessages]);

  useEffect(() => {
    if (detail?.readOnly) return;
    const incoming = [...messages, ...threadReplies, ...(threadRoot ? [threadRoot] : [])].filter(
      (m) => m.authorId !== currentUserId && m.id > 0,
    );
    for (const m of incoming) queueReceipt(m.channelId, m.id, false);

    const markVisible = (entries: IntersectionObserverEntry[]) => {
      if (document.visibilityState !== "visible") return;
      for (const entry of entries) {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.55) continue;
        const el = entry.target as HTMLElement;
        const id = Number(el.dataset.incomingMsg);
        const channelId = Number(el.dataset.channelId);
        if (id > 0 && channelId > 0) queueReceipt(channelId, id, true);
      }
    };
    const observer = new IntersectionObserver(markVisible, { threshold: [0.55, 1] });
    document.querySelectorAll<HTMLElement>("[data-incoming-msg]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [messages, threadReplies, threadRoot, currentUserId, detail?.readOnly, queueReceipt]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== "visible" || detail?.readOnly) return;
      document.querySelectorAll<HTMLElement>("[data-incoming-msg]").forEach((el) => {
        const rect = el.getBoundingClientRect();
        const visible = rect.bottom > 0 && rect.top < window.innerHeight && rect.height > 0;
        if (!visible) return;
        const id = Number(el.dataset.incomingMsg);
        const channelId = Number(el.dataset.channelId);
        if (id > 0 && channelId > 0) queueReceipt(channelId, id, true);
      });
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [detail?.readOnly, queueReceipt]);

  useEffect(() => {
    // Ctrl K ya lo atiende la paleta de la barra superior (módulos, clientes, folios y personas);
    // aquí «Buscar conversación o mensaje» cubre el salto entre canales.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setEmojiPickerFor(null);
        setComposerEmojiFor(null);
        setEntityPickerOpen(false);
        setShowNewChannel(false);
        setShowDm(false);
        setShowInvite(false);
        setReadInfoId(null);
        setThreadRoot(null);
        setMobilePane((pane) => (pane === "panel" ? "chat" : pane));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (emojiPickerFor == null) return;
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-emoji-picker]")) setEmojiPickerFor(null);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [emojiPickerFor]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !activeId) return;
    socket.emit("chat:join", { channelId: activeId });
    return () => {
      socket.emit("chat:leave", { channelId: activeId });
    };
  }, [activeId]);

  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setTypingUsers((prev) => {
        const next: typeof prev = {};
        for (const [k, v] of Object.entries(prev)) {
          if (now - v.at < 2800) next[Number(k)] = v;
        }
        return next;
      });
    }, 800);
    return () => clearInterval(id);
  }, []);

  const emitTyping = () => {
    if (!activeId || !socketRef.current) return;
    if (typingTimer.current) return;
    socketRef.current.emit("chat:typing", { channelId: activeId, nombre: currentUserName });
    typingTimer.current = setTimeout(() => {
      typingTimer.current = null;
    }, 1200);
  };

  const openThread = async (msg: Message) => {
    setThreadRoot(msg);
    setMobilePane("panel");
    syncChatUrl(msg.channelId, msg.id);
    try {
      const data = await apiFetch(
        `chat/channels/${msg.channelId}/messages?parentId=${msg.id}&limit=100`,
        token,
      );
      setThreadReplies(Array.isArray(data?.messages) ? data.messages : []);
    } catch {
      setThreadReplies([]);
    }
  };

  const uploadFile = async (file: File): Promise<Attachment | null> => {
    if (file.size > 20 * 1024 * 1024) {
      setError("El archivo excede el límite de 20 MB");
      return null;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      // Si es una nota de voz o un audio, la API guarda cuánto dura (así el reproductor no espera a cargar el archivo).
      const duracion = esNotaDeVoz(file.name) || file.type.startsWith("audio/") ? await leerDuracionDeArchivo(file) : null;
      if (duracion != null) form.append("duracionMs", String(duracion));
      const res = await fetch(buildApiUrl("chat/upload"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      if (!res.ok) throw new Error(await res.text().catch(() => `HTTP ${res.status}`));
      return (await res.json()) as Attachment;
    } catch (e) {
      setError(formatApiError(e, "No se pudo subir el archivo"));
      return null;
    } finally {
      setUploading(false);
    }
  };

  /** Foto del canal (Adam, 18-12-2026): se sube como adjunto y se fija; `null` la quita. */
  const cambiarFotoCanal = async (file: File | null) => {
    if (!activeId || !token) return;
    try {
      let url: string | null = null;
      if (file) {
        const subida = await uploadFile(file);
        if (!subida) return;
        url = subida.url;
      }
      const ch = await apiFetch(`chat/channels/${activeId}/foto`, token, {
        method: "PATCH",
        body: JSON.stringify({ url }),
      });
      setDetail(ch);
      setChannels((prev) => prev.map((c) => (c.id === activeId ? { ...c, fotoUrl: ch.fotoUrl } : c)));
    } catch (e) {
      setError(formatApiError(e, "No se pudo cambiar la foto del canal"));
    }
  };

  const onPickFile = async (file: File | undefined, isThread: boolean) => {
    if (!file) return;
    const result = await uploadFile(file);
    if (!result) return;
    if (isThread) setThreadAttachment(result);
    else setAttachment(result);
  };

  const nuevoItemAsistente = (texto: string, canalId: number, publicada = false) => {
    const id = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setAsistente((prev) => [...prev.slice(-19), { id, pregunta: texto, estado: "esperando", canalId, publicada }]);
    return id;
  };
  const errorDelAsistente = (e: unknown) => (e instanceof Error && e.message ? e.message : "El asistente no respondió: intenta de nuevo.");

  /**
   * Pregunta privada desde un canal: el `@asistente` de siempre en #general (API anterior) y las sugerencias del
   * panel. No se publica nada; la respuesta se pinta en el panel de arriba del redactor, solo para quien pregunta.
   * Con el chat privado encendido también queda guardada en su conversación con el asistente.
   */
  const preguntar = async (texto: string) => {
    if (!activeId) return;
    const canalId = activeId;
    const id = nuevoItemAsistente(texto, canalId);
    try {
      const respuesta = estadoAsist?.privado
        ? await preguntarAsistente(token, texto, null, "privado")
        : await preguntarAsistente(token, texto, canalId);
      setAsistente((prev) => prev.map((it) => (it.id === id ? { ...it, estado: "listo", respuesta } : it)));
      void refrescarEstadoAsistente();
    } catch (e) {
      setAsistente((prev) => prev.map((it) => (it.id === id ? { ...it, estado: "error", error: errorDelAsistente(e) } : it)));
    }
  };

  /**
   * `@asistente` en un canal, con los grupos encendidos: el mensaje ya se publicó como cualquiera. Lo que el
   * asistente puede decirle a todos lo publica él en el canal; lo personal llega aquí, en privado, con el porqué.
   */
  const preguntarEnGrupo = async (texto: string, canalId: number) => {
    setAsistenteContesta((prev) => [...prev, canalId]);
    try {
      const r = await preguntarAsistente(token, texto, canalId, "grupo");
      if (r.publicado && r.mensaje) {
        const publicado = r.mensaje as Message;
        // Suele llegar antes por el socket: si ya está, no se repite.
        if (activeIdRef.current === canalId) {
          setMessages((prev) => (prev.some((m) => m.id === publicado.id) ? prev : [...prev, publicado]));
          nearBottomRef.current = true;
        }
      } else {
        const id = nuevoItemAsistente(texto, canalId, true);
        setAsistente((prev) => prev.map((it) => (it.id === id ? { ...it, estado: "listo", respuesta: r } : it)));
      }
      void refrescarEstadoAsistente();
    } catch (e) {
      const id = nuevoItemAsistente(texto, canalId, true);
      setAsistente((prev) => prev.map((it) => (it.id === id ? { ...it, estado: "error", error: errorDelAsistente(e) } : it)));
    } finally {
      setAsistenteContesta((prev) => {
        const i = prev.indexOf(canalId);
        return i < 0 ? prev : [...prev.slice(0, i), ...prev.slice(i + 1)];
      });
    }
  };

  /**
   * `bodyOverride` lo usa el sticker: manda su emoji de una vez sin pasar por el
   * borrador, así que tampoco lo vacía ni se lleva el adjunto que estuviera
   * esperando. `medio` es lo mismo para un sticker propio o un mensaje de video.
   * Devuelve si quedó enviado.
   */
  const send = async (parentId?: number | null, bodyOverride?: string, confirmado = false, medio?: Attachment): Promise<boolean> => {
    if (!activeId || sending) return false;
    const suelto = bodyOverride != null || medio != null;
    const text = (suelto ? bodyOverride ?? "" : parentId ? threadDraft : draft).trim();
    const att = medio ?? (suelto ? null : parentId ? threadAttachment : attachment);
    if (!text && !att) return false;
    // Sala del cliente: un mensaje nuevo cae en el carril elegido; una respuesta hereda el del mensaje que contesta (API).
    const carrilEnvio = parentId ? carrilDeRespuesta(parentId) : carrilDeEnvio;
    if (!parentId && cargandoCarriles) return false;
    if (!parentId && sinDestino) {
      setFaltaDestino(true);
      return false;
    }
    if (carrilEnvio?.externa && !confirmado && text) {
      let motivos: MotivoGuardia[] = [];
      try {
        motivos = (await apiFetch("chat/guardia-cliente", token, { method: "POST", body: JSON.stringify({ texto: text }) }))?.motivos ?? [];
      } catch {
        // Si la revisión previa falla, la API igual la hace al enviar y lo detiene.
      }
      if (motivos.length) {
        setConfirmAction({
          title: `Esto lo ve el cliente`,
          message: `${motivos.map((m) => `${m.texto} («${m.fragmento}»)`).join(" ")} ¿Lo mandas así a «${carrilEnvio.nombre}»?`,
          confirmLabel: "Enviar así",
          fn: async () => {
            await send(parentId, bodyOverride, true, medio);
          },
        });
        return false;
      }
    }
    const canalId = activeId;
    const mencionaAsistente = !parentId && !suelto && !att && MENCION_ASISTENTE.test(text);
    // API anterior (o el estado no llegó): en #general la pregunta va al asistente y no se publica.
    if (mencionaAsistente && estadoAsist == null && esGeneral) {
      setDraft("");
      if (activeId != null) {
        draftsRef.current[activeId] = "";
        persistDrafts();
      }
      void preguntar(text);
      return true;
    }
    const clientMsgId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimistic: Message = {
      id: -Math.floor(Math.random() * 1e9),
      clientMsgId,
      pending: true,
      channelId: activeId,
      authorId: currentUserId,
      parentId: parentId ?? null,
      kind: "TEXT",
      body: text || (att?.name ? `Archivo: ${att.name}` : ""),
      attachmentUrl: att?.url ?? null,
      attachmentName: att?.name ?? null,
      duracionMs: duracionValida(att?.duracionMs),
      createdAt: new Date().toISOString(),
      author: { id: currentUserId, nombre: currentUserName, email: "" },
      replyCount: 0,
      reactions: [],
      receipt: { state: "sent", readCount: 0, recipientCount: 0 },
      audienciaId: carrilEnvio?.id ?? null,
    };
    setSending(true);
    if (parentId) {
      if (!suelto) {
        setThreadDraft("");
        setThreadAttachment(null);
      }
      setThreadReplies((prev) => [...prev, optimistic]);
    } else {
      if (!suelto) {
        setDraft("");
        if (activeId != null) {
          draftsRef.current[activeId] = "";
          persistDrafts();
        }
        setAttachment(null);
      }
      if (esSala) elegirDestino(elegidoTrasEnviar(carrilEnvio));
      arroba.cerrar();
      setMessages((prev) => [...prev, optimistic]);
      nearBottomRef.current = true;
    }
    try {
      const msg = await apiFetch(`chat/channels/${activeId}/messages`, token, {
        method: "POST",
        body: JSON.stringify({
          body: text,
          parentId: parentId ?? null,
          ...(carrilEnvio && !parentId ? { audienciaId: carrilEnvio.id } : {}),
          ...(confirmado ? { confirmarGuardia: true } : {}),
          attachmentUrl: att?.url ?? null,
          attachmentName: att?.name ?? null,
          // Solo con audio y si la API ya la devolvió al subir; sin ella el servidor la deja en null.
          ...(duracionValida(att?.duracionMs) != null ? { duracionMs: duracionValida(att?.duracionMs) } : {}),
        }),
      });
      const replaceOptimistic = (prev: Message[]) => {
        const without = prev.filter((m) => m.clientMsgId !== clientMsgId && m.id !== msg.id);
        return [...without, msg];
      };
      if (parentId) {
        setThreadReplies(replaceOptimistic);
        setMessages((prev) =>
          prev.map((m) => (m.id === parentId ? { ...m, replyCount: (m.replyCount ?? 0) + 1 } : m)),
        );
      } else {
        setMessages(replaceOptimistic);
      }
      // Con los grupos encendidos el mensaje ya está en el canal; ahora sí se le pregunta al asistente.
      if (mencionaAsistente && estadoAsist?.grupos) void preguntarEnGrupo(text, canalId);
      setChannels((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? {
                ...c,
                lastMessageAt: msg.createdAt,
                lastMessagePreview: msg.body,
                unread: false,
                unreadCount: 0,
              }
            : c,
        ),
      );
      return true;
    } catch (e) {
      const markFailed = (prev: Message[]) =>
        prev.map((m) => (m.clientMsgId === clientMsgId ? { ...m, pending: false, failed: true } : m));
      if (parentId) setThreadReplies(markFailed);
      else setMessages(markFailed);
      setError(formatApiError(e, "No se pudo enviar el mensaje"));
      return false;
    } finally {
      setSending(false);
    }
  };

  /** Mensaje de video abierto: en la conversación o en el hilo. */
  const [grabarPara, setGrabarPara] = useState<{ parentId: number | null } | null>(null);
  const [puedeGrabar, setPuedeGrabar] = useState(false);
  useEffect(() => setPuedeGrabar(formatoDeVideo() != null), []);
  const mandarVideo = async (parentId: number | null, video: Blob, ms: number) => {
    try {
      const subido = await subirVideo(token, video, ms);
      if (await send(parentId, undefined, false, subido)) return true;
      // El video sigue en el diálogo para volver a mandarlo: la burbuja con falla sobraría.
      const sinEste = (prev: Message[]) => prev.filter((m) => !(m.failed && m.attachmentUrl === subido.url));
      setMessages(sinEste);
      setThreadReplies(sinEste);
      return false;
    } catch (e) {
      setError(formatApiError(e, "No se pudo subir el video"));
      return false;
    }
  };

  const guardarSticker = async (m: Message) => {
    try {
      await apiFetch(`chat/messages/${m.id}/sticker`, token, { method: "POST" });
      toast.success("Guardado en tus stickers.");
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar el sticker"));
    }
  };

  const react = async (messageId: number, emoji: string) => {
    try {
      const updated = await apiFetch(`chat/messages/${messageId}/reactions`, token, {
        method: "POST",
        body: JSON.stringify({ emoji }),
      });
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setThreadReplies((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch {
      /* ignore */
    }
  };

  const saveEdit = async (messageId: number) => {
    try {
      const updated = await apiFetch(`chat/messages/${messageId}`, token, {
        method: "PATCH",
        body: JSON.stringify({ body: editDraft }),
      });
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setThreadReplies((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditingId(null);
    } catch (e) {
      setError(formatApiError(e, "No se pudo editar el mensaje"));
    }
  };

  const togglePin = async (messageId: number) => {
    try {
      const updated = await apiFetch(`chat/messages/${messageId}/pin`, token, { method: "POST" });
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setThreadReplies((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setPinned((prev) => {
        if (updated.pinnedAt) {
          const exists = prev.some((m) => m.id === updated.id);
          return exists ? prev.map((m) => (m.id === updated.id ? updated : m)) : [updated, ...prev];
        }
        return prev.filter((m) => m.id !== updated.id);
      });
    } catch (e) {
      setError(formatApiError(e, "No se pudo fijar el mensaje"));
    }
  };

  const askDelete = (message: Message) => {
    if (!canDeleteMessages || message.pending || message.id <= 0 || message.deleted) return;
    setConfirmAction({
      title: "Eliminar mensaje",
      message: "¿Eliminar este mensaje para todos? Desaparece del canal, de los fijados y de la búsqueda.",
      confirmLabel: "Eliminar",
      danger: true,
      fn: async () => {
        try {
          const removed = await apiFetch(`chat/messages/${message.id}`, token, { method: "DELETE" });
          applyDeletedRef.current(removed ?? { id: message.id, channelId: message.channelId, parentId: message.parentId, authorId: message.authorId, createdAt: message.createdAt });
        } catch (e) {
          setError(formatApiError(e, "No se pudo eliminar el mensaje"));
        }
      },
    });
  };

  const toggleChannelMute = async () => {
    if (!activeId || detail?.readOnly) return;
    const next = !detail?.muted;
    try {
      const ch = await apiFetch(`chat/channels/${activeId}/mute`, token, {
        method: "PATCH",
        body: JSON.stringify({ muted: next }),
      });
      setDetail(ch);
      setChannels((prev) =>
        prev.map((c) => (c.id === activeId ? { ...c, muted: ch.muted, mutedUntil: ch.mutedUntil } : c)),
      );
    } catch (e) {
      setError(formatApiError(e, "No se pudo silenciar el canal"));
    }
  };

  const jumpToMessage = (msg: { id: number }) => {
    setHighlightId(msg.id);
    setShowPins(false);
    setMobilePane("chat");
    if (activeId) syncChatUrl(activeId, msg.id);
    requestAnimationFrame(() => {
      document.getElementById(`msg-${msg.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    window.setTimeout(() => setHighlightId((cur) => (cur === msg.id ? null : cur)), 2800);
  };

  /**
   * Ir a un mensaje del canal abierto aunque no esté cargado: se piden los mensajes alrededor de él
   * (`aroundId`) y el salto ocurre cuando llegan.
   */
  const goToMessage = (id: number) => {
    if (messages.some((m) => m.id === id)) {
      jumpToMessage({ id });
      return;
    }
    if (!activeId) return;
    setShowPins(false);
    nearBottomRef.current = false;
    pendingJumpRef.current = id;
    void loadMessages(activeId, { aroundId: id });
  };

  useEffect(() => {
    const target = pendingJumpRef.current;
    if (target == null || loadingMessages) return;
    if (!messages.some((m) => m.id === target)) return;
    pendingJumpRef.current = null;
    jumpToMessage({ id: target });
  }, [messages, loadingMessages]); // eslint-disable-line react-hooks/exhaustive-deps

  const onFilesDropped = async (files: FileList | File[], isThread = false) => {
    const list = Array.from(files);
    if (!list.length) return;
    await onPickFile(list[0], isThread);
  };

  const createChannel = async () => {
    if (!newChannelName.trim() || creatingChannel) return;
    setCreatingChannel(true);
    setNewChannelError(null);
    try {
      const topic = newChannelTopic.trim();
      const description = newChannelDescription.trim();
      const ch = await apiFetch("chat/channels", token, {
        method: "POST",
        body: JSON.stringify({
          name: newChannelName.trim(),
          kind: newChannelPrivate ? "PRIVATE" : "PUBLIC",
          ...(topic ? { topic } : {}),
          ...(description ? { description } : {}),
        }),
      });
      setShowNewChannel(false);
      setNewChannelName("");
      setNewChannelTopic("");
      setNewChannelDescription("");
      setNewChannelPrivate(false);
      await loadChannels();
      if (ch?.id) selectChannel(ch.id);
    } catch (e) {
      setNewChannelError(formatApiError(e, "No se pudo crear el canal"));
    } finally {
      setCreatingChannel(false);
    }
  };

  const searchColleagues = async (q: string) => {
    setColleagueQ(q);
    try {
      const data = await apiFetch(`chat/colleagues?q=${encodeURIComponent(q)}`, token);
      setColleagues(Array.isArray(data) ? data : []);
    } catch {
      setColleagues([]);
    }
  };

  const openEntityPicker = (
    kind: MentionEntity["kind"],
    target: "main" | "thread" = "main",
  ) => {
    setEntityKind(kind);
    setEntityTarget(target);
    setEntityQ("");
    setEntityResults([]);
    setEntityPickerOpen(true);
  };

  const insertEntityMention = (entity: MentionEntity) => {
    const token = entityMentionToken(entity.label, entity.href ?? "/");

    // Con el compositor montado, la liga entra donde estaba el cursor y el foco vuelve ahí mismo.
    const handle = entityTarget === "thread" ? threadComposerRef.current : composerRef.current;
    if (handle) {
      handle.insertarToken(token);
    } else if (entityTarget === "thread") {
      setThreadDraft((prev) => insertMentionToken(prev, token).markup);
    } else {
      setDraft((prev) => {
        const next = insertMentionToken(prev, token).markup;
        if (activeId != null) {
          draftsRef.current[activeId] = next;
          persistDrafts();
        }
        return next;
      });
    }
    setEntityPickerOpen(false);
  };

  const openDm = async (userId: number) => {
    try {
      const ch = await apiFetch("chat/dm", token, {
        method: "POST",
        body: JSON.stringify({ userId }),
      });
      setShowDm(false);
      await loadChannels();
      if (ch?.id) selectChannel(ch.id);
    } catch (e) {
      setError(formatApiError(e, "No se pudo abrir la conversación"));
    }
  };

  const runSearch = async (q: string, scope: SearchScope = searchScope) => {
    setSearchQ(q);
    const seq = ++searchSeqRef.current;
    if (q.trim().length < 2) {
      setSearchHits([]);
      return;
    }
    try {
      const data = await apiFetch(
        `chat/search?q=${encodeURIComponent(q)}${scope === "channel" ? `&channelId=${activeId ?? ""}` : ""}`,
        token,
      );
      if (seq !== searchSeqRef.current) return;
      setSearchHits(Array.isArray(data?.messages) ? data.messages : []);
    } catch {
      if (seq !== searchSeqRef.current) return;
      setSearchHits([]);
    }
  };

  const changeSearchScope = (scope: SearchScope) => {
    setSearchScope(scope);
    void runSearch(searchQ, scope);
  };

  /** Resultado de búsqueda: abre su canal si es otro y salta al mensaje (al original, si es respuesta). */
  const openSearchHit = (hit: Message) => {
    setSearchOpen(false);
    const target = hit.parentId ?? hit.id;
    if (hit.channelId !== activeId) {
      selectChannel(hit.channelId);
      deepMsgRef.current = target;
      pendingJumpRef.current = target;
      nearBottomRef.current = false;
      syncChatUrl(hit.channelId, target);
      return;
    }
    goToMessage(target);
  };

  const saveTopic = async (next: string) => {
    if (!activeId) return;
    try {
      const ch = await apiFetch(`chat/channels/${activeId}/topic`, token, {
        method: "PATCH",
        body: JSON.stringify({ topic: next }),
      });
      setDetail(ch);
    } catch (e) {
      setError(formatApiError(e, "No se pudo actualizar el tema"));
    }
  };

  const addMemberToChannel = async (userId: number) => {
    if (!activeId) return;
    try {
      const ch = await apiFetch(`chat/channels/${activeId}/members`, token, {
        method: "POST",
        body: JSON.stringify({ userId }),
      });
      // El aviso «X agregó a Y» llega a la conversación por el socket: aquí no se recarga nada.
      if (activeIdRef.current === ch?.id) setDetail(ch);
      setChannels((prev) => prev.map((c) => (c.id === ch?.id ? { ...c, memberCount: ch.memberCount ?? c.memberCount } : c)));
      setShowInvite(false);
    } catch (e) {
      setShowInvite(false);
      setError(formatApiError(e, "No se pudo agregar a la persona"));
    }
  };

  const quitarMiembro = (m: ChannelMember) => {
    if (!activeId || !detail) return;
    const channelId = activeId;
    setConfirmAction({
      title: `Quitar a ${m.nombre}`,
      message: `${m.nombre} deja de ver «${detail.name}». En la conversación queda el aviso de que se le quitó.`,
      confirmLabel: "Quitar",
      danger: true,
      fn: async () => {
        try {
          const ch = await apiFetch(`chat/channels/${channelId}/members/${m.id}`, token, { method: "DELETE" });
          if (ch && activeIdRef.current === channelId) setDetail(ch);
        } catch (e) {
          setError(formatApiError(e, "No se pudo quitar a la persona"));
        }
      },
    });
  };

  const leaveCurrentChannel = () => {
    if (!activeId || !detail) return;
    const channelId = activeId;
    setConfirmAction({
      title: "Salir del grupo",
      message: `¿Salir de «${detail.name}»? En la conversación queda el aviso de que saliste.`,
      confirmLabel: "Salir",
      danger: true,
      fn: async () => {
        try {
          await apiFetch(`chat/channels/${channelId}/leave`, token, { method: "DELETE" });
          setActiveId(null);
          await loadChannels();
        } catch (e) {
          setError(formatApiError(e, "No se pudo salir del grupo"));
        }
      },
    });
  };

  /** Baja solo la lista de mensajes: scrollIntoView también movía los contenedores de la página. */
  function scrollMessagesToBottom() {
    const el = messagesRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }

  const onScrollMessages = () => {
    const el = messagesRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    nearBottomRef.current = siguePegadoAlFinal({ pegado: nearBottomRef.current, topAntes: topAnteriorRef.current, top: el.scrollTop, distancia: distance });
    topAnteriorRef.current = el.scrollTop;
    if (nearBottomRef.current) setShowJump(false);
  };

  // El panel privado del asistente le quita alto a la conversación: si se estaba al final, se queda al final.
  useEffect(() => {
    if (!nearBottomRef.current) return;
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [asistente, asistenteContesta]);

  // A quién se puede arrobar: lo dice la API; con una anterior quedan los miembros.
  const detalleId = detail?.id ?? null;
  const cuantos = detail?.members?.length ?? 0;
  useEffect(() => {
    if (detalleId == null) {
      setMencionables([]);
      return;
    }
    let vivo = true;
    const miembros = (detail?.members ?? []).filter((m) => m.id !== currentUserId);
    setMencionables(miembros);
    apiFetch(`chat/channels/${detalleId}/mencionables`, token)
      .then((lista) => {
        if (vivo && Array.isArray(lista)) setMencionables(lista);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [detalleId, cuantos, token, currentUserId]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Nexi en la @: solo en grupos donde contesta (con un API anterior, en #general). */
  const nexiEnLaArroba =
    detail == null || detail.kind === "DIRECT"
      ? null
      : estadoAsist?.grupos
        ? "Contesta aquí lo que todos pueden ver; lo tuyo, en privado"
        : estadoAsist == null && esGeneral
          ? "Pregúntale de NEXARA · solo tú ves la respuesta"
          : null;
  const arroba = useArroba({ textareaRef: composerRef, personas: mencionables, nexi: nexiEnLaArroba });
  // Nexi no contesta dentro de un hilo: ahí no se ofrece.
  const arrobaHilo = useArroba({ textareaRef: threadComposerRef, personas: mencionables, nexi: null });

  // Al cambiar de conversación o de hilo la lista de la @ no se queda abierta.
  useEffect(() => {
    arroba.cerrar();
    arrobaHilo.cerrar();
  }, [activeId, threadRoot?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onDraftChange = (value: string) => {
    setDraft(value);
    if (activeId != null) {
      draftsRef.current[activeId] = value;
      persistDrafts();
    }
    emitTyping();
    arroba.alCambiar(value);
  };

  const cargarMenciones = async (mas: boolean) => {
    const antesDe = mas ? misMenciones.lista.at(-1)?.id : undefined;
    setMisMenciones((p) => ({ ...p, cargando: true, error: null }));
    try {
      const r = await apiFetch(`chat/mis-menciones${antesDe ? `?beforeId=${antesDe}` : ""}`, token);
      const nuevas: Message[] = Array.isArray(r?.messages) ? r.messages : [];
      setMisMenciones((p) => ({ lista: antesDe ? [...p.lista, ...nuevas] : nuevas, cargando: false, error: null, hayMas: Boolean(r?.hasMore) }));
    } catch (e) {
      setMisMenciones((p) => ({ ...p, cargando: false, error: formatApiError(e, "No se pudieron cargar tus menciones") }));
    }
  };

  /** Tocar la foto en la lista: un directo abre la ficha de esa persona; un grupo, su conversación con la info. */
  const tocarFoto = (c: Channel) => {
    if (c.kind === "DIRECT" && c.peer && abrirFicha) {
      abrirFicha({ id: c.peer.id, nombre: c.peer.nombre || c.name, avatarUrl: c.peer.avatarUrl });
      return;
    }
    if (c.id !== activeId) selectChannel(c.id);
    // La mesa de prospectos no tiene info de grupo: se abre y ya.
    if (esMesaDeClientes(c.slug)) return;
    setThreadRoot(null);
    setInfoOpen(true);
    if (esTelefono()) setMobilePane("panel");
  };

  const seguirLiga = (id: number) => {
    if (compacta || id === activeIdRef.current || channels.length === 0) return;
    if (channels.some((c) => c.id === id)) {
      selectChannel(id);
      return;
    }
    // Un directo recién creado todavía no está en la lista.
    setDraft("");
    setThreadRoot(null);
    deepChannelRef.current = id;
    void loadChannels();
  };

  /** «Buscar conversación o mensaje»: además de filtrar la lista, busca el texto en todos los canales. */
  useEffect(() => {
    const q = sidebarFilter.trim();
    const seq = ++listSearchSeqRef.current;
    if (q.length < 2) {
      setListHits([]);
      setListSearching(false);
      return;
    }
    setListSearching(true);
    const timer = window.setTimeout(() => {
      void apiFetch(`chat/search?q=${encodeURIComponent(q)}`, token)
        .then((data) => {
          if (seq !== listSearchSeqRef.current) return;
          setListHits(Array.isArray(data?.messages) ? data.messages.slice(0, 20) : []);
        })
        .catch(() => {
          if (seq === listSearchSeqRef.current) setListHits([]);
        })
        .finally(() => {
          if (seq === listSearchSeqRef.current) setListSearching(false);
        });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [sidebarFilter, token]);

  const typingLabel = useMemo(() => {
    const names = Object.values(typingUsers).map((t) => t.nombre);
    if (!names.length) return "";
    if (names.length === 1) return `${names[0]} está escribiendo`;
    if (names.length === 2) return `${names[0]} y ${names[1]} están escribiendo`;
    return "Varias personas están escribiendo";
  }, [typingUsers]);

  const totalUnread = useMemo(
    () => channels.reduce((sum, c) => sum + (c.unreadCount ?? 0), 0),
    [channels],
  );

  const baseTitleRef = useRef<string>("");
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!baseTitleRef.current) baseTitleRef.current = document.title;
    const base = baseTitleRef.current;
    document.title = totalUnread > 0 ? `(${totalUnread > 99 ? "99+" : totalUnread}) ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [totalUnread]);

  const listCtx: MessageListCtx = {
    telefono: enTelefono,
    currentUserId,
    token,
    readOnly: Boolean(detail?.readOnly),
    canDeleteMessages,
    highlightId,
    editingId,
    editDraft,
    onEditDraft: setEditDraft,
    onStartEdit: (m) => {
      setEditingId(m.id);
      setEditDraft(m.body);
    },
    onSaveEdit: (id) => void saveEdit(id),
    onCancelEdit: () => setEditingId(null),
    onReact: (id, emoji) => void react(id, emoji),
    onOpenReactions: (id, emoji) => setReactionsDialog({ messageId: id, emoji }),
    hoveredReaction,
    onHoverReaction: setHoveredReaction,
    emojiPickerFor,
    onEmojiPickerFor: setEmojiPickerFor,
    onOpenThread: (m) => void openThread(m),
    onTogglePin: (id) => void togglePin(id),
    // Quién lo vio solo se le pide a la API en un mensaje propio.
    onOpenReadInfo: (id) => {
      const m = findMessageInLists(id, [messages, threadRoot, threadReplies]);
      if (!m || m.authorId === currentUserId) return openReadInfo(id);
      setReadInfo(null);
      setReadInfoError(null);
      setReadInfoLoading(false);
      setReadInfoId(id);
    },
    onAskDelete: askDelete,
    onGuardarSticker: (m) => void guardarSticker(m),
    onPasarCarril: esSala && carriles.length > 1 ? setPorPasar : undefined,
    carrilDe: esSala && carril == null ? (m) => carriles.find((c) => c.id === m.audienciaId) ?? null : undefined,
    openThreadId: threadRoot?.id ?? null,
  };

  const mensajeInfo = readInfoId != null ? findMessageInLists(readInfoId, [messages, threadRoot, threadReplies]) : undefined;
  const infoPropia = !mensajeInfo || mensajeInfo.authorId === currentUserId;

  const unreadBoundaryTs =
    unreadBoundary && unreadBoundary.channelId === activeId ? new Date(unreadBoundary.before).getTime() : null;

  const panelOpen = Boolean(threadRoot) || infoOpen;
  const shellClass = [
    styles.shell,
    compacta ? styles.compacta : "",
    panelOpen ? styles.shellInfo : "",
    mobilePane === "list" ? styles.paneLista : "",
    mobilePane === "chat" ? styles.paneChat : "",
    mobilePane === "panel" ? styles.panePanel : "",
  ]
    .filter(Boolean)
    .join(" ");

  const esTelefono = () => compacta || coincide("(max-width: 900px)");

  /** Cierra el panel de la derecha: el hilo si hay uno abierto; si no, los detalles del canal. */
  const closeSidePanel = () => {
    if (threadRoot) setThreadRoot(null);
    else setInfoOpen(false);
    setMobilePane("chat");
    if (activeId) syncChatUrl(activeId, null);
  };

  /** Info del grupo o del contacto (tocar el encabezado o su botón): en teléfono sube la hoja; en escritorio abre o cierra el panel. */
  const toggleInfoPanel = () => {
    if (esTelefono()) {
      if (mobilePane === "panel" && !threadRoot) {
        setInfoOpen(false);
        setMobilePane("chat");
      } else {
        setThreadRoot(null);
        setInfoOpen(true);
        setMobilePane("panel");
      }
      return;
    }
    if (threadRoot) {
      setThreadRoot(null);
      setInfoOpen(true);
    } else {
      setInfoOpen((v) => !v);
    }
  };

  const openDmDialog = () => {
    setShowDm(true);
    void searchColleagues("");
  };

  const openNewChannelDialog = () => {
    setNewChannelError(null);
    setShowNewChannel(true);
  };

  const sinConversaciones = Boolean(fallaCanales) && channels.length === 0 && !loadingChannels;
  const channelLabel = `Mensaje a ${channelPrefix(detail?.kind ?? "PUBLIC")}${detail?.name ?? "canal"}`;
  /** En este canal se puede arrobar al asistente: en todos con los grupos encendidos; con un API anterior, en #general. */
  const asistenteEnCanal = estadoAsist ? estadoAsist.grupos : esGeneral;
  const channelPlaceholder = asistenteEnCanal ? `${channelLabel} · escribe @Nexi para pedirle algo` : channelLabel;
  const asistenteDelCanal = asistente.filter((it) => it.canalId === activeId);
  const asistenteContestaAqui = activeId != null && asistenteContesta.includes(activeId);

  const peerEstado: EstadoPunto =
    detail?.kind === "DIRECT" && detail.peer
      ? presence[detail.peer.id] === "online"
        ? "ok"
        : presence[detail.peer.id] === "away"
          ? "warn"
          : "off"
      : null;

  // Mesa de clientes: el canal de prospectos se lee por hilos (uno por prospecto), no como un canal corrido.
  const enMesa = !asistenteAbierto && activeId != null && esMesaDeClientes(channels.find((c) => c.id === activeId)?.slug);
  // Lo último que llegó por el socket a ese canal: la mesa vuelve a pedir su lista y el hilo abierto.
  const pulsoMesa = enMesa ? (messages[messages.length - 1]?.id ?? 0) : 0;

  return (
    <>
      <Suspense fallback={null}>
        <SigueLaLiga onCanal={seguirLiga} />
      </Suspense>
      <div className={styles.fill}>
        <div className={shellClass} ref={shellRef}>
          <ChatSidebar
            channels={channels}
            activeId={asistenteAbierto ? null : activeId}
            asistente={estadoAsist?.privado ? { abierto: asistenteAbierto, onAbrir: onAsistente ?? abrirAsistente } : null}
            loading={loadingChannels}
            presence={presence}
            starredIds={starredIds}
            filtro={listFilter}
            onFiltro={(f) => {
              setListFilter(f);
              setVerMenciones(false);
            }}
            onFoto={tocarFoto}
            menciones={{
              ...misMenciones,
              abiertas: verMenciones,
              onAbrir: () => {
                setVerMenciones((v) => !v);
                if (!verMenciones) void cargarMenciones(false);
              },
              onMas: () => void cargarMenciones(misMenciones.lista.length > 0),
            }}
            consulta={sidebarFilter}
            onConsulta={setSidebarFilter}
            hallazgos={listHits}
            buscandoMensajes={listSearching}
            onPickHit={openSearchHit}
            onSelect={selectChannel}
            onToggleStar={(id) => toggleStar(id)}
            onNewChannel={openNewChannelDialog}
            onNewDm={openDmDialog}
            falla={sinConversaciones ? { mensaje: fallaCanales ?? "", reintentar: () => void loadChannels() } : null}
          />

          <section className={styles.main} aria-label="Conversación">
            {asistenteAbierto ? (
              <AsistenteChat
                token={token}
                estado={estadoAsist}
                onVolver={() => setMobilePane("list")}
                onAbrirDm={(userId) => void openDm(userId)}
                onRespondio={() => void refrescarEstadoAsistente()}
                nombreDeCanal={(id) => {
                  const c = channels.find((x) => x.id === id);
                  return c ? `${channelPrefix(c.kind)}${c.name}` : null;
                }}
              />
            ) : enMesa ? (
              <MesaClientes token={token} yoId={currentUserId} pulso={pulsoMesa} onVolver={() => setMobilePane("list")} />
            ) : sinConversaciones ? (
              <div className={styles.emptyMain} role="alert">
                <div>
                  <div className={`${styles.emptyMark} ${styles.emptyMarkFalla}`} aria-hidden="true">
                    !
                  </div>
                  <h3>{listaSinPermiso ? "Sin acceso al chat" : "No se pudo abrir el chat"}</h3>
                  <p>{fallaCanales}</p>
                  {listaSinPermiso ? null : (
                    <div className={styles.emptyAccion}>
                      <button type="button" className={`${styles.btn} ${styles.btnPri} ${styles.btnLg}`} onClick={() => void loadChannels()}>
                        Reintentar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : !activeId ? (
              <div className={styles.emptyMain}>
                <div>
                  <div className={styles.emptyMark}>N</div>
                  <h3>Chat del equipo</h3>
                  <p>Elige una conversación de la lista o abre un mensaje directo para empezar.</p>
                </div>
              </div>
            ) : sinAcceso === activeId ? (
              <div className={styles.emptyMain} role="alert">
                <div>
                  <div className={`${styles.emptyMark} ${styles.emptyMarkFalla}`} aria-hidden="true">
                    <ChatIcon name="lock" size={22} />
                  </div>
                  <h3>No tienes acceso a esta conversación</h3>
                  <p>Pide que te agreguen al grupo o elige otra conversación de la lista.</p>
                  <div className={styles.emptyAccion}>
                    <button type="button" className={`${styles.btn} ${styles.btnOut} ${styles.btnLg}`} onClick={() => setMobilePane("list")}>
                      Ver mis conversaciones
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <ChannelHeaderV2
                  detail={detail}
                  peerEstado={peerEstado}
                  infoOpen={infoOpen && !threadRoot}
                  onToggleInfo={toggleInfoPanel}
                  showPins={showPins}
                  onTogglePins={() => setShowPins((v) => !v)}
                  pinnedCount={pinned.length}
                  soundOn={soundOn}
                  onToggleSound={() => setSoundOn((v) => !v)}
                  notifyOn={notifyOn}
                  onToggleNotify={toggleNotify}
                  onToggleMute={() => void toggleChannelMute()}
                  canLeave={
                    detail?.kind !== "DIRECT" &&
                    detail?.slug !== "general" &&
                    detail?.slug !== "anuncios" &&
                    !detail?.readOnly
                  }
                  onLeave={leaveCurrentChannel}
                  onSaveTopic={(topic) => void saveTopic(topic)}
                  searchOpen={searchOpen}
                  onSearchOpen={setSearchOpen}
                  searchQ={searchQ}
                  onSearch={(q) => void runSearch(q)}
                  searchScope={searchScope}
                  onSearchScope={changeSearchScope}
                  searchHits={searchHits}
                  onPickHit={openSearchHit}
                  onMobileBack={() => setMobilePane("list")}
                />

                {showPins && (
                  <div className={styles.fijadosVista} id={PANEL_IDS.pins} role="region" aria-label="Mensajes fijados">
                    {pinned.length === 0 ? (
                      <div className={styles.vacioNota}>
                        Aún no hay mensajes fijados en este canal. Pasa el puntero sobre un mensaje y usa el alfiler para
                        fijarlo.
                      </div>
                    ) : (
                      pinned.map((p) => (
                        <button key={p.id} type="button" className={styles.fijadoItem} onClick={() => goToMessage(p.id)}>
                          <Avatar user={p.author} size={32} />
                          <span className={styles.fijadoTxt}>
                            <span className={styles.fijadoCab}>
                              <strong>{p.author.nombre}</strong>
                              <span>
                                {p.pinnedAt ? `Fijado el ${formatMexicoDateTime(p.pinnedAt)}` : formatMexicoDateTime(p.createdAt)}
                              </span>
                            </span>
                            <span className={styles.fijadoCuerpo}>
                              {p.attachmentName ? `Adjunto: ${p.attachmentName}` : readableChatPreview(p.body).slice(0, 160)}
                            </span>
                          </span>
                          <span className={styles.fijadoIr}>Ir al mensaje</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {cargandoCarriles ? <LugarDeCarriles /> : esSala && carriles.length > 0 ? <SalaCarriles carriles={carriles} activo={carril} onCambiar={setCarril} /> : null}

                <div
                  className={styles.messages}
                  ref={messagesRef}
                  onScroll={onScrollMessages}
                  hidden={showPins}
                  id={PANEL_IDS.messages}
                  role="region"
                  aria-label="Mensajes"
                >
                  <div className={styles.messagesInner}>
                    {hasMore && (
                      <button
                        type="button"
                        className={styles.loadOlder}
                        onClick={() => {
                          if (messages[0]) void loadMessages(activeId, { beforeId: messages[0].id, append: true });
                        }}
                      >
                        Cargar anteriores
                      </button>
                    )}
                    {loadingMessages &&
                      (messages.length ? <div className={styles.loadingLine}>Cargando…</div> : <MensajesCargando />)}
                    {!loadingMessages && visibles.length === 0 && (
                      <div className={styles.emptyCanal}>
                        <div className={styles.emptyMark}>#</div>
                        <h3>Canal listo</h3>
                        <p>Escribe el primer mensaje. Enter envía, Shift+Enter nueva línea.</p>
                      </div>
                    )}
                    <MessageList list={visibles} ctx={listCtx} unreadBoundaryTs={unreadBoundaryTs} />
                    <div ref={bottomRef} />
                    {showJump && (
                      <button
                        type="button"
                        className={styles.jumpLatest}
                        onClick={() => {
                          nearBottomRef.current = true;
                          scrollMessagesToBottom();
                          setShowJump(false);
                        }}
                      >
                        ↓ Recientes
                      </button>
                    )}
                  </div>
                </div>

                <div
                  className={`${styles.composerWrap} ${dragOver ? styles.composerDrag : ""}`}
                  onFocus={() => setRedactando(true)}
                  onPointerDown={() => setRedactando(true)}
                  onDragEnter={(e) => {
                    if (detail?.readOnly) return;
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragOver={(e) => {
                    if (detail?.readOnly) return;
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={(e) => {
                    if (e.currentTarget === e.target) setDragOver(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    if (detail?.readOnly) return;
                    void onFilesDropped(e.dataTransfer.files, false);
                  }}
                >
                  {detail?.readOnly ? (
                    <div className={styles.superviseBanner} role="status">
                      Vista de supervisión — puedes leer esta conversación, pero no publicar ni editar.
                    </div>
                  ) : (
                    <>
                      {dragOver && (
                        <div className={styles.dropOverlay} aria-hidden>
                          Suelta el archivo para adjuntarlo
                        </div>
                      )}
                      <div className={styles.typingLine} aria-live="polite">
                        {asistenteContestaAqui ? (
                          <>
                            <Presencia talla={18} estado="pensando" />
                            Nexi está contestando…
                          </>
                        ) : typingLabel ? (
                          <>
                            <span className={styles.typingDots}>
                              <span />
                              <span />
                              <span />
                            </span>
                            {typingLabel}…
                          </>
                        ) : null}
                      </div>
                      {error && (
                        <div className={styles.errorLinea}>
                          <InlineAlert variant="danger" dense message={error} onDismiss={() => setError(null)} />
                        </div>
                      )}
                      <AsistentePanel
                        items={asistenteDelCanal}
                        token={token}
                        onSugerencia={(t) => void preguntar(estadoAsist?.privado ? t : `[@Nexi](user:${ID_ASISTENTE}) ${t}`)}
                        onCerrar={() => setAsistente((prev) => prev.filter((it) => it.canalId !== activeId))}
                        onAbrirDm={(userId) => void openDm(userId)}
                      />
                      {cargandoCarriles ? (enTelefono ? null : <LugarDeDonde />) : esSala && carril == null && carriles.length > 1 ? (
                        !verDestino ? null :
                        <ElegirDestino carriles={carriles} elegido={destinoElegido} falta={faltaDestino} onElegir={elegirDestino} />
                      ) : esSala ? (
                        <DondeEscribes carril={carrilDeEnvio} />
                      ) : null}
                      <Composer
                        variant="main"
                        textareaRef={composerRef}
                        value={draft}
                        onChange={onDraftChange}
                        placeholder={channelPlaceholder}
                        ariaLabel={channelLabel}
                        attachment={attachment}
                        uploading={uploading}
                        onRemoveAttachment={() => setAttachment(null)}
                        onPickFile={(file) => void onPickFile(file, false)}
                        onSend={() => void send()}
                        onSticker={(emoji) => {
                          setComposerEmojiFor(null);
                          void send(null, emoji);
                        }}
                        stickersPropios={{
                          token,
                          onEnviar: (s) => {
                            setComposerEmojiFor(null);
                            void send(null, undefined, false, stickerComoAdjunto(s));
                          },
                        }}
                        onVideo={puedeGrabar ? () => (sinDestino ? setFaltaDestino(true) : setGrabarPara({ parentId: null })) : undefined}
                        sendDisabled={sending || uploading || cargandoCarriles || (!draft.trim() && !attachment)}
                        sendLabel={carrilDeEnvio ? `Enviar a «${carrilDeEnvio.nombre}»` : "Enviar"}
                        destino={destinoDelBoton(carrilDeEnvio)}
                        emojiOpen={composerEmojiFor === "main"}
                        onToggleEmoji={() => setComposerEmojiFor((cur) => (cur === "main" ? null : "main"))}
                        onCloseEmoji={() => setComposerEmojiFor(null)}
                        onOpenEntityPicker={(kind) => openEntityPicker(kind)}
                        onMencionar={detail?.kind === "DIRECT" ? undefined : arroba.empezar}
                        onKeyDownBefore={arroba.teclas}
                        hint="Enter envía · Shift + Enter salto de línea"
                        menu={arroba.menu}
                      />
                    </>
                  )}
                </div>
              </>
            )}
          </section>

          {panelOpen && (
            <>
              <div className={styles.sheetScrim} onClick={closeSidePanel} aria-hidden="true" />
              <aside className={styles.sidePanel} aria-label={threadRoot ? "Hilo" : detail?.kind === "DIRECT" ? "Info del contacto" : "Info del grupo"}>
                {threadRoot ? (
                  <ThreadPanel
                    detail={detail}
                    root={threadRoot}
                    replies={threadReplies}
                    ctx={listCtx}
                    onClose={closeSidePanel}
                    composer={
                      <>
                      <DondeEscribes carril={carrilDeRespuesta(threadRoot.id)} />
                      <Composer
                        variant="thread"
                        textareaRef={threadComposerRef}
                        value={threadDraft}
                        onChange={(v) => {
                          setThreadDraft(v);
                          arrobaHilo.alCambiar(v);
                        }}
                        placeholder="Responder en el hilo…"
                        ariaLabel="Responder en el hilo"
                        attachment={threadAttachment}
                        uploading={uploading}
                        onRemoveAttachment={() => setThreadAttachment(null)}
                        onPickFile={(file) => void onPickFile(file, true)}
                        onSend={() => void send(threadRoot.id)}
                        onSticker={(emoji) => {
                          setComposerEmojiFor(null);
                          void send(threadRoot.id, emoji);
                        }}
                        stickersPropios={{
                          token,
                          onEnviar: (s) => {
                            setComposerEmojiFor(null);
                            void send(threadRoot.id, undefined, false, stickerComoAdjunto(s));
                          },
                        }}
                        onVideo={puedeGrabar ? () => setGrabarPara({ parentId: threadRoot.id }) : undefined}
                        sendDisabled={sending || uploading || (!threadDraft.trim() && !threadAttachment)}
                        sendLabel="Responder"
                        destino={destinoDelBoton(carrilDeRespuesta(threadRoot.id))}
                        emojiOpen={composerEmojiFor === "thread"}
                        onToggleEmoji={() => setComposerEmojiFor((cur) => (cur === "thread" ? null : "thread"))}
                        onCloseEmoji={() => setComposerEmojiFor(null)}
                        onOpenEntityPicker={(kind) => openEntityPicker(kind, "thread")}
                        onMencionar={detail?.kind === "DIRECT" ? undefined : arrobaHilo.empezar}
                        onKeyDownBefore={arrobaHilo.teclas}
                        menu={arrobaHilo.menu}
                        hint="Respuesta al hilo"
                      />
                      </>
                    }
                  />
                ) : (
                  <ChannelPanel
                    detail={detail}
                    currentUserId={currentUserId}
                    presence={presence}
                    messages={messages}
                    pinned={pinned}
                    token={token}
                    starred={activeId != null && starredIds.includes(activeId)}
                    onToggleStar={() => activeId != null && toggleStar(activeId)}
                    onToggleMute={() => void toggleChannelMute()}
                    onCambiarFoto={(file) => void cambiarFotoCanal(file)}
                    onClose={closeSidePanel}
                    onInvite={() => {
                      setShowInvite(true);
                      void searchColleagues("");
                    }}
                    onQuitar={quitarMiembro}
                    onOpenDm={(userId) => void openDm(userId)}
                    onGoToMessage={goToMessage}
                    onOpenPins={() => {
                      setShowPins(true);
                      if (esTelefono()) {
                        setInfoOpen(false);
                        setMobilePane("chat");
                      }
                    }}
                  />
                )}
              </aside>
            </>
          )}
        </div>
      </div>

      {showNewChannel && (
        <NewChannelDialog
          name={newChannelName}
          onName={(v) => {
            setNewChannelName(v);
            setNewChannelError(null);
          }}
          topic={newChannelTopic}
          onTopic={setNewChannelTopic}
          description={newChannelDescription}
          onDescription={setNewChannelDescription}
          isPrivate={newChannelPrivate}
          onPrivate={setNewChannelPrivate}
          error={newChannelError}
          creating={creatingChannel}
          onCreate={() => void createChannel()}
          onClose={() => setShowNewChannel(false)}
        />
      )}

      {showDm && (
        <ColleaguesDialog
          id="chat-modal-dm"
          title="Mensaje directo"
          query={colleagueQ}
          onQuery={(q) => void searchColleagues(q)}
          colleagues={colleagues}
          presence={presence}
          onPick={(userId) => void openDm(userId)}
          onClose={() => setShowDm(false)}
        />
      )}

      {showInvite && (
        <ColleaguesDialog
          id="chat-modal-agregar"
          title={`Agregar a «${detail?.name ?? "el grupo"}»`}
          query={colleagueQ}
          onQuery={(q) => void searchColleagues(q)}
          colleagues={colleagues.filter((u) => !(detail?.members ?? []).some((m) => m.id === u.id))}
          presence={presence}
          onPick={(userId) => void addMemberToChannel(userId)}
          onClose={() => setShowInvite(false)}
        />
      )}

      {entityPickerOpen && (
        <EntityPickerDialog
          kind={entityKind}
          onKind={(kind) => {
            setEntityKind(kind);
            setEntityQ("");
            setEntityResults([]);
          }}
          query={entityQ}
          onQuery={setEntityQ}
          results={entityResults}
          loading={entityLoading}
          onPick={insertEntityMention}
          onClose={() => setEntityPickerOpen(false)}
        />
      )}

      {grabarPara && (
        <GrabarVideo onEnviar={(video, ms) => mandarVideo(grabarPara.parentId, video, ms)} onCerrar={() => setGrabarPara(null)} />
      )}

      {readInfoId != null && (
        <ReadInfoDialog
          mensaje={mensajeInfo}
          propio={infoPropia}
          loading={readInfoLoading}
          error={readInfoError}
          info={readInfo}
          onClose={() => setReadInfoId(null)}
        />
      )}

      {reactionsDialog && (
        <ReactionsDialog
          target={findMessageInLists(reactionsDialog.messageId, [messages, threadRoot, threadReplies])}
          emoji={reactionsDialog.emoji}
          onEmoji={(emoji) => setReactionsDialog({ messageId: reactionsDialog.messageId, emoji })}
          onClose={() => setReactionsDialog(null)}
        />
      )}
      {porPasar ? (
        <PasarCarrilDialog
          mensaje={porPasar}
          carriles={carriles}
          token={token}
          onCerrar={() => setPorPasar(null)}
          onHecho={(r, destino) => {
            setPorPasar(null);
            setMessages((prev) =>
              r.mensaje.channelId !== activeIdRef.current
                ? prev
                : prev.some((m) => m.id === r.mensaje.id)
                  ? prev.map((m) => (m.id === r.mensaje.id ? mergeMessage(m, r.mensaje) : m))
                  : [...prev, r.mensaje],
            );
            toast.success(r.modo === "mueve" ? `Mensaje movido a «${destino.nombre}».` : `Mensaje enviado a «${destino.nombre}».`);
          }}
        />
      ) : null}
      <ConfirmDialog state={confirmAction} onClose={() => setConfirmAction(null)} />
    </>
  );
}
