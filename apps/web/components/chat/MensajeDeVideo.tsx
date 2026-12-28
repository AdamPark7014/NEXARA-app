"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./chat-v2.module.css";
import m from "./chat-medios.module.css";
import { ChatIcon } from "./ChatIcons";
import { attachmentHref } from "./chat-utils";
import { VIDEO_SEGUNDOS, formatoDeVideo, reloj } from "./chat-medios";

/** Un mensaje de video en la conversación: redondo, se toca para verlo con sonido y se vuelve a tocar para pararlo. */
export function VideoRedondo({ url, duracionMs }: { url: string; duracionMs: number | null }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [andando, setAndando] = useState(false);
  const [falla, setFalla] = useState(false);
  const alternar = () => {
    const v = ref.current;
    if (!v) return;
    if (!v.paused) v.pause();
    // Pausarlo mientras abre también rechaza `play`: eso no es una falla.
    else void v.play().catch((e) => (e as DOMException)?.name !== "AbortError" && setFalla(true));
  };
  const duracion = duracionMs ? reloj(Math.round(duracionMs / 1000)) : null;
  return (
    <>
      <button type="button" className={m.circulo} onClick={alternar} aria-label={`${andando ? "Pausar" : "Ver"} mensaje de video${duracion ? `, dura ${duracion}` : ""}`}>
        <video
          ref={ref}
          // `#t`: Safari deja el cuadro en negro si no se le pide un instante.
          src={`${attachmentHref(url)}#t=0.1`}
          preload="metadata"
          playsInline
          onPlay={() => setAndando(true)}
          onPause={() => setAndando(false)}
          onEnded={(e) => {
            setAndando(false);
            e.currentTarget.currentTime = 0;
          }}
          onError={() => setFalla(true)}
        />
        {andando ? null : (
          <span className={m.play} aria-hidden="true">
            <ChatIcon name="play" size={22} />
          </span>
        )}
      </button>
      {falla ? (
        <p className={m.falla}>
          Este navegador no pudo reproducirlo. <a href={attachmentHref(url)} download>Descargar el video</a>
        </p>
      ) : duracion ? (
        <span className={m.duracion}>
          <ChatIcon name="camera" size={13} />
          {duracion}
        </span>
      ) : null}
    </>
  );
}

/** Espera a que la vista previa pinte unos cuadros. A los 5 s sigue de todos modos: al terminar se revisa la imagen. */
function conImagen(v: HTMLVideoElement | null): Promise<void> {
  if (!v || typeof v.requestVideoFrameCallback !== "function") return Promise.resolve();
  return new Promise((listo) => {
    const tope = setTimeout(listo, 5000);
    let faltan = 8;
    const cuadro = () => {
      if (--faltan > 0) return void v.requestVideoFrameCallback(cuadro);
      clearTimeout(tope);
      listo();
    };
    v.requestVideoFrameCallback(cuadro);
  });
}

type Paso = "abriendo" | "listo" | "grabando" | "revisar" | "enviando" | "error";

/** Grabar hasta un minuto, verlo y mandarlo. La cámara se apaga al cerrar, pase lo que pase. */
export function GrabarVideo({ onEnviar, onCerrar }: { onEnviar: (video: Blob, duracionMs: number) => Promise<boolean>; onCerrar: () => void }) {
  const [paso, setPaso] = useState<Paso>("abriendo");
  const [error, setError] = useState("");
  const [seg, setSeg] = useState(0);
  const [video, setVideo] = useState<{ blob: Blob; ms: number; url: string } | null>(null);
  const vistaRef = useRef<HTMLVideoElement | null>(null);
  const flujo = useRef<MediaStream | null>(null);
  const grabadora = useRef<MediaRecorder | null>(null);
  const cajaRef = useRef<HTMLDivElement | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    cajaRef.current?.focus();
    void (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
          audio: true,
        });
        if (!vivo) return s.getTracks().forEach((t) => t.stop());
        flujo.current = s;
        if (vistaRef.current) vistaRef.current.srcObject = s;
        // Recién abierta, la cámara da sonido antes que imagen: grabar ahí deja un video en negro.
        await conImagen(vistaRef.current);
        if (vivo) setPaso("listo");
      } catch (e) {
        if (!vivo) return;
        const nombre = (e as DOMException)?.name;
        setError(
          nombre === "NotAllowedError"
            ? "Falta el permiso de cámara y micrófono. Actívalo en el candado de la barra de direcciones y vuelve a intentar."
            : nombre === "NotFoundError"
              ? "Esta computadora no tiene cámara o micrófono."
              : "No se pudo abrir la cámara. Revisa que otra aplicación no la esté usando.",
        );
        setPaso("error");
      }
    })();
    return () => {
      vivo = false;
      if (grabadora.current?.state === "recording") {
        grabadora.current.onstop = null;
        grabadora.current.stop();
      }
      flujo.current?.getTracks().forEach((t) => t.stop());
      flujo.current = null;
    };
  }, [intento]);

  const url = video?.url;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  useEffect(() => {
    if (paso !== "grabando") return;
    const inicio = performance.now();
    const t = setInterval(() => {
      const s = (performance.now() - inicio) / 1000;
      setSeg(Math.min(VIDEO_SEGUNDOS, s));
      if (s >= VIDEO_SEGUNDOS && grabadora.current?.state === "recording") grabadora.current.stop();
    }, 200);
    return () => clearInterval(t);
  }, [paso]);

  const grabar = () => {
    const tipo = formatoDeVideo();
    if (!flujo.current || !tipo) return;
    const partes: Blob[] = [];
    const g = new MediaRecorder(flujo.current, { mimeType: tipo, videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 64_000 });
    const inicio = performance.now();
    g.ondataavailable = (e) => void (e.data.size && partes.push(e.data));
    g.onstop = () => {
      const ms = Math.min(VIDEO_SEGUNDOS * 1000, performance.now() - inicio);
      const blob = new Blob(partes, { type: tipo.split(";")[0] });
      flujo.current?.getTracks().forEach((t) => t.stop());
      setVideo({ blob, ms, url: URL.createObjectURL(blob) });
      setPaso("revisar");
    };
    grabadora.current = g;
    g.start();
    setSeg(0);
    setPaso("grabando");
  };

  const repetir = () => {
    setVideo(null);
    setError("");
    setPaso("abriendo");
    setIntento((n) => n + 1);
  };
  const sinImagen = () => {
    setVideo(null);
    setError("La cámara no alcanzó a grabar la imagen. Vuelve a grabarlo.");
    setPaso("error");
  };
  const enviar = async () => {
    if (!video) return;
    setPaso("enviando");
    if (await onEnviar(video.blob, video.ms)) onCerrar();
    else {
      setError("No se pudo mandar. El video sigue aquí: vuelve a intentar.");
      setPaso("revisar");
    }
  };

  return (
    <div className={styles.modalBackdrop} role="presentation">
      <div
        ref={cajaRef}
        tabIndex={-1}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-grabar-video"
        onKeyDown={(e) => {
          if (e.key === "Escape" && paso !== "enviando") {
            e.stopPropagation();
            onCerrar();
          }
        }}
      >
        <h2 id="chat-grabar-video">Mensaje de video</h2>
        <div className={m.cuerpo}>
          {paso === "error" ? null : (
            <div className={m.vista}>
              {video ? <video src={video.url} controls playsInline onLoadedMetadata={(e) => e.currentTarget.videoWidth === 0 && sinImagen()} /> : <video ref={vistaRef} className={m.espejo} autoPlay muted playsInline />}
            </div>
          )}
          {paso === "abriendo" ? <p className={m.ayuda}>Abriendo la cámara…</p> : null}
          {paso === "grabando" || video ? <p className={m.tiempo}>{`${reloj(video ? video.ms / 1000 : seg)} de ${reloj(VIDEO_SEGUNDOS)}`}</p> : null}
          {paso === "listo" ? <p className={m.ayuda}>Hasta un minuto.</p> : null}
          {error ? <p className={m.ayuda} role="alert">{error}</p> : null}
        </div>
        <div className={m.acciones}>
          <button type="button" className={`${styles.btn} ${styles.btnOut}`} disabled={paso === "enviando"} onClick={onCerrar}>
            Cancelar
          </button>
          {paso === "error" ? <button type="button" className={`${styles.btn} ${styles.btnPri}`} onClick={repetir}>Volver a intentar</button> : null}
          {paso === "abriendo" || paso === "listo" ? (
            <button type="button" className={`${styles.btn} ${styles.btnPri}`} disabled={paso !== "listo"} onClick={grabar}>Grabar</button>
          ) : null}
          {paso === "grabando" ? <button type="button" className={`${styles.btn} ${styles.btnPri}`} onClick={() => grabadora.current?.stop()}>Terminar</button> : null}
          {video ? (
            <>
              <button type="button" className={`${styles.btn} ${styles.btnOut}`} disabled={paso === "enviando"} onClick={repetir}>Repetir</button>
              <button type="button" className={`${styles.btn} ${styles.btnPri}`} disabled={paso === "enviando"} onClick={() => void enviar()}>
                {paso === "enviando" ? "Enviando…" : "Enviar"}
              </button>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
