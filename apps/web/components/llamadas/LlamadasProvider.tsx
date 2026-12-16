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
import { useUser } from "@/components/UserContext";
import { getSocketBaseUrl } from "@/lib/api-base";
import { createRealtimeSocket } from "@/lib/realtime-socket";
import {
  ETIQUETA_CARRIL,
  cronometro,
  llamadasApi,
  notasEnVivo,
  type Colega,
  type Entrante,
  type EstadoModulo,
  type Llamada,
} from "@/lib/llamadas-api";
import { AudiosSala, Avatar, Controles, IconoLlamada, Mosaico, useSalaVideo, type Sala } from "./SalaVideo";
import s from "./llamadas.module.css";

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
          <Avatar nombre={e.de} foto={null} talla={48} />
        </span>
        <div className={s.entranteTexto}>
          <div className={s.etiqueta}>{tipo}</div>
          <p className={`${s.titulo} ${s.entranteNombre}`}>{e.origen === "REUNION" ? e.nota ?? "Reunión" : e.de}</p>
          {e.nota && e.origen !== "REUNION" ? <p className={s.entranteNota}>{e.nota}</p> : null}
          {e.ticketFolio ? <span className={`${s.pildora} ${s.pCyan}`}>{e.ticketFolio}</span> : null}
        </div>
      </div>
      <div className={s.entranteAcciones}>
        <button type="button" className={`${s.boton} ${s.rojo}`} onClick={onRechazar}>
          <IconoLlamada nombre="phoneDown" talla={18} /> {e.origen === "REUNION" ? "Ahora no" : "Rechazar"}
        </button>
        <button type="button" className={`${s.boton} ${s.verde}`} onClick={onContestar} autoFocus>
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
  const [panel, setPanel] = useState<"personas" | "sumar" | "pasar">("personas");
  const [ladoAbierto, setLadoAbierto] = useState(false);
  useEffect(() => {
    const i = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(i);
  }, []);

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
  const estadoTxt = llamada.estado === "SONANDO" ? "Sonando…" : cronometro(llamada.contestadaAt, ahora);
  const esperando = llamada.participantes.filter((p) => p.rol === "INVITADO" && p.estado === "ESPERANDO");

  if (minimizada) {
    return (
      <div className={`${s.raiz} ${s.pildoraLlamada}`} role="region" aria-label="Llamada en curso">
        <AudiosSala sala={sala} />
        {grabando ? <span className={s.grabando}>Grabando</span> : null}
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
    <div className={`${s.raiz} ${s.pantalla}`} role="dialog" aria-modal="true" aria-label={`Llamada con ${titulo}`}>
      <AudiosSala sala={sala} />
      <section className={s.escena}>
        <header className={s.barra}>
          <div className={s.barraTexto}>
            <div className={s.etiqueta}>
              {llamada.origen === "CLIENTE" && llamada.carril ? `Cliente · ${ETIQUETA_CARRIL[llamada.carril]}` : llamada.origen === "REUNION" ? "Reunión" : llamada.video ? "Videollamada" : "Llamada"}
              {llamada.ticketFolio ? ` · ${llamada.ticketFolio}` : ""}
            </div>
            <h2 className={`${s.titulo} ${s.barraNombre}`}>{titulo}</h2>
          </div>
          {grabando ? <span className={s.grabando}>Grabando para la minuta</span> : null}
          <span className={s.reloj} aria-live="off">
            {estadoTxt}
          </span>
          <button type="button" className={s.redondo} style={{ width: 44, height: 44 }} aria-label="Minimizar llamada" onClick={() => onMinimizar(true)}>
            <IconoLlamada nombre="minimizar" talla={20} />
          </button>
        </header>
        {sala.error ? <p className={s.error} style={{ padding: "0 22px" }}>{sala.error}</p> : null}
        <Mosaico
          sala={sala}
          presentes={dentro.map((p) => ({ identidad: `p${p.id}`, nombre: p.nombre, foto: p.foto ?? null, propio: p.userId === yoId }))}
        />
        <Controles
          sala={sala}
          video={llamada.video}
          onColgar={onColgar}
          extra={
            <>
              <div className={s.control}>
                <button
                  type="button"
                  className={s.redondo}
                  aria-label="Agregar persona"
                  onClick={() => {
                    setPanel("sumar");
                    setLadoAbierto(true);
                  }}
                >
                  <IconoLlamada nombre="userPlus" />
                </button>
                <span>Agregar</span>
              </div>
              {llamada.origen !== "REUNION" ? (
                <div className={s.control}>
                  <button
                    type="button"
                    className={s.redondo}
                    aria-label="Pasar llamada"
                    onClick={() => {
                      setPanel("pasar");
                      setLadoAbierto(true);
                    }}
                  >
                    <IconoLlamada nombre="pasar" />
                  </button>
                  <span>Pasar</span>
                </div>
              ) : null}
              <div className={s.control}>
                <button type="button" className={s.redondo} aria-label="Ver quién está" aria-pressed={ladoAbierto} onClick={() => setLadoAbierto((v) => !v)}>
                  <IconoLlamada nombre="panel" />
                </button>
                <span>Detalles</span>
              </div>
            </>
          }
        />
      </section>
      <aside className={s.lado} data-abierto={ladoAbierto} aria-label="Detalles de la llamada">
        {panel === "personas" ? (
          <>
            {minuta ? (
              <div className={s.seccion}>
                <p className={s.aviso}>Esta llamada se graba para su minuta. La ven quienes estuvieron, sus jefes y dirección.</p>
              </div>
            ) : null}
            {esperando.length ? (
              <div className={s.seccion}>
                <div className={s.etiqueta}>Sala de espera</div>
                {esperando.map((p) => (
                  <div key={p.id} className={s.persona}>
                    <Avatar nombre={p.nombre} foto={null} talla={36} />
                    <div>
                      <b>{p.nombre}</b>
                      <small>{p.empresa ?? "Invitado"}</small>
                    </div>
                    <button type="button" className={s.boton} onClick={() => void llamadasApi.admitir(token, llamada.id, p.id, false).then(onCambio)}>
                      No
                    </button>
                    <button type="button" className={`${s.boton} ${s.verde}`} onClick={() => void llamadasApi.admitir(token, llamada.id, p.id, true).then(onCambio)}>
                      Dejar pasar
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            {llamada.origen === "CLIENTE" && llamada.recepcion.length ? (
              <div className={s.seccion}>
                <div className={s.etiqueta}>Lo que dijo a la IA</div>
                {llamada.recepcion.slice(-6).map((t, i) => (
                  <p key={i} className={s.dicho}>
                    <b>{t.rol === "cliente" ? "Cliente" : "IA"}</b>
                    {t.texto}
                  </p>
                ))}
              </div>
            ) : null}
            <div className={s.seccion}>
              <div className={s.etiqueta}>En la llamada</div>
              {llamada.participantes
                .filter((p) => p.estado === "DENTRO" || p.estado === "SONANDO")
                .map((p) => (
                  <div key={p.id} className={s.persona}>
                    <Avatar nombre={p.nombre} foto={p.foto} talla={36} />
                    <div>
                      <b>{p.nombre}</b>
                      <small>{p.puesto ?? p.empresa ?? (p.rol === "CLIENTE" ? "Cliente" : "")}</small>
                    </div>
                    <span className={`${s.pildora} ${p.estado === "DENTRO" ? s.pVerde : s.pAmbar}`}>{p.estado === "DENTRO" ? "Dentro" : "Sonando"}</span>
                  </div>
                ))}
            </div>
            {notas.length ? (
              <div className={s.seccion}>
                <div className={s.etiqueta}>Notas en vivo</div>
                {notas.map((n, i) => (
                  <p key={i} className={s.dicho}>
                    {n}
                  </p>
                ))}
              </div>
            ) : null}
          </>
        ) : (
          <ElegirPersona
            token={token}
            modo={panel}
            excluir={new Set(llamada.participantes.filter((p) => p.estado === "DENTRO" || p.estado === "SONANDO").map((p) => p.userId ?? 0))}
            onCancelar={() => setPanel("personas")}
            onElegir={async (userId, modo, nota) => {
              const v = panel === "sumar" ? await llamadasApi.sumar(token, llamada.id, userId) : await llamadasApi.pasar(token, llamada.id, userId, modo, nota);
              onCambio(v);
              setPanel("personas");
            }}
          />
        )}
      </aside>
    </div>
  );
}

function ElegirPersona({
  token,
  modo,
  excluir,
  onCancelar,
  onElegir,
}: {
  token: string;
  modo: "sumar" | "pasar";
  excluir: Set<number>;
  onCancelar: () => void;
  onElegir: (userId: number, modo: "presentar" | "directo", nota?: string) => Promise<void>;
}) {
  const [colegas, setColegas] = useState<Colega[] | null>(null);
  const [q, setQ] = useState("");
  const [elegido, setElegido] = useState<Colega | null>(null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    void llamadasApi.colegas(token).then(setColegas).catch(() => setColegas([]));
  }, [token]);
  const filtro = q.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const lista = (colegas ?? [])
    .filter((c) => !excluir.has(c.id))
    .filter((c) => !filtro || c.nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(filtro))
    .slice(0, 40);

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

  return (
    <div className={s.seccion}>
      <div className={s.etiqueta}>{modo === "sumar" ? "Agregar a la llamada" : "Pasar la llamada"}</div>
      {elegido ? (
        <>
          <div className={s.persona}>
            <Avatar nombre={elegido.nombre} foto={elegido.avatarUrl} talla={36} />
            <div>
              <b>{elegido.nombre}</b>
            </div>
            <button type="button" className={s.boton} onClick={() => setElegido(null)}>
              Cambiar
            </button>
          </div>
          {modo === "pasar" ? (
            <>
              <input className={s.buscar} placeholder="Para que sepa de qué va (opcional)" value={nota} maxLength={160} onChange={(e) => setNota(e.target.value)} />
              <div className={s.modos}>
                <button type="button" className={s.modo} disabled={enviando} onClick={() => void enviar("presentar")}>
                  <b>Presentar primero</b>
                  <span>Le suena con el resumen; tú sigues hasta que cuelgues.</span>
                </button>
                <button type="button" className={s.modo} disabled={enviando} onClick={() => void enviar("directo")}>
                  <b>Pasar directo</b>
                  <span>Sales en cuanto contesta.</span>
                </button>
              </div>
            </>
          ) : (
            <button type="button" className={`${s.boton} ${s.verde}`} disabled={enviando} onClick={() => void enviar("presentar")}>
              Llamarle ahora
            </button>
          )}
        </>
      ) : (
        <>
          <input className={s.buscar} placeholder="Buscar persona" value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Buscar persona" />
          <div className={s.lista} role="listbox" aria-label="Personas">
            {colegas == null ? <p className={s.aviso}>Cargando…</p> : null}
            {colegas && !lista.length ? <p className={s.aviso}>{q.trim() ? "Nadie con ese nombre." : "Todo el equipo ya está en la llamada."}</p> : null}
            {lista.map((c) => (
              <button key={c.id} type="button" role="option" aria-selected={false} className={s.opcion} onClick={() => setElegido(c)}>
                <Avatar nombre={c.nombre} foto={c.avatarUrl} talla={32} />
                {c.nombre}
              </button>
            ))}
          </div>
        </>
      )}
      {error ? <p className={s.error}>{error}</p> : null}
      <button type="button" className={s.boton} onClick={onCancelar}>
        Cancelar
      </button>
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
