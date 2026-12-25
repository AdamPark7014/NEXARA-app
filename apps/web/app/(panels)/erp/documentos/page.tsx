"use client";

/**
 * Documentos (maqueta del 24-12-2026): cartas, oficios e informes con la portada de las cotizaciones. A la izquierda la
 * lista; al lado, la hoja del elegido con Editar, PDF y Emitir. En el teléfono, tocar uno abre su pantalla.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  DeQue,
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
  TarjetaFila,
  useConDetalle,
  useFilaAbierta,
} from "@/components/base";
import { useUser } from "@/components/UserContext";
import {
  DESTINOS_DOCUMENTO,
  NOMBRE_TIPO,
  QUE_ES,
  ligaDe,
  listarDocumentos,
  resumenDocumentos,
  type DestinoDocumento,
  type DocumentoFila,
  type EstadoDocumento,
  type ResumenDocumentos,
} from "@/lib/documentos-api";
import { formatApiError } from "@/lib/erp-api";
import { useFiltrosEnUrl } from "@/lib/regreso";
import { PanelDocumento } from "./_piezas/FichaDocumento";
import s from "./_piezas/documentos.module.css";

/** «Míos»: lo que hizo esta persona, también lo que Nexi le dejó ahí (Adam, 19-12-2026). */
type Cuales = "todos" | "mios" | DestinoDocumento;
type Estado = EstadoDocumento | "todos";

const CUALES: Array<{ id: Cuales; label: string; dot?: "info" | "success" | "warning" | "neutral" }> = [
  { id: "todos", label: "Todos" },
  { id: "mios", label: "Míos" },
  { id: "PROYECTO", label: "Proyectos", dot: "info" },
  { id: "SERVICIO", label: "Servicios", dot: "success" },
  { id: "OPERATIVO", label: "Clientes finales", dot: "warning" },
  { id: "INTERNO", label: "Internos", dot: "neutral" },
];
const ESTADOS: Array<{ id: Estado; label: string }> = [
  { id: "todos", label: "Todos" },
  { id: "BORRADOR", label: "Borradores" },
  { id: "EMITIDO", label: "Emitidos" },
];
const DE_UN_JALON = 100;

const FECHA = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "America/Mexico_City" });
const FECHA_CON_ANIO = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" });
function fecha(iso: string): string {
  const d = new Date(iso);
  return (d.getFullYear() === new Date().getFullYear() ? FECHA : FECHA_CON_ANIO).format(d).replace(/\./g, "");
}

export default function DocumentosPage() {
  const { user, token } = useUser();
  const conDetalle = useConDetalle();
  const [cuales, setCuales] = useState<Cuales>("todos");
  const [estado, setEstado] = useState<Estado>("todos");
  const [buscar, setBuscar] = useState("");
  const [buscarYa, setBuscarYa] = useState("");
  const [limite, setLimite] = useState(DE_UN_JALON);
  const [filas, setFilas] = useState<DocumentoFila[] | null>(null);
  const [resumen, setResumen] = useState<ResumenDocumentos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [elegido, setElegido] = useState<number | null>(null);
  const peticion = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setBuscarYa(buscar.trim()), 250);
    return () => clearTimeout(t);
  }, [buscar]);

  useFiltrosEnUrl(
    { de: cuales === "todos" ? null : cuales, estado: estado === "todos" ? null : estado, q: buscarYa, ver: elegido ? String(elegido) : null },
    (leidos) => {
      if (CUALES.some((c) => c.id === leidos.de)) setCuales(leidos.de as Cuales);
      if (ESTADOS.some((e) => e.id === leidos.estado)) setEstado(leidos.estado as Estado);
      if (leidos.q) {
        setBuscar(leidos.q);
        setBuscarYa(leidos.q);
      }
      if (Number(leidos.ver)) setElegido(Number(leidos.ver));
    },
  );

  const cargar = useCallback(async () => {
    if (!token) return;
    const n = ++peticion.current;
    setCargando(true);
    const filtros = { estado: estado === "todos" ? null : estado, buscar: buscarYa };
    // Los contadores son un extra: si fallan, la lista se ve igual.
    void resumenDocumentos(token, filtros)
      .then((r) => (n === peticion.current ? setResumen(r) : undefined))
      .catch(() => undefined);
    try {
      const recibidas = await listarDocumentos(token, {
        ...filtros,
        destino: (DESTINOS_DOCUMENTO as readonly string[]).includes(cuales) ? (cuales as DestinoDocumento) : null,
        mios: cuales === "mios",
        limite,
      });
      if (n !== peticion.current) return;
      setFilas(recibidas);
      setError(null);
    } catch (e) {
      if (n === peticion.current) setError(formatApiError(e, "No se pudieron cargar los documentos."));
    } finally {
      if (n === peticion.current) setCargando(false);
    }
  }, [token, cuales, estado, buscarYa, limite]);
  useEffect(() => void cargar(), [cargar]);

  const cambiar = (fn: () => void) => {
    setLimite(DE_UN_JALON);
    fn();
  };
  const cuantos = (c: Cuales) => (resumen ? (c === "todos" ? resumen.todos : c === "mios" ? resumen.mios : resumen.destinos[c]) : undefined);
  const hayFiltro = cuales !== "todos" || estado !== "todos" || Boolean(buscarYa);
  /** El elegido o, si un filtro lo quitó, el primero. */
  const { abierta: abierto, retener } = useFilaAbierta({ activo: conDetalle, todas: filas ?? [], visibles: filas ?? [], elegida: elegido, filtro: [cuales, estado, buscarYa].join("|") });
  const nuevo = (
    <ButtonLink variant="primary" href="/erp/documentos/nuevo" iconStart={<AddRoundedIcon aria-hidden />}>
      Nuevo documento
    </ButtonLink>
  );

  // Sin ningún documento no hay qué filtrar ni buscar: queda el aviso con su botón, una sola vez.
  const vacioDelTodo = !error && Boolean(filas) && !filas?.length && !hayFiltro;

  return (
    <ModulePage
      card={false}
      title="Documentos"
      description="Cartas, oficios e informes con la misma portada que las cotizaciones."
      secondaryActions={vacioDelTodo ? undefined : <Segmented<Estado> ariaLabel="Estado" value={estado} onChange={(e) => cambiar(() => setEstado(e))} items={ESTADOS} />}
      primaryAction={vacioDelTodo ? undefined : nuevo}
      before={
        error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null
      }
    >
      {vacioDelTodo ? null : <div className={s.filtros}>
        <FilterChips ariaLabel="De qué son">
          {CUALES.map((c) => (
            <FilterChip key={c.id} active={cuales === c.id} count={cuantos(c.id)} dot={c.dot} onClick={() => cambiar(() => setCuales(c.id))}>
              {c.label}
            </FilterChip>
          ))}
        </FilterChips>
        <SearchInput
          placeholder="Folio, asunto o destinatario"
          aria-label="Buscar documentos"
          value={buscar}
          onChange={(e) => cambiar(() => setBuscar(e.target.value))}
        />
      </div>}

      {!filas ? (
        error ? null : (
          <SkeletonRows rows={6} label="Cargando documentos" />
        )
      ) : filas.length ? (
        <MaestroDetalle
          etiqueta="El documento elegido"
          className={s.maestro}
          detalle={
            abierto && token ? (
              <PanelDocumento key={abierto.id} token={token} id={abierto.id} version={`${abierto.estado}|${abierto.updatedAt}`} onCambio={(sigue) => {
                if (sigue) retener(abierto);
                return cargar();
              }} />
            ) : null
          }
        >
          <div className={s.columna} aria-busy={cargando || undefined}>
            <ListaDeTarjetas etiqueta="Documentos">
              {filas.map((d) => (
                <TarjetaFila
                  key={d.id}
                  href={`/erp/documentos/${d.id}`}
                  activa={abierto?.id === d.id}
                  onElegir={conDetalle ? () => setElegido(d.id) : undefined}
                >
                  <Fila d={d} yo={Number(user?.id)} />
                </TarjetaFila>
              ))}
            </ListaDeTarjetas>
            {filas.length >= limite ? (
              <span className={s.mas100}>
                <Button loading={cargando} onClick={() => setLimite((l) => l + 200)}>
                  Ver más antiguos
                </Button>
              </span>
            ) : null}
          </div>
        </MaestroDetalle>
      ) : hayFiltro ? (
        <EmptyState
          title="Nada con estos filtros"
          description="Prueba con otra palabra o quita los filtros."
          tone="neutral"
          action={
            <Button
              onClick={() => {
                setCuales("todos");
                setEstado("todos");
                setBuscar("");
                setBuscarYa("");
              }}
            >
              Quitar filtros
            </Button>
          }
        />
      ) : (
        <EmptyState
          title="Todavía no hay documentos"
          description="Una carta, un oficio o un informe sale con la misma portada que las cotizaciones."
          tone="neutral"
          action={nuevo}
        />
      )}
    </ModulePage>
  );
}

function Fila({ d, yo }: { d: DocumentoFila; yo: number }) {
  const emitido = d.estado === "EMITIDO";
  return (
    <span className={s.fila}>
      <span className={s.folio}>
        <span>{d.folio}</span>
        <span>{fecha(d.emitidoAt ?? d.updatedAt)}</span>
      </span>
      <span className={s.texto}>
        <b>{d.titulo}</b>
        <span>
          {[NOMBRE_TIPO[d.tipo] ?? d.tipo, d.destinatario ? `para ${d.destinatario}` : null, d.autor && d.autor.id !== yo ? `de ${d.autor.nombre}` : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <span className={s.deQue}>
          <DeQue que={QUE_ES[d.destino]} nombre={d.destino === "INTERNO" ? null : ligaDe(d)} />
        </span>
      </span>
      <span className={s.estado}>
        <Badge tone={emitido ? "success" : "warning"} dot>
          {emitido ? "Emitido" : "Borrador"}
        </Badge>
      </span>
    </span>
  );
}
