"use client";

/**
 * Reportes (maqueta aprobada del 24-12-2026): cada quien ve solo los que su puesto puede descargar, elige el periodo una
 * vez y baja el archivo con un toque. Contrato: `GET /api/exports/reportes`.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import CalendarTodayOutlinedIcon from "@mui/icons-material/CalendarTodayOutlined";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import { useUser } from "@/components/UserContext";
import {
  Alert,
  Button,
  DateInput,
  EmptyState,
  Field,
  FieldGrid,
  FilterChip,
  FilterChips,
  LinkButton,
  ModulePage,
  SearchInput,
  SkeletonRows,
} from "@/components/base";
import type { ShellIconName } from "@/components/app-shell/ShellIcons";
import { saveBlob } from "@/components/finance/download";
import Modal from "@/components/ui/Modal";
import ModuloTile from "@/components/ui/ModuloTile";
import { formatApiError } from "@/lib/erp-api";
import { hoyMx } from "@/lib/incidencias-rh";
import { useFiltrosEnUrl } from "@/lib/regreso";
import {
  NOMBRE_FORMATO,
  PERIODOS_RAPIDOS,
  cargarReportes,
  cuandoFue,
  diasDe,
  errorDeFechas,
  fechasDe,
  fechasLegibles,
  filtrarReportes,
  iguales,
  pedirReporte,
  periodoDicho,
  type ClaveReporte,
  type DescargaReciente,
  type Fechas,
  type FichaReporte,
  type FormatoReporte,
  type PantallaReportes,
  type PeriodoRapido,
} from "@/lib/reportes";
import type { TintaModulo } from "@/lib/tintas-modulo";
import s from "./reportes.module.css";

const DE_REPORTE: Record<ClaveReporte, { tinta: TintaModulo; glifo: ShellIconName }> = {
  actividades: { tinta: "actividades", glifo: "task" },
  asistencia: { tinta: "asistencia", glifo: "clock" },
  indicadores: { tinta: "desempeno", glifo: "target" },
  evidencias: { tinta: "camaras", glifo: "camera" },
  viaticos: { tinta: "viaticos", glifo: "wallet" },
  vehiculos: { tinta: "vehiculos", glifo: "truck" },
  cotizaciones: { tinta: "cotizaciones", glifo: "quote" },
  proyectos: { tinta: "proyectos", glifo: "folder" },
  facturas: { tinta: "contable", glifo: "receipt" },
  clientes: { tinta: "clientes", glifo: "users" },
  usuarios: { tinta: "usuarios", glifo: "idCard" },
};

/** Con pocos reportes el buscador estorba más de lo que ayuda. */
const CON_BUSCADOR = 5;

type Pedido = { clave: ClaveReporte; formato: FormatoReporte; fechas: Fechas | null };
const llaveDe = (p: Pedido) => [p.clave, p.formato, p.fechas?.desde, p.fechas?.hasta].join("|");
/** Lo que pasó con la última descarga de cada tarjeta: no había nada, o falló. */
type Aviso = { vacio: boolean; texto: string };

export default function ReportesPage() {
  const { user, isContextReady } = useUser();
  const token = user?.token ?? "";
  const [data, setData] = useState<PantallaReportes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rapido, setRapido] = useState<PeriodoRapido | null>("mes");
  const [propias, setPropias] = useState<Fechas | null>(null);
  const [borrador, setBorrador] = useState<Fechas | null>(null);
  const [malEscrito, setMalEscrito] = useState<ReturnType<typeof errorDeFechas>>(null);
  const [busqueda, setBusqueda] = useState("");
  const [formatos, setFormatos] = useState<Partial<Record<ClaveReporte, FormatoReporte>>>({});
  const [bajando, setBajando] = useState<ReadonlySet<string>>(new Set());
  const [avisos, setAvisos] = useState<Partial<Record<ClaveReporte, Aviso>>>({});
  const [listo, setListo] = useState("");
  const enCurso = useRef(new Set<string>());

  useFiltrosEnUrl({ periodo: rapido === "mes" ? null : rapido, desde: rapido ? null : propias?.desde, hasta: rapido ? null : propias?.hasta }, (l) => {
    const f = { desde: l.desde ?? "", hasta: l.hasta ?? "" };
    if (PERIODOS_RAPIDOS.some((p) => p.id === l.periodo)) setRapido(l.periodo as PeriodoRapido);
    else if (!errorDeFechas(f)) {
      setPropias(f);
      setRapido(null);
    }
  });

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      setData(await cargarReportes(token));
      setError(null);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar tus reportes."));
    }
  }, [token]);
  useEffect(() => {
    if (isContextReady) void cargar();
  }, [isContextReady, cargar]);

  const hoy = data?.hoy ?? hoyMx();
  const fechas = useMemo(() => (rapido || !propias ? fechasDe(rapido ?? "mes", hoy) : propias), [rapido, propias, hoy]);

  // El aviso de una tarjeta es de las fechas con las que se pidió: con otras, ya no dice nada.
  const elegir = (p: PeriodoRapido | null, f: Fechas | null = null) => {
    setRapido(p);
    setPropias(f);
    setAvisos({});
  };
  const aplicar = () => {
    if (!borrador) return;
    const mal = errorDeFechas(borrador);
    setMalEscrito(mal);
    if (mal) return;
    const igual = PERIODOS_RAPIDOS.find((p) => iguales(fechasDe(p.id, hoy), borrador));
    elegir(igual?.id ?? null, igual ? null : borrador);
    setBorrador(null);
  };

  const descargar = async (p: Pedido, titulo: string) => {
    const llave = llaveDe(p);
    if (!token || enCurso.current.has(llave)) return;
    enCurso.current.add(llave);
    setBajando(new Set(enCurso.current));
    setListo("");
    setAvisos((a) => ({ ...a, [p.clave]: undefined }));
    try {
      const { archivo, nombre } = await pedirReporte(token, p.clave, p.formato, p.fechas);
      saveBlob(archivo, nombre);
      setListo(`${titulo} se descargó en ${NOMBRE_FORMATO[p.formato]}.`);
      void cargar();
    } catch (e) {
      const texto = formatApiError(e, `No se pudo preparar ${titulo}. Vuelve a intentarlo.`);
      setAvisos((a) => ({ ...a, [p.clave]: { vacio: /^(No hay nada|Todavía no hay nada)/.test(texto), texto } }));
    } finally {
      enCurso.current.delete(llave);
      setBajando(new Set(enCurso.current));
    }
  };

  const reportes = data?.reportes ?? [];
  const visibles = filtrarReportes(reportes, busqueda);
  const conPeriodo = reportes.some((r) => r.conPeriodo);
  const sinReportes = !!data && !reportes.length;

  return (
    <>
      <ModulePage
        card={false}
        area="Reportes"
        title="Reportes"
        description={sinReportes ? undefined : "Excel o PDF según el reporte, con el periodo que elijas."}
        secondaryActions={
          reportes.length >= CON_BUSCADOR ? (
            <SearchInput className={s.buscador} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar reporte" aria-label="Buscar reporte" />
          ) : null
        }
        before={
          error ? (
            <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
              {error}
            </Alert>
          ) : null
        }
      >
        <p className="ui-sr-only" role="status">
          {listo}
        </p>
        {sinReportes ? (
          <EmptyState
            tone="neutral"
            icon={<FileDownloadOutlinedIcon />}
            title="Por ahora no tienes reportes"
            description="Aquí salen cuando llevas gente, proyectos, cotizaciones, vehículos o viáticos. Lo tuyo está en cada módulo."
          />
        ) : !data ? (
          error ? null : (
            <SkeletonRows rows={6} label="Cargando tus reportes" />
          )
        ) : (
          <>
            {conPeriodo ? (
              <div className={s.periodo}>
                <span className={s.rotulo} aria-hidden="true">
                  Periodo
                </span>
                <FilterChips ariaLabel="Periodo de los reportes" className={s.chips}>
                  {PERIODOS_RAPIDOS.map((p) => (
                    <FilterChip key={p.id} active={rapido === p.id} onClick={() => elegir(p.id)}>
                      {p.nombre}
                    </FilterChip>
                  ))}
                </FilterChips>
                <Button
                  size="sm"
                  iconStart={<CalendarTodayOutlinedIcon aria-hidden />}
                  aria-label={`Elegir otras fechas. Ahora: ${fechasLegibles(fechas, hoy)}`}
                  onClick={() => {
                    setMalEscrito(null);
                    setBorrador(fechas);
                  }}
                >
                  {fechasLegibles(fechas, hoy)}
                </Button>
              </div>
            ) : null}
            <div className={s.columnas}>
              {visibles.length ? (
                <ul className={s.tarjetas} aria-label="Tus reportes">
                  {visibles.map((r) => (
                    <Tarjeta
                      key={r.clave}
                      reporte={r}
                      formato={formatos[r.clave] ?? r.formatos[0]}
                      onFormato={(f) => setFormatos((v) => ({ ...v, [r.clave]: f }))}
                      fechas={r.conPeriodo ? fechas : null}
                      bajando={bajando}
                      aviso={avisos[r.clave]}
                      onDescargar={(p) => void descargar(p, r.titulo)}
                    />
                  ))}
                </ul>
              ) : (
                <EmptyState
                  size="compact"
                  tone="neutral"
                  title="Ningún reporte coincide"
                  description={`No hay reportes con «${busqueda.trim()}».`}
                  action={
                    <Button size="sm" onClick={() => setBusqueda("")}>
                      Ver todos
                    </Button>
                  }
                />
              )}
              <Recientes recientes={data.recientes} hoy={hoy} bajando={bajando} onDescargar={(d) => void descargar(d.pedido, d.titulo)} />
            </div>
          </>
        )}
      </ModulePage>

      <Modal
        open={!!borrador}
        onClose={() => setBorrador(null)}
        title="Otras fechas"
        maxWidth={460}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBorrador(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={aplicar}>
              Usar esas fechas
            </Button>
          </>
        }
      >
        {borrador ? (
          <FieldGrid>
            <Field label="Desde" error={malEscrito?.campo === "desde" ? malEscrito.mensaje : null}>
              <DateInput value={borrador.desde} onChange={(e) => setBorrador({ ...borrador, desde: e.target.value })} />
            </Field>
            <Field label="Hasta" error={malEscrito?.campo === "hasta" ? malEscrito.mensaje : null}>
              <DateInput value={borrador.hasta} onChange={(e) => setBorrador({ ...borrador, hasta: e.target.value })} />
            </Field>
          </FieldGrid>
        ) : null}
      </Modal>
    </>
  );
}

function Tarjeta({
  reporte: r,
  formato,
  onFormato,
  fechas,
  bajando,
  aviso,
  onDescargar,
}: {
  reporte: FichaReporte;
  formato: FormatoReporte;
  onFormato: (f: FormatoReporte) => void;
  fechas: Fechas | null;
  bajando: ReadonlySet<string>;
  aviso?: Aviso;
  onDescargar: (p: Pedido) => void;
}) {
  const id = useId();
  const pedido: Pedido = { clave: r.clave, formato, fechas };
  const largo = !!(fechas && r.topeDias && diasDe(fechas) > r.topeDias);
  const { tinta, glifo } = DE_REPORTE[r.clave] ?? { tinta: "contable", glifo: "download" };
  return (
    <li className={s.tarjeta} aria-labelledby={`${id}-t`}>
      <div className={s.cabeza}>
        <ModuloTile tinta={tinta} glifo={glifo} />
        <h2 id={`${id}-t`} className={s.titulo}>
          {r.titulo}
        </h2>
      </div>
      <p className={s.descripcion}>{r.descripcion}</p>
      {largo ? (
        <p id={`${id}-a`} className={s.aviso} data-tono="aviso">
          Lleva fotos: elige hasta tres meses.
        </p>
      ) : aviso ? (
        <p className={s.aviso} data-tono={aviso.vacio ? "aviso" : "mal"} role={aviso.vacio ? "status" : "alert"}>
          {aviso.texto}
        </p>
      ) : !r.conPeriodo ? (
        <p className={s.aviso}>Sale como está hoy.</p>
      ) : null}
      <div className={s.pie}>
        <div className={s.formatos} role={r.formatos.length > 1 ? "group" : undefined} aria-label={r.formatos.length > 1 ? `Formato de ${r.titulo}` : undefined}>
          {r.formatos.map((f) =>
            r.formatos.length > 1 ? (
              <button key={f} type="button" className={s.formato} aria-pressed={formato === f} onClick={() => onFormato(f)}>
                {NOMBRE_FORMATO[f]}
              </button>
            ) : (
              <span key={f} className={s.formato}>
                {NOMBRE_FORMATO[f]}
              </span>
            ),
          )}
        </div>
        <Button
          size="sm"
          iconStart={<FileDownloadOutlinedIcon aria-hidden />}
          loading={bajando.has(llaveDe(pedido))}
          disabled={largo}
          aria-describedby={largo ? `${id}-a` : undefined}
          aria-label={`${aviso && !aviso.vacio ? "Reintentar" : "Descargar"} ${r.titulo} en ${NOMBRE_FORMATO[formato]}`}
          onClick={() => onDescargar(pedido)}
        >
          {aviso && !aviso.vacio ? "Reintentar" : "Descargar"}
        </Button>
      </div>
    </li>
  );
}

function Recientes({
  recientes,
  hoy,
  bajando,
  onDescargar,
}: {
  recientes: DescargaReciente[];
  hoy: string;
  bajando: ReadonlySet<string>;
  onDescargar: (d: { pedido: Pedido; titulo: string }) => void;
}) {
  const id = useId();
  return (
    <aside className={s.recientes} aria-labelledby={id}>
      <h2 id={id} className={s.tituloRecientes}>
        Descargas recientes
      </h2>
      {recientes.length ? (
        <ul>
          {recientes.map((d) => {
            const pedido: Pedido = { clave: d.clave, formato: d.formato, fechas: d.desde && d.hasta ? { desde: d.desde, hasta: d.hasta } : null };
            const llave = llaveDe(pedido);
            const dicho = [d.titulo, periodoDicho(d.desde, d.hasta, hoy)].filter(Boolean).join(" · ");
            return (
              <li key={llave}>
                <button
                  type="button"
                  className={s.reciente}
                  aria-label={`Volver a descargar ${dicho}, en ${NOMBRE_FORMATO[d.formato]}`}
                  aria-busy={bajando.has(llave) || undefined}
                  onClick={() => onDescargar({ pedido, titulo: d.titulo })}
                >
                  <FileDownloadOutlinedIcon aria-hidden="true" />
                  <span className={s.dicho}>
                    {dicho}
                    <small>{NOMBRE_FORMATO[d.formato]}</small>
                  </span>
                  <time dateTime={d.at}>{bajando.has(llave) ? "Bajando…" : cuandoFue(d.at)}</time>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p>Lo que descargues queda aquí para volver a bajarlo con un toque.</p>
      )}
      <p>Cada quien descarga solo lo que su puesto puede ver.</p>
    </aside>
  );
}
