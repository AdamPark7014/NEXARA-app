"use client";

import { forwardRef } from "react";
import { Button, Kbd } from "@/components/base";
import { ESTADOS, ESTADO_LABEL, SEGMENTOS, SEGMENTO_LABEL, type EstadoCotizacion } from "@/lib/cotizaciones-api";
import {
  AGRUPACIONES,
  PERIODOS,
  etiquetaDePeriodo,
  filtrosPuestos,
  type Agrupacion,
  type FiltrosLista,
  type Responsable,
} from "@/lib/cotizaciones-lista";
import { Desplegable } from "./desplegable";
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

/**
 * Barra de búsqueda con facetas: el texto, las fichas de lo que ya se filtró (cada una se quita sola),
 * «Filtros (n)» y «Agrupar». Solo ofrece facetas que salen de datos que la lista de verdad trae.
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
  }
>(function BarraDeBusqueda({ filtros, onFiltros, onQuitarTodo, responsables, agrupar, onAgrupar }, ref) {
  const puestos = filtrosPuestos(filtros);
  const nombreDe = (id: number) => responsables.find((r) => r.id === id)?.nombre ?? "Otra persona";
  const resp = filtros.responsables;
  const agrupacionActual = AGRUPACIONES.find((a) => a.id === agrupar)!;

  return (
    <div className={s.controles} role="search">
      <div className={s.busca}>
        <Ico nombre="search" size={16} className={s.buscaLupa} />
        <span className={s.facetas}>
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
          placeholder="Buscar por folio, cliente o persona"
          autoComplete="off"
        />
        <Kbd>/</Kbd>
      </div>

      <Desplegable
        etiqueta={puestos ? `Filtros (${puestos})` : "Filtros"}
        rol="dialog"
        alinear="fin"
        boton={
          <>
            <Ico nombre="filter" />
            Filtros
            {puestos ? <span className={s.numeroChip}>{puestos}</span> : null}
          </>
        }
        claseBoton={`${s.botonControl}`}
      >
        {() => (
          <div className={s.panelAncho}>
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
            <div className={s.panelPie}>
              <Button size="sm" variant="ghost" disabled={!puestos && !filtros.q} onClick={onQuitarTodo}>
                Quitar filtros
              </Button>
            </div>
          </div>
        )}
      </Desplegable>

      <Desplegable
        etiqueta={`Agrupar: ${agrupacionActual.label}`}
        alinear="fin"
        boton={
          <>
            <Ico nombre="layers" />
            {agrupar === "ninguna" ? "Agrupar" : `Agrupar: ${agrupacionActual.label}`}
          </>
        }
        claseBoton={s.botonControl}
      >
        {(cerrar) =>
          AGRUPACIONES.map((a) => (
            <button
              key={a.id}
              type="button"
              role="menuitemradio"
              aria-checked={agrupar === a.id}
              className={s.opcion}
              onClick={() => {
                onAgrupar(a.id);
                cerrar();
              }}
            >
              <span className={s.opcionMarca} aria-hidden="true">
                {agrupar === a.id ? <Ico nombre="check" size={14} strokeWidth={2.4} /> : null}
              </span>
              {a.label}
            </button>
          ))
        }
      </Desplegable>
    </div>
  );
});

/** Fichas de estado con su conteo: «Todas 10 · Borrador 4 · Enviada 2…». Las que no tienen nada no estorban. */
export function FichasDeEstado({
  conteo,
  total,
  activo,
  onElegir,
}: {
  conteo: Record<EstadoCotizacion, number>;
  total: number;
  activo: EstadoCotizacion | null;
  onElegir: (e: EstadoCotizacion | null) => void;
}) {
  return (
    <div className={s.fichas} role="group" aria-label="Filtrar por estado" data-scroll-x>
      <button type="button" className={s.ficha} aria-pressed={!activo} onClick={() => onElegir(null)}>
        Todas <span className={s.fichaN}>{total}</span>
      </button>
      {ESTADOS.filter((e) => conteo[e] > 0 || activo === e).map((e) => (
        <button key={e} type="button" className={s.ficha} aria-pressed={activo === e} onClick={() => onElegir(activo === e ? null : e)}>
          {ESTADO_LABEL[e]} <span className={s.fichaN}>{conteo[e]}</span>
        </button>
      ))}
    </div>
  );
}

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
