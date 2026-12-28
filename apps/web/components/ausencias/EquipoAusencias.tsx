"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Alert, Avatar, Button, Card, EmptyState, SearchInput, SkeletonRows, StatusBadge } from "@/components/base";
import Corregir from "@/components/correcciones/Corregir";
import { toast } from "@/components/Toast";
import Cajon from "@/components/ui/Cajon";
import { formatApiError } from "@/lib/erp-api";
import {
  calendarioAusencias,
  cuandoEs,
  decidirAusencia,
  diaSemana,
  diasDelMes,
  fechasEnPalabras,
  quitarAusencias,
  sumarMeses,
  tituloMes,
  type Ausencia,
  type CalendarioAusencias,
  type PersonaAusencias,
  ESTADO_AUSENCIA,
} from "@/lib/ausencias-api";
import { diaLargo, hoyMx } from "@/lib/horarios-api";
import DarDias from "./DarDias";
import MesParaElegir from "./MesParaElegir";
import s from "./ausencias.module.css";

const LETRA = ["D", "L", "M", "M", "J", "V", "S"];
export const claseDe = (a: Pick<Ausencia, "tipo" | "estado">) =>
  a.estado === "PENDING" ? "pendiente" : a.tipo === "VACATION" ? "vacaciones" : a.tipo === "SICK" ? "incapacidad" : "permiso";

type Eleccion = Record<number, string[]>;

/** El mes del equipo: quién descansa cada día. Quien administra toca los días de cada persona y los da de una vez. */
export default function EquipoAusencias({
  token,
  onPendientes,
  onSinEquipo,
}: {
  token: string;
  onPendientes?: (n: number) => void;
  /** El API dijo que quien mira no tiene equipo: la pantalla se queda en «Lo mío». */
  onSinEquipo?: () => void;
}) {
  const [mes, setMes] = useState(() => hoyMx().slice(0, 7));
  const [datos, setDatos] = useState<(CalendarioAusencias & { mes: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [eleccion, setEleccion] = useState<Eleccion>({});
  const [dando, setDando] = useState(false);
  const [persona, setPersona] = useState<number | null>(null);
  const [ficha, setFicha] = useState<{ a: Ausencia; fecha: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const pedido = useRef(0);

  const cargar = useCallback(async () => {
    if (!token) return;
    const id = ++pedido.current;
    setError(null);
    try {
      const dias = diasDelMes(mes);
      const r = await calendarioAusencias(token, dias[0], dias[dias.length - 1]);
      if (id !== pedido.current) return;
      setDatos({ ...r, mes });
      onPendientes?.(r.pendientes);
    } catch (e) {
      if (id !== pedido.current) return;
      if (/"statusCode":\s*403\b/.test(e instanceof Error ? e.message : "")) return onSinEquipo?.();
      setError(formatApiError(e, "No se pudo cargar el calendario."));
    }
  }, [token, mes, onPendientes, onSinEquipo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const vigente = datos?.mes === mes ? datos : null;
  const dias = useMemo(() => diasDelMes(mes), [mes]);
  const personas = (datos?.personas ?? []).filter((p) => p.nombre.toLocaleLowerCase("es").includes(q.trim().toLocaleLowerCase("es")));
  const nombreDe = (id: number) => datos?.personas.find((p) => p.id === id)?.nombre ?? "Esta persona";
  const festivos = useMemo(() => new Map((datos?.festivos ?? []).map((f) => [f.fecha, f.nombre])), [datos]);
  const porPersona = useMemo(() => {
    const m = new Map<number, Ausencia[]>();
    for (const a of datos?.ausencias ?? []) m.set(a.userId, [...(m.get(a.userId) ?? []), a]);
    return m;
  }, [datos]);
  const deDia = (uid: number, f: string) => (porPersona.get(uid) ?? []).find((a) => a.desde <= f && a.hasta >= f);
  const porDecidir = (datos?.ausencias ?? []).filter((a) => a.puedeDecidir);
  const elegidas = Object.entries(eleccion)
    .filter(([, f]) => f.length)
    .map(([id, fechas]) => ({ userId: Number(id), nombre: nombreDe(Number(id)), fechas }));
  const totalDias = elegidas.reduce((n, e) => n + e.fechas.length, 0);

  const alternar = (uid: number, f: string) =>
    setEleccion((e) => {
      const l = e[uid] ?? [];
      return { ...e, [uid]: l.includes(f) ? l.filter((x) => x !== f) : [...l, f].sort() };
    });

  const correr = async (fn: () => Promise<unknown>, exito: string) => {
    if (ocupado) return;
    setOcupado(true);
    try {
      await fn();
      toast.success(exito);
      setFicha(null);
      await cargar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar. Intenta de nuevo."));
    } finally {
      setOcupado(false);
    }
  };

  const celda = (p: PersonaAusencias, f: string) => {
    const a = deDia(p.id, f);
    const festivo = festivos.get(f);
    const descansa = !p.diasLaborables.includes(diaSemana(f)) || Boolean(festivo);
    const elegido = eleccion[p.id]?.includes(f) ?? false;
    const que = a ? (a.estado === "PENDING" ? `${a.etiqueta}, por aprobar` : a.etiqueta) : (festivo ?? (descansa ? "descansa" : "trabaja"));
    const etiqueta = `${p.nombre}, ${diaLargo(f)}: ${que}`;
    if (!a && !p.puedeAsignar) return <span className={s.celda} data-descansa={descansa ? "" : undefined} title={festivo} />;
    return (
      <button
        type="button"
        className={s.celda}
        data-tipo={a ? claseDe(a) : undefined}
        data-horas={a?.horaDesde ? "" : undefined}
        data-descansa={descansa ? "" : undefined}
        aria-label={etiqueta}
        aria-pressed={a ? undefined : elegido}
        title={a ? `${que}${a.horaDesde ? `, ${a.horaDesde} a ${a.horaHasta}` : ""}` : festivo}
        onClick={() => (a ? setFicha({ a, fecha: f }) : alternar(p.id, f))}
      />
    );
  };

  const abierta = persona == null ? null : (datos?.personas.find((p) => p.id === persona) ?? null);

  if (error && !datos) {
    return (
      <Alert
        tone="danger"
        role="alert"
        title="No se pudo cargar el calendario"
        action={
          <Button size="sm" onClick={() => void cargar()}>
            Reintentar
          </Button>
        }
      >
        {error}
      </Alert>
    );
  }
  if (!datos) return <SkeletonRows rows={7} label="Cargando el calendario del equipo" />;

  return (
    <div className={s.pila}>
      {porDecidir.length ? (
        <section className={s.pila} aria-label="Por aprobar">
          <h2 className={s.titulo}>Por aprobar</h2>
          <Card>
            <ul className={s.lista}>
              {porDecidir.map((a) => (
                <Decision key={a.id} a={a} nombre={nombreDe(a.userId)} avatarUrl={datos.personas.find((p) => p.id === a.userId)?.avatarUrl ?? null} ocupado={ocupado} onDecidir={(ok, motivo) => void correr(() => decidirAusencia(token, a.id, ok, motivo), ok ? "Aprobado. Ya le avisamos." : "Rechazado. Ya le avisamos.")} />
              ))}
            </ul>
          </Card>
        </section>
      ) : null}

      {datos.decididas?.length ? (
        <section className={s.pila} aria-label="Contestadas hace poco">
          <h2 className={s.titulo}>Contestadas hace poco</h2>
          <Card>
            <ul className={s.lista}>
              {datos.decididas.map((a) => (
                <li key={a.id}>
                  <button type="button" className={s.renglon} onClick={() => setFicha({ a, fecha: a.desde })}>
                    <span className={s.texto}>
                      <strong>{nombreDe(a.userId)}</strong>
                      <span className={s.meta}>
                        <i className={s.punto} data-tipo={claseDe(a)} />
                        {a.etiqueta}: {cuandoEs(a)}
                      </span>
                    </span>
                    <StatusBadge label={ESTADO_AUSENCIA[a.estado].texto} tone={ESTADO_AUSENCIA[a.estado].tono} size="sm" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}

      <div className={s.barra}>
        <div className={s.grupo} role="group" aria-label="Elegir mes">
          <Button variant="secondary" size="sm" icon aria-label="Mes anterior" onClick={() => setMes(sumarMeses(mes, -1))}>
            <ChevronLeftIcon fontSize="small" />
          </Button>
          <strong className={s.mesTitulo} aria-live="polite">
            {tituloMes(mes)}
          </strong>
          <Button variant="secondary" size="sm" icon aria-label="Mes siguiente" onClick={() => setMes(sumarMeses(mes, 1))}>
            <ChevronRightIcon fontSize="small" />
          </Button>
        </div>
        {datos.personas.length > 6 ? (
          <SearchInput placeholder="Buscar persona" aria-label="Buscar persona" value={q} onChange={(e) => setQ(e.target.value)} />
        ) : null}
      </div>
      {error ? <Alert tone="danger" role="alert">{error}</Alert> : null}

      {!personas.length ? (
        <EmptyState title="Nadie coincide" description="Prueba con otro nombre." action={<Button onClick={() => setQ("")}>Ver a todos</Button>} />
      ) : (
        <Card>
          <div className={s.marco} tabIndex={0} role="region" aria-label="Calendario del equipo" aria-busy={!vigente}>
            <table className={s.tabla}>
              <thead>
                <tr>
                  <th scope="col">Persona</th>
                  {dias.map((f) => (
                    <th key={f} scope="col" data-hoy={f === datos.hoy ? "" : undefined} title={festivos.get(f)}>
                      <span>{LETRA[diaSemana(f)]}</span>
                      <span>{Number(f.slice(8))}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {personas.map((p) => (
                  <tr key={p.id}>
                    <th scope="row">
                      <button type="button" className={s.persona} onClick={() => setPersona(p.id)}>
                        <Avatar name={p.nombre} avatarUrl={p.avatarUrl} size={28} />
                        <span title={p.nombre}>{p.nombre}</span>
                      </button>
                    </th>
                    {dias.map((f) => (
                      <td key={f}>{vigente ? celda(p, f) : <span className={s.celda} />}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className={`${s.lista} ${s.soloTelefono}`} aria-label="Personas">
            {personas.map((p) => {
              const suyas = (porPersona.get(p.id) ?? []).filter((a) => a.desde <= dias[dias.length - 1] && a.hasta >= dias[0]);
              const sel = eleccion[p.id]?.length ?? 0;
              return (
                <li key={p.id}>
                  <button type="button" className={s.renglon} onClick={() => setPersona(p.id)}>
                    <Avatar name={p.nombre} avatarUrl={p.avatarUrl} size={36} />
                    <span className={s.texto}>
                      <strong>{p.nombre}</strong>
                      {suyas.length ? (
                        suyas.map((a) => (
                          <span key={a.id} className={s.meta}>
                            <i className={s.punto} data-tipo={claseDe(a)} />
                            {a.etiqueta}: {cuandoEs(a)}
                          </span>
                        ))
                      ) : (
                        <span className={s.meta}>Sin días este mes</span>
                      )}
                    </span>
                    {sel ? <span className={s.cuenta}>{sel}</span> : <ChevronRightIcon fontSize="small" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className={s.leyenda}>
            {(["vacaciones", "permiso", "incapacidad", "pendiente"] as const).map((t) => (
              <span key={t}>
                <i className={s.punto} data-tipo={t} />
                {{ vacaciones: "Vacaciones", permiso: "Permiso", incapacidad: "Incapacidad", pendiente: "Por aprobar" }[t]}
              </span>
            ))}
            {datos.administra ? <span>Toca los días de cada persona; pueden ser distintos</span> : null}
          </div>
        </Card>
      )}

      {totalDias && !persona ? (
        <div className={s.accion} role="status">
          <span>
            <strong>
              {totalDias} {totalDias === 1 ? "día" : "días"}
            </strong>{" "}
            de {elegidas.length === 1 ? elegidas[0].nombre : `${elegidas.length} personas`}
          </span>
          <Button variant="ghost" onClick={() => setEleccion({})}>
            Quitar selección
          </Button>
          <Button variant="primary" onClick={() => setDando(true)}>
            Dar días
          </Button>
        </div>
      ) : null}

      {dando ? (
        <DarDias
          token={token}
          elegidas={elegidas}
          onCerrar={() => setDando(false)}
          onGuardado={() => {
            setDando(false);
            setEleccion({});
            void cargar();
          }}
        />
      ) : null}

      {abierta ? (
        <Cajon
          titulo={abierta.nombre}
          subtitulo={abierta.puesto ?? undefined}
          onCerrar={() => setPersona(null)}
          pie={
            abierta.puedeAsignar ? (
              <>
                <Button variant="ghost" onClick={() => setPersona(null)}>
                  Elegir a alguien más
                </Button>
                <Button
                  variant="primary"
                  disabled={!eleccion[abierta.id]?.length}
                  onClick={() => {
                    setPersona(null);
                    setDando(true);
                  }}
                >
                  Dar días
                </Button>
              </>
            ) : undefined
          }
        >
          {(porPersona.get(abierta.id) ?? []).length ? (
            <ul className={s.lista}>
              {(porPersona.get(abierta.id) ?? []).map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    className={s.renglon}
                    onClick={() => {
                      setPersona(null);
                      setFicha({ a, fecha: a.desde });
                    }}
                  >
                    <i className={s.punto} data-tipo={claseDe(a)} />
                    <span className={s.texto}>
                      <strong>{a.etiqueta}</strong>
                      <span className={s.meta}>{cuandoEs(a)}</span>
                    </span>
                    <ChevronRightIcon fontSize="small" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.nota}>No tiene vacaciones ni permisos este mes.</p>
          )}
          {abierta.puedeAsignar ? (
            <>
              <h3 className={s.titulo}>Darle días</h3>
              <MesParaElegir
                mesInicial={mes}
                elegidos={eleccion[abierta.id] ?? []}
                ocupados={new Map(dias.flatMap((f) => (deDia(abierta.id, f) ? [[f, deDia(abierta.id, f)!.etiqueta] as const] : [])))}
                onCambiar={(f) => alternar(abierta.id, f)}
              />
              {eleccion[abierta.id]?.length ? <p className={s.nota}>{fechasEnPalabras(eleccion[abierta.id])}</p> : null}
            </>
          ) : datos.administra ? (
            <p className={s.nota}>Tus propios días los aprueba dirección. Pídelos en «Lo mío».</p>
          ) : null}
        </Cajon>
      ) : null}

      {ficha ? (
        <Cajon
          titulo={ficha.a.etiqueta}
          subtitulo={nombreDe(ficha.a.userId)}
          onCerrar={() => {
            if (!ocupado) setFicha(null);
          }}
          pie={
            ficha.a.puedeDecidir ? undefined : ficha.a.estado === "APPROVED" && datos.personas.find((p) => p.id === ficha.a.userId)?.puedeAsignar ? (
              <>
                {ficha.a.desde !== ficha.a.hasta ? (
                  <Button
                    variant="secondary"
                    disabled={ocupado}
                    onClick={() => void correr(() => quitarAusencias(token, { userId: ficha.a.userId, fechas: [ficha.fecha] }), "Se quitó ese día. Ya le avisamos.")}
                  >
                    Quitar solo el {diaLargo(ficha.fecha)}
                  </Button>
                ) : null}
                <Button
                  variant="danger"
                  loading={ocupado}
                  onClick={() => void correr(() => quitarAusencias(token, { userId: ficha.a.userId, fechas: rango(ficha.a.desde, ficha.a.hasta) }), "Se quitaron los días. Ya le avisamos.")}
                >
                  {ficha.a.desde === ficha.a.hasta ? "Quitar" : "Quitar todos"}
                </Button>
              </>
            ) : undefined
          }
        >
          <p className={s.grande}>{cuandoEs(ficha.a)}</p>
          {ficha.a.motivo ? <p className={s.nota}>{ficha.a.motivo}</p> : null}
          <p className={s.nota}>
            {ficha.a.estado === "PENDING" ? "Falta que lo aprueben." : ficha.a.estado === "REJECTED" ? (ficha.a.motivoRechazo ? `No se aprobó: ${ficha.a.motivoRechazo}` : "No se aprobó.") : ficha.a.decidio ? `Lo aprobó ${ficha.a.decidio}.` : "Aprobado."}
          </p>
          {ficha.a.puedeDecidir ? null : (
            <div>
              <Corregir
                modulo="permiso"
                registro={ficha.a.id}
                onHecho={async () => {
                  setFicha(null);
                  await cargar();
                }}
              />
            </div>
          )}
          {ficha.a.puedeDecidir ? (
            <ul className={s.lista}>
              <Decision a={ficha.a} nombre={nombreDe(ficha.a.userId)} avatarUrl={null} ocupado={ocupado} onDecidir={(ok, motivo) => void correr(() => decidirAusencia(token, ficha.a.id, ok, motivo), ok ? "Aprobado. Ya le avisamos." : "Rechazado. Ya le avisamos.")} />
            </ul>
          ) : null}
        </Cajon>
      ) : null}
    </div>
  );
}

function rango(desde: string, hasta: string): string[] {
  const l: string[] = [];
  for (let m = desde.slice(0, 7); m <= hasta.slice(0, 7); m = sumarMeses(m, 1)) l.push(...diasDelMes(m).filter((f) => f >= desde && f <= hasta));
  return l;
}

function Decision({ a, nombre, avatarUrl, ocupado, onDecidir }: { a: Ausencia; nombre: string; avatarUrl: string | null; ocupado: boolean; onDecidir: (ok: boolean, motivo?: string) => void }) {
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState("");
  return (
    <li className={s.decision}>
      <PersonaTocable foto="con-nombre" id={a.userId} nombre={nombre} avatarUrl={avatarUrl}><Avatar name={nombre} avatarUrl={avatarUrl} size={36} /></PersonaTocable>
      <span className={s.texto}>
        <strong><PersonaTocable id={a.userId} nombre={nombre} avatarUrl={avatarUrl}>{nombre}</PersonaTocable></strong>
        <span className={s.meta}>
          <i className={s.punto} data-tipo={a.tipo === "VACATION" ? "vacaciones" : a.tipo === "SICK" ? "incapacidad" : "permiso"} />
          {a.etiqueta}: {cuandoEs(a)}
        </span>
        {a.motivo ? <span className={s.meta}>{a.motivo}</span> : null}
      </span>
      {rechazando ? (
        <form
          className={s.rechazo}
          onSubmit={(e) => {
            e.preventDefault();
            if (motivo.trim().length >= 3) onDecidir(false, motivo.trim());
          }}
        >
          <input className={s.entrada} autoFocus aria-label="Por qué no" placeholder="Por qué no se aprueba" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
          <Button type="button" variant="ghost" size="sm" onClick={() => setRechazando(false)}>
            Volver
          </Button>
          <Button type="submit" variant="danger" size="sm" disabled={ocupado || motivo.trim().length < 3}>
            Rechazar
          </Button>
        </form>
      ) : (
        <span className={s.grupo}>
          <Button variant="secondary" size="sm" disabled={ocupado} onClick={() => setRechazando(true)}>
            Rechazar
          </Button>
          <Button variant="primary" size="sm" disabled={ocupado} onClick={() => onDecidir(true)}>
            Aprobar
          </Button>
        </span>
      )}
    </li>
  );
}
