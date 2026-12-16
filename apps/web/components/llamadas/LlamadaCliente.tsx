"use client";

/**
 * «Llamar a NEXARA» desde el portal del cliente (16-12-2026). Contesta el asistente (el mismo orbe del chat):
 * escucha qué necesita, en voz o por escrito, y lo pasa al área; mientras le suena al equipo, el cliente ya está
 * dentro de la sala, y en cuanto alguien contesta empiezan a hablar. Si nadie puede contestar, se le dice que el
 * área ya quedó avisada para devolverle la llamada.
 *
 * La voz del asistente sale del propio navegador (síntesis del sistema) y lo que dice el cliente se pasa a texto
 * en nuestro servidor: nada pasa por servicios de voz de terceros.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Presencia from "@/components/asistente/Presencia";
import { ETIQUETA_CARRIL, cronometro, portalLlamadasApi, type Carril, type LlamadaCliente } from "@/lib/llamadas-api";
import { AudiosSala, Controles, IconoLlamada, Mosaico, useSalaVideo } from "./SalaVideo";
import s from "./llamadas.module.css";

const MAX_GRABACION_MS = 20_000;

function hablar(texto: string, alTerminar?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return alTerminar?.();
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "es-MX";
    const voz = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("es-mx")) ?? window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("es"));
    if (voz) u.voice = voz;
    u.rate = 1.02;
    u.onend = () => alTerminar?.();
    u.onerror = () => alTerminar?.();
    window.speechSynthesis.speak(u);
  } catch {
    alTerminar?.();
  }
}

/** El botón del portal. Quien lo use solo le pasa el token del portal. */
export function BotonLlamarNexara({ token, className }: { token: string; className?: string }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" className={className ?? `${s.boton} ${s.verde}`} onClick={() => setAbierta(true)} aria-label="Llamar a NEXARA">
        <IconoLlamada nombre="phone" talla={18} /> Llamar a NEXARA
      </button>
      {abierta ? <LlamadaCliente token={token} onCerrar={() => setAbierta(false)} /> : null}
    </>
  );
}

export default function LlamadaCliente({ token, onCerrar }: { token: string; onCerrar: () => void }) {
  const [llamada, setLlamada] = useState<LlamadaCliente | null>(null);
  const [dice, setDice] = useState<string>("");
  const [botones, setBotones] = useState(false);
  const [habla, setHabla] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [grabando, setGrabando] = useState(false);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());
  const grabadora = useRef<MediaRecorder | null>(null);
  const contestadaEn = useRef<string | null>(null);

  const recibir = useCallback((v: LlamadaCliente) => {
    setLlamada(v);
    if (v.respuesta) {
      setDice(v.respuesta);
      setHabla(true);
      hablar(v.respuesta, () => setHabla(false));
    }
    if (typeof v.botones === "boolean") setBotones(v.botones);
  }, []);

  useEffect(() => {
    let vivo = true;
    setPensando(true);
    portalLlamadasApi
      .iniciar(token)
      .then((v) => vivo && recibir(v))
      .catch((e) => vivo && setError(e instanceof Error ? e.message : "No se pudo llamar."))
      .finally(() => vivo && setPensando(false));
    return () => {
      vivo = false;
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, [token, recibir]);

  // Mientras suena o está en curso: revisa cada 2 s quién contestó y trae el pase.
  const id = llamada?.id;
  const estado = llamada?.estado;
  useEffect(() => {
    if (!id || (estado !== "SONANDO" && estado !== "EN_CURSO")) return;
    const i = window.setInterval(() => {
      void portalLlamadasApi
        .estado(token, id)
        .then((v) => setLlamada((prev) => ({ ...v, pase: v.pase ?? prev?.pase ?? null })))
        .catch(() => undefined);
      setAhora(Date.now());
    }, 2000);
    return () => window.clearInterval(i);
  }, [id, estado, token]);

  if (llamada?.estado === "EN_CURSO" && !contestadaEn.current) contestadaEn.current = new Date().toISOString();

  const enviarTexto = async (t: string) => {
    if (!llamada || !t.trim()) return;
    setPensando(true);
    setError(null);
    try {
      recibir(await portalLlamadasApi.turnoTexto(token, llamada.id, t.trim()));
      setTexto("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No le entendí, ¿me lo repite?");
    } finally {
      setPensando(false);
    }
  };

  const alternarGrabacion = async () => {
    if (!llamada) return;
    if (grabando) {
      grabadora.current?.stop();
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tipo = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
      const partes: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && partes.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setGrabando(false);
        const audio = new Blob(partes, { type: r.mimeType || "audio/webm" });
        if (audio.size < 800) return;
        setPensando(true);
        try {
          recibir(await portalLlamadasApi.turnoAudio(token, llamada.id, audio));
        } catch (e) {
          setError(e instanceof Error ? e.message : "No le escuché, ¿me lo repite?");
        } finally {
          setPensando(false);
        }
      };
      grabadora.current = r;
      r.start();
      setGrabando(true);
      window.setTimeout(() => r.state === "recording" && r.stop(), MAX_GRABACION_MS);
    } catch {
      setError("Permita el micrófono, o escriba lo que necesita.");
    }
  };

  const elegir = async (carril: Carril) => {
    if (!llamada) return;
    setPensando(true);
    try {
      recibir(await portalLlamadasApi.carril(token, llamada.id, carril));
      setBotones(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo.");
    } finally {
      setPensando(false);
    }
  };

  const colgar = () => {
    if (llamada && (llamada.estado === "RECEPCION" || llamada.estado === "SONANDO" || llamada.estado === "EN_CURSO")) {
      void portalLlamadasApi.colgar(token, llamada.id).catch(() => undefined);
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    onCerrar();
  };

  const conSala = llamada?.pase && (llamada.estado === "SONANDO" || llamada.estado === "EN_CURSO");
  const atiende = llamada?.atiende[0];
  const orbe = pensando ? "pensando" : habla ? "hablando" : grabando ? "atento" : "reposo";

  return (
    <div className={`${s.raiz} ${s.pantalla}`} style={{ gridTemplateColumns: "1fr" }} role="dialog" aria-modal="true" aria-label="Llamada con NEXARA">
      <section className={s.escena}>
        <header className={s.barra}>
          <div className={s.barraTexto}>
            <div className={s.etiqueta}>{llamada?.carril ? ETIQUETA_CARRIL[llamada.carril] : "NEXARA"}</div>
            <h2 className={`${s.titulo} ${s.barraNombre}`}>
              {llamada?.estado === "EN_CURSO" && atiende ? `${atiende.nombre}${atiende.puesto ? ` · ${atiende.puesto}` : ""}` : "Asistente NEXARA"}
            </h2>
          </div>
          <span className={s.reloj}>{llamada?.estado === "EN_CURSO" ? cronometro(contestadaEn.current, ahora) : llamada?.estado === "SONANDO" ? "Llamando…" : ""}</span>
        </header>

        {conSala && llamada?.pase ? (
          <EnSala pase={llamada.pase} video={llamada.video} enCurso={llamada.estado === "EN_CURSO"} area={llamada.area} onColgar={colgar} />
        ) : (
          <>
            <div style={{ display: "grid", placeItems: "center", alignContent: "center", gap: 22, padding: 22, textAlign: "center" }}>
              <Presencia talla={168} estado={orbe} />
              <p className={s.titulo} style={{ fontSize: 22, lineHeight: 1.35, maxWidth: 560, margin: 0 }} aria-live="polite">
                {llamada?.estado === "PERDIDA"
                  ? "Ahora nadie pudo contestar. Ya avisamos al área y le devolvemos la llamada en cuanto se libere alguien."
                  : llamada?.estado === "TERMINADA"
                    ? "La llamada terminó."
                    : dice || "Conectando…"}
              </p>
              {error ? <p className={s.error}>{error}</p> : null}
              {llamada?.estado === "RECEPCION" && botones ? (
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
                  <button type="button" className={s.boton} onClick={() => void elegir("SOPORTE")}>
                    Falla de un equipo
                  </button>
                  <button type="button" className={s.boton} onClick={() => void elegir("COMERCIAL")}>
                    Cotización o compra
                  </button>
                  <button type="button" className={s.boton} onClick={() => void elegir("DIRECCION")}>
                    Hablar con la gerencia
                  </button>
                </div>
              ) : null}
              {llamada?.estado === "RECEPCION" ? (
                <form
                  style={{ display: "flex", gap: 8, width: "min(520px, 100%)" }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void enviarTexto(texto);
                  }}
                >
                  <input className={s.buscar} placeholder="O escríbalo aquí" value={texto} maxLength={600} onChange={(e) => setTexto(e.target.value)} aria-label="Lo que necesita" />
                  <button type="submit" className={s.boton} disabled={pensando || !texto.trim()}>
                    Enviar
                  </button>
                </form>
              ) : null}
            </div>
            <div className={s.controles}>
              {llamada?.estado === "RECEPCION" ? (
                <div className={s.control}>
                  <button type="button" className={`${s.redondo} ${grabando ? s.verde : ""}`} style={{ width: 72, height: 72 }} aria-pressed={grabando} aria-label={grabando ? "Terminar de hablar" : "Hablar"} disabled={pensando} onClick={() => void alternarGrabacion()}>
                    <IconoLlamada nombre="mic" talla={28} />
                  </button>
                  <span>{grabando ? "Toque al terminar" : "Toque para hablar"}</span>
                </div>
              ) : null}
              <div className={s.control}>
                <button type="button" className={`${s.redondo} ${s.rojo}`} style={{ width: 72, height: 72 }} aria-label="Colgar" onClick={colgar}>
                  <IconoLlamada nombre="phoneDown" talla={28} />
                </button>
                <span>{llamada?.estado === "PERDIDA" || llamada?.estado === "TERMINADA" ? "Cerrar" : "Colgar"}</span>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function EnSala({ pase, video, enCurso, area, onColgar }: { pase: { url: string; token: string }; video: boolean; enCurso: boolean; area: string | null; onColgar: () => void }) {
  const sala = useSalaVideo(pase, { video, onDesconectada: undefined });
  return (
    <>
      <AudiosSala sala={sala} />
      {enCurso ? (
        <Mosaico sala={sala} />
      ) : (
        <div style={{ display: "grid", placeItems: "center", alignContent: "center", gap: 22, padding: 22, textAlign: "center" }}>
          <Presencia talla={168} estado="pensando" />
          <p className={s.titulo} style={{ fontSize: 22, margin: 0 }} aria-live="polite">
            Le estamos comunicando con {area ?? "el área"}…
          </p>
        </div>
      )}
      {sala.error ? <p className={s.error} style={{ textAlign: "center" }}>{sala.error}</p> : null}
      <Controles sala={sala} video={video} onColgar={onColgar} />
    </>
  );
}
