"use client";

import { conRegreso, useRegreso } from "@/lib/regreso";
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import KeyboardArrowDownRoundedIcon from "@mui/icons-material/KeyboardArrowDownRounded";
import MoreHorizRoundedIcon from "@mui/icons-material/MoreHorizRounded";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import { useUser } from "@/components/UserContext";
import { resolveV2RoleKey } from "@/lib/user-access";
import { canOpenPage } from "@/lib/rbac/page-matrix";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  DateInput,
  EmptyState,
  Field,
  Historial,
  LinkButton,
  RecordPage,
  Segmented,
  Skeleton,
  Tabs,
  buttonClass,
  Textarea,
  type KindId,
  type RecordStep,
} from "@/components/base";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import { pasarProyectoAComercial } from "@/lib/ops-operational-api";
import { getClientPermissions } from "@/lib/sales-api";
import { gruposVisibles, papelDe } from "@/lib/proyecto-papel";
import { formatApiError } from "@/lib/erp-api";
import { leerConflicto } from "@/lib/edicion-simultanea";
import {
  ESTADO_PROYECTO_LABEL,
  ESTADO_TONO,
  SALUD_TONO,
  formatoFecha,
  obtenerExpediente,
  obtenerProyecto,
  type FlujoProyecto,
  type ProyectoDetalle,
} from "@/lib/proyectos-api";
import type { PasoConActividad } from "@/lib/proyectos-api";
import { pasosDelFlujo } from "@/lib/flujo-proyecto";
import { avisoDeProyecto, etiquetaDeSalud, type AccionDeAviso } from "@/lib/aviso-proyecto";
import { pendientesDeAhora } from "../_componentes/CompletarFicha";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import { accionesDeEstado, hoyISO, type AccionDeEstado } from "@/lib/proyecto-plan";
import { cronologiaDeEtapas, tieneCronologia } from "@/lib/proyecto-cronologia";
import { getServiceProjectTypeLabel } from "@/lib/service-project-types";
import { cambiarEstado } from "../_componentes/acciones";
import { usePersonasAsignables } from "../_componentes/personas";
import NuevaActividad from "../_componentes/NuevaActividad";
import { diaDelHecho, pasosDeFacturaYCobro } from "@/lib/hilo-negocio";
import { toneDe } from "../_componentes/tono";
import type { SeccionProps } from "../_componentes/tipos";
import CompletarFicha from "../_componentes/CompletarFicha";
import SeccionResumen from "../_componentes/SeccionResumen";
import SeccionCronograma from "../_componentes/SeccionCronograma";
import SeccionAlcance from "../_componentes/SeccionAlcance";
import SeccionRequerimientos from "../_componentes/SeccionRequerimientos";
import SeccionEquipo from "../_componentes/SeccionEquipo";
import SeccionDocumentos from "../_componentes/SeccionDocumentos";
import SeccionActividades from "../_componentes/SeccionActividades";
import SeccionCostos from "../_componentes/SeccionCostos";
import SeccionExpediente from "../_componentes/SeccionExpediente";
import SeccionPlaneacion from "../_componentes/SeccionPlaneacion";
import ReunionesDelProyecto from "../_componentes/ReunionesDelProyecto";
import { abrirSalaProyecto } from "@/lib/servicios-api";
import { useAccesoCostos } from "@/components/costos/piezas";
import styles from "../ficha.module.css";
import { contar } from "@/lib/plural";

const PESTANAS = [
  { id: "resumen", titulo: "Resumen" },
  { id: "planeacion", titulo: "Planeación" },
  { id: "cronograma", titulo: "Cronograma" },
  { id: "alcance", titulo: "Alcance" },
  { id: "requerimientos", titulo: "Requerimientos" },
  { id: "actividades", titulo: "Actividades" },
  { id: "cotizaciones", titulo: "Cotizaciones" },
  { id: "planos", titulo: "Planos" },
  { id: "gastos", titulo: "Gastos" },
  { id: "vehiculos", titulo: "Vehículos" },
  { id: "equipo", titulo: "Equipo" },
  { id: "gente", titulo: "Horas" },
  { id: "documentos", titulo: "Documentos" },
  { id: "costos", titulo: "Costos" },
  { id: "historial", titulo: "Historial" },
] as const;

type Pestana = (typeof PESTANAS)[number]["id"];

/**
 * Las 15 secciones en 5 grupos, en una sola fila de pestañas (maqueta aprobada el 30-12-2026). Cada grupo abre en su
 * primera sección: las demás de General se abren desde sus renglones y las de los otros, con un control chico adentro.
 */
const GRUPOS: ReadonlyArray<{ id: string; titulo: string; secciones: readonly Pestana[] }> = [
  { id: "general", titulo: "General", secciones: ["resumen", "alcance", "requerimientos", "historial"] },
  { id: "plan", titulo: "Plan", secciones: ["planeacion", "cronograma"] },
  { id: "trabajo", titulo: "Trabajo", secciones: ["actividades", "gente", "equipo"] },
  { id: "dinero", titulo: "Dinero", secciones: ["cotizaciones", "gastos", "vehiculos", "costos"] },
  { id: "archivos", titulo: "Archivos", secciones: ["planos", "documentos"] },
];

function grupoDe(seccion: Pestana) {
  return GRUPOS.find((g) => g.secciones.includes(seccion)) ?? GRUPOS[0];
}

/** Color de categoría del icono según el tipo de proyecto (nunca de estado). */
const KIND_POR_TIPO: Record<string, KindId> = {
  INSTALACION_CCTV: "cctv",
  CONTROL_ACCESO: "acceso",
  REDES_WIFI: "red",
  CABLEADO_ESTRUCTURADO: "red",
  AUDITORIA_NODOS: "red",
  PROYECTO_INTEGRAL: "obra",
};

function conteoDe(p: ProyectoDetalle, pestana: Pestana): number | undefined {
  switch (pestana) {
    case "cronograma":
      return p.milestones.length;
    case "alcance":
      return p.scopeItems.length;
    case "requerimientos":
      return p.requirements.length;
    case "equipo":
      return p.members.length;
    case "documentos":
      return p.documents.length;
    case "actividades":
      return p.activities.length;
    default:
      return undefined;
  }
}

function mensajeDeConfirmacion(p: ProyectoDetalle, accion: AccionDeEstado): string {
  switch (accion.hacia) {
    case "ACTIVE":
      if (p.status === "COMPLETED") return "Se reabre el proyecto y se borra su fecha real de entrega.";
      return p.actualStartDate
        ? "El proyecto pasa a «En curso»."
        : "El proyecto pasa a «En curso» y se anota hoy como su inicio real.";
    case "ON_HOLD":
      return "El proyecto queda en pausa. Ojo: el calendario sigue corriendo contra el fin planeado.";
    case "PLANNED":
      return "El proyecto regresa a «Planeado»: todavía no arranca.";
    default:
      return `El proyecto pasa a «${ESTADO_PROYECTO_LABEL[accion.hacia]}».`;
  }
}

function esPestana(valor: string | null): valor is Pestana {
  return PESTANAS.some((t) => t.id === valor);
}

/** La acción que hace avanzar el proyecto va primero en el menú. */
function esPrincipal(p: ProyectoDetalle, a: AccionDeEstado): boolean {
  return !a.peligro && (a.hacia === "COMPLETED" || (a.hacia === "ACTIVE" && p.status === "PLANNED"));
}

/** De la cotización al cobro, con las fechas que ya se conocen. */
function pasosDe(p: ProyectoDetalle): RecordStep[] | undefined {
  if (p.status === "CANCELLED") return undefined;
  const arranco = p.status !== "PLANNED";
  const termino = p.status === "COMPLETED";
  // Con etapas capturadas, la cabecera enseña la cronología real del proyecto (levantamiento, planos, ejecución…).
  if (tieneCronologia(p.milestones)) {
    const etapas = cronologiaDeEtapas(p.milestones, hoyISO(), termino);
    const todasCumplidas = etapas.every((e) => e.state === "done");
    const cotizacion: RecordStep[] = p.cotizacion
      ? [
          {
            id: "cotizacion",
            label: "Cotización",
            hint: p.cotizacion.aceptadaAt ? `Ganada el ${diaDelHecho(p.cotizacion.aceptadaAt)}` : p.cotizacion.folioEnviado || p.cotizacion.quoteNumber,
            state: "done",
            href: `/erp/cotizaciones/${p.cotizacion.id}`,
          },
        ]
      : [];
    const entregado: RecordStep = {
      id: "entregado",
      label: "Entregado",
      hint: p.actualEndDate ? formatoFecha(p.actualEndDate, false) : p.endDate ? `Plan ${formatoFecha(p.endDate, false)}` : "Sin fecha",
      state: termino ? "done" : todasCumplidas ? "current" : "pending",
    };
    const cobro = p.cotizacion ? pasosDeFacturaYCobro(p.factura, p.cobro, true) : [];
    const base = [...cotizacion, ...etapas, entregado];
    // Factura y cobro solo si caben en el renglón; con muchas etapas viven en su pestaña.
    return base.length + cobro.length <= 8 ? [...base, ...cobro] : base;
  }
  return [
    ...(p.cotizacion
      ? [
          {
            id: "cotizacion",
            label: "Cotización",
            hint: p.cotizacion.aceptadaAt
              ? `Ganada el ${diaDelHecho(p.cotizacion.aceptadaAt)}`
              : p.cotizacion.folioEnviado || p.cotizacion.quoteNumber,
            state: "done" as const,
            href: `/erp/cotizaciones/${p.cotizacion.id}`,
          },
        ]
      : []),
    {
      id: "planeado",
      label: "Planeado",
      hint:
        !arranco && p.activities.length === 0
          ? "Falta programar"
          : p.startDate
            ? `Inicio ${formatoFecha(p.startDate)}`
            : "Sin fecha de inicio",
      state: arranco ? "done" : "current",
    },
    {
      id: "curso",
      label: p.status === "ON_HOLD" ? "En pausa" : "En curso",
      hint: p.actualStartDate
        ? `Desde ${formatoFecha(p.actualStartDate)}`
        : p.startDate
          ? `Empieza el ${formatoFecha(p.startDate, false)}`
          : "Aún no arranca",
      state: termino ? "done" : arranco ? "current" : "pending",
    },
    {
      id: "entregado",
      label: "Entregado",
      hint: p.actualEndDate
        ? formatoFecha(p.actualEndDate)
        : p.endDate
          ? `Plan ${formatoFecha(p.endDate)}`
          : "Sin fecha",
      state: termino ? "done" : "pending",
    },
    ...(p.cotizacion ? pasosDeFacturaYCobro(p.factura, p.cobro, true) : []),
  ];
}

/** Los pasos en el teléfono: un renglón con sus puntos, que se abre para leerlos. */
function RutaPlegada({ pasos }: { pasos: RecordStep[] }) {
  const listos = pasos.filter((s) => s.state === "done").length;
  return (
    <details className={styles.ruta}>
      <summary>
        <span className={styles.puntos} aria-hidden="true">
          {pasos.map((s) => (
            <i key={s.id} data-estado={s.state} />
          ))}
        </span>
        Ruta: {listos} de {pasos.length} pasos listos
        <KeyboardArrowDownRoundedIcon fontSize="small" aria-hidden="true" />
      </summary>
      <ol aria-label="Pasos">
        {pasos.map((s) => (
          <li key={s.id} data-estado={s.state} aria-current={s.state === "current" ? "step" : undefined}>
            <i aria-hidden="true" />
            <span>
              <strong>{s.href ? <Link href={s.href}>{s.label}</Link> : s.label}</strong>
              {s.hint ? <span>{s.hint}</span> : null}
            </span>
            <span className="ui-sr-only">{s.state === "done" ? ", hecho" : s.state === "current" ? ", en curso" : ", pendiente"}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

export default function ProyectoDetallePage() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);
  const router = useRouter();
  const { user, token } = useUser();
  // «Ir a Por facturar» solo para quien puede abrir la Mesa contable; a los demás los rebotaba (07-11).
  const rolV2 = resolveV2RoleKey(user);
  const puedeIrAFacturar = Boolean(user?.isSuperAdmin || (rolV2 && canOpenPage(rolV2, "/erp/contabilidad/por-facturar")));
  const regreso = useRegreso({ href: "/erp/proyectos", label: "Proyectos" });
  const accesoCostos = useAccesoCostos(token);
  const hoy = useMemo(() => hoyISO(), []);
  /** «Pasar a Comercial»: mismo permiso que eliminar un proyecto (Dirección General). La API vuelve a decidir. */
  const [puedePasarAComercial, setPuedePasarAComercial] = useState(false);
  useEffect(() => {
    if (!token) return;
    let vivo = true;
    void getClientPermissions(token)
      .then((r) => vivo && setPuedePasarAComercial(Boolean(r.puedeEliminar)))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [token]);

  const [pestana, setPestana] = useState<Pestana>("resumen");
  const [proyecto, setProyecto] = useState<ProyectoDetalle | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [confirmacion, setConfirmacion] = useState<ConfirmState | null>(null);
  const [cambio, setCambio] = useState<{ accion: AccionDeEstado; motivo: string; fecha: string } | null>(null);
  const [errorCambio, setErrorCambio] = useState<string | null>(null);
  const [pideEditar, setPideEditar] = useState(false);
  const [abriendoSala, setAbriendoSala] = useState(false);
  const [nuevaActividad, setNuevaActividad] = useState(false);
  /** Paso del proyecto que se asigna como actividad (levantamiento, planos…), o null para una actividad suelta. */
  const [pasoNueva, setPasoNueva] = useState<PasoConActividad | null>(null);

  // ?tab=cronograma abre directo en esa sección.
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (esPestana(tab)) setPestana(tab);
  }, []);

  /** Lee el proyecto. Devuelve el detalle nuevo, o `null` si no se pudo (entonces se queda el que ya se veía). */
  const cargar = useCallback(async (): Promise<ProyectoDetalle | null> => {
    if (!token || !Number.isInteger(id) || id <= 0) return null;
    setCargando(true);
    setErrorCarga(null);
    try {
      const detalle = await obtenerProyecto(token, id);
      setProyecto(detalle);
      return detalle;
    } catch (e) {
      setErrorCarga(formatApiError(e, "No se pudo cargar el proyecto"));
      return null;
    } finally {
      setCargando(false);
    }
  }, [token, id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // 3.1: el flujo del lead a «Anteriores» lo deduce la API. Sin él (API anterior o error), la cabecera de siempre.
  const [flujo, setFlujo] = useState<FlujoProyecto | null>(null);
  const estadoProyecto = proyecto?.status;
  const enTelefono = useAnchoMenorQue(768);
  useEffect(() => {
    if (!token || !Number.isInteger(id) || id <= 0) return;
    let vivo = true;
    obtenerExpediente(token, id)
      .then((e) => vivo && setFlujo(e.flujo ?? null))
      .catch(() => vivo && setFlujo(null));
    return () => {
      vivo = false;
    };
  }, [token, id, estadoProyecto]);

  // El aviso de «guardado» se va solo; el error se queda hasta la siguiente acción.
  useEffect(() => {
    if (!aviso) return;
    const t = window.setTimeout(() => setAviso(null), 4000);
    return () => window.clearTimeout(t);
  }, [aviso]);

  const yo = useMemo(() => (user?.id ? { id: user.id, nombre: user.nombre } : null), [user?.id, user?.nombre]);
  const extras = useMemo(
    () =>
      proyecto
        ? [
            proyecto.responsable,
            ...proyecto.members.map((m) => m.user),
            ...proyecto.milestones.map((h) => h.responsable),
            ...proyecto.requirements.map((r) => r.responsable),
          ]
        : [],
    [proyecto],
  );
  const { personas } = usePersonasAsignables(token, yo, extras);

  const mutar = useCallback<SeccionProps["mutar"]>(async (accion, exito, opciones) => {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const detalle = await accion(opciones?.versionForzada);
      setProyecto(detalle);
      if (exito) setAviso(exito);
      return true;
    } catch (e) {
      // Solo quien pidió enterarse (`alConflicto`) recibe el 409 de edición simultánea; los demás, como siempre.
      const conflicto = opciones?.alConflicto ? leerConflicto(e) : null;
      if (conflicto) opciones?.alConflicto?.(conflicto);
      else setError(formatApiError(e, "No se pudo guardar el cambio"));
      return false;
    } finally {
      setOcupado(false);
    }
  }, []);

  function elegirPestana(destino: Pestana) {
    setPestana(destino);
    const qs = new URLSearchParams(window.location.search);
    if (destino === "resumen") qs.delete("tab");
    else qs.set("tab", destino);
    const texto = qs.toString();
    router.replace(`/erp/proyectos/${id}${texto ? `?${texto}` : ""}`, { scroll: false });
  }

  /** Quien lleva el proyecto ve sus totales; la API revisa lo mismo. */
  function veCostosDe(x: ProyectoDetalle) {
    return Boolean(
      accesoCostos?.veTodo ||
        accesoCostos?.puedeLigar ||
        (user?.id != null && (Number(user.id) === x.responsableId || Number(user.id) === x.vendorId)),
    );
  }
  /** Los grupos y secciones que le tocan a quien abre la ficha (Adam, 18-12-2026: «solo vea lo que tiene que ver»). */
  function gruposActuales() {
    return proyecto ? gruposVisibles(GRUPOS, papelDe(proyecto.miPapel), veCostosDe(proyecto)) : [...GRUPOS];
  }

  /** Flechas, Inicio y Fin mueven entre pestañas, como en cualquier lista de pestañas. */
  function teclaEnPestanas(e: KeyboardEvent<HTMLDivElement>) {
    const grupos = gruposActuales();
    const actual = Math.max(0, grupos.findIndex((g) => g.secciones.includes(pestana)));
    let siguiente = actual;
    if (e.key === "ArrowRight") siguiente = (actual + 1) % grupos.length;
    else if (e.key === "ArrowLeft") siguiente = (actual - 1 + grupos.length) % grupos.length;
    else if (e.key === "Home") siguiente = 0;
    else if (e.key === "End") siguiente = grupos.length - 1;
    else return;
    e.preventDefault();
    elegirPestana(grupos[siguiente].secciones[0]);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[siguiente]?.focus();
  }

  if (!Number.isInteger(id) || id <= 0) {
    return (
      <div className={styles.pagina}>
        <EmptyState
          icon={<ErrorOutlineRoundedIcon />}
          title="Ese proyecto no existe"
          description="El enlace está incompleto o el proyecto ya no está disponible."
          action={<ButtonLink href="/erp/proyectos">Volver a proyectos</ButtonLink>}
          size="page"
        />
      </div>
    );
  }

  if (cargando && !proyecto) {
    return (
      <div className={styles.pagina} role="status" aria-busy="true" aria-label="Cargando proyecto">
        <div className={styles.esqueletoCabeza}>
          <Skeleton width={120} height={12} />
          <Skeleton width="45%" height={26} />
          <Skeleton width={260} height={14} />
          <Skeleton height={44} radius={12} />
        </div>
        <div className={styles.esqueletoCuerpo}>
          <Skeleton height={360} radius={16} />
          <Skeleton height={260} radius={16} />
        </div>
      </div>
    );
  }

  if (!proyecto) {
    return (
      <div className={styles.pagina}>
        <ButtonLink href="/erp/proyectos" variant="tertiary" size="sm">
          ← Proyectos
        </ButtonLink>
        <div role="alert">
          <EmptyState
            icon={<ErrorOutlineRoundedIcon />}
            title="No pudimos abrir el proyecto"
            description={errorCarga ?? "Revisa tu conexión e inténtalo de nuevo."}
            tone="danger"
            size="page"
            action={
              <Button variant="primary" onClick={() => void cargar()}>
                Reintentar
              </Button>
            }
            secondaryAction={<ButtonLink href="/erp/proyectos">Volver a proyectos</ButtonLink>}
          />
        </div>
      </div>
    );
  }

  const p = proyecto;
  const papel = papelDe(p.miPapel);
  const veCostos = veCostosDe(p) && papel.veDinero;
  const grupos = gruposActuales();
  const grupoVisible = (sec: Pestana) => grupos.find((g) => g.secciones.includes(sec)) ?? grupos[0];
  // Una dirección vieja (?tab=alcance) de alguien que no gestiona abre en el Resumen.
  const pestanaVisible: Pestana = grupos.some((g) => g.secciones.includes(pestana)) ? pestana : "resumen";
  // En el menú «···»: primero la que hace avanzar el proyecto; cancelar, que no tiene vuelta atrás, al final.
  const acciones = [...accionesDeEstado(p.status)].sort((a, b) => {
    const peso = (x: AccionDeEstado) => (x.peligro ? 2 : esPrincipal(p, x) ? 0 : 1);
    return peso(a) - peso(b);
  });
  const seccion: SeccionProps | null = token
    ? { proyecto: p, token, hoy, ocupado, personas, mutar, recargar: cargar, confirmar: setConfirmacion, irA: elegirPestana, soloLectura: !papel.gestiona }
    : null;

  function pedirCambio(accion: AccionDeEstado) {
    const c = p.resumen.completitud;
    if (accion.hacia === "COMPLETED" && c && !c.listoOk) {
      setError(`No se puede dar por terminado: faltan ${c.faltantes.map((f) => f.etiqueta.toLowerCase()).join(", ")}.`);
      return;
    }
    if (accion.hacia === "ACTIVE" && c && !c.planOk) {
      setError(`No se puede poner En curso: faltan ${pendientesDeAhora(c).map((f) => f.etiqueta.toLowerCase()).join(", ")}.`);
      return;
    }
    setError(null);
    setErrorCambio(null);
    if (accion.pide) {
      setCambio({ accion, motivo: "", fecha: hoy });
      return;
    }
    setConfirmacion({
      title: accion.etiqueta,
      message: mensajeDeConfirmacion(p, accion),
      confirmLabel: accion.etiqueta,
      danger: false,
      fn: async () => {
        if (!token) return;
        await mutar(
          () => cambiarEstado(token, p, accion.hacia, {}, hoy),
          `Proyecto ${ESTADO_PROYECTO_LABEL[accion.hacia].toLowerCase()}.`,
        );
      },
    });
  }

  /**
   * Adam, 18-12-2026: «un cliente puede tener su parte comercial, que se iría en la sección comercial como un cliente
   * independiente, y su parte de proyectos». Lo que no es obra se va a la parte comercial del mismo cliente.
   */
  function pedirPasarAComercial() {
    const cliente = p.client?.name ?? "el cliente";
    setConfirmacion({
      title: "Pasar a Comercial",
      message: `«${p.title}» deja de ser proyecto y pasa a la parte comercial de ${cliente} (Operativo › Comercial), con sus actividades, cotizaciones, documentos y reuniones. El proyecto queda cancelado con esa nota en su historial.`,
      confirmLabel: "Pasar a Comercial",
      danger: false,
      fn: async () => {
        if (!token) return;
        try {
          const r = await pasarProyectoAComercial(token, p.id);
          if (r.clienteFinal?.id) router.push("/erp/operativo?area=comercial");
        } catch (e) {
          setError(e instanceof Error ? e.message : "No se pudo pasar el proyecto a Comercial.");
        }
      },
    });
  }

  async function confirmarCambio() {
    if (!cambio || !token) return;
    const { accion } = cambio;
    if (accion.pide === "motivo" && !cambio.motivo.trim()) {
      setErrorCambio("Escribe por qué se cancela: queda en el historial del proyecto.");
      return;
    }
    if (accion.pide === "fechaDeEntrega" && !cambio.fecha) {
      setErrorCambio("Pon la fecha real de entrega.");
      return;
    }
    const ok = await mutar(
      () =>
        cambiarEstado(
          token,
          p,
          accion.hacia,
          accion.pide === "motivo" ? { cancelReason: cambio.motivo.trim() } : { actualEndDate: cambio.fecha },
          hoy,
        ),
      accion.hacia === "CANCELLED" ? "Proyecto cancelado." : "Proyecto terminado.",
    );
    if (ok) setCambio(null);
  }

  const etapasSinCumplir = p.milestones.filter(
    (h) => h.status !== "CUMPLIDO" && h.status !== "CANCELADO" && !h.actualDate,
  ).length;
  const pendientesAlTerminar = [
    p.resumen.avance.abiertas ? contar(p.resumen.avance.abiertas, "actividad abierta", "actividades abiertas") : null,
    p.resumen.requerimientos.pendientes ? contar(p.resumen.requerimientos.pendientes, "requerimiento pendiente", "requerimientos pendientes") : null,
    etapasSinCumplir ? `${contar(etapasSinCumplir, "etapa")} sin cumplir` : null,
  ].filter(Boolean);

  const r = p.resumen;
  const loQueToca = papel.gestiona ? avisoDeProyecto(p, flujo, puedeIrAFacturar) : null;
  const hacer: Record<AccionDeAviso, () => void> = {
    actividad: () => setNuevaActividad(true),
    paso: () => {
      setPasoNueva(loQueToca?.paso ?? null);
      setNuevaActividad(true);
    },
    equipo: () => elegirPestana("equipo"),
    alcance: () => elegirPestana("alcance"),
    cronograma: () => elegirPestana("cronograma"),
    facturar: () => router.push("/erp/contabilidad/por-facturar"),
    arrancar: () => pedirCambioHacia("ACTIVE"),
    terminar: () => pedirCambioHacia("COMPLETED"),
  };
  function pedirCambioHacia(hacia: AccionDeEstado["hacia"]) {
    const accion = acciones.find((a) => a.hacia === hacia);
    if (accion) pedirCambio(accion);
  }
  function abrirSala() {
    setAbriendoSala(true);
    setError(null);
    abrirSalaProyecto(token!, id)
      .then((sala) => router.push(`/erp/chat?channel=${sala.channelId}`))
      .catch((e: Error) => (setAbriendoSala(false), setError(e.message)));
  }
  const pasos = (flujo && pasosDelFlujo(flujo)) ?? pasosDe(p);
  const entrega = p.actualEndDate
    ? `Entregado el ${formatoFecha(p.actualEndDate)}`
    : p.endDate
      ? `Entrega ${formatoFecha(p.endDate)}`
      : "Sin fecha de entrega";
  const secciones = grupoVisible(pestanaVisible).secciones;
  const enGeneral = grupoVisible(pestanaVisible).id === "general";
  const clienteDeVenta = p.client?.salesClients?.[0]?.id;
  // La ficha del cliente de proyecto vive dentro de Proyectos (punto 2.3) y su flecha regresa a este proyecto.
  const fichaDelCliente = clienteDeVenta ? conRegreso(`/erp/proyectos/clientes/${clienteDeVenta}`, `/erp/proyectos/${p.id}`) : null;
  return (
    <>
      {seccion ? (
        <NuevaActividad
          {...seccion}
          abierto={nuevaActividad}
          paso={pasoNueva}
          onCerrar={() => {
            setNuevaActividad(false);
            setPasoNueva(null);
          }}
          onCreada={() => elegirPestana("actividades")}
        />
      ) : null}
      <RecordPage
        className={styles.pagina}
        breadcrumbs={[regreso, { label: p.title }]}
        icon={<AccountTreeOutlinedIcon />}
        kind={p.projectType ? KIND_POR_TIPO[p.projectType] : undefined}
        statusLabel={ESTADO_PROYECTO_LABEL[p.status] ?? "Sin estado"}
        statusTone={toneDe(ESTADO_TONO[p.status])}
        compacta
        badges={
          etiquetaDeSalud(r) !== ESTADO_PROYECTO_LABEL[p.status] ? (
            <Badge tone={toneDe(SALUD_TONO[r.salud])} title={r.motivo}>
              {etiquetaDeSalud(r)}
            </Badge>
          ) : null
        }
        title={p.title}
        meta={[
          ...(p.client?.name ? [{ label: p.client.name, ...(fichaDelCliente && !enTelefono ? { href: fichaDelCliente } : {}) }] : []),
          // En el teléfono el tipo y los sitios se leen en «Datos y fechas»; arriba empujaban lo que toca.
          ...(enTelefono ? [] : [{ label: getServiceProjectTypeLabel(p.projectType) }]),
          ...(p.siteCount != null && !enTelefono ? [{ label: contar(p.siteCount, "sitio") }] : []),
          { label: r.diasDeRetraso > 0 && !p.actualEndDate ? <span className={styles.vencido}>{entrega}, {contar(r.diasDeRetraso, "día")} de retraso</span> : entrega },
        ]}
        secondaryActions={
          <>
            {enTelefono ? null : (
              <Button variant="secondary" disabled={abriendoSala || !token} onClick={abrirSala}>
                {abriendoSala ? "Abriendo sala…" : "Sala del proyecto"}
              </Button>
            )}
            {papel.gestiona || puedePasarAComercial || enTelefono ? (
              <Desplegable boton={<MoreHorizRoundedIcon fontSize="small" />} etiqueta="Más acciones del proyecto" claseBoton={buttonClass("secondary", { icon: true })}>
                {(cerrar) => (
                  <>
                    {enTelefono ? <OpcionDeMenu onClick={() => (cerrar(), abrirSala())}>Sala del proyecto</OpcionDeMenu> : null}
                    {/* En el teléfono el nombre del cliente quedaba a 5 px de la ruta: su ficha se abre desde aquí. */}
                    {enTelefono && fichaDelCliente ? <OpcionDeMenu href={fichaDelCliente}>Ver cliente</OpcionDeMenu> : null}
                    {papel.gestiona ? (
                      <OpcionDeMenu
                        onClick={() => {
                          cerrar();
                          elegirPestana("resumen");
                          setPideEditar(true);
                        }}
                      >
                        Editar datos
                      </OpcionDeMenu>
                    ) : null}
                    {papel.gestiona ? acciones.filter((a) => !a.peligro).map((a) => (
                      <OpcionDeMenu key={a.hacia} onClick={() => (cerrar(), pedirCambio(a))}>
                        {a.etiqueta}
                      </OpcionDeMenu>
                    )) : null}
                    {puedePasarAComercial ? <OpcionDeMenu onClick={() => (cerrar(), pedirPasarAComercial())}>Pasar a Comercial</OpcionDeMenu> : null}
                    {papel.gestiona ? acciones.filter((a) => a.peligro).map((a) => (
                      <OpcionDeMenu key={a.hacia} peligro onClick={() => (cerrar(), pedirCambio(a))}>
                        {a.etiqueta}
                      </OpcionDeMenu>
                    )) : null}
                  </>
                )}
              </Desplegable>
            ) : null}
          </>
        }
        // La ruta y lo que toca son el resumen: viven en General. En las demás pestañas lo primero es lo que se abrió.
        steps={enTelefono || !enGeneral ? undefined : pasos}
        antes={
          <>
            {enTelefono && enGeneral && pasos?.length ? <RutaPlegada pasos={pasos} /> : null}
            {enGeneral && loQueToca ? (
              <section className={styles.siguiente} aria-label="Lo que toca en el proyecto">
                <div className={styles.siguienteTexto}>
                  <strong>{loQueToca.titulo}</strong>
                  <span>{loQueToca.texto}</span>
                </div>
                {loQueToca.acciones.length ? (
                  <div className={styles.siguienteBotones}>
                    {/* En el teléfono un solo botón: lo demás se resuelve en su propio renglón de General. */}
                    {loQueToca.acciones.slice(0, enTelefono ? 1 : 2).map((a, i) => (
                      <Button key={a.id} variant={i ? "secondary" : "primary"} disabled={ocupado} onClick={hacer[a.id]}>
                        {a.etiqueta}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </section>
            ) : null}
          </>
        }
        tabs={
          <div onKeyDown={teclaEnPestanas} className={styles.pestanas}>
            <Tabs<string>
              ariaLabel="Secciones del proyecto"
              items={grupos.map((g) => ({ id: g.id, label: g.titulo }))}
              value={grupoVisible(pestanaVisible).id}
              onChange={(g) => elegirPestana((grupos.find((x) => x.id === g) ?? grupos[0]).secciones[0])}
              todasVisibles
            />
          </div>
        }
      >
        {cambio ? (
          <div className={styles.estadoPanel} role="region" aria-label={cambio.accion.etiqueta} data-peligro={cambio.accion.peligro ? "true" : undefined}>
            {cambio.accion.pide === "motivo" ? (
              <Field
                label="¿Por qué se cancela el proyecto?"
                required
                error={errorCambio}
                hint="Queda guardado en el proyecto. Se puede reactivar después si hace falta."
              >
                <Textarea
                  id="motivo-cancelacion"
                  rows={3}
                  maxLength={500}
                  value={cambio.motivo}
                  onChange={(e) => setCambio({ ...cambio, motivo: e.target.value })}
                  placeholder="Ej. El cliente pospuso la obra para el próximo año."
                  autoFocus
                />
              </Field>
            ) : (
              <Field
                label="Fecha real de entrega"
                required
                error={errorCambio}
                hint={pendientesAlTerminar.length ? `Todavía queda: ${pendientesAlTerminar.join(", ")}.` : undefined}
              >
                <DateInput
                  id="fecha-entrega"
                  className={styles.fechaCorta}
                  value={cambio.fecha}
                  max={hoy}
                  onChange={(e) => setCambio({ ...cambio, fecha: e.target.value })}
                  autoFocus
                />
              </Field>
            )}
            <div className={styles.estadoAcciones}>
              <Button variant="tertiary" disabled={ocupado} onClick={() => setCambio(null)}>
                {cambio.accion.pide === "motivo" ? "No cancelar" : "Volver"}
              </Button>
              <Button variant={cambio.accion.peligro ? "danger" : "primary"} loading={ocupado} onClick={() => void confirmarCambio()}>
                {cambio.accion.etiqueta}
              </Button>
            </div>
          </div>
        ) : null}

        {errorCarga ? (
          <Alert tone="warning" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            No se pudo actualizar el proyecto; ves la última versión cargada.
          </Alert>
        ) : null}
        {/* La ficha incompleta sale en todas las pestañas: sin ella el proyecto no cuenta. */}
        {seccion && papel.gestiona ? <CompletarFicha key={p.id} {...seccion} /> : null}
        {error ? (
          <Alert tone="danger" role="alert" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        ) : null}
        {aviso ? (
          <Alert tone="success" role="status">
            {aviso}
          </Alert>
        ) : null}

        {enGeneral && pestanaVisible !== "resumen" ? (
          <LinkButton className={styles.volver} onClick={() => elegirPestana("resumen")}>
            <ChevronLeftRoundedIcon fontSize="small" aria-hidden="true" /> General
          </LinkButton>
        ) : null}
        {!enGeneral && secciones.length > 1 ? (
          <Segmented<Pestana>
            ariaLabel={`Partes de ${grupoVisible(pestanaVisible).titulo}`}
            items={secciones.map((s) => ({ id: s, label: PESTANAS.find((x) => x.id === s)?.titulo ?? s, count: conteoDe(p, s) || undefined }))}
            value={pestanaVisible}
            onChange={elegirPestana}
          />
        ) : null}

        <div role="tabpanel" aria-label={PESTANAS.find((t) => t.id === pestanaVisible)?.titulo}>
          {!seccion ? (
            <p className={styles.tenue}>Inicia sesión para ver el proyecto.</p>
          ) : pestanaVisible === "resumen" ? (
            <>
              <SeccionResumen {...seccion} veCostos={veCostos} veDinero={papel.veDinero} editar={pideEditar} onEditarAtendido={() => setPideEditar(false)} />
              <ReunionesDelProyecto proyectoId={p.id} token={seccion.token} />
            </>
          ) : pestanaVisible === "cronograma" ? (
            <SeccionCronograma {...seccion} />
          ) : pestanaVisible === "alcance" ? (
            <SeccionAlcance {...seccion} />
          ) : pestanaVisible === "requerimientos" ? (
            <SeccionRequerimientos {...seccion} />
          ) : pestanaVisible === "equipo" ? (
            <SeccionEquipo {...seccion} />
          ) : pestanaVisible === "documentos" ? (
            <SeccionDocumentos {...seccion} />
          ) : pestanaVisible === "cotizaciones" || pestanaVisible === "planos" || pestanaVisible === "gastos" || pestanaVisible === "vehiculos" || pestanaVisible === "gente" ? (
            <SeccionExpediente proyectoId={p.id} token={seccion.token} vista={pestanaVisible} planos={p.documents.filter((d) => d.kind === "PLANO")} />
          ) : pestanaVisible === "planeacion" ? (
            <SeccionPlaneacion proyectoId={p.id} token={seccion.token} puedeEditar={papel.gestiona} />
          ) : pestanaVisible === "costos" ? (
            veCostos ? <SeccionCostos proyecto={p} token={seccion.token} /> : null
          ) : pestanaVisible === "historial" ? (
            <Historial tipo="OperationalProject" registroId={p.id} variante="incrustado" />
          ) : (
            <SeccionActividades {...seccion} />
          )}
        </div>
      </RecordPage>
      <ConfirmDialog state={confirmacion} onClose={() => setConfirmacion(null)} />
    </>
  );
}
