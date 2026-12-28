"use client";

import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import RequestQuoteOutlinedIcon from "@mui/icons-material/RequestQuoteOutlined";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ROLES } from "@/lib/rbac/roles";
import { useUser } from "@/components/UserContext";
import { getActivity, type ActivityDetail } from "@/lib/ops-activities-api";
import { getActivitiesCanonicalPath } from "@/lib/section-views";
import { conOrigen, leerOrigen, regresoDeOrigen, type OrigenActividad } from "@/lib/actividad-origen";
import { conRegreso } from "@/lib/regreso";
import { iniciarMiActividad } from "@/lib/my-activities-api";
import { formatApiError } from "@/lib/erp-api";
import { isCeoEmail } from "@/lib/activity-kinds";
import { enlaceSiPuede, resolveV2RoleKey } from "@/lib/user-access";
import { chargeLabel, estatusUi, kindIcon, kindLabel } from "@/lib/activity-labels";
import { COMPLEJIDAD_UI, esComplejidad } from "@/lib/complejidad";
import { estandarDeRegistro, resumenEstandar } from "@/lib/tiempo-estandar";
import { countEvidenceFiles } from "@/lib/evidence-display";
import {
  ACCION_INICIAR,
  formatoMinutos,
  normalizarPrioridad,
  PRIORIDAD_UI,
  puedeIniciar,
  textoChipSemaforo,
} from "@/lib/actividad-tiempos";
import { formatDate, formatDateTime } from "@/components/detail/DetailFrame";
import CrossPanelLink from "@/components/CrossPanelLink";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  RecordPage,
  Skeleton,
  SkeletonRows,
  type RecordFact,
  type RecordMetaItem,
  type RecordStep,
  type Tone,
} from "@/components/base";
import ActivityKindIcon from "./ActivityKindIcon";
import CostoActividad from "./CostoActividad";
import TiempoDicho from "@/components/ops/TiempoDicho";
import TiempoActividad from "./TiempoActividad";
import { IcoCalendario, IcoCamara, IcoCliente, IcoSitio, RouteTabs, type RouteTab } from "./_piezas";
import s from "./ActivityDetailShell.module.css";
import { sistemaVisible } from "@/lib/sistemas-actividad";

type Ctx = {
  id: number;
  activity: ActivityDetail | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  /** Montado en Core (/erp/actividades): enlaces y pestañas no salen de /erp. */
  core: boolean;
  hrefs: { detail: string; evidences: string; back: string };
  /**
   * Hueco de acciones de la cabecera (junto al primario). Las pestañas pintan ahí sus
   * botones con `createPortal`, para que la ficha tenga una sola fila de acciones.
   */
  actionsSlot: HTMLElement | null;
};

const ActivityDetailContext = createContext<Ctx | null>(null);

/** «INSTALACION» → «Instalación»: el tipo viejo llega en mayúsculas y sin acentos. */
const TIPOS_LEGIBLES: Record<string, string> = {
  INSTALACION: "Instalación",
  MANTENIMIENTO: "Mantenimiento",
  PREVENTIVO: "Preventivo",
  CORRECTIVO: "Correctivo",
  LEVANTAMIENTO: "Levantamiento",
  SOPORTE: "Soporte",
  GARANTIA: "Garantía",
  REVISION: "Revisión",
  CONFIGURACION: "Configuración",
  CAPACITACION: "Capacitación",
};
function tipoLegible(valor: string | null | undefined): string | null {
  const v = String(valor ?? "").trim();
  if (!v) return null;
  const clave = v.toUpperCase();
  if (TIPOS_LEGIBLES[clave]) return TIPOS_LEGIBLES[clave];
  return v === clave ? v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, " ") : v;
}
export function useActivityDetail() {
  const ctx = useContext(ActivityDetailContext);
  if (!ctx) throw new Error("useActivityDetail debe usarse dentro de ActivityDetailShell");
  return ctx;
}

/* ─── Datos que pinta la cabecera y el panel ───────────────────────────── */

function corta(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function masTemprana(fechas: Array<string | null | undefined>): string | null {
  let mejor: string | null = null;
  for (const f of fechas) {
    if (!f) continue;
    const t = new Date(f).getTime();
    if (Number.isNaN(t)) continue;
    if (!mejor || t < new Date(mejor).getTime()) mejor = f;
  }
  return mejor;
}

function workTypeLabel(workType?: string | null): string {
  if (workType === "PREVENTIVE_INVENTORY") return "Inventario preventivo";
  return "Incidencia / servicio";
}

const SEMAFORO_TONO: Record<string, Tone> = { rojo: "danger", amarillo: "warning", verde: "success" };
const PRIORIDAD_TONO: Record<string, Tone> = { ALTA: "danger", MEDIA: "outline", BAJA: "outline" };

/**
 * Pasos de la ficha con lo que ya trae la actividad: Asignada → Inicio → En sitio →
 * En revisión → Completada. El paso actual es el último alcanzado; cancelada no tiene actual.
 */
export function pasosDeActividad(activity: ActivityDetail): RecordStep[] {
  const estatus = activity.estatus ?? "";
  const vivos = (activity.assignees ?? []).filter((m) => !m.retiradoAt);
  const inicioReal = masTemprana(vivos.map((m) => m.inicioRealAt));
  const llegada = masTemprana([
    activity.acsEnteredAt,
    activity.activityEvidence?.entryPhotoUploadedAt,
    ...vivos.map((m) => m.acsEnteredAt),
  ]);
  const enRevision = /validar|validaci|finaliz|complet|aprobad/i.test(estatus);
  const completada = /finaliz|complet|aprobad/i.test(estatus);
  const iniciada = Boolean(inicioReal) || /proceso|curso|rechaz/i.test(estatus) || enRevision;
  const enSitio = Boolean(llegada) || enRevision || (activity.deEscritorio === true && iniciada);
  const cancelada = /cancel/i.test(estatus);
  const noCumplida = /no cumplida|incumplida/i.test(estatus);

  const alcanzados = [true, iniciada, enSitio, enRevision, completada];
  let fase = 0;
  alcanzados.forEach((ok, i) => {
    if (ok) fase = i;
  });

  const base: Array<{ id: string; label: string; hint: string | null }> = [
    { id: "asignada", label: "Asignada", hint: corta(activity.fechaAsignacion) },
    { id: "inicio", label: "Inicio", hint: corta(inicioReal) ?? (iniciada ? "Iniciada" : "Por iniciar") },
    // En escritorio no hay a dónde llegar: se empieza y ya se está trabajando.
    activity.deEscritorio
      ? { id: "sitio", label: "En curso", hint: iniciada ? "Trabajando" : "Sin empezar" }
      : { id: "sitio", label: "En sitio", hint: llegada ? `Desde ${corta(llegada)}` : enSitio ? "Llegó" : "Sin llegada" },
    {
      id: "revision",
      label: "En revisión",
      hint: enRevision ? corta(activity.activityEvidence?.completedAt) ?? "Enviada" : "Falta enviar",
    },
    noCumplida
      ? { id: "completada", label: "No cumplida", hint: "Cerrada sin entrega" }
      : { id: "completada", label: "Completada", hint: completada ? corta(activity.fechaFinalizacion) ?? "Aprobada" : null },
  ];

  return base.map((p, i) => {
    let state: RecordStep["state"] = "pending";
    if (i < fase || (i === fase && (completada || cancelada || noCumplida))) state = "done";
    else if (i === fase) state = "current";
    return { id: p.id, label: p.label, hint: p.hint ?? undefined, state };
  });
}

function llegadaAlSitio(activity: ActivityDetail): string | null {
  if (!activity.acsEnteredAt) return null;
  let texto: string;
  try {
    const hhmm = new Intl.DateTimeFormat("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "America/Mexico_City",
    }).format(new Date(activity.acsEnteredAt));
    const who = activity.acsEnteredByUser?.nombre ? ` · ${activity.acsEnteredByUser.nombre}` : "";
    const door = activity.acsEntryDoor ? ` (${activity.acsEntryDoor})` : "";
    texto = `Entró por el control de acceso a las ${hhmm}${who}${door}`;
  } catch {
    texto = "Entró por el control de acceso";
  }
  if (activity.acsLeftSite && activity.acsExitedAt) texto += ` · Salió ${formatDateTime(activity.acsExitedAt)}`;
  return texto;
}

type QuienMiraUser = ReturnType<typeof useUser>["user"];

/**
 * Lo que la persona que mira puede hacer con la actividad (mismas reglas de siempre,
 * en un solo lugar para la cabecera, el detalle y las evidencias):
 * - `miFila`: su renglón vigente del equipo (inicio real, semáforo, plan vs real).
 * - `mostrarIniciar`: la recibió y aún no la inicia (`puedeIniciar`).
 * - `reparte`: en despacho, el LEAD (o el responsable sin renglón) solo la pasa.
 * - `puedeCapturar`: Core — solo quien la ejecuta captura (equipo o responsable);
 *   Christian y los superiores revisan. Fuera de Core, ingeniería de campo o soporte.
 */
export function quienMira(activity: ActivityDetail, user: QuienMiraUser, core: boolean) {
  const v2 = resolveV2RoleKey(user);
  const miFila = (activity.assignees ?? []).find((m) => (m.userId ?? m.user?.id) === user?.id && !m.retiradoAt);
  // Las evidencias identifican el renglón por `user.id` (así lo decidía su pestaña).
  const myRow = (activity.assignees ?? []).find((m) => m.user?.id === user?.id && !m.retiradoAt);
  const despacho = activity.assignmentCharge === "despacho";
  const soyResponsable = Boolean(user?.id && activity.responsable?.id === user.id);
  const reparte = despacho && (myRow?.rol === "LEAD" || (soyResponsable && !myRow));
  const puedeCapturar = core
    ? !isCeoEmail(user?.email) && !reparte && (Boolean(myRow) || soyResponsable)
    : v2 === ROLES.ING_CAMPO || v2 === ROLES.ING_SOPORTE || Boolean(user?.isSuperAdmin);
  const mostrarIniciar = Boolean(
    user?.token &&
      miFila &&
      puedeIniciar({
        aceptacion: miFila.aceptacion,
        inicioRealAt: miFila.inicioRealAt,
        despachador: despacho && miFila.rol === "LEAD",
        estatus: activity.estatus,
      }),
  );
  return { miFila, despacho, soyResponsable, reparte, puedeCapturar, mostrarIniciar };
}

/* ─── Shell ─────────────────────────────────────────────────────────────── */

export default function ActivityDetailShell({
  id,
  children,
  core = false,
}: {
  id: string;
  children: ReactNode;
  core?: boolean;
}) {
  const numericId = Number(id);
  const { user } = useUser();
  const token = user?.token ?? "";
  const [activity, setActivity] = useState<ActivityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const [iniciando, setIniciando] = useState(false);
  const [errorInicio, setErrorInicio] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !numericId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getActivity(token, numericId);
      setActivity(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar la actividad");
      // Un refresh que falla (la mutación sí llegó, el refetch no) no debe borrar lo que ya
      // se veía bien de esta misma actividad. Si es otra actividad la que nunca cargó, ahí sí
      // se limpia — seguir mostrando la anterior bajo esta URL sería peor que no mostrar nada.
      setActivity((prev) => (prev?.id === numericId ? prev : null));
    } finally {
      setLoading(false);
    }
  }, [token, numericId]);

  useEffect(() => {
    void load();
  }, [load]);

  // De dónde se llegó (`?origen=`, ver `lib/actividad-origen.ts`): «‹ regresar» vuelve ahí y no
  // a la pizarra general. Se relee al cambiar de pestaña; si la URL nueva no lo trae, se queda
  // el de esta misma actividad. Sin useSearchParams: evita el error de Suspense en build.
  const pathname = usePathname();
  const [origenDe, setOrigenDe] = useState<{ id: number; origen: OrigenActividad | null }>({
    id: numericId,
    origen: null,
  });
  useEffect(() => {
    if (!core) return;
    const leido = leerOrigen(window.location.search);
    setOrigenDe((prev) => ({ id: numericId, origen: leido ?? (prev.id === numericId ? prev.origen : null) }));
  }, [core, numericId, pathname]);
  const origen = core && origenDe.id === numericId ? origenDe.origen : null;

  const base = core ? `/erp/actividades/${id}` : `/ops/activities/${id}`;
  const evidencesHref = core ? `${base}/evidencias` : `${base}/evidences`;
  // Sin archivos no se pinta el contador (un «0» en la pestaña no dice nada).
  const evidenceCount = activity ? countEvidenceFiles(activity.activityEvidence) || null : null;

  const tabs: RouteTab[] = useMemo(
    () =>
      core
        ? [
            { id: "detalle", label: "Detalle", href: conOrigen(base, origen) },
            { id: "evidences", label: "Evidencias", href: conOrigen(evidencesHref, origen), count: evidenceCount },
            { id: "historial", label: "Historial", href: conOrigen(`${base}/historial`, origen) },
          ]
        : [
            { id: "detalle", label: "Detalle", href: base },
            { id: "operacion", label: "Operación", href: `${base}/operacion` },
            { id: "evidences", label: "Evidencias", href: evidencesHref, count: evidenceCount },
            { id: "team", label: "Equipo", href: `${base}/team` },
            { id: "materials", label: "Materiales", href: `${base}/materials` },
            {
              id: "viatics",
              label: "Viáticos",
              href: `${base}/viatics`,
              roles: [ROLES.CEO, ROLES.DIR_OPERACIONES, ROLES.DIR_ADMIN, ROLES.COORD_ADMIN, ROLES.ADMINISTRATIVO, ROLES.ING_CAMPO],
            },
            {
              id: "approvals",
              label: "Aprobaciones",
              href: `${base}/approvals`,
              roles: [ROLES.CEO, ROLES.DIR_OPERACIONES, ROLES.DIR_ADMIN, ROLES.COORD_ADMIN, ROLES.COORD_OPERACIONES, ROLES.ARQUITECTO],
            },
            { id: "historial", label: "Historial", href: `${base}/historial` },
          ],
    [base, core, evidencesHref, evidenceCount, origen],
  );

  // Nombre de la persona de la ficha de donde se vino («‹ Historial de Iván»), si está en la actividad.
  let personaOrigen: string | null = null;
  if (origen && "persona" in origen && activity) {
    personaOrigen =
      activity.responsable?.id === origen.persona
        ? activity.responsable?.nombre ?? null
        : (activity.assignees ?? []).find((m) => (m.userId ?? m.user?.id) === origen.persona)?.user?.nombre ?? null;
  }
  // El enlace decía «Actividades» también en Core, donde vuelve a la pizarra:
  // una etiqueta que no nombra su destino hace dudar antes de pulsarla.
  const regreso = core ? regresoDeOrigen(origen, personaOrigen) : null;
  const backHref = useMemo(
    () => regreso?.href ?? getActivitiesCanonicalPath(user),
    [regreso?.href, user],
  );
  const backLabel = regreso?.label ?? "Actividades";
  const detailHref = conOrigen(base, origen);
  const evidencesConOrigen = conOrigen(evidencesHref, origen);

  const ctx = useMemo(
    () => ({
      id: numericId,
      activity,
      loading,
      error,
      reload: load,
      core,
      hrefs: { detail: detailHref, evidences: evidencesConOrigen, back: backHref },
      actionsSlot,
    }),
    [numericId, activity, loading, error, load, core, detailHref, evidencesConOrigen, backHref, actionsSlot],
  );

  if (!activity) {
    return (
      <ActivityDetailContext.Provider value={ctx}>
        <div className={s.wrap}>
          <nav aria-label="Ruta de la página" className={s.back}>
            <Link href={backHref}>‹ {backLabel}</Link>
          </nav>
          {loading || (!error && !token) ? (
            <div className={s.loading} aria-busy="true">
              <Skeleton width="38%" height={14} />
              <Skeleton width="64%" height={24} />
              <SkeletonRows rows={5} label="Cargando actividad" />
            </div>
          ) : (
            <EmptyState
              tone="danger"
              title="No se pudo abrir la actividad"
              description={error ?? `La actividad #${id} no existe o no tienes acceso.`}
              action={
                <Button variant="primary" onClick={() => void load()}>
                  Reintentar
                </Button>
              }
              secondaryAction={
                <ButtonLink href={backHref} variant="tertiary">
                  Volver a {backLabel}
                </ButtonLink>
              }
            />
          )}
        </div>
      </ActivityDetailContext.Provider>
    );
  }

  /* Quién mira: quien ejecuta (captura), quien reparte o quien revisa. */
  const estatus = activity.estatus ?? "";
  const { miFila, despacho, mostrarIniciar, puedeCapturar: ejecuta } = quienMira(activity, user, core);
  const cerrada = /validar|validaci|finaliz|complet|aprobad|cancel|no cumplida|incumplida/i.test(estatus);
  const porRevisar = /validar|validaci/i.test(estatus);

  const iniciar = async () => {
    if (!token) return;
    setIniciando(true);
    setErrorInicio(null);
    try {
      await iniciarMiActividad(token, activity.id);
      void load();
    } catch (e) {
      setErrorInicio(formatApiError(e, "No se pudo iniciar la actividad"));
    } finally {
      setIniciando(false);
    }
  };

  const primario = mostrarIniciar ? (
    <Button variant="primary" loading={iniciando} onClick={() => void iniciar()} iconStart={<IcoPlay />}>
      {iniciando ? "Iniciando…" : ACCION_INICIAR}
    </Button>
  ) : ejecuta && !cerrada ? (
    <ButtonLink variant="primary" href={conOrigen(`${evidencesHref}#captura`, origen)} iconStart={<IcoCamara />}>
      Continuar evidencias
    </ButtonLink>
  ) : porRevisar && !ejecuta ? (
    <ButtonLink variant="primary" href={conOrigen(`${evidencesHref}#revision`, origen)} iconStart={<IcoCamara />}>
      Revisar evidencias
    </ButtonLink>
  ) : null;

  /* Cabecera */
  const prioridad = activity.prioridad ? normalizarPrioridad(activity.prioridad) : null;
  const semaforo = miFila?.semaforo ?? activity.semaforo ?? null;
  const chipSemaforo =
    semaforo && !cerrada
      ? textoChipSemaforo(
          semaforo,
          miFila?.minutosAtraso ?? activity.minutosAtraso,
          miFila?.minutosParaVencer ?? activity.minutosParaVencer,
          miFila?.motivoSemaforo ?? activity.motivoSemaforo,
        )
      : null;
  const branch = [activity.branchName, activity.branchCity, activity.branchState].filter(Boolean).join(" · ");
  const sitio = branch || activity.branchAddress || null;
  const horario = activity.periodo?.etiqueta
    ? activity.periodo.etiqueta
    : activity.fechaInicio
      ? `${formatDateTime(activity.fechaInicio)}${activity.fechaEntregaEsperada ? ` · entrega ${formatDate(activity.fechaEntregaEsperada)}` : ""}`
      : activity.fechaEntregaEsperada
        ? `Entrega ${formatDate(activity.fechaEntregaEsperada)}`
        : null;

  const meta: RecordMetaItem[] = [];
  // En Core, de dónde viene se puede abrir: cliente, cotización y proyecto.
  const clienteDeVenta = (activity.client as { salesClients?: Array<{ id: number }> } | null | undefined)?.salesClients?.[0]?.id;
  const cotizacionOrigen =
    (activity as { cotizacion?: { id: number; quoteNumber: string } | null }).cotizacion ??
    (activity.project as { cotizacion?: { id: number; quoteNumber: string } | null } | null | undefined)?.cotizacion ??
    null;
  if (activity.client?.name) {
    meta.push({
      icon: <IcoCliente />,
      label: activity.client.name,
      href: core && clienteDeVenta ? enlaceSiPuede(user, conRegreso(`/erp/clientes/${clienteDeVenta}`, detailHref)) : undefined,
    });
  }
  if (core && cotizacionOrigen) {
    meta.push({ icon: <RequestQuoteOutlinedIcon fontSize="inherit" />, label: cotizacionOrigen.quoteNumber, href: enlaceSiPuede(user, conRegreso(`/erp/cotizaciones/${cotizacionOrigen.id}`, detailHref)) });
  }
  if (core && activity.project?.id) {
    meta.push({ icon: <AccountTreeOutlinedIcon fontSize="inherit" />, label: activity.project.title, href: enlaceSiPuede(user, conRegreso(`/erp/proyectos/${activity.project.id}`, detailHref)) });
  }
  if (sitio) meta.push({ icon: <IcoSitio />, label: sitio });
  if (horario) meta.push({ icon: <IcoCalendario />, label: horario });

  const responsable = activity.responsable as ({ id: number; nombre: string; avatarUrl?: string | null } | null | undefined);

  /* Datos clave: solo lo que la API devuelve. */
  const nombres = (rows: NonNullable<typeof activity.assignees>) =>
    rows.filter((m) => !m.retiradoAt).map((m) => m.user?.nombre).filter((n): n is string => Boolean(n));
  const coordinan = nombres((activity.assignees ?? []).filter((m) => m.rol === "LEAD"));
  const ejecutores = nombres((activity.assignees ?? []).filter((m) => m.rol !== "LEAD"));
  const llegada = llegadaAlSitio(activity);

  const facts: RecordFact[] = [];
  const push = (label: string, value: ReactNode, hint?: ReactNode) => {
    if (value == null || value === "" || value === "—") return;
    facts.push({ label, value, hint });
  };
  // Datos clave sin repetir (capataz 19-12): en Core el cliente, el responsable, las fechas de cada paso y el tiempo
  // ya están en la cabecera, en los pasos, en el resumen y en la tarjeta de Tiempo.
  if (!core) push(
    "Cliente",
    activity.client?.id ? (
      <CrossPanelLink
        className={s.factLink}
        href={
          activity.client.salesClients?.[0]?.id
            ? `/crm/clients/${activity.client.salesClients[0].id}`
            : `/ops/service-clients/${activity.client.id}`
        }
      >
        {activity.client.name} →
      </CrossPanelLink>
    ) : (
      activity.client?.name
    ),
  );
  push("Sucursal", sitio);
  if (despacho) {
    push("La reparte", coordinan.join(" → ") || activity.responsable?.nombre);
    push("La hace", ejecutores.length ? ejecutores.join(", ") : "Por asignar");
  } else {
    if (!core) push("Responsable", activity.responsable?.nombre);
    if (ejecutores.length > 1) push("Equipo", ejecutores.join(", "));
  }
  push("Encargo", chargeLabel(activity.assignmentCharge));
  push(
    "Complejidad",
    esComplejidad(activity.complejidad) ? COMPLEJIDAD_UI[activity.complejidad].label : null,
    esComplejidad(activity.complejidadSugerida) && activity.complejidadSugerida !== activity.complejidad
      ? `La IA sugirió ${COMPLEJIDAD_UI[activity.complejidadSugerida].label.toLowerCase()}`
      : undefined,
  );
  const estandar = resumenEstandar(estandarDeRegistro(activity as unknown as Record<string, unknown>), (m) => formatoMinutos(m) ?? `${m} min`);
  if (!core) push("Tiempo estándar", estandar?.valor, estandar?.detalle ?? undefined);
  push(
    "Proyecto",
    activity.project?.id && core ? (
      enlaceSiPuede(user, `/erp/proyectos/${activity.project.id}`) ? (
        <Link href={conRegreso(`/erp/proyectos/${activity.project.id}`, detailHref)} className={s.factLink}>
          {activity.project.title} →
        </Link>
      ) : (
        activity.project.title
      )
    ) : activity.project?.id ? (
      <Link href={`/ops/projects/${activity.project.id}`} className={s.factLink}>
        {activity.project.title} →
      </Link>
    ) : core ? null : (
      "Sin proyecto operativo"
    ),
  );
  push("Tipo", activity.ticketTypeCustom || tipoLegible(activity.ticketType));
  // «Sistema» (20-12): de qué sistema es el trabajo; un «Otro: texto» se lee solo con el texto.
  push("Sistema", sistemaVisible(activity.sistema) || null);
  // Con tipo por área («Instalación») el tipo de trabajo viejo («Incidencia / servicio») contradice: se omite.
  if (!core || !activity.ticketType) push("Tipo de trabajo", workTypeLabel(activity.workType));
  push("Creador", activity.creador?.nombre);
  if (!core) push("Asignación", activity.fechaAsignacion ? formatDateTime(activity.fechaAsignacion) : null);
  if (!core) push("Inicio", activity.fechaInicio ? formatDateTime(activity.fechaInicio) : null);
  if (activity.periodo) {
    push(
      activity.projectMilestone ? `Periodo · ${activity.projectMilestone.name}` : "Periodo",
      activity.periodo.estado === "vencida" ? (
        <Badge tone="danger" size="sm" dot>
          {activity.periodo.etiqueta}
        </Badge>
      ) : (
        activity.periodo.etiqueta
      ),
    );
  }
  push("Llegada al sitio", llegada ? <span className={s.factOk}>{llegada}</span> : null);
  // Con hora: desde el 29-10 la entrega puede ser a una hora («a más tardar»), no solo el día.
  push("Entrega esperada", activity.fechaEntregaEsperada ? formatDateTime(activity.fechaEntregaEsperada) : null);
  if (!core) push("Finalización", activity.fechaFinalizacion ? formatDateTime(activity.fechaFinalizacion) : null);
  // El tiempo (plan contra real y el tope) vive en su tarjeta, arriba de estos datos.

  const kind = String(activity.coreKind ?? "").toLowerCase() === "obra" ? "obra" : undefined;

  return (
    <ActivityDetailContext.Provider value={ctx}>
      <div className={s.wrap}>
        <RecordPage
          breadcrumbs={[{ label: backLabel, href: backHref }, { label: activity.anNumber || `#${activity.id}` }]}
          icon={<ActivityKindIcon kind={kindIcon(activity)} size={24} />}
          kind={kind}
          code={activity.anNumber}
          status={estatus}
          statusLabel={estatusUi(estatus).label}
          badges={
            <>
              {chipSemaforo && semaforo ? (
                <Badge tone={SEMAFORO_TONO[semaforo] ?? "neutral"} dot>
                  {chipSemaforo}
                </Badge>
              ) : null}
              {prioridad ? (
                <Badge tone={PRIORIDAD_TONO[prioridad] ?? "outline"} title={PRIORIDAD_UI[prioridad].hint}>
                  Prioridad {PRIORIDAD_UI[prioridad].label.toLowerCase()}
                </Badge>
              ) : null}
              <Badge tone="neutral">{kindLabel(activity)}</Badge>
            </>
          }
          title={activity.titulo}
          person={
            responsable?.nombre
              ? {
                  id: responsable.id,
                  name: responsable.nombre,
                  avatarUrl: responsable.avatarUrl ?? null,
                  role: despacho ? "la reparte" : "responsable",
                }
              : undefined
          }
          meta={meta}
          secondaryActions={<span ref={setActionsSlot} className={s.slot} />}
          primaryAction={primario}
          steps={pasosDeActividad(activity)}
          tabs={<RouteTabs items={tabs} ariaLabel="Secciones de la actividad" />}
          asideFirst
          facts={facts}
          factsTitle="Datos clave"
          asideTop={
            <TiempoActividad
              minutosPlan={miFila?.minutosPlan ?? activity.minutosPlan}
              minutosReales={miFila?.minutosReales ?? activity.minutosReales}
              tiempoMaximoMin={activity.tiempoMaximoMin}
              minutosEstandar={(activity as { tiempoEstandarMin?: number | null }).tiempoEstandarMin ?? null}
              enCurso={(activity.assignees ?? []).some((m) => !m.retiradoAt && Boolean(m.sesionAbiertaDesde))}
            >
              <TiempoDicho
                token={user?.token ?? ""}
                activityId={activity.id}
                relojMin={activity.minutosReales}
                dichoMin={activity.tiempoDichoMin}
                preguntar={activity.preguntarTiempo}
                soyQuienEjecuta={Boolean(user?.id && activity.responsable?.id === user.id)}
              />
            </TiempoActividad>
          }
          aside={core ? <CostoActividad activityId={activity.id} /> : undefined}
        >
          {errorInicio ? (
            <Alert tone="danger" role="alert" onDismiss={() => setErrorInicio(null)}>
              {errorInicio}
            </Alert>
          ) : null}
          {loading ? <span className="ui-sr-only" role="status">Actualizando…</span> : null}
          {children}
        </RecordPage>
      </div>
    </ActivityDetailContext.Provider>
  );
}

function IcoPlay() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="6.3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6.6 5.6v4.8L10.4 8z" fill="currentColor" />
    </svg>
  );
}
