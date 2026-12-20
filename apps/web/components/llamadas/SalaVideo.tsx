"use client";

/**
 * La sala de audio y video de una llamada, sobre nuestro propio servidor (LiveKit). La usan el personal, el
 * portal del cliente y los invitados con link: cada uno trae su pase y su manera de colgar.
 *
 * `useSalaVideo` conecta, publica micrófono (y cámara si es videollamada), y entrega quién está, quién habla y
 * una mezcla del audio de todos para grabar la minuta (la mezcla la hace el navegador de quien graba).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Room, RoomEvent, Track, type Participant, type RemoteTrack, type LocalTrack } from "livekit-client";
import type { Pase } from "@/lib/llamadas-api";
import { iniciales } from "@/lib/llamadas-api";
import s from "./llamadas.module.css";

export type Cuadro = {
  identidad: string;
  nombre: string;
  foto: string | null;
  propio: boolean;
  habla: boolean;
  microfono: boolean;
  video: MediaStreamTrack | null;
  pista: Track | null;
  /** Voz de los demás (la propia no se reproduce). */
  voz: Track | null;
};

export type Sala = {
  conectada: boolean;
  error: string | null;
  cuadros: Cuadro[];
  microfono: boolean;
  camara: boolean;
  alternarMicrofono: () => void;
  alternarCamara: () => void;
  /** Audio de todos (el propio y el de los demás) para la grabación de la minuta. */
  mezcla: () => MediaStream | null;
  salir: () => void;
};

function metadatos(p: Participant): { foto?: string | null } {
  try {
    return p.metadata ? (JSON.parse(p.metadata) as { foto?: string | null }) : {};
  } catch {
    return {};
  }
}

export function useSalaVideo(pase: Pase | null, opciones: { video: boolean; onDesconectada?: () => void }): Sala {
  const [room] = useState(() => new Room({ adaptiveStream: true, dynacast: true }));
  const [version, setVersion] = useState(0);
  const [conectada, setConectada] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [microfono, setMicrofono] = useState(true);
  const [camara, setCamara] = useState(opciones.video);
  const mezclaRef = useRef<{ ctx: AudioContext; destino: MediaStreamAudioDestinationNode; fuentes: Map<string, MediaStreamAudioSourceNode> } | null>(null);
  const onDesconectada = useRef(opciones.onDesconectada);
  onDesconectada.current = opciones.onDesconectada;
  const conVideo = useRef(opciones.video);

  const tocar = useCallback(() => setVersion((v) => v + 1), []);

  /** Una pista de audio entra a la mezcla (si alguien ya está grabando). */
  const alMezclar = useCallback((sid: string, t: MediaStreamTrack) => {
    const m = mezclaRef.current;
    if (!m || m.fuentes.has(sid)) return;
    const fuente = m.ctx.createMediaStreamSource(new MediaStream([t]));
    fuente.connect(m.destino);
    m.fuentes.set(sid, fuente);
  }, []);

  useEffect(() => {
    if (!pase) return;
    let vivo = true;
    const eventos = [
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.ActiveSpeakersChanged,
      RoomEvent.ParticipantMetadataChanged,
    ];
    for (const e of eventos) room.on(e, tocar);
    const alSuscribir = (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio && track.sid) alMezclar(track.sid, track.mediaStreamTrack);
    };
    const alPublicarPropia = (pub: { track?: LocalTrack }) => {
      const t = pub.track;
      if (t && t.kind === Track.Kind.Audio && t.sid) alMezclar(t.sid, t.mediaStreamTrack);
    };
    const alDesconectar = () => {
      setConectada(false);
      onDesconectada.current?.();
    };
    room.on(RoomEvent.TrackSubscribed, alSuscribir);
    room.on(RoomEvent.LocalTrackPublished, alPublicarPropia);
    room.on(RoomEvent.Disconnected, alDesconectar);

    (async () => {
      try {
        await room.connect(pase.url, pase.token);
        if (!vivo) return;
        setConectada(true);
        await room.localParticipant.setMicrophoneEnabled(true).catch(() => {
          setError("No se pudo abrir el micrófono: revisa el permiso del navegador.");
          setMicrofono(false);
        });
        if (conVideo.current) {
          await room.localParticipant.setCameraEnabled(true).catch(() => setCamara(false));
        }
        tocar();
      } catch (e) {
        if (vivo) setError(e instanceof Error && /permission|denied/i.test(e.message) ? "Permite el micrófono para entrar." : "No se pudo conectar con la sala de video.");
      }
    })();

    return () => {
      vivo = false;
      for (const e of eventos) room.off(e, tocar);
      room.off(RoomEvent.TrackSubscribed, alSuscribir);
      room.off(RoomEvent.LocalTrackPublished, alPublicarPropia);
      room.off(RoomEvent.Disconnected, alDesconectar);
      void room.disconnect();
      const m = mezclaRef.current;
      mezclaRef.current = null;
      void m?.ctx.close().catch(() => undefined);
    };
    // El pase cambia cada 10 minutos al refrescarse; la conexión sigue, no se reconecta por eso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pase?.url, room]);

  const cuadros = useMemo<Cuadro[]>(() => {
    void version;
    const todos: Participant[] = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
    const hablando = new Set(room.activeSpeakers.map((p) => p.identity));
    return todos
      .filter((p) => p.identity)
      .map((p) => {
        const cam = p.getTrackPublication(Track.Source.Camera);
        const mic = p.getTrackPublication(Track.Source.Microphone);
        const pista = cam?.track && !cam.isMuted ? cam.track : null;
        return {
          identidad: p.identity,
          nombre: p.name || "Invitado",
          foto: metadatos(p).foto ?? null,
          propio: p === room.localParticipant,
          habla: hablando.has(p.identity),
          microfono: !!mic && !mic.isMuted,
          video: pista?.mediaStreamTrack ?? null,
          pista,
          voz: p !== room.localParticipant && mic?.track ? mic.track : null,
        };
      });
  }, [room, version]);

  const alternarMicrofono = useCallback(() => {
    const nuevo = !microfono;
    setMicrofono(nuevo);
    void room.localParticipant.setMicrophoneEnabled(nuevo).catch(() => setMicrofono(!nuevo));
  }, [microfono, room]);

  const alternarCamara = useCallback(() => {
    const nuevo = !camara;
    setCamara(nuevo);
    void room.localParticipant.setCameraEnabled(nuevo).catch(() => {
      setCamara(!nuevo);
      setError("No se pudo abrir la cámara.");
    });
  }, [camara, room]);

  const mezcla = useCallback(() => {
    if (typeof window === "undefined" || !("AudioContext" in window)) return null;
    if (!mezclaRef.current) {
      const ctx = new AudioContext();
      mezclaRef.current = { ctx, destino: ctx.createMediaStreamDestination(), fuentes: new Map() };
      const pistas: Array<[string, MediaStreamTrack]> = [];
      for (const pub of room.localParticipant.audioTrackPublications.values()) {
        if (pub.track?.sid) pistas.push([pub.track.sid, pub.track.mediaStreamTrack]);
      }
      for (const p of room.remoteParticipants.values()) {
        for (const pub of p.audioTrackPublications.values()) {
          if (pub.track?.sid) pistas.push([pub.track.sid, pub.track.mediaStreamTrack]);
        }
      }
      for (const [sid, t] of pistas) alMezclar(sid, t);
    }
    return mezclaRef.current.destino.stream;
  }, [alMezclar, room]);

  const salir = useCallback(() => void room.disconnect(), [room]);

  return { conectada, error, cuadros, microfono, camara, alternarMicrofono, alternarCamara, mezcla, salir };
}

/** El audio de los demás suena por aquí (el propio no, para no oírse). */
export function AudiosSala({ sala }: { sala: Sala }) {
  return (
    <div hidden>
      {sala.cuadros.map((c) => (c.voz ? <AudioDe key={c.identidad} pista={c.voz} /> : null))}
    </div>
  );
}

function AudioDe({ pista }: { pista: Track }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    pista.attach(el);
    return () => {
      pista.detach(el);
    };
  }, [pista]);
  return <audio ref={ref} autoPlay />;
}

function VideoDe({ pista, propio }: { pista: Track; propio: boolean }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    pista.attach(el);
    return () => {
      pista.detach(el);
    };
  }, [pista]);
  return <video ref={ref} autoPlay playsInline muted={propio} />;
}

/** Retrato real en círculo sobre fondo claro; sin foto, iniciales sobre fondo neutro (estilo de la plataforma). */
export function Avatar({ nombre, foto, talla = 84 }: { nombre: string; foto: string | null; talla?: number }) {
  const [rota, setRota] = useState<string | null>(null);
  const conFoto = Boolean(foto) && rota !== foto;
  return (
    <span className={s.avatar} data-foto={conFoto} style={{ ["--t" as string]: `${talla}px` }} aria-hidden="true">
      {conFoto ? <img src={foto as string} alt="" onError={() => setRota(foto)} /> : iniciales(nombre)}
    </span>
  );
}

export type Presente = { identidad: string; nombre: string; foto: string | null; propio: boolean };

/**
 * Los cuadros de la sala. Mientras el audio conecta (o si el servidor de video no responde) la sala aún no tiene a
 * nadie: entonces se pintan quienes el servidor dice que están dentro, con sus iniciales, para que la pantalla no
 * quede vacía. `detalle` pone junto al nombre el puesto o la empresa de cada quien.
 */
export function Mosaico({
  sala,
  presentes = [],
  detalle,
}: {
  sala: Sala;
  presentes?: Presente[];
  detalle?: (c: Cuadro) => string | null;
}) {
  const cuadros: Cuadro[] = sala.cuadros.length
    ? sala.cuadros
    : presentes.map((p) => ({ ...p, habla: false, microfono: true, video: null, pista: null, voz: null }));
  return (
    <div className={s.mosaico} data-n={Math.min(cuadros.length, 9)}>
      {cuadros.map((c) => {
        const extra = c.propio ? (c.pista ? null : "cámara apagada") : detalle?.(c) ?? null;
        return (
          <div key={c.identidad} className={s.cuadro} data-habla={c.habla} data-propio={c.propio}>
            {c.pista ? <VideoDe pista={c.pista} propio={c.propio} /> : <Avatar nombre={c.nombre} foto={c.foto} />}
            <div className={s.cuadroNombre}>
              {c.microfono ? (
                <span className={s.barras} data-habla={c.habla} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <span className={s.micApagado} aria-label="Micrófono apagado">
                  <IconoLlamada nombre="micOff" talla={12} />
                </span>
              )}
              <b>{c.propio ? "Tú" : c.nombre}</b>
              {extra ? <span className={s.cuadroDetalle}>{extra}</span> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const ICONOS = {
  phone:
    '<path d="M5 4h3.5l1.7 4.3-2.2 1.4a11 11 0 0 0 6.3 6.3l1.4-2.2L20 15.5V19a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
  phoneDown:
    '<path d="M3.5 14.5c4.7-4.2 12.3-4.2 17 0l-1.6 2.6-3.6-1.1-.4-2.6a10 10 0 0 0-5.8 0l-.4 2.6-3.6 1.1z"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="m16 10.5 5-3v9l-5-3z"/>',
  videoOff: '<path d="M16 10.5 21 7.5v9l-5-3M3 6h9.5a2.5 2.5 0 0 1 2.5 2.5V15M14.5 18H5.5A2.5 2.5 0 0 1 3 15.5v-8"/><path d="m3 3 18 18"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  micOff: '<path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.6 2.5M5 11a7 7 0 0 0 11.4 5.4M19 11a7 7 0 0 1-.7 3M12 18v3"/><path d="m3 3 18 18"/>',
  userPlus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M18 8v6M15 11h6"/>',
  pasar: '<path d="M4 12h13M13 7l5 5-5 5"/><path d="M20 5v14"/>',
  minimizar: '<path d="M6 9l6 6 6-6"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  grabar: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  buscar: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  candado: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
} as const;

export type NombreIcono = keyof typeof ICONOS;

export function IconoLlamada({ nombre, talla = 22 }: { nombre: NombreIcono; talla?: number }) {
  return (
    <svg
      width={talla}
      height={talla}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONOS[nombre] }}
    />
  );
}

export function Controles({
  sala,
  video,
  onColgar,
  extra,
}: {
  sala: Sala;
  video: boolean;
  onColgar: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className={s.controles}>
      <div className={s.control}>
        <button type="button" className={s.redondo} aria-pressed={!sala.microfono} aria-label={sala.microfono ? "Silenciar micrófono" : "Activar micrófono"} onClick={sala.alternarMicrofono}>
          <IconoLlamada nombre={sala.microfono ? "mic" : "micOff"} talla={20} />
        </button>
        <span>{sala.microfono ? "Silenciar" : "Activar"}</span>
      </div>
      <div className={s.control}>
        <button type="button" className={s.redondo} aria-pressed={sala.camara} aria-label={sala.camara ? "Apagar cámara" : "Encender cámara"} onClick={sala.alternarCamara}>
          <IconoLlamada nombre={sala.camara ? "video" : "videoOff"} talla={20} />
        </button>
        <span>{video || sala.camara ? "Cámara" : "Video"}</span>
      </div>
      {extra}
      <span className={s.separador} aria-hidden="true" />
      <div className={s.control}>
        <button type="button" className={`${s.redondo} ${s.rojo}`} aria-label="Colgar" onClick={onColgar}>
          <IconoLlamada nombre="phoneDown" talla={20} />
        </button>
        <span>Colgar</span>
      </div>
    </div>
  );
}

