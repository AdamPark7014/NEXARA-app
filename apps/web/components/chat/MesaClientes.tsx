"use client";

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./chat-v2.module.css";
import m from "./mesa-clientes.module.css";
import { ChatIcon } from "./ChatIcons";
import { renderMessageBody } from "./rich-text";
import { claveDia, etiquetaDia, horaDeFila, horaMensaje } from "./chat-visual";
import Presencia from "@/components/asistente/Presencia";
import Cajon from "@/components/ui/Cajon";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import { Alert, Avatar, Badge, Button, EmptyState, Field, Select, SkeletonRows, buttonClass } from "@/components/base";
import { toast } from "@/components/Toast";
import {
  agregarPersonaMesa,
  contactoDe,
  dePila,
  escribirMesa,
  inicialesDe,
  listaMesa,
  mensajesMesa,
  personalMesa,
  quienAtiende,
  quitarPersonaMesa,
  resumenDeUltimo,
  type HiloMesa,
  type ListaMesa,
  type MensajeMesa,
  type PersonalMesa,
} from "@/lib/mesa-clientes";

type Props = {
  token: string;
  /** Quién está en sesión: sus notas van a la derecha. */
  yoId: number | null;
  /** Cambia cuando llega algo nuevo al canal (el socket del chat): se vuelve a pedir la lista y el hilo abierto. */
  pulso?: number;
  /** En teléfono: regresar a la lista de conversaciones. */
  onVolver?: () => void;
};

const mensajeDe = (e: unknown) => (e instanceof Error && e.message ? e.message : "Intenta de nuevo.");

/** Glifos de trazo, mismo dibujo que los del chat (1.8, puntas redondas, `currentColor`). */
function Glifo({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const GLIFO = {
  whatsapp: "M4 20l1.3-4.2A8 8 0 1 1 8.4 19zM9 9.5c.3 2.4 2.1 4.2 4.5 4.6l1.2-1.4 2 1",
  correo: "M4 6h16v12H4zM4 7l8 6 8-6",
  personas: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5",
};

/**
 * Lo que anota el asistente es texto llano que arma la API (renglones y viñetas «• »). Se pinta tal cual: con el texto
 * enriquecido del chat, el correo del prospecto salía a medias como mención («@empresa.mx»).
 */
function TextoDeFicha({ texto }: { texto: string }) {
  const bloques: Array<{ lista: boolean; renglones: string[] }> = [];
  for (const renglon of texto.split("\n")) {
    const vineta = renglon.startsWith("• ");
    const ultimo = bloques[bloques.length - 1];
    if (!renglon.trim()) {
      if (ultimo?.renglones.length) bloques.push({ lista: false, renglones: [] });
      continue;
    }
    if (ultimo && ultimo.lista === vineta && (vineta || ultimo.renglones.length)) ultimo.renglones.push(vineta ? renglon.slice(2) : renglon);
    else if (ultimo && !ultimo.renglones.length) {
      ultimo.lista = vineta;
      ultimo.renglones.push(vineta ? renglon.slice(2) : renglon);
    } else bloques.push({ lista: vineta, renglones: [vineta ? renglon.slice(2) : renglon] });
  }
  return (
    <>
      {bloques
        .filter((b) => b.renglones.length)
        .map((b, i) =>
          b.lista ? (
            <ul key={i}>
              {b.renglones.map((r, j) => (
                <li key={j}>{r}</li>
              ))}
            </ul>
          ) : (
            <p key={i}>
              {b.renglones.map((r, j) => (
                <span key={j}>{r}</span>
              ))}
            </p>
          ),
        )}
    </>
  );
}

/**
 * Mesa de clientes dentro del Chat: a la izquierda los prospectos que la persona ve, a la derecha el hilo del elegido.
 * El hilo es interno (el prospecto no lo lee): la respuesta al prospecto sale por WhatsApp, con un toque, y aquí queda
 * lo que el equipo va anotando. En una ventana angosta se ve una cosa a la vez: la lista o el hilo.
 */
export default function MesaClientes({ token, yoId, pulso = 0, onVolver }: Props) {
  const [lista, setLista] = useState<ListaMesa | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  /** El prospecto que la persona abrió. Sin elegir, a lo ancho se enseña el más reciente y en teléfono la lista. */
  const [elegido, setElegido] = useState<number | null>(null);
  const [mensajes, setMensajes] = useState<{ leadId: number; filas: MensajeMesa[] } | null>(null);
  const [fallaHilo, setFallaHilo] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [fallaEnvio, setFallaEnvio] = useState<string | null>(null);
  const [personasAbierto, setPersonasAbierto] = useState(false);
  const [personal, setPersonal] = useState<PersonalMesa[] | null>(null);
  const [aAgregar, setAAgregar] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const finRef = useRef<HTMLDivElement | null>(null);
  const cajaRef = useRef<HTMLTextAreaElement | null>(null);
  const idNota = useId();

  const cargarLista = useCallback(async () => {
    try {
      const l = await listaMesa(token);
      setLista(l);
      setFalla(null);
      return l;
    } catch (e) {
      setFalla(mensajeDe(e));
      return null;
    }
  }, [token]);

  useEffect(() => {
    void cargarLista();
  }, [cargarLista, pulso]);

  const hilos = useMemo(() => lista?.hilos ?? [], [lista]);
  // A lo ancho siempre hay un hilo a la vista: el más reciente al entrar. Se queda ese aunque llegue un prospecto nuevo,
  // para que el hilo que se está leyendo no cambie solo.
  const [aLaVista, setALaVista] = useState<number | null>(null);
  useEffect(() => {
    if (aLaVista == null && hilos[0]) setALaVista(hilos[0].leadId);
  }, [aLaVista, hilos]);
  const hilo: HiloMesa | null = hilos.find((h) => h.leadId === (elegido ?? aLaVista)) ?? hilos[0] ?? null;
  const visto = hilo?.leadId ?? null;

  // Si a la persona la sacaron del hilo que tenía abierto, regresa a la lista.
  useEffect(() => {
    if (elegido != null && lista && !lista.hilos.some((h) => h.leadId === elegido)) setElegido(null);
  }, [elegido, lista]);

  const cargarHilo = useCallback(
    async (leadId: number) => {
      try {
        const r = await mensajesMesa(token, leadId);
        setMensajes({ leadId, filas: r.mensajes });
        setFallaHilo(null);
      } catch (e) {
        setFallaHilo(mensajeDe(e));
      }
    },
    [token],
  );

  useEffect(() => {
    if (visto != null) void cargarHilo(visto);
  }, [visto, pulso, cargarHilo]);

  // Otro prospecto: la nota a medias era para el anterior.
  useEffect(() => {
    setTexto("");
    setFallaEnvio(null);
    setPersonasAbierto(false);
  }, [visto]);

  const filas = mensajes && mensajes.leadId === visto ? mensajes.filas : null;
  const ultimoId = filas?.[filas.length - 1]?.id ?? 0;
  // También al abrir el hilo en teléfono: mientras se veía la lista estaba oculto y no había a dónde bajar.
  useLayoutEffect(() => {
    finRef.current?.scrollIntoView?.({ block: "end" });
  }, [ultimoId, visto, elegido]);

  async function enviar() {
    const cuerpo = texto.trim();
    if (!cuerpo || enviando || visto == null) return;
    setEnviando(true);
    setFallaEnvio(null);
    try {
      const nuevo = await escribirMesa(token, visto, cuerpo);
      setMensajes((previo) => (previo && previo.leadId === visto && !previo.filas.some((x) => x.id === nuevo.id) ? { leadId: visto, filas: [...previo.filas, nuevo] } : previo));
      setTexto("");
      void cargarLista();
    } catch (e) {
      setFallaEnvio(mensajeDe(e));
    } finally {
      setEnviando(false);
      cajaRef.current?.focus();
    }
  }

  function abrirPersonas() {
    setPersonasAbierto(true);
    setAAgregar("");
    if (lista?.lleva && personal == null) {
      personalMesa(token)
        .then(setPersonal)
        .catch((e) => toast.error(`No se pudo cargar al personal. ${mensajeDe(e)}`));
    }
  }

  async function agregar() {
    const userId = Number(aAgregar);
    if (!userId || visto == null || ocupado) return;
    const persona = personal?.find((p) => p.id === userId);
    setOcupado(true);
    try {
      await agregarPersonaMesa(token, visto, userId);
      setAAgregar("");
      await Promise.all([cargarLista(), cargarHilo(visto)]);
      toast.success(`${dePila(persona?.nombre ?? null)} ya ve este hilo.`);
    } catch (e) {
      toast.error(`No se pudo agregar. ${mensajeDe(e)}`);
    } finally {
      setOcupado(false);
    }
  }

  function pedirQuitar(p: { id: number; nombre: string | null }) {
    if (visto == null) return;
    const leadId = visto;
    setConfirmar({
      title: `¿Quitar a ${p.nombre ?? "esta persona"} del hilo?`,
      message: `${dePila(p.nombre)} dejará de ver este hilo. Lo que ya escribió se queda.`,
      confirmLabel: "Quitar del hilo",
      danger: true,
      fn: async () => {
        try {
          await quitarPersonaMesa(token, leadId, p.id);
          await cargarLista();
          toast.success(`${dePila(p.nombre)} ya no ve este hilo.`);
        } catch (e) {
          toast.error(`No se pudo quitar. ${mensajeDe(e)}`);
        }
      },
    });
  }

  const cargando = lista == null && !falla;
  const atiende = hilo ? quienAtiende(hilo) : null;
  const porAgregar = (personal ?? []).filter((p) => !hilo?.personas.some((x) => x.id === p.id));
  let diaAnterior: string | null = null;

  return (
    <div className={m.raiz} data-mesa-clientes="" data-abierto={elegido != null ? "true" : "false"}>
      <nav className={m.lista} aria-label="Prospectos">
        <header className={m.listaCabeza}>
          {onVolver ? (
            <button type="button" className={`${styles.iconBtn} ${styles.cvBack}`} aria-label="Volver a la lista de conversaciones" onClick={onVolver}>
              <ChatIcon name="left" size={20} />
            </button>
          ) : null}
          <div className={m.listaTitulo}>
            <h2>
              Prospectos
              {hilos.length ? <span className={m.cuenta}>{hilos.length}</span> : null}
            </h2>
            <p>Llegan del asistente del sitio. Cada hilo lo ve gerencia y quien lo atiende.</p>
          </div>
        </header>

        {falla ? (
          <div className={m.aviso}>
            <Alert
              tone="danger"
              role="alert"
              action={
                <Button size="sm" variant="secondary" onClick={() => void cargarLista()}>
                  Reintentar
                </Button>
              }
            >
              No se pudieron cargar los prospectos. {falla}
            </Alert>
          </div>
        ) : null}

        {cargando ? (
          <div className={m.aviso}>
            <SkeletonRows rows={4} label="Cargando prospectos" />
          </div>
        ) : null}

        {lista && !hilos.length ? (
          <div className={m.vacio}>
            <EmptyState
              size="compact"
              title="Aún no hay prospectos"
              description="Cuando alguien deje sus datos en el asistente del sitio, aquí se abre su hilo con lo que preguntó."
            />
          </div>
        ) : null}

        {hilos.length ? (
          <ul className={m.filas}>
            {hilos.map((h) => {
              const q = quienAtiende(h);
              return (
                <li key={h.leadId}>
                  <button
                    type="button"
                    className={m.fila}
                    aria-current={h.leadId === visto ? "true" : undefined}
                    onClick={() => {
                      setElegido(h.leadId);
                      setALaVista(h.leadId);
                    }}
                  >
                    <span className={m.cara} aria-hidden="true">
                      {inicialesDe(h.nombre)}
                    </span>
                    <span className={m.filaCuerpo}>
                      <span className={m.filaArriba}>
                        <span className={m.filaNombre}>{h.nombre}</span>
                        <time className={m.filaHora} dateTime={h.ultimo?.cuando ?? h.creado ?? undefined}>
                          {horaDeFila(h.ultimo?.cuando ?? h.creado)}
                        </time>
                      </span>
                      <span className={m.filaEstado} data-asignado={q.asignado ? "true" : "false"}>
                        {q.texto}
                      </span>
                      <span className={m.filaUltimo}>{resumenDeUltimo(h)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </nav>

      {hilo && atiende ? (
        <section className={m.hilo} aria-label={`Hilo de ${hilo.nombre}`}>
          <header className={m.hiloCabeza}>
            <button type="button" className={`${styles.iconBtn} ${m.volver}`} aria-label="Volver a los prospectos" onClick={() => setElegido(null)}>
              <ChatIcon name="left" size={20} />
            </button>
            <span className={`${m.cara} ${m.caraGrande}`} aria-hidden="true">
              {inicialesDe(hilo.nombre)}
            </span>
            <div className={m.quien}>
              <h3>{hilo.nombre}</h3>
              <p>
                <span>{contactoDe(hilo)}</span>
                <Badge tone={atiende.asignado ? "neutral" : "warning"} size="sm">
                  {atiende.texto}
                </Badge>
              </p>
            </div>
            <div className={m.acciones}>
              {hilo.whatsapp ? (
                <a className={`${buttonClass("primary")} ${m.accion}`} href={hilo.whatsapp} target="_blank" rel="noopener noreferrer">
                  <Glifo d={GLIFO.whatsapp} />
                  Abrir WhatsApp
                </a>
              ) : hilo.correo ? (
                <a className={`${buttonClass("primary")} ${m.accion}`} href={`mailto:${hilo.correo}`}>
                  <Glifo d={GLIFO.correo} />
                  Escribir correo
                </a>
              ) : null}
              <button type="button" className={`${buttonClass("secondary")} ${m.accion}`} aria-haspopup="dialog" onClick={abrirPersonas}>
                <Glifo d={GLIFO.personas} />
                Personas
                <span className={m.cuenta}>{hilo.personas.length}</span>
              </button>
            </div>
          </header>

          <div className={m.mensajes}>
            <div className={m.mensajesDentro} role="log" aria-label={`Notas del hilo de ${hilo.nombre}`}>
              {fallaHilo ? (
                <Alert
                  tone="danger"
                  role="alert"
                  action={
                    <Button size="sm" variant="secondary" onClick={() => void cargarHilo(hilo.leadId)}>
                      Reintentar
                    </Button>
                  }
                >
                  No se pudo cargar este hilo. {fallaHilo}
                </Alert>
              ) : null}
              {filas == null && !fallaHilo ? <SkeletonRows rows={3} label="Cargando el hilo" /> : null}
              {(filas ?? []).map((x) => {
                const dia = claveDia(x.cuando);
                const cambiaDia = dia !== diaAnterior;
                diaAnterior = dia;
                const mio = !x.asistente && x.autor.id != null && x.autor.id === yoId;
                return (
                  <Fragment key={x.id}>
                    {cambiaDia ? (
                      <div className={styles.dsep} role="separator" aria-label={etiquetaDia(x.cuando)}>
                        {etiquetaDia(x.cuando)}
                      </div>
                    ) : null}
                    {x.asistente ? (
                      <article className={m.ficha} data-testid="mesa-ficha">
                        <header>
                          <Presencia talla={24} estado="reposo" quieta />
                          <span>Asistente NEXARA</span>
                          <time dateTime={x.cuando}>{horaMensaje(x.cuando)}</time>
                        </header>
                        <div className={m.fichaTexto}>
                          <TextoDeFicha texto={x.texto} />
                        </div>
                      </article>
                    ) : (
                      <div className={`${m.nota} ${mio ? m.mia : ""}`} data-testid="mesa-nota">
                        {mio ? null : <Avatar name={x.autor.nombre ?? "Alguien"} avatarUrl={x.autor.avatarUrl} size={28} />}
                        <div className={m.globo}>
                          {mio ? null : <span className={m.autor}>{x.autor.nombre ?? "Alguien del equipo"}</span>}
                          <div className={m.texto}>{renderMessageBody(x.texto)}</div>
                          <time dateTime={x.cuando}>{horaMensaje(x.cuando)}</time>
                        </div>
                      </div>
                    )}
                  </Fragment>
                );
              })}
              <div ref={finRef} />
            </div>
          </div>

          <div className={styles.composerWrap}>
            {fallaEnvio ? (
              <div className={m.fallaEnvio} role="alert">
                No se guardó tu nota. {fallaEnvio}
              </div>
            ) : (
              <p className={m.interno} id={idNota}>
                <ChatIcon name="lock" size={12} />
                <span>
                  {dePila(hilo.nombre)} no lee este hilo.{" "}
                  {hilo.whatsapp ? "Contéstale por WhatsApp y anota aquí en qué quedaron." : hilo.correo ? "Contéstale por correo y anota aquí en qué quedaron." : "Anota aquí lo que se vaya sabiendo."}
                </span>
              </p>
            )}
            <div className={`${styles.composer} ${m.redactor}`}>
              <textarea
                ref={cajaRef}
                className={styles.composerTextarea}
                aria-label={`Nota interna sobre ${hilo.nombre}`}
                aria-describedby={fallaEnvio ? undefined : idNota}
                placeholder="Escribe una nota para el equipo"
                rows={2}
                maxLength={4000}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void enviar();
                  }
                }}
              />
              <div className={styles.composerBar}>
                <span className={styles.composerHint}>Enter guarda · Shift + Enter salto de línea</span>
                <button
                  type="button"
                  className={`${styles.sendBtn} ${styles.tipLeft} ${styles.tipUp}`}
                  aria-label="Guardar nota"
                  data-tip="Guardar nota"
                  disabled={enviando || !texto.trim()}
                  onClick={() => void enviar()}
                >
                  <ChatIcon name="send" size={16} />
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className={`${m.hilo} ${m.hiloVacio}`} aria-label="Hilo">
          {lista && !hilos.length ? <p>Los prospectos del sitio aparecen aquí, uno por hilo.</p> : null}
        </section>
      )}

      {personasAbierto && hilo ? (
        <Cajon titulo="Quién ve este hilo" subtitulo={hilo.nombre} onCerrar={() => setPersonasAbierto(false)}>
          <ul className={m.personas}>
            {hilo.personas.map((p) => (
              <li key={p.id}>
                <Avatar name={p.nombre ?? "Alguien"} size={36} />
                <span className={m.persona}>
                  <span>{p.nombre ?? "Alguien del equipo"}</span>
                  <small>{p.puesto ?? "Sin puesto"}</small>
                </span>
                {p.gerencia ? (
                  <Badge tone="neutral" size="sm">
                    Gerencia
                  </Badge>
                ) : lista?.lleva ? (
                  <Button size="sm" variant="danger-ghost" aria-label={`Quitar a ${p.nombre ?? "esta persona"}`} onClick={() => pedirQuitar(p)}>
                    Quitar
                  </Button>
                ) : (
                  <Badge tone="info" size="sm">
                    Atiende
                  </Badge>
                )}
              </li>
            ))}
          </ul>
          {lista?.lleva ? (
            <div className={m.agregar}>
              <Field label="Agregar a alguien" hint="Entra al chat de prospectos y ve solo este hilo. En el CRM el prospecto queda a su nombre si no tenía a nadie.">
                <Select value={aAgregar} disabled={personal == null || ocupado} onChange={(e) => setAAgregar(e.target.value)}>
                  <option value="">{personal == null ? "Cargando al personal…" : porAgregar.length ? "Elige a una persona" : "Ya está todo el personal"}</option>
                  {porAgregar.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre ?? `Persona ${p.id}`}
                      {p.puesto ? ` · ${p.puesto}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button variant="primary" disabled={!aAgregar || ocupado} onClick={() => void agregar()}>
                Agregar al hilo
              </Button>
            </div>
          ) : (
            <p className={m.soloLee}>Gerencia decide quién entra a cada hilo. Si hace falta alguien más, pídeselo por aquí mismo.</p>
          )}
          {/* Dentro del cajón: así sale encima de él y no detrás. */}
          <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
        </Cajon>
      ) : null}
    </div>
  );
}
