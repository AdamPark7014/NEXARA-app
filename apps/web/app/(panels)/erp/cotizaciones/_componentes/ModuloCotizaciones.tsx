"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import BarChartRoundedIcon from "@mui/icons-material/BarChartRounded";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import InsertDriveFileOutlinedIcon from "@mui/icons-material/InsertDriveFileOutlined";
import {
  Alert,
  Button,
  ButtonLink,
  EmptyState,
  FilterChip,
  FilterChips,
  FranjaSecciones,
  FranjaVertiente,
  InfoPopover,
  LinkButton,
  MaestroDetalle,
  ModulePage,
  SkeletonRows,
  Stat,
  StatRow,
  useConDetalle,
  useFilaAbierta,
} from "@/components/base";
import EntradaAReportes, { usePuedeVerReportes } from "@/components/reportes/EntradaAReportes";
import { useUser } from "@/components/UserContext";
import BarraMasiva from "@/components/cotizaciones/BarraMasiva";
import { BarraDeBusqueda, Paginador } from "@/components/cotizaciones/ControlesDeLista";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import DialogoMasivo from "@/components/cotizaciones/DialogoMasivo";
import { Ico } from "@/components/cotizaciones/iconos";
import ListaCotizaciones, { tonoDeInsignia } from "@/components/cotizaciones/ListaCotizaciones";
import {
  ESTADOS,
  ESTADO_LABEL,
  SECCIONES,
  SECCION_LABEL,
  SEGMENTOS,
  listarTodasLasCotizaciones,
  resumenDeCotizaciones,
  type CotizacionRow,
  type AreaDeCotizacion,
  type EstadoCotizacion,
  type ResumenCotizaciones,
  type SeccionCotizacion,
} from "@/lib/cotizaciones-api";
import {
  PENDIENTES,
  PLAZOS_RESPALDO,
  SIN_FILTROS,
  agrupar,
  contarPorEstado,
  contarPorSeccion,
  esAgrupacion,
  esOrden,
  esPeriodo,
  esSeccion,
  ganadasSinProyecto,
  guardarOrdenDeLista,
  juntarPorArea,
  montoCompacto,
  ordenar,
  pasaFiltros,
  responsablesDe,
  seccionDe,
  sumarImportes,
  textoDeMargen,
  textoDeSuma,
  type Agrupacion,
  type FiltrosLista,
  type Orden,
  type Pendiente,
} from "@/lib/cotizaciones-lista";
import { partesDelFolio } from "@/lib/cotizacion-folio";
import type { AccionMasiva } from "@/lib/cotizaciones-masivo";
import { formatApiError } from "@/lib/erp-api";
import { seccionesDeComercial, seccionesDeProyectos, seccionesDeServicios } from "@/lib/secciones-de-area";
import { useFiltrosEnUrl } from "@/lib/regreso";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import FolioExplicado from "../_editor/FolioExplicado";
import PanelCotizacion from "./PanelCotizacion";
import controles from "@/components/cotizaciones/cotizaciones.module.css";
import s from "../cotizaciones.module.css";

const POR_PAGINA = 100;
/** Metas de respaldo mientras llega el resumen (o si la API todavía no lo trae). */
const META = 20;

/** Todas juntas (separadas por área) o solo las de una. */
type Seccion = "TODAS" | SeccionCotizacion;

const SIN_NADA: Record<SeccionCotizacion, string> = {
  SIN_DESTINO: "Todas dicen ya si son de Proyectos, Servicios o Comercial.",
  PROYECTO: "Aquí salen las de obra e instalación, tengan ya su proyecto o no.",
  SERVICIO: "Aquí salen las de clientes de servicio.",
  OPERATIVO: "Aquí salen las de suministro de equipo.",
};

function alternar<T>(previo: ReadonlySet<T>, valor: T): ReadonlySet<T> {
  const siguiente = new Set(previo);
  if (!siguiente.delete(valor)) siguiente.add(valor);
  return siguiente;
}

/** La franja de la sala, con sus otras secciones. */
function FranjaDeSala({ sala, cuantas }: { sala: AreaDeCotizacion; cuantas: number | null }) {
  const { user } = useUser();
  const de = { aqui: "cotizaciones" as const, cuentas: { cotizaciones: cuantas } };
  if (sala === "PROYECTO") return <FranjaVertiente clave="proyectos" activa="cotizaciones" secciones={seccionesDeProyectos(user, de)} />;
  if (sala === "SERVICIO") return <FranjaVertiente clave="servicios" activa="cotizaciones" secciones={seccionesDeServicios(user, de)} />;
  return <FranjaVertiente clave="comercial" activa="cotizaciones" secciones={seccionesDeComercial(user, de)} />;
}

const RUTA_DE_SALA: Record<AreaDeCotizacion, string> = {
  PROYECTO: "/erp/proyectos/cotizaciones",
  SERVICIO: "/erp/servicios/cotizaciones",
  OPERATIVO: "/erp/operativo/cotizaciones",
};

/**
 * Cotizaciones (Adam, 30-12-2026: «en cada destino deben venir las propias y en el módulo de puras cotizaciones es de todas
 * divididas»). Sin `sala` es el módulo entero, separado por sección; con ella, solo las de esa área, dentro de su sala.
 */
export default function ModuloCotizaciones({ sala }: { sala?: AreaDeCotizacion }) {
  const { token } = useUser();
  const router = useRouter();
  const conDetalle = useConDetalle();
  const enTelefono = useAnchoMenorQue(601);
  const compacto = useAnchoMenorQue(1024);
  const puedeVerReportes = usePuedeVerReportes();
  const [seccion, setSeccion] = useState<Seccion>(sala ?? "TODAS");
  const ruta = sala ? RUTA_DE_SALA[sala] : "/erp/cotizaciones";
  const nueva = sala ? `/erp/cotizaciones/nueva?area=${sala}` : "/erp/cotizaciones/nueva";
  const importar = `${nueva}${sala ? "&" : "?"}importar=1`;
  const [recibidas, setRecibidas] = useState<CotizacionRow[] | null>(null);
  const [resumen, setResumen] = useState<ResumenCotizaciones | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [filtros, setFiltros] = useState<FiltrosLista>(SIN_FILTROS);
  const [estado, setEstado] = useState<EstadoCotizacion | null>(null);
  const [agrupa, setAgrupa] = useState<Agrupacion>("area");
  const [orden, setOrden] = useState<Orden>("recientes");
  const [pagina, setPagina] = useState(0);
  const [colapsados, setColapsados] = useState<ReadonlySet<string>>(new Set());
  const [elegida, setElegida] = useState<number | null>(null);
  /** `null` = no se está marcando. */
  const [seleccion, setSeleccion] = useState<ReadonlySet<number> | null>(null);
  const [masiva, setMasiva] = useState<AccionMasiva | null>(null);
  const buscador = useRef<HTMLInputElement>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setCargando(true);
    setError(null);
    setSinPermiso(false);
    // Las cifras son un extra: si fallan, la lista se ve igual. En una sala solo dan la meta y los plazos.
    void resumenDeCotizaciones(token)
      .then(setResumen)
      .catch(() => undefined);
    try {
      setRecibidas(await listarTodasLasCotizaciones(token));
    } catch (e) {
      // Un fallo al refrescar avisa arriba, pero NO borra lo que ya estaba en pantalla.
      if ((e as { status?: number }).status === 403) setSinPermiso(true);
      else setError(formatApiError(e, "No se pudieron cargar las cotizaciones"));
    } finally {
      setCargando(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Los avisos de Hoy llegan aquí con el filtro puesto, y al volver de una ficha siguen los tuyos.
  useFiltrosEnUrl(
    {
      q: filtros.q,
      ...(sala ? {} : { seccion: seccion === "TODAS" ? null : seccion }),
      segmento: filtros.segmento,
      estado,
      sinProyecto: filtros.soloSinProyecto ? "1" : null,
      pendiente: filtros.pendiente,
      periodo: filtros.periodo,
      resp: filtros.responsables.length ? filtros.responsables.join(",") : null,
      agrupar: agrupa === "area" ? null : agrupa,
      orden: orden === "recientes" ? null : orden,
      ver: elegida ? String(elegida) : null,
    },
    (leidos) => {
      setFiltros((f) => ({
        ...f,
        q: leidos.q ?? f.q,
        segmento: leidos.segmento && (SEGMENTOS as readonly string[]).includes(leidos.segmento) ? leidos.segmento : f.segmento,
        soloSinProyecto: Boolean(leidos.sinProyecto) || f.soloSinProyecto,
        pendiente: leidos.pendiente && leidos.pendiente in PENDIENTES ? (leidos.pendiente as Pendiente) : f.pendiente,
        periodo: esPeriodo(leidos.periodo) ? leidos.periodo : f.periodo,
        responsables: leidos.resp
          ? leidos.resp
              .split(",")
              .map(Number)
              .filter((n) => Number.isInteger(n))
          : f.responsables,
      }));
      if (!sala && esSeccion(leidos.seccion)) setSeccion(leidos.seccion);
      if (leidos.estado && (ESTADOS as readonly string[]).includes(leidos.estado)) setEstado(leidos.estado as EstadoCotizacion);
      if (esAgrupacion(leidos.agrupar)) setAgrupa(leidos.agrupar);
      if (esOrden(leidos.orden)) setOrden(leidos.orden);
      if (Number(leidos.ver)) setElegida(Number(leidos.ver));
    },
  );

  const cambiarFiltros = (cambio: Partial<FiltrosLista>) => setFiltros((f) => ({ ...f, ...cambio }));
  const elegirEstado = (e: EstadoCotizacion | null) => {
    setFiltros((f) => ({ ...f, soloSinProyecto: false, pendiente: null }));
    setEstado(e);
  };
  const quitarFiltros = () => {
    setFiltros(SIN_FILTROS);
    setEstado(null);
  };
  /** Una cifra de arriba: deja solo lo que cuenta, en todas las secciones. */
  const verPendientes = (cual: Pendiente) => {
    setSeccion("TODAS");
    setEstado(null);
    setFiltros({ ...SIN_FILTROS, pendiente: cual });
  };

  // «/» busca, «n» abre una nueva (fuera de campos de texto).
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.key === "/") {
        e.preventDefault();
        buscador.current?.focus();
      } else if (e.key === "n" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        router.push(nueva);
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [router, nueva]);

  // ─── Lo que se ve ────────────────────────────────────────────────────
  const todas = useMemo(() => (recibidas ?? []).filter((r) => !sala || seccionDe(r) === sala), [recibidas, sala]);
  const items = useMemo(() => (seccion === "TODAS" ? todas : todas.filter((r) => seccionDe(r) === seccion)), [todas, seccion]);
  const porSeccion = useMemo(() => contarPorSeccion(todas), [todas]);
  /** Dentro de una sola área, separar por área no dice nada. */
  const agrupaReal: Agrupacion = seccion !== "TODAS" && agrupa === "area" ? "ninguna" : agrupa;
  const meta = resumen?.meta ?? META;
  const minimo = resumen?.minimo ?? null;
  const plazos = useMemo(
    () => (resumen ? { viejo: resumen.diasBorradorViejo, seguimiento: resumen.diasSeguimiento } : PLAZOS_RESPALDO),
    [resumen],
  );
  const ahora = useMemo(() => new Date(), [items]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Lo que dejan pasar los filtros, antes del estado: las fichas cuentan sobre esto. */
  const delasFacetas = useMemo(() => items.filter((r) => pasaFiltros(r, filtros, ahora, plazos)), [items, filtros, ahora, plazos]);
  const conteo = useMemo(() => contarPorEstado(delasFacetas), [delasFacetas]);
  const visibles = useMemo(() => {
    const filas = ordenar(delasFacetas.filter((r) => !estado || r.estado === estado), orden);
    return agrupaReal === "area" ? juntarPorArea(filas) : filas;
  }, [delasFacetas, estado, orden, agrupaReal]);
  const responsables = useMemo(() => responsablesDe(items), [items]);
  const porIniciar = useMemo(() => ganadasSinProyecto(todas), [todas]);

  const paginas = Math.max(1, Math.ceil(visibles.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, paginas - 1);
  const filasDePagina = useMemo(() => visibles.slice(paginaActual * POR_PAGINA, (paginaActual + 1) * POR_PAGINA), [visibles, paginaActual]);
  const grupos = useMemo(() => agrupar(filasDePagina, agrupaReal, ahora), [filasDePagina, agrupaReal, ahora]);
  const sumaVista = useMemo(() => textoDeSuma(sumarImportes(visibles)), [visibles]);
  /** Solo cuentan las marcadas que siguen a la vista: un filtro nuevo no deja marcadas escondidas. */
  const marcadas = useMemo(() => (seleccion ? visibles.filter((r) => seleccion.has(r.id)) : []), [visibles, seleccion]);
  const enOrden = useMemo(() => grupos.flatMap((g) => g.filas), [grupos]);
  /** La que se ve al lado: la elegida o, si un filtro la quitó, la primera de la lista. */
  const { abierta, retener } = useFilaAbierta({
    activo: conDetalle && !seleccion,
    todas: items,
    visibles: elegida && visibles.some((r) => r.id === elegida) ? visibles : enOrden,
    elegida,
    filtro: JSON.stringify([seccion, estado, filtros]),
  });

  // Otra vista: se vuelve a la primera página.
  const claveDeVista = JSON.stringify([seccion, filtros, estado, orden]);
  useEffect(() => setPagina(0), [claveDeVista]);

  // La ficha del detalle dice «3 de 10» y tiene anterior y siguiente: el orden en que se ve la lista.
  useEffect(() => {
    if (recibidas) guardarOrdenDeLista(agrupar(visibles, agrupaReal, ahora).flatMap((g) => g.filas.map((r) => r.id)));
  }, [visibles, agrupaReal, ahora, recibidas]);

  const primeraCarga = cargando && recibidas === null;
  const hayFiltros = Boolean(filtros.q.trim() || estado || filtros.segmento || filtros.periodo || filtros.responsables.length || filtros.soloSinProyecto || filtros.pendiente);
  /** Vacío de verdad: cero registros, no «las cifras dieron cero». */
  const empezando = !sala && recibidas?.length === 0 && !resumen?.mes.cuantas;
  const viejos = useMemo(() => todas.filter((r) => r.necesitaRefolio).length, [todas]);
  // El ejemplo de la explicación es una cotización real con nomenclatura, si la hay.
  const ejemplo = useMemo(
    () => items.find((r) => partesDelFolio(r.folio)?.cadena.length) ?? items.find((r) => partesDelFolio(r.folio)) ?? null,
    [items],
  );
  const seguimiento = resumen?.esperanSeguimiento;
  const cuantasSeguimiento = (seguimiento?.trabajo ?? 0) + (seguimiento?.mandadas ?? 0);
  const montosDelMes = resumen?.mes.montos ?? [];

  // En el teléfono cada fila ya dice «Falta crear el proyecto» o «Folio viejo», y Filtros las junta.
  const verGanadas = porIniciar.cuantas > 0 && !filtros.soloSinProyecto && (Boolean(sala) || !enTelefono);
  const verViejos = viejos > 0 && !enTelefono;
  /* Van dentro del contenido: puestos encima, empujaban la lista al llegar. */
  const avisos =
    error || verGanadas || verViejos ? (
      <div className={s.avisos}>
        {error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null}
        {verGanadas ? (
          <Alert
            tone="success"
            className={s.aviso}
            action={
              <LinkButton
                onClick={() => {
                  setSeccion(sala ?? "TODAS");
                  setEstado("APROBADA");
                  setFiltros({ ...SIN_FILTROS, soloSinProyecto: true });
                }}
              >
                Ver
              </LinkButton>
            }
          >
            {porIniciar.cuantas === 1 ? "1 ganada todavía sin proyecto" : `${porIniciar.cuantas} ganadas todavía sin proyecto`}
            {porIniciar.suma ? `: ${textoDeSuma(porIniciar.suma)}` : ""}.
          </Alert>
        ) : null}
        {verViejos ? (
          <Alert
            tone="warning"
            className={s.aviso}
            action={
              <LinkButton
                onClick={() => {
                  setSeccion(sala ?? "TODAS");
                  setFiltros(SIN_FILTROS);
                  setEstado("BORRADOR");
                }}
              >
                Ver borradores
              </LinkButton>
            }
          >
            {viejos === 1 ? "1 borrador con folio viejo" : `${viejos} borradores con folio viejo`}, sin nomenclatura.
          </Alert>
        ) : null}
      </div>
    ) : null;

  const opcionesDelModulo = (
    <>
      {puedeVerReportes ? (
        <OpcionDeMenu href="/erp/exports" icono={<FileDownloadOutlinedIcon aria-hidden style={{ fontSize: 16 }} />}>
          Reportes
        </OpcionDeMenu>
      ) : null}
      <OpcionDeMenu href="/erp/cotizaciones/archivo" icono={<Ico nombre="folder" />}>
        Archivo
      </OpcionDeMenu>
      <OpcionDeMenu href={importar} icono={<Ico nombre="file" />}>
        Importar de mi Excel
      </OpcionDeMenu>
    </>
  );

  return (
    <div className={s.pagina} data-con-barra={marcadas.length ? "" : undefined}>
      <ModulePage
        franja={
          sala ? (
            <FranjaDeSala sala={sala} cuantas={recibidas ? todas.length : null} />
          ) : sinPermiso ? null : (
            <FranjaSecciones<Seccion>
              etiqueta="Secciones de Cotizaciones"
              activa={seccion}
              onElegir={(id) => {
                setSeccion(id);
                setSeleccion(null);
              }}
              secciones={[
                { id: "TODAS", label: "Todas", count: recibidas?.length },
                ...SECCIONES.map((x) => ({ id: x, label: SECCION_LABEL[x], count: recibidas ? porSeccion[x] : null })),
              ]}
            />
          )
        }
        title="Cotizaciones"
        tertiaryActions={
          // En el teléfono no ocupa un control: el folio se explica en su ficha.
          conDetalle ? (
            <InfoPopover label="¿Cómo se lee un folio?" title="Cómo se lee un folio">
              <FolioExplicado
                folio={ejemplo?.folio ?? "NEX-LJ75100126-0007-JA.CE-R2"}
                elaboro={ejemplo?.elaboro ?? null}
                intervinieron={ejemplo?.intervinieron ?? []}
                revision={ejemplo?.revision}
              />
              <p style={{ margin: "10px 0 0" }}>
                El folio lo emite el servidor al crear la cotización, con la nomenclatura de RH de quien la hace y su propio consecutivo. Al enviarla se
                agregan las siglas de quienes intervinieron (revisó, aprobó, envió) y, desde el segundo envío, la revisión. El tipo no va en el folio: es
                un filtro.
              </p>
            </InfoPopover>
          ) : null
        }
        secondaryActions={
          // En el teléfono van en el menú de la lista: en fila se cortaban.
          enTelefono ? null : compacto ? (
            // En la tableta, al llegar «Reportes» la fila se partía y el título brincaba.
            <Desplegable etiqueta="Más opciones" claseBoton={`${controles.botonControl} ${controles.soloIcono}`} boton={<Ico nombre="more" />}>
              {() => opcionesDelModulo}
            </Desplegable>
          ) : (
            <>
              <EntradaAReportes />
              {/* Lo vencido vive en su archivo: se ve y se reactiva (Adam, 18-12-2026). */}
              <ButtonLink variant="secondary" href="/erp/cotizaciones/archivo">
                Archivo
              </ButtonLink>
              <ButtonLink variant="secondary" href={importar} iconStart={<Ico nombre="file" />}>
                Importar de mi Excel
              </ButtonLink>
            </>
          )
        }
        primaryAction={
          empezando ? null : (
            <ButtonLink variant="primary" href={nueva} iconStart={<Ico nombre="plus" />}>
              Nueva cotización
            </ButtonLink>
          )
        }
        stats={
          sinPermiso || sala ? null : (
            <StatRow cols={4} ariaLabel="Resumen de cotizaciones">
              <Stat
                label={resumen?.soloMias === false ? "cotizado este mes" : "cotizaste este mes"}
                value={montosDelMes.length ? montoCompacto(montosDelMes[0]!.total, montosDelMes[0]!.moneda) : resumen ? "$0" : "—"}
                title={montosDelMes.length > 1 ? `Además, ${montosDelMes.slice(1).map((m) => montoCompacto(m.total, m.moneda)).join(" y ")}` : `${resumen?.mes.cuantas ?? 0} este mes`}
                loading={!resumen && cargando}
                icon={<DescriptionOutlinedIcon />}
                iconTone="info"
              />
              <Stat
                label={`de margen · meta ${meta} %`}
                value={resumen?.margenMedio == null ? "—" : textoDeMargen(resumen.margenMedio)}
                title="Margen medio: lo que se gana sobre lo que cuesta, en las cotizaciones que se pueden medir"
                loading={!resumen && cargando}
                icon={<BarChartRoundedIcon />}
                iconTone={resumen?.margenMedio != null && resumen.margenMedio >= meta ? "success" : "danger"}
              />
              <Stat
                label="borradores viejos"
                value={resumen?.borradoresViejos ?? "—"}
                title={`Sin tocar en más de ${plazos.viejo} días`}
                loading={!resumen && cargando}
                icon={<InsertDriveFileOutlinedIcon />}
                iconTone="warning"
                pressed={filtros.pendiente === "viejos"}
                onClick={() => (filtros.pendiente === "viejos" ? quitarFiltros() : verPendientes("viejos"))}
              />
              <Stat
                label="esperan seguimiento"
                value={resumen ? cuantasSeguimiento : "—"}
                title={`Enviadas hace ${plazos.seguimiento} días o más, sin respuesta`}
                loading={!resumen && cargando}
                icon={<AccessTimeRoundedIcon />}
                iconTone="info"
                pressed={filtros.pendiente === "seguimiento"}
                onClick={() =>
                  filtros.pendiente === "seguimiento" ? quitarFiltros() : verPendientes("seguimiento")
                }
              />
            </StatRow>
          )
        }
        card={false}
      >
        {sinPermiso ? (
          <EmptyState
            titleAs="h2"
            tone="neutral"
            icon={<Ico nombre="eye" size={22} />}
            title="No tienes permiso para ver las cotizaciones"
            description="Tu rol no incluye este módulo. Si lo necesitas, pídeselo a quien administra los accesos."
          />
        ) : primeraCarga ? (
          // Los avisos y los filtros llegan junto con la lista: si salían antes, todo brincaba hacia abajo.
          <SkeletonRows rows={6} label="Cargando las cotizaciones" />
        ) : (
          <>
            {avisos}
            {enTelefono ? null : (
              <div className={s.filtros}>
                <FilterChips ariaLabel="Filtrar por estado">
                  <FilterChip active={!estado} count={delasFacetas.length} dot="neutral" onClick={() => elegirEstado(null)}>
                    Todas
                  </FilterChip>
                  {ESTADOS.map((e) => (
                    <FilterChip key={e} active={estado === e} count={conteo[e]} dot={tonoDeInsignia(e)} onClick={() => elegirEstado(estado === e ? null : e)}>
                      {ESTADO_LABEL[e]}
                    </FilterChip>
                  ))}
                </FilterChips>
              </div>
            )}

            <MaestroDetalle
              etiqueta="La cotización elegida"
              detalle={
                abierta ? (
                  <PanelCotizacion
                    key={abierta.id}
                    fila={abierta}
                    lista={ruta}
                    onCambio={(sigue) => {
                      if (sigue) retener(abierta);
                      void cargar();
                    }}
                  />
                ) : null
              }
            >
              <div className={s.columna}>
                <BarraDeBusqueda
                  ref={buscador}
                  filtros={filtros}
                  onFiltros={cambiarFiltros}
                  onQuitarTodo={quitarFiltros}
                  responsables={responsables}
                  agrupar={agrupaReal}
                  onAgrupar={(a) => {
                    setAgrupa(a);
                    setColapsados(new Set());
                  }}
                  orden={orden}
                  onOrdenar={setOrden}
                  marcando={seleccion !== null}
                  onMarcar={(si) => setSeleccion(si ? new Set() : null)}
                  telefono={
                    enTelefono
                      ? {
                          estado,
                          onEstado: elegirEstado,
                          conteo,
                          opciones: opcionesDelModulo,
                        }
                      : undefined
                  }
                />
                {seleccion ? (
                  <p className={s.marcando}>
                    Marca las que quieras mover juntas.
                    <LinkButton onClick={() => setSeleccion(marcadas.length === visibles.length ? new Set() : new Set(visibles.map((r) => r.id)))}>
                      {marcadas.length === visibles.length && visibles.length ? "Quitar todas" : "Marcar todas"}
                    </LinkButton>
                    <LinkButton onClick={() => setSeleccion(null)}>Terminar</LinkButton>
                  </p>
                ) : null}

                {visibles.length ? (
                  <ListaCotizaciones
                    grupos={grupos}
                    desde={sala ? ruta : undefined}
                    agrupada={agrupaReal !== "ninguna"}
                    meta={meta}
                    minimo={minimo}
                    ahora={ahora}
                    elegida={abierta?.id ?? null}
                    onElegir={conDetalle ? setElegida : undefined}
                    seleccion={seleccion}
                    onAlternar={(id) => setSeleccion((previa) => alternar(previa ?? new Set(), id))}
                    colapsados={colapsados}
                    onColapsar={(clave) => setColapsados((previo) => alternar(previo, clave))}
                  />
                ) : items.length ? (
                  <EmptyState
                    titleAs="h2"
                    tone="neutral"
                    icon={<Ico nombre="filter" size={22} />}
                    title="Nada con estos filtros"
                    description={hayFiltros ? "Quita alguno para ver más cotizaciones." : "No hay cotizaciones que mostrar."}
                    action={<Button onClick={quitarFiltros}>Quitar filtros</Button>}
                  />
                ) : empezando ? (
                  <EmptyState
                    titleAs="h2"
                    icon={<Ico nombre="file" size={22} />}
                    title="Todavía no hay cotizaciones"
                    description="Elige el cliente y el proyecto, captura las partidas y la cotización toma su folio sola. Desde ahí la mandas por correo."
                    action={
                      <ButtonLink variant="primary" href={nueva}>
                        Crear la primera
                      </ButtonLink>
                    }
                  />
                ) : seccion !== "TODAS" && recibidas ? (
                  <EmptyState
                    titleAs="h2"
                    tone="neutral"
                    icon={<Ico nombre="file" size={22} />}
                    title={seccion === "SIN_DESTINO" ? "Nada sin sección" : `Nada en ${SECCION_LABEL[seccion]}`}
                    description={SIN_NADA[seccion]}
                    action={todas.length && !sala ? <Button onClick={() => setSeccion("TODAS")}>Ver todas</Button> : undefined}
                  />
                ) : null}

                {visibles.length ? (
                  <div className={s.pie}>
                    <span>
                      {visibles.length === 1 ? "1 cotización" : `${visibles.length} cotizaciones`}
                      {sumaVista ? (
                        <>
                          {" · "}
                          <b>{sumaVista}</b>
                        </>
                      ) : null}
                    </span>
                    {paginas > 1 ? (
                      <Paginador
                        desde={paginaActual * POR_PAGINA + 1}
                        hasta={paginaActual * POR_PAGINA + filasDePagina.length}
                        total={visibles.length}
                        pagina={paginaActual}
                        paginas={paginas}
                        onPagina={setPagina}
                      />
                    ) : null}
                  </div>
                ) : null}
                {resumen?.soloMias && items.length ? (
                  <p className={s.privacidad}>
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="5" y="11" width="14" height="9" rx="2" />
                      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                    </svg>
                    Las cotizaciones de otras personas no aparecen aquí. Solo las tuyas y a las que te sumaron.
                  </p>
                ) : null}
              </div>
            </MaestroDetalle>
          </>
        )}
      </ModulePage>

      {marcadas.length ? (
        <BarraMasiva cuantas={marcadas.length} suma={textoDeSuma(sumarImportes(marcadas))} onAccion={setMasiva} onQuitar={() => setSeleccion(new Set())} />
      ) : null}
      {masiva ? (
        <DialogoMasivo
          accion={masiva}
          filas={marcadas}
          onCerrar={() => setMasiva(null)}
          onTerminar={(hechas) => {
            setMasiva(null);
            if (hechas.length) {
              setSeleccion((previa) => new Set([...(previa ?? [])].filter((id) => !hechas.some((h) => h.id === id))));
              void cargar();
            }
          }}
        />
      ) : null}
    </div>
  );
}
