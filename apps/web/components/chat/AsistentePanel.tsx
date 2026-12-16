"use client";

import { useEffect, useRef } from "react";
import CloseIcon from "@mui/icons-material/Close";
import styles from "./chat-v2.module.css";
import a from "./asistente-chat.module.css";
import EntityCards from "./EntityCards";
import AsistentePropuestas from "./AsistentePropuestas";
import Presencia from "@/components/asistente/Presencia";
import { renderMessageBody } from "./rich-text";
import { preguntaVisible, type RespuestaAsistenteChat } from "@/lib/asistente-chat-api";

export type ItemAsistente = {
  id: string;
  /** Markdown tal como se escribió (con la mención). */
  pregunta: string;
  estado: "esperando" | "listo" | "error";
  respuesta?: RespuestaAsistenteChat;
  error?: string;
  /** La pregunta ya está a la vista en el canal (fue una mención): aquí no se repite. */
  publicada?: boolean;
};

/** De dónde salió la respuesta, en palabras. */
export function fuenteEnPalabras(r: Pick<RespuestaAsistenteChat, "fuente" | "base">): string {
  if (r.fuente !== "ia") return "Respondido con datos de NEXARA";
  if (r.base === "empresa") return "Respondido con IA, con los textos de la empresa";
  if (r.base === "plataforma") return "Respondido con IA, con la guía de la plataforma";
  if (r.base === "datos") return "Respondido con IA, con tus datos de NEXARA";
  if (r.base === "oficio") return "Respondido con IA, con conocimiento general del oficio";
  return "Respondido con IA";
}

/**
 * Lo que el asistente le contesta en privado a quien lo arrobó en un canal, encima del redactor: solo lo ve esa
 * persona y se borra al recargar (lo que el asistente publica para el grupo va en la conversación, no aquí). Dice
 * por qué no salió al grupo. Las propuestas de «asígnale a…» se crean una por una con «Crear», nunca solas.
 */
export default function AsistentePanel({
  items,
  token,
  onSugerencia,
  onCerrar,
  onAbrirDm,
}: {
  items: ItemAsistente[];
  token: string;
  onSugerencia: (texto: string) => void;
  onCerrar: () => void;
  /** Abre el mensaje directo con la persona a la que el asistente manda preguntar. */
  onAbrirDm?: (userId: number) => void;
}) {
  const listaRef = useRef<HTMLDivElement | null>(null);

  // Lo nuevo se lee desde su primer renglón (el aviso de por qué es privado), no desde el final de la respuesta.
  useEffect(() => {
    const el = listaRef.current;
    const ultimo = el?.lastElementChild;
    if (!el || !ultimo) return;
    el.scrollTop += ultimo.getBoundingClientRect().top - el.getBoundingClientRect().top - 12;
  }, [items]);

  if (!items.length) return null;
  const pensando = items.some((it) => it.estado === "esperando");

  return (
    <section className={styles.asistPanel} aria-label="Asistente NEXARA">
      <header className={styles.asistHead}>
        <Presencia talla={24} estado={pensando ? "pensando" : "reposo"} />
        <strong>Asistente NEXARA</strong>
        <span className={styles.asistBadge}>Solo tú lo ves</span>
        <button type="button" className={styles.asistClose} aria-label="Cerrar el asistente" onClick={onCerrar}>
          <CloseIcon aria-hidden="true" sx={{ fontSize: 16 }} />
        </button>
      </header>
      <div className={styles.asistLista} ref={listaRef} aria-live="polite">
        {items.map((it) => (
          <div key={it.id} className={styles.asistTurno}>
            {it.publicada ? null : <div className={styles.asistPregunta}>{preguntaVisible(it.pregunta) || "…"}</div>}
            {it.estado === "esperando" ? (
              <div className={`${styles.asistRespuesta} ${styles.asistPensando}`}>
                <span className={styles.typingDots}>
                  <span />
                  <span />
                  <span />
                </span>
                Buscando…
              </div>
            ) : it.estado === "error" ? (
              <div className={`${styles.asistRespuesta} ${styles.asistError}`} role="alert">
                {it.error}
              </div>
            ) : it.respuesta ? (
              <div className={styles.asistRespuesta}>
                {it.respuesta.aviso ? (
                  <div className={a.avisoPrivado} data-aviso-privado="">
                    {it.respuesta.aviso}
                  </div>
                ) : null}
                <div className={styles.asistTexto}>{renderMessageBody(it.respuesta.texto)}</div>
                <EntityCards body={it.respuesta.texto} token={token} />
                {it.respuesta.accion?.propuestas.length ? <AsistentePropuestas propuestas={it.respuesta.accion.propuestas} token={token} /> : null}
                {it.respuesta.contacto && onAbrirDm ? (
                  <button type="button" className={a.contacto} onClick={() => onAbrirDm(it.respuesta!.contacto!.id)}>
                    Preguntarle a {it.respuesta.contacto.nombre}
                  </button>
                ) : null}
                <div className={styles.asistPie}>
                  {it.respuesta.sugerencias.map((s) => (
                    <button key={s} type="button" className={styles.asistChip} onClick={() => onSugerencia(s)}>
                      {s}
                    </button>
                  ))}
                  <span className={styles.asistFuente}>{fuenteEnPalabras(it.respuesta)}</span>
                </div>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
