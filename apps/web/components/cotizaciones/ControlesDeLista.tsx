"use client";

import { forwardRef } from "react";
import { Button } from "@/components/base";
import { ESTADOS, ESTADO_LABEL, SEGMENTOS, SEGMENTO_LABEL, type EstadoCotizacion } from "@/lib/cotizaciones-api";
import {
  AGRUPACIONES,
  ORDENES,
  PENDIENTES,
  PERIODOS,
  etiquetaDePeriodo,
  filtrosPuestos,
  type Agrupacion,
  type FiltrosLista,
  type Orden,
  type Pendiente,
  type Responsable,
} from "@/lib/cotizaciones-lista";
import { Desplegable, OpcionDeMenu } from "./desplegable";
import { Ico } from "./iconos";
import s from "./cotizaciones.module.css";

function Faceta({ k, v, onQuitar }: { k: string; v: string; onQuitar: () => void }) {
  return (
    <span className={s.faceta}>
      <span className={s.facetaK}>{k}</span>
      <span className={s.facetaV}>
        {v}
        <button type="button" className={s.facetaX} onClick={onQuitar} aria-label={`Quitar el filtro ${k}: ${v}`}>
          <Ico nombre="x" size={12} strokeWidth={2.2} />
        </button>
      </span>
    </span>
  );
}

function Eleccion({
  tipo,
  marcada,
  onClick,
  children,
}: {
  tipo: "radio" | "checkbox";
  marcada: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" role={tipo} aria-checked={marcada} className={s.eleccion} onClick={onClick}>
      <span className={s.eleccionMarca} data-cuadro={tipo === "checkbox" ? "true" : undefined} aria-hidden="true">
        {marcada ? <Ico nombre="check" size={11} strokeWidth={3} /> : null}
      </span>
      {children}
    </button>
  );
}

function OpcionDeVista({ marcada, onClick, children }: { marcada: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={marcada} className={s.opcion} onClick={onClick}>
      <span className={s.opcionMarca} aria-hidden="true">
        {marcada ? <Ico nombre="check" size={14} strokeWidth={2.4} /> : null}
      </span>
      {children}
    </button>
  );
}

/**
 * Barra de búsqueda con facetas: el texto, las fichas de lo que ya se filtró (cada una se quita sola),
 * «Filtros (n)» y «Vista» (agrupar, ordenar, marcar varias). Solo ofrece facetas que salen de datos que la lista de
 * verdad trae.
 */
export const BarraDeBusqueda = forwardRef<
  HTMLInputElement,
  {
    filtros: FiltrosLista;
    onFiltros: (cambio: Partial<FiltrosLista>) => void;
    onQuitarTodo: () => void;
    responsables: Responsable[];
    agrupar: Agrupacion;
    onAgrupar: (a: Agrupacion) => void;
    orden: Orden;
    onOrdenar: (o: Orden) => void;
    /** Marcando varias para una acción en lote. */
    marcando: boolean;
    onMarcar: (marcando: boolean) => void;
    /** En el teléfono el estado se elige en Filtros (no en fichas) y las acciones sueltas de la página van en el menú. */
    telefono?: { estado: EstadoCotizacion | null; onEstado: (e: EstadoCotizacion | null) => void; conteo: Record<EstadoCotizacion, number>; opciones: React.ReactNode };
  }
>(function BarraDeBusqueda({ filtros, onFiltros, onQuitarTodo, responsables, agrupar, onAgrupar, orden, onOrdenar, marcando, onMarcar, telefono }, ref) {
  const puestos = filtrosPuestos(filtros) + (telefono?.estado ? 1 : 0);
  const nombreDe = (id: number) => responsables.find((r) => r.id === id)?.nombre ?? "Otra persona";
  const resp = filtros.responsables;

  return (
    <div className={s.controles} role="search">
      <div className={s.busca}>
        <Ico nombre="search" size={16} className={s.buscaLupa} />
        <span className={s.facetas}>
          {telefono?.estado ? <Faceta k="Estado" v={ESTADO_LABEL[telefono.estado]} onQuitar={() => telefono.onEstado(null)} /> : null}
          {filtros.periodo ? <Faceta k="Periodo" v={etiquetaDePeriodo(filtros.periodo)} onQuitar={() => onFiltros({ periodo: null })} /> : null}
          {resp.length ? (
            <Faceta
              k="Responsable"
              v={resp.length > 1 ? `${nombreDe(resp[0]!)} +${resp.length - 1}` : nombreDe(resp[0]!)}
              onQuitar={() => onFiltros({ responsables: [] })}
            />
          ) : null}
          {filtros.segmento ? (
            <Faceta k="Tipo" v={SEGMENTO_LABEL[filtros.segmento as keyof typeof SEGMENTO_LABEL] ?? filtros.segmento} onQuitar={() => onFiltros({ segmento: null })} />
          ) : null}
          {filtros.soloSinProyecto ? <Faceta k="Ganadas" v="Sin proyecto" onQuitar={() => onFiltros({ soloSinProyecto: false })} /> : null}
          {filtros.pendiente ? <Faceta k="Pendientes" v={PENDIENTES[filtros.pendiente]} onQuitar={() => onFiltros({ pendiente: null })} /> : null}
        </span>
        <label htmlFor="buscar-cotizaciones" className="ui-sr-only">
          Buscar cotizaciones
        </label>
        <input
          id="buscar-cotizaciones"
          ref={ref}
          type="search"
          className={s.buscaCampo}
          value={filtros.q}
          onChange={(e) => onFiltros({ q: e.target.value })}
          placeholder="Buscar folio o cliente"
          autoComplete="off"
        />
      </div>

      <Desplegable
        etiqueta={puestos ? `Filtros (${puestos})` : "Filtros"}
        rol="dialog"
        alinear="fin"
        boton={
          <>
            <Ico nombre="filter" />
            {telefono ? null : "Filtros"}
            {puestos ? <span className={s.numeroChip}>{puestos}</span> : null}
          </>
        }
        claseBoton={telefono ? `${s.botonControl} ${s.soloIcono}` : s.botonControl}
      >
        {() => (
          <div className={s.panelAncho}>
            {telefono ? (
              <>
                <p className={s.panelTitulo}>Estado</p>
                <div role="radiogroup" aria-label="Estado">
                  <Eleccion tipo="radio" marcada={!telefono.estado} onClick={() => telefono.onEstado(null)}>
                    Todas
                  </Eleccion>
                  {ESTADOS.map((e) => (
                    <Eleccion key={e} tipo="radio" marcada={telefono.estado === e} onClick={() => telefono.onEstado(e)}>
                      {ESTADO_LABEL[e]} · {telefono.conteo[e]}
                    </Eleccion>
                  ))}
                </div>
              </>
            ) : null}
            <p className={s.panelTitulo}>Tipo</p>
            <div role="radiogroup" aria-label="Tipo">
              <Eleccion tipo="radio" marcada={!filtros.segmento} onClick={() => onFiltros({ segmento: null })}>
                Todos
              </Eleccion>
              {SEGMENTOS.map((g) => (
                <Eleccion key={g} tipo="radio" marcada={filtros.segmento === g} onClick={() => onFiltros({ segmento: g })}>
                  {SEGMENTO_LABEL[g]}
                </Eleccion>
              ))}
            </div>
            <p className={s.panelTitulo}>Periodo</p>
            <div role="radiogroup" aria-label="Periodo">
              <Eleccion tipo="radio" marcada={!filtros.periodo} onClick={() => onFiltros({ periodo: null })}>
                Siempre
              </Eleccion>
              {PERIODOS.map((p) => (
                <Eleccion key={p.id} tipo="radio" marcada={filtros.periodo === p.id} onClick={() => onFiltros({ periodo: p.id })}>
                  {p.label}
                </Eleccion>
              ))}
            </div>
            {responsables.length ? (
              <>
                <p className={s.panelTitulo}>Responsable</p>
                <div role="group" aria-label="Responsable">
                  {responsables.map((r) => (
                    <Eleccion
                      key={r.id}
                      tipo="checkbox"
                      marcada={resp.includes(r.id)}
                      onClick={() => onFiltros({ responsables: resp.includes(r.id) ? resp.filter((x) => x !== r.id) : [...resp, r.id] })}
                    >
                      {r.nombre}
                    </Eleccion>
                  ))}
                </div>
              </>
            ) : null}
            <p className={s.panelTitulo}>Pendientes</p>
            <Eleccion tipo="checkbox" marcada={filtros.soloSinProyecto} onClick={() => onFiltros({ soloSinProyecto: !filtros.soloSinProyecto })}>
              Ganadas sin proyecto
            </Eleccion>
            {(Object.keys(PENDIENTES) as Pendiente[]).map((p) => (
              <Eleccion key={p} tipo="checkbox" marcada={filtros.pendiente === p} onClick={() => onFiltros({ pendiente: filtros.pendiente === p ? null : p })}>
                {PENDIENTES[p]}
              </Eleccion>
            ))}
            <div className={s.panelPie}>
              <Button size="sm" variant="ghost" disabled={!puestos && !filtros.q} onClick={onQuitarTodo}>
                Quitar filtros
              </Button>
            </div>
          </div>
        )}
      </Desplegable>

      <Desplegable
        etiqueta={telefono ? "Vista y más" : "Vista"}
        alinear="fin"
        boton={
          <>
            <Ico nombre={telefono ? "more" : "layers"} />
            {telefono ? null : "Vista"}
          </>
        }
        claseBoton={telefono ? `${s.botonControl} ${s.soloIcono}` : s.botonControl}
      >
        {(cerrar) => (
          <>
            <p className={s.panelTitulo}>Agrupar por</p>
            {AGRUPACIONES.map((a) => (
              <OpcionDeVista
                key={a.id}
                marcada={agrupar === a.id}
                onClick={() => {
                  onAgrupar(a.id);
                  cerrar();
                }}
              >
                {a.label}
              </OpcionDeVista>
            ))}
            <p className={s.panelTitulo}>Ordenar</p>
            {ORDENES.map((o) => (
              <OpcionDeVista
                key={o.id}
                marcada={orden === o.id}
                onClick={() => {
                  onOrdenar(o.id);
                  cerrar();
                }}
              >
                {o.label}
              </OpcionDeVista>
            ))}
            <div className={s.panelPie}>
              <OpcionDeMenu
                icono={<Ico nombre="check" />}
                onClick={() => {
                  onMarcar(!marcando);
                  cerrar();
                }}
              >
                {marcando ? "Dejar de marcar" : "Marcar varias"}
              </OpcionDeMenu>
              {telefono?.opciones}
            </div>
          </>
        )}
      </Desplegable>
    </div>
  );
});

/** «1–10 de 10 ‹ ›»: la página de la vista. */
export function Paginador({
  desde,
  hasta,
  total,
  pagina,
  paginas,
  onPagina,
}: {
  desde: number;
  hasta: number;
  total: number;
  pagina: number;
  paginas: number;
  onPagina: (p: number) => void;
}) {
  return (
    <nav className={s.pager} aria-label="Páginas de la lista">
      <span aria-live="polite">{total ? `${desde}–${hasta} de ${total}` : "0 de 0"}</span>
      <button type="button" className={s.pagerBoton} onClick={() => onPagina(pagina - 1)} disabled={pagina <= 0} aria-label="Página anterior">
        <Ico nombre="left" size={16} />
      </button>
      <button type="button" className={s.pagerBoton} onClick={() => onPagina(pagina + 1)} disabled={pagina >= paginas - 1} aria-label="Página siguiente">
        <Ico nombre="right" size={16} />
      </button>
    </nav>
  );
}
