"use client";

/**
 * Reuniones (maqueta del 24-12-2026): lo que pasa ahora, la agenda por día y, al lado, la minuta con sus acuerdos por
 * aprobar. Pestañas: Agenda, Minutas (lo que ya pasó) y Llamadas. Los botones salen de `acceso`, lo que la API de verdad
 * le deja hacer a quien mira; solo ven una reunión quienes estuvieron, sus jefes y Dirección.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import CallOutlinedIcon from "@mui/icons-material/CallOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import FiberManualRecordRoundedIcon from "@mui/icons-material/FiberManualRecordRounded";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import {
  Alert,
  Button,
  EmptyState,
  FilterChip,
  FilterChips,
  LinkButton,
  ListaDeTarjetas,
  MaestroDetalle,
  ModulePage,
  SearchInput,
  Segmented,
  SkeletonRows,
  Stat,
  StatRow,
  useConDetalle,
} from "@/components/base";
import { useGrabacionActiva } from "@/components/reuniones/GrabacionProvider";
import { useUser } from "@/components/UserContext";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import { listMeetings, tableroReuniones, type MeetingRow, type TableroReuniones } from "@/lib/meetings-api";
import { contar } from "@/lib/plural";
import { useFiltrosEnUrl } from "@/lib/regreso";
import { FILTROS_MINUTAS, buscarReuniones, claveDia, porDia, primeraQueImporta, type FiltroMinutas } from "@/lib/reuniones-tablero";
import AcuerdosAbiertos from "./_piezas/AcuerdosAbiertos";
import Ahora from "./_piezas/Ahora";
import type { PersonaDelEquipo } from "./_piezas/Comunes";
import Convocar from "./_piezas/Convocar";
import FilaReunion from "./_piezas/FilaReunion";
import Lecciones from "./_piezas/Lecciones";
import Llamadas from "./_piezas/Llamadas";
import PanelReunion from "./_piezas/PanelReunion";
import QuienesEstan from "./_piezas/QuienesEstan";
import useGrabar from "./_piezas/useGrabar";
import s from "./_piezas/tablero.module.css";

type Vista = "agenda" | "minutas" | "llamadas";
const VISTAS: Array<{ id: Vista; label: string }> = [
  { id: "agenda", label: "Agenda" },
  { id: "minutas", label: "Minutas" },
  { id: "llamadas", label: "Llamadas" },
];
type Dialogo = "convocar" | "presentes" | "acuerdos" | "acuerdos-tarde" | "lecciones";

/** La API corta la lista aquí: si llega llena, hay más antiguas. */
const TOPE_LISTA = 200;
const EN_CURSO_MS = 10_000;
const QUIETO_MS = 60_000;

const idDeUrl = (): number | null => {
  const q = new URLSearchParams(window.location.search);
  // `videollamada` llega del aviso del teléfono; `reunion`, de la barra de grabación y de la ficha del proyecto.
  const id = Number(q.get("id") ?? q.get("reunion") ?? q.get("videollamada"));
  return Number.isInteger(id) && id > 0 ? id : null;
};
/** Deja la reunión abierta en la URL. En el teléfono agrega un paso: «atrás» regresa a la lista. */
const ponerIdEnUrl = (id: number | null, nuevoPaso: boolean) => {
  const url = new URL(window.location.href);
  for (const k of ["reunion", "videollamada"]) url.searchParams.delete(k);
  if (id) url.searchParams.set("id", String(id));
  else url.searchParams.delete("id");
  const destino = url.pathname + url.search;
  if (nuevoPaso) window.history.pushState(window.history.state, "", destino);
  else window.history.replaceState(window.history.state, "", destino);
};

export default function ReunionesPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const yo = Number(user?.id) || 0;
  const conDetalle = useConDetalle();

  const [tablero, setTablero] = useState<TableroReuniones | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>("agenda");
  const [filtro, setFiltro] = useState<FiltroMinutas>("todas");
  const [buscar, setBuscar] = useState("");
  const [minutas, setMinutas] = useState<MeetingRow[] | null>(null);
  const [hayMas, setHayMas] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [elegida, setElegida] = useState<number | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [version, setVersion] = useState(0);
  const peticion = useRef(0);

  const hoy = tablero?.hoy ?? "";
  const convoca = Boolean(tablero?.acceso.convocar);
  const personas = usePersonas(token, convoca, user);

  // ── Lo que trae la URL ──────────────────────────────────────────────────
  useFiltrosEnUrl({ tab: vista === "agenda" ? null : vista, ver: filtro === "todas" ? null : filtro, q: buscar }, (leidos) => {
    if (VISTAS.some((v) => v.id === leidos.tab)) setVista(leidos.tab as Vista);
    if (FILTROS_MINUTAS.some((f) => f.id === leidos.ver)) setFiltro(leidos.ver as FiltroMinutas);
    if (leidos.q) setBuscar(leidos.q);
    // Enlaces de antes: eran pestañas.
    if (leidos.tab === "lecciones") setDialogo("lecciones");
    if (leidos.tab === "vencidos") setDialogo("acuerdos-tarde");
    if (leidos.tab === "mios") setDialogo("acuerdos");
  });
  useEffect(() => {
    setElegida(idDeUrl());
    const alRegresar = () => setElegida(idDeUrl());
    window.addEventListener("popstate", alRegresar);
    return () => window.removeEventListener("popstate", alRegresar);
  }, []);

  // ── Carga ───────────────────────────────────────────────────────────────
  const cargarTablero = useCallback(async () => {
    if (!token) return;
    const n = ++peticion.current;
    try {
      const t = await tableroReuniones(token);
      if (n !== peticion.current) return;
      setTablero(t);
      setError(null);
    } catch (e) {
      if (n === peticion.current) setError(formatApiError(e, "No se pudieron cargar las reuniones."));
    }
  }, [token]);

  const cargarMinutas = useCallback(async () => {
    if (!token || !hoy) return;
    try {
      const filas = await listMeetings(token, { hasta: hoy });
      setMinutas((prev) => {
        const corte = filas.length ? claveDia(filas.at(-1)!.fecha) : "";
        const ids = new Set(filas.map((f) => f.id));
        // Refrescar no tira las antiguas que ya se pidieron.
        return [...filas, ...(prev ?? []).filter((f) => !ids.has(f.id) && claveDia(f.fecha) <= corte)];
      });
      setHayMas((antes) => antes || filas.length === TOPE_LISTA);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar las minutas."));
    }
  }, [token, hoy]);

  const pedirMas = async () => {
    const ultima = minutas?.at(-1);
    if (!ultima) return;
    setCargandoMas(true);
    try {
      const filas = await listMeetings(token, { hasta: claveDia(ultima.fecha) });
      const ids = new Set(minutas!.map((f) => f.id));
      const nuevas = filas.filter((f) => !ids.has(f.id));
      setMinutas([...minutas!, ...nuevas]);
      setHayMas(nuevas.length > 0 && filas.length === TOPE_LISTA);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar las más antiguas."));
    } finally {
      setCargandoMas(false);
    }
  };

  const refrescar = useCallback(async () => {
    setVersion((v) => v + 1);
    await Promise.all([cargarTablero(), vista === "minutas" ? cargarMinutas() : null]);
  }, [cargarTablero, cargarMinutas, vista]);

  useEffect(() => void cargarTablero(), [cargarTablero]);
  useEffect(() => {
    if (vista === "minutas") void cargarMinutas();
  }, [vista, cargarMinutas]);

  // Mientras algo pasa se mira seguido; si no, de vez en cuando. Con la pestaña escondida, nada.
  const moviendose = Boolean(tablero?.ahora.length || tablero?.agenda.some((r) => r.minuta === "ESCRIBIENDO" || r.minuta === "REPARTIENDO"));
  useEffect(() => {
    const mirar = () => {
      if (document.visibilityState === "visible") void cargarTablero();
    };
    const t = window.setInterval(mirar, moviendose ? EN_CURSO_MS : QUIETO_MS);
    document.addEventListener("visibilitychange", mirar);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", mirar);
    };
  }, [cargarTablero, moviendose]);

  // ── Elegir y grabar ─────────────────────────────────────────────────────
  const elegir = useCallback(
    (id: number | null) => {
      setElegida(id);
      ponerIdEnUrl(id, !conDetalle && id !== null);
      if (!conDetalle) window.scrollTo({ top: 0 });
    },
    [conDetalle],
  );
  const cerrar = () => {
    // Si se llegó tocando la lista, «atrás» del navegador hace lo mismo; con un enlace directo no hay a dónde.
    setElegida(null);
    ponerIdEnUrl(null, false);
  };
  /** Abrirla desde otra pestaña o un diálogo. */
  const abrir = (id: number) => {
    setDialogo(null);
    const enAgenda = tablero?.agenda.some((r) => r.id === id);
    setVista(enAgenda ? "agenda" : "minutas");
    setFiltro("todas");
    setBuscar("");
    elegir(id);
  };

  const { concluida, limpiarConcluida, descartadas } = useGrabacionActiva();
  const { grabar, empezando, grabando, tarjeta } = useGrabar(token, (id) => {
    setVista("agenda");
    elegir(id);
    void cargarTablero();
  });
  // Recién concluida (aquí o desde la barra, en otro módulo): se abre para ver cómo se escribe.
  useEffect(() => {
    if (!concluida) return;
    limpiarConcluida();
    setVista("agenda");
    elegir(concluida);
    void refrescar();
  }, [concluida, limpiarConcluida, elegir, refrescar]);
  // Detenida sin concluir: la agenda lo dice.
  const descartadasVistas = useRef(descartadas);
  useEffect(() => {
    if (descartadasVistas.current === descartadas) return;
    descartadasVistas.current = descartadas;
    void refrescar();
  }, [descartadas, refrescar]);

  // ── Lo que se ve ────────────────────────────────────────────────────────
  const agenda = tablero?.agenda ?? [];
  const ahoraDe = useMemo(() => new Map((tablero?.ahora ?? []).map((a) => [a.id, a])), [tablero]);
  // Aquí van las que ya pasaron; las de hoy que faltan están en la agenda.
  const pasadas = useMemo(() => (minutas ?? []).filter((r) => r.minuta || r.estado !== "PROGRAMADA" || claveDia(r.fecha) < hoy), [minutas, hoy]);
  const encontradas = useMemo(() => buscarReuniones(pasadas, buscar), [pasadas, buscar]);
  const activo = FILTROS_MINUTAS.find((f) => f.id === filtro)!;
  const enLista = vista === "minutas" ? encontradas.filter(activo.pasa) : agenda;
  // Sin elegir, en computadora se abre la que más importa. Se queda esa aunque la lista cambie: al aprobarla dejaría de ser
  // la primera y se cerraría sin decir cómo salió.
  const sugerida = useRef<{ clave: string; id: number | null }>({ clave: "", id: null });
  const clave = `${vista}|${filtro}|${buscar}`;
  if (sugerida.current.clave !== clave || sugerida.current.id === null) {
    sugerida.current = { clave, id: (vista === "minutas" ? enLista[0] : primeraQueImporta(agenda))?.id ?? null };
  }
  const abierta = elegida ?? (conDetalle ? sugerida.current.id : null);
  const filaAbierta = [...agenda, ...(minutas ?? [])].find((r) => r.id === abierta);
  const deOtrosDias = Math.max(0, (tablero?.cifras.minutasPorAprobar ?? 0) - agenda.filter((r) => r.minuta === "POR_APROBAR").length);

  const cambiarVista = (v: Vista) => {
    setVista(v);
    elegir(null);
  };
  const verPorAprobar = () => {
    setBuscar("");
    setFiltro("por-aprobar");
    cambiarVista("minutas");
  };

  const panel =
    abierta && token && tablero ? (
      <PanelReunion
        key={abierta}
        token={token}
        id={abierta}
        hoy={hoy}
        version={`${version}|${filaAbierta?.estado ?? ""}|${filaAbierta?.minuta ?? ""}|${filaAbierta?.enCurso ? 1 : 0}|${filaAbierta?.acuerdos ?? ""}`}
        personas={personas}
        grabando={grabando}
        onGrabar={(q) => void grabar(q)}
        onCambio={refrescar}
      />
    ) : null;

  const nueva = convoca ? (
    <Button variant="primary" iconStart={<AddRoundedIcon aria-hidden />} onClick={() => setDialogo("convocar")}>
      Nueva reunión
    </Button>
  ) : null;
  const dia = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "short", timeZone: "America/Mexico_City" })
    .format(new Date())
    .replace(/[.,]/g, "")
    .replace(" de ", " ");

  const dialogos = (
    <>
      {dialogo === "convocar" ? (
        <Convocar
          token={token}
          personas={personas}
          onCerrar={() => setDialogo(null)}
          onListo={async (id) => {
            setVista("agenda");
            elegir(id);
            await refrescar();
          }}
        />
      ) : null}
      {dialogo === "presentes" ? (
        <QuienesEstan
          personas={personas}
          yo={yo}
          onCerrar={() => setDialogo(null)}
          onEmpezar={(presentes) => {
            setDialogo(null);
            void grabar({ presentes });
          }}
        />
      ) : null}
      {dialogo === "acuerdos" || dialogo === "acuerdos-tarde" ? (
        <AcuerdosAbiertos
          token={token}
          inicial={dialogo === "acuerdos-tarde" ? "tarde" : "todos"}
          onCerrar={() => setDialogo(null)}
          onAbrirReunion={abrir}
          onCambio={() => void refrescar()}
        />
      ) : null}
      {dialogo === "lecciones" ? <Lecciones token={token} onCerrar={() => setDialogo(null)} onAbrirReunion={abrir} /> : null}
      {tarjeta}
    </>
  );

  // En el teléfono la reunión ocupa la pantalla; «atrás» regresa a la lista donde se quedó.
  if (!conDetalle && elegida && vista !== "llamadas") {
    return (
      <div className={s.columna}>
        <span>
          <Button iconStart={<ArrowBackRoundedIcon aria-hidden />} onClick={cerrar}>
            Reuniones
          </Button>
        </span>
        <div className={s.suelto}>{panel ?? <SkeletonRows rows={5} label="Abriendo la reunión" />}</div>
        {dialogos}
      </div>
    );
  }

  return (
    <ModulePage
      card={false}
      area={`Reuniones · ${dia}`}
      title="Reuniones y minutas"
      secondaryActions={
        <>
          <Segmented items={VISTAS} value={vista} onChange={cambiarVista} ariaLabel="Qué se ve" />
          {convoca ? (
            <Button
              iconStart={<FiberManualRecordRoundedIcon aria-hidden sx={{ color: "var(--ui-danger)" }} />}
              loading={empezando}
              disabled={grabando !== null}
              onClick={() => setDialogo("presentes")}
            >
              {grabando !== null ? "Grabando" : "Grabar"}
            </Button>
          ) : null}
        </>
      }
      primaryAction={nueva}
      stats={
        !tablero && error ? null : (
          <StatRow cols={!tablero || convoca ? 4 : 3} ariaLabel="Las reuniones de hoy">
            <Stat
              label={tablero?.cifras.reunionesHoy === 1 ? "reunión hoy" : "reuniones hoy"}
              value={tablero?.cifras.reunionesHoy ?? 0}
              loading={!tablero}
              icon={<VideocamOutlinedIcon />}
              iconTone="violet"
              onClick={() => cambiarVista("agenda")}
              ariaLabel="Ver la agenda"
            />
            <Stat
              label={tablero?.cifras.llamadasAtendidasHoy === 1 ? "llamada atendida" : "llamadas atendidas"}
              value={tablero?.cifras.llamadasAtendidasHoy ?? 0}
              loading={!tablero}
              icon={<CallOutlinedIcon />}
              iconTone="success"
              onClick={() => cambiarVista("llamadas")}
              ariaLabel="Ver las llamadas"
            />
            {!tablero || convoca ? (
              <Stat
                label={tablero?.cifras.minutasPorAprobar === 1 ? "minuta por aprobar" : "minutas por aprobar"}
                value={tablero?.cifras.minutasPorAprobar ?? 0}
                loading={!tablero}
                icon={<DescriptionOutlinedIcon />}
                iconTone="warning"
                pressed={vista === "minutas" && filtro === "por-aprobar"}
                onClick={verPorAprobar}
                ariaLabel="Ver las minutas por aprobar"
              />
            ) : null}
            <Stat
              label={tablero?.cifras.acuerdosAbiertos === 1 ? "acuerdo abierto" : "acuerdos abiertos"}
              value={tablero?.cifras.acuerdosAbiertos ?? 0}
              loading={!tablero}
              icon={<FactCheckOutlinedIcon />}
              iconTone="info"
              onClick={() => setDialogo("acuerdos")}
              ariaLabel="Ver los acuerdos abiertos"
            />
          </StatRow>
        )
      }
      before={
        error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void refrescar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null
      }
    >
      {!tablero ? (
        error ? null : (
          <SkeletonRows rows={6} label="Cargando las reuniones" />
        )
      ) : vista === "llamadas" ? (
        <Llamadas token={token} yo={yo} hoy={hoy} version={version} onVerMinuta={abrir} />
      ) : (
        <MaestroDetalle etiqueta="La reunión elegida" className={s.maestro} detalle={conDetalle ? panel : null}>
          <div className={s.columna}>
            {vista === "agenda" ? (
              <>
                {tablero.ahora.map((a) => (
                  <Ahora key={a.id} a={a} token={token} onCambio={cargarTablero} onAbrir={() => elegir(a.id)} />
                ))}
                {convoca && deOtrosDias ? (
                  <Alert tone="warning" action={<LinkButton onClick={verPorAprobar}>Verlas</LinkButton>}>
                    {contar(deOtrosDias, "minuta de otro día está por aprobar", "minutas de otros días están por aprobar")}.
                  </Alert>
                ) : null}
                {porDia(agenda, hoy).map((dia) => (
                  <Grupo key={dia.clave} titulo={dia.titulo} filas={dia.filas} hoy={hoy} ahoraDe={ahoraDe} abierta={abierta} onElegir={elegir} />
                ))}
                {agenda.length ? null : (
                  <EmptyState
                    titleAs="h2"
                    icon={<VideocamOutlinedIcon aria-hidden />}
                    title="Nada en la agenda"
                    description={
                      convoca
                        ? "Convoca una reunión o graba la que está pasando: al concluir, NEXARA escribe la minuta."
                        : "Cuando te convoquen a una reunión, aparece aquí."
                    }
                    action={nueva ?? <Button onClick={() => cambiarVista("minutas")}>Ver las que ya pasaron</Button>}
                  />
                )}
              </>
            ) : !minutas ? (
              error ? null : (
                <SkeletonRows rows={6} label="Cargando las minutas" />
              )
            ) : (
              <>
                <FilterChips ariaLabel="Filtrar minutas">
                  {FILTROS_MINUTAS.map((f) => {
                    const n = encontradas.filter(f.pasa).length;
                    if (!n && f.id !== "todas" && f.id !== filtro) return null;
                    return (
                      <FilterChip
                        key={f.id}
                        active={f.id === filtro}
                        count={n}
                        dot={f.id === "por-aprobar" ? "warning" : undefined}
                        onClick={() => {
                          setFiltro(f.id);
                          elegir(null);
                        }}
                      >
                        {f.label}
                      </FilterChip>
                    );
                  })}
                </FilterChips>
                <div className={s.busca}>
                  <SearchInput
                    value={buscar}
                    onChange={(e) => setBuscar(e.target.value)}
                    placeholder="Título, proyecto, cliente o persona"
                    aria-label="Buscar reunión"
                  />
                </div>
                {porDia(enLista, hoy).map((dia) => (
                  <Grupo key={dia.clave} titulo={dia.titulo} filas={dia.filas} hoy={hoy} ahoraDe={ahoraDe} abierta={abierta} onElegir={elegir} />
                ))}
                {enLista.length ? null : (
                  <EmptyState
                    titleAs="h2"
                    tone={filtro === "por-aprobar" && !buscar ? "success" : "neutral"}
                    title={
                      buscar.trim()
                        ? `Nada coincide con «${buscar.trim()}»`
                        : filtro === "por-aprobar"
                          ? "Ninguna minuta por aprobar"
                          : pasadas.length
                            ? "Ninguna con este filtro"
                            : "Aún no hay reuniones"
                    }
                    action={
                      buscar.trim() || filtro !== "todas" ? (
                        <Button
                          onClick={() => {
                            setBuscar("");
                            setFiltro("todas");
                          }}
                        >
                          Ver todas
                        </Button>
                      ) : undefined
                    }
                  />
                )}
                <div className={s.renglon}>
                  {hayMas ? (
                    <Button loading={cargandoMas} onClick={() => void pedirMas()}>
                      Ver más antiguas
                    </Button>
                  ) : null}
                  <LinkButton onClick={() => setDialogo("lecciones")}>Lecciones aprendidas</LinkButton>
                </div>
              </>
            )}
          </div>
        </MaestroDetalle>
      )}
      {dialogos}
    </ModulePage>
  );
}

function Grupo({
  titulo,
  filas,
  hoy,
  ahoraDe,
  abierta,
  onElegir,
}: {
  titulo: string;
  filas: MeetingRow[];
  hoy: string;
  ahoraDe: Map<number, TableroReuniones["ahora"][number]>;
  abierta: number | null;
  onElegir: (id: number) => void;
}) {
  return (
    <section className={s.grupo}>
      <h2 className={s.rotulo}>{titulo}</h2>
      <ListaDeTarjetas etiqueta={`Reuniones · ${titulo}`}>
        {filas.map((r) => (
          <FilaReunion key={r.id} r={r} hoy={hoy} ahora={ahoraDe.get(r.id)} activa={r.id === abierta} onElegir={() => onElegir(r.id)} />
        ))}
      </ListaDeTarjetas>
    </section>
  );
}

/**
 * El equipo, para convocar y para asignar acuerdos. Sale de los compañeros del chat (todo el personal activo, con foto):
 * la lista de usuarios es de administración y a quien convoca sin administrar le respondía 403 (07-12). Se suma quien mira.
 */
function usePersonas(token: string, hacenFalta: boolean, user: ReturnType<typeof useUser>["user"]): PersonaDelEquipo[] {
  const [personas, setPersonas] = useState<PersonaDelEquipo[]>([]);
  const id = Number(user?.id) || 0;
  const nombre = user?.nombre || user?.email || "Yo";
  const foto = user?.avatarUrl ?? null;
  useEffect(() => {
    if (!token || !hacenFalta) return;
    let vivo = true;
    erpFetch<PersonaDelEquipo[]>("chat/colleagues?todos=1", token)
      .then((lista) => {
        if (!vivo) return;
        const otros = (Array.isArray(lista) ? lista : [])
          .filter((u) => u.id !== id)
          .map((u) => ({ id: u.id, nombre: u.nombre, avatarUrl: u.avatarUrl ?? null }));
        setPersonas([...(id ? [{ id, nombre, avatarUrl: foto }] : []), ...otros].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")));
      })
      .catch(() => {
        /* El diálogo dice que no se pudo cargar; lo demás sigue sirviendo. */
      });
    return () => {
      vivo = false;
    };
  }, [token, hacenFalta, id, nombre, foto]);
  return personas;
}
