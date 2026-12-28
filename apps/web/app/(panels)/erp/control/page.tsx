"use client";

/**
 * Centro de control (maqueta aprobada del 24-12-2026): qué encontró Nexara, qué hizo sola, qué espera tu decisión y
 * cuánto hace cada regla. Solo la plataforma. Todo lo calcula la API (`GET control/resumen`); aquí se ordena y se pone
 * en palabras (`lib/control-api.ts`). Mover una regla siempre dice antes qué cambia y después se puede deshacer.
 */

import { irALista } from "@/lib/ir-a-lista";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import BarChartIcon from "@mui/icons-material/BarChart";
import BoltIcon from "@mui/icons-material/Bolt";
import CheckIcon from "@mui/icons-material/Check";
import FlagOutlinedIcon from "@mui/icons-material/FlagOutlined";
import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import RefreshIcon from "@mui/icons-material/Refresh";
import ScheduleIcon from "@mui/icons-material/Schedule";
import SearchIcon from "@mui/icons-material/Search";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { useUser } from "@/components/UserContext";
import { Alert, Button, ButtonLink, EmptyState, FilterChip, FilterChips, LinkButton, ModulePage, SkeletonRows, Stat, StatRow } from "@/components/base";
import { CajonHallazgo, CajonRegla, CajonSalud, InsigniaPosicion } from "@/components/control/cajones";
import { toast } from "@/components/Toast";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import {
  BOTON_ROJO,
  ErrorControl,
  MENSAJE_SIN_PERMISO,
  PALABRA_POSICION,
  esperasDe,
  hallazgosDe,
  horaCorta,
  leerCentroDeControl,
  moverRegla,
  reglasDe,
  saludDe,
  type Posicion,
  type ReglaVista,
  type ResumenControl,
  type TonoFila,
} from "@/lib/control-api";
import { formatApiError } from "@/lib/erp-api";
import { contar, palabra } from "@/lib/plural";
import s from "./control.module.css";

const MEMORIA = "piloto.vigilante_hallazgos";
const VIGILANTE = "piloto.vigilante_reglas";
/** Cuántos renglones se ven antes de «Ver los otros». */
const EN_TARJETA = 4;
const EN_REGLAS = 8;

type Filtro = "todas" | Posicion;
type Abierto = { que: "regla"; clave: string; hacia?: Posicion } | { que: "hallazgo"; id: string } | { que: "salud" };

export default function CentroDeControlPage() {
  const { user, isContextReady } = useUser();
  const token = user?.token ?? null;
  const esPlataforma = Boolean(user?.isSuperAdmin);
  const [resumen, setResumen] = useState<ResumenControl | null>(null);
  const [error, setError] = useState<ErrorControl | null>(null);
  const [cargando, setCargando] = useState(true);
  const [revisando, setRevisando] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [todas, setTodas] = useState(false);
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const turno = useRef(0);
  const reglasRef = useRef<HTMLElement | null>(null);

  const cargar = useCallback(
    async (revisar = false) => {
      if (!token || !esPlataforma) return;
      const mio = ++turno.current;
      setCargando(true);
      setRevisando(revisar);
      try {
        const r = await leerCentroDeControl(token, { revisar });
        if (mio !== turno.current) return;
        setResumen(r);
        setError(null);
      } catch (e) {
        if (mio === turno.current) setError(e instanceof ErrorControl ? e : new ErrorControl("servidor", "No pudimos leer el estado de Nexara."));
      } finally {
        if (mio === turno.current) {
          setCargando(false);
          setRevisando(false);
        }
      }
    },
    [token, esPlataforma],
  );
  useEffect(() => void cargar(), [cargar]);

  const vista = useMemo(() => {
    if (!resumen) return null;
    const reglas = reglasDe(resumen);
    return {
      reglas,
      esperas: esperasDe(resumen, reglas.filas),
      hallazgos: resumen.hallazgos.ok ? hallazgosDe(resumen.hallazgos.datos) : null,
      salud: resumen.salud.ok ? saludDe(resumen.salud.datos) : null,
    };
  }, [resumen]);

  const deshacer = async (clave: string, a: Posicion) => {
    try {
      await moverRegla(token, clave, a);
      toast.success("Quedó como estaba.");
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo deshacer."));
    }
    void cargar();
  };
  const mover = async (regla: ReglaVista, a: Posicion) => {
    const hecho = await moverRegla(token, regla.clave, a);
    toast.success({
      message: `«${regla.titulo}» quedó ${PALABRA_POSICION[a].toLowerCase()}.`,
      onUndo: hecho.antes === hecho.ahora ? undefined : () => void deshacer(regla.clave, hecho.antes),
    });
    void cargar();
  };
  const pedirBotonRojo = (apagar: boolean) =>
    setConfirmar({
      title: apagar ? "Apagar las reglas nuevas" : "Volver a prender las reglas nuevas",
      message: apagar
        ? "Ninguna regla nueva actúa ni cuenta hasta que las vuelvas a prender. Lo demás sigue igual."
        : "Cada regla nueva vuelve a la posición que tenía: las activas actúan y las otras siguen aprendiendo.",
      confirmLabel: apagar ? "Apagar" : "Volver a prender",
      danger: apagar,
      fn: async () => {
        try {
          await moverRegla(token, BOTON_ROJO, apagar ? "activo" : "apagado");
          toast.success({ message: apagar ? "Las reglas nuevas están apagadas." : "Las reglas nuevas están prendidas.", onUndo: () => void deshacer(BOTON_ROJO, apagar ? "apagado" : "activo") });
          void cargar();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo cambiar."));
        }
      },
    });

  if (isContextReady && user && (!esPlataforma || error?.motivo === "sin-permiso")) {
    return (
      <ModulePage card={false} area="Plataforma · solo dirección" title="Centro de control">
        <EmptyState tone="neutral" title="Tu cuenta no abre esta pantalla" description={MENSAJE_SIN_PERMISO} action={<ButtonLink href="/erp/inicio">Ir a Inicio</ButtonLink>} />
      </ModulePage>
    );
  }

  const primera = !resumen && !error;
  const filas = vista?.reglas.filas ?? [];
  const cuantas = (p: Posicion) => filas.filter((f) => f.posicion === p).length;
  const visibles = filtro === "todas" ? filas : filas.filter((f) => f.posicion === filtro);
  const cortadas = filtro === "todas" && !todas ? visibles.slice(0, EN_REGLAS) : visibles;
  const revision = resumen?.hallazgos.ok ? resumen.hallazgos.datos : null;
  const vigilanteApagado = revision?.modo === "apagado";
  const salud = vista?.salud;
  const porRevisar = salud ? salud.mal + salud.revisar : 0;
  const caidas = salud?.filas.filter((f) => f.estado === "rojo") ?? [];
  const encontradas = caidas.length + (vista?.hallazgos?.length ?? 0);
  const reintentar = () => void cargar();
  const reglaAbierta = abierto?.que === "regla" ? filas.find((f) => f.clave === abierto.clave) : undefined;
  const hallazgoAbierto = abierto?.que === "hallazgo" ? revision?.reglas.find((r) => r.id === abierto.id) : undefined;

  return (
    <ModulePage
      card={false}
      area="Plataforma · solo dirección"
      title="Centro de control"
      description="Lo que Nexara encontró, lo que hizo sola y lo que espera tu decisión. Nunca cambia la base ni publica sin tu sí."
      secondaryActions={
        <Button iconStart={<RefreshIcon aria-hidden />} loading={revisando} disabled={primera} onClick={() => void cargar(true)}>
          Actualizar
        </Button>
      }
      stats={
        error && !resumen ? undefined : (
          <StatRow cols={4} ariaLabel="Cómo va Nexara">
            <Stat
              label="plataforma"
              value={!vista || salud ? (porRevisar ? `${porRevisar} por revisar` : "Todo en orden") : "—"}
              icon={porRevisar ? <WarningAmberIcon /> : <CheckIcon />}
              iconTone={!salud ? "neutral" : salud.mal ? "danger" : porRevisar ? "warning" : "success"}
              loading={primera}
              onClick={salud ? () => setAbierto({ que: "salud" }) : undefined}
              ariaLabel={salud ? `Salud de la plataforma: ${porRevisar ? `${porRevisar} por revisar` : "todo en orden"}` : undefined}
            />
            <Stat
              label={palabra(vista?.hallazgos?.length ?? 0, "regla rota", "reglas rotas")}
              value={vista?.hallazgos && !vigilanteApagado ? vista.hallazgos.length : "—"}
              icon={<WarningAmberIcon />}
              iconTone={vista?.hallazgos?.length ? "warning" : "neutral"}
              onClick={vista?.hallazgos?.length && !vigilanteApagado ? () => irALista("que-encontro") : undefined}
              loading={primera}
            />
            <Stat
              label={palabra(vista?.esperas.filas.length ?? 0, "espera tu decisión", "esperan tu decisión")}
              value={vista?.esperas.filas.length ?? "—"}
              icon={<ScheduleIcon />}
              iconTone={vista?.esperas.filas.length ? "warning" : "neutral"}
              onClick={vista?.esperas.filas.length ? () => irALista("espera-tu-decision") : undefined}
              loading={primera}
            />
            <Stat
              label={palabra(cuantas("observar"), "regla aprendiendo", "reglas aprendiendo")}
              value={vista ? cuantas("observar") : "—"}
              icon={<BarChartIcon />}
              iconTone="info"
              loading={primera}
              onClick={
                vista
                  ? () => {
                      setFiltro("observar");
                      reglasRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
                    }
                  : undefined
              }
            />
          </StatRow>
        )
      }
    >
      {error && !resumen ? (
        <EmptyState
          tone="danger"
          title="No se pudo abrir el Centro de control"
          description={error.message}
          action={<Button variant="primary" loading={cargando} onClick={reintentar}>Reintentar</Button>}
        />
      ) : (
        <>
          {error ? (
            <Alert tone="warning" className={s.aviso} action={<Button size="sm" loading={cargando} onClick={reintentar}>Reintentar</Button>}>
              No se pudo actualizar. Se ve lo de las {horaCorta(resumen!.generadoAt)}.
            </Alert>
          ) : null}

          <div className={s.tarjetas}>
            <Tarjeta icono={<SearchIcon />} tono="info" id="que-encontro" titulo="¿Qué encontró?" cargando={primera}>
              {!vista ? null : (
                <>
                  <Lista
                    vacio={
                      resumen && !resumen.hallazgos.ok ? null : vigilanteApagado ? (
                        <>
                          El vigilante de datos está apagado. <LinkButton onClick={() => setAbierto({ que: "regla", clave: VIGILANTE })}>Prenderlo</LinkButton>
                        </>
                      ) : (
                        `Las ${revision?.reglas.length ?? ""} reglas de los datos se cumplen.`
                      )
                    }
                    otros={(n) => `Ver ${palabra(n, "la otra", `las otras ${n}`)}`}
                  >
                    {[
                      ...caidas.map((f) => <Fila key={`salud-${f.id}`} tono="mal" titulo={f.titulo} detalle={f.detalle} onAbrir={() => setAbierto({ que: "salud" })} />),
                      ...(vista.hallazgos ?? []).map((h) => (
                        <Fila key={h.id} tono={h.tono} titulo={h.titulo} detalle={h.detalle} oculto={h.importante ? "Importante." : undefined} onAbrir={() => setAbierto({ que: "hallazgo", id: h.id })} />
                      )),
                    ]}
                  </Lista>
                  {resumen && !resumen.hallazgos.ok ? <Caido texto={resumen.hallazgos.error} cargando={cargando} onReintentar={reintentar} /> : null}
                  {revision?.revisadoAt && (encontradas > 0 || !vigilanteApagado) ? (
                    <p className={s.pie}>
                      Revisado a las {horaCorta(revision.revisadoAt)}
                      {revision.sinDato ? ` · ${contar(revision.sinDato, "regla")} sin poder leer` : ""}
                    </p>
                  ) : null}
                </>
              )}
            </Tarjeta>

            <Tarjeta icono={<BoltIcon />} tono="ok" titulo="¿Qué hizo sola?" cargando={primera}>
              {!resumen ? null : resumen.hizo.ok ? (
                <>
                  <Lista vacio="Nada en las últimas 24 horas." otros={(n) => `Ver ${palabra(n, "la otra", `las otras ${n}`)}`}>
                    {resumen.hizo.datos.cosas.map((c) => (
                      <Fila key={c.clave} tono="ok" titulo={c.titulo} detalle={c.detalle} href={c.ruta ?? undefined} />
                    ))}
                  </Lista>
                  {resumen.hizo.datos.cosas.length ? <p className={s.pie}>En las últimas {resumen.hizo.datos.horas} horas</p> : null}
                </>
              ) : (
                <Caido texto={resumen.hizo.error} cargando={cargando} onReintentar={reintentar} />
              )}
            </Tarjeta>

            <Tarjeta icono={<FlagOutlinedIcon />} tono="aviso" id="espera-tu-decision" titulo="¿Qué espera tu decisión?" cargando={primera}>
              {!vista ? null : (
                <>
                  <Lista vacio={vista.esperas.faltan ? null : "Nada espera tu decisión."} otros={(n) => `Ver ${palabra(n, "la otra", `las otras ${n}`)}`}>
                    {vista.esperas.filas.map((e) => (
                      <Fila
                        key={e.clave}
                        tono={e.tono}
                        titulo={e.titulo}
                        detalle={e.detalle}
                        href={e.regla && filas.some((f) => f.clave === e.regla) ? undefined : (e.ruta ?? undefined)}
                      >
                        {e.regla && filas.some((f) => f.clave === e.regla) ? (
                          <>
                            <Button size="sm" onClick={() => setAbierto({ que: "regla", clave: e.regla! })} aria-label={`Ver cómo va: ${e.titulo}`}>
                              Ver cómo va
                            </Button>
                            <Button size="sm" variant="primary" onClick={() => setAbierto({ que: "regla", clave: e.regla!, hacia: "activo" })} aria-label={`Activar: ${e.titulo}`}>
                              Activar
                            </Button>
                          </>
                        ) : null}
                      </Fila>
                    ))}
                  </Lista>
                  {vista.esperas.faltan ? <Caido texto="No se pudo leer todo lo que espera tu decisión." cargando={cargando} onReintentar={reintentar} /> : null}
                </>
              )}
            </Tarjeta>
          </div>

          <section ref={reglasRef} className={s.reglas} aria-labelledby="titulo-reglas">
            <header className={s.cabezaReglas}>
              <h2 id="titulo-reglas" className={s.tituloReglas}>
                Reglas
              </h2>
              <span>Cuánto hace Nexara sola</span>
            </header>
            {!vista ? (
              <SkeletonRows rows={4} label="Cargando las reglas" />
            ) : (
              <>
                <FilterChips ariaLabel="Posición de las reglas" className={s.chips}>
                  <FilterChip active={filtro === "todas"} count={filas.length} onClick={() => setFiltro("todas")}>
                    Todas
                  </FilterChip>
                  {(["activo", "observar", "apagado"] as const).map((p) => (
                    <FilterChip key={p} active={filtro === p} count={cuantas(p)} onClick={() => setFiltro(p)}>
                      {{ activo: "Activas", observar: "Aprendiendo", apagado: "Apagadas" }[p]}
                    </FilterChip>
                  ))}
                </FilterChips>
                {vista.reglas.faltan ? <Caido texto="No se pudieron leer todas las reglas." cargando={cargando} onReintentar={reintentar} /> : null}
                {cortadas.length ? (
                  <ul className={s.lista} aria-label="Reglas">
                    {cortadas.map((f) => (
                      <li key={f.clave}>
                        <button type="button" className={s.regla} onClick={() => setAbierto({ que: "regla", clave: f.clave })}>
                          <span className={s.textos}>
                            <strong>{f.titulo}</strong>
                            <span>{f.descripcion}</span>
                          </span>
                          <span className={s.estado}>
                            {f.cuando ? <span className={s.cuando}>{f.cuando}</span> : null}
                            <InsigniaPosicion posicion={f.posicion} />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : vista.reglas.faltan ? null : (
                  <p className={s.nada}>Ninguna regla está {filtro === "todas" ? "en la lista" : PALABRA_POSICION[filtro as Posicion].toLowerCase()}.</p>
                )}
                {cortadas.length < visibles.length ? (
                  <Button className={s.masReglas} onClick={() => setTodas(true)}>
                    Ver las otras {visibles.length - cortadas.length}
                  </Button>
                ) : null}
              </>
            )}
          </section>

          {resumen?.reglas.ok || resumen?.funciones.ok ? (
            <section className={s.rojo} data-oprimido={vista?.reglas.botonRojo ? "" : undefined} aria-label="Reglas nuevas">
              <span className={s.rojoIcono} aria-hidden="true">
                {vista?.reglas.botonRojo ? <PlayArrowIcon /> : <PauseIcon />}
              </span>
              <div className={s.textos}>
                <strong>{vista?.reglas.botonRojo ? "Las reglas nuevas están apagadas" : "Apagar reglas nuevas"}</strong>
                <span>
                  {vista?.reglas.botonRojo
                    ? "Ninguna actúa ni cuenta. Al prenderlas, cada una vuelve a donde estaba."
                    : "Si algo se ve raro, ninguna regla nueva actúa ni cuenta. Lo demás sigue igual y se vuelve a prender con un toque."}
                </span>
              </div>
              <Button variant={vista?.reglas.botonRojo ? "primary" : undefined} onClick={() => pedirBotonRojo(!vista?.reglas.botonRojo)}>
                {vista?.reglas.botonRojo ? "Volver a prender" : "Apagar"}
              </Button>
            </section>
          ) : null}
        </>
      )}

      {abierto?.que === "regla" && reglaAbierta ? (
        <CajonRegla
          key={`${reglaAbierta.clave}-${abierto.hacia ?? ""}`}
          regla={reglaAbierta}
          hacia={abierto.hacia}
          botonRojo={vista?.reglas.botonRojo ?? false}
          onMover={mover}
          onCerrar={() => setAbierto(null)}
        />
      ) : null}
      {hallazgoAbierto && revision ? (
        <CajonHallazgo
          key={hallazgoAbierto.id}
          regla={hallazgoAbierto}
          revision={revision}
          token={token}
          onCambio={() => void cargar()}
          onVerMemoria={() => setAbierto({ que: "regla", clave: MEMORIA })}
          onCerrar={() => setAbierto(null)}
        />
      ) : null}
      {abierto?.que === "salud" && salud ? <CajonSalud filas={salud.filas} onCerrar={() => setAbierto(null)} /> : null}
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </ModulePage>
  );
}

function Tarjeta({ icono, tono, titulo, cargando, id, children }: { id?: string; icono: ReactNode; tono: "info" | "ok" | "aviso"; titulo: string; cargando: boolean; children: ReactNode }) {
  return (
    <section id={id} className={s.tarjeta} aria-label={titulo}>
      <header className={s.cabeza}>
        <span className={s.icono} data-tono={tono} aria-hidden="true">
          {icono}
        </span>
        <h2 className={s.titulo}>{titulo}</h2>
      </header>
      {cargando ? <SkeletonRows rows={3} label={`Cargando: ${titulo}`} /> : children}
    </section>
  );
}

/** Los primeros renglones y, si hay más, un botón que enseña el resto en el mismo lugar. */
function Lista({ children, vacio, otros }: { children: ReactNode[]; vacio: ReactNode; otros: (n: number) => string }) {
  const [todos, setTodos] = useState(false);
  if (!children.length) return vacio ? <p className={s.vacio}>{vacio}</p> : null;
  // Uno solo escondido ocupa lo mismo que el botón: se enseña.
  const visibles = todos || children.length <= EN_TARJETA + 1 ? children : children.slice(0, EN_TARJETA);
  return (
    <>
      <ul className={s.filas}>{visibles}</ul>
      {visibles.length < children.length ? (
        <LinkButton className={s.mas} onClick={() => setTodos(true)}>
          {otros(children.length - visibles.length)}
        </LinkButton>
      ) : null}
    </>
  );
}

function Fila({
  tono,
  titulo,
  detalle,
  oculto,
  href,
  onAbrir,
  children,
}: {
  tono: TonoFila | "ok";
  titulo: string;
  detalle: string;
  /** Lo que el color del punto dice, para quien no lo ve. */
  oculto?: string;
  href?: string;
  onAbrir?: () => void;
  children?: ReactNode;
}) {
  const textos = (
    <>
      <span className={s.punto} data-tono={tono} aria-hidden="true" />
      <span className={s.textos}>
        <strong>
          {oculto ? <span className="ui-sr-only">{oculto} </span> : null}
          {titulo}
        </strong>
        {detalle ? <span>{detalle}</span> : null}
      </span>
    </>
  );
  return (
    <li>
      {onAbrir ? (
        <button type="button" className={s.fila} onClick={onAbrir}>
          {textos}
        </button>
      ) : href ? (
        <Link className={s.fila} href={href}>
          {textos}
        </Link>
      ) : (
        <div className={s.fila}>{textos}</div>
      )}
      {children ? <div className={s.acciones}>{children}</div> : null}
    </li>
  );
}

function Caido({ texto, cargando, onReintentar }: { texto: string; cargando: boolean; onReintentar: () => void }) {
  return (
    <Alert tone="warning" role="status" className={s.caido} action={<Button size="sm" loading={cargando} onClick={onReintentar}>Reintentar</Button>}>
      {texto}
    </Alert>
  );
}
