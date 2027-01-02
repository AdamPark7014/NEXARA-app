"use client";


import EquiposDeActividad from "./EquiposDeActividad";
import { camposConEquipos, guardarEquiposDeActividad, type EquipoElegido } from "@/lib/equipos-api";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { listarCotizaciones, type CotizacionRow } from "@/lib/cotizaciones-api";
import Modal from "@/components/ui/Modal";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  DateInput,
  EmptyState,
  Field,
  FieldGrid,
  FormFooter,
  FormPage,
  FormSection,
  Input,
  Select,
  SkeletonRows,
  Textarea,
  type PendingItem,
} from "@/components/base";
import { useUser } from "@/components/UserContext";
import { useCronometroProceso, type Cronometro } from "@/lib/cronometro-proceso";
import EvidenciaCamposEditor from "@/components/ops/EvidenciaCamposEditor";
import HerramientasChecklistEditor from "@/components/ops/HerramientasChecklistEditor";
import AvisoGuardia from "@/components/asistencias/AvisoGuardia";
import TrasladoDestino, { destinoDeTraslado, pareceTraslado } from "@/components/ops/TrasladoDestino";
import {
  definirCamposEvidencia,
  hayErrores,
  validarCampos,
  type CampoBorrador,
} from "@/lib/evidencia-campos";
import {
  debeGuardarChecklist,
  definirRequisitos,
  hayErroresRequisitos,
  validarRequisitos,
  type RequisitoBorrador,
} from "@/lib/herramientas-checklist";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { puedeMoverActividades } from "@/lib/actividad-edicion";
import { getActivitiesSectionConfig } from "@/lib/section-views";
import { etiquetaProyecto, proyectosPorCliente } from "@/lib/proyecto-etiqueta";
import { desglosarPorDias, MENSAJE_UN_SOLO_DIA, type DiaDesglose } from "@/lib/actividad-un-solo-dia";
import {
  activitySubmitLabel,
  buildActivityPayload,
  compromisoValido,
  EMPTY_ACTIVITY_FORM,
  formFromActivityRecord,
  HORA_INICIO_POR_OMISION,
  hora12Texto,
  horaCompleta,
  horaDeEntrada,
  horaQuizaPm,
  instanteIso,
  pideVariosDiasSinDesglose,
  type ActivityFormState,
  type ActivityProjectMode,
} from "@/lib/ops-activity-form";
import PrioritySemaforo from "@/components/ops/PrioritySemaforo";
import HoraInput24 from "@/components/ops/HoraInput24";
import ActivityKindIcon from "@/components/ops/ActivityKindIcon";
import { DurationWheelPicker, joinMinutes, splitMinutes } from "@/components/ui/DurationWheelPicker";
import {
  apiErrorMessage,
  assignTicketRequest,
  createActivity,
  fetchNextAnNumber,
  getActivity,
  getTicketRequest,
  listAssignableUsers,
  listCommercialClientsForActivity,
  listServiceClientsForActivity,
  listApprovedTicketRequests,
  listOperationalProjects,
  updateActivity,
  type ClientTicketRequestRow,
  type OperationalProjectRow,
} from "@/lib/ops-activities-api";
import { ClienteTipoPicker } from "@/components/erp/DatosCliente";
import {
  getClientPermissions,
  listSalesClients,
  NO_CLIENT_PERMISSIONS,
  provisionSalesServiceClient,
  type SalesClient,
} from "@/lib/sales-api";
import {
  clientSectorsForActivityKind,
  clientSectorsForUser,
  type ClientSector,
} from "@/lib/client-sectors";
import {
  FAMILIAS_TAREA,
  TAREA_OTRO_CHIP,
  TAREA_OTRO_NOMBRE_MAX,
  TAREA_TIPOS,
  esOtroLibre,
  nombreOtroLibre,
  subtipoExistentePorNombre,
  ticketTypeCustomDeOtro,
  validarNombreOtro,
  type ActivityKind,
} from "@/lib/activity-kinds";
import { createMyActivity } from "@/lib/my-activities-api";
import { quickCreateOperationalProject } from "@/lib/ops-operational-api";
import { obtenerProgramacion, type EtapaPropuesta } from "@/lib/proyectos-api";
import { aInputFecha, hoyISO } from "@/lib/proyecto-plan";
import { fechaCorta, periodoPorOmision, resumenDelRango } from "@/lib/actividad-periodo";
import coreCss from "./OpsActivityFormCore.module.css";
import ComplejidadCampo from "./ComplejidadCampo";
import EvidenciaConIA from "./EvidenciaConIA";
import { ESPERA_EVIDENCIA_MS, aBorradores, descripcionCorta, motivoDeBloqueo, sugerirEvidencia, type EvidenciaSugerida } from "@/lib/evidencia-ia";
import SistemaCampo from "./SistemaCampo";
import { validarSistema } from "@/lib/sistemas-actividad";
import TiempoEstandarCampo from "./TiempoEstandarCampo";
import TiempoFijoCampo from "./TiempoFijoCampo";
import type { SugerenciaComplejidad } from "@/lib/complejidad";
import s from "./OpsActivityForm.module.css";
import { formatoMinutos } from "@/lib/actividad-tiempos";
import { avisoDeshacer } from "@/components/AvisoDeshacer";
import { deshacerAlta } from "@/lib/deshacer-api";

const HORA_INCOMPLETA = "Escribe la hora de inicio completa, por ejemplo 14:30.";

const SERVICIO_LABEL: Record<string, string> = {
  PREVENTIVO: "Servicio preventivo",
  CORRECTIVO: "Servicio correctivo",
  EMERGENCIA: "Servicio de emergencia",
  INSTALACION: "Servicio de instalación",
};

/** «Instalación», «Servicio correctivo», «Obra»: el tipo de trabajo como se lee en la pista. */
function etiquetaTipoTrabajo(kind: string, tipo: string | null): string {
  if (kind === "tarea" && tipo) return tipo;
  if (kind === "servicio") return SERVICIO_LABEL[tipo || "PREVENTIVO"] ?? "Servicio";
  return kind ? kind[0].toUpperCase() + kind.slice(1) : "este tipo";
}

type Props = {
  activityId?: number;
  requestId?: number;
  /** Prefill service-client filter when creating from client detail */
  initialClientId?: number;
  /** Prefill encargado (pizarra → asignar) */
  initialResponsableId?: number;
  /** Equipo extra elegido en el flujo de asignación (para selector de herramientas). */
  extraTeamIds?: number[];
  /** Fija el tipo: tarea = sin proyecto, proyecto = con proyecto */
  forcedProjectMode?: ActivityProjectMode;
  /** Oculta el selector Con/Sin proyecto (cuando forcedProjectMode) */
  hideProjectModePicker?: boolean;
  /** Copy Core: sin jerga OT */
  tone?: "ops" | "core";
  /** Oculta el select de responsable (ya fijado desde pizarra) */
  hideResponsableSelect?: boolean;
  /** Prefija ticketType al montar (obra → INSTALACION, etc.) */
  forcedTicketType?: string;
  forcedTicketTypeCustom?: string;
  /** Exige día + hora (servicio / obra). */
  requireSchedule?: boolean;
  /** Tipo Core (tarea|proyecto|obra|servicio|comercial|administrativa). */
  coreKind?: string;
  /**
   * Tipo del modelo único (`proyectos.levantamiento`…), elegido antes del formulario: se guarda en la
   * actividad y el formulario ya no vuelve a preguntar el tipo de tarea.
   */
  tipoClave?: string;
  /** Arranque del título que propone el tipo («Traslado a »). */
  tituloInicial?: string;
  /** El tipo lleva equipos (instalación, preventivo, levantamiento…): sale el buscador del catálogo. */
  pideEquipos?: boolean;
  /**
   * El tipo pregunta el «Sistema» (cámaras, control de acceso… u «Otro: texto», 20-12). Sin `sistema`, el formulario
   * pinta su propio campo; con `sistema` (la página de Asignar lo pregunta en su propio paso) solo lo usa y lo valida.
   */
  pideSistema?: boolean;
  /** La lista de sistemas que manda la API; sin ella, la de respaldo. */
  sistemas?: readonly string[] | null;
  /** El sistema que ya eligió la página que contiene al formulario. */
  sistema?: string;
  /** Dónde se hace el tipo: de escritorio no se piden 2–8 fotos (basta un archivo o una foto). */
  lugarTipo?: "escritorio" | "campo";
  /**
   * La página que lo contiene ya tiene su lista de pendientes (Asignar): el formulario le pasa los suyos
   * y no pinta una segunda lista al lado.
   */
  onPendientes?: (items: PendingItem[]) => void;
  /** Encargo: ejecucion | despacho */
  assignmentCharge?: string;
  /** Fotos de evidencia 2–8 (default 4). */
  evidencePhotoRequired?: number;
  /** Auto-asignación de encargado: crea vía POST /me/activities (responsable = uno mismo). */
  selfAssign?: boolean;
  /** «Usar como tiempo estimado» desde la complejidad: la página de asignar ajusta también su rueda. */
  onTiempoTipico?: (minutos: number) => void;
  /**
   * La página ya preguntó «¿Cuánto tiempo toma?» (Asignar): el formulario usa ese tiempo y no lo vuelve a pedir
   * (capataz 19-12: la misma pregunta salía dos veces).
   */
  tiempoPlanMin?: number;
  /**
   * El tiempo estándar manda (minutos) o ya no (null: el tipo no tiene, falta un dato o se cambió
   * con motivo). La página de asignar deja su rueda en solo lectura mientras mande.
   */
  onEstandar?: (minutos: number | null) => void;
  onSuccess?: (id: number) => void;
  /** Se tocó «Deshacer» en los primeros segundos y la API la retiró (`AvisoDeshacer`). */
  onDeshecho?: (ids: number[]) => void;
  /** Cronómetro de la página que envuelve al formulario (el flujo de asignar empieza antes). */
  cronometro?: Cronometro;
  onCancel?: () => void;
};


export default function OpsActivityForm({
  activityId,
  requestId,
  initialClientId,
  initialResponsableId,
  extraTeamIds,
  forcedProjectMode,
  hideProjectModePicker,
  tone = "ops",
  hideResponsableSelect = false,
  forcedTicketType,
  forcedTicketTypeCustom,
  requireSchedule = false,
  coreKind,
  tipoClave,
  tituloInicial,
  pideEquipos = false,
  pideSistema = false,
  sistemas,
  sistema: sistemaDePagina,
  lugarTipo,
  onPendientes,
  assignmentCharge,
  evidencePhotoRequired = 4,
  selfAssign = false,
  onTiempoTipico,
  tiempoPlanMin,
  onEstandar,
  onSuccess,
  onDeshecho,
  cronometro,
  onCancel,
}: Props) {
  const { user } = useUser();
  const token = user?.token ?? "";
  const cronometroPropio = useCronometroProceso(selfAssign ? "autoasignar" : "asignar", token, {
    activo: !activityId && !cronometro,
  });
  const actCfg = getActivitiesSectionConfig(user);
  const canAssign =
    selfAssign ||
    (puedeMoverActividades(user) && actCfg.canCreate && actCfg.canAssign);
  const isEdit = activityId != null && activityId > 0;

  /** Lo que la IA leyó del título (cantidad y destino) para el tiempo estándar. */
  const [sugerenciaIA, setSugerenciaIA] = useState<SugerenciaComplejidad | null>(null);
  const onEstandarRef = useRef(onEstandar);
  onEstandarRef.current = onEstandar;
  const [form, setForm] = useState<ActivityFormState>({
    ...EMPTY_ACTIVITY_FORM,
    projectMode: forcedProjectMode ?? EMPTY_ACTIVITY_FORM.projectMode,
    responsableId: initialResponsableId ? String(initialResponsableId) : "",
    titulo: tituloInicial ?? EMPTY_ACTIVITY_FORM.titulo,
    // Lo que uno se asigna casi siempre es de hoy; se cambia si no.
    ...(selfAssign && !activityId ? { fecha: hoyISO() } : {}),
    coreKind: coreKind ?? "",
    assignmentCharge: assignmentCharge ?? "",
    evidencePhotoRequired: String(
      Math.min(8, Math.max(2, Math.round(Number(evidencePhotoRequired)) || 4)),
    ),
  });
  useEffect(() => {
    if (tiempoPlanMin == null || tiempoPlanMin <= 0) return;
    setForm((f) => (Number(f.tiempoEstimadoMin) === tiempoPlanMin ? f : { ...f, tiempoEstimadoMin: String(tiempoPlanMin) }));
  }, [tiempoPlanMin]);
  const [projects, setProjects] = useState<OperationalProjectRow[]>([]);
  const [users, setUsers] = useState<Awaited<ReturnType<typeof listAssignableUsers>>>([]);
  const [ticketRequests, setTicketRequests] = useState<ClientTicketRequestRow[]>([]);
  const [pendingRequestId, setPendingRequestId] = useState<number | null>(requestId ?? null);
  const [nextAn, setNextAn] = useState("");
  const [nextAnLoaded, setNextAnLoaded] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  /** Doble clic: el segundo llega antes de que `saving` deshabilite el botón. */
  const enviandoRef = useRef(false);
  /** «¿Quisiste decir p. m.?»: horas sospechosas por corregir, y si ya dijo que sí es de madrugada. */
  const [preguntaPm, setPreguntaPm] = useState<{ inicio: string | null; compromiso: string | null } | null>(null);
  const madrugadaConfirmadaRef = useRef(false);
  /** Quien llena eligió la hora: ya no se mueve sola al cambiar de responsable. */
  const horaElegidaRef = useRef(false);
  /**
   * La actividad ya existe pero un paso posterior falló (p. ej. ligar el ticket): volver a
   * enviar solo repite esos pasos, nunca crea otra.
   */
  const creadaRef = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showOtroModal, setShowOtroModal] = useState(false);
  const [otroInput, setOtroInput] = useState("");
  const [sectorClients, setSectorClients] = useState<
    Array<{ serviceClientId: number; name: string; salesClientId: number }>
  >([]);
  const [sinPadron, setSinPadron] = useState(false);
  const [clientesCorporativos, setClientesCorporativos] = useState<SalesClient[]>([]);
  const [clientesComerciales, setClientesComerciales] = useState<SalesClient[]>([]);
  const [salesServicioId, setSalesServicioId] = useState<number | null>(null);
  /** Cliente final elegido por quien no ve el padrón (Recursos Humanos, técnicos); los demás eligen con `clientId`. */
  const [clienteFinalId, setClienteFinalId] = useState<number | null>(null);
  /** La lista de clientes ya es la de esta sección: se puede saber si el elegido es de aquí. */
  const [seccionCargada, setSeccionCargada] = useState<"servicio" | "comercial" | null>(null);
  const [permisosCliente, setPermisosCliente] = useState(NO_CLIENT_PERMISSIONS);
  const [clientesProyecto, setClientesProyecto] = useState<SalesClient[]>([]);
  /** Cotizaciones para ligar (F8). null = no se pudieron leer (sin permiso): el campo no se enseña. */
  const [cotizacionesLigables, setCotizacionesLigables] = useState<CotizacionRow[] | null>(null);
  const [salesProyectoId, setSalesProyectoId] = useState<number | null>(null);
  const [altaProyectoAbierta, setAltaProyectoAbierta] = useState(false);
  const [nombreProyecto, setNombreProyecto] = useState("");
  const [creandoProyecto, setCreandoProyecto] = useState(false);

  const [tareaOtroOpen, setTareaOtroOpen] = useState(false);
  /** Ya intentó guardar: desde ahí cada campo que falta dice por qué bajo el control. */
  const [intentado, setIntentado] = useState(false);

  // Periodo: en una actividad de proyecto se propone la etapa que corre (o la ventana del
  // proyecto) para no tener que cargarla cada día. Mientras nadie toque las fechas, cambiar
  // de proyecto vuelve a proponer.
  const [etapas, setEtapas] = useState<EtapaPropuesta[] | null>(null);
  const [ventanaProyecto, setVentanaProyecto] = useState<{ inicio: string | null; fin: string | null } | null>(null);
  const [periodoAuto, setPeriodoAuto] = useState(true);
  const [desgloseActivo, setDesgloseActivo] = useState(false);
  const [desgloseDias, setDesgloseDias] = useState<DiaDesglose[]>([]);
  /** Serie en curso: si un día falla, al reintentar no se repiten los ya creados. */
  const serieRef = useRef<{ clave: string; creadas: Map<number, number> } | null>(null);

  // «Qué hay que fotografiar»: se definen al crear y se mandan en cuanto existe la actividad.
  // La API pide gestión de actividades para definirlos; editar va en el detalle de la actividad.
  const puedeDefinirCampos = !isEdit && puedeMoverActividades(user);
  const [campos, setCampos] = useState<CampoBorrador[]>([]);
  /** Equipos de la actividad (modelo único, 18-12-2026): cada unidad suma un punto a documentar. */
  const [equipos, setEquipos] = useState<EquipoElegido[]>([]);
  // Equipos también al autoasignarse una instalación (auditoría 19-12, F4); los puntos de foto por equipo solo los
  // arma quien define campos.
  const conEquipos = pideEquipos && !isEdit && equipos.length > 0;
  const camposFinales = useMemo(
    () => (conEquipos && puedeDefinirCampos ? camposConEquipos(campos, equipos, tipoClave) : campos),
    [conEquipos, puedeDefinirCampos, campos, equipos, tipoClave],
  );
  /** Equipos primero (para que la ficha los tenga) y luego los puntos con fotos. */
  const guardarEquiposYCampos = async (id: number) => {
    if (conEquipos) await guardarEquiposDeActividad(token, id, equipos);
    await definirCamposEvidencia(token, id, camposFinales);
  };
  const [camposIntentado, setCamposIntentado] = useState(false);
  // Evidencia a la medida con IA (Adam, 21-12-2026): la descripción es obligatoria y la IA nombra cada foto.
  const [evidenciaIA, setEvidenciaIA] = useState<EvidenciaSugerida | null>(null);
  const [revisandoIA, setRevisandoIA] = useState(false);
  /** Los últimos campos que puso la IA: si la persona no los ha tocado, una nueva lectura los reemplaza. */
  const camposDeIARef = useRef<string>("");
  const leerEvidenciaIA = tone === "core" && !isEdit && Boolean(token);
  /** El texto (tipo, título y descripción) que la IA ya leyó: al guardar se compara con el de ese momento. */
  const evidenciaDeRef = useRef<string>("");
  const claveEvidencia = (titulo: string, descripcion: string) => `${tipoClave ?? ""}|${titulo}|${descripcion}`;
  useEffect(() => {
    if (!leerEvidenciaIA) return;
    const titulo = form.titulo.trim();
    const descripcion = form.indicaciones.trim();
    if (titulo.length < 4 || descripcionCorta(descripcion)) {
      setEvidenciaIA(null);
      evidenciaDeRef.current = "";
      return;
    }
    const clave = claveEvidencia(titulo, descripcion);
    if (clave === evidenciaDeRef.current) return;
    let vigente = true;
    // Espera a que deje de escribir: una lectura por descripción, no una por tecla ni por pausa corta.
    const t = window.setTimeout(() => {
      setRevisandoIA(true);
      sugerirEvidencia(token, { tipoClave: tipoClave ?? null, titulo, descripcion })
        .then((r) => {
          if (!vigente) return;
          evidenciaDeRef.current = clave;
          setEvidenciaIA(r);
          if (puedeDefinirCampos && r.campos.length) {
            setCampos((prev) => {
              const tocados = prev.length > 0 && JSON.stringify(prev.map((c) => [c.nombre, c.momentos, c.notas])) !== camposDeIARef.current;
              if (tocados) return prev;
              const nuevos = aBorradores(r.campos);
              camposDeIARef.current = JSON.stringify(nuevos.map((c) => [c.nombre, c.momentos, c.notas]));
              return nuevos;
            });
          }
        })
        .catch(() => {
          // Sin respuesta no se frena a nadie: solo cuenta que haya descripción.
          if (vigente) setEvidenciaIA(null);
        })
        .finally(() => {
          if (vigente) setRevisandoIA(false);
        });
    }, ESPERA_EVIDENCIA_MS);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [leerEvidenciaIA, token, tipoClave, form.titulo, form.indicaciones, puedeDefinirCampos]);
  /** La actividad ya se creó pero el PUT de campos falló: no se vuelve a crear, se reintenta. */
  const [camposPendiente, setCamposPendiente] = useState<{ id: number; error: string } | null>(null);
  const erroresCampos = useMemo(() => validarCampos(campos), [campos]);
  const camposTituloId = useId();

  // «Herramientas a llevar»: mismo trato que los campos (misma condición, mismo permiso) y
  // el mismo baile: se juntan al crear y se mandan en cuanto la actividad tiene id.
  const [herramientas, setHerramientas] = useState<RequisitoBorrador[]>([]);
  const [herramientasIntentado, setHerramientasIntentado] = useState(false);
  const [herramientasPendiente, setHerramientasPendiente] = useState<{ id: number; error: string } | null>(null);
  const erroresHerramientas = useMemo(() => validarRequisitos(herramientas), [herramientas]);
  const herramientasTituloId = useId();
  const [usaKit, setUsaKit] = useState(false);

  const periodoId = useId();

  // Área Operativo = interno, sin cliente (Adam, 18-12-2026): no se pregunta cliente aunque el tipo sea administrativo.
  const areaOperativa = Boolean(tipoClave?.startsWith("operativo."));
  // Qué cliente se pide lo decide el área del tipo (auditoría 19-12): un traslado o una documentación de Servicios pide
  // el cliente corporativo y uno de Comercial el cliente comercial, aunque su clase interna sea «tarea».
  const claseCliente: string | null | undefined = tipoClave?.startsWith("servicios.")
    ? "servicio"
    : tipoClave?.startsWith("comercial.")
      ? "comercial"
      : tipoClave?.startsWith("proyectos.") || areaOperativa
        ? coreKind === "comercial" || coreKind === "administrativa" || coreKind === "servicio"
          ? null
          : coreKind
        : coreKind;
  const needsClientPicker =
    !areaOperativa && (claseCliente === "servicio" || claseCliente === "comercial" || claseCliente === "administrativa");
  const filtersProjectsBySector = coreKind === "proyecto" || coreKind === "obra";

  // Tarea Core: subtipo obligatorio (catálogo o «Otro…» con nombre libre «Otro: …»).
  const isTareaCore = tone === "core" && coreKind === "tarea";
  const tareaPreset = TAREA_TIPOS.find((t) => t.label === form.ticketTypeCustom);
  const tareaTipo = tareaOtroOpen || esOtroLibre(form.ticketTypeCustom)
    ? "otro"
    : tareaPreset?.id ?? (form.ticketType === "OTRO" && form.ticketTypeCustom.trim() ? "otro" : "");
  const nombreOtro =
    esOtroLibre(form.ticketTypeCustom)
      ? nombreOtroLibre(form.ticketTypeCustom)
      : tareaTipo === "otro"
        ? form.ticketTypeCustom.trim()
        : "";
  const errorNombreOtro = tareaTipo === "otro" ? validarNombreOtro(nombreOtro) : null;
  const coincidenciaOtro = tareaTipo === "otro" ? subtipoExistentePorNombre(nombreOtro) : null;

  // «Sistema» (20-12): el de la página que lo contiene (Asignar) o el propio del formulario.
  const [sistemaPropio, setSistemaPropio] = useState("");
  const sistemaElegido = sistemaDePagina !== undefined ? sistemaDePagina : sistemaPropio;
  const errorSistema = pideSistema ? validarSistema(sistemaElegido) : null;

  const activeProjects = useMemo(() => {
    const active = projects.filter((p) => p.status !== "COMPLETED" && p.status !== "CANCELLED");
    if (!filtersProjectsBySector || sectorClients.length === 0) return active;
    const ok = new Set(sectorClients.map((c) => c.serviceClientId));
    return active.filter((p) => ok.has(p.client.id));
  }, [projects, filtersProjectsBySector, sectorClients]);

  const loadMeta = useCallback(async () => {
    if (!token) return;
    try {
      const [projs, assignable, next, tickets] = await Promise.all([
        // Auto-asignación: el encargado puede no tener permisos de OT; un 403 aquí no tumba el formulario.
        selfAssign ? listOperationalProjects(token).catch(() => []) : listOperationalProjects(token),
        canAssign && !selfAssign ? listAssignableUsers(token) : Promise.resolve([]),
        canAssign && !isEdit
          ? selfAssign
            ? fetchNextAnNumber(token).catch(() => ({ next: "" }))
            : fetchNextAnNumber(token)
          : Promise.resolve({ next: "" }),
        // Las solicitudes aprobadas de clientes las ve quien despacha (07-11): antes solo
        // CONSOLE_ADMIN, y Coord. de Operaciones y el Encargado de Soporte no las veían.
        // La API decide; un 403 no tumba el formulario.
        hasPermission(user, PERMISSIONS.CONSOLE_ADMIN) || (canAssign && !selfAssign)
          ? listApprovedTicketRequests(token).catch(() => [])
          : Promise.resolve([]),
      ]);
      setProjects(Array.isArray(projs) ? projs : []);
      setUsers(Array.isArray(assignable) ? assignable : []);
      setNextAn(typeof next?.next === "string" ? next.next : "");
      setNextAnLoaded(true);
      setTicketRequests(Array.isArray(tickets) ? tickets : []);

      const [permisos, proyectoRows] = await Promise.all([
        getClientPermissions(token).catch(() => NO_CLIENT_PERMISSIONS),
        listSalesClients(token, { sector: "PROYECTO" }).catch((e) => {
          if ((e as { status?: number })?.status === 403) setSinPadron(true);
          return [] as SalesClient[];
        }),
      ]);
      setPermisosCliente(permisos);
      setClientesProyecto([...proyectoRows].sort((a, b) => a.name.localeCompare(b.name, "es")));

      if (claseCliente === "servicio") {
        // Un técnico no ve el padrón (403): elige de la lista corta, sin dar de alta clientes.
        const rows = await listSalesClients(token, { sector: "CORPORATIVO" }).catch(async () => {
          const cortos = await listServiceClientsForActivity(token).catch(() => null);
          if (cortos) setSinPadron(true);
          return cortos as SalesClient[] | null;
        });
        setClientesCorporativos(rows ?? []);
        // Si la lista falló no se sabe de dónde es el elegido: no se suelta.
        if (rows) setSeccionCargada("servicio");
      }

      const claseDeLista = claseCliente === "servicio" || claseCliente === "comercial" ? claseCliente : coreKind;
      if (claseDeLista && ["proyecto", "obra", "servicio", "comercial", "administrativa"].includes(claseDeLista)) {
        const sectors = clientSectorsForActivityKind(claseDeLista as ActivityKind, user?.email);
        if (sectors.length) {
          const batches = await Promise.all(
            sectors.map((s: ClientSector) => listSalesClients(token, { sector: s })),
          ).catch(async (e) => {
            // Sin el padrón (403), lo comercial se elige de los clientes finales; los demás casos siguen sin lista.
            if ((e as { status?: number })?.status !== 403 || claseDeLista !== "comercial") throw e;
            const cortos = await listCommercialClientsForActivity(token);
            setSinPadron(true);
            return [cortos.map((c) => ({ id: c.clienteFinalId, name: c.name, clienteFinalId: c.clienteFinalId }) as unknown as SalesClient)];
          });
          if (claseDeLista === "comercial") setSeccionCargada("comercial");
          if (claseDeLista === "comercial" || claseDeLista === "administrativa") {
            const unicos = new Map(batches.flat().map((c) => [c.id, c]));
            setClientesComerciales([...unicos.values()].sort((a, b) => a.name.localeCompare(b.name, "es")));
          }
          const byId = new Map<number, { serviceClientId: number; name: string; salesClientId: number }>();
          for (const row of batches.flat()) {
            if (!row.serviceClientId) continue;
            byId.set(row.id, {
              salesClientId: row.id,
              serviceClientId: row.serviceClientId,
              name: row.legalName || row.name,
            });
          }
          setSectorClients([...byId.values()]);
        } else {
          setSectorClients([]);
        }
      }
    } catch {
      setNextAnLoaded(true);
    }
  }, [token, canAssign, isEdit, user, coreKind, claseCliente, selfAssign]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    if (!form.clientId) return;
    const lista = claseCliente === "servicio" ? clientesCorporativos : claseCliente === "comercial" || claseCliente === "administrativa" ? clientesComerciales : [];
    const hit = lista.find((c) => String(c.serviceClientId) === form.clientId);
    if (hit) setSalesServicioId(hit.id);
    // El que se eligió para otra sección (cambió el tipo o venía en el enlace) no se arrastra escondido a esta.
    else if (!isEdit && form.projectMode !== "with_project" && seccionCargada && seccionCargada === claseCliente) {
      setSalesServicioId(null);
      setForm((prev) => ({ ...prev, clientId: "" }));
    }
  }, [claseCliente, form.clientId, form.projectMode, clientesCorporativos, clientesComerciales, seccionCargada, isEdit]);

  /** El cliente del padrón ya sirve para la actividad: se activa en operación si hacía falta. */
  const usarClienteEnActividad = async (c: SalesClient) => {
    setSalesServicioId(c.id);
    const final = (c as { clienteFinalId?: number }).clienteFinalId ?? null;
    setClienteFinalId(final);
    if (!token || final) return;
    try {
      let serviceId = c.serviceClientId ?? null;
      if (!serviceId) {
        serviceId = (await provisionSalesServiceClient(token, c.id)).serviceClient.id;
        const conOperacion = (prev: SalesClient[]) =>
          prev.map((row) => (row.id === c.id ? { ...row, serviceClientId: serviceId } : row));
        setClientesCorporativos(conOperacion);
        setClientesComerciales(conOperacion);
      }
      setForm((prev) => ({ ...prev, clientId: String(serviceId) }));
    } catch (e) {
      setError(apiErrorMessage(e, "No se pudo usar ese cliente en la actividad"));
    }
  };

  useEffect(() => {
    if (!initialClientId || isEdit || requestId) return;
    setForm((prev) => {
      if (prev.clientId) return prev;
      return { ...prev, clientId: String(initialClientId) };
    });
  }, [initialClientId, isEdit, requestId]);

  useEffect(() => {
    if (!initialResponsableId || isEdit) return;
    setForm((prev) => ({ ...prev, responsableId: String(initialResponsableId) }));
  }, [initialResponsableId, isEdit]);

  // La hora de inicio por omisión es la entrada de quien ejecuta (10:00 la oficina, 08:00 la
  // cuadrilla), mientras nadie la haya elegido a mano.
  useEffect(() => {
    if (isEdit || horaElegidaRef.current) return;
    const entrada = horaDeEntrada(users.find((u) => String(u.id) === form.responsableId)?.horaEntrada);
    setForm((prev) => (prev.hora === entrada ? prev : { ...prev, hora: entrada }));
  }, [isEdit, users, form.responsableId]);

  useEffect(() => {
    if (isEdit || !assignmentCharge) return;
    setForm((prev) => ({ ...prev, assignmentCharge }));
  }, [assignmentCharge, isEdit]);

  useEffect(() => {
    if (!forcedProjectMode || isEdit) return;
    setForm((prev) => ({
      ...prev,
      projectMode: forcedProjectMode,
      projectId: forcedProjectMode === "without_project" ? "" : prev.projectId,
    }));
  }, [forcedProjectMode, isEdit]);

  useEffect(() => {
    if (isEdit || !forcedTicketType) return;
    setForm((prev) => ({
      ...prev,
      ticketType: forcedTicketType,
      ticketTypeCustom: forcedTicketTypeCustom ?? "",
      workType: forcedTicketType === "INVENTARIO" ? "PREVENTIVE_INVENTORY" : "ISSUE",
    }));
  }, [forcedTicketType, forcedTicketTypeCustom, isEdit]);

  useEffect(() => {
    if (!initialClientId || isEdit || requestId || !activeProjects.length) return;
    setForm((prev) => {
      if (prev.projectId) return prev;
      const matching = activeProjects.filter((p) => String(p.client.id) === String(initialClientId));
      if (matching.length !== 1) return prev;
      return { ...prev, clientId: String(initialClientId), projectId: String(matching[0].id) };
    });
  }, [initialClientId, isEdit, requestId, activeProjects]);

  useEffect(() => {
    if (!token || !isEdit || !activityId) return;
    setLoading(true);
    setError(null);
    getActivity(token, activityId)
      .then((row) => setForm(formFromActivityRecord(row as unknown as Record<string, unknown>)))
      .catch((e) => setError(e instanceof Error ? e.message : "No se pudo cargar la OT"))
      .finally(() => setLoading(false));
  }, [token, isEdit, activityId]);

  // Etapas y ventana del proyecto elegido: de ahí sale el periodo por omisión.
  const [sinProyectoExplicito, setSinProyectoExplicito] = useState(false);
  const [trasladoProyectoId, setTrasladoProyectoId] = useState("");
  // Un traslado puede ser de un cliente de servicio aunque la actividad no sea de servicio: se cargan una vez.
  const pidioServicioParaTraslado = useRef(false);
  const esTrasladoNuevo = !isEdit && pareceTraslado(form.titulo);
  useEffect(() => {
    if (!esTrasladoNuevo || !token || pidioServicioParaTraslado.current || clientesCorporativos.length) return;
    pidioServicioParaTraslado.current = true;
    listSalesClients(token, { sector: "CORPORATIVO" })
      .then((rows) => setClientesCorporativos((prev) => (prev.length ? prev : rows)))
      .catch(() => undefined);
  }, [esTrasladoNuevo, token, clientesCorporativos.length]);
  const clientesServicioDeTraslado = useMemo(
    () =>
      clientesCorporativos
        .filter((c) => Number(c.serviceClientId) > 0)
        .map((c) => ({ id: Number(c.serviceClientId), nombre: c.name })),
    [clientesCorporativos],
  );
  const proyectosDelCliente = activeProjects.filter((p) => String(p.client.id) === form.clientId);
  useEffect(() => { setSinProyectoExplicito(false); }, [form.clientId]);
  useEffect(() => {
    if (isEdit || sinProyectoExplicito || !form.clientId || form.projectId || proyectosDelCliente.length !== 1) return;
    setForm((prev) => ({ ...prev, projectId: String(proyectosDelCliente[0].id), projectMode: "with_project" }));
  }, [isEdit, sinProyectoExplicito, form.clientId, form.projectId, projects]);
  const proyectoElegido = form.projectMode === "with_project" ? form.projectId : "";
  useEffect(() => {
    if (!token || !proyectoElegido) {
      setEtapas(null);
      setVentanaProyecto(null);
      return;
    }
    let cancelado = false;
    const fila = projects.find((p) => String(p.id) === proyectoElegido);
    const ventanaDeFila = {
      inicio: fila?.startDate ? aInputFecha(fila.startDate) : null,
      fin: fila?.endDate ? aInputFecha(fila.endDate) : null,
    };
    void obtenerProgramacion(token, Number(proyectoElegido))
      .then((p) => ({ etapas: p.etapas, ventana: { inicio: p.proyecto.inicio, fin: p.proyecto.fin } }))
      // Sin permiso para leer el cronograma (o API vieja): basta la ventana del proyecto.
      .catch(() => ({ etapas: [] as EtapaPropuesta[], ventana: ventanaDeFila }))
      .then(({ etapas: lista, ventana }) => {
        if (cancelado) return;
        setEtapas(lista);
        setVentanaProyecto(ventana);
        if (isEdit || !periodoAuto) return;
        const propuesta = periodoPorOmision(lista, ventana, hoyISO());
        if (!propuesta) return;
        setForm((prev) => ({
          ...prev,
          fecha: propuesta.inicio,
          periodoFin: propuesta.fin,
          projectMilestoneId: propuesta.hitoId ? String(propuesta.hitoId) : "",
        }));
      });
    return () => {
      cancelado = true;
    };
    // `periodoAuto` se lee al llegar la respuesta; volver a pedir por él no aporta nada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, proyectoElegido, projects, isEdit]);

  /** Elegir etapa pone su periodo (desde hoy si ya empezó); «todo el proyecto», la ventana. */
  const elegirEtapa = (hitoId: string) => {
    const hoy = hoyISO();
    const etapa = etapas?.find((e) => String(e.hitoId) === hitoId);
    // Una etapa que ya pasó se propone tal cual: quien asigna ve que quedó atrás.
    const propuesta = etapa
      ? (periodoPorOmision([etapa], {}, hoy) ?? { inicio: etapa.inicio, fin: etapa.fin })
      : periodoPorOmision([], ventanaProyecto ?? {}, hoy);
    setPeriodoAuto(false);
    setForm((prev) => ({
      ...prev,
      projectMilestoneId: etapa ? hitoId : "",
      ...(propuesta ? { fecha: propuesta.inicio, periodoFin: propuesta.fin } : {}),
    }));
  };

  const prefillFromRequest = useCallback((request: ClientTicketRequestRow) => {
    const isPreventiveInventory = request.requestType === "PREVENTIVE_INVENTORY";
    const clientId = request.client?.id ? String(request.client.id) : "";
    const matching = activeProjects.filter(
      (p) => !clientId || String(p.client.id) === clientId,
    );
    setPendingRequestId(request.id);
    setForm((prev) => ({
      ...prev,
      titulo: request.branchName
        ? `${isPreventiveInventory ? "Mantenimiento e inventario" : "Ticket"} ${request.branchName}`
        : isPreventiveInventory
          ? "Mantenimiento e inventario cliente"
          : "Ticket cliente",
      indicaciones: request.description || prev.indicaciones,
      prioridad: request.urgency === "HIGH" ? "ALTA" : request.urgency === "LOW" ? "BAJA" : "MEDIA",
      clientId,
      projectId: matching.length === 1 ? String(matching[0].id) : "",
      projectMode: "with_project",
      branchName: request.branchName || prev.branchName,
      branchNumber: request.branchNumber || prev.branchNumber,
      branchCity: request.city || prev.branchCity,
      branchState: request.state || prev.branchState,
      branchAddress: request.address || prev.branchAddress,
      ticketType: isPreventiveInventory ? "PREVENTIVO" : "CORRECTIVO",
      workType: isPreventiveInventory ? "PREVENTIVE_INVENTORY" : "ISSUE",
    }));
    setSuccess("Solicitud precargada");
  }, [activeProjects]);

  useEffect(() => {
    if (!requestId || !token) return;
    const fromList = ticketRequests.find((r) => r.id === requestId);
    if (fromList) {
      prefillFromRequest(fromList);
      return;
    }
    let cancelled = false;
    void getTicketRequest(token, requestId)
      .then((req) => {
        if (!cancelled && req) prefillFromRequest(req);
      })
      .catch(() => {
        /* list APPROVED may not include NEW; GET by id is the handoff path */
      });
    return () => {
      cancelled = true;
    };
  }, [requestId, ticketRequests, token, prefillFromRequest]);

  const puedeClienteProyecto =
    permisosCliente.puedeAgregar && clientSectorsForUser(user).includes("PROYECTO");

  const crearProyectoRapido = async () => {
    if (!token) return;
    const title = nombreProyecto.trim();
    if (title.length < 3) {
      setError("El nombre del proyecto necesita al menos 3 caracteres");
      return;
    }
    if (!salesProyectoId) {
      setError("Elige o crea el cliente del proyecto");
      return;
    }
    setCreandoProyecto(true);
    setError(null);
    try {
      const creado = await quickCreateOperationalProject(token, { title, salesClientId: salesProyectoId });
      const client = creado.client;
      if (!client?.id) {
        setError("El proyecto se creó, pero no quedó ligado a un cliente");
        return;
      }
      const row: OperationalProjectRow = {
        id: creado.id,
        title: creado.title,
        status: creado.status || "ACTIVE",
        client: { id: client.id, name: client.name },
        startDate: creado.startDate,
        endDate: creado.endDate ?? null,
      };
      setProjects((prev) => [...prev.filter((p) => p.id !== row.id), row]);
      setSectorClients((prev) => {
        // Lista vacía = sin filtro de sector. Meter uno aquí ocultaría el resto de proyectos.
        if (prev.length === 0 || prev.some((c) => c.serviceClientId === client.id)) return prev;
        return [...prev, { serviceClientId: client.id, name: client.name, salesClientId: salesProyectoId }];
      });
      setForm((prev) => ({
        ...prev,
        projectMode: "with_project",
        projectId: String(row.id),
        clientId: String(client.id),
        projectMilestoneId: "",
      }));
      setAltaProyectoAbierta(false);
      setNombreProyecto("");
      setSuccess(tone === "core" ? "Proyecto creado y seleccionado" : "Proyecto creado");
    } catch (e) {
      setError(apiErrorMessage(e, "No se pudo crear el proyecto"));
    } finally {
      setCreandoProyecto(false);
    }
  };

  const handleSubmit = async () => {
    if (!token || !user) return;
    setError(null);
    setSuccess(null);

    if (!tituloOk || !form.responsableId) {
      setError(!tituloOk ? "Escribe qué hay que hacer." : "Falta decir quién la hace.");
      return;
    }
    if (isTareaCore && !tareaTipo) {
      setError("Elige el tipo de tarea");
      return;
    }
    if (isTareaCore && tareaTipo === "otro") {
      if (errorNombreOtro) {
        setError(errorNombreOtro);
        return;
      }
      if (coincidenciaOtro) {
        setError(`Ya existe "${coincidenciaOtro.label}": elígela de la lista`);
        return;
      }
    }
    if (form.hora && !horaCompleta(form.hora)) {
      setError(HORA_INCOMPLETA);
      return;
    }
    if (!form.periodoFin && !compromisoValido(form.hora, form.horaCompromiso)) {
      setError("La hora de entrega tiene que ser después de la hora de inicio");
      return;
    }
    if (form.projectMode === "with_project" && !form.projectId) {
      setError("Selecciona un proyecto");
      return;
    }
    if (claseCliente === "servicio" && form.projectMode !== "with_project" && !form.clientId) {
      setError("Elige o crea el cliente de servicio");
      return;
    }
    if (claseCliente === "comercial" && form.projectMode !== "with_project" && !form.clientId && !clienteFinalId) {
      setError("Elige o crea el cliente");
      return;
    }
    if (requireSchedule && (!form.fecha || !form.hora)) {
      setError("Indica día y hora de la agenda");
      return;
    }
    if (form.periodoFin && !form.fecha) {
      setError("Indica el primer día del periodo");
      return;
    }
    if (form.periodoFin && form.fecha && form.periodoFin < form.fecha) {
      setError("El último día del periodo no puede ser anterior al primero");
      return;
    }
    // Una hora de madrugada para hoy, capturada de día, casi siempre era p. m. Se pregunta (no se bloquea).
    if (!madrugadaConfirmadaRef.current) {
      const inicioPm = horaQuizaPm(form.hora || HORA_INICIO_POR_OMISION, form.fecha);
      const compromisoPm = form.horaCompromiso ? horaQuizaPm(form.horaCompromiso, form.fecha) : null;
      if (inicioPm || compromisoPm) {
        setPreguntaPm({ inicio: inicioPm, compromiso: compromisoPm });
        return;
      }
    }
    const variosDias = pideVariosDiasSinDesglose(form);
    if (variosDias && !desgloseActivo) {
      setError(variosDias);
      return;
    }
    if (puedeDefinirCampos && campos.length > 0) {
      setCamposIntentado(true);
      if (hayErrores(erroresCampos)) {
        setError("Revisa «Qué hay que fotografiar»: hay puntos incompletos.");
        return;
      }
    }
    if (puedeDefinirCampos && herramientas.length > 0) {
      setHerramientasIntentado(true);
      if (hayErroresRequisitos(erroresHerramientas)) {
        setError("Revisa «Herramientas a llevar»: hay filas incompletas.");
        return;
      }
    }

    const project = activeProjects.find((p) => String(p.id) === form.projectId);
    if (form.clientId && proyectosDelCliente.length && !form.projectId && (!sinProyectoExplicito || form.ticketType === "INSTALACION")) {
      setError(
        form.ticketType === "INSTALACION"
          ? "Elige de qué proyecto es. Una instalación no puede quedar sin proyecto."
          : "Elige de qué proyecto es, o «No es de un proyecto».",
      );
      return;
    }
    if (errorSistema) {
      setError(errorSistema);
      return;
    }
    // Guardar espera a la IA (02-01-2027): si el texto cambió y su lectura aún no llega, se pide ahora. Guardando
    // antes, la actividad se quedaba sin sus fotos con nombre y sin el aviso de «falta detalle».
    let evidencia = evidenciaIA;
    if (leerEvidenciaIA) {
      const titulo = form.titulo.trim();
      const descripcion = form.indicaciones.trim();
      if (titulo.length >= 4 && !descripcionCorta(descripcion) && claveEvidencia(titulo, descripcion) !== evidenciaDeRef.current) {
        setRevisandoIA(true);
        evidencia = await sugerirEvidencia(token, { tipoClave: tipoClave ?? null, titulo, descripcion }).catch(() => null);
        evidenciaDeRef.current = claveEvidencia(titulo, descripcion);
        setEvidenciaIA(evidencia);
        setRevisandoIA(false);
      }
    }
    if (tone === "core" && !isEdit) {
      const bloqueo = motivoDeBloqueo(form.indicaciones, evidencia);
      if (bloqueo) {
        setError(bloqueo);
        return;
      }
    }
    const payload = buildActivityPayload(form, project, {
      userId: user.id,
      isEdit,
      sistema: pideSistema ? sistemaElegido : undefined,
    });
    // Quien no define campos (auto-asignarse) igual se lleva la evidencia a la medida: la API la guarda al crear.
    // Quien sí los define los manda aparte (o los quitó a propósito): lista vacía, para que la API no ponga los de la IA.
    // Si la IA nunca alcanzó a llenarlos en pantalla, van los que acaba de proponer.
    if (!isEdit && !puedeDefinirCampos) {
      if (evidencia?.campos.length) payload.camposEvidencia = evidencia.campos;
    } else if (!isEdit && leerEvidenciaIA) {
      payload.camposEvidencia = camposFinales.length === 0 && camposDeIARef.current === "" ? (evidencia?.campos ?? []) : [];
    }
    // Traslado sin proyecto en el formulario: el proyecto que propuso el título o el que la persona eligió, un
    // cliente de servicio o «De oficina» (Adam, 17-12-2026).
    const trasladoDestino = !isEdit && form.projectMode !== "with_project" && (!tipoClave || tipoClave === "proyectos.traslado") && pareceTraslado(form.titulo)
      ? destinoDeTraslado(trasladoProyectoId, activeProjects)
      : null;
    if (trasladoDestino) Object.assign(payload, trasladoDestino);
    if (tipoClave && !isEdit) payload.tipoClave = tipoClave;
    if (!isEdit && claseCliente === "comercial" && clienteFinalId && !form.clientId) Object.assign(payload, { clienteFinalId });
    // «No es de un proyecto» viaja escrito: sin eso, la API la pone en el único proyecto abierto del cliente.
    if (!isEdit && sinProyectoExplicito && form.clientId && !payload.projectId) Object.assign(payload, { projectId: null });

    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setSaving(true);
    try {
      if (isEdit && activityId) {
        await updateActivity(token, activityId, payload);
        setSuccess(tone === "core" ? "Actividad actualizada" : "OT actualizada");
        onSuccess?.(activityId);
      } else if (desgloseActivo && desgloseDias.length > 0 && !isEdit) {
        const serie = (serieRef.current ??= { clave: `serie-${Date.now().toString(36)}`, creadas: new Map() });
        const serieClave = serie.clave;
        let lastId = 0;
        for (const dia of desgloseDias) {
          const yaHecha = serie.creadas.get(dia.dia);
          if (yaHecha) {
            lastId = yaHecha;
            continue;
          }
          const diaPayload = {
            ...payload,
            titulo: dia.titulo,
            indicaciones: [payload.indicaciones, dia.alcance].filter(Boolean).join("\n"),
            tiempoEstimadoMin: dia.tiempoEstimadoMin,
            fechaInicio: instanteIso(dia.fecha, form.hora) ?? undefined,
            fechaMaxima: instanteIso(dia.fecha, form.horaCompromiso, "18:00") ?? undefined,
            fechaEntregaEsperada: instanteIso(dia.fecha, form.horaCompromiso, "18:00") ?? undefined,
            periodoInicio: dia.fecha,
            periodoFin: dia.fecha,
            serieClave,
            serieDia: dia.dia,
            serieTotal: dia.total,
          };
          const created = selfAssign
            ? await createMyActivity(token, diaPayload)
            : await createActivity(token, diaPayload);
          lastId = Number(created?.id) || lastId;
          if (created?.id) serie.creadas.set(dia.dia, Number(created.id));
        }
        const idsSerie = [...serie.creadas.values()];
        serieRef.current = null;
        setSuccess(`Se crearon ${desgloseDias.length} actividades (día 1…${desgloseDias.length})`);
        ofrecerDeshacer(idsSerie, `Se crearon ${idsSerie.length} actividades`);
        onSuccess?.(lastId);
      } else {
        const yaCreada = creadaRef.current;
        const newId =
          yaCreada ??
          Number(
            (selfAssign ? await createMyActivity(token, payload) : await createActivity(token, payload))?.id,
          );
        if (!yaCreada && newId > 0) creadaRef.current = newId;
        // Al autoasignarse solo van los equipos; los puntos con fotos los define quien asigna.
        if (!puedeDefinirCampos && conEquipos && newId > 0) {
          try {
            await guardarEquiposDeActividad(token, newId, equipos);
          } catch (e) {
            setError(apiErrorMessage(e, "La actividad quedó creada, pero no se guardaron los equipos."));
          }
        }
        if (puedeDefinirCampos && camposFinales.length > 0 && newId > 0) {
          try {
            await guardarEquiposYCampos(newId);
          } catch (e) {
            setCamposPendiente({
              id: newId,
              error: apiErrorMessage(e, "No se pudo guardar qué hay que fotografiar"),
            });
            return;
          }
        }
        await terminarCreacion(newId);
      }
    } catch (e) {
      setError(
        tone === "core"
          ? apiErrorMessage(e, "No se pudo guardar la actividad. Intenta de nuevo.")
          : e instanceof Error
            ? e.message
            : "Error al guardar",
      );
    } finally {
      enviandoRef.current = false;
      setSaving(false);
    }
  };

  /**
   * El PUT de herramientas: `false` y deja el aviso cuando falla (la actividad ya existe).
   *
   * No solo hay que llamar a la API cuando hay renglones: marcar «Kit personal» sin tocar
   * el almacén también es una decisión que hay que guardar, o el checkbox se ve marcado
   * en el formulario pero nunca llega a la actividad (`debeGuardarChecklist`).
   */
  const guardarHerramientas = async (newId: number) => {
    if (!puedeDefinirCampos || !debeGuardarChecklist(herramientas, usaKit) || !(newId > 0)) return true;
    try {
      await definirRequisitos(
        token,
        newId,
        herramientas.map((f) => ({
          descripcion: f.descripcion.trim(),
          cantidad: f.cantidad,
          ...(f.toolId ? { toolId: f.toolId } : {}),
          ...(f.source ? { source: f.source } : {}),
        })),
        [
          ...(form.responsableId ? [Number(form.responsableId)] : []),
          ...((extraTeamIds ?? []).filter((id) => !form.responsableId || id !== Number(form.responsableId))),
        ],
        usaKit,
      );
      return true;
    } catch (e) {
      setHerramientasPendiente({
        id: newId,
        error: apiErrorMessage(e, "No se pudieron guardar las herramientas a llevar"),
      });
      return false;
    }
  };

  /** Lo que sigue a crear la actividad: ligar el ticket, avisar, limpiar y avisar al padre. */
  const terminarCreacion = async (newId: number, omitirHerramientas = false) => {
    if (!omitirHerramientas && !(await guardarHerramientas(newId))) return;
    if (pendingRequestId && newId > 0) {
      try {
        await assignTicketRequest(token, pendingRequestId, newId);
        setPendingRequestId(null);
      } catch {
        setError(tone === "core" ? "Actividad creada pero no se pudo vincular al ticket" : "OT creada pero no se pudo vincular al ticket de soporte");
        return;
      }
    }
    setSuccess(
      tone === "core"
        ? form.responsableId
          ? "Actividad asignada"
          : "Actividad creada"
        : form.responsableId
          ? "OT asignada"
          : "OT creada",
    );
    setForm({ ...EMPTY_ACTIVITY_FORM });
    setPeriodoAuto(true);
    setCampos([]);
    setEquipos([]);
    setCamposIntentado(false);
    setHerramientas([]);
    setHerramientasIntentado(false);
    setTareaOtroOpen(false);
    // El folio siguiente no puede tumbar un alta que ya se guardó.
    try {
      const next = await fetchNextAnNumber(token);
      setNextAn(typeof next?.next === "string" ? next.next : "");
    } catch {
      setNextAn("");
    }
    creadaRef.current = null;
    if (newId > 0) (cronometro ?? cronometroPropio).terminar(newId, coreKind ?? null);
    if (newId > 0) ofrecerDeshacer([newId], form.responsableId && !selfAssign ? "Actividad asignada" : "Actividad creada");
    if (newId > 0) onSuccess?.(newId);
  };

  /**
   * «Deshacer» de 5 s (Adam, 27-11-2026). El aviso a quien la recibe sale cuando pasa el plazo; si se
   * deshace, no le llega nada. La API vuelve a revisar el plazo y quién puede.
   */
  const ofrecerDeshacer = (ids: number[], mensaje: string) => {
    if (!token || ids.length === 0) return;
    const nombre = !selfAssign
      ? users.find((u) => String(u.id) === String(form.responsableId))?.nombre?.split(/\s+/).slice(0, 2).join(" ")
      : undefined;
    avisoDeshacer({
      mensaje: nombre ? `${mensaje} a ${nombre}` : mensaje,
      detalle: nombre ? "Le avisamos en unos segundos" : undefined,
      deshacer: () => deshacerAlta(token, "actividad", ids),
      alDeshacer: () => {
        setSuccess(null);
        onDeshecho?.(ids);
      },
    });
  };

  /** La actividad ya existe: solo se reintenta guardar los puntos (nunca se crea otra). */
  const reintentarCampos = async () => {
    if (!camposPendiente || !token) return;
    const { id } = camposPendiente;
    if (hayErrores(erroresCampos)) {
      setCamposIntentado(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await guardarEquiposYCampos(id);
    } catch (e) {
      setCamposPendiente({ id, error: apiErrorMessage(e, "No se pudo guardar qué hay que fotografiar") });
      setSaving(false);
      return;
    }
    setCamposPendiente(null);
    try {
      await terminarCreacion(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const seguirSinCampos = async () => {
    if (!camposPendiente) return;
    const { id } = camposPendiente;
    setCamposPendiente(null);
    setSaving(true);
    setError(null);
    try {
      await terminarCreacion(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  /** Igual que los campos, pero con el checklist: la actividad ya existe, solo se reintenta. */
  const reintentarHerramientas = async () => {
    if (!herramientasPendiente || !token) return;
    const { id } = herramientasPendiente;
    if (hayErroresRequisitos(erroresHerramientas)) {
      setHerramientasIntentado(true);
      return;
    }
    setHerramientasPendiente(null);
    setSaving(true);
    setError(null);
    try {
      await terminarCreacion(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const seguirSinHerramientas = async () => {
    if (!herramientasPendiente) return;
    const { id } = herramientasPendiente;
    setHerramientasPendiente(null);
    setSaving(true);
    setError(null);
    try {
      await terminarCreacion(id, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  if (!canAssign) {
    return (
      <EmptyState
        tone="warning"
        title="Sin permisos"
        description={tone === "core" ? "No puedes asignar actividades." : "No tienes permiso para crear o asignar OT."}
        action={
          <ButtonLink href={tone === "core" ? "/erp/pizarra" : "/ops/activities"} variant="secondary">
            ← Volver
          </ButtonLink>
        }
      />
    );
  }

  if (loading) {
    return (
      <div className={s.cargando} aria-busy="true">
        <p className={s.cargandoT}>{tone === "core" ? "Cargando…" : "Cargando OT…"}</p>
        <SkeletonRows rows={6} label="Preparando formulario." />
      </div>
    );
  }

  const isCore = tone === "core";
  const reintentoPendiente = Boolean(camposPendiente || herramientasPendiente);

  /* Lo que falta, con las mismas reglas que `handleSubmit` (las enseña; no las sustituye). */
  // El arranque que pone el tipo («Levantamiento: ») no dice qué hay que hacer.
  const tituloOk = Boolean(form.titulo.trim()) && form.titulo.trim() !== (tituloInicial ?? "").trim();
  const responsableOk = Boolean(form.responsableId);
  const tipoTareaOk =
    !isTareaCore ||
    (Boolean(tareaTipo) && (tareaTipo !== "otro" || (!errorNombreOtro && !coincidenciaOtro)));
  const proyectoOk = form.projectMode !== "with_project" || Boolean(form.projectId);
  const pideClienteServicio = (claseCliente === "servicio" || claseCliente === "comercial") && form.projectMode !== "with_project";
  // administrativa: cliente opcional (se ofrece picker pero no bloquea el alta)
  const clienteElegido = Boolean(form.clientId) || (claseCliente === "comercial" && clienteFinalId !== null);
  const clienteServicioOk = !pideClienteServicio || clienteElegido;
  const agendaOk = !requireSchedule || (Boolean(form.fecha) && horaCompleta(form.hora));
  const periodoMal = Boolean(form.periodoFin && form.fecha && form.periodoFin < form.fecha);
  const periodoOk = !form.periodoFin || (Boolean(form.fecha) && !periodoMal);
  const conCampos = puedeDefinirCampos && campos.length > 0;
  const conHerramientas = puedeDefinirCampos && herramientas.length > 0;
  const camposOk = !conCampos || !hayErrores(erroresCampos);
  const herramientasOk = !conHerramientas || !hayErroresRequisitos(erroresHerramientas);

  const pendientes: PendingItem[] = [
    { id: "titulo", label: isCore ? "Qué hay que hacer" : "Título", done: tituloOk, error: intentado && !tituloOk, fieldId: "oaf-titulo" },
  ];
  if (pideSistema && sistemaDePagina === undefined && errorSistema) {
    pendientes.push({ id: "sistema", label: "Sistema", done: false, error: true, fieldId: "oaf-sistema" });
  }
  if (isTareaCore) {
    pendientes.push({ id: "tipo", label: "Tipo de tarea", done: tipoTareaOk, error: intentado && !tipoTareaOk, fieldId: "oaf-tipo-tarea" });
  }
  if (form.projectMode === "with_project") {
    pendientes.push({ id: "proyecto", label: "Proyecto", done: proyectoOk, error: intentado && !proyectoOk, fieldId: "oaf-proyecto" });
  }
  if (pideClienteServicio) {
    pendientes.push({ id: "cliente", label: claseCliente === "comercial" ? "Cliente" : "Cliente de servicio", done: clienteServicioOk, error: intentado && !clienteServicioOk, fieldId: "oaf-donde" });
  }
  if (!hideResponsableSelect || !responsableOk) {
    pendientes.push({
      id: "responsable",
      label: "Responsable",
      done: responsableOk,
      error: intentado && !responsableOk,
      fieldId: hideResponsableSelect ? undefined : "oaf-responsable",
    });
  }
  if (requireSchedule) {
    pendientes.push({ id: "agenda", label: "Día y hora", done: agendaOk, error: intentado && !agendaOk, fieldId: "oaf-dia" });
  }
  if (form.periodoFin) {
    pendientes.push({ id: "periodo", label: "Periodo válido", done: periodoOk, error: periodoMal || (intentado && !periodoOk), fieldId: "oaf-al" });
  }
  if (conCampos) {
    pendientes.push({ id: "campos", label: "Qué hay que fotografiar", done: camposOk, error: camposIntentado && !camposOk, fieldId: "oaf-campos" });
  }
  if (conHerramientas) {
    pendientes.push({
      id: "herramientas",
      label: "Herramientas a llevar",
      done: herramientasOk,
      error: herramientasIntentado && !herramientasOk,
      fieldId: "oaf-herramientas",
    });
  }

  const clavePendientes = JSON.stringify(pendientes.map((p) => [p.id, p.label, p.done, Boolean(p.error)]));
  const pendientesRef = useRef(pendientes);
  pendientesRef.current = pendientes;
  useEffect(() => {
    onPendientes?.(pendientesRef.current);
    // Solo cuando cambia lo que se ve de la lista, no en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clavePendientes, onPendientes]);

  // F5 (auditoría 19-12): un trabajo de campo sin proyecto dice a qué sucursal va; antes solo con solicitud del cliente.
  const pideSucursal =
    Boolean(pendingRequestId) || (lugarTipo === "campo" && form.projectMode !== "with_project" && !tipoClave?.endsWith(".traslado"));
  const hayDonde = form.projectMode === "with_project" || needsClientPicker || pideSucursal;
  const nombreClienteElegido = useMemo(() => {
    if (!form.clientId) return clienteFinalId ? (clientesComerciales.find((c) => c.id === clienteFinalId)?.name ?? "") : "";
    const todos = [...clientesCorporativos, ...clientesComerciales, ...clientesProyecto];
    return todos.find((c) => String(c.serviceClientId) === form.clientId)?.name ?? "";
  }, [form.clientId, clienteFinalId, clientesCorporativos, clientesComerciales, clientesProyecto]);
  const opcionesCotizacion = useMemo(() => {
    if (!cotizacionesLigables?.length) return [];
    const norm = (t?: string | null) => (t ?? "").toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const cliente = norm(nombreClienteElegido);
    const delCliente = cliente
      ? cotizacionesLigables.filter((c) => norm(c.clienteEmpresa).includes(cliente) || norm(c.clienteNombre).includes(cliente))
      : [];
    const lista = delCliente.length ? delCliente : cotizacionesLigables.slice(0, 40);
    const elegida = cotizacionesLigables.find((c) => String(c.id) === form.cotizacionId);
    return elegida && !lista.includes(elegida) ? [elegida, ...lista] : lista;
  }, [cotizacionesLigables, nombreClienteElegido, form.cotizacionId]);

  useEffect(() => {
    if (!token || !hayDonde || cotizacionesLigables !== null) return;
    let vivo = true;
    listarCotizaciones(token)
      .then((filas) => vivo && setCotizacionesLigables(Array.isArray(filas) ? filas : []))
      .catch(() => vivo && setCotizacionesLigables([]));
    return () => {
      vivo = false;
    };
  }, [token, hayDonde, cotizacionesLigables]);
  const textoSinProyecto =
    tone === "core"
      ? needsClientPicker
        ? "Elige el cliente."
        : "Trabajo del día sin proyecto."
      : "Sin proyecto: trabajo interno o ad-hoc. No se pide proyecto operativo.";
  let paso = 0;
  const siguiente = () => ++paso;

  const guardar = () => {
    setIntentado(true);
    void handleSubmit();
  };

  const titulo = isEdit
    ? isCore
      ? "Editar actividad"
      : `Editar OT #${activityId}`
    : isCore
      ? "Datos de la actividad"
      : "Nueva orden de trabajo";
  const subtitulo = isCore
    ? form.projectMode === "with_project"
      ? "Elige proyecto, prioridad y agenda. El cliente sale del proyecto."
      : "Qué hay que hacer, qué tan urgente es y para cuándo."
    : form.projectMode === "with_project"
      ? "OT con proyecto operativo: el cliente sale del proyecto."
      : "OT sin proyecto: trabajo interno o ad-hoc; no pide proyecto.";

  // Complejidad (solo Core): en tarea, después de elegir su tipo; en las demás, siempre.
  const kindActual = form.coreKind || coreKind || "";
  const tipoParaComplejidad =
    kindActual === "tarea"
      ? tareaTipo === "otro"
        ? errorNombreOtro || coincidenciaOtro
          ? null
          : "Otro"
        : tareaTipo
          ? form.ticketTypeCustom
          : null
      : kindActual === "servicio"
        ? form.ticketType
        : null;
  // En la autoasignación no se eligen: tiempo, complejidad y entrega salen del título (`TiempoFijoCampo`).
  const complejidadVisible =
    isCore && !selfAssign && Boolean(kindActual) && (kindActual !== "tarea" || Boolean(tipoParaComplejidad));
  const tiempoFijo = isCore && selfAssign && Boolean(kindActual);

  /** El estándar fija el tiempo mientras nadie lo cambie con motivo. */
  const estandarManda =
    complejidadVisible && form.estandar?.tiempoEstandarMin != null && !form.estandar.estandarCambiadoMotivo;

  const duracion = (cual: "tiempoEstimadoMin" | "tiempoMaximoMin") => ({
    horas: splitMinutes(Number(form[cual]) || 0).horas,
    minutos: splitMinutes(Number(form[cual]) || 0).minutos,
    onChange: ({ horas, minutos }: { horas: number; minutos: number }) =>
      setForm({ ...form, [cual]: String(joinMinutes(horas, minutos) || "") }),
  });

  return (
    <div className={[s.wrap, isCore ? coreCss.core : ""].filter(Boolean).join(" ")}>
      <FormPage
        title={titulo}
        head={
          <header className={s.cabeza}>
            <div>
              <h2 className={s.cabezaT}>{titulo}</h2>
              <p className={s.cabezaD}>
                {subtitulo} Los campos con <b className={s.req}>*</b> son obligatorios.
              </p>
            </div>
            {!isEdit && !isCore ? (
              <Badge tone="outline">AN sugerido: {nextAn || (nextAnLoaded ? "No disponible" : "Calculando…")}</Badge>
            ) : null}
          </header>
        }
        pending={onPendientes ? undefined : pendientes}
        pendingTitle={isEdit ? "Antes de guardar" : "Antes de crear"}
        footer={
          <FormFooter
            start={
              preguntaPm ? (
                <span role="alert" className={s.statusError}>
                  ¿Quisiste decir{" "}
                  {[
                    preguntaPm.inicio ? hora12Texto(preguntaPm.inicio) : null,
                    preguntaPm.compromiso ? `entrega ${hora12Texto(preguntaPm.compromiso)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" y ")}
                  ?{" "}
                  <Button
                    size="sm"
                    onClick={() => {
                      setForm((f) => ({
                        ...f,
                        hora: preguntaPm.inicio ?? f.hora,
                        horaCompromiso: preguntaPm.compromiso ?? f.horaCompromiso,
                      }));
                      setPreguntaPm(null);
                      setSuccess("Hora corregida a la tarde. Revisa y guarda.");
                    }}
                  >
                    Sí, corregir
                  </Button>{" "}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      madrugadaConfirmadaRef.current = true;
                      setPreguntaPm(null);
                      void handleSubmit();
                    }}
                  >
                    No, es de madrugada
                  </Button>
                </span>
              ) : error ? (
                <span role="alert" className={s.statusError}>
                  {error}
                </span>
              ) : success ? (
                <span role="status" className={s.statusOk}>
                  {success}
                </span>
              ) : null
            }
          >
            {onCancel && !reintentoPendiente ? (
              <Button variant="tertiary" size={isCore ? "lg" : "md"} onClick={onCancel}>
                Cancelar
              </Button>
            ) : null}
            {!reintentoPendiente ? (
              <Button variant="primary" size={isCore ? "lg" : "md"} onClick={guardar} loading={saving}>
                {saving ? "Guardando…" : selfAssign && !isEdit ? "Crear mi actividad" : activitySubmitLabel(form, isEdit, tone)}
              </Button>
            ) : null}
          </FormFooter>
        }
      >
        <Modal
          open={showOtroModal}
          onClose={() => setShowOtroModal(false)}
          title="Tipo personalizado"
          size="sm"
          footer={
            <>
              <Button variant="tertiary" onClick={() => setShowOtroModal(false)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={!otroInput.trim()}
                onClick={() => {
                  setForm({ ...form, ticketTypeCustom: otroInput.trim() });
                  setShowOtroModal(false);
                }}
              >
                Confirmar
              </Button>
            </>
          }
        >
          <Field label="Tipo">
            <Input
              autoFocus
              placeholder="Ej: Auditoría de red…"
              value={otroInput}
              onChange={(e) => setOtroInput(e.target.value)}
            />
          </Field>
        </Modal>

        {/* 1 · Qué se va a hacer */}
        <FormSection
          step={siguiente()}
          done={tituloOk && tipoTareaOk}
          title="¿Qué se va a hacer?"
          description={hayDonde ? "El tipo y el título son lo primero que ve quien la ejecuta." : textoSinProyecto}
        >
          <div className={s.cuerpo}>
            {!(hideProjectModePicker || forcedProjectMode) && (
              <div className={s.opciones} role="group" aria-label="Con o sin proyecto">
                {(
                  [
                    {
                      mode: "with_project" as ActivityProjectMode,
                      title: "Proyecto",
                      help: "Actividad ligada a un proyecto; el cliente sale del proyecto.",
                    },
                    {
                      mode: "without_project" as ActivityProjectMode,
                      title: "Tarea",
                      help: "Tarea del día sin proyecto ni cliente de servicio.",
                    },
                  ] as const
                ).map((opt) => {
                  const selected = form.projectMode === opt.mode;
                  return (
                    <Button
                      key={opt.mode}
                      className={s.opcion}
                      aria-pressed={selected}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          projectMode: opt.mode,
                          projectId: opt.mode === "without_project" ? "" : prev.projectId,
                          clientId: opt.mode === "without_project" ? "" : prev.clientId,
                        }))
                      }
                    >
                      <span className={s.opcionT}>{opt.title}</span>
                      <span className={s.opcionD}>{opt.help}</span>
                    </Button>
                  );
                })}
              </div>
            )}

            {isTareaCore && !tipoClave ? (
              <div className={s.grupo}>
                <span className={s.etiqueta}>
                  Tipo de tarea <b className={s.req}>*</b>
                </span>
                {/* Catálogo por familia + «Otro…» con nombre libre (18-11): se guarda como «Otro: …». */}
                {FAMILIAS_TAREA.map((familia, fi) => (
                  <div key={familia.id} className={s.familiaTipos}>
                    <span className={s.familiaEtiqueta}>{familia.label}</span>
                    <div className={s.chips} role="group" aria-label={`Tipo de tarea · ${familia.label}`}>
                      {TAREA_TIPOS.filter((t) => t.familia === familia.id).map((t, i) => {
                        const on = tareaTipo === t.id;
                        return (
                          <Button
                            key={t.id}
                            id={fi === 0 && i === 0 ? "oaf-tipo-tarea" : undefined}
                            size="sm"
                            className={s.chip}
                            aria-pressed={on}
                            iconStart={<ActivityKindIcon kind={t.icon} size={18} />}
                            onClick={() => {
                              setTareaOtroOpen(false);
                              setForm((prev) => ({ ...prev, ticketType: "OTRO", ticketTypeCustom: t.label, workType: "ISSUE" }));
                            }}
                          >
                            {t.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <div className={s.chips} role="group" aria-label="Tipo de tarea · Otro">
                  <Button
                    size="sm"
                    className={s.chip}
                    aria-pressed={tareaTipo === "otro"}
                    onClick={() => {
                      setTareaOtroOpen(true);
                      setForm((prev) => ({
                        ...prev,
                        ticketType: "OTRO",
                        ticketTypeCustom: esOtroLibre(prev.ticketTypeCustom)
                          ? prev.ticketTypeCustom
                          : "",
                        workType: "ISSUE",
                      }));
                    }}
                  >
                    {TAREA_OTRO_CHIP}
                  </Button>
                </div>
                {intentado && isTareaCore && !tareaTipo ? (
                  <span className={s.errorCampo} role="alert">
                    Elige el tipo de tarea
                  </span>
                ) : null}
                {tareaTipo === "otro" ? (
                  <Field
                    label="¿Qué tarea es?"
                    hint="Se guarda como Otro y el nombre queda en la ficha."
                    required
                    error={
                      intentado && errorNombreOtro
                        ? errorNombreOtro
                        : intentado && coincidenciaOtro
                          ? `Ya existe "${coincidenciaOtro.label}": elígela de la lista`
                          : null
                    }
                  >
                    <Input
                      autoFocus
                      aria-label="¿Qué tarea es?"
                      maxLength={TAREA_OTRO_NOMBRE_MAX}
                      placeholder="Ej. Pintar rack"
                      value={nombreOtro}
                      onChange={(e) => {
                        const v = e.target.value;
                        setTareaOtroOpen(true);
                        setForm((prev) => ({
                          ...prev,
                          ticketType: "OTRO",
                          ticketTypeCustom: v.trim() ? ticketTypeCustomDeOtro(v) : "",
                          workType: "ISSUE",
                        }));
                      }}
                    />
                  </Field>
                ) : null}
                {tareaTipo === "otro" && coincidenciaOtro ? (
                  <div className={s.errorCampo} role="status">
                    Ya existe &quot;{coincidenciaOtro.label}&quot;: elígela de la lista.{" "}
                    <Button
                      size="sm"
                      variant="tertiary"
                      onClick={() => {
                        setTareaOtroOpen(false);
                        setForm((prev) => ({
                          ...prev,
                          ticketType: "OTRO",
                          ticketTypeCustom: coincidenciaOtro.label,
                          workType: "ISSUE",
                        }));
                      }}
                    >
                      Usar {coincidenciaOtro.label}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <FieldGrid>
              {!isEdit && !isCore ? (
                <Field label="AN">
                  <Input placeholder="AN (automático)" value={nextAn || (nextAnLoaded ? "No disponible" : "Calculando…")} disabled />
                </Field>
              ) : null}
              <Field
                label={isCore ? "Título" : "Título de la OT"}
                required
                fullWidth={isCore || isEdit}
                hint="Lo que verá quien la ejecute en su lista."
                error={intentado && !tituloOk ? "Escribe qué hay que hacer." : null}
              >
                <Input
                  id="oaf-titulo"
                  placeholder={isCore ? "Ej. Revisar cámaras de la entrada principal" : "Título de la OT"}
                  value={form.titulo}
                  onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                  valid={intentado && tituloOk}
                />
              </Field>
              {pideSistema && sistemaDePagina === undefined ? (
                <SistemaCampo id="oaf-sistema" value={sistemaPropio} onChange={setSistemaPropio} sistemas={sistemas} intentado={intentado} />
              ) : null}
              {!isEdit && form.projectMode !== "with_project" && token && (!tipoClave || tipoClave === "proyectos.traslado") ? (
                <TrasladoDestino
                  token={token}
                  titulo={form.titulo}
                  indicaciones={form.indicaciones}
                  proyectos={activeProjects}
                  clientesServicio={clientesServicioDeTraslado}
                  value={trasladoProyectoId}
                  onChange={setTrasladoProyectoId}
                />
              ) : null}
              {!(tone === "core" && forcedTicketType) && (
                <Field label="Tipo">
                  <Select
                    value={form.ticketType}
                    onChange={(e) => {
                      const t = e.target.value;
                      if (t === "OTRO") {
                        setForm({ ...form, ticketType: "OTRO", workType: "ISSUE" });
                        setOtroInput(form.ticketTypeCustom || "");
                        setShowOtroModal(true);
                      } else {
                        setForm({
                          ...form,
                          ticketType: t,
                          ticketTypeCustom: "",
                          workType: t === "INVENTARIO" ? "PREVENTIVE_INVENTORY" : "ISSUE",
                        });
                      }
                    }}
                  >
                    <option value="PREVENTIVO">Tipo: Preventivo</option>
                    <option value="CORRECTIVO">Tipo: Correctivo</option>
                    <option value="EMERGENCIA">Tipo: Emergencia</option>
                    <option value="INSTALACION">Tipo: Instalación</option>
                    <option value="INVENTARIO">Tipo: Inventario</option>
                    <option value="OTRO">Tipo: Otro</option>
                  </Select>
                </Field>
              )}
              <Field
                label={isCore && !isEdit ? "Descripción" : isCore && !selfAssign ? "Indicaciones para todos" : selfAssign ? "Notas" : "Indicaciones"}
                optional={!(isCore && !isEdit)}
                fullWidth
                error={isCore && !isEdit && intentado && descripcionCorta(form.indicaciones) ? "Describe qué, dónde y cuánto (piezas, horas o entregable)." : undefined}
              >
                {isCore ? (
                  <Textarea
                    rows={3}
                    placeholder={
                      !isEdit
                        ? "Qué se va a hacer, dónde y cuánto. Ej.: «Curso de Hikvision de 5 horas para 6 técnicos en la oficina de Puebla»."
                        : selfAssign
                          ? "Lo que no quieres olvidar: acceso, material, contacto…"
                          : "Qué deben saber todos los que la hagan: acceso, material, contacto…"
                    }
                    value={form.indicaciones}
                    onChange={(e) => setForm({ ...form, indicaciones: e.target.value })}
                  />
                ) : (
                  <Input
                    placeholder="Indicaciones para el responsable"
                    value={form.indicaciones}
                    onChange={(e) => setForm({ ...form, indicaciones: e.target.value })}
                  />
                )}
              </Field>
            </FieldGrid>
            {complejidadVisible ? (
              <ComplejidadCampo
                token={token}
                coreKind={kindActual}
                tipo={tipoParaComplejidad}
                tipoClave={tipoClave ?? null}
                tipoLabel={etiquetaTipoTrabajo(kindActual, tipoParaComplejidad)}
                titulo={form.titulo}
                indicaciones={form.indicaciones}
                value={form.complejidad}
                pedirSugerencia={!(isEdit && form.complejidad)}
                tiempoActualMin={Number(form.tiempoEstimadoMin) || 0}
                onChange={({ complejidad, sugerida }) =>
                  setForm((prev) => ({
                    ...prev,
                    ...(complejidad ? { complejidad } : {}),
                    ...(sugerida ? { complejidadSugerida: sugerida } : {}),
                  }))
                }
                onUsarTiempo={(minutos) => {
                  // Tope de 12 h por actividad, como la rueda.
                  const m = Math.min(720, minutos);
                  setForm((prev) => ({ ...prev, tiempoEstimadoMin: String(m) }));
                  onTiempoTipico?.(m);
                }}
                onSugerencia={setSugerenciaIA}
                estandarActivo={estandarManda}
              />
            ) : null}
            {complejidadVisible ? (
              <TiempoEstandarCampo
                token={token}
                coreKind={kindActual}
                ticketType={kindActual === "servicio" ? form.ticketType : null}
                tipoTarea={kindActual === "tarea" ? tipoParaComplejidad : null}
                complejidad={form.complejidad}
                sugerencia={sugerenciaIA}
                salida={instanteIso(form.fecha, form.hora)}
                value={form.estandar}
                onChange={(estandar, minutos) => {
                  setForm((prev) => ({
                    ...prev,
                    estandar,
                    ...(minutos != null ? { tiempoEstimadoMin: String(minutos) } : {}),
                  }));
                  onEstandarRef.current?.(minutos);
                }}
              />
            ) : null}
          </div>
        </FormSection>

        {/* 2 · Dónde y para quién */}
        {hayDonde ? (
          <FormSection
            id="oaf-donde"
            step={siguiente()}
            done={proyectoOk && clienteServicioOk && (form.projectMode === "with_project" || !needsClientPicker || clienteElegido)}
            title="¿Dónde y para quién?"
            description={form.projectMode === "with_project" ? "El cliente sale del proyecto." : textoSinProyecto}
          >
            <div className={s.cuerpo}>
              {proyectosDelCliente.length ? <Field label="¿De qué proyecto es?">
                <Select aria-label="¿De qué proyecto es?" value={form.projectId || (sinProyectoExplicito ? "ninguno" : "")} onChange={(e) => { const ninguno = e.target.value === "ninguno"; setSinProyectoExplicito(ninguno); setForm((prev) => ({ ...prev, projectId: ninguno ? "" : e.target.value, projectMode: ninguno ? "without_project" : "with_project", projectMilestoneId: "" })); }}>
                  <option value="">Elige el proyecto</option>
                  {proyectosDelCliente.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                  {tipoClave?.startsWith("servicios.") || ["CORRECTIVO", "PREVENTIVO", "EMERGENCIA"].includes(form.ticketType) ? <option value="ninguno">No es de un proyecto</option> : null}
                </Select>
              </Field> : null}
              {ventanaProyecto && ((form.fecha && ventanaProyecto.inicio && form.fecha < ventanaProyecto.inicio) || ((form.periodoFin || form.fecha) && ventanaProyecto.fin && (form.periodoFin || form.fecha) > ventanaProyecto.fin)) ? <Alert tone="warning">La actividad queda fuera de las fechas planeadas del proyecto. Puedes continuar.</Alert> : null}
              {form.projectMode === "with_project" ? (
                <>
                  <FieldGrid>
                    <Field label="¿De qué proyecto es?" required error={intentado && !proyectoOk ? "Selecciona un proyecto" : null}>
                      <Select
                        id="oaf-proyecto"
                        value={form.projectId}
                        onChange={(e) => {
                          const projectId = e.target.value;
                          const project = activeProjects.find((p) => String(p.id) === projectId);
                          setForm({
                            ...form,
                            projectId,
                            clientId: project ? String(project.client.id) : "",
                            // La etapa es de otro proyecto: se vuelve a proponer con el nuevo.
                            projectMilestoneId: "",
                          });
                        }}
                      >
                        <option value="">Seleccionar proyecto…</option>
                        {(() => {
                          // El cliente sale del proyecto: filtrar por él dejaba ver solo los del proyecto ya elegido y
                          // no se podía cambiar a otro (Adam, 18-12-2026: «no me deja seleccionar Bodega Cuautitlán»).
                          // Con cliente y sin proyecto, los de ese cliente van primero; los demás siguen a la mano.
                          const { delCliente, otros } = proyectosPorCliente(
                            activeProjects,
                            form.clientId && !form.projectId ? Number(form.clientId) : null,
                          );
                          const opcion = (project: (typeof activeProjects)[number]) => (
                            <option key={project.id} value={project.id}>{etiquetaProyecto(project)}</option>
                          );
                          if (!otros.length) return delCliente.map(opcion);
                          if (!delCliente.length) return otros.map(opcion);
                          return (
                            <>
                              <optgroup label="De este cliente">{delCliente.map(opcion)}</optgroup>
                              <optgroup label="De otros clientes">{otros.map(opcion)}</optgroup>
                            </>
                          );
                        })()}
                      </Select>
                    </Field>
                    <Field label="Cliente">
                      <Input
                        placeholder="Cliente (automático)"
                        value={activeProjects.find((p) => String(p.id) === form.projectId)?.client.name ?? ""}
                        disabled
                      />
                    </Field>
                  </FieldGrid>
                  {sinPadron || permisosCliente.puedeCrearProyecto === false ? <p className={s.nota}>¿No está el proyecto? Pídele a tu encargado que lo dé de alta.</p> : <div className={s.grupo}>
                    <Button variant="link" className={s.linkInicio} onClick={() => setAltaProyectoAbierta((v) => !v)}>
                      {altaProyectoAbierta ? "Cerrar alta de proyecto" : "¿No está el proyecto? Créalo aquí"}
                    </Button>
                    {altaProyectoAbierta ? (
                      <div className={s.alta}>
                        <Field label="Nombre del proyecto" required>
                          <Input
                            value={nombreProyecto}
                            maxLength={200}
                            placeholder="Ej. Cámaras sucursal norte"
                            onChange={(e) => setNombreProyecto(e.target.value)}
                          />
                        </Field>
                        <div className={s.grupo}>
                          <span className={s.etiqueta}>
                            Cliente <b className={s.req}>*</b>
                          </span>
                          <ClienteTipoPicker
                            token={token}
                            tipo="PROYECTO"
                            salesClientId={salesProyectoId}
                            editable={!creandoProyecto}
                            puedeCrear
                            puedeEditar={puedeClienteProyecto}
                            altaSoloNombre={!puedeClienteProyecto}
                            clientes={clientesProyecto}
                            onCreado={(creado) => {
                              setClientesProyecto((prev) =>
                                [...prev.filter((c) => c.id !== creado.id), creado].sort((a, b) =>
                                  a.name.localeCompare(b.name, "es"),
                                ),
                              );
                              setSalesProyectoId(creado.id);
                            }}
                            onSelect={(c) => setSalesProyectoId(c.id)}
                          />
                        </div>
                        <div className={s.altaPie}>
                          <Button
                            variant="tonal"
                            disabled={nombreProyecto.trim().length < 3 || !salesProyectoId}
                            loading={creandoProyecto}
                            onClick={() => void crearProyectoRapido()}
                          >
                            {creandoProyecto ? "Creando…" : "Crear y usar este proyecto"}
                          </Button>
                          <p className={s.nota}>Fechas, alcance y equipo se completan después en Proyectos.</p>
                        </div>
                      </div>
                    ) : null}
                  </div>}
                </>
              ) : needsClientPicker && claseCliente === "servicio" ? (
                <div className={s.grupo}>
                  <span className={s.etiqueta}>
                    Cliente de servicio <b className={s.req}>*</b>
                  </span>
                  <ClienteTipoPicker
                    token={token}
                    tipo="CORPORATIVO"
                    salesClientId={salesServicioId}
                    editable
                    puedeCrear={!sinPadron}
                    puedeEditar={permisosCliente.puedeEditar}
                    clientes={clientesCorporativos}
                    onCreado={(creado) => {
                      setClientesCorporativos((prev) =>
                        [...prev.filter((c) => c.id !== creado.id), creado].sort((a, b) => a.name.localeCompare(b.name, "es")),
                      );
                      void usarClienteEnActividad(creado);
                    }}
                    onSelect={usarClienteEnActividad}
                  />
                  {intentado && !clienteServicioOk ? (
                    <span className={s.errorCampo} role="alert">
                      Elige o crea el cliente de servicio
                    </span>
                  ) : null}
                </div>
              ) : needsClientPicker ? (
                <div className={s.grupo}>
                  <span className={s.etiqueta}>
                    Cliente <b className={s.req}>*</b>
                  </span>
                  <ClienteTipoPicker
                    token={token}
                    tipo="COMERCIAL"
                    seccion={claseCliente === "comercial" ? "COMERCIAL" : null}
                    salesClientId={salesServicioId}
                    editable
                    puedeCrear={Boolean(permisosCliente.puedeAltaRapida)}
                    puedeEditar={permisosCliente.puedeEditar}
                    clientes={clientesComerciales}
                    onCreado={(creado) => {
                      setClientesComerciales((prev) =>
                        [...prev.filter((c) => c.id !== creado.id), creado].sort((a, b) => a.name.localeCompare(b.name, "es")),
                      );
                      void usarClienteEnActividad(creado);
                    }}
                    onSelect={usarClienteEnActividad}
                  />
                  {intentado && !clienteServicioOk ? (
                    <span className={s.errorCampo} role="alert">
                      Elige o crea el cliente
                    </span>
                  ) : null}
                </div>
              ) : null}

              {opcionesCotizacion.length ? (
                <Field label="Cotización (opcional)" hint="Liga el trabajo a lo que se le vendió al cliente.">
                  <Select
                    aria-label="Cotización que respalda el trabajo"
                    value={form.cotizacionId}
                    onChange={(e) => setForm((prev) => ({ ...prev, cotizacionId: e.target.value }))}
                  >
                    <option value="">Sin cotización</option>
                    {opcionesCotizacion.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.folio} · {c.clienteEmpresa || c.clienteNombre || "Sin cliente"} · {c.estadoEtiqueta}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}

              {pideSucursal ? (
                <div className={s.sucursal}>
                  <Field label="Sucursal">
                    <Input placeholder="Ej. Centro" value={form.branchName} onChange={(e) => setForm({ ...form, branchName: e.target.value })} />
                  </Field>
                  <Field label="Número">
                    <Input placeholder="Ej. 014" value={form.branchNumber} onChange={(e) => setForm({ ...form, branchNumber: e.target.value })} />
                  </Field>
                  <Field label="Ciudad">
                    <Input placeholder="Ej. Puebla" value={form.branchCity} onChange={(e) => setForm({ ...form, branchCity: e.target.value })} />
                  </Field>
                  <Field label="Estado">
                    <Input placeholder="Ej. Puebla" value={form.branchState} onChange={(e) => setForm({ ...form, branchState: e.target.value })} />
                  </Field>
                  <Field label="Dirección" fullWidth>
                    <Input placeholder="Calle, número y colonia" value={form.branchAddress} onChange={(e) => setForm({ ...form, branchAddress: e.target.value })} />
                  </Field>
                </div>
              ) : null}
            </div>
          </FormSection>
        ) : null}

        {/* 3 · Quién y cuándo */}
        <FormSection
          step={siguiente()}
          done={responsableOk && agendaOk && periodoOk}
          title="¿Quién y cuándo?"
          description="Prioridad, agenda y cuánto tiempo toma."
        >
          <div className={s.cuerpo}>
            <FieldGrid>
              {!hideResponsableSelect && (
                <Field label="Responsable" required error={intentado && !responsableOk ? "Elige al responsable." : null}>
                  <Select
                    id="oaf-responsable"
                    value={form.responsableId}
                    onChange={(e) => setForm({ ...form, responsableId: e.target.value })}
                  >
                    <option value="">Responsable</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nombre}{u.email ? ` · ${u.email}` : ""}{u.role?.nombre ? ` (${u.role.nombre})` : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <div className={s.prioridad}>
                <PrioritySemaforo
                  value={form.prioridad || "MEDIA"}
                  onChange={(prioridad) => setForm({ ...form, prioridad })}
                />
              </div>
            </FieldGrid>
            <FieldGrid columns={3}>
              <Field
                label={form.periodoFin ? "Del" : requireSchedule || tone === "core" ? "Día" : "Fecha"}
                required={requireSchedule}
                error={intentado && requireSchedule && !form.fecha ? "Indica el día" : null}
              >
                <DateInput
                  id="oaf-dia"
                  value={form.fecha}
                  onChange={(e) => {
                    setPeriodoAuto(false);
                    setForm({ ...form, fecha: e.target.value });
                  }}
                  required={requireSchedule}
                />
              </Field>
              {/* Al crear sobra: una actividad es de un día y «varios días» está abajo. Queda para las que ya traen periodo. */}
              {isEdit || !isCore || form.periodoFin ? (
                <Field label="Al" optional>
                  <DateInput
                    id="oaf-al"
                    value={form.periodoFin && form.fecha && form.periodoFin !== form.fecha ? form.fecha : form.periodoFin}
                    min={form.fecha || undefined}
                    max={form.fecha || undefined}
                    invalid={periodoMal || Boolean(form.periodoFin && form.fecha && form.periodoFin > form.fecha)}
                    onChange={(e) => {
                      setPeriodoAuto(false);
                      const fin = e.target.value;
                      // Ya no se permite periodo multi-día: si eligen otro día, se abre el desglose.
                      if (form.fecha && fin && fin > form.fecha) {
                        setDesgloseActivo(true);
                        setDesgloseDias(
                          desglosarPorDias({
                            trabajo: form.titulo || "Actividad",
                            desde: form.fecha,
                            diasLaborables: Math.max(2, Math.ceil((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${form.fecha}T00:00:00Z`)) / 86_400_000) + 1),
                            tiempoTotalMin: form.tiempoEstimadoMin ? Number(form.tiempoEstimadoMin) : null,
                          }),
                        );
                        setForm({ ...form, periodoFin: "" });
                        return;
                      }
                      setForm({ ...form, periodoFin: fin });
                    }}
                    aria-describedby={`${periodoId}-resumen`}
                  />
                </Field>
              ) : null}
              {(requireSchedule || tone === "core") && (
                <Field
                  label="Hora"
                  required={requireSchedule}
                  error={intentado && form.hora && !horaCompleta(form.hora) ? HORA_INCOMPLETA : intentado && requireSchedule && !form.hora ? "Indica la hora" : null}
                >
                  <HoraInput24
                    id="oaf-hora"
                    value={form.hora}
                    porOmision={horaDeEntrada(users.find((u) => String(u.id) === form.responsableId)?.horaEntrada)}
                    onChange={(hora) => {
                      horaElegidaRef.current = true;
                      madrugadaConfirmadaRef.current = false;
                      setPreguntaPm(null);
                      setForm((f) => ({ ...f, hora }));
                    }}
                    required={requireSchedule}
                  />
                </Field>
              )}
            </FieldGrid>
            {tone === "core" && !form.periodoFin && !tiempoFijo ? (
              <div className={s.compromiso}>
                <Field
                  label="Entregar a más tardar"
                  optional
                  hint="Sin hora, el límite es el fin del día. Con hora, la entrega cuenta a tiempo solo si llega antes."
                  error={
                    form.horaCompromiso && !compromisoValido(form.hora, form.horaCompromiso)
                      ? "Tiene que ser después de la hora de inicio."
                      : null
                  }
                >
                  <HoraInput24
                    id="oaf-compromiso"
                    value={form.horaCompromiso}
                    onChange={(horaCompromiso) => {
                      madrugadaConfirmadaRef.current = false;
                      setPreguntaPm(null);
                      setForm((f) => ({ ...f, horaCompromiso }));
                    }}
                  />
                </Field>
              </div>
            ) : null}
            {etapas && etapas.length > 0 ? (
              <Field label="Etapa del proyecto">
                <Select value={form.projectMilestoneId} onChange={(e) => elegirEtapa(e.target.value)}>
                  <option value="">
                    Todo el proyecto
                    {ventanaProyecto?.inicio && ventanaProyecto?.fin
                      ? ` · ${fechaCorta(ventanaProyecto.inicio)} – ${fechaCorta(ventanaProyecto.fin)}`
                      : ""}
                  </option>
                  {etapas.map((etapa) => (
                    <option key={etapa.hitoId} value={etapa.hitoId}>
                      {etapa.nombre} · {fechaCorta(etapa.inicio)} – {fechaCorta(etapa.fin)}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <p id={`${periodoId}-resumen`} className={periodoMal ? `${s.resumen} ${s.resumenMal}` : s.resumen}>
              {desgloseActivo
                ? `Trabajo de varios días: se crearán ${desgloseDias.length || "N"} actividades diarias (editable abajo).`
                : form.periodoFin && form.fecha && form.periodoFin === form.fecha
                  ? "Mismo día: una sola actividad."
                  : MENSAJE_UN_SOLO_DIA}
            </p>
            <label className={s.variosDias}>
              <input
                type="checkbox"
                checked={desgloseActivo}
                onChange={(e) => {
                  const on = e.target.checked;
                  setDesgloseActivo(on);
                  if (on) {
                    setDesgloseDias(
                      desglosarPorDias({
                        trabajo: form.titulo || "Actividad",
                        desde: form.fecha || new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" }),
                        diasLaborables: Math.max(2, desgloseDias.length || 2),
                        tiempoTotalMin: form.tiempoEstimadoMin ? Number(form.tiempoEstimadoMin) : null,
                      }),
                    );
                    setForm({ ...form, periodoFin: "" });
                  } else {
                    setDesgloseDias([]);
                  }
                }}
              />
              <span>
                <b>Trabajo de varios días</b>
                <small>Crea una actividad por cada día laboral.</small>
              </span>
            </label>
            {desgloseActivo && desgloseDias.length > 0 ? (
              <div className={s.resumen} style={{ display: "grid", gap: 8 }}>
                <p>
                  {desgloseDias.length} días ·{" "}
                  {desgloseDias.reduce((s, d) => s + d.cantidad, 0)} unidades ·{" "}
                  {Math.round(desgloseDias.reduce((s, d) => s + d.tiempoEstimadoMin, 0) / 60)} h
                </p>
                {desgloseDias.map((d, i) => (
                  <div key={d.fecha} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 6rem 6rem", gap: 6 }}>
                    <Input
                      aria-label={`Título día ${d.dia}`}
                      value={d.titulo}
                      onChange={(e) => {
                        const next = [...desgloseDias];
                        next[i] = { ...d, titulo: e.target.value };
                        setDesgloseDias(next);
                      }}
                    />
                    <Input
                      aria-label={`Alcance día ${d.dia}`}
                      value={d.alcance}
                      onChange={(e) => {
                        const next = [...desgloseDias];
                        next[i] = { ...d, alcance: e.target.value };
                        setDesgloseDias(next);
                      }}
                    />
                    <Input
                      aria-label={`Fecha día ${d.dia}`}
                      type="date"
                      value={d.fecha}
                      onChange={(e) => {
                        const next = [...desgloseDias];
                        next[i] = { ...d, fecha: e.target.value };
                        setDesgloseDias(next);
                      }}
                    />
                    <Input
                      aria-label={`Minutos día ${d.dia}`}
                      type="number"
                      min={1}
                      value={d.tiempoEstimadoMin}
                      onChange={(e) => {
                        const next = [...desgloseDias];
                        next[i] = { ...d, tiempoEstimadoMin: Math.max(1, Number(e.target.value) || 1) };
                        setDesgloseDias(next);
                      }}
                    />
                  </div>
                ))}
              </div>
            ) : null}
            {form.fecha && form.responsableId ? (
              <AvisoGuardia
                token={token}
                fecha={form.fecha}
                personas={[Number(form.responsableId), ...(extraTeamIds ?? [])]
                  .filter((id, i, arr) => arr.indexOf(id) === i)
                  .map((id) => ({
                    id,
                    nombre: users.find((u) => u.id === id)?.nombre?.split(/\s+/).slice(0, 2).join(" ") || "esta persona",
                  }))}
              />
            ) : null}
            <div className={s.duraciones}>
              {tiempoPlanMin != null ? null : (
              <div className={s.grupo}>
                <span className={s.etiqueta}>{isCore ? "¿Cuánto tiempo toma?" : "Tiempo esperado"}</span>
                {tiempoFijo ? (
                  <TiempoFijoCampo
                    token={token}
                    titulo={form.titulo}
                    indicaciones={form.indicaciones}
                    coreKind={kindActual}
                    ticketType={kindActual === "servicio" ? form.ticketType : null}
                    ticketTypeCustom={kindActual === "tarea" ? form.ticketTypeCustom : null}
                    fechaInicio={instanteIso(form.fecha, form.hora)}
                    periodoFin={form.periodoFin || null}
                    onMinutos={(m) => setForm((prev) => ({ ...prev, tiempoEstimadoMin: String(Math.min(720, m)) }))}
                  />
                ) : estandarManda ? (
                  // Lo da el tiempo estándar: para otro tiempo, «Cambiar el tiempo» pide el motivo.
                  <p className={s.estandarFijo} role="status">
                    <strong>{formatoMinutos(Number(form.tiempoEstimadoMin)) ?? "—"}</strong>
                    <span>Lo da el tiempo estándar. Para poner otro, usa «Cambiar el tiempo» arriba (pide motivo).</span>
                  </p>
                ) : (
                  <DurationWheelPicker
                    {...duracion("tiempoEstimadoMin")}
                    // Ninguna actividad dura más de 12 horas; si lleva más días, se reanuda cada día.
                    maxHoras={12}
                    topeMinutos={720}
                    minuteStep={5}
                    hint={isCore ? "Gira las ruedas. Máximo 12 h: si lleva más días, se reanuda cada día." : undefined}
                  />
                )}
              </div>
              )}
              {tiempoFijo ? null : (
                <div className={s.grupo}>
                  <span className={s.etiqueta}>{isCore ? "Máximo permitido" : "Tiempo máximo"}</span>
                  <DurationWheelPicker {...duracion("tiempoMaximoMin")} maxHoras={24} minuteStep={5} />
                </div>
              )}
            </div>
          </div>
        </FormSection>

        {/* 4 · Evidencia que se pedirá */}
        {isCore || puedeDefinirCampos ? (
          <FormSection
            id="oaf-campos"
            step={siguiente()}
            title="Evidencia que se pedirá"
            description={
              puedeDefinirCampos
                ? campos.length
                  ? "Quien la ejecute verá estos puntos en la app y no podrá avanzar sin la foto de cada momento marcado. Las fotos libres quedan como extra."
                  : "Define cada cosa que se debe documentar (Cámara 1, Rack, Canalización…) y en qué momento se pide la foto: antes, en progreso o después. Si no defines nada, se piden fotos libres como hasta ahora."
                : "Cuántas fotos de evidencia sube cada persona."
            }
          >
            <div className={s.cuerpo}>
              {isCore && !isEdit ? (
                <EvidenciaConIA
                  descripcion={form.indicaciones}
                  sugerida={evidenciaIA}
                  revisando={revisandoIA}
                  mostrarCampos={!puedeDefinirCampos}
                />
              ) : null}
              {isCore && (lugarTipo === "escritorio" || tipoClave?.endsWith(".traslado")) ? (
                <p className={s.etiqueta}>
                  {lugarTipo === "escritorio"
                    ? "Evidencia: basta el archivo de lo que hizo (PDF, Excel, Word) o una foto."
                    : "Evidencia: foto de salida y de llegada."}
                </p>
              ) : isCore ? (
                <div role="group" aria-label="Fotos de evidencia por persona" className={s.fotos}>
                  <span className={s.etiqueta}>Fotos de evidencia por persona</span>
                  <span className={s.contador}>
                    <Button
                      icon
                      size="lg"
                      aria-label="Una foto menos"
                      disabled={Number(form.evidencePhotoRequired || 4) <= 2}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          evidencePhotoRequired: String(
                            Math.max(2, Number(prev.evidencePhotoRequired || 4) - 1),
                          ),
                        }))
                      }
                    >
                      −
                    </Button>
                    <strong aria-live="polite" className={s.contadorN}>
                      {form.evidencePhotoRequired}
                    </strong>
                    <Button
                      icon
                      size="lg"
                      aria-label="Una foto más"
                      disabled={Number(form.evidencePhotoRequired || 4) >= 8}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          evidencePhotoRequired: String(
                            Math.min(8, Number(prev.evidencePhotoRequired || 4) + 1),
                          ),
                        }))
                      }
                    >
                      +
                    </Button>
                  </span>
                  <span className={s.nota}>(de 2 a 8)</span>
                </div>
              ) : null}
              {pideEquipos && !isEdit ? (
                <section aria-label="Equipos" className={s.subseccion}>
                  <h3 className={s.subseccionT}>
                    Equipos{" "}
                    <Badge tone="outline" size="sm">
                      Opcional
                    </Badge>
                  </h3>
                  <EquiposDeActividad token={token} value={equipos} onChange={setEquipos} disabled={saving} />
                </section>
              ) : null}
              {puedeDefinirCampos ? (
                <section aria-labelledby={camposTituloId} className={s.subseccion}>
                  <h3 id={camposTituloId} className={s.subseccionT}>
                    {pideEquipos ? "Otros puntos a fotografiar" : "Qué hay que fotografiar"}{" "}
                    <Badge tone="outline" size="sm">
                      Opcional
                    </Badge>
                  </h3>
                  <EvidenciaCamposEditor
                    value={campos}
                    onChange={setCampos}
                    errores={camposIntentado ? erroresCampos : null}
                    disabled={saving}
                    tipo={coreKind || null}
                    subtipo={coreKind === "tarea" ? form.ticketTypeCustom || null : coreKind === "servicio" ? form.ticketType || null : null}
                    conCatalogo={pideEquipos}
                  />
                </section>
              ) : null}
            </div>
          </FormSection>
        ) : null}

        {/* 5 · Herramientas a llevar */}
        {puedeDefinirCampos ? (
          <FormSection
            id="oaf-herramientas"
            step={siguiente()}
            title={<span id={herramientasTituloId}>Herramientas a llevar</span>}
            description="Quien ejecuta palomea cada herramienta antes de salir; con pendientes la app no deja iniciar."
            actions={
              <Badge tone="outline" size="sm">
                Opcional
              </Badge>
            }
          >
            <HerramientasChecklistEditor
              value={herramientas}
              onChange={setHerramientas}
              errores={herramientasIntentado ? erroresHerramientas : null}
              disabled={saving}
              responsableId={form.responsableId ? Number(form.responsableId) : undefined}
              extraTeamUserIds={extraTeamIds}
              responsableNombreCorto={
                users.find((u) => String(u.id) === String(form.responsableId))?.nombre?.split(/\s+/).slice(0, 2).join(" ")
              }
              usePersonalKit={usaKit}
              onToggleUsePersonalKit={setUsaKit}
            />
          </FormSection>
        ) : null}

        {camposPendiente ? (
          <Alert
            tone="warning"
            role="alert"
            title={tone === "core" ? "La actividad ya se creó" : "La OT ya se creó"}
          >
            <span className={s.reintento}>
              <span>Pero no se guardó qué hay que fotografiar: {camposPendiente.error}</span>
              <span className={s.reintentoAcciones}>
                <Button size="sm" variant="primary" onClick={() => void reintentarCampos()} loading={saving}>
                  Reintentar guardar los puntos
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void seguirSinCampos()} disabled={saving}>
                  Seguir sin puntos
                </Button>
              </span>
              <span className={s.nota}>Si sigues sin puntos, puedes definirlos después desde el detalle de la actividad.</span>
            </span>
          </Alert>
        ) : null}

        {herramientasPendiente ? (
          <Alert
            tone="warning"
            role="alert"
            title={tone === "core" ? "La actividad ya se creó" : "La OT ya se creó"}
          >
            <span className={s.reintento}>
              <span>Pero no se guardaron las herramientas a llevar: {herramientasPendiente.error}</span>
              <span className={s.reintentoAcciones}>
                <Button size="sm" variant="primary" onClick={() => void reintentarHerramientas()} loading={saving}>
                  Reintentar guardar las herramientas
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void seguirSinHerramientas()} disabled={saving}>
                  Seguir sin herramientas
                </Button>
              </span>
              <span className={s.nota}>Si sigues sin herramientas, puedes definirlas después desde el detalle de la actividad.</span>
            </span>
          </Alert>
        ) : null}
      </FormPage>
    </div>
  );
}
