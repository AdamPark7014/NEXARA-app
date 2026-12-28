"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import Presencia from "@/components/asistente/Presencia";
import { ID_ASISTENTE } from "@/lib/asistente-chat-api";
import { Avatar } from "./ChatAtoms";
import type { MentionTextareaHandle } from "./MentionTextarea";
import { consultaArroba, sugerenciasArroba, tokenDeSugerencia, type ConsultaArroba, type Mencionable, type SugerenciaArroba } from "./arroba";
import styles from "./chat-v2.module.css";
import s from "./chat-info.module.css";

/** La @ de un redactor (el de la conversación o el del hilo): lista, teclas y el botón que la empieza. */
export function useArroba({
  textareaRef,
  personas,
  nexi,
}: {
  textareaRef: RefObject<MentionTextareaHandle | null>;
  personas: readonly Mencionable[];
  /** Lo que dice Nexi debajo de su nombre; `null` si aquí no se le puede arrobar. */
  nexi: string | null;
}) {
  const [consulta, setConsulta] = useState<ConsultaArroba | null>(null);
  const [indice, setIndice] = useState(0);
  const elegidaRef = useRef<HTMLButtonElement | null>(null);
  const lista = useMemo(() => (consulta ? sugerenciasArroba(consulta.texto, personas, nexi) : []), [consulta, personas, nexi]);
  const abierta = lista.length > 0;
  const actual = Math.min(indice, Math.max(0, lista.length - 1));

  useEffect(() => {
    elegidaRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [actual, abierta]);

  const cerrar = () => setConsulta(null);

  const alCambiar = (markup: string) => {
    setConsulta(consultaArroba(markup, textareaRef.current?.getSelection().start ?? Number.MAX_SAFE_INTEGER));
    setIndice(0);
  };

  const elegir = (p: SugerenciaArroba) => {
    if (!consulta) return;
    textareaRef.current?.insertarToken(tokenDeSugerencia(p), { desde: consulta.inicio, hasta: consulta.fin });
    cerrar();
  };

  /** El botón @: escribe la @ donde está el cursor y enseña la lista. */
  const empezar = () => {
    const area = textareaRef.current;
    if (!area) return;
    const { start } = area.getSelection();
    const previo = area.getTexto().slice(0, start);
    const poner = previo && !/\s$/.test(previo) ? " @" : "@";
    area.insertText(poner);
    area.focus();
    const fin = start + poner.length;
    setConsulta({ inicio: fin - 1, fin, texto: "" });
    setIndice(0);
  };

  /** Con la lista abierta, flechas, Enter, Tab y Esc son suyas. */
  const teclas = (e: ReactKeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!abierta || e.nativeEvent.isComposing) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setIndice((actual + (e.key === "ArrowDown" ? 1 : lista.length - 1)) % lista.length);
      return true;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      elegir(lista[actual]!);
      return true;
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      cerrar();
      return true;
    }
    return false;
  };

  const menu = abierta ? (
    <div className={styles.mentionMenu} role="listbox" aria-label="Personas para mencionar">
      {lista.map((u, i) => {
        const ia = u.id === ID_ASISTENTE;
        return (
          <button
            key={u.id}
            ref={i === actual ? elegidaRef : undefined}
            type="button"
            role="option"
            aria-selected={i === actual}
            className={[styles.mentionItem, i === actual ? styles.mentionItemOn : "", ia ? s.arrobaIa : ""].filter(Boolean).join(" ")}
            // El toque no le quita el foco (ni el teclado del teléfono) al redactor.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => elegir(u)}
          >
            {ia ? <Presencia talla={32} quieta /> : <Avatar user={{ id: u.id, nombre: u.nombre, avatarUrl: u.avatarUrl }} size={32} />}
            <span>
              <strong>{u.nombre}</strong>
              {u.detalle ? <small>{u.detalle}</small> : null}
            </span>
          </button>
        );
      })}
    </div>
  ) : null;

  return { alCambiar, teclas, empezar, cerrar, menu };
}
