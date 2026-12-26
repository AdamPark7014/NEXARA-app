"use client";

/**
 * Llamadas del personal, en todo `/erp` (vive en el layout, como la grabación de reuniones): suena aquí en
 * cualquier pantalla, se contesta, y la llamada sigue aunque cambies de módulo; se puede minimizar a una píldora.
 *
 * - Suena: tarjeta arriba a la derecha con quién llama y por qué («Te la pasa Carolina: falla de NVR…»).
 * - En llamada: mosaico de video, quién está, «Agregar persona», «Pasar llamada» (presentar primero o directo),
 *   sala de espera de invitados, lo que el cliente le dijo a la IA y las notas en vivo de la minuta.
 * - Minuta: graba el primero del equipo que está dentro (el navegador mezcla el audio de todos) y, al colgar,
 *   el servidor escribe la minuta en la reunión de la llamada. Se avisa a todos que se graba.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import { useUser } from "@/components/UserContext";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { getSocketBaseUrl } from "@/lib/api-base";
import { createRealtimeSocket } from "@/lib/realtime-socket";
import {
  ETIQUETA_CARRIL,
  cronometro,
  llamadasApi,
  notasEnVivo,
  type ColegaLlamada,
  type ClienteInvitable,
  type Entrante,
  type EstadoModulo,
  type Llamada,
  avisoDeInvitacion,
  comoLlegaInvitacion,
} from "@/lib/llamadas-api";
import { AudiosSala, Avatar, Controles, IconoLlamada, Mosaico, useSalaVideo, type Sala } from "./SalaVideo";
import s from "./llamadas.module.css";
import Presencia from "@/components/asistente/Presencia";

type Ctx = {
  modulo: EstadoModulo | null;
  /** Llamar a una o varias personas del equipo. */
  llamar: (userIds: number[], video: boolean) => Promise<void>;
  /** Entrar a la videollamada de una reunión. */
  entrarReunion: (meetingId: number) => Promise<void>;
  enLlamada: boolean;
};

const LlamadasCtx = createContext<Ctx | null>(null);

/** Fuera del layout de `/erp` (o con el módulo apagado) los botones de llamar no aparecen. */
export function useLlamadas(): Ctx | null {
  return useContext(LlamadasCtx);
}

export default function LlamadasProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const token = user?.token ?? "";
  const yoId = Number(user?.id ?? 0);
  const [modulo, setModulo] = useState<EstadoModulo | null>(null);
  const [entrantes, setEntrantes] = useState<Entrante[]>([]);
  const [llamada, setLlamada] = useState<Llamada | null>(null);
  const [minimizada, setMinimizada] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const llamadaRef = useRef<Llamada | null>(null);
  llamadaRef.current = llamada;

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    llamadasApi
      .estado(token)
      .then((m) => vivo && setModulo(m))
      .catch(() => vivo && setModulo(null));
    return () => {
      vivo = false;
    };
  }, [token]);

  /** Vuelve a leer la llamada en curso (después de un cambio que avisó el servidor). */
  const refrescar = useCallback(
    async (id: number) => {
      if (!token) return;
      const activas = await llamadasApi.activas(token).catch(() => null);
      if (!activas) return;
      const esta = activas.find((a) => a.id === id);
      setLlamada((prev) => {
        if (!prev || prev.id !== id) return prev;
        if (!esta || esta.yo?.estado !== "DENTRO") return null;
        return { ...esta, pase: esta.pase ?? prev.pase };
      });
    },
    [token],
  );

  // Socket propio de llamadas: suena en cualquier pantalla de /erp.
  useEffect(() => {
    if (!token || !modulo?.activo) return;
    const socket = createRealtimeSocket(getSocketBaseUrl(), { transports: ["polling", "websocket"], auth: { token } });
    socket.on("llamada:entrante", (e: Entrante) => {
      setEntrantes((xs) => (xs.some((x) => x.id === e.id) ? xs : [...xs, e]));
      avisarNavegador(e);
    });
    socket.on("llamada:cancelada", (p: { id: number }) => setEntrantes((xs) => xs.filter((x) => x.id !== p.id)));
    socket.on("llamada:cambio", (p: { id: number }) => {
      if (llamadaRef.current?.id === p.id) void refrescar(p.id);
    });
    socket.on("llamada:espera", (p: { id: number }) => {
      if (llamadaRef.current?.id === p.id) void refrescar(p.id);
    });
    socket.on("llamada:terminada", (p: { id: number }) => {
      setEntrantes((xs) => xs.filter((x) => x.id !== p.id));
      if (llamadaRef.current?.id === p.id) setLlamada(null);
    });
    socket.on("llamada:salir", (p: { id: number }) => {
      if (llamadaRef.current?.id === p.id) setLlamada(null);
    });
    // Al recargar: lo que me está sonando o la llamada en la que sigo.
    void llamadasApi.activas(token).then((xs) => {
      const sonando = xs.filter((x) => x.yo?.estado === "SONANDO");
      setEntrantes((prev) => [
        ...prev,
        ...sonando
          .filter((x) => !prev.some((p) => p.id === x.id))
          .map((x) => ({
            id: x.id,
            origen: x.origen,
            carril: x.carril,
            video: x.video,
            de: x.cliente ?? x.participantes.find((p) => p.rol === "ANFITRION")?.nombre ?? "Llamada",
            nota: x.yo?.nota ?? x.motivo,
            ticketFolio: x.ticketFolio,
            meetingId: x.meetingId,
          })),
      ]);
    }).catch(() => undefined);
    return () => {
      socket.disconnect();
    };
  }, [token, modulo?.activo, refrescar]);

  useTimbre(entrantes.length > 0 && !llamada);

  const abrir = useCallback(
    async (v: Llamada) => {
      const pase = v.pase ?? (await llamadasApi.pase(token, v.id).catch(() => null));
      if (!pase) {
        setError("El servidor de video aún no está listo. Avísale a dirección.");
        return;
      }
      setLlamada({ ...v, pase });
      setMinimizada(false);
    },
    [token],
  );

  const llamar = useCallback(
    async (userIds: number[], video: boolean) => {
      setError(null);
      try {
        await abrir(await llamadasApi.llamar(token, userIds, video));
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo llamar.");
      }
    },
    [abrir, token],
  );

  const entrarReunion = useCallback(
    async (meetingId: number) => {
      setError(null);
      try {
        await abrir(await llamadasApi.entrarReunion(token, meetingId));
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo entrar.");
      }
    },
    [abrir, token],
  );

  const contestar = async (e: Entrante) => {
    setEntrantes((xs) => xs.filter((x) => x.id !== e.id));
    try {
      await abrir(await llamadasApi.contestar(token, e.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "La llamada ya no está.");
    }
  };

  const rechazar = (e: Entrante) => {
    setEntrantes((xs) => xs.filter((x) => x.id !== e.id));
    void llamadasApi.rechazar(token, e.id).catch(() => undefined);
  };

  const colgar = useCallback(() => {
    const l = llamadaRef.current;
    setLlamada(null);
    if (l) void llamadasApi.colgar(token, l.id).catch(() => undefined);
  }, [token]);

  const ctx = useMemo<Ctx>(
    () => ({ modulo, llamar, entrarReunion, enLlamada: !!llamada }),
    [modulo, llamar, entrarReunion, llamada],
  );

  const primera = llamada ? null : entrantes[0] ?? null;

  return (
    <LlamadasCtx.Provider value={ctx}>
      {children}
      {primera ? <TarjetaEntrante e={primera} onContestar={() => void contestar(primera)} onRechazar={() => rechazar(primera)} /> : null}
      {llamada?.pase ? (
        <PantallaLlamada
          key={llamada.id}
          token={token}
          yoId={yoId}
          llamada={llamada}
          minuta={!!modulo?.minuta}
          minimizada={minimizada}
          onMinimizar={setMinimizada}
          onColgar={colgar}
          onCambio={(v) => setLlamada((prev) => (prev ? { ...v, pase: v.pase ?? prev.pase } : prev))}
        />
      ) : null}
      {error ? (
        <div className={`${s.raiz} ${s.entrante}`} role="alert">
          <p className={s.error}>{error}</p>
          <button type="button" className={s.boton} onClick={() => setError(null)}>
            Entendido
          </button>
        </div>
      ) : null}
    </LlamadasCtx.Provider>
  );
}

function avisarNavegador(e: Entrante) {
  if (typeof document === "undefined" || !document.hidden || typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  try {
    const n = new Notification(e.origen === "REUNION" ? `Empieza: ${e.nota ?? "reunión"}` : `Llamada de ${e.de}`, {
      body: e.nota ?? "Toca para contestar",
      tag: `llamada-${e.id}`,
      requireInteraction: true,
    });
    n.onclick = () => window.focus();
  } catch {
    /* algunos navegadores solo permiten avisos desde el service worker */
  }
}

/** Un timbre suave (dos tonos cada 2.4 s) mientras algo suena. Sin archivos de audio. */
function useTimbre(sonando: boolean) {
  useEffect(() => {
    if (!sonando || typeof window === "undefined" || !("AudioContext" in window)) return;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    const tono = (frec: number, cuando: number) => {
      if (!ctx) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = frec;
      g.gain.setValueAtTime(0, cuando);
      g.gain.linearRampToValueAtTime(0.12, cuando + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, cuando + 0.45);
      o.connect(g).connect(ctx.destination);
      o.start(cuando);
      o.stop(cuando + 0.5);
    };
    const sonar = () => {
      if (!ctx) return;
      const t = ctx.currentTime + 0.02;
      tono(880, t);
      tono(1320, t + 0.18);
    };
    sonar();
    const i = window.setInterval(sonar, 2400);
    return () => {
      window.clearInterval(i);
      void ctx?.close().catch(() => undefined);
    };
  }, [sonando]);
}

function TarjetaEntrante({ e, onContestar, onRechazar }: { e: Entrante; onContestar: () => void; onRechazar: () => void }) {
  const tipo = e.origen === "REUNION" ? "Videollamada de reunión" : e.origen === "CLIENTE" ? `Cliente · ${e.carril ? ETIQUETA_CARRIL[e.carril] : "NEXARA"}` : e.video ? "Videollamada" : "Llamada";
  return (
    <div className={`${s.raiz} ${s.entrante}`} role="alertdialog" aria-label={`${tipo} de ${e.de}`}>
      <div className={s.entranteFila}>
        <span className={s.pulso}>
          <Avatar nombre={e.de} foto={null} talla={52} />
        </span>
        <div className={s.entranteTexto}>
          <div className={s.etiqueta}>{tipo}</div>
          <p className={`${s.titulo} ${s.entranteNombre}`}>{e.origen === "REUNION" ? e.nota ?? "Reunión" : e.de}</p>
          {e.nota && e.origen !== "REUNION" ? <p className={s.entranteNota}>{e.nota}</p> : null}
          {e.ticketFolio ? (
            <span>
              <span className={`${s.pildora} ${s.pCyan}`}>{e.ticketFolio}</span>
            </span>
          ) : null}
        </div>
      </div>
      <div className={s.entranteAcciones}>
        <button type="button" className={`${s.boton} ${s.rojo}`} onClick={onRechazar}>
          <IconoLlamada nombre="phoneDown" talla={18} /> {e.origen === "REUNION" ? "Ahora no" : "Rechazar"}
        </button>
        <button type="button" className={`${s.boton} ${s.verde}`} onClick={onContestar}>
          <IconoLlamada nombre={e.video ? "video" : "phone"} talla={18} /> {e.origen === "REUNION" ? "Entrar" : "Contestar"}
        </button>
      </div>
    </div>
  );
}

function PantallaLlamada({
  token,
  yoId,
  llamada,
  minuta,
  minimizada,
  onMinimizar,
  onColgar,
  onCambio,
}: {
  token: string;
  yoId: number;
  llamada: Llamada;
  minuta: boolean;
  minimizada: boolean;
  onMinimizar: (v: boolean) => void;
  onColgar: () => void;
  onCambio: (v: Llamada) => void;
}) {
  const sala = useSalaVideo(llamada.pase, { video: llamada.video, onDesconectada: undefined });
  const [ahora, setAhora] = useState(() => Date.now());
  const [elegir, setElegir] = useState<"sumar" | "pasar" | null>(null);
  const [ladoAbierto, setLadoAbierto] = useState(false);
  useEffect(() => {
    const i = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(i);
  }, []);
  // A pantalla completa, la página de atrás no se desplaza ni deja ver su barra de desplazamiento.
  useEffect(() => {
    if (minimizada) return;
    const raiz = document.documentElement;
    const antes = raiz.style.overflow;
    raiz.style.overflow = "hidden";
    return () => {
      raiz.style.overflow = antes;
    };
  }, [minimizada]);

  const dentro = llamada.participantes.filter((p) => p.estado === "DENTRO");
  const personal = dentro.filter((p) => p.userId != null);
  // Graba el primero del equipo que entró: todos calculan lo mismo, así no se graba dos veces.
  const grabador = personal.length ? Math.min(...personal.map((p) => p.id)) : null;
  const yo = llamada.participantes.find((p) => p.userId === yoId && p.estado === "DENTRO");
  const meToca = minuta && llamada.estado === "EN_CURSO" && yo != null && yo.id === grabador;
  const grabando = useGrabadoraLlamada(token, llamada, sala, meToca);
  const notas = useNotasEnVivo(token, llamada.id, minuta && llamada.estado === "EN_CURSO");

  const otros = dentro.filter((p) => p.userId !== yoId);
  const titulo =
    llamada.origen === "CLIENTE"
      ? llamada.cliente ?? "Cliente"
      : llamada.origen === "REUNION"
        ? llamada.motivo ?? "Reunión"
        : otros.map((p) => p.nombre.split(" ")[0]).join(", ") || "Llamando…";
  const tipo =
    llamada.origen === "CLIENTE" && llamada.carril
      ? `Cliente · ${ETIQUETA_CARRIL[llamada.carril]}`
      : llamada.origen === "REUNION"
        ? "Reunión"
        : llamada.video
          ? "Videollamada"
          : "Llamada";
  const subtitulo = [llamada.ticketFolio, llamada.origen === "CLIENTE" ? llamada.motivo : null].filter(Boolean).join(" · ");
  const estadoTxt = llamada.estado === "SONANDO" ? "Sonando…" : cronometro(llamada.contestadaAt, ahora);
  const esperando = llamada.participantes.filter((p) => p.rol === "INVITADO" && p.estado === "ESPERANDO");
  const enLlamada = llamada.participantes.filter((p) => p.estado === "DENTRO" || p.estado === "SONANDO");
  const detallePorNombre = new Map(dentro.map((p) => [p.nombre, p.puesto ?? p.empresa ?? (p.rol === "CLIENTE" ? "cliente" : null)]));

  if (minimizada) {
    return (
      <div className={`${s.raiz} ${s.pildoraLlamada}`} role="region" aria-label="Llamada en curso">
        <AudiosSala sala={sala} />
        {grabando ? <span className={s.puntoVivo} aria-label="Grabando para la minuta" /> : null}
        <b className={s.titulo}>{titulo}</b>
        <span className={s.reloj}>{estadoTxt}</span>
        <button type="button" className={s.boton} onClick={() => onMinimizar(false)}>
          Volver
        </button>
        <button type="button" className={`${s.boton} ${s.rojo}`} onClick={onColgar} aria-label="Colgar">
          <IconoLlamada nombre="phoneDown" talla={18} />
        </button>
      </div>
    );
  }

  return (
    <div className={`${s.raiz} ${s.vista}`} role="dialog" aria-modal="true" aria-label={`Llamada con ${titulo}`}>
      <AudiosSala sala={sala} />
      <header className={s.cabecera}>
        <button type="button" className={s.volver} aria-label="Minimizar llamada" onClick={() => onMinimizar(true)}>
          <IconoLlamada nombre="minimizar" talla={18} />
          Minimizar
        </button>
        <div className={s.cabeceraTexto}>
          <div className={s.etiqueta}>{tipo}</div>
          <h2 className={`${s.titulo} ${s.cabeceraNombre}`}>
            {titulo}
            {subtitulo ? <span style={{ color: "var(--mu)", fontWeight: 400, letterSpacing: 0 }}> · {subtitulo}</span> : null}
          </h2>
        </div>
      </header>

      <div className={s.cuerpo}>
        <section className={s.escenario} aria-label={llamada.video ? "Videollamada" : "Llamada"}>
          <div className={s.escenarioBarra}>
            <span className={s.reloj} aria-live="off">
              {llamada.estado === "EN_CURSO" ? <span className={s.puntoVivo} /> : null}
              {estadoTxt}
            </span>
            <span className={s.escenarioTitulo}>
              {llamada.estado === "SONANDO" ? "Esperando a que contesten" : dentro.length <= 1 ? "Solo tú por ahora" : `${dentro.length} en la llamada`}
            </span>
            {minuta && llamada.estado === "EN_CURSO" ? (
              <span className={s.grabando}>
                <Presencia talla={22} estado={grabando ? "atento" : "reposo"} />
                {grabando ? "NEXARA toma la minuta" : "Con minuta"}
              </span>
            ) : null}
          </div>
          {sala.error ? <p className={s.avisoSuave}>{sala.error}</p> : null}
          <Mosaico
            sala={sala}
            presentes={dentro.map((p) => ({ identidad: `p${p.id}`, nombre: p.nombre, foto: p.foto ?? null, propio: p.userId === yoId }))}
            detalle={(c) => detallePorNombre.get(c.nombre) ?? null}
          />
          <Controles
            sala={sala}
            video={llamada.video}
            onColgar={onColgar}
            extra={
              <>
                <div className={s.control}>
                  <button type="button" className={s.redondo} aria-label="Agregar persona" onClick={() => setElegir("sumar")}>
                    <IconoLlamada nombre="userPlus" talla={20} />
                  </button>
                  <span>Agregar</span>
                </div>
                {llamada.origen !== "REUNION" ? (
                  <div className={s.control}>
                    <button type="button" className={s.redondo} aria-label="Pasar llamada" onClick={() => setElegir("pasar")}>
                      <IconoLlamada nombre="pasar" talla={20} />
                    </button>
                    <span>Pasar</span>
                  </div>
                ) : null}
                <div className={`${s.control} ${s.soloAngosto}`}>
                  <button type="button" className={s.redondo} aria-label="Ver quién está" aria-pressed={ladoAbierto} onClick={() => setLadoAbierto((v) => !v)}>
                    <IconoLlamada nombre="panel" talla={20} />
                  </button>
                  <span>Detalles</span>
                </div>
              </>
            }
          />
        </section>

        {ladoAbierto ? <button type="button" className={s.veloLado} aria-label="Cerrar detalles" onClick={() => setLadoAbierto(false)} /> : null}
        <aside className={s.tarjetaLado} data-abierto={ladoAbierto} aria-label="Detalles de la llamada">
          <div className={`${s.ladoCabeza} ${s.soloAngosto}`}>
            <span className={`${s.titulo}`} style={{ fontSize: 16 }}>
              Detalles
            </span>
            <button type="button" className={s.boton} onClick={() => setLadoAbierto(false)}>
              Listo
            </button>
          </div>
          {esperando.length ? (
            <div className={s.bloque}>
              {esperando.map((p) => (
                <div key={p.id} style={{ display: "grid", gap: 8 }}>
                  <div className={s.espera}>
                    <Avatar nombre={p.nombre} foto={null} talla={34} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ fontWeight: 600 }}>{p.nombre}</b> <span>{p.empresa ? `de ${p.empresa} ` : ""}pide entrar con el enlace de invitados</span>
                    </div>
                  </div>
                  <div className={s.dosBotones}>
                    <button type="button" className={s.boton} onClick={() => void llamadasApi.admitir(token, llamada.id, p.id, false).then(onCambio)}>
                      Rechazar
                    </button>
                    <button type="button" className={`${s.boton} ${s.principal}`} onClick={() => void llamadasApi.admitir(token, llamada.id, p.id, true).then(onCambio)}>
                      Admitir
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          {llamada.origen === "CLIENTE" && llamada.recepcion.length ? (
            <div className={s.bloque}>
              <div className={s.bloqueTitulo}>
                <Presencia talla={22} quieta />
                <span className={s.etiqueta}>Lo que dijo a la IA</span>
              </div>
              {llamada.recepcion.slice(-6).map((t, i) => (
                <p key={i} className={s.dicho}>
                  <b>{t.rol === "cliente" ? "Cliente" : "IA"}</b>
                  {t.texto}
                </p>
              ))}
            </div>
          ) : null}
          <div className={s.bloque}>
            <div className={s.bloqueTitulo}>
              <span className={s.etiqueta}>En la llamada</span>
              <span>{enLlamada.length}</span>
            </div>
            {enLlamada.map((p) => (
              <div key={p.id} className={s.persona}>
                <Avatar nombre={p.nombre} foto={p.foto} talla={34} />
                <div>
                  <b>{p.userId === yoId ? `${p.nombre} (tú)` : p.nombre}</b>
                  <small>{p.puesto ?? p.empresa ?? (p.rol === "CLIENTE" ? "Cliente" : "")}</small>
                </div>
                <span className={`${s.pildora} ${p.estado === "DENTRO" ? s.pVerde : s.pAmbar}`}>{p.estado === "DENTRO" ? "Dentro" : "Sonando"}</span>
              </div>
            ))}
          </div>
          {minuta ? (
            <div className={s.bloque}>
              <div className={s.bloqueTitulo}>
                <Presencia talla={22} estado={notas.length ? "atento" : "reposo"} />
                <span className={s.etiqueta}>Notas en vivo</span>
                <span>cada 30 s</span>
              </div>
              {notas.length ? (
                notas.map((n, i) => (
                  <p key={i} className={s.dicho}>
                    {n}
                  </p>
                ))
              ) : (
                <p className={s.aviso}>Las notas aparecen aquí mientras hablan. La minuta sale al colgar.</p>
              )}
            </div>
          ) : null}
          <p className={s.pie}>
            <IconoLlamada nombre="candado" talla={15} />
            {minuta
              ? "Esta llamada se graba para su minuta. La ven quienes estuvieron, sus jefes y dirección."
              : "Esta llamada no se graba."}
          </p>
        </aside>
      </div>

      {elegir ? (
        <ElegirPersona
          token={token}
          modo={elegir}
          excluir={new Set(enLlamada.map((p) => p.userId ?? 0))}
          onCancelar={() => setElegir(null)}
          onInvitarCliente={
            // Al cliente se le invita con su cuenta principal; solo con la llamada ya contestada (tiene su reunión).
            elegir === "sumar" && llamada.estado === "EN_CURSO"
              ? async (clienteId) => avisoDeInvitacion(await llamadasApi.invitarClienteALlamada(token, llamada.id, clienteId))
              : undefined
          }
          onElegir={async (userId, modo, nota) => {
            const v = elegir === "sumar" ? await llamadasApi.sumar(token, llamada.id, userId) : await llamadasApi.pasar(token, llamada.id, userId, modo, nota);
            onCambio(v);
            setElegir(null);
          }}
        />
      ) : null}
    </div>
  );
}

const ORDEN_AREA: Record<string, number> = { SOPORTE: 0, COMERCIAL: 1, DIRECCION: 2 };

function ElegirPersona({
  token,
  modo,
  excluir,
  onCancelar,
  onElegir,
  onInvitarCliente,
}: {
  token: string;
  modo: "sumar" | "pasar";
  excluir: Set<number>;
  onCancelar: () => void;
  onElegir: (userId: number, modo: "presentar" | "directo", nota?: string) => Promise<void>;
  /** «Clientes» en «Agregar»: solo los que quien llama puede invitar (Adam, 18-12-2026). Devuelve el aviso. */
  onInvitarCliente?: (clienteId: number) => Promise<string>;
}) {
  const conClientes = !!onInvitarCliente;
  const deEquipo = useListaDeApoyo<ColegaLlamada>(token, () => llamadasApi.equipo(token), "las personas");
  const deClientes = useListaDeApoyo<ClienteInvitable>(conClientes ? token : null, () => llamadasApi.clientesInvitables(token), "los clientes");
  const equipo = deEquipo.estado === "lista" ? deEquipo.lista : null;
  const clientes = deClientes.lista;
  const [q, setQ] = useState("");
  const [elegido, setElegido] = useState<ColegaLlamada | null>(null);
  const [cliente, setCliente] = useState<ClienteInvitable | null>(null);
  const [invitado, setInvitado] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => ev.key === "Escape" && onCancelar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCancelar]);

  const sinAcentos = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const filtro = sinAcentos(q.trim());
  const lista = (equipo ?? [])
    .filter((c) => !excluir.has(c.id))
    .filter((c) => !filtro || sinAcentos(`${c.nombre} ${c.puesto ?? ""} ${c.areaNombre ?? ""}`).includes(filtro));
  // Primero las áreas de llamadas (Soporte, Clientes y cotizaciones, Dirección); luego el resto del equipo.
  const grupos: Array<{ nombre: string; gente: ColegaLlamada[] }> = [];
  for (const c of [...lista].sort((a, b) => (ORDEN_AREA[a.area ?? ""] ?? 9) - (ORDEN_AREA[b.area ?? ""] ?? 9))) {
    const nombre = c.areaNombre ?? "Todo el equipo";
    const g = grupos.find((x) => x.nombre === nombre);
    if (g) g.gente.push(c);
    else grupos.push({ nombre, gente: [c] });
  }

  const clientesVisibles = conClientes
    ? clientes.filter((c) => !filtro || sinAcentos(`${c.nombre} ${c.contacto ?? ""} cliente`).includes(filtro))
    : [];

  const invitar = async () => {
    if (!cliente || !onInvitarCliente) return;
    setEnviando(true);
    setError(null);
    try {
      setInvitado(await onInvitarCliente(cliente.clienteId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo invitar.");
    } finally {
      setEnviando(false);
    }
  };

  const enviar = async (m: "presentar" | "directo") => {
    if (!elegido) return;
    setEnviando(true);
    setError(null);
    try {
      await onElegir(elegido.id, m, nota.trim() || undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo.");
    } finally {
      setEnviando(false);
    }
  };

  const pila = elegido?.nombre.split(" ")[0] ?? "";
  return (
    <div className={`${s.raiz} ${s.velo}`} onClick={(ev) => ev.target === ev.currentTarget && onCancelar()}>
      <div className={s.dialogo} role="dialog" aria-modal="true" aria-label={modo === "sumar" ? "Agregar a la llamada" : "Pasar la llamada"}>
        <div className={s.dialogoTitulo}>
          <h2 className={s.titulo}>{modo === "sumar" ? "Agregar a la llamada" : "Pasar llamada a…"}</h2>
          <button type="button" className={s.tecla} onClick={onCancelar} aria-label="Cerrar">
            Esc
          </button>
        </div>
        <div className={s.buscarCaja}>
          <IconoLlamada nombre="buscar" talla={17} />
          <input
            className={s.buscar}
            placeholder={conClientes ? "Buscar persona, área o cliente" : "Buscar persona o área"}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
            aria-label={conClientes ? "Buscar persona, área o cliente" : "Buscar persona o área"}
          />
        </div>
        <div className={s.lista} role="listbox" aria-label="Personas">
          <AvisoDeApoyo de={[deEquipo, deClientes]} />
          {deEquipo.estado === "cargando" ? <p className={s.aviso}>Cargando…</p> : null}
          {equipo && !lista.length && !clientesVisibles.length ? (
            <p className={s.aviso}>{filtro ? "Nadie con ese nombre." : "Todo el equipo ya está en la llamada."}</p>
          ) : null}
          {grupos.map((g) => (
            <div key={g.nombre} role="group" aria-label={g.nombre}>
              <div className={`${s.etiqueta} ${s.grupo}`}>{g.nombre}</div>
              {g.gente.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="option"
                  aria-selected={elegido?.id === c.id}
                  className={s.opcion}
                  onClick={() => {
                    setElegido(c);
                    setCliente(null);
                  }}
                >
                  <span className={s.conPunto} data-ocupado={c.enLlamada}>
                    <Avatar nombre={c.nombre} foto={c.avatarUrl} talla={36} />
                  </span>
                  <div>
                    <b>{c.nombre}</b>
                    <small>
                      {[c.puesto, c.enLlamada ? "en otra llamada" : "libre"].filter(Boolean).join(" · ")}
                    </small>
                  </div>
                  {elegido?.id === c.id ? <span className={`${s.pildora} ${s.pVerde}`}>Elegido</span> : null}
                </button>
              ))}
            </div>
          ))}
          {clientesVisibles.length ? (
            <div role="group" aria-label="Clientes">
              <div className={`${s.etiqueta} ${s.grupo}`}>Clientes · cuenta principal</div>
              {clientesVisibles.map((c) => (
                <button
                  key={`cliente-${c.clienteId}`}
                  type="button"
                  role="option"
                  aria-selected={cliente?.clienteId === c.clienteId}
                  className={s.opcion}
                  onClick={() => {
                    setCliente(c);
                    setElegido(null);
                    setInvitado(null);
                  }}
                >
                  <Avatar nombre={c.nombre} foto={null} talla={36} />
                  <div>
                    <b>{c.nombre}</b>
                    <small>{[c.contacto, comoLlegaInvitacion(c)].filter(Boolean).join(" · ")}</small>
                  </div>
                  {cliente?.clienteId === c.clienteId ? <span className={`${s.pildora} ${s.pVerde}`}>Elegido</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {modo === "pasar" ? (
          <>
            <input className={s.buscar} placeholder="Nota para quien recibe (opcional)" value={nota} maxLength={160} onChange={(e) => setNota(e.target.value)} aria-label="Nota para quien recibe" />
            <div className={s.acciones2}>
              <button type="button" className={`${s.boton} ${s.principal}`} disabled={!elegido || enviando} onClick={() => void enviar("presentar")}>
                Presentar primero
              </button>
              <button type="button" className={s.boton} disabled={!elegido || enviando} onClick={() => void enviar("directo")}>
                Pasar directo
              </button>
            </div>
            <p className={s.aviso}>
              {elegido
                ? `«Presentar primero»: a ${pila} le suena con el resumen y tú sigues en la llamada hasta que te despidas. «Pasar directo»: sales en cuanto conteste.`
                : "Elige a quién. «Presentar primero» te deja hablar con esa persona antes de soltar la llamada; «Pasar directo» la manda de una vez."}
            </p>
          </>
        ) : cliente ? (
          invitado ? (
            <>
              <p className={s.aviso} role="status">
                {invitado} Entra en cuanto lo abra, sin sala de espera desde su portal.
              </p>
              <button type="button" className={`${s.boton} ${s.principal}`} style={{ minHeight: 48 }} onClick={onCancelar}>
                Listo
              </button>
            </>
          ) : (
            <button type="button" className={`${s.boton} ${s.principal}`} style={{ minHeight: 48 }} disabled={enviando} onClick={() => void invitar()}>
              {enviando ? "Invitando…" : `Invitar a ${cliente.nombre}`}
            </button>
          )
        ) : (
          <button type="button" className={`${s.boton} ${s.principal}`} style={{ minHeight: 48 }} disabled={!elegido || enviando} onClick={() => void enviar("presentar")}>
            {elegido ? `Llamar a ${pila} ahora` : "Elige a quién agregar"}
          </button>
        )}
        {error ? <p className={s.error}>{error}</p> : null}
      </div>
    </div>
  );
}

/** Graba la mezcla en partes de ~1 minuto y las sube; al colgar, el servidor escribe la minuta. */
function useGrabadoraLlamada(token: string, llamada: Llamada, sala: Sala, activa: boolean): boolean {
  const [grabando, setGrabando] = useState(false);
  const contestada = llamada.contestadaAt ? Date.parse(llamada.contestadaAt) : null;
  const { conectada, mezcla } = sala;
  useEffect(() => {
    if (!activa || !conectada || !contestada || typeof MediaRecorder === "undefined") return;
    const stream = mezcla();
    if (!stream) return;
    const tipo = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
    let vivo = true;
    let rec: MediaRecorder | null = null;
    let inicio = Date.now();
    const parteAhora = () => Math.min(9999, Math.floor((Date.now() - contestada) / 6000) + 1);
    const empezar = () => {
      if (!vivo) return;
      inicio = Date.now();
      const parte = parteAhora();
      const r = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
      rec = r;
      r.ondataavailable = (e) => {
        if (!e.data.size) return;
        const meta = { inicioMs: inicio - contestada, duracionMs: Date.now() - inicio };
        void llamadasApi.subirParte(token, llamada.id, parte, meta, e.data).catch(() => undefined);
      };
      r.onstop = () => {
        if (vivo) empezar();
      };
      r.start();
    };
    empezar();
    setGrabando(true);
    const corte = window.setInterval(() => rec?.state === "recording" && rec.stop(), 60_000);
    return () => {
      vivo = false;
      window.clearInterval(corte);
      if (rec?.state === "recording") rec.stop();
      setGrabando(false);
    };
  }, [activa, conectada, contestada, token, llamada.id, mezcla]);
  return grabando;
}

function useNotasEnVivo(token: string, id: number, activa: boolean): string[] {
  const [notas, setNotas] = useState<string[]>([]);
  useEffect(() => {
    if (!activa) return;
    let vivo = true;
    const leer = () =>
      llamadasApi
        .notas(token, id)
        .then((g) => {
          if (vivo && g.existe) setNotas(notasEnVivo(g.notas));
        })
        .catch(() => undefined);
    void leer();
    const i = window.setInterval(leer, 30_000);
    return () => {
      vivo = false;
      window.clearInterval(i);
    };
  }, [activa, id, token]);
  return notas;
}
