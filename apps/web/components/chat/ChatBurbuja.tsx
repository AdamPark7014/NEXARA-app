"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutline";
import CloseIcon from "@mui/icons-material/Close";
import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import Presencia from "@/components/asistente/Presencia";
import { estadoAsistente, type EstadoAsistenteChat } from "@/lib/asistente-chat-api";
import s from "./ChatBurbuja.module.css";

// El chat completo solo se baja cuando alguien abre la burbuja.
const WorkspaceChat = dynamic(() => import("@/components/WorkspaceChat"), { ssr: false });
// La conversación del asistente sola pesa mucho menos que el chat: es lo que abre el orbe.
const cargarAsistente = () => import("./AsistenteRapido");
const AsistenteRapido = dynamic(cargarAsistente, { ssr: false });

const CLAVE_ABIERTA = "nx-chat-burbuja-abierta";

type Vista = "chat" | "asistente";
/** Lo que se guarda por pestaña: `1` es el chat (como siempre), `asistente` su conversación, `0` cerrada. */
const CLAVE_DE: Record<Vista, string> = { chat: "1", asistente: "asistente" };

/**
 * Chat del equipo en la esquina, como los chatbots (Adam, 11-12-2026): una burbuja abajo a la derecha que abre una
 * ventana compacta (lista o conversación, una a la vez). En el teléfono la ventana ocupa la pantalla. «Abrir en grande»
 * lleva a /erp/chat, que sigue existiendo para las ligas de los avisos.
 *
 * Apertura rápida del asistente (Adam, 16-12-2026: «eso era una burbujita… y en específico el de AI debe ser la
 * apertura rápida»): junto a la burbuja vive el orbe del Asistente NEXARA. Un toque abre su conversación privada sola,
 * sin pasar por la lista ni bajar el chat. Solo aparece si el chat privado está encendido para esa persona.
 */
export default function ChatBurbuja({
  token,
  userId,
  nombre,
  sinLeer,
}: {
  token: string;
  userId: number;
  nombre: string;
  sinLeer: number;
}) {
  const [abierta, setAbierta] = useState<Vista | null>(null);
  const [montadas, setMontadas] = useState<Record<Vista, boolean>>({ chat: false, asistente: false });
  const [estado, setEstado] = useState<EstadoAsistenteChat | null>(null);
  const [sobreElOrbe, setSobreElOrbe] = useState(false);
  const abiertaRef = useRef<Vista | null>(null);
  /** Al cerrar, el foco vuelve al botón que abrió. Los botones no existen mientras la ventana está abierta. */
  const devolverFocoA = useRef<Vista | null>(null);
  const botonRef = useRef<HTMLButtonElement>(null);
  const orbeRef = useRef<HTMLButtonElement>(null);

  const guardar = (v: Vista | null) => {
    try {
      sessionStorage.setItem(CLAVE_ABIERTA, v ? CLAVE_DE[v] : "0");
    } catch {
      /* sin almacenamiento: no pasa nada */
    }
  };

  const mostrar = (v: Vista) => {
    abiertaRef.current = v;
    setAbierta(v);
    setMontadas((m) => (m[v] ? m : { ...m, [v]: true }));
  };

  const cambiar = (v: Vista | null) => {
    if (v) mostrar(v);
    else {
      devolverFocoA.current = abiertaRef.current;
      abiertaRef.current = null;
      setAbierta(null);
    }
    guardar(v);
  };

  useEffect(() => {
    let vivo = true;
    let recordada: string | null = null;
    try {
      recordada = sessionStorage.getItem(CLAVE_ABIERTA);
    } catch {
      /* sin almacenamiento: arranca cerrada */
    }
    if (recordada === CLAVE_DE.chat) mostrar("chat");
    // El orbe depende de que el chat privado esté encendido. Si el estado no llega, el chat sigue como siempre.
    estadoAsistente(token)
      .then((e) => {
        if (!vivo) return;
        setEstado(e);
        if (recordada !== CLAVE_DE.asistente) return;
        // Solo si la persona no abrió otra cosa mientras llegaba la respuesta.
        if (e?.disponible !== false && e?.privado === true) {
          if (abiertaRef.current == null) mostrar("asistente");
        } else guardar(null);
      })
      .catch(() => {
        if (vivo && recordada === CLAVE_DE.asistente) guardar(null);
      });
    return () => {
      vivo = false;
    };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!abierta) {
      const a = devolverFocoA.current;
      devolverFocoA.current = null;
      if (a) (a === "asistente" ? (orbeRef.current ?? botonRef.current) : botonRef.current)?.focus();
      return;
    }
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role='dialog'][aria-modal='true']")) cambiar(null);
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [abierta]); // eslint-disable-line react-hooks/exhaustive-deps

  const hayAsistente = estado?.disponible !== false && estado?.privado === true;
  const conteo = sinLeer > 99 ? "99+" : String(sinLeer);
  /** El orbe se baja en cuanto la persona se acerca a él, para que el toque abra sin espera. */
  const precargar = () => void cargarAsistente().catch(() => undefined);

  return (
    <>
      {montadas.chat ? (
        <section className={s.ventana} hidden={abierta !== "chat"} aria-label="Chat del equipo" data-chat-burbuja="">
          <header className={s.barra}>
            <strong className={s.titulo}>Chat</strong>
            <Link href="/erp/chat" className={s.icono} aria-label="Abrir el chat en grande" title="Abrir en grande" onClick={() => cambiar(null)}>
              <OpenInFullIcon fontSize="small" />
            </Link>
            <button type="button" className={s.icono} aria-label="Cerrar el chat" title="Cerrar" onClick={() => cambiar(null)}>
              <CloseIcon fontSize="small" />
            </button>
          </header>
          <div className={s.cuerpo}>
            <WorkspaceChat token={token} currentUserId={userId} currentUserName={nombre} compacta />
          </div>
        </section>
      ) : null}
      {montadas.asistente ? (
        <section className={s.ventana} hidden={abierta !== "asistente"} aria-label="Asistente NEXARA" data-chat-burbuja="asistente">
          <header className={s.barra}>
            <button
              type="button"
              className={s.cambio}
              onClick={() => cambiar("chat")}
              aria-label={sinLeer > 0 ? `Chat del equipo, ${sinLeer} sin leer` : "Chat del equipo"}
            >
              <ChatBubbleOutlineIcon fontSize="small" aria-hidden="true" />
              <span>Chat del equipo</span>
              {sinLeer > 0 ? (
                <span className={s.cambioConteo} aria-hidden="true">
                  {conteo}
                </span>
              ) : null}
            </button>
            <span className={s.hueco} />
            <Link
              href="/erp/chat?asistente=1"
              className={s.icono}
              aria-label="Abrir el asistente en grande"
              title="Abrir en grande"
              onClick={() => cambiar(null)}
            >
              <OpenInFullIcon fontSize="small" />
            </Link>
            <button type="button" className={s.icono} aria-label="Cerrar el asistente" title="Cerrar" onClick={() => cambiar(null)}>
              <CloseIcon fontSize="small" />
            </button>
          </header>
          <div className={s.cuerpo}>
            <AsistenteRapido token={token} estadoInicial={estado} onChat={() => cambiar("chat")} onCerrar={() => cambiar(null)} />
          </div>
        </section>
      ) : null}
      {!abierta ? (
        <>
          {hayAsistente ? (
            <button
              ref={orbeRef}
              type="button"
              className={s.orbe}
              onClick={() => cambiar("asistente")}
              onPointerEnter={() => {
                setSobreElOrbe(true);
                precargar();
              }}
              onPointerLeave={() => setSobreElOrbe(false)}
              onFocus={precargar}
              aria-label="Abrir el Asistente NEXARA"
              title="Asistente NEXARA"
              aria-expanded={false}
            >
              <Presencia talla={44} estado={sobreElOrbe ? "atento" : "reposo"} />
            </button>
          ) : null}
          <button
            ref={botonRef}
            type="button"
            className={s.burbuja}
            onClick={() => cambiar("chat")}
            aria-label={sinLeer > 0 ? `Abrir el chat, ${sinLeer} sin leer` : "Abrir el chat"}
            aria-expanded={false}
          >
            <ChatBubbleOutlineIcon />
            {sinLeer > 0 ? (
              <span className={s.conteo} aria-hidden="true">
                {conteo}
              </span>
            ) : null}
          </button>
        </>
      ) : null}
    </>
  );
}
