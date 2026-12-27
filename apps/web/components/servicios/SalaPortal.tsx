"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { isImageAttachment } from "@/components/chat/chat-utils";
import { colorDeCarril } from "@/lib/sala-cliente";
import { DescargaPortal, ImagenPortal } from "./ArchivoPortal";
import styles from "./sala-portal.module.css";

/**
 * Mensajes del portal de servicio (16-12-2026): el cliente escribe en «Cliente directo» o en el hilo de cualquiera de
 * sus sucursales; una sucursal, solo en el suyo. Contesta el equipo de NEXARA desde Chat › Clientes. Lo que el equipo
 * habla entre sí (Campo, Administración) no llega aquí: lo decide la API, no esta pantalla.
 * Sin socket en el portal: se pregunta por lo nuevo cada 6 s mientras la pestaña está a la vista, y cada 30 s por toda la
 * conversación, para que lo que el equipo borró o movió también se quite de aquí.
 */
export type CarrilPortal = { id: number; clave: string; nombre: string };
export type MensajePortal = {
  id: number;
  carrilId: number;
  deNexara: boolean;
  autor: string;
  cuerpo: string;
  adjunto: { url: string; nombre: string } | null;
  at: string;
};
export type SalaPortalApi = {
  ver: (desde?: number) => Promise<{ carriles: CarrilPortal[]; mensajes: MensajePortal[] }>;
  escribir: (carrilId: number, texto: string) => Promise<MensajePortal>;
};

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", timeZone: "America/Mexico_City" });
const dia = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Mexico_City" });

export default function SalaPortal({
  api,
  token,
  fallo,
  esSucursal,
  accion,
  titulo,
  nota,
  compacta = false,
}: {
  api: SalaPortalApi;
  /** Sesión del portal, para abrir los archivos. */
  token: string;
  fallo: (e: unknown) => string;
  esSucursal: boolean;
  /** A la derecha del encabezado: el botón «Llamar a NEXARA» cuando las llamadas están encendidas. */
  accion?: ReactNode;
  /** Encabezado propio (la sala de un proyecto lleva su nombre). */
  titulo?: string;
  nota?: string;
  /** Dentro de una tarjeta de proyecto: más baja, y sin mencionar la caja fuerte (ese portal no la tiene). */
  compacta?: boolean;
}) {
  const [carriles, setCarriles] = useState<CarrilPortal[]>([]);
  const [mensajes, setMensajes] = useState<MensajePortal[]>([]);
  const [activo, setActivo] = useState<number | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const fondo = useRef<HTMLDivElement>(null);
  const ultimo = useRef(0);

  const juntar = useCallback((nuevos: MensajePortal[]) => {
    if (!nuevos.length) return;
    setMensajes((prev) => {
      const ya = new Set(prev.map((m) => m.id));
      const todos = [...prev, ...nuevos.filter((m) => !ya.has(m.id))].sort((a, b) => a.id - b.id);
      ultimo.current = todos[todos.length - 1]?.id ?? ultimo.current;
      return todos;
    });
  }, []);

  useEffect(() => {
    let vivo = true;
    api
      .ver()
      .then((r) => {
        if (!vivo) return;
        setCarriles(r.carriles);
        setActivo((a) => a ?? r.carriles[0]?.id ?? null);
        juntar(r.mensajes);
      })
      .catch((e) => vivo && setError(fallo(e)))
      .finally(() => vivo && setCargando(false));
    let vuelta = 0;
    const t = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      vuelta += 1;
      if (vuelta % 5) {
        api.ver(ultimo.current || undefined).then((r) => vivo && juntar(r.mensajes)).catch(() => undefined);
        return;
      }
      const hasta = ultimo.current;
      api
        .ver()
        .then((r) => {
          if (!vivo) return;
          // Lo que llegó o se escribió mientras contestaba no se pierde.
          setMensajes((prev) => [...r.mensajes.filter((m) => m.id <= hasta), ...prev.filter((m) => m.id > hasta)]);
          juntar(r.mensajes);
        })
        .catch(() => undefined);
    }, 6000);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [api, fallo, juntar]);

  const delCarril = useMemo(() => mensajes.filter((m) => m.carrilId === activo), [mensajes, activo]);
  const carril = carriles.find((c) => c.id === activo) ?? null;
  const ultimoDe = useMemo(() => {
    const m = new Map<number, MensajePortal>();
    for (const x of mensajes) m.set(x.carrilId, x);
    return m;
  }, [mensajes]);

  useEffect(() => {
    fondo.current?.scrollTo({ top: fondo.current.scrollHeight, behavior: "smooth" });
  }, [delCarril.length, activo]);

  async function enviar() {
    const t = texto.trim();
    if (!t || !activo || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const m = await api.escribir(activo, t);
      juntar([m]);
      setTexto("");
    } catch (e) {
      setError(fallo(e));
    } finally {
      setEnviando(false);
    }
  }

  const alTeclear = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void enviar();
    }
  };

  const conLista = !esSucursal && carriles.length > 1;
  let diaAnterior = "";
  // Suelta es la pantalla entera y lleva el título principal; dentro de la tarjeta de un proyecto es una sección.
  const Titulo = compacta ? "h2" : "h1";

  return (
    <section className={styles.sala} data-con-lista={conLista ? "true" : undefined} data-compacta={compacta ? "true" : undefined} aria-label="Mensajes con NEXARA">
      {conLista ? (
        <nav className={styles.carriles} aria-label="Conversaciones">
          <p className={styles.etiqueta}>Conversaciones</p>
          {carriles.map((c) => {
            const u = ultimoDe.get(c.id);
            return (
              <button
                key={c.id}
                type="button"
                className={styles.carril}
                aria-current={c.id === activo ? "true" : undefined}
                style={{ ["--carril" as string]: colorDeCarril(c.clave) }}
                onClick={() => setActivo(c.id)}
              >
                <span className={styles.punto} aria-hidden="true" />
                <span className={styles.carrilTexto}>
                  <strong>{c.clave === "cliente" ? "Tu cuenta" : c.nombre}</strong>
                  <span>{u ? `${u.deNexara ? "NEXARA: " : ""}${u.cuerpo}` : c.clave === "cliente" ? "Lo general de tu cuenta" : "Sin mensajes"}</span>
                </span>
              </button>
            );
          })}
        </nav>
      ) : null}

      <div className={styles.conversacion} style={{ ["--carril" as string]: colorDeCarril(carril?.clave ?? "cliente") }}>
        <header className={styles.cabeza}>
          <span className={styles.punto} aria-hidden="true" />
          <div>
            <Titulo>{titulo ? titulo : carril ? (carril.clave === "cliente" ? "Tu cuenta con NEXARA" : carril.nombre) : "Mensajes"}</Titulo>
            <p>Te contesta tu equipo de NEXARA. {nota != null ? nota : esSucursal ? "Solo tu sucursal y tu cuenta ven esta conversación." : "Cada sucursal ve solo la suya."}</p>
          </div>
          {accion ? <div className={styles.accion}>{accion}</div> : null}
        </header>

        <div className={styles.mensajes} ref={fondo} aria-live="polite">
          {cargando ? <p className={styles.vacio}>Cargando…</p> : null}
          {!cargando && delCarril.length === 0 ? (
            <div className={styles.vacio}>
              <strong>Escríbenos aquí</strong>
              <span>Una falla, una duda o un cambio. Si es urgente, levanta un ticket y llega directo al técnico.</span>
            </div>
          ) : null}
          {delCarril.map((m) => {
            const d = dia(m.at);
            const cambio = d !== diaAnterior;
            diaAnterior = d;
            return (
              <div key={m.id} className={styles.bloque}>
                {cambio ? <p className={styles.dia}>{d}</p> : null}
                <div className={styles.mensaje} data-mio={m.deNexara ? undefined : "true"}>
                  <span className={styles.autor}>
                    {m.autor}
                    {m.deNexara ? <em>NEXARA</em> : null}
                  </span>
                  <p>{m.cuerpo}</p>
                  {m.adjunto ? (
                    isImageAttachment(m.adjunto.nombre) ? (
                      <ImagenPortal token={token} url={m.adjunto.url} alt={m.adjunto.nombre} className={styles.foto} />
                    ) : (
                      <DescargaPortal token={token} url={m.adjunto.url} nombre={m.adjunto.nombre} className={styles.adjunto} />
                    )
                  ) : null}
                  <time dateTime={m.at}>{hora(m.at)}</time>
                </div>
              </div>
            );
          })}
        </div>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.componer}>
          <textarea
            className={styles.texto}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={alTeclear}
            rows={1}
            maxLength={4000}
            placeholder="Escribe a NEXARA"
            aria-label="Mensaje para NEXARA"
            disabled={!activo}
          />
          <button type="button" className={styles.enviar} onClick={() => void enviar()} disabled={!texto.trim() || enviando || !activo} aria-label="Enviar">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12 20 4l-6 16-2.5-6.5L4 12Z" fill="currentColor" />
            </svg>
          </button>
        </div>
        <p className={styles.pie}>{compacta ? "No mandes contraseñas por aquí." : "Las contraseñas no van por aquí: guárdalas en tu caja fuerte."}</p>
      </div>
    </section>
  );
}
