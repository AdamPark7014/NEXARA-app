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

// El chat completo solo se baja cuando alguien abre «Chats».
const WorkspaceChat = dynamic(() => import("@/components/WorkspaceChat"), { ssr: false });
// La conversación del asistente sola pesa mucho menos que el chat: es lo que abre la burbuja.
const cargarAsistente = () => import("./AsistenteRapido");
const AsistenteRapido = dynamic(cargarAsistente, { ssr: false });

const CLAVE_ABIERTA = "nx-chat-burbuja-abierta";
/** Si esta persona tiene el asistente: así la burbuja sale con su cara correcta al cambiar de página. */
const CLAVE_ASISTENTE = "nx-chat-burbuja-asistente";
/** Si el estado del asistente no llega en este tiempo, la burbuja sale como chat: nunca se queda nadie sin chat. */
const ESPERA_MAXIMA_MS = 3000;

type Vista = "chat" | "asistente";
/** Lo que se guarda por pestaña: `1` es el chat (como siempre), `asistente` su conversación, `0` cerrada. */
const CLAVE_DE: Record<Vista, string> = { chat: "1", asistente: "asistente" };

function leer(clave: string): string | null {
  try {
    return sessionStorage.getItem(clave);
  } catch {
    return null;
  }
}

function escribir(clave: string, valor: string) {
  try {
    sessionStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

/**
 * Una sola burbuja en la esquina (Adam, 16-12-2026: «la burbuja debe ser la única… que todo se lleve en la burbuja y a
 * primera instancia te abra el chat con la IA, pero puedas abrir tus chats con los demás como los tenemos
 * estructurados»). Con el chat privado encendido, la burbuja es el orbe de Nexi con los no leídos del
 * chat; al tocarla abre la conversación con el asistente, y la pestaña «Chats» trae la lista y las conversaciones de
 * siempre (una columna a la vez, como en el teléfono). Sin el asistente, la burbuja es el chat como antes.
 * «Abrir en grande» lleva a /erp/chat, que sigue existiendo para las ligas de los avisos.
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
  const [vista, setVista] = useState<Vista>("asistente");
  const [montadas, setMontadas] = useState<Record<Vista, boolean>>({ chat: false, asistente: false });
  const [estado, setEstado] = useState<EstadoAsistenteChat | null>(null);
  /** null mientras no se sabe si esta persona tiene asistente: así la burbuja no cambia de cara frente a ella. */
  const [conAsistente, setConAsistente] = useState<boolean | null>(null);
  const [sobreLaBurbuja, setSobreLaBurbuja] = useState(false);
  const [guardada, setGuardada] = useState(false);
  const abiertaRef = useRef(false);
  /** Al cerrar, el foco vuelve a la burbuja. No existe mientras la ventana está abierta. */
  const devolverFoco = useRef(false);
  const burbujaRef = useRef<HTMLButtonElement>(null);

  const mostrar = (v: Vista) => {
    abiertaRef.current = true;
    setAbierta(true);
    setVista(v);
    setMontadas((m) => (m[v] ? m : { ...m, [v]: true }));
    escribir(CLAVE_ABIERTA, CLAVE_DE[v]);
  };

  const cerrar = () => {
    devolverFoco.current = true;
    abiertaRef.current = false;
    setAbierta(false);
    escribir(CLAVE_ABIERTA, "0");
  };

  useEffect(() => {
    let vivo = true;
    const recordada = leer(CLAVE_ABIERTA);
    const sabido = leer(CLAVE_ASISTENTE);
    if (sabido === "1" || sabido === "0") setConAsistente(sabido === "1");
    if (recordada === CLAVE_DE.chat) mostrar("chat");

    const decidir = (con: boolean) => {
      setConAsistente(con);
      escribir(CLAVE_ASISTENTE, con ? "1" : "0");
    };
    const tope = setTimeout(() => {
      if (vivo) setConAsistente((c) => c ?? false);
    }, ESPERA_MAXIMA_MS);

    estadoAsistente(token)
      .then((e) => {
        if (!vivo) return;
        setEstado(e);
        const con = e?.disponible !== false && e?.privado === true;
        decidir(con);
        if (recordada !== CLAVE_DE.asistente) return;
        // Solo si la persona no abrió otra cosa mientras llegaba la respuesta.
        if (con) {
          if (!abiertaRef.current) mostrar("asistente");
        } else escribir(CLAVE_ABIERTA, "0");
      })
      .catch(() => {
        if (!vivo) return;
        decidir(false);
        if (recordada === CLAVE_DE.asistente) escribir(CLAVE_ABIERTA, "0");
      })
      .finally(() => clearTimeout(tope));
    return () => {
      vivo = false;
      clearTimeout(tope);
    };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!abierta) {
      if (devolverFoco.current) burbujaRef.current?.focus();
      devolverFoco.current = false;
      return;
    }
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role='dialog'][aria-modal='true']")) cerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [abierta]); // eslint-disable-line react-hooks/exhaustive-deps

  // Con el dedo el orbe se guarda al bajar y vuelve al subir, para no quedarse encima de lo que se está leyendo.
  useEffect(() => {
    let anterior = 0;
    let de: EventTarget | null = null;
    const alMover = (e: Event) => {
      const caja = e.target === document ? document.scrollingElement : e.target;
      // Solo el avance de la página: las tablas y menús con su propio deslizamiento no cuentan.
      if (!(caja instanceof HTMLElement) || caja.clientHeight < window.innerHeight * 0.6) return;
      const y = caja.scrollTop;
      if (de !== caja) {
        de = caja;
        anterior = 0;
      }
      if (Math.abs(y - anterior) < 12) return;
      const alFinal = y + caja.clientHeight >= caja.scrollHeight - 8;
      setGuardada(y > anterior && y > 40 && !alFinal);
      anterior = y;
    };
    document.addEventListener("scroll", alMover, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", alMover, { capture: true });
  }, []);

  const hayAsistente = conAsistente === true;
  // Sin asistente solo hay chat, aunque la pestaña recordara otra cosa.
  const visible: Vista = hayAsistente ? vista : "chat";
  const conteo = sinLeer > 99 ? "99+" : String(sinLeer);
  const noLeidos = sinLeer > 0 ? `, ${sinLeer} sin leer` : "";
  /** La conversación del asistente se baja en cuanto la persona se acerca a la burbuja, para que abra sin espera. */
  const precargar = () => {
    if (hayAsistente) void cargarAsistente().catch(() => undefined);
  };
  /** «A primera instancia» el asistente (Adam): cada vez que se abre la burbuja. «Chats» está a un toque. */
  const abrir = () => mostrar(hayAsistente ? "asistente" : "chat");

  return (
    <>
      {montadas.chat || (montadas.asistente && hayAsistente) ? (
        <section
          className={s.ventana}
          hidden={!abierta}
          aria-label={hayAsistente ? "Nexi y chats" : "Chat del equipo"}
          data-chat-burbuja={visible}
        >
          <header className={s.barra}>
            {hayAsistente ? (
              <div className={s.pestanas} role="group" aria-label="Qué ver">
                <button
                  type="button"
                  className={s.pestana}
                  aria-pressed={visible === "asistente"}
                  aria-label="Nexi"
                  onClick={() => mostrar("asistente")}
                >
                  <Presencia talla={20} quieta />
                  <span>Nexi</span>
                </button>
                <button
                  type="button"
                  className={s.pestana}
                  aria-pressed={visible === "chat"}
                  aria-label={`Chats${noLeidos}`}
                  onClick={() => mostrar("chat")}
                >
                  <ChatBubbleOutlineIcon fontSize="small" aria-hidden="true" />
                  <span>Chats</span>
                  {sinLeer > 0 ? (
                    <span className={s.cambioConteo} aria-hidden="true">
                      {conteo}
                    </span>
                  ) : null}
                </button>
              </div>
            ) : (
              <strong className={s.titulo}>Chat</strong>
            )}
            <span className={s.hueco} />
            <Link
              href={visible === "asistente" ? "/erp/chat?asistente=1" : "/erp/chat"}
              className={s.icono}
              aria-label={hayAsistente ? "Abrir en grande" : "Abrir el chat en grande"}
              title="Abrir en grande"
              onClick={() => cerrar()}
            >
              <OpenInFullIcon fontSize="small" />
            </Link>
            <button
              type="button"
              className={s.icono}
              aria-label={hayAsistente ? "Cerrar" : "Cerrar el chat"}
              title="Cerrar"
              onClick={() => cerrar()}
            >
              <CloseIcon fontSize="small" />
            </button>
          </header>
          {montadas.asistente && hayAsistente ? (
            <div className={s.cuerpo} hidden={visible !== "asistente"}>
              <AsistenteRapido token={token} estadoInicial={estado} onChat={() => mostrar("chat")} onCerrar={() => cerrar()} />
            </div>
          ) : null}
          {montadas.chat ? (
            <div className={s.cuerpo} hidden={visible !== "chat"}>
              <WorkspaceChat
                token={token}
                currentUserId={userId}
                currentUserName={nombre}
                compacta
                onAsistente={hayAsistente ? () => mostrar("asistente") : undefined}
              />
            </div>
          ) : null}
        </section>
      ) : null}
      {!abierta && conAsistente !== null ? (
        hayAsistente ? (
          <button
            ref={burbujaRef}
            type="button"
            className={`${s.burbuja} ${s.burbujaOrbe}`}
            onClick={abrir}
            onPointerEnter={() => {
              setSobreLaBurbuja(true);
              precargar();
            }}
            onPointerLeave={() => setSobreLaBurbuja(false)}
            onFocus={precargar}
            aria-label={`Abrir Nexi y tus chats${noLeidos}`}
            title="Nexi y chats"
            data-guardada={guardada ? "" : undefined}
            aria-expanded={false}
          >
            <Presencia talla={56} estado={sobreLaBurbuja ? "atento" : "reposo"} />
            {sinLeer > 0 ? (
              <span className={s.conteo} aria-hidden="true">
                {conteo}
              </span>
            ) : null}
          </button>
        ) : (
          <button
            ref={burbujaRef}
            type="button"
            className={s.burbuja}
            onClick={abrir}
            aria-label={`Abrir el chat${noLeidos}`}
            aria-expanded={false}
          >
            <ChatBubbleOutlineIcon />
            {sinLeer > 0 ? (
              <span className={s.conteo} aria-hidden="true">
                {conteo}
              </span>
            ) : null}
          </button>
        )
      ) : null}
    </>
  );
}
