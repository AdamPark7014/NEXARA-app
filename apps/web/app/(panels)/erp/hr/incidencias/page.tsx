"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import ScheduleOutlinedIcon from "@mui/icons-material/ScheduleOutlined";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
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
  buttonClass,
  useConDetalle,
  useFilaAbierta,
} from "@/components/base";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import HrModuleRail from "@/components/hr/HrModuleRail";
import { Ico } from "@/components/cotizaciones/iconos";
import Bajas from "@/components/incidencias/Bajas";
import FilaIncidencia from "@/components/incidencias/FilaIncidencia";
import FormIncidencia from "@/components/incidencias/FormIncidencia";
import MesANavegar from "@/components/incidencias/MesANavegar";
import PanelIncidencia from "@/components/incidencias/PanelIncidencia";
import PasarANomina from "@/components/incidencias/PasarANomina";
import Personal from "@/components/incidencias/Personal";
import s from "@/components/incidencias/incidencias.module.css";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  RUTA_INCIDENCIAS,
  cargarTablero,
  hoyMx,
  importarIncidencias,
  nombreDelMes,
  type ClaveSituacion,
  type ResultadoImportar,
  type TableroIncidencias,
} from "@/lib/incidencias-rh";
import { contar, palabra } from "@/lib/plural";
import { useFiltrosEnUrl } from "@/lib/regreso";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";

type Vista = "incidencias" | "personal" | "bajas";
type Filtro = "todas" | ClaveSituacion;
const FILTROS: Array<{ id: ClaveSituacion; nombre: string; punto: "warning" | "info" | "success" }> = [
  { id: "POR_DECIDIR", nombre: "Por decidir", punto: "warning" },
  { id: "CON_DIRECCION", nombre: "Con Dirección", punto: "info" },
  { id: "CERRADA", nombre: "Cerradas", punto: "success" },
];
const ES_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

const plano = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const coincide = (i: TableroIncidencias["incidencias"][number], busca: string) => !busca.trim() || plano(`${i.persona.nombre} ${i.titulo}`).includes(plano(busca.trim()));

/**
 * Incidencias y sanciones (maqueta del 24-12-2026). Llegan solas desde Asistencia, Almacén y Actividades; Recursos
 * Humanos decide qué procede y un descuento solo lo autoriza Dirección.
 */
export default function IncidenciasPage() {
  const { token } = useUser();
  const router = useRouter();
  const conDetalle = useConDetalle();
  const enTelefono = useAnchoMenorQue(768);
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState<Vista>("incidencias");
  const [mes, setMes] = useState(() => hoyMx().slice(0, 7));
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [elegida, setElegida] = useState<number | null>(null);
  const [tablero, setTablero] = useState<TableroIncidencias | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<"registrar" | "nomina" | "baja" | null>(null);
  const [importando, setImportando] = useState(false);
  const [importado, setImportado] = useState<ResultadoImportar | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const peticion = useRef(0);

  useFiltrosEnUrl(
    {
      vista: vista === "incidencias" ? null : vista,
      mes: mes === hoyMx().slice(0, 7) ? null : mes,
      ver: filtro === "todas" ? null : filtro,
      id: elegida ? String(elegida) : null,
    },
    (leidos) => {
      if (leidos.vista === "personal" || leidos.vista === "bajas") setVista(leidos.vista);
      if (leidos.mes && ES_MES.test(leidos.mes)) setMes(leidos.mes);
      if (FILTROS.some((f) => f.id === leidos.ver)) setFiltro(leidos.ver as Filtro);
      const id = Number(leidos.id);
      if (Number.isSafeInteger(id) && id > 0) {
        // Un aviso trae la suya: en el teléfono se abre en su pantalla, porque al lado de la lista no cabe.
        if (new URLSearchParams(window.location.search).has("id") && window.matchMedia?.("(max-width: 899px)").matches)
          router.replace(`${RUTA_INCIDENCIAS}/${id}`);
        else setElegida(id);
      }
    },
  );

  const cargar = useCallback(async () => {
    if (!token) return;
    const n = ++peticion.current;
    setCargando(true);
    try {
      const r = await cargarTablero(token, mes);
      if (n !== peticion.current) return;
      setTablero(r);
      setError(null);
    } catch (e) {
      if (n === peticion.current) setError(formatApiError(e, "No se pudieron cargar las incidencias."));
    } finally {
      if (n === peticion.current) setCargando(false);
    }
  }, [token, mes]);
  useEffect(() => void cargar(), [cargar]);

  const todas = useMemo(() => tablero?.incidencias ?? [], [tablero]);
  const visibles = useMemo(() => todas.filter((i) => (filtro === "todas" || i.situacion.clave === filtro) && coincide(i, busca)), [todas, filtro, busca]);
  const { abierta, retener } = useFilaAbierta({ activo: conDetalle, todas, visibles, elegida, filtro: `${mes}|${filtro}|${busca}` });
  /** La de un aviso puede ser de otro mes: se enseña aunque no esté en la lista. */
  const idAlLado = conDetalle && elegida && !todas.some((i) => i.id === elegida) && tablero ? elegida : (abierta?.id ?? null);

  const cambiarMes = (m: string) => {
    setMes(m);
    setElegida(null);
  };
  const importar = async (f: File) => {
    if (!token || importando) return;
    setImportando(true);
    setImportado(null);
    try {
      const r = await importarIncidencias(token, f);
      if (r.noReconocidas.length) setImportado(r);
      else toast.success(r.creadas ? `${contar(r.creadas, "incidencia importada", "incidencias importadas")}.` : "El archivo no traía incidencias.");
      await cargar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo importar el Excel."));
    } finally {
      setImportando(false);
    }
  };

  const acceso = tablero?.acceso;
  const c = tablero?.cifras;
  const mesDicho = nombreDelMes(mes);
  // La API manda lo del mes y, además, lo de meses anteriores que nadie ha decidido: se dice cuál es cuál.
  const grupos = [
    { titulo: mesDicho, deAntes: false, filas: visibles.filter((i) => i.fecha.slice(0, 7) >= mes) },
    { titulo: "De meses anteriores, sin decidir", deAntes: true, filas: visibles.filter((i) => i.fecha.slice(0, 7) < mes) },
  ].filter((g) => g.filas.length);
  const vistas = [
    { id: "incidencias" as const, label: "Incidencias" },
    { id: "personal" as const, label: "Personal" },
    // Mientras carga también sale: si aparecía después, el encabezado saltaba un renglón en la tableta.
    ...(!acceso || acceso.bajas ? [{ id: "bajas" as const, label: "Bajas" }] : []),
  ];

  return (
    <>
      <ModulePage
        card={false}
        area={`Recursos Humanos · ${mesDicho}`}
        lead={<div style={{ marginBottom: -20 }}><HrModuleRail /></div>}
        title="Incidencias y sanciones"
        secondaryActions={
          <>
            <Segmented ariaLabel="Qué ver" items={vistas} value={vista} onChange={(v) => (v !== "bajas" || acceso?.bajas) && setVista(v)} />
            <Desplegable
              etiqueta="Más opciones"
              tituloBoton="Más opciones"
              claseBoton={buttonClass("secondary", { icon: true })}
              boton={<Ico nombre="more" size={18} />}
            >
              {(cerrar) => (
                <>
                  <OpcionDeMenu
                    icono={<Ico nombre="file" size={16} />}
                    onClick={() => {
                      cerrar();
                      archivo.current?.click();
                    }}
                  >
                    Importar de Excel
                  </OpcionDeMenu>
                  {acceso?.autoriza ? (
                    <OpcionDeMenu
                      icono={<Ico nombre="send" size={16} />}
                      onClick={() => {
                        cerrar();
                        setAbierto("nomina");
                      }}
                    >
                      Pasar una semana a la nómina
                    </OpcionDeMenu>
                  ) : null}
                  <OpcionDeMenu icono={<Ico nombre="pencil" size={16} />} href="/erp/hr/medidas">
                    Medidas disciplinarias
                  </OpcionDeMenu>
                  <OpcionDeMenu icono={<Ico nombre="layers" size={16} />} href="/erp/hr/cargos-perdida">
                    Cargos por pérdida
                  </OpcionDeMenu>
                  {acceso?.autoriza ? (
                    <OpcionDeMenu icono={<Ico nombre="clock" size={16} />} href="/erp/hr/fines">
                      Multas de antes
                    </OpcionDeMenu>
                  ) : null}
                </>
              )}
            </Desplegable>
          </>
        }
        primaryAction={
          vista === "bajas" ? (
            <Button variant="primary" iconStart={<AddRoundedIcon aria-hidden />} onClick={() => setAbierto("baja")}>
              Registrar baja
            </Button>
          ) : (
            // Con una incidencia al lado, lo principal es decidirla.
            <Button variant={vista === "incidencias" && idAlLado ? "secondary" : "primary"} iconStart={<AddRoundedIcon aria-hidden />} loading={importando} onClick={() => setAbierto("registrar")}>
              Registrar incidencia
            </Button>
          )
        }
        stats={
          // En el teléfono las fichas de abajo ya traen estas cuentas: la lista empieza antes.
          enTelefono ? undefined : <StatRow cols={4} ariaLabel="Resumen">
            <Stat
              label={`${palabra(c?.delMes ?? 0, "incidencia")} en ${mesDicho.toLowerCase()}`}
              value={c?.delMes ?? "—"}
              loading={!c && !error}
              icon={<WarningAmberRoundedIcon />}
              iconTone="violet"
              onClick={() => {
                setVista("incidencias");
                setFiltro("todas");
              }}
            />
            <Stat
              label={`${palabra(c?.conDireccion ?? 0, "espera", "esperan")} a Dirección`}
              value={c?.conDireccion ?? "—"}
              loading={!c && !error}
              icon={<ScheduleOutlinedIcon />}
              iconTone="warning"
              onClick={() => {
                setVista("incidencias");
                setFiltro("CON_DIRECCION");
              }}
            />
            <Stat
              label="personas activas"
              value={c?.personas ?? "—"}
              loading={!c && !error}
              icon={<GroupsOutlinedIcon />}
              iconTone="info"
              onClick={() => setVista("personal")}
            />
            <Stat
              label={`${palabra(c?.expedientesIncompletos ?? 0, "expediente incompleto", "expedientes incompletos")}`}
              value={c?.expedientesIncompletos ?? "—"}
              loading={!c && !error}
              icon={<DescriptionOutlinedIcon />}
              iconTone="neutral"
              onClick={() => setVista("personal")}
            />
          </StatRow>
        }
        before={
          error ? (
            <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
              {error}
            </Alert>
          ) : importado ? (
            <Alert tone="warning" onDismiss={() => setImportado(null)}>
              Se importaron {importado.creadas}. No entraron {importado.noReconocidas.length}:{" "}
              {importado.noReconocidas
                .slice(0, 8)
                .map((x) => `fila ${x.fila}${x.nombre || x.id ? ` (${x.nombre ?? x.id})` : ""}, ${x.motivo.toLowerCase()}`)
                .join("; ")}
              {importado.noReconocidas.length > 8 ? " y otras" : ""}.
            </Alert>
          ) : null
        }
      >
        {vista === "personal" && token ? (
          <Personal token={token} />
        ) : vista === "bajas" && token ? (
          <Bajas token={token} autoriza={acceso?.bajas === "AUTORIZA"} pedir={abierto === "baja"} onPedir={(v) => setAbierto(v ? "baja" : null)} />
        ) : (
          <>
            <div className={s.filtros}>
              <FilterChips ariaLabel="En qué van">
                <FilterChip active={filtro === "todas"} count={tablero ? todas.length : undefined} dot="neutral" onClick={() => setFiltro("todas")}>
                  Todas
                </FilterChip>
                {FILTROS.map((f) => (
                  <FilterChip
                    key={f.id}
                    active={filtro === f.id}
                    count={tablero ? todas.filter((i) => i.situacion.clave === f.id).length : undefined}
                    dot={f.punto}
                    onClick={() => setFiltro(f.id)}
                  >
                    {f.nombre}
                  </FilterChip>
                ))}
              </FilterChips>
              {todas.length > 10 ? (
                <SearchInput value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Persona o incidencia" aria-label="Buscar incidencia" />
              ) : null}
              <MesANavegar mes={mes} onCambio={cambiarMes} />
            </div>
            {!tablero ? (
              error ? null : (
                <SkeletonRows rows={6} label="Cargando incidencias" />
              )
            ) : visibles.length || idAlLado ? (
              <MaestroDetalle
                etiqueta="La incidencia elegida"
                detalle={
                  idAlLado && token ? (
                    <PanelIncidencia
                      key={idAlLado}
                      token={token}
                      id={idAlLado}
                      fuente="rh"
                      onCambio={() => {
                        if (abierta) retener(abierta);
                        void cargar();
                      }}
                    />
                  ) : null
                }
              >
                <div className={s.columna} aria-busy={cargando || undefined}>
                  {grupos.map((g) => (
                    <Fragment key={g.titulo}>
                      {grupos.length > 1 || g.deAntes ? <h2 className={s.grupo}>{g.titulo}</h2> : null}
                      <ListaDeTarjetas etiqueta={g.titulo}>
                        {g.filas.map((i) => (
                          <FilaIncidencia
                            key={i.id}
                            i={i}
                            href={`${RUTA_INCIDENCIAS}/${i.id}`}
                            activa={i.id === idAlLado}
                            onElegir={conDetalle ? () => setElegida(i.id) : undefined}
                          />
                        ))}
                      </ListaDeTarjetas>
                    </Fragment>
                  ))}
                  <p className={s.nota}>
                    <span>Las incidencias llegan solas desde Asistencia, Almacén y Actividades. Nadie tiene que acordarse de levantarlas.</span>
                  </p>
                </div>
              </MaestroDetalle>
            ) : (
              <EmptyState
                tone="neutral"
                title={
                  busca.trim()
                    ? "Nadie ni nada coincide"
                    : filtro === "todas"
                    ? `Sin incidencias en ${mesDicho.toLowerCase()}`
                    : filtro === "POR_DECIDIR"
                      ? "Nada por decidir"
                      : filtro === "CON_DIRECCION"
                        ? "Nada espera a Dirección"
                        : "Ninguna cerrada este mes"
                }
                description={busca.trim() ? "Prueba con otro nombre o tipo." : filtro === "todas" ? "Llegan solas desde Asistencia, Almacén y Actividades." : undefined}
                action={filtro === "todas" && !busca.trim() ? undefined : <Button onClick={() => (setFiltro("todas"), setBusca(""))}>Ver todas</Button>}
              />
            )}
          </>
        )}
      </ModulePage>
      <input
        ref={archivo}
        className="ui-sr-only"
        type="file"
        accept=".xlsx"
        aria-label="Excel con incidencias"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importar(f);
        }}
      />
      {abierto === "registrar" ? (
        <FormIncidencia
          onCerrar={() => setAbierto(null)}
          onListo={(r) => {
            setAbierto(null);
            setVista("incidencias");
            setFiltro("todas");
            setElegida(r.id);
            // Si es de otro mes se va a él; si no, basta con volver a leer.
            if (r.fecha.slice(0, 7) !== mes) setMes(r.fecha.slice(0, 7));
            else void cargar();
          }}
        />
      ) : null}
      {abierto === "nomina" && token ? (
        <PasarANomina
          token={token}
          desde={todas.filter((i) => i.situacion.clave === "CON_DIRECCION" && i.monto != null).at(-1)?.fecha}
          onCerrar={() => setAbierto(null)}
          onListo={() => {
            setAbierto(null);
            void cargar();
          }}
        />
      ) : null}
    </>
  );
}
