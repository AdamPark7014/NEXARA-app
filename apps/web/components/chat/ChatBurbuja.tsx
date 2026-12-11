"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutline";
import CloseIcon from "@mui/icons-material/Close";
import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import s from "./ChatBurbuja.module.css";

// El chat completo solo se baja cuando alguien abre la burbuja.
const WorkspaceChat = dynamic(() => import("@/components/WorkspaceChat"), { ssr: false });

const CLAVE_ABIERTA = "nx-chat-burbuja-abierta";

/**
 * Chat del equipo en la esquina, como los chatbots (Adam, 11-12-2026): una burbuja abajo a la derecha que abre una
 * ventana compacta (lista o conversación, una a la vez). En el teléfono la ventana ocupa la pantalla. «Abrir en grande»
 * lleva a /erp/chat, que sigue existiendo para las ligas de los avisos.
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
  const [abierta, setAbierta] = useState(false);
  const [montada, setMontada] = useState(false);
  const botonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(CLAVE_ABIERTA) === "1") {
        setAbierta(true);
        setMontada(true);
      }
    } catch {
      /* sin almacenamiento: arranca cerrada */
    }
  }, []);

  const cambiar = (v: boolean) => {
    setAbierta(v);
    if (v) setMontada(true);
    try {
      sessionStorage.setItem(CLAVE_ABIERTA, v ? "1" : "0");
    } catch {
      /* no pasa nada */
    }
    if (!v) botonRef.current?.focus();
  };

  useEffect(() => {
    if (!abierta) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role='dialog'][aria-modal='true']")) cambiar(false);
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [abierta]); // eslint-disable-line react-hooks/exhaustive-deps

  const conteo = sinLeer > 99 ? "99+" : String(sinLeer);

  return (
    <>
      {montada ? (
        <section className={s.ventana} hidden={!abierta} aria-label="Chat del equipo" data-chat-burbuja="">
          <header className={s.barra}>
            <strong className={s.titulo}>Chat</strong>
            <Link href="/erp/chat" className={s.icono} aria-label="Abrir el chat en grande" title="Abrir en grande" onClick={() => cambiar(false)}>
              <OpenInFullIcon fontSize="small" />
            </Link>
            <button type="button" className={s.icono} aria-label="Cerrar el chat" title="Cerrar" onClick={() => cambiar(false)}>
              <CloseIcon fontSize="small" />
            </button>
          </header>
          <div className={s.cuerpo}>
            <WorkspaceChat token={token} currentUserId={userId} currentUserName={nombre} compacta />
          </div>
        </section>
      ) : null}
      {!abierta ? (
        <button
          ref={botonRef}
          type="button"
          className={s.burbuja}
          onClick={() => cambiar(true)}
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
      ) : null}
    </>
  );
}
