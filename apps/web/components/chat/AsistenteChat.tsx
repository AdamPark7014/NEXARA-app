"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./chat-v2.module.css";
import a from "./asistente-chat.module.css";
import { ChatIcon } from "./ChatIcons";
import EntityCards from "./EntityCards";
import AsistentePropuestas from "./AsistentePropuestas";
import { fuenteEnPalabras } from "./AsistentePanel";
import { renderMessageBody } from "./rich-text";
import { claveDia, etiquetaDia, horaMensaje } from "./chat-visual";
import { attachmentHref } from "./chat-utils";
import Presencia, { type EstadoPresencia } from "@/components/asistente/Presencia";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import {
  borrarConversacionAsistente,
  conversacionAsistente,
  preguntarAsistente,
  separarArchivo,
  type EstadoAsistenteChat,
  type RespuestaAsistenteChat,
} from "@/lib/asistente-chat-api";

/** Cuánto dura el gesto de «acaba de contestar» en la presencia. */
const HABLA_MS = 2400;

/**
 * Por dónde empezar: todas las contesta el código con la base, sin gastar una pregunta abierta. El API manda las de
 * cada perfil (al CEO no le ofrece subir evidencias); estas quedan para un API anterior.
 */
const PARA_EMPEZAR = ["¿Qué tengo pendiente hoy?", "¿Quién está en jornada?", "¿Cómo subo evidencias?", "¿Cómo pido viáticos?"];
const BIENVENIDA =
  "Pregúntame cómo se hace algo en la plataforma, qué tienes pendiente o pídeme que asigne una actividad. Si algo te falló, cuéntamelo: lo reviso contra los registros.";

/** Lo que manda el API si trae algo usable; si no, lo de siempre. */
function preguntasParaEmpezar(estado: EstadoAsistenteChat | null): string[] {
  const delApi = (estado?.paraEmpezar ?? []).filter((p): p is string => typeof p === "string" && p.trim() !== "").slice(0, 4);
  return delApi.length ? delApi : PARA_EMPEZAR;
}

function textoDeBienvenida(estado: EstadoAsistenteChat | null): string {
  const delApi = typeof estado?.bienvenida === "string" ? estado.bienvenida.trim() : "";
  return delApi || BIENVENIDA;
}

type Turno = {
  /** Estable en pantalla: `g-<id>` para lo guardado, `l-<n>` para lo de esta sesión. */
  clave: string;
  id: number | null;
  rol: "persona" | "asistente";
  texto: string;
  createdAt: string;
  fuente: string | null;
  /** Se preguntó arrobando al asistente en este canal y se contestó en privado. */
  canalId: number | null;
  /** Lo que solo trae una respuesta recién dada: propuestas, a quién preguntarle, sugerencias. */
  vivo?: RespuestaAsistenteChat;
  /** Pregunta que no se pudo contestar: se queda a la vista con su error y «Reintentar». */
  error?: string;
};

type Props = {
  token: string;
  /** `null`: todavía no se sabe (o no llegó); la conversación funciona igual. */
  estado: EstadoAsistenteChat | null;
  /** En teléfono: volver a la lista de conversaciones. Sin él no hay flecha (apertura rápida: no hay lista detrás). */
  onVolver?: () => void;
  /** Abre el mensaje directo con la persona a la que el asistente manda preguntar. */
  onAbrirDm: (userId: number) => void;
  /** Tras cada respuesta, para refrescar las preguntas abiertas que quedan. */
  onRespondio?: (r: RespuestaAsistenteChat) => void;
  /** «#operaciones» para un id de canal, si la persona lo tiene en su lista. */
  nombreDeCanal?: (canalId: number) => string | null;
};

let serie = 0;
const claveLocal = () => `l-${Date.now()}-${++serie}`;

/**
 * La conversación privada con Nexi, en el lugar de un canal. No es un canal: nadie más la ve, ni un
 * jefe con supervisión, y se guarda para que la persona la retome. Casi todo lo contesta el código con la base; lo
 * demás va a la IA, con tope por día. El asistente nunca hace nada solo: una actividad propuesta espera su «Crear».
 */
export default function AsistenteChat({ token, estado, onVolver, onAbrirDm, onRespondio, nombreDeCanal }: Props) {
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [fallaCarga, setFallaCarga] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [esperando, setEsperando] = useState(false);
  const [hablo, setHablo] = useState(false);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const hiloRef = useRef<HTMLDivElement | null>(null);
  const cajaRef = useRef<HTMLTextAreaElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const esperandoRef = useRef(false);
  /** Al traer mensajes viejos: la altura de antes, para que lo que se estaba leyendo no brinque. */
  const alturaAntesRef = useRef<number | null>(null);
  const vivoRef = useRef(true);

  useEffect(() => {
    vivoRef.current = true;
    return () => {
      vivoRef.current = false;
    };
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    setFallaCarga(null);
    try {
      const r = await conversacionAsistente(token, undefined);
      if (!vivoRef.current) return;
      setTurnos(
        (r?.mensajes ?? []).map((m) => ({
          clave: `g-${m.id}`,
          id: m.id,
          rol: m.rol,
          texto: m.texto,
          createdAt: m.createdAt,
          fuente: m.fuente,
          canalId: m.canalId,
        })),
      );
      setHayMas(Boolean(r?.hayMas));
    } catch (e) {
      if (!vivoRef.current) return;
      setFallaCarga(e instanceof Error && e.message ? e.message : "Sin conexión con el servidor.");
    } finally {
      if (vivoRef.current) setCargando(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const cargarAnteriores = async () => {
    const masViejo = turnos.find((t) => t.id != null)?.id;
    if (!masViejo || cargandoMas) return;
    setCargandoMas(true);
    alturaAntesRef.current = hiloRef.current?.scrollHeight ?? null;
    try {
      const r = await conversacionAsistente(token, masViejo);
      if (!vivoRef.current) return;
      const viejos: Turno[] = (r?.mensajes ?? []).map((m) => ({
        clave: `g-${m.id}`,
        id: m.id,
        rol: m.rol,
        texto: m.texto,
        createdAt: m.createdAt,
        fuente: m.fuente,
        canalId: m.canalId,
      }));
      setTurnos((prev) => {
        const ya = new Set(prev.map((t) => t.clave));
        return [...viejos.filter((t) => !ya.has(t.clave)), ...prev];
      });
      setHayMas(Boolean(r?.hayMas));
    } catch (e) {
      alturaAntesRef.current = null;
      if (vivoRef.current) setAviso(e instanceof Error && e.message ? e.message : "No se pudieron traer los mensajes anteriores.");
    } finally {
      if (vivoRef.current) setCargandoMas(false);
    }
  };

  // Lo nuevo baja la conversación al final; lo viejo que se agrega arriba deja la vista donde estaba.
  useLayoutEffect(() => {
    const el = hiloRef.current;
    if (!el) return;
    if (alturaAntesRef.current != null) {
      el.scrollTop += el.scrollHeight - alturaAntesRef.current;
      alturaAntesRef.current = null;
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [turnos, esperando, cargando]);

  useEffect(() => {
    if (!hablo) return;
    const t = window.setTimeout(() => setHablo(false), HABLA_MS);
    return () => window.clearTimeout(t);
  }, [hablo]);

  // En escritorio se entra escribiendo; en teléfono no, para que el teclado no tape la bienvenida.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    if (window.matchMedia("(pointer: fine)").matches) cajaRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!menuAbierto) return;
    menuRef.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus();
    const fuera = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !menuBtnRef.current?.contains(t)) setMenuAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [menuAbierto]);

  /** Manda una pregunta. `reintento`: la clave del turno que falló, para no repetir la pregunta en pantalla. */
  const preguntar = async (pregunta: string, reintento?: string) => {
    const limpio = pregunta.trim();
    if (!limpio || esperandoRef.current) return false;
    esperandoRef.current = true;
    setEsperando(true);
    setHablo(false);
    setAviso(null);
    const clave = reintento ?? claveLocal();
    setTurnos((prev) =>
      reintento
        ? prev.map((t) => (t.clave === reintento ? { ...t, error: undefined } : t))
        : [...prev, { clave, id: null, rol: "persona", texto: limpio, createdAt: new Date().toISOString(), fuente: null, canalId: null }],
    );
    try {
      const r = await preguntarAsistente(token, limpio, null, "privado");
      if (!vivoRef.current) return true;
      setTurnos((prev) => [
        // Solo la respuesta más reciente conserva sus sugerencias: las de antes ya no vienen al caso.
        ...prev.map((t) => (t.vivo ? { ...t, vivo: { ...t.vivo, sugerencias: [] } } : t)),
        {
          clave: claveLocal(),
          id: r.id ?? null,
          rol: "asistente",
          texto: r.texto,
          createdAt: new Date().toISOString(),
          fuente: r.fuente,
          canalId: null,
          vivo: r,
        },
      ]);
      setHablo(true);
      onRespondio?.(r);
    } catch (e) {
      if (!vivoRef.current) return true;
      const error = e instanceof Error && e.message ? e.message : "El asistente no respondió: intenta de nuevo.";
      setTurnos((prev) => prev.map((t) => (t.clave === clave ? { ...t, error } : t)));
    } finally {
      esperandoRef.current = false;
      if (vivoRef.current) setEsperando(false);
    }
    return true;
  };

  const enviar = () => {
    if (esperandoRef.current || !texto.trim()) return;
    const pregunta = texto;
    setTexto("");
    void preguntar(pregunta);
  };

  const pedirBorrar = () => {
    setMenuAbierto(false);
    setConfirmar({
      title: "¿Borrar tu conversación con el asistente?",
      message: "Se borra lo que le has preguntado y lo que te contestó. Tus actividades y lo demás de la plataforma no se tocan.",
      confirmLabel: "Borrar",
      danger: true,
      fn: async () => {
        try {
          await borrarConversacionAsistente(token);
          setTurnos([]);
          setHayMas(false);
          setAviso(null);
        } catch (e) {
          setAviso(e instanceof Error && e.message ? e.message : "No se pudo borrar la conversación.");
        }
      },
    });
  };

  const presencia: EstadoPresencia = esperando ? "pensando" : hablo ? "hablando" : texto.trim() ? "atento" : "reposo";
  const vacia = !cargando && !fallaCarga && turnos.length === 0;
  const ultimoDelAsistente = [...turnos].reverse().find((t) => t.rol === "asistente")?.clave ?? null;

  const nota =
    estado && !estado.ia
      ? "Por ahora contesto solo con lo que está en la plataforma: tus pendientes, la asistencia, los folios y cómo se hace cada cosa."
      : estado && estado.restantes <= 0
        ? `Hoy ya usaste tus ${estado.tope} preguntas abiertas. Lo que está en la plataforma (pendientes, asistencia, folios, cómo se hace algo) te lo sigo contestando.`
        : estado && estado.restantes <= 3
          ? `Te ${estado.restantes === 1 ? "queda 1 pregunta abierta" : `quedan ${estado.restantes} preguntas abiertas`} hoy. Lo que está en la plataforma no cuenta.`
          : null;

  let diaAnterior: string | null = null;

  return (
    <div className={a.raiz} data-asistente-chat="">
      <header className={styles.cvHead} data-sin-volver={onVolver ? undefined : ""}>
        {onVolver ? (
          <button type="button" className={`${styles.iconBtn} ${styles.cvBack}`} aria-label="Volver a la lista de conversaciones" onClick={onVolver}>
            <ChatIcon name="left" size={20} />
          </button>
        ) : null}
        <Presencia talla={40} estado={presencia} />
        <div className={styles.cvTitulo}>
          <h2 className={a.titulo}>
            <span>Nexi</span>
            <span className={a.ia}>IA</span>
          </h2>
          <div className={styles.cvSub}>
            <span className={a.candado}>
              <ChatIcon name="lock" size={12} />
              Solo tú ves esta conversación
            </span>
          </div>
        </div>
        <div className={styles.menuAnchor}>
          <button
            ref={menuBtnRef}
            type="button"
            className={`${styles.iconBtn} ${menuAbierto ? styles.iconBtnOn : ""}`}
            aria-label="Opciones del asistente"
            aria-haspopup="menu"
            aria-expanded={menuAbierto}
            onClick={() => setMenuAbierto((v) => !v)}
          >
            <ChatIcon name="more" size={18} />
          </button>
          {menuAbierto ? (
            <div
              ref={menuRef}
              className={styles.menu}
              role="menu"
              aria-label="Opciones del asistente"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setMenuAbierto(false);
                  menuBtnRef.current?.focus();
                }
              }}
            >
              {estado?.soporte ? (
                <a role="menuitem" className={`${styles.menuItem} ${a.menuLiga}`} href="/erp/chat/asistente?tab=soporte">
                  {estado.soporte.nuevos > 0 ? `Soporte · ${estado.soporte.nuevos} por atender` : "Soporte"}
                </a>
              ) : null}
              {estado?.administra ? (
                <a role="menuitem" className={`${styles.menuItem} ${a.menuLiga}`} href="/erp/chat/asistente?tab=textos">
                  Lo que sabe el asistente
                </a>
              ) : null}
              <button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuItemDanger}`} onClick={pedirBorrar}>
                Borrar conversación
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <div className={a.hilo} ref={hiloRef}>
        <div className={a.hiloDentro} role="log" aria-label="Conversación con Nexi">
          {cargando ? <div className={a.cargando}>Cargando tu conversación…</div> : null}

          {fallaCarga ? (
            <div className={`${a.falla} ${a.fallaCarga}`} role="alert">
              <span>No se pudo cargar tu conversación. {fallaCarga}</span>
              <button type="button" className={a.reintentar} onClick={() => void cargar()}>
                Reintentar
              </button>
            </div>
          ) : null}

          {vacia ? (
            <div className={a.bienvenida} data-testid="asistente-bienvenida">
              <Presencia talla={96} estado={presencia} />
              <h3>Hola, soy Nexi</h3>
              <p>{textoDeBienvenida(estado)}</p>
              <div className={a.chips}>
                {preguntasParaEmpezar(estado).map((s) => (
                  <button key={s} type="button" className={a.chip} disabled={esperando} onClick={() => void preguntar(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {hayMas && !cargando ? (
            <button type="button" className={styles.loadOlder} disabled={cargandoMas} onClick={() => void cargarAnteriores()}>
              {cargandoMas ? "Trayendo…" : "Ver mensajes anteriores"}
            </button>
          ) : null}

          {turnos.map((t) => {
            const dia = claveDia(t.createdAt);
            const cambiaDia = dia !== diaAnterior;
            diaAnterior = dia;
            const mio = t.rol === "persona";
            const canal = t.canalId != null ? (nombreDeCanal?.(t.canalId) ?? "un canal") : null;
            const { texto: cuerpo, archivo } = mio ? { texto: t.texto, archivo: null } : separarArchivo(t.texto);
            return (
              <Fragment key={t.clave}>
                {cambiaDia ? (
                  <div className={styles.dsep} role="separator" aria-label={etiquetaDia(t.createdAt)}>
                    {etiquetaDia(t.createdAt)}
                  </div>
                ) : null}
                <div className={`${a.mensaje} ${mio ? a.mio : ""}`} data-testid="asistente-mensaje">
                  {mio ? null : <span className={a.cara}>{t.clave === ultimoDelAsistente ? <Presencia talla={28} estado={hablo ? "hablando" : "reposo"} /> : null}</span>}
                  <div className={a.globo}>
                    <div className={a.texto}>{mio ? t.texto : renderMessageBody(cuerpo)}</div>
                    {archivo ? (
                      <a className={a.archivo} href={attachmentHref(archivo.url)} target="_blank" rel="noreferrer" download={archivo.nombre}>
                        <ChatIcon name="file" size={20} />
                        <span className={a.archivoNombre}>{archivo.nombre}</span>
                        <span className={a.archivoAccion}>Abrir PDF</span>
                      </a>
                    ) : null}
                    {mio ? null : <EntityCards body={cuerpo} token={token} />}
                    {t.vivo?.accion?.propuestas.length ? <AsistentePropuestas propuestas={t.vivo.accion.propuestas} token={token} /> : null}
                    {t.vivo?.contacto ? (
                      <button type="button" className={a.contacto} onClick={() => onAbrirDm(t.vivo!.contacto!.id)}>
                        Preguntarle a {t.vivo.contacto.nombre}
                      </button>
                    ) : null}
                    <div className={a.pie}>
                      {mio && canal ? <span className={a.fuente}>Lo preguntaste en {canal}</span> : null}
                      {!mio && t.fuente ? (
                        <span className={a.fuente}>{fuenteEnPalabras({ fuente: t.fuente === "ia" ? "ia" : "codigo", base: t.vivo?.base ?? null })}</span>
                      ) : null}
                      <time dateTime={t.createdAt}>{horaMensaje(t.createdAt)}</time>
                    </div>
                  </div>
                </div>
                {t.error ? (
                  <div className={a.falla} role="alert">
                    <span>{t.error}</span>
                    <button type="button" className={a.reintentar} disabled={esperando} onClick={() => void preguntar(t.texto, t.clave)}>
                      Reintentar
                    </button>
                  </div>
                ) : null}
                {t.vivo?.sugerencias.length ? (
                  <div className={a.chips}>
                    {t.vivo.sugerencias.map((s) => (
                      <button key={s} type="button" className={a.chip} disabled={esperando} onClick={() => void preguntar(s)}>
                        {s}
                      </button>
                    ))}
                  </div>
                ) : null}
              </Fragment>
            );
          })}

          {esperando ? (
            <div className={a.mensaje}>
              <span className={a.cara}>
                <Presencia talla={28} estado="pensando" />
              </span>
              <div className={`${a.globo} ${a.pensando}`}>
                <span className={styles.typingDots} aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                Pensando…
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className={`${styles.composerWrap} ${a.pieRedactor}`}>
        {aviso ? (
          <div className={a.nota} role="status">
            {aviso}
          </div>
        ) : nota ? (
          <div className={a.nota}>{nota}</div>
        ) : null}
        <div className={`${styles.composer} ${a.redactor}`}>
          <textarea
            ref={cajaRef}
            className={styles.composerTextarea}
            aria-label="Pregunta para Nexi"
            placeholder="Pregúntale a Nexi"
            rows={2}
            maxLength={2000}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                enviar();
              }
            }}
          />
          <div className={styles.composerBar}>
            <span className={styles.composerHint}>Enter envía · Shift + Enter salto de línea</span>
            <button
              type="button"
              className={`${styles.sendBtn} ${styles.tipLeft} ${styles.tipUp} ${a.enviar}`}
              aria-label="Preguntar"
              data-tip="Preguntar"
              disabled={esperando || !texto.trim()}
              onClick={enviar}
            >
              <ChatIcon name="send" size={16} />
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </div>
  );
}
