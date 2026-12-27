"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  dejarDatosAsistenteSitio,
  ErrorAsistenteSitio,
  estadoAsistenteSitio,
  nuevaSesion,
  preguntarAsistenteSitio,
  whatsappDesdeAsistente,
  type EstadoAsistenteSitio,
  type MensajeSitio,
} from "@/lib/asistente-sitio-api";
import Presencia, { type EstadoPresencia } from "@/components/asistente/Presencia";
import s from "./sitio.module.css";
import a from "./asistente-sitio.module.css";

/** Donde no va: trámites que no se interrumpen (firmar una cotización, registrar un equipo). */
const SIN_ASISTENTE = ["/cotizaciones", "/device"];
/** El aviso de cookies vive abajo: mientras está abierto, el botón le cede el lugar (igual que la barra de contacto). */
const AVISO_COOKIES = "nexara-cookie-consent-title";
/** La conversación dura lo que la visita (pestaña): sobrevive a recargar, no a cerrar. */
const GUARDADO = "nx:asistente";
const VISTA = "nx:asistente-vista";
const LARGO_PREGUNTA = 500;
/** Medidas del botón en su lugar de siempre (asistente-sitio.module.css), para saber qué esquina ocupa. */
const MARGEN_BOTON = 20;
const ANCHO_BOTON = 250;
const ALTO_BOTON = 60;
/** Lo que dura el gesto de «acaba de contestar» de la presencia. */
const HABLA_MS = 2400;
const AIRE = 8;
/** Más arriba que esto ya no es «un control en la esquina»: el botón se queda en su lugar. */
const SUBIDA_MAXIMA = 140;

type Activo = Extract<EstadoAsistenteSitio, { activo: true }>;
type Guardado = { sesion: string; mensajes: MensajeSitio[]; datos: "no" | "enviados"; limite: boolean };

function leerGuardado(): Guardado {
  try {
    const crudo = JSON.parse(sessionStorage.getItem(GUARDADO) ?? "null") as Partial<Guardado> | null;
    if (crudo && typeof crudo.sesion === "string" && Array.isArray(crudo.mensajes)) {
      return { sesion: crudo.sesion, mensajes: crudo.mensajes.slice(-40), datos: crudo.datos === "enviados" ? "enviados" : "no", limite: crudo.limite === true };
    }
  } catch {
    /* almacenamiento bloqueado o dañado: empieza de cero */
  }
  return { sesion: nuevaSesion(), mensajes: [], datos: "no", limite: false };
}

function guardar(g: Guardado) {
  try {
    sessionStorage.setItem(GUARDADO, JSON.stringify(g));
  } catch {
    /* sin almacenamiento la conversación dura lo que la página */
  }
}

/** `/?asistente=1` enciende la vista previa para esa visita (para revisarlo antes de publicarlo). */
function esVistaPrevia(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get("asistente") === "1") sessionStorage.setItem(VISTA, "1");
    return sessionStorage.getItem(VISTA) === "1";
  } catch {
    return new URLSearchParams(window.location.search).get("asistente") === "1";
  }
}

let cuenta = 0;
const idNuevo = () => `m${Date.now().toString(36)}${(cuenta += 1)}`;

/**
 * Asistente NEXARA de la página pública: un botón abajo a la derecha que abre un panel (hoja inferior en el teléfono)
 * donde un visitante pregunta por servicios, cobertura y forma de trabajo. No da precios; cuando hay que cotizar pide
 * nombre y WhatsApp y lo deja como prospecto. Solo se pinta si el servidor dice que está encendido.
 *
 * Es un `<dialog>` no modal: la página se sigue usando con el panel abierto.
 */
export default function AsistenteSitio() {
  const camino = usePathname() ?? "/";
  const fuera = SIN_ASISTENTE.some((r) => camino === r || camino.startsWith(`${r}/`));
  const [estado, setEstado] = useState<Activo | null>(null);
  const [vista, setVista] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [aviso, setAviso] = useState(false);
  const [enHero, setEnHero] = useState(false);
  const [sube, setSube] = useState(0);
  const [sesion, setSesion] = useState("");
  const [mensajes, setMensajes] = useState<MensajeSitio[]>([]);
  const [sugerencias, setSugerencias] = useState<string[]>([]);
  const [texto, setTexto] = useState("");
  const [esperando, setEsperando] = useState(false);
  /** Acaba de contestar: la presencia lo dice con un gesto corto. */
  const [hablo, setHablo] = useState(false);
  const [error, setError] = useState("");
  const [limite, setLimite] = useState(false);
  const [datos, setDatos] = useState<"no" | "pidiendo" | "enviando" | "enviados">("no");
  const [errorDatos, setErrorDatos] = useState("");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [trampa, setTrampa] = useState("");

  const titulo = useId();
  const lanzador = useRef<HTMLButtonElement>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  const encabezado = useRef<HTMLHeadingElement>(null);
  const final = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const regresarFoco = useRef(false);

  // ¿Está encendido? Una sola vez por visita; si el servidor no contesta, el sitio sigue igual, sin asistente.
  useEffect(() => {
    if (fuera || estado) return;
    let vivo = true;
    const previa = esVistaPrevia();
    setVista(previa);
    estadoAsistenteSitio(previa)
      .then((e) => {
        if (!vivo || !e.activo) return;
        const g = leerGuardado();
        setSesion(g.sesion);
        setMensajes(g.mensajes);
        setLimite(g.limite);
        setDatos(g.datos === "enviados" ? "enviados" : "no");
        setSugerencias(g.mensajes.length ? [] : e.sugerencias);
        setEstado(e);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [fuera, estado]);

  useEffect(() => {
    if (!estado || !sesion) return;
    guardar({ sesion, mensajes, datos: datos === "enviados" ? "enviados" : "no", limite });
  }, [estado, sesion, mensajes, datos, limite]);

  // Dónde va el botón. Tres vecinos ocupan la parte baja de la pantalla y el botón no tapa a ninguno:
  //  - el aviso de cookies: en el teléfono va de lado a lado, y el botón espera a que lo contesten;
  //  - la primera pantalla de cada página: en el teléfono sus botones llegan al fondo, así que el botón sale al
  //    dejarla atrás (la misma regla de la barra de contacto);
  //  - los controles que un escenario trae en esa esquina (en la portada, «Repetir animación» y «Pausar las
  //    animaciones»): en pantallas anchas el botón se sube encima de ellos mientras el escenario está a la vista.
  // Aquí solo se mide; qué pasa en cada ancho lo decide la hoja de estilos.
  useEffect(() => {
    if (!estado) return;
    const hero = document.querySelector("[data-hero-noche]");
    let dentro = false;
    let cuadro = 0;

    const medir = () => {
      cuadro = 0;
      setAviso(document.getElementById(AVISO_COOKIES) !== null);
      if (!hero || !dentro) {
        setSube(0);
        return;
      }
      const ancho = window.innerWidth;
      const alto = window.innerHeight;
      // La esquina que ocupa el botón en su lugar de siempre, con algo de aire.
      const izquierda = ancho - MARGEN_BOTON - (lanzador.current?.offsetWidth || ANCHO_BOTON) - AIRE;
      const arriba = alto - MARGEN_BOTON - ALTO_BOTON - AIRE;
      let tope = alto;
      for (const el of hero.querySelectorAll("button, a")) {
        const c = el.getBoundingClientRect();
        const enEsquina = c.width > 0 && c.right > izquierda && c.bottom > arriba && c.top < alto;
        // Solo cuentan controles chicos pegados al fondo, no un bloque grande que pasa por ahí.
        if (enEsquina && alto - c.top <= SUBIDA_MAXIMA) tope = Math.min(tope, c.top);
      }
      setSube(tope < alto ? Math.round(alto - tope) + AIRE + 4 : 0);
    };
    const pedir = () => {
      if (!cuadro) cuadro = window.requestAnimationFrame(medir);
    };

    const vista =
      hero && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((entradas) => {
            dentro = entradas[entradas.length - 1]?.isIntersecting ?? false;
            setEnHero(dentro);
            medir();
          })
        : null;
    if (hero) vista?.observe(hero);
    // El aviso de cookies y los controles del escenario llegan después de la primera pintura.
    const cambios = new MutationObserver(pedir);
    cambios.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", pedir);
    medir();

    return () => {
      vista?.disconnect();
      cambios.disconnect();
      window.removeEventListener("resize", pedir);
      if (cuadro) window.cancelAnimationFrame(cuadro);
      setEnHero(false);
      setSube(0);
    };
  }, [estado, camino]);

  // Al abrir, el foco va a la caja (con ratón o teclado) o al título (en el teléfono, para no levantar el teclado
  // encima de la conversación). Al cerrar regresa al botón que lo abrió.
  useEffect(() => {
    if (abierto) {
      const tactil = window.matchMedia?.("(pointer: coarse)").matches ?? false;
      (tactil ? encabezado.current : caja.current)?.focus();
    } else if (regresarFoco.current) {
      regresarFoco.current = false;
      lanzador.current?.focus();
    }
  }, [abierto]);

  // En el teléfono el teclado tapa la parte baja de una hoja fija: la hoja sigue al área visible.
  useEffect(() => {
    const vv = window.visualViewport;
    const hoja = panel.current;
    if (!abierto || !vv || !hoja) return;
    const medir = () => {
      hoja.style.setProperty("--asistente-alto", `${Math.round(vv.height)}px`);
      hoja.style.setProperty("--asistente-abajo", `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`);
    };
    medir();
    vv.addEventListener("resize", medir);
    vv.addEventListener("scroll", medir);
    return () => {
      vv.removeEventListener("resize", medir);
      vv.removeEventListener("scroll", medir);
    };
  }, [abierto]);

  useEffect(() => {
    if (!hablo) return;
    const fin = window.setTimeout(() => setHablo(false), HABLA_MS);
    return () => window.clearTimeout(fin);
  }, [hablo]);

  // Lo último siempre a la vista.
  useEffect(() => {
    if (abierto) final.current?.scrollIntoView?.({ block: "end" });
  }, [abierto, mensajes, esperando, datos]);

  const cerrar = useCallback(() => {
    regresarFoco.current = true;
    setAbierto(false);
  }, []);

  const enviar = useCallback(
    async (pregunta: string) => {
      const limpio = pregunta.replace(/\s+/g, " ").trim().slice(0, LARGO_PREGUNTA);
      if (!limpio || esperando || limite || !estado) return;
      setError("");
      setEsperando(true);
      const previos = mensajes;
      const mio: MensajeSitio = { id: idNuevo(), de: "visitante", texto: limpio };
      setMensajes([...previos, mio]);
      setTexto("");
      setSugerencias([]);
      try {
        const r = await preguntarAsistenteSitio({ texto: limpio, sesion, pagina: camino, historial: previos, vistaPrevia: vista });
        setMensajes([...previos, mio, { id: idNuevo(), de: "asistente", texto: r.texto, enlace: r.enlace }]);
        setSugerencias(r.sugerencias ?? []);
        setHablo(true);
        if (r.limite) setLimite(true);
        if (r.pedirDatos) setDatos((d) => (d === "no" ? "pidiendo" : d));
      } catch (e) {
        // La pregunta no se quedó en la conversación: vuelve a la caja para reintentar.
        setMensajes(previos);
        setTexto(limpio);
        if (e instanceof ErrorAsistenteSitio && e.estado === 404) {
          setError("El asistente no está disponible por ahora. Escríbenos por WhatsApp.");
          setLimite(true);
        } else if (e instanceof ErrorAsistenteSitio && e.estado === 429) {
          setError("Vas muy rápido. Espera un momento y vuelve a intentar.");
        } else {
          setError("No pude conectarme. Intenta de nuevo o escríbenos por WhatsApp.");
        }
      } finally {
        setEsperando(false);
      }
    },
    [camino, esperando, estado, limite, mensajes, sesion, vista],
  );

  const mandarDatos = useCallback(async () => {
    if (datos === "enviando") return;
    if (nombre.trim().length < 2) {
      setErrorDatos("Escribe tu nombre.");
      return;
    }
    if (telefono.replace(/\D+/g, "").length < 10) {
      setErrorDatos("Revisa tu WhatsApp: son 10 dígitos.");
      return;
    }
    setErrorDatos("");
    setDatos("enviando");
    try {
      const r = await dejarDatosAsistenteSitio({ nombre: nombre.trim(), telefono, sesion, pagina: camino, vistaPrevia: vista, sitio: trampa });
      setMensajes((m) => [...m, { id: idNuevo(), de: "asistente", texto: r.texto }]);
      setHablo(true);
      setDatos("enviados");
    } catch (e) {
      setDatos("pidiendo");
      setErrorDatos(e instanceof ErrorAsistenteSitio && e.message ? e.message : "No pude enviar tus datos. Intenta de nuevo o escríbenos por WhatsApp.");
    }
  }, [camino, datos, nombre, sesion, telefono, trampa, vista]);

  if (fuera || !estado) return null;

  const whatsapp = whatsappDesdeAsistente(estado.whatsapp, mensajes);
  const pidiendo = datos === "pidiendo" || datos === "enviando";
  /** Cómo está el asistente ahora, para que su presencia lo diga sin palabras. */
  const presencia: EstadoPresencia = esperando ? "pensando" : hablo ? "hablando" : texto.trim() ? "atento" : "reposo";
  /** Sin conversación todavía, la presencia recibe en grande; al conversar pasa a la cabecera. */
  const recibiendo = mensajes.length === 0 && !esperando;

  return (
    <div
      className={`${s.noche} ${a.raiz}`}
      data-asistente-sitio
      data-aviso={aviso ? "" : undefined}
      data-en-hero={enHero ? "" : undefined}
      style={{ "--asistente-sube": `${sube}px` } as React.CSSProperties}
    >
      {!abierto ? (
        <button
          ref={lanzador}
          type="button"
          className={a.lanzador}
          onClick={() => setAbierto(true)}
          aria-haspopup="dialog"
          data-track-conversion="asistente_abrir"
        >
          <Presencia talla={52} className={a.lanzadorOrbe} />
          <span>
            Pregúntale <span className={a.lanzadorLargo}>a NEXARA</span>
          </span>
        </button>
      ) : null}

      {abierto ? (
        <dialog
          ref={panel}
          open
          className={a.panel}
          aria-labelledby={titulo}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              cerrar();
            }
          }}
        >
          <header className={a.cabeza}>
            {recibiendo ? null : <Presencia talla={44} estado={presencia} />}
            <div className={a.cabezaTexto}>
              <h2 id={titulo} ref={encabezado} tabIndex={-1} className={a.nombre}>
                {estado.nombre}
              </h2>
              <p className={a.estado}>
                <i aria-hidden="true" /> {esperando ? "Pensando…" : "Responde al momento"}
              </p>
            </div>
            <button type="button" className={a.cerrar} onClick={cerrar} aria-label="Cerrar el asistente">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </header>

          {estado.vistaPrevia ? <p className={a.previa}>Vista previa: el público todavía no lo ve.</p> : null}

          <div className={a.cuerpo}>
            <div className={a.lista} role="log" aria-live="polite" aria-relevant="additions" aria-label="Conversación">
              {recibiendo ? (
                <div className={a.bienvenida} data-bienvenida="">
                  <Presencia talla={112} estado={presencia} />
                  <p>{estado.saludo}</p>
                </div>
              ) : (
                <div className={`${a.burbuja} ${a.deAsistente}`}>
                  <p>{estado.saludo}</p>
                </div>
              )}
              {mensajes.map((m) => (
                <div key={m.id} className={`${a.burbuja} ${m.de === "visitante" ? a.deVisitante : a.deAsistente}`}>
                  <p>{m.texto}</p>
                  {m.enlace ? (
                    <Link href={m.enlace.href} className={a.enlace}>
                      {m.enlace.etiqueta}
                      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                        <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </Link>
                  ) : null}
                </div>
              ))}
              {esperando ? (
                <div className={`${a.burbuja} ${a.deAsistente} ${a.escribiendo}`}>
                  <span className={a.oculto}>Escribiendo…</span>
                  <i aria-hidden="true" />
                  <i aria-hidden="true" />
                  <i aria-hidden="true" />
                </div>
              ) : null}
            </div>

            {pidiendo ? (
              <form
                className={a.datos}
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void mandarDatos();
                }}
              >
                <p className={a.datosTitulo}>
                  Para cotizarte <span>dos datos y listo</span>
                </p>
                <div className={a.campos}>
                  <label className={a.campo}>
                    <span className={a.oculto}>Tu nombre</span>
                    <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Tu nombre" autoComplete="name" maxLength={80} />
                  </label>
                  <label className={a.campo}>
                    <span className={a.oculto}>Tu WhatsApp</span>
                    <input
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      placeholder="Tu WhatsApp"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={20}
                    />
                  </label>
                  {/* Campo trampa: una persona no lo ve ni llega a él con el teclado. */}
                  <input
                    className={a.trampa}
                    tabIndex={-1}
                    aria-hidden="true"
                    autoComplete="off"
                    name="sitio"
                    value={trampa}
                    onChange={(e) => setTrampa(e.target.value)}
                  />
                </div>
                {errorDatos ? (
                  <p className={a.error} role="alert">
                    {errorDatos}
                  </p>
                ) : null}
                <div className={a.datosAcciones}>
                  <button type="submit" className={`${s.boton} ${s.botonPrimario} ${a.accion}`} disabled={datos === "enviando"} data-track-conversion="asistente_contacto">
                    {datos === "enviando" ? "Enviando…" : "Que me contacten"}
                  </button>
                  <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={`${s.boton} ${s.botonSecundario} ${a.accion}`} data-track-conversion="asistente_whatsapp">
                    Seguir por WhatsApp
                  </a>
                </div>
                <p className={a.datosNota}>Solo los usamos para contactarte por esta solicitud.</p>
              </form>
            ) : null}
            <div ref={final} />
          </div>

          <footer className={a.pie}>
            {error ? (
              <p className={a.error} role="alert">
                {error}
              </p>
            ) : null}
            <div className={a.atajos}>
              {sugerencias.map((sug) => (
                <button key={sug} type="button" className={a.atajo} onClick={() => void enviar(sug)} disabled={esperando || limite}>
                  {sug}
                </button>
              ))}
              {datos === "no" ? (
                <button type="button" className={a.atajo} onClick={() => setDatos("pidiendo")}>
                  Dejar mis datos
                </button>
              ) : null}
              {!pidiendo ? (
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={a.atajo} data-track-conversion="asistente_whatsapp">
                  WhatsApp
                </a>
              ) : null}
            </div>
            <form
              className={a.redactar}
              onSubmit={(e) => {
                e.preventDefault();
                void enviar(texto);
              }}
            >
              <label className={a.oculto} htmlFor={`${titulo}-caja`}>
                Tu pregunta
              </label>
              <textarea
                id={`${titulo}-caja`}
                ref={caja}
                rows={1}
                value={texto}
                maxLength={LARGO_PREGUNTA}
                disabled={limite}
                placeholder={limite ? "Sigamos por WhatsApp" : "Escribe tu pregunta…"}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void enviar(texto);
                  }
                }}
              />
              <button type="submit" className={a.enviar} aria-label="Enviar pregunta" disabled={esperando || limite || !texto.trim()}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </form>
            <p className={a.aviso}>{estado.aviso} No compartas contraseñas ni datos bancarios.</p>
          </footer>
        </dialog>
      ) : null}
    </div>
  );
}
