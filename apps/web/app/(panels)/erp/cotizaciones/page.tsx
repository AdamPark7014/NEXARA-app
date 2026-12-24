"use client";

import { useFiltrosEnUrl } from "@/lib/regreso";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, ButtonLink, FranjaVertiente, InfoPopover, LinkButton, SkeletonRows } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import BarraMasiva from "@/components/cotizaciones/BarraMasiva";
import { BarraDeBusqueda, FichasDeEstado, Paginador } from "@/components/cotizaciones/ControlesDeLista";
import DialogoMasivo from "@/components/cotizaciones/DialogoMasivo";
import { Ico } from "@/components/cotizaciones/iconos";
import TablaCotizaciones from "@/components/cotizaciones/TablaCotizaciones";
import {
  ESTADOS,
  SEGMENTOS,
  obtenerCotizacion,
  listarCotizaciones,
  urlPdfCotizacion,
  type CotizacionDetalle,
  type CotizacionRow,
  type EstadoCotizacion,
} from "@/lib/cotizaciones-api";
import {
  SIN_FILTROS,
  agrupar,
  contarPorEstado,
  esAgrupacion,
  esPeriodo,
  guardarOrdenDeLista,
  ordenar,
  pasaFiltros,
  responsablesDe,
  resumenDeLista,
  sumarImportes,
  textoDeSuma,
  type Agrupacion,
  type FiltrosLista,
  type Orden,
} from "@/lib/cotizaciones-lista";
import { partesDelFolio } from "@/lib/cotizacion-folio";
import type { AccionMasiva } from "@/lib/cotizaciones-masivo";
import ModuloTile from "@/components/ui/ModuloTile";
import { seccionesDeProyectos } from "@/lib/secciones-de-area";
import { triggerFileDownload } from "@/lib/file-download";
import { formatApiError } from "@/lib/erp-api";
import { DialogoGanada, DialogoPerdida } from "./_editor/ComoTermino";
import FolioExplicado from "./_editor/FolioExplicado";
import s from "@/components/cotizaciones/cotizaciones.module.css";

const POR_PAGINA = 100;
const AGRUPAR_INICIAL: Agrupacion = "semana";

export default function CotizacionesPage() {
  const { user, token } = useUser();
  const router = useRouter();
  const [items, setItems] = useState<CotizacionRow[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [filtros, setFiltros] = useState<FiltrosLista>(SIN_FILTROS);
  const [estado, setEstado] = useState<EstadoCotizacion | null>(null);
  const [agrupa, setAgrupa] = useState<Agrupacion>(AGRUPAR_INICIAL);
  const [orden, setOrden] = useState<Orden>("recientes");
  const [pagina, setPagina] = useState(0);
  const [colapsados, setColapsados] = useState<ReadonlySet<string>>(new Set());
  const [seleccion, setSeleccion] = useState<ReadonlySet<number>>(new Set());
  const [masiva, setMasiva] = useState<AccionMasiva | null>(null);
  const [decision, setDecision] = useState<{ tipo: "ganada" | "perdida"; detalle: CotizacionDetalle } | null>(null);
  const buscador = useRef<HTMLInputElement>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setCargando(true);
    setError(null);
    setSinPermiso(false);
    try {
      setItems(await listarCotizaciones(token));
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
      segmento: filtros.segmento,
      estado,
      sinProyecto: filtros.soloSinProyecto ? "1" : null,
      periodo: filtros.periodo,
      resp: filtros.responsables.length ? filtros.responsables.join(",") : null,
      agrupar: agrupa === AGRUPAR_INICIAL ? null : agrupa,
    },
    (leidos) => {
      setFiltros((f) => ({
        ...f,
        q: leidos.q ?? f.q,
        segmento: leidos.segmento && (SEGMENTOS as readonly string[]).includes(leidos.segmento) ? leidos.segmento : f.segmento,
        soloSinProyecto: Boolean(leidos.sinProyecto) || f.soloSinProyecto,
        periodo: esPeriodo(leidos.periodo) ? leidos.periodo : f.periodo,
        responsables: leidos.resp
          ? leidos.resp
              .split(",")
              .map(Number)
              .filter((n) => Number.isInteger(n))
          : f.responsables,
      }));
      if (leidos.estado && (ESTADOS as readonly string[]).includes(leidos.estado)) setEstado(leidos.estado as EstadoCotizacion);
      if (esAgrupacion(leidos.agrupar)) setAgrupa(leidos.agrupar);
    },
  );

  const cambiarFiltros = (cambio: Partial<FiltrosLista>) => setFiltros((f) => ({ ...f, ...cambio }));
  const elegirEstado = (e: EstadoCotizacion | null) => {
    setFiltros((f) => ({ ...f, soloSinProyecto: false }));
    setEstado(e);
  };
  const quitarFiltros = () => {
    setFiltros(SIN_FILTROS);
    setEstado(null);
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
        router.push("/erp/cotizaciones/nueva");
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [router]);

  // ─── Lo que se ve ────────────────────────────────────────────────────
  const ahora = useMemo(() => new Date(), [items]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Lo que dejan pasar los filtros, antes del estado: las fichas cuentan sobre esto. */
  const delasFacetas = useMemo(() => items.filter((r) => pasaFiltros(r, filtros, ahora)), [items, filtros, ahora]);
  const conteo = useMemo(() => contarPorEstado(delasFacetas), [delasFacetas]);
  const visibles = useMemo(
    () => ordenar(delasFacetas.filter((r) => !estado || r.estado === estado), orden),
    [delasFacetas, estado, orden],
  );
  const resumen = useMemo(() => resumenDeLista(items), [items]);
  const responsables = useMemo(() => responsablesDe(items), [items]);

  const paginas = Math.max(1, Math.ceil(visibles.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, paginas - 1);
  const filasDePagina = useMemo(() => visibles.slice(paginaActual * POR_PAGINA, (paginaActual + 1) * POR_PAGINA), [visibles, paginaActual]);
  const grupos = useMemo(() => agrupar(filasDePagina, agrupa, ahora), [filasDePagina, agrupa, ahora]);
  const sumaVista = useMemo(() => sumarImportes(visibles), [visibles]);
  /** Solo cuentan las marcadas que siguen a la vista: un filtro nuevo no deja marcadas escondidas. */
  const marcadas = useMemo(() => visibles.filter((r) => seleccion.has(r.id)), [visibles, seleccion]);
  const sumaMarcadas = useMemo(() => sumarImportes(marcadas), [marcadas]);

  // Otra vista: se vuelve a la primera página.
  const claveDeVista = JSON.stringify([filtros, estado, orden]);
  useEffect(() => setPagina(0), [claveDeVista]);

  // La ficha del detalle dice «3 de 10» y tiene anterior y siguiente: el orden en que se ve la lista.
  useEffect(() => {
    if (!cargando) guardarOrdenDeLista(agrupar(visibles, agrupa, ahora).flatMap((g) => g.filas.map((r) => r.id)));
  }, [visibles, agrupa, ahora, cargando]);

  const hayFiltros = Boolean(filtros.q.trim() || estado || filtros.segmento || filtros.periodo || filtros.responsables.length || filtros.soloSinProyecto);
  const primeraCarga = cargando && items.length === 0;
  /** Vacío de verdad: cero registros, no «las cifras dieron cero». */
  const sinRegistros = !cargando && items.length === 0 && !error && !sinPermiso;
  const viejos = useMemo(() => items.filter((r) => r.necesitaRefolio).length, [items]);
  // El ejemplo de la explicación es una cotización real con nomenclatura, si la hay.
  const ejemplo = useMemo(
    () => items.find((r) => partesDelFolio(r.folio)?.cadena.length) ?? items.find((r) => partesDelFolio(r.folio)) ?? null,
    [items],
  );

  const abrirDecision = async (row: CotizacionRow, tipo: "ganada" | "perdida") => {
    if (!token) return;
    setError(null);
    try {
      setDecision({ tipo, detalle: await obtenerCotizacion(token, row.id) });
    } catch (e) {
      setError(formatApiError(e, "No se pudo abrir la cotización"));
    }
  };

  const descargarPdf = async (row: CotizacionRow) => {
    try {
      await triggerFileDownload(urlPdfCotizacion(row.id), `${row.folio}.pdf`, { authToken: token ?? undefined, mimeType: "application/pdf" });
    } catch (e) {
      toast.error({ message: formatApiError(e, "No se pudo descargar el PDF") });
    }
  };

  const cifraPorCerrar = resumen.porCerrar;
  const cifraPorIniciar = resumen.porIniciar;

  return (
    <div className={s.pagina} data-con-barra={marcadas.length ? "true" : undefined}>
      <FranjaVertiente
        clave="proyectos"
        activa="cotizaciones"
        secciones={seccionesDeProyectos(user, { aqui: "cotizaciones", cuentas: { cotizaciones: items.length || null } })}
      />
      <header className={s.cabeza}>
        <div className={s.tituloFila}>
          <ModuloTile moduleId="erp-cotizaciones" size={28} />
          <h1 className={s.titulo}>
            Cotizaciones
            {items.length ? <span className={s.cuenta}>{items.length === 1 ? "1 en total" : `${items.length} en total`}</span> : null}
          </h1>
        </div>
        <span className={s.soloEscritorio}>
        <InfoPopover label="¿Cómo se lee un folio?" title="Cómo se lee un folio">
          <FolioExplicado
            folio={ejemplo?.folio ?? "NEX-LJ75100126-0007-JA.CE-R2"}
            elaboro={ejemplo?.elaboro ?? null}
            intervinieron={ejemplo?.intervinieron ?? []}
            revision={ejemplo?.revision}
          />
          <p style={{ margin: "10px 0 0" }}>
            El folio lo emite el servidor al crear la cotización, con la nomenclatura de RH de quien la hace y su propio consecutivo. Al enviarla se
            agregan las siglas de quienes intervinieron (revisó, aprobó, envió) y, desde el segundo envío, la revisión. El tipo no va en el folio: es un
            filtro.
          </p>
        </InfoPopover>
        </span>
        <span className={s.espacio} />
        {primeraCarga && !items.length ? (
          // Mientras llega la lista se aparta el lugar de las cifras: en el teléfono pasan a un renglón propio y empujaban todo lo de abajo.
          <div className={s.cifras} aria-hidden="true">
            <span className={`ui-skeleton ${s.cifraEsq}`} />
            <span className={`ui-skeleton ${s.cifraEsq}`} />
          </div>
        ) : null}
        {items.length ? (
          <div className={s.cifras} aria-label="Resumen de cotizaciones">
            {cifraPorCerrar.cuantas ? (
              <button type="button" className={s.cifra} onClick={() => elegirEstado("ENVIADA")} title="Ver las enviadas">
                <span className={s.cifraRotulo}>
                  Por cerrar · {cifraPorCerrar.cuantas === 1 ? "1 enviada" : `${cifraPorCerrar.cuantas} enviadas`}
                </span>
                <span className={s.cifraValor}>{textoDeSuma(cifraPorCerrar.suma) ?? cifraPorCerrar.cuantas}</span>
              </button>
            ) : null}
            {cifraPorIniciar.cuantas ? (
              <button
                type="button"
                className={s.cifra}
                onClick={() => {
                  setEstado("APROBADA");
                  cambiarFiltros({ soloSinProyecto: true });
                }}
                title="Ver las ganadas que faltan por arrancar"
              >
                <span className={s.cifraRotulo}>
                  Ganadas · {cifraPorIniciar.cuantas === 1 ? "1 por iniciar" : `${cifraPorIniciar.cuantas} por iniciar`}
                </span>
                <span className={s.cifraValor}>{textoDeSuma(cifraPorIniciar.suma) ?? cifraPorIniciar.cuantas}</span>
              </button>
            ) : null}
          </div>
        ) : null}
        {/* Lo vencido vive en su archivo: se ve y se reactiva (Adam, 18-12-2026). */}
        <ButtonLink variant="secondary" href="/erp/cotizaciones/archivo">
          Archivo
        </ButtonLink>
        {sinRegistros ? null : (
          <ButtonLink variant="primary" href="/erp/cotizaciones/nueva" iconStart={<Ico nombre="plus" />} kbd="N">
            Nueva cotización
          </ButtonLink>
        )}
      </header>

      {viejos || error ? (
        <div className={s.avisos}>
          {viejos ? (
            <Alert
              tone="warning"
              action={
                // En el teléfono la ficha «Borrador» de abajo hace lo mismo: un control menos en la primera pantalla.
                <span className={s.soloEscritorio}>
                  <LinkButton
                    onClick={() => {
                      setEstado("BORRADOR");
                      cambiarFiltros({ q: "" });
                    }}
                  >
                    Ver borradores
                  </LinkButton>
                </span>
              }
            >
              {viejos === 1 ? "1 borrador con folio viejo" : `${viejos} borradores con folio viejo`}, sin nomenclatura.
            </Alert>
          ) : null}
          {error ? (
            <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
              {error}
            </Alert>
          ) : null}
        </div>
      ) : null}

      {sinPermiso ? (
        <div className={s.tarjeta}>
          <div className={s.vacio}>
            <span className={s.vacioIcono}>
              <Ico nombre="eye" size={22} />
            </span>
            <h2>No tienes permiso para ver las cotizaciones</h2>
            <p>Tu rol no incluye este módulo. Si lo necesitas, pídeselo a quien administra los accesos.</p>
          </div>
        </div>
      ) : sinRegistros ? (
        <div className={s.tarjeta}>
          <div className={s.vacio}>
            <span className={s.vacioIcono}>
              <Ico nombre="file" size={22} />
            </span>
            <h2>Todavía no hay cotizaciones</h2>
            <p>Elige el cliente y el proyecto, captura las partidas y la cotización toma su folio sola. Desde ahí la mandas por correo.</p>
            <ButtonLink variant="primary" href="/erp/cotizaciones/nueva">
              Crear la primera
            </ButtonLink>
          </div>
        </div>
      ) : (
        <>
          <BarraDeBusqueda
            ref={buscador}
            filtros={filtros}
            onFiltros={cambiarFiltros}
            onQuitarTodo={quitarFiltros}
            responsables={responsables}
            agrupar={agrupa}
            onAgrupar={(a) => {
              setAgrupa(a);
              setColapsados(new Set());
            }}
          />
          <div className={s.fichasFila}>
            <FichasDeEstado conteo={conteo} total={delasFacetas.length} activo={estado} onElegir={elegirEstado} />
            <span className={s.espacio} />
            {!primeraCarga && visibles.length && paginas > 1 ? (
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

          {primeraCarga ? (
            <div className={s.tarjeta} aria-busy="true">
              <div className={s.esqueleto}>
                <SkeletonRows rows={6} label="Cargando las cotizaciones" />
              </div>
            </div>
          ) : visibles.length ? (
            <TablaCotizaciones
              grupos={grupos}
              agrupada={agrupa !== "ninguna"}
              cuantas={visibles.length}
              suma={sumaVista}
              orden={orden}
              onOrden={setOrden}
              ahora={ahora}
              acciones={{ onDecidir: (row, tipo) => void abrirDecision(row, tipo), onPdf: (row) => void descargarPdf(row) }}
              seleccion={seleccion}
              onAlternar={(id) =>
                setSeleccion((previa) => {
                  const siguiente = new Set(previa);
                  if (siguiente.has(id)) siguiente.delete(id);
                  else siguiente.add(id);
                  return siguiente;
                })
              }
              onAlternarVarias={(ids, marcar) =>
                setSeleccion((previa) => {
                  const siguiente = new Set(previa);
                  for (const id of ids) {
                    if (marcar) siguiente.add(id);
                    else siguiente.delete(id);
                  }
                  return siguiente;
                })
              }
              colapsados={colapsados}
              onColapsar={(clave) =>
                setColapsados((previo) => {
                  const siguiente = new Set(previo);
                  if (siguiente.has(clave)) siguiente.delete(clave);
                  else siguiente.add(clave);
                  return siguiente;
                })
              }
            />
          ) : items.length ? (
            <div className={s.tarjeta}>
              <div className={s.vacio}>
                <span className={s.vacioIcono}>
                  <Ico nombre="filter" size={22} />
                </span>
                <h2>Nada con estos filtros</h2>
                <p>{hayFiltros ? "Quita alguno para ver más cotizaciones." : "No hay cotizaciones que mostrar."}</p>
                <Button onClick={quitarFiltros}>Quitar filtros</Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {marcadas.length ? (
        <BarraMasiva cuantas={marcadas.length} suma={textoDeSuma(sumaMarcadas)} onAccion={setMasiva} onQuitar={() => setSeleccion(new Set())} />
      ) : null}
      {masiva ? (
        <DialogoMasivo
          accion={masiva}
          filas={marcadas}
          onCerrar={() => setMasiva(null)}
          onTerminar={(hechas) => {
            setMasiva(null);
            if (hechas.length) {
              setSeleccion((previa) => new Set([...previa].filter((id) => !hechas.some((h) => h.id === id))));
              void cargar();
            }
          }}
        />
      ) : null}
      {decision?.tipo === "ganada" ? (
        <DialogoGanada
          detalle={decision.detalle}
          onCerrar={() => setDecision(null)}
          onSinProyecto={(mensaje) => {
            setDecision(null);
            setError(mensaje);
            void cargar();
          }}
        />
      ) : null}
      {decision?.tipo === "perdida" ? (
        <DialogoPerdida
          detalle={decision.detalle}
          onCerrar={() => setDecision(null)}
          onHecho={() => {
            setDecision(null);
            void cargar();
          }}
        />
      ) : null}
    </div>
  );
}
