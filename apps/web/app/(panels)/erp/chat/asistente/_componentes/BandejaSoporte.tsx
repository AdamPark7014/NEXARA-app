"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Alert, Avatar, Badge, Button, EmptyState, Field, FilterChip, FilterChips, Input, LinkButton, Segmented, SkeletonRows } from "@/components/base";
import { toast } from "@/components/Toast";
import { casosSoporte, marcarCaso, type CasoSoporte, type EstadoCaso } from "@/lib/asistente-chat-api";
import { contarCasos, cuandoFue, filtrarCasos, lineaDeIntento, temaDe, veredictoDe, type FiltroTipo } from "@/lib/asistente-soporte-vista";
import s from "./asistente-admin.module.css";

type Props = {
  token: string;
  /** Llegó desde el aviso (`?caso=<id>`): se abre ese caso, esté en el estado que esté. */
  casoInicial?: number | null;
  /** Cuántos casos esperan, cada vez que cambia (para el contador de la pestaña). */
  onCuenta?: (nuevos: number) => void;
};

const fechaCompleta = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "medium", timeStyle: "short" });
const diaLegible = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "long" });
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const mensajeDe = (e: unknown) => (e instanceof Error && e.message ? e.message : "intenta de nuevo");

const HECHO: Record<EstadoCaso, string> = { nuevo: "regresó a por atender", atendido: "atendido", descartado: "descartado" };
const VACIO: Record<EstadoCaso, { titulo: string; texto?: string }> = {
  nuevo: {
    titulo: "Nada por atender",
    texto: "Cuando alguien le cuente al asistente que algo le falló o le deje una idea, aparece aquí con lo que encontró en los registros.",
  },
  atendido: { titulo: "Aún no hay casos atendidos" },
  descartado: { titulo: "Nada descartado" },
};

/**
 * Bandeja de soporte del Asistente NEXARA (Adam, tarjeta del 16-12-2026: «Avisarme y mi Claude corrige»).
 * Cada caso trae lo que la persona escribió y lo que el asistente encontró en los registros; «Copiar para Claude»
 * pone el caso completo en el portapapeles para pegarlo en una sesión de trabajo. Aquí no se cambia código ni datos
 * de nadie: solo se marca el caso como atendido o descartado, y eso se puede deshacer.
 */
export default function BandejaSoporte({ token, casoInicial = null, onCuenta }: Props) {
  const [casos, setCasos] = useState<CasoSoporte[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [errorMarca, setErrorMarca] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoCaso>("nuevo");
  const [tipo, setTipo] = useState<FiltroTipo>("todo");
  const [abiertos, setAbiertos] = useState<number[]>([]);
  const [copiado, setCopiado] = useState<number | null>(null);
  const [sinPortapapeles, setSinPortapapeles] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [notas, setNotas] = useState<Record<number, string>>({});
  const [perdido, setPerdido] = useState<number | null>(null);
  const [destacado, setDestacado] = useState<number | null>(null);
  const ids = useId();
  const relojCopiado = useRef<ReturnType<typeof setTimeout> | null>(null);
  const yaLlevo = useRef(false);
  const avisar = useRef(onCuenta);
  avisar.current = onCuenta;

  const cargar = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const r = await casosSoporte(token);
      setCasos(r.casos);
    } catch (e) {
      setErrorCarga(`No se pudo cargar la bandeja: ${mensajeDe(e)}.`);
    } finally {
      setCargando(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => () => void (relojCopiado.current && clearTimeout(relojCopiado.current)), []);

  // El contador de la pestaña sale de lo que la pantalla tiene, así baja en cuanto se marca un caso.
  const esperan = useMemo(() => (casos ? casos.filter((c) => c.estado === "nuevo").length : null), [casos]);
  useEffect(() => {
    if (esperan != null) avisar.current?.(esperan);
  }, [esperan]);

  // Quien llega desde el aviso ve su caso abierto, sin buscarlo entre filtros.
  useEffect(() => {
    if (!casos || !casoInicial || yaLlevo.current) return;
    yaLlevo.current = true;
    const caso = casos.find((c) => c.id === casoInicial);
    if (!caso) return setPerdido(casoInicial);
    setEstado(caso.estado);
    setTipo("todo");
    setAbiertos((a) => (a.includes(caso.id) ? a : [...a, caso.id]));
    setDestacado(caso.id);
  }, [casos, casoInicial]);

  useEffect(() => {
    if (destacado == null) return;
    document.getElementById(`${ids}-caso-${destacado}`)?.scrollIntoView?.({ block: "center" });
  }, [destacado, ids]);

  const cuenta = useMemo(() => contarCasos(casos ?? [], estado), [casos, estado]);
  const visibles = useMemo(() => filtrarCasos(casos ?? [], estado, tipo), [casos, estado, tipo]);

  const alternar = (id: number) => setAbiertos((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  const copiar = async (c: CasoSoporte) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("sin portapapeles");
      await navigator.clipboard.writeText(c.paraClaude);
      setSinPortapapeles(null);
      setCopiado(c.id);
      if (relojCopiado.current) clearTimeout(relojCopiado.current);
      relojCopiado.current = setTimeout(() => setCopiado(null), 2500);
      toast.success(`Caso ${c.id} copiado. Pégalo en tu sesión de Claude.`);
    } catch {
      // Sin permiso o sin portapapeles (http, navegador viejo): el texto queda a la vista para copiarlo a mano.
      setSinPortapapeles(c.id);
    }
  };

  const poner = (id: number, cambio: Partial<CasoSoporte>) => setCasos((lista) => (lista ?? []).map((c) => (c.id === id ? { ...c, ...cambio } : c)));

  const marcar = async (c: CasoSoporte, nuevo: EstadoCaso, deshaciendo = false) => {
    if (ocupado != null) return;
    const previo = c.estado;
    const nota = notas[c.id]?.trim() || undefined;
    setOcupado(c.id);
    setErrorMarca(null);
    try {
      const r = await marcarCaso(token, c.id, nuevo, nota);
      poner(c.id, { estado: r?.estado ?? nuevo, nota: r?.nota ?? nota ?? c.nota, atendidoAt: r?.atendidoAt ?? null });
      if (!deshaciendo) {
        toast.success({ message: `Caso ${c.id} ${HECHO[nuevo]}.`, onUndo: () => void marcar({ ...c, estado: nuevo }, previo, true) });
      }
    } catch (e) {
      setErrorMarca(`No se pudo guardar el caso ${c.id}: ${mensajeDe(e)}.`);
    } finally {
      setOcupado(null);
    }
  };

  if (cargando && !casos) return <SkeletonRows rows={4} label="Cargando la bandeja de soporte" />;

  if (errorCarga && !casos) {
    return (
      <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
        {errorCarga}
      </Alert>
    );
  }

  const vacio = VACIO[estado];

  return (
    <div className={s.bandeja}>
      <div className={s.filtros}>
        <Segmented<EstadoCaso>
          ariaLabel="Estado de los casos"
          value={estado}
          onChange={setEstado}
          items={[
            { id: "nuevo", label: "Por atender", count: cuenta.nuevo },
            { id: "atendido", label: "Atendidos" },
            { id: "descartado", label: "Descartados" },
          ]}
        />
        <FilterChips ariaLabel="Qué tipo de caso">
          <FilterChip active={tipo === "todo"} count={cuenta.todo} onClick={() => setTipo("todo")}>
            Todo
          </FilterChip>
          <FilterChip active={tipo === "falla"} count={cuenta.falla} dot="danger" onClick={() => setTipo("falla")}>
            Fallas
          </FilterChip>
          <FilterChip active={tipo === "sugerencia"} count={cuenta.sugerencia} dot="brand" onClick={() => setTipo("sugerencia")}>
            Sugerencias
          </FilterChip>
        </FilterChips>
      </div>

      {errorMarca ? (
        <Alert tone="danger" role="alert" onDismiss={() => setErrorMarca(null)}>
          {errorMarca}
        </Alert>
      ) : null}
      {errorCarga ? (
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
          {errorCarga}
        </Alert>
      ) : null}
      {perdido != null ? (
        <Alert tone="info" onDismiss={() => setPerdido(null)}>
          El caso {perdido} ya no está en la bandeja: aquí se ven los 100 más recientes.
        </Alert>
      ) : null}

      {visibles.length === 0 ? (
        <EmptyState tone={estado === "nuevo" ? "success" : "neutral"} title={vacio.titulo} description={vacio.texto} />
      ) : (
        <ul className={s.casos} aria-busy={cargando || undefined}>
          {visibles.map((c) => {
            const v = veredictoDe(c.veredicto);
            const abierto = abiertos.includes(c.id);
            const panel = `${ids}-detalle-${c.id}`;
            const e = c.evidencia;
            return (
              <li key={c.id}>
                <article
                  id={`${ids}-caso-${c.id}`}
                  className={s.caso}
                  data-tono={v.tono}
                  data-destacado={destacado === c.id ? "" : undefined}
                  aria-label={`Caso ${c.id} de ${c.persona.nombre}`}
                >
                  <header className={s.casoCabeza}>
                    <Badge tone={v.tono} dot title={v.explica || undefined}>
                      {v.etiqueta}
                    </Badge>
                    {c.insistio ? (
                      <Badge tone="warning" size="sm" title="Volvió a escribir después de la primera respuesta">
                        Insistió
                      </Badge>
                    ) : null}
                    <span className={s.casoMeta}>
                      {c.tipo === "falla" ? `${temaDe(c.tema)} · ` : ""}
                      <time dateTime={c.createdAt} title={fechaCompleta.format(new Date(c.createdAt))}>
                        {cuandoFue(c.createdAt)}
                      </time>
                      {` · #${c.id}`}
                    </span>
                  </header>

                  <div className={s.quien}>
                    <Avatar name={c.persona.nombre} size={36} />
                    <div className={s.quienTexto}>
                      <p className={s.nombre}>{c.persona.nombre}</p>
                      {c.persona.puesto ? <p className={s.puesto}>{c.persona.puesto}</p> : null}
                    </div>
                  </div>

                  <blockquote className={s.dicho}>«{c.texto}»</blockquote>
                  {/* En una idea de mejora el resumen solo repite que es una sugerencia: la etiqueta ya lo dice. */}
                  {c.veredicto === "mejora" ? null : <p className={s.resumen}>{c.resumen}</p>}
                  {c.nota ? (
                    <p className={s.nota}>
                      <strong>Nota:</strong> {c.nota}
                    </p>
                  ) : null}

                  <div className={s.acciones}>
                    <Button variant="tonal" onClick={() => void copiar(c)}>
                      {copiado === c.id ? "Copiado" : "Copiar para Claude"}
                    </Button>
                    {c.estado === "nuevo" ? (
                      <>
                        <Button loading={ocupado === c.id} disabled={ocupado != null} onClick={() => void marcar(c, "atendido")}>
                          Marcar atendido
                        </Button>
                        <Button variant="ghost" disabled={ocupado != null} onClick={() => void marcar(c, "descartado")}>
                          Descartar
                        </Button>
                      </>
                    ) : (
                      <Button loading={ocupado === c.id} disabled={ocupado != null} onClick={() => void marcar(c, "nuevo")}>
                        Regresar a por atender
                      </Button>
                    )}
                    <button type="button" className={s.verMas} aria-expanded={abierto} aria-controls={panel} onClick={() => alternar(c.id)}>
                      {`${abierto ? "Ocultar" : "Ver"} ${c.tipo === "sugerencia" ? "lo que le contestó" : "lo que encontró"}`}
                      <svg className={s.flecha} width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
                        <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  </div>

                  {sinPortapapeles === c.id ? (
                    <div className={s.aMano}>
                      <p className={s.aManoAviso}>No se pudo copiar solo: selecciona el texto y cópialo.</p>
                      <textarea
                        className={s.aManoTexto}
                        readOnly
                        rows={8}
                        aria-label={`Texto del caso ${c.id} para copiar`}
                        value={c.paraClaude}
                        onFocus={(ev) => ev.currentTarget.select()}
                      />
                    </div>
                  ) : null}

                  {abierto ? (
                    <div id={panel} className={s.detalle}>
                      {v.explica ? <p className={s.explica}>{v.explica}</p> : null}

                      {c.insistio && c.detalle ? (
                        <section className={s.bloque}>
                          <h4 className={s.bloqueTitulo}>Lo que agregó al insistir</h4>
                          <blockquote className={s.dicho}>«{c.detalle}»</blockquote>
                        </section>
                      ) : null}

                      <section className={s.bloque}>
                        <h4 className={s.bloqueTitulo}>Lo que le contestó el asistente</h4>
                        <p className={s.respuesta}>{c.respuesta}</p>
                      </section>

                      {e ? (
                        <section className={s.bloque}>
                          <h4 className={s.bloqueTitulo}>Lo que hay en los registros del {diaLegible.format(new Date(`${e.dia}T12:00:00Z`))}</h4>
                          {e.registros.length ? (
                            <ul className={s.rastro}>
                              {e.registros.map((r, i) => (
                                <li key={`r${i}`} data-ok="">
                                  <span className={s.hora}>{r.hora}</span>
                                  <span>
                                    {r.texto}
                                    {r.nota ? <span className={s.apagado}> · {r.nota}</span> : null}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className={s.apagado}>Ningún registro guardado de esa persona ese día en esta parte.</p>
                          )}
                          {e.intentos.length ? (
                            <ul className={s.rastro}>
                              {e.intentos.map((i, n) => {
                                const l = lineaDeIntento(i);
                                return (
                                  <li key={`i${n}`} data-ok={l.ok ? "" : undefined} data-falla={l.ok ? undefined : ""}>
                                    <span className={s.hora}>{l.hora}</span>
                                    <span className={s.intento}>
                                      <code>{l.pidio}</code>
                                      <span className={s.resultado}>{l.resultado}</span>
                                      {!l.ok && i.interno ? <span className={s.interno}>{i.interno}</span> : null}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          ) : (
                            <p className={s.apagado}>Al servidor no llegó ningún intento a esa hora.</p>
                          )}
                          {e.rechazos.length ? (
                            <ul className={s.rastro}>
                              {e.rechazos.map((r, i) => (
                                <li key={`x${i}`} data-falla="">
                                  <span className={s.hora}>{r.hora}</span>
                                  <span>
                                    {r.motivo}
                                    {r.detalle ? <span className={s.apagado}> · {r.detalle}</span> : null}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {e.general.errores > 0 ? (
                            <p className={s.contexto}>
                              En ese rato la plataforma tuvo {cuantos(e.general.errores, "error", "errores")} de{" "}
                              {cuantos(e.general.personas, "persona", "personas")}.
                            </p>
                          ) : null}
                          {e.otrosReportes > 0 ? (
                            <p className={s.contexto}>
                              {e.otrosReportes === 1 ? "1 persona más reportó algo parecido." : `${e.otrosReportes} personas más reportaron algo parecido.`}
                            </p>
                          ) : null}
                        </section>
                      ) : null}

                      <Field label="Nota para ti" optional hint="Se guarda cuando marcas el caso.">
                        <Input
                          value={notas[c.id] ?? ""}
                          maxLength={1000}
                          placeholder={c.nota ?? "Qué se hizo o por qué se descarta"}
                          onChange={(ev) => setNotas((n) => ({ ...n, [c.id]: ev.target.value }))}
                        />
                      </Field>
                    </div>
                  ) : null}
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
