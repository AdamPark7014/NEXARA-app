"use client";

import { useFiltrosEnUrl } from "@/lib/regreso";
import Link from "next/link";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import FilterAltOffOutlinedIcon from "@mui/icons-material/FilterAltOffOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import TrafficOutlinedIcon from "@mui/icons-material/TrafficOutlined";
import EditNoteRoundedIcon from "@mui/icons-material/EditNoteRounded";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import CloudOffOutlinedIcon from "@mui/icons-material/CloudOffOutlined";
import BusinessOutlinedIcon from "@mui/icons-material/BusinessOutlined";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  DataTable,
  FilterChip,
  FilterChips,
  FranjaVertiente,
  LinkButton,
  ModulePage,
  ModuleToolbar,
  PersonCell,
  ProgressCell,
  SearchInput,
  Select,
  Stat,
  StatRow,
  StatusBadge,
  WhenCell,
  type Column,
  type Tone,
} from "@/components/base";
import { useHiddenModuleIds } from "@/lib/use-hidden-modules";
import { useUser } from "@/components/UserContext";
import { seccionesDeProyectos } from "@/lib/secciones-de-area";
import { usePuedeVerCostos } from "@/components/costos/piezas";
import { DIRECCION_VISIBLE, ROLES_DE_OBRA } from "@/lib/direccion-api";
import { resolveV2RoleKey } from "@/lib/rbac/role-mapping";
import { formatApiError } from "@/lib/erp-api";
import { getListaProyectos, pct, pesos, type ListaProyectos } from "@/lib/costos";
import { isInactiveClient, listSalesClients, type SalesClient } from "@/lib/sales-api";
import {
  ESTADOS_PROYECTO,
  ESTADO_PROYECTO_LABEL,
  ESTADO_TONO,
  SALUD_TONO,
  formatoFecha,
  listarProyectos,
  situacionClientesDeProyecto,
  type EstadoProyecto,
  type ProyectoFila,
} from "@/lib/proyectos-api";
import { hitoVencido, hoyISO } from "@/lib/proyecto-plan";
import { GRUPOS_CLIENTE, NOMBRE_GRUPO_CLIENTE, leerSituaciones, situacionDe, type GrupoCliente, type SituacionCliente } from "@/lib/clientes-de-proyecto";
import { getServiceProjectTypeLabel } from "@/lib/service-project-types";
import { toneDe } from "./_componentes/tono";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { Ico } from "@/components/cotizaciones/iconos";
import menu from "@/components/cotizaciones/cotizaciones.module.css";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import styles from "./lista.module.css";
import v2 from "./lista-v2.module.css";

/** Filtros de salud: «En riesgo» es la bandera calculada (incluye los retrasados). */
const FILTROS_SALUD = [
  { valor: "", etiqueta: "Todas" },
  { valor: "RIESGO", etiqueta: "En riesgo" },
  { valor: "RETRASADO", etiqueta: "Retrasados" },
  { valor: "EN_TIEMPO", etiqueta: "En tiempo" },
  { valor: "PLANEADO", etiqueta: "Por arrancar" },
  { valor: "SIN_PLAN", etiqueta: "Sin fecha de fin" },
  { valor: "INCOMPLETO", etiqueta: "Datos por llenar" },
] as const;

type FiltroSalud = (typeof FILTROS_SALUD)[number]["valor"];

const PUNTO_SALUD: Partial<Record<FiltroSalud, Tone>> = {
  INCOMPLETO: "neutral",
  RIESGO: "warning",
  RETRASADO: "danger",
  EN_TIEMPO: "success",
  PLANEADO: "info",
};

function esIncompleto(p: ProyectoFila): boolean {
  return p.resumen.salud === "INCOMPLETO" || p.resumen.completitud?.fichaOk === false || (p.status === "ACTIVE" && p.resumen.completitud?.planOk === false);
}
function cumpleSalud(p: ProyectoFila, filtro: FiltroSalud): boolean {
  if (!filtro) return true;
  if (filtro === "INCOMPLETO") return esIncompleto(p);
  if (filtro === "RIESGO") return p.resumen.enRiesgo;
  return p.resumen.salud === filtro;
}

function plazo(p: ProyectoFila): string {
  const r = p.resumen;
  if (r.salud === "TERMINADO") return r.diasDeRetraso > 0 ? `Entregado con ${r.diasDeRetraso} días de retraso` : "Entregado a tiempo";
  if (r.salud === "CANCELADO") return "Cancelado";
  if (r.diasDeRetraso > 0) return `${r.diasDeRetraso} día${r.diasDeRetraso === 1 ? "" : "s"} de retraso`;
  if (r.diasRestantes !== null) return r.diasRestantes === 0 ? "Vence hoy" : `Faltan ${r.diasRestantes} días`;
  return p.endDate ? "" : "Sin fecha de fin";
}

/** Color del punto de la fecha: rojo si va tarde, ámbar en riesgo, verde a tiempo. */
function tonoPlazo(p: ProyectoFila): Tone {
  const r = p.resumen;
  if (r.salud === "CANCELADO") return "neutral";
  if (r.salud === "TERMINADO") return r.diasDeRetraso > 0 ? "warning" : "success";
  if (r.diasDeRetraso > 0) return "danger";
  if (r.enRiesgo) return "warning";
  if (r.salud === "EN_TIEMPO") return "success";
  return "neutral";
}

/** La lista de proyectos, o los clientes de proyecto con lo que cada uno tiene abierto. */
type Vista = "proyectos" | "clientes";

/** Proyectos que siguen vivos: ni terminados ni cancelados. */
function esVigente(p: ProyectoFila): boolean {
  return p.status !== "COMPLETED" && p.status !== "CANCELLED";
}

/**
 * Filtro de estado de la lista (Adam, 14-12-2026: «proyectos actuales y proyectos anteriores»).
 * Vacío = actuales (planeados, en curso y en pausa); «ANTERIORES» = terminados y cancelados.
 */
const ANTERIORES = "ANTERIORES";
type FiltroEstado = EstadoProyecto | "" | typeof ANTERIORES;

function pasaEstado(p: ProyectoFila, filtro: FiltroEstado): boolean {
  if (filtro === ANTERIORES) return !esVigente(p);
  return filtro ? p.status === filtro : esVigente(p);
}

function origenAvance(origen: ProyectoFila["resumen"]["avance"]["origen"]): string {
  if (origen === "actividades") return "según actividades";
  if (origen === "hitos") return "según etapas";
  return "sin datos todavía";
}

export default function ProyectosPage() {
  const { user, token } = useUser();
  const { hidden: modulosOcultos } = useHiddenModuleIds();
  const router = useRouter();
  const hoy = useMemo(() => hoyISO(), []);
  const [muestra, setMuestra] = useState(false);
  useEffect(() => {
    setMuestra(new URLSearchParams(window.location.search).has("muestra"));
  }, []);

  const [items, setItems] = useState<ProyectoFila[]>([]);
  const [costos, setCostos] = useState<ListaProyectos | null>(null);
  const [errorCostos, setErrorCostos] = useState<string | null>(null);
  const [cargandoCostos, setCargandoCostos] = useState(true);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const qDiferida = useDeferredValue(q);
  const [estado, setEstado] = useState<FiltroEstado>("");
  const [salud, setSalud] = useState<FiltroSalud>("");
  /** La cifra «Con sobrecosto» filtra la lista a los proyectos cuyo costo real pasó de lo cotizado. */
  const [soloSobrecosto, setSoloSobrecosto] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("incompletos") === "1") setSalud("INCOMPLETO"); }, []);
  const [responsable, setResponsable] = useState("");
  /** Filtro por cliente: el id del cliente de operación, que es al que se liga el proyecto. */
  const [cliente, setCliente] = useState("");
  const [vista, setVista] = useState<Vista>("proyectos");
  /** Clientes de proyecto del padrón. `null`: aún no llegan, o este puesto no los puede listar. */
  const [clientes, setClientes] = useState<SalesClient[] | null>(null);
  /** Quién es cliente actual y quién anterior, según la API (por id del padrón). Vacío: aún no llega o no llegó. */
  const [situaciones, setSituaciones] = useState<Map<number, SituacionCliente>>(() => new Map());
  /** La pestaña de clientes abre en los actuales; los anteriores viven en su chip (Adam, 13-12-2026). */
  // `null` mientras nadie elige: abre en actuales o, si no hay, en el primer grupo que tiene a alguien.
  const [grupoClientes, setGrupoClientes] = useState<GrupoCliente | null>(null);
  const buscador = useRef<HTMLInputElement>(null);

  // Enlaces del tablero: /erp/proyectos?estado=ACTIVE&salud=RIESGO. Al volver de una ficha siguen los tuyos.
  useFiltrosEnUrl({ q, estado, salud, responsable, cliente, vista: vista === "clientes" ? "clientes" : null }, (leidos) => {
    const e = String(leidos.estado || "").toUpperCase();
    const s = String(leidos.salud || "").toUpperCase();
    if (leidos.q) setQ(leidos.q);
    if (e === ANTERIORES || (ESTADOS_PROYECTO as readonly string[]).includes(e)) setEstado(e as FiltroEstado);
    if (FILTROS_SALUD.some((f) => f.valor === s)) setSalud(s as FiltroSalud);
    if (leidos.responsable) setResponsable(leidos.responsable);
    // Desde la ficha de un cliente: /erp/proyectos?cliente=<id de operación>.
    if (/^\d+$/.test(leidos.cliente || "")) setCliente(leidos.cliente);
    if (leidos.vista === "clientes") setVista("clientes");
  });

  const cargar = useCallback(async () => {
    if (!token) return;
    setCargando(true);
    setError(null);
    try {
      // Se trae todo (cancelados incluidos) y se filtra aquí: son decenas, no miles.
      setItems(await listarProyectos(token, { incluirCancelados: true }));
    } catch (e) {
      // Un fallo al refrescar avisa, pero no borra lo que ya estaba en pantalla.
      setError(formatApiError(e, "No se pudieron cargar los proyectos"));
    } finally {
      setCargando(false);
    }
  }, [token]);

  const cargarCostos = useCallback(async () => {
    if (!token) return;
    setCargandoCostos(true);
    setErrorCostos(null);
    try { setCostos(await getListaProyectos(token, true)); }
    catch (e) { setErrorCostos(formatApiError(e, "No se pudieron cargar los márgenes reales.")); }
    finally { setCargandoCostos(false); }
  }, [token]);
  // Quien no ve el dinero de ningún proyecto (interruptor de visibilidad prendido) no lleva la columna «Margen real».
  const veAlgunMargen = !costos?.proyectos?.length || costos.proyectos.some((p) => !p.montosOcultos);
  const costoPorId = useMemo(() => new Map((costos?.proyectos ?? []).map((p) => [p.id, p])), [costos]);
  const conSobrecosto = useMemo(() => items.filter((p) => esVigente(p) && costoPorId.get(p.id)?.sobrecosto).length, [items, costoPorId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);
  useEffect(() => { void cargarCostos(); }, [cargarCostos]);

  // Los clientes de proyecto salen del mismo padrón que Clientes: los que se dieron de alta
  // ahí, los del alta rápida de una actividad y los que ya tienen un proyecto. Si este puesto
  // no los puede listar, la página queda como la lista de proyectos de siempre.
  useEffect(() => {
    if (!token) return;
    let vivo = true;
    listSalesClients(token, { sector: "PROYECTO" })
      .then((filas) => {
        if (!vivo) return;
        setClientes(
          filas
            .filter((c) => c && typeof c.name === "string")
            .sort((a, b) => a.name.localeCompare(b.name, "es")),
        );
      })
      .catch(() => {
        if (!vivo) return;
        setClientes(null);
      });
    // Actuales y anteriores los decide la API. Si no contesta, solo los inactivos del padrón quedan en anteriores.
    situacionClientesDeProyecto(token)
      .then((datos) => {
        if (vivo) setSituaciones(leerSituaciones(datos));
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [token]);

  // «/» busca, «n» abre el alta (fuera de campos de texto).
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (e.key === "/") {
        e.preventDefault();
        buscador.current?.focus();
      } else if (e.key === "n" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        router.push("/erp/proyectos/nuevo");
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [router]);

  const responsables = useMemo(() => {
    const porId = new Map<number, string>();
    for (const p of items) if (p.responsable) porId.set(p.responsable.id, p.responsable.nombre);
    return [...porId.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [items]);

  /** Clientes que ya tienen proyecto, para el filtro (aunque el padrón no se pueda listar). */
  const clientesConProyecto = useMemo(() => {
    const porId = new Map<number, string>();
    for (const p of items) if (p.client) porId.set(p.client.id, p.client.name);
    return [...porId.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [items]);

  /** Proyectos de cada cliente, por el id del cliente de operación. */
  const proyectosPorCliente = useMemo(() => {
    const porId = new Map<number, ProyectoFila[]>();
    for (const p of items) {
      const id = p.client?.id ?? p.clientId;
      const lista = porId.get(id);
      if (lista) lista.push(p);
      else porId.set(id, [p]);
    }
    return porId;
  }, [items]);

  const clientesVisibles = useMemo(() => {
    const texto = qDiferida.trim().toLowerCase();
    if (!clientes) return [];
    if (!texto) return clientes;
    return clientes.filter((c) =>
      [c.name, c.legalName, c.taxId].some((v) => (v ?? "").toLowerCase().includes(texto)),
    );
  }, [clientes, qDiferida]);

  /** Cuántos clientes hay en cada grupo (con la búsqueda puesta y sin ella) y los del grupo que se está viendo. */
  const gruposDeClientes = useMemo(() => {
    const cuenta = (lista: SalesClient[]) => {
      const n: Record<GrupoCliente, number> = { ACTUAL: 0, PROGRAMADO: 0, ANTERIOR: 0 };
      for (const c of lista) n[situacionDe(situaciones, c).grupo] += 1;
      return n;
    };
    const total = cuenta(clientes ?? []);
    // Todos en actuales: no hay chips ni grupo que elegir, la pestaña es la lista de siempre.
    const hayGrupos = total.PROGRAMADO > 0 || total.ANTERIOR > 0;
    const grupo: GrupoCliente = !hayGrupos
      ? "ACTUAL"
      : grupoClientes ?? (total.ACTUAL > 0 ? "ACTUAL" : GRUPOS_CLIENTE.find((g) => total[g] > 0) ?? "ACTUAL");
    return {
      hayGrupos,
      grupo,
      total,
      conBusqueda: cuenta(clientesVisibles),
      lista: clientesVisibles.filter((c) => situacionDe(situaciones, c).grupo === grupo),
    };
  }, [clientes, clientesVisibles, situaciones, grupoClientes]);

  /** Filtro de texto, responsable y cliente: la base de los conteos de los chips. */
  const porTexto = useMemo(() => {
    const texto = qDiferida.trim().toLowerCase();
    return items.filter((p) => {
      if (responsable && String(p.responsable?.id ?? "") !== responsable) return false;
      if (cliente && String(p.client?.id ?? p.clientId) !== cliente) return false;
      if (!texto) return true;
      return [
        p.title,
        p.client?.name,
        p.responsable?.nombre,
        p.description,
        p.scopeSummary,
        p.cotizacion?.quoteNumber,
      ].some((v) => (v ?? "").toLowerCase().includes(texto));
    });
  }, [items, qDiferida, responsable, cliente]);

  const visibles = useMemo(
    () =>
      porTexto.filter(
        (p) =>
          pasaEstado(p, estado) &&
          cumpleSalud(p, salud) &&
          (!soloSobrecosto || (esVigente(p) && Boolean(costoPorId.get(p.id)?.sobrecosto))),
      ),
    [porTexto, estado, salud, soloSobrecosto, costoPorId],
  );

  const conteos = useMemo(() => {
    const porEstado: Record<string, number> = { "": 0, [ANTERIORES]: 0 };
    for (const p of porTexto) {
      porEstado[p.status] = (porEstado[p.status] ?? 0) + 1;
      porEstado[esVigente(p) ? "" : ANTERIORES] += 1;
    }
    return { porEstado };
  }, [porTexto]);

  /** Cartera completa (sin filtros): lo que va en riesgo (cuenta a los atrasados, igual que su filtro) y lo atrasado. */
  const cifras = useMemo(() => {
    let atrasados = 0;
    let enRiesgo = 0;
    for (const p of items) {
      if (p.resumen.salud === "RETRASADO") atrasados += 1;
      if (p.resumen.enRiesgo) enRiesgo += 1;
    }
    return { atrasados, enRiesgo };
  }, [items]);

  const incompletosCount = useMemo(
    () => items.filter(esIncompleto).length,
    [items],
  );

  /** Semáforo activo que no es una de las tarjetas de arriba (llegó por una liga). */
  const filtroSinTarjeta = FILTROS_SALUD.find((f) => f.valor === salud && !["", "RIESGO", "RETRASADO", "INCOMPLETO"].includes(f.valor)) ?? null;
  const enTelefono = useAnchoMenorQue(601);
  const veCostos = usePuedeVerCostos();
  const hayFiltros = Boolean(q.trim() || estado || salud || responsable || cliente || soloSobrecosto);
  const quitarFiltros = () => {
    setSoloSobrecosto(false);
    setQ("");
    setEstado("");
    setSalud("");
    setResponsable("");
    setCliente("");
  };
  /** En el teléfono van dentro de «Filtros»: el botón dice cuántos hay puestos. */
  const filtrosPuestos = [estado, responsable, cliente].filter(Boolean).length;
  const primeraCarga = cargando && items.length === 0;
  const sinRegistros = !cargando && items.length === 0;

  const cambiarVista = (v: Vista) => {
    if (v === vista) return;
    setVista(v);
    router.replace(v === "clientes" ? "/erp/proyectos?vista=clientes" : "/erp/proyectos", { scroll: false });
  };

  /** «Ver proyectos» de un cliente: la lista de siempre, ya filtrada por él. */
  const verProyectosDe = (serviceClientId: number) => {
    setQ("");
    setEstado("");
    setSalud("");
    setResponsable("");
    setCliente(String(serviceClientId));
    setVista("proyectos");
    router.replace(`/erp/proyectos?cliente=${serviceClientId}`, { scroll: false });
  };

  // Un renglón por proyecto (canon de ERP: filas de 32 a 44 px, como Odoo y Linear). Lo que antes iba en una segunda
  // línea («según etapas», «3 en equipo», el tipo) es dato de apoyo: en el escritorio queda en el `title` y para el
  // lector de pantalla (`.apoyo`), y en la tarjeta del teléfono sí se lee.
  const columnas: Column<ProyectoFila>[] = [
    {
      key: "proyecto",
      label: "Proyecto",
      render: (p) => (
        <span className={styles.celdaProyecto} title={`${p.title} · ${getServiceProjectTypeLabel(p.projectType)}`}>
          <Link href={`/erp/proyectos/${p.id}`} className={styles.titulo} onClick={(e) => e.stopPropagation()}>
            {p.title}
          </Link>
          <span className={`${styles.sub} ${styles.soloTelefono}`}>
            {p.client?.name ?? "Sin cliente"} · {getServiceProjectTypeLabel(p.projectType)}
          </span>
          <span className={`${styles.sub} ${styles.apoyo}`}>{getServiceProjectTypeLabel(p.projectType)}</span>
        </span>
      ),
    },
    {
      key: "cliente",
      label: "Cliente",
      render: (p) => (
        <span className={styles.cliente} title={p.cotizacion?.quoteNumber ? `${p.client?.name ?? "Sin cliente"} · Cotización ${p.cotizacion.quoteNumber}` : p.client?.name ?? undefined}>
          <span className={styles.clienteNombre}>{p.client?.name ?? "Sin cliente"}</span>
          {p.cotizacion?.quoteNumber ? <span className={`${styles.sub} ${styles.apoyo}`}>Cotización {p.cotizacion.quoteNumber}</span> : null}
        </span>
      ),
    },
    {
      key: "responsable",
      label: "Responsable",
      render: (p) =>
        p.responsable?.nombre ? (
          <PersonCell personaId={p.responsable.id} name={p.responsable.nombre} avatarUrl={p.responsable.avatarUrl} size={24} title={`${p.responsable.nombre} · ${p.equipoCount} en equipo`} />
        ) : (
          <span className={styles.alerta}>Sin asignar</span>
        ),
    },
    {
      key: "avance",
      label: "Avance",
      render: (p) => {
        const faltan = p.resumen.completitud?.faltantes?.length ?? 0;
        // Adam, 11-12-2026: nada de «Incompleto» en rojo. El avance se ve siempre;
        // lo que falta llenar es una nota discreta, no una alarma.
        const incompleto = esIncompleto(p);
        const avance = p.resumen.avance.porcentaje;
        const nota = incompleto ? `Faltan ${faltan || "algunos"} datos` : origenAvance(p.resumen.avance.origen);
        return (
          <span
            className={styles.avance}
            title={incompleto ? p.resumen.completitud?.faltantes.map((f) => f.etiqueta).join(", ") || p.resumen.motivo : `Avance ${nota}`}
          >
            {avance === null ? (
              <span className={styles.tenue}>{incompleto ? nota : "Sin datos de avance"}</span>
            ) : (
              <ProgressCell value={avance} max={100} label={`${avance} %`} width={104} />
            )}
            {avance === null && incompleto ? null : <span className={`${styles.sub} ${styles.apoyo}`}>{nota}</span>}
          </span>
        );
      },
    },
    {
      key: "margen",
      label: "Margen real",
      render: (p) => {
        const costo = costoPorId.get(p.id);
        if (costo?.montosOcultos && !costo.margen) return <span className={styles.tenue} title="El dinero de este proyecto solo lo ve quien lo lleva o lo cotizó">Confidencial</span>;
        if (!costo?.margen || costo.margen.pct == null) return <span className={styles.tenue}>{cargandoCostos ? "Cargando…" : errorCostos ? "No disponible" : "Sin venta"}</span>;
        const tono = costo.semaforoMargen === "rojo" ? "danger" : costo.semaforoMargen === "ambar" ? "warning" : costo.semaforoMargen === "verde" ? "success" : "neutral";
        // Sin un solo costo capturado el margen «real» saldría 100 %: no es un dato, es que aún no hay con qué medir.
        if (costo.costo === 0) return <span className={styles.tenue} title={costo.venta != null ? `Venta ${pesos(costo.venta)}` : undefined}>Sin costos aún</span>;
        return (
          <span className={styles.enLinea} title={`Margen ${pesos(costo.margen.importe)}`}>
            <StatusBadge size="sm" label={pct(costo.margen.pct)} tone={tono} />
            {costo.margenCotizado?.pct != null ? <span className={`${styles.sub} ${styles.apoyoAncho}`}>Cotizado {pct(costo.margenCotizado.pct)}</span> : null}
          </span>
        );
      },
    },
    {
      key: "fechas",
      label: "Entrega",
      render: (p) => {
        const textoPlazo = plazo(p);
        const tono = tonoPlazo(p);
        return (
          <span className={styles.enLinea} title={`${formatoFecha(p.startDate)} → ${p.endDate ? formatoFecha(p.endDate) : "sin fin"}`}>
            <span className={styles.punto} data-tono={tono} aria-hidden="true" />
            <span className={styles.fecha}>{p.endDate ? formatoFecha(p.endDate) : "Sin fecha"}</span>
            {textoPlazo && textoPlazo !== "Sin fecha de fin" ? <span className={`${styles.sub} ${tono === "danger" ? styles.vencido : ""}`}>{textoPlazo}</span> : null}
          </span>
        );
      },
    },
    {
      key: "estado",
      label: "Estado",
      render: (p) => {
        const siguiente = p.proximoHito;
        const siguienteVencido = siguiente ? hitoVencido(siguiente, hoy) : false;
        const sigue = siguiente
          ? `Sigue: ${siguiente.name}${siguiente.plannedDate ? ` · ${formatoFecha(siguiente.plannedDate, false)}` : ""}${siguienteVencido ? " (vencida)" : ""}`
          : p.hitosCount > 0
            ? "Todas las etapas cumplidas"
            : "Sin cronograma";
        return (
          <span className={styles.estado} title={sigue}>
            <span className={styles.insignias}>
              <StatusBadge
                size="sm"
                label={ESTADO_PROYECTO_LABEL[p.status] ?? "Sin estado"}
                tone={toneDe(ESTADO_TONO[p.status])}
              />
              {/* «Planeado · Planeado» no dice nada: el semáforo solo sale si agrega algo. */}
              {p.resumen.etiqueta !== ESTADO_PROYECTO_LABEL[p.status] ? (
                <Badge size="sm" tone={toneDe(SALUD_TONO[p.resumen.salud])} title={p.resumen.motivo}>
                  {p.resumen.etiqueta}
                </Badge>
              ) : null}
            </span>
            <span className={`${styles.sub} ${styles.sigue} ${styles.apoyoAncho} ${siguienteVencido ? styles.vencido : ""}`}>{sigue}</span>
          </span>
        );
      },
    },
  ];

  /** Proyectos visibles agrupados por cliente: primero quien tiene más vigentes; «Sin cliente» al final. */
  const secciones = useMemo(() => {
    const mapa = new Map<string, { clave: string; nombre: string; clienteId: number | null; proyectos: ProyectoFila[] }>();
    for (const p of visibles) {
      const id = p.client?.id ?? p.clientId ?? null;
      const clave = id == null ? "sin-cliente" : String(id);
      const sec = mapa.get(clave) ?? { clave, nombre: p.client?.name ?? "Sin cliente", clienteId: id == null ? null : Number(id), proyectos: [] };
      sec.proyectos.push(p);
      mapa.set(clave, sec);
    }
    return [...mapa.values()].sort((a, b) => {
      if ((a.clienteId == null) !== (b.clienteId == null)) return a.clienteId == null ? 1 : -1;
      const va = a.proyectos.filter(esVigente).length;
      const vb = b.proyectos.filter(esVigente).length;
      return vb - va || a.nombre.localeCompare(b.nombre, "es");
    });
  }, [visibles]);

  /** Títulos que se repiten dentro de un mismo cliente: a esos se les enseña su cotización para distinguirlos. */
  const titulosRepetidos = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const p of visibles) {
      const k = `${p.client?.id ?? p.clientId ?? ""}|${p.title.trim().toLowerCase()}`;
      cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
    }
    return new Set([...cuenta].filter(([, n]) => n > 1).map(([k]) => k));
  }, [visibles]);

  // Dentro de la sección el cliente ya está en el encabezado: la columna «Cliente» sobra.
  const columnasPorCliente = columnas
    .filter((c) => c.key !== "cliente" && (c.key !== "margen" || veAlgunMargen))
    .map((c) =>
      c.key !== "proyecto"
        ? c
        : {
            ...c,
            render: (p: ProyectoFila) => {
              const repetido = titulosRepetidos.has(`${p.client?.id ?? p.clientId ?? ""}|${p.title.trim().toLowerCase()}`);
              return (
                <span className={styles.celdaProyecto} title={`${p.title} · ${getServiceProjectTypeLabel(p.projectType)}`}>
                  <Link href={`/erp/proyectos/${p.id}`} className={styles.titulo} onClick={(e) => e.stopPropagation()}>
                    {p.title}
                  </Link>
                  {repetido && p.cotizacion?.quoteNumber ? (
                    <span className={styles.sub}>Cotización {p.cotizacion.quoteNumber}</span>
                  ) : (
                    <span className={`${styles.sub} ${styles.soloTelefono}`}>{getServiceProjectTypeLabel(p.projectType)}</span>
                  )}
                </span>
              );
            },
          },
    );

  const franja = (
    <FranjaVertiente
      clave="proyectos"
      activa={vista}
      onElegir={(id) => {
        if (id !== "cotizaciones") cambiarVista(id);
      }}
      secciones={seccionesDeProyectos(user, {
        aqui: "proyectos",
        ocultos: modulosOcultos,
        // La sección de clientes sale cuando el padrón contestó: hay puestos que no lo pueden listar.
        conClientes: Boolean(clientes),
        cuentas: { proyectos: primeraCarga ? null : items.length, clientes: clientes?.length },
        // La empresa le quita Cotizaciones a algunos puestos (Liz): sin esto la pestaña llevaba a «no está en tu rol».
      }).filter((x) => x.id !== "cotizaciones" || !modulosOcultos.has("erp-cotizaciones"))}
    />
  );

  const veObra = (DIRECCION_VISIBLE || muestra) && ROLES_DE_OBRA.includes(resolveV2RoleKey(user) ?? "");
  const selectores = (
    <>
      <Select
        aria-label="Responsable"
        controlSize="sm"
        wrapperClassName={styles.select}
        value={responsable}
        onChange={(e) => setResponsable(e.target.value)}
      >
        <option value="">Todos los responsables</option>
        {user?.id && responsables.some(([id]) => id === user.id) ? <option value={String(user.id)}>Yo</option> : null}
        {responsables
          .filter(([id]) => id !== user?.id)
          .map(([id, nombre]) => (
            <option key={id} value={String(id)}>
              {nombre}
            </option>
          ))}
      </Select>
      {/* Durante la primera carga ya ocupa su lugar: al aparecer después empujaba la barra (CLS). */}
      {primeraCarga || clientesConProyecto.length > 1 || cliente ? (
        <Select
          aria-label="Cliente"
          controlSize="sm"
          wrapperClassName={styles.select}
          value={cliente}
          onChange={(e) => setCliente(e.target.value)}
        >
          <option value="">Todos los clientes</option>
          {clientesConProyecto.map(([id, nombre]) => (
            <option key={id} value={String(id)}>
              {nombre}
            </option>
          ))}
        </Select>
      ) : null}
    </>
  );

  const encabezado = {
    className: styles.pagina,
    franja,
    title: vista === "clientes" && clientes ? "Clientes de proyecto" : "Proyectos",
    description:
      vista === "clientes" && clientes ? "Quién tiene obra en curso, quién está por arrancar y quién ya terminó." : "Fechas, avance y equipo de cada obra.",
    icon: <AccountTreeOutlinedIcon />,
    primaryAction:
      sinRegistros && !error ? null : (
        <ButtonLink variant="primary" href="/erp/proyectos/nuevo" iconStart={<AddRoundedIcon />} kbd="N">
          Nuevo proyecto
        </ButtonLink>
      ),
    // Lo vencido vive en su archivo: se ve y se reactiva (Adam, 18-12-2026). En el teléfono, en fila se cortaban.
    secondaryActions: enTelefono ? (
      <Desplegable etiqueta="Más opciones" claseBoton={`${menu.botonControl} ${menu.soloIcono}`} boton={<Ico nombre="more" />}>
        {() => (
          <>
            {veObra ? <OpcionDeMenu href="/erp/proyectos/obra">Tiempos de obra</OpcionDeMenu> : null}
            {veCostos ? <OpcionDeMenu href="/erp/costos">Horas sin proyecto</OpcionDeMenu> : null}
            <OpcionDeMenu href="/erp/proyectos/archivo">Archivo</OpcionDeMenu>
          </>
        )}
      </Desplegable>
    ) : (
      <>
        {veObra ? <ButtonLink href="/erp/proyectos/obra">Tiempos de obra</ButtonLink> : null}
        {veCostos ? <ButtonLink href="/erp/costos">Horas sin proyecto</ButtonLink> : null}
        <ButtonLink href="/erp/proyectos/archivo">Archivo</ButtonLink>
      </>
    ),
    before: <>
    {error ? (
      <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
        {error}
      </Alert>
    ) : null}
    {errorCostos ? <p role="status" className={styles.tenue}>Margen real no disponible: {errorCostos} <LinkButton onClick={() => void cargarCostos()}>Reintentar costos</LinkButton></p> : null}
    {costos?.sinLigar && costos.sinLigar.movimientos.length > 0 ? <Alert tone="warning">Sin ligar: {pesos(costos.sinLigar.importe)} en salidas de almacén sin proyecto ni actividad. No se cargan a ningún proyecto.</Alert> : null}
    </>,
  };

  if (vista === "clientes" && clientes) {
    const { grupo, lista: clientesDelGrupo, conBusqueda, total: clientesPorGrupo, hayGrupos } = gruposDeClientes;
    // Lo que se busca (o todo lo que hay) puede estar en otro grupo: el primero que tenga a alguien.
    const otroGrupo: GrupoCliente | undefined = GRUPOS_CLIENTE.find((g) => g !== grupo && conBusqueda[g] > 0);
    const deEste = NOMBRE_GRUPO_CLIENTE[grupo];
    const AYUDA_GRUPO: Record<GrupoCliente, string> = {
      ACTUAL: "Con un proyecto en curso, una cotización en juego o recién dados de alta",
      PROGRAMADO: "Su proyecto está planeado y todavía no arranca, o su cotización se aprobó y falta abrir el proyecto",
      ANTERIOR: "Sus proyectos terminaron, su cotización no se aprobó o se archivaron",
    };
    return (
      <ModulePage
        {...encabezado}
        listLabel="Clientes de proyecto"
        toolbar={
          <ModuleToolbar
            search={
              <SearchInput
                ref={buscador}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar cliente o RFC"
                aria-label="Buscar clientes de proyecto"
                shortcut="/"
              />
            }
            chips={
              hayGrupos ? (
                <FilterChips ariaLabel="Clientes actuales, programados o anteriores">
                  {GRUPOS_CLIENTE.map((g) => (
                    <FilterChip
                      key={g}
                      active={grupo === g}
                      count={conBusqueda[g]}
                      title={AYUDA_GRUPO[g]}
                      onClick={() => setGrupoClientes(g)}
                    >
                      {NOMBRE_GRUPO_CLIENTE[g].titulo}
                    </FilterChip>
                  ))}
                </FilterChips>
              ) : undefined
            }
            end={
              <span className={styles.tenue}>
                {clientesDelGrupo.length === 1 ? "1 cliente" : `${clientesDelGrupo.length} clientes`}
              </span>
            }
          />
        }
        empty={clientesDelGrupo.length === 0}
        emptyState={
          clientes.length === 0
            ? {
                icon: <GroupsOutlinedIcon />,
                title: "Aún no hay clientes de proyecto",
                description:
                  "Aparecen aquí los que se dan de alta en Clientes como «Proyecto», los del alta rápida de una actividad y cualquier cliente al que se le abra un proyecto.",
              }
            : otroGrupo
              ? {
                  // Lo que se busca (o todo lo que hay) está en otro grupo: se dice y se lleva a él.
                  icon: <GroupsOutlinedIcon />,
                  title: q.trim() ? `Ningún cliente ${deEste.uno} coincide` : `No hay clientes ${deEste.varios}`,
                  description:
                    grupo === "ACTUAL"
                      ? "Un cliente pasa a anteriores cuando sus proyectos terminan, su cotización no se aprueba o se archiva."
                      : undefined,
                  action: (
                    <Button onClick={() => setGrupoClientes(otroGrupo)}>
                      Ver {conBusqueda[otroGrupo]} en {NOMBRE_GRUPO_CLIENTE[otroGrupo].varios}
                    </Button>
                  ),
                  tone: "neutral",
                }
            : {
                icon: <FilterAltOffOutlinedIcon />,
                title: "Ningún cliente coincide",
                action: <Button onClick={() => setQ("")}>Quitar búsqueda</Button>,
                tone: "neutral",
              }
        }
      >
        <ul aria-label="Clientes de proyecto" className={styles.clientes}>
          {clientesDelGrupo.map((c) => {
            const situacion = situacionDe(situaciones, c);
            const suyos = (c.serviceClientId ? proyectosPorCliente.get(c.serviceClientId) : undefined) ?? [];
            const vigentes = suyos.filter(esVigente);
            const reciente = vigentes[0] ?? suyos[0];
            const sinDatos = !c.legalName?.trim() && !c.taxId?.trim();
            // Un cliente anterior dice por qué lo es («Su proyecto ya terminó», «Archivado»); el inactivo sin dato, «Inactivo».
            const inactivo = isInactiveClient(c.status);
            // Un programado dice cuándo arranca («Su proyecto arranca el 5 ene 2027»).
            const porQueAnterior =
              situacion.grupo === "ANTERIOR"
                ? situacion.texto ?? (inactivo ? "Inactivo" : null)
                : situacion.grupo === "PROGRAMADO"
                  ? situacion.texto
                  : null;
            return (
              <li key={c.id} className={styles.tarjetaCliente}>
                <div className={styles.tarjetaCabeza}>
                  <span className={styles.tarjetaIco} aria-hidden="true">
                    <BusinessOutlinedIcon fontSize="inherit" />
                  </span>
                  <span className={styles.tarjetaTexto}>
                    <span className={styles.tarjetaNombre}>{c.name}</span>
                    <span className={`${styles.sub} ${!porQueAnterior && sinDatos ? styles.alerta : ""}`}>
                      {porQueAnterior
                        ? porQueAnterior
                        : sinDatos
                          ? "Alta rápida: faltan sus datos fiscales"
                          : c.legalName && c.legalName !== c.name
                            ? c.legalName
                            : c.taxId || "Sin razón social"}
                    </span>
                  </span>
                </div>
                <div className={styles.tarjetaCifras}>
                  {suyos.length ? (
                    <>
                      <span className={styles.tarjetaCifra}>{vigentes.length === 1 ? "1 vigente" : `${vigentes.length} vigentes`}</span>
                      <span>{suyos.length} en total</span>
                    </>
                  ) : (
                    <span>Sin proyectos todavía</span>
                  )}
                </div>
                {reciente ? (
                  <div className={styles.reciente}>
                    <span className={styles.recienteEtiqueta}>Lo más reciente</span>
                    <Link href={`/erp/proyectos/${reciente.id}`} className={styles.recienteEnlace}>
                      {reciente.title}
                    </Link>
                    <span className={styles.sub}>
                      {ESTADO_PROYECTO_LABEL[reciente.status] ?? "Sin estado"}
                      {reciente.endDate ? ` · fin ${formatoFecha(reciente.endDate)}` : ""}
                    </span>
                  </div>
                ) : (
                  <span>
                    <Badge tone="outline">Por arrancar</Badge>
                  </span>
                )}
                <div className={styles.tarjetaAcciones}>
                  {suyos.length && c.serviceClientId ? (
                    <Button size="sm" variant="ghost" onClick={() => verProyectosDe(c.serviceClientId!)}>
                      Ver proyectos
                    </Button>
                  ) : null}
                  {/* La ficha del cliente de proyecto vive dentro de Proyectos (punto 2.3): es la misma del padrón. */}
                  <ButtonLink size="sm" variant="ghost" href={`/erp/proyectos/clientes/${c.id}`} aria-label={`Ficha de ${c.name}`}>
                    Ficha
                  </ButtonLink>
                  <ButtonLink size="sm" href={`/erp/proyectos/nuevo?clienteId=${c.id}`} iconStart={<AddRoundedIcon />} aria-label={`Nuevo proyecto para ${c.name}`}>
                    <span className={styles.textoAncho}>Nuevo proyecto</span>
                    <span className={styles.textoTel}>Proyecto</span>
                  </ButtonLink>
                </div>
              </li>
            );
          })}
        </ul>
      </ModulePage>
    );
  }

  return (
    <ModulePage
      {...encabezado}
      stats={
        // Lo que pide atención, y cada tarjeta filtra la lista. Los estados van en los chips de abajo: así ningún
        // número sale dos veces (antes «Por iniciar», «Planeado» y «Por arrancar» decían lo mismo en tres renglones).
        // Siempre se pintan (en ceros si no hay proyectos): ver Clientes.
        <div role="group" aria-label="Filtrar por semáforo">
          <StatRow cols={4}>
            <Stat
              label="En riesgo"
              value={cifras.enRiesgo}
              hint={cifras.atrasados ? "cuenta a los atrasados" : "pueden pasarse de su fecha"}
              icon={<TrafficOutlinedIcon />}
              tone={cifras.enRiesgo ? "warning" : "default"}
              onClick={() => setSalud(salud === "RIESGO" ? "" : "RIESGO")}
              pressed={salud === "RIESGO"}
              loading={primeraCarga}
            />
            <Stat
              label="Atrasados"
              value={cifras.atrasados}
              hint="pasaron su fecha de fin"
              icon={<ReportProblemOutlinedIcon />}
              tone={cifras.atrasados ? "danger" : "default"}
              onClick={() => {
                setEstado("");
                setSalud(salud === "RETRASADO" ? "" : "RETRASADO");
              }}
              pressed={salud === "RETRASADO"}
              loading={primeraCarga}
            />
            <Stat
              label="Datos por llenar"
              value={String(incompletosCount)}
              hint="les falta información"
              icon={<EditNoteRoundedIcon />}
              tone="default"
              onClick={() => setSalud(salud === "INCOMPLETO" ? "" : "INCOMPLETO")}
              pressed={salud === "INCOMPLETO"}
              loading={primeraCarga}
            />
            <Stat
              label="Con sobrecosto"
              value={errorCostos ? "—" : conSobrecosto}
              hint="costo real mayor al cotizado"
              icon={<PaymentsOutlinedIcon />}
              tone={conSobrecosto ? "danger" : "default"}
              loading={cargandoCostos}
              onClick={() => {
                setEstado("");
                setSalud("");
                setSoloSobrecosto(!soloSobrecosto);
              }}
              pressed={soloSobrecosto}
            />
          </StatRow>
        </div>
      }
      listLabel="Lista de proyectos"
      toolbar={
        <>
          <ModuleToolbar
            search={
              <div className={styles.buscarYFiltrar}>
                <SearchInput
                  ref={buscador}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Proyecto o cliente"
                  aria-label="Buscar proyectos"
                  shortcut="/"
                />
                {enTelefono ? (
                  <Desplegable
                    etiqueta="Filtros"
                    rol="dialog"
                    claseBoton={`${menu.botonControl} ${menu.soloIcono}`}
                    boton={
                      <>
                        <Ico nombre="filter" />
                        {filtrosPuestos ? <span className={menu.numeroChip}>{filtrosPuestos}</span> : null}
                      </>
                    }
                  >
                    {(cerrar) => (
                      <div className={styles.panelFiltros}>
                        <Select aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value as FiltroEstado)}>
                          <option value="">Actuales ({conteos.porEstado[""] ?? 0})</option>
                          <option value={ANTERIORES}>Anteriores ({conteos.porEstado[ANTERIORES] ?? 0})</option>
                          {ESTADOS_PROYECTO.map((e) => (
                            <option key={e} value={e}>
                              {ESTADO_PROYECTO_LABEL[e]} ({conteos.porEstado[e] ?? 0})
                            </option>
                          ))}
                        </Select>
                        {selectores}
                        {hayFiltros ? (
                          <LinkButton
                            onClick={() => {
                              quitarFiltros();
                              cerrar();
                            }}
                          >
                            Quitar filtros
                          </LinkButton>
                        ) : null}
                      </div>
                    )}
                  </Desplegable>
                ) : null}
              </div>
            }
            chips={
              enTelefono ? undefined : (
              <FilterChips ariaLabel="Filtrar por estado">
                <FilterChip active={estado === ""} count={conteos.porEstado[""] ?? 0} title="Planeados, en curso y en pausa" onClick={() => setEstado("")}>
                  Actuales
                </FilterChip>
                <FilterChip
                  active={estado === ANTERIORES}
                  count={conteos.porEstado[ANTERIORES] ?? 0}
                  title="Terminados y cancelados"
                  onClick={() => setEstado(estado === ANTERIORES ? "" : ANTERIORES)}
                >
                  Anteriores
                </FilterChip>
                {ESTADOS_PROYECTO.map((e) => (
                  <FilterChip
                    key={e}
                    active={estado === e}
                    count={conteos.porEstado[e] ?? 0}
                    dot={toneDe(ESTADO_TONO[e])}
                    onClick={() => setEstado(estado === e ? "" : e)}
                  >
                    {ESTADO_PROYECTO_LABEL[e]}
                  </FilterChip>
                ))}
              </FilterChips>
              )
            }
            end={
              enTelefono ? undefined : (
              <div className={`${styles.selects} ${styles.selectsBarra} ${v2.selects}`}>
                {selectores}
                {hayFiltros ? <LinkButton onClick={quitarFiltros}>Quitar filtros</LinkButton> : null}
              </div>
              )
            }
          />
          {/* Un semáforo que llegó por liga y no tiene tarjeta («Por arrancar», «En tiempo»…): se enseña para poder quitarlo. */}
          {filtroSinTarjeta ? (
            <div className={styles.subbarra}>
              <FilterChips ariaLabel="Semáforo elegido">
                <FilterChip active dot={PUNTO_SALUD[filtroSinTarjeta.valor]} title="Quitar este filtro" onClick={() => setSalud("")}>
                  {filtroSinTarjeta.etiqueta}
                </FilterChip>
              </FilterChips>
            </div>
          ) : null}
        </>
      }
      loading={primeraCarga}
      empty={!primeraCarga && visibles.length === 0}
      emptyState={
        sinRegistros && error
          ? {
              icon: <CloudOffOutlinedIcon />,
              title: "No se pudieron cargar los proyectos",
              description: "Revisa el aviso de arriba y vuelve a intentarlo.",
              tone: "danger",
            }
          : sinRegistros
            ? {
                icon: <AccountTreeOutlinedIcon />,
                title: "Todavía no hay proyectos",
                description: clientes?.length
                  ? `Ya hay ${clientes.length === 1 ? "1 cliente de proyecto" : `${clientes.length} clientes de proyecto`} en el padrón. Elige uno para arrancar su primer proyecto, o créalo desde cero.`
                  : "Un proyecto junta cliente, fechas, etapas, equipo y documentos. Puedes crearlo desde cero o a partir de una cotización aprobada.",
                action: (
                  <ButtonLink variant="secondary" href="/erp/proyectos/nuevo" iconStart={<AddRoundedIcon />}>
                    Crear el primero
                  </ButtonLink>
                ),
                secondaryAction: clientes?.length ? (
                  <Button onClick={() => cambiarVista("clientes")}>Ver clientes de proyecto</Button>
                ) : undefined,
              }
            : {
                icon: <FilterAltOffOutlinedIcon />,
                title: "Ningún proyecto coincide",
                description:
                  estado === "" ? "«Actuales» no muestra lo terminado ni lo cancelado: búscalo en «Anteriores» o quita los filtros." : undefined,
                action: <Button onClick={quitarFiltros}>Quitar filtros</Button>,
                tone: "neutral",
              }
      }
    >
      {/* Adam, 13-12-2026: «no lo tienes seccionado por clientes». Un bloque por cliente; dentro, sus proyectos. */}
      <div className={styles.porCliente}>
        {secciones.map((sec) => (
          <section key={sec.clave} className={styles.seccionCliente} aria-label={sec.nombre}>
            <header className={styles.cabezaCliente}>
              <h2 className={styles.nombreCliente}>{sec.nombre}</h2>
              <span className={styles.cuentaCliente}>
                {sec.proyectos.length === 1 ? "1 proyecto" : `${sec.proyectos.length} proyectos`}
              </span>
              {sec.clienteId != null ? (
                <ButtonLink size="sm" variant="ghost" href={`/erp/proyectos/nuevo?clienteId=${sec.clienteId}`} iconStart={<AddRoundedIcon />} aria-label={`Nuevo proyecto para ${sec.nombre}`}>
                  Proyecto
                </ButtonLink>
              ) : null}
            </header>
            <DataTable
              flush
              className={styles.tabla}
              ariaLabel={`Proyectos de ${sec.nombre}`}
              columns={columnasPorCliente}
              rows={sec.proyectos}
              rowKey={(p) => p.id}
              loading={cargando && !primeraCarga}
              onRowClick={(p) => router.push(`/erp/proyectos/${p.id}`)}
              rowActionsLabel="Acciones"
              rowActions={(p) => (
                <ButtonLink
                  href={`/erp/proyectos/${p.id}`}
                  variant="ghost"
                  size="sm"
                  icon
                  aria-label={`Abrir el proyecto ${p.title}`}
                  title="Abrir proyecto"
                >
                  <ChevronRightRoundedIcon fontSize="small" />
                </ButtonLink>
              )}
            />
          </section>
        ))}
      </div>
    </ModulePage>
  );
}
