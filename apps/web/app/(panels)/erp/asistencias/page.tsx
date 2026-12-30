"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import Corregir from "@/components/correcciones/Corregir";
import { diasParaCorregir } from "@/lib/correcciones-api";
import { diaEnMexico } from "@/lib/dia-pactado";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AttendanceGpsDayPanel from "@/components/AttendanceGpsDayPanel";
import RecorridosDelEquipo from "@/components/asistencias/RecorridosDelEquipo";
import { personasEnMapa } from "@/lib/recorridos-equipo";
import SessionImage from "@/components/SessionImage";
import ComidasPanel from "@/components/asistencias/ComidasPanel";
import ChecarEnWeb from "@/components/asistencias/ChecarEnWeb";
import MiSemanaAsistencia from "@/components/asistencias/MiSemanaAsistencia";
import { MotivoDelDia, MotivosEquipo } from "@/components/asistencias/MotivosAviso";
import { duracionCorta, horaCorta, transcurrido } from "@/components/asistencias/formato";
import rec from "@/components/asistencias/recorrido.module.css";
import UniformeControl from "@/components/kpis/UniformeControl";
import Modal from "@/components/ui/Modal";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHead,
  Checkbox,
  DataTable,
  DateInput,
  EmptyState,
  Field,
  FilterChip,
  FilterChips,
  InfoPopover,
  ListFooter,
  ModulePage,
  ModuleToolbar,
  PersonCell,
  SearchInput,
  Segmented,
  Stat,
  StatRow,
  StatusBadge,
  Tabs,
  Textarea,
  ViewSwitch,
  WhenCell,
  type Column,
  type ModuleEmpty,
  type TabItem,
  type Tone,
  type ViewId,
} from "@/components/base";
import { AUSENCIAS_PATH } from "@/lib/ausencias-api";
import { KPIS_PATH } from "@/lib/kpis-equipo";
import { useUser } from "@/components/UserContext";
import { getSocketBaseUrl } from "@/lib/api-base";
import BitacoraDia from "./BitacoraDia";
import { resolveAssetUrl } from "@/lib/evidence-display";
import { attendanceMapUrl } from "@/lib/gps-map-links";
import { getAttendanceSectionConfig } from "@/lib/user-access";
import { isCeoEquivalentEmail, isDeveloperSuperAdminEmail, isNonEmployeeEmail } from "@/lib/platform-accounts";
import { puedeVerUbicacionDeOtros } from "@/lib/recursos-core";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import { duracion } from "@/lib/actividades-panel-api";
import { idsTrabajandoSinEntrada, etiquetaTrabajandoSinEntrada } from "@/lib/trabajando-sin-entrada";
import { createRealtimeSocket } from "@/lib/realtime-socket";
import {
  avisoUbicacion,
  checadaDelTipo,
  insigniasChecada,
  MOTIVO_CORRECCION_MINIMO,
  type ChecadaValidable,
  type InsigniaChecada,
  type TramoSinUbicacion,
} from "@/lib/attendance-validacion";
import {
  faltaDelDia,
  justificarFalta,
  MOTIVO_FALTA_MINIMO,
  quitarFaltaJustificada,
  type FaltaJustificada,
} from "@/lib/attendance-justifications";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import EventBusyOutlinedIcon from "@mui/icons-material/EventBusyOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import HowToRegOutlinedIcon from "@mui/icons-material/HowToRegOutlined";
import InsightsOutlinedIcon from "@mui/icons-material/InsightsOutlined";
import LoginOutlinedIcon from "@mui/icons-material/LoginOutlined";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import PersonOffOutlinedIcon from "@mui/icons-material/PersonOffOutlined";
import PlaceOutlinedIcon from "@mui/icons-material/PlaceOutlined";
import RefreshOutlinedIcon from "@mui/icons-material/RefreshOutlined";
import ScheduleOutlinedIcon from "@mui/icons-material/ScheduleOutlined";
import styles from "./asistencias.module.css";

// Pantallas pesadas que solo se ven al abrir su pestaña: se cargan entonces, no en cada visita.
const ChecadasRechazadas = dynamic(() => import("@/components/asistencias/ChecadasRechazadas"), { ssr: false });
const SemanaHorarios = dynamic(() => import("@/components/horarios/SemanaHorarios"), { ssr: false });
const MiHorario = dynamic(() => import("@/components/horarios/MiHorario"), { ssr: false });
const HorariosEquipo = dynamic(() => import("@/components/asistencias/HorariosEquipo"), { ssr: false });
const RegistroAsistido = dynamic(() => import("@/components/asistencias/RegistroAsistido"), { ssr: false });
const GuardiasPanel = dynamic(() => import("@/components/asistencias/GuardiasPanel"), { ssr: false });
const FestivosPanel = dynamic(() => import("@/components/asistencias/FestivosPanel"), { ssr: false });

type TabId = "equipo" | "comidas" | "trayectoria" | "rechazos" | "horarios" | "guardias" | "festivos";
type Estado = "PRESENTE" | "COMPLETO" | "JUSTIFICADA" | "AUSENTE";
type FilterEstado = "TODOS" | Estado;

interface ApiAttendanceUser {
  userId: number;
  userName?: string;
  email?: string;
  /** Foto fija del perfil (la misma de Actividades y el celular); no es la de la checada. */
  avatarUrl?: string | null;
  department?: string;
  roleName?: string;
  totalMinutes?: number;
  days?: { date: string; totalMinutes?: number; isOpen?: boolean }[];
  attendances?: (ChecadaValidable & {
    type: string;
    timestamp: string;
    photoUrl?: string;
    entryLatitude?: number;
    entryLongitude?: number;
    exitLatitude?: number;
    exitLongitude?: number;
  })[];
  /** Días sin checada que Christian justificó (API nueva; opcional). */
  justificaciones?: FaltaJustificada[];
  /** Tramos con la ubicación del teléfono apagada o sin permiso (API del 08-10; opcional). */
  sinUbicacion?: TramoSinUbicacion[];
  /** Minutos tarde de su entrada de ese día, contra la hora a la que se le citó (API del 30-12; opcional). */
  minutosTarde?: number | null;
}

interface LocationRecord {
  id: number;
  usuarioId: number;
  latitud?: number | string | null;
  longitud?: number | string | null;
  velocidadKmh?: number | null;
  estaActivo?: boolean;
  ultimaActualizacion?: string;
  usuario?: {
    nombre: string;
    avatarUrl?: string | null;
    role?: { nombre?: string } | null;
    department?: { nombre?: string } | null;
  } | null;
}

type Fila = ApiAttendanceUser & {
  checkIn?: string;
  checkOut?: string;
  estado: Estado;
  falta: ReturnType<typeof faltaDelDia>;
  entryMapUrl: string | null;
  exitMapUrl: string | null;
  totalMinutes: number;
  nombre: string;
};

/** Un solo mapa estado → texto y tono (los mismos tonos que el resto del sistema). */
const ESTADO_META: Record<Estado, { label: string; tone: Tone }> = {
  PRESENTE: { label: "En jornada", tone: "success" },
  COMPLETO: { label: "Ya salió", tone: "info" },
  JUSTIFICADA: { label: "Falta justificada", tone: "violet" },
  AUSENTE: { label: "Sin checada", tone: "neutral" },
};

const ESTADO_ORDER: Record<Estado, number> = { PRESENTE: 0, COMPLETO: 1, JUSTIFICADA: 2, AUSENTE: 3 };

/** Marcas del servidor en una checada, con el tono de su gravedad. */
const TONO_INSIGNIA: Record<InsigniaChecada["clave"], Tone> = {
  offline: "info",
  revisar: "warning",
  "fuera-sitio": "danger",
  cierre: "violet",
  corregida: "info",
};

function todayIso() {
  return new Date().toLocaleDateString("sv-SE");
}

function latestByType(list: ApiAttendanceUser["attendances"], type: "entrada" | "salida"): string | undefined {
  const filtered = (list ?? []).filter((a) => a.type === type);
  if (!filtered.length) return undefined;
  return filtered.reduce((max, a) => (a.timestamp > max.timestamp ? a : max)).timestamp;
}

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function puestoDe(m: Pick<Fila, "roleName" | "department">) {
  return [m.roleName, m.department].filter(Boolean).join(" · ") || "Equipo NEXARA";
}

/** Reloj que avanza solo mientras la jornada sigue abierta; sin segundos, basta cada 30 s. */
function useAhora(activo: boolean): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!activo) return;
    setAhora(Date.now());
    const id = window.setInterval(() => setAhora(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [activo]);
  return ahora;
}

/** ¿Pantalla de teléfono? Ahí la lista va en tarjetas (sin desplazamiento lateral). */
function useAngosto(): boolean {
  const [angosto, setAngosto] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 720px)");
    const sync = () => setAngosto(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return angosto;
}

function LiveTimer({ since, until }: { since?: string | null; until?: string | null }) {
  const ahora = useAhora(Boolean(since) && !until);
  return <>{duracionCorta(transcurrido(since, until, ahora))}</>;
}

type Jornada = { checkIn?: string; checkOut?: string; abierta: boolean };

function LiveTotal({ jornadas }: { jornadas: Jornada[] }) {
  const ahora = useAhora(jornadas.some((j) => j.abierta && j.checkIn));
  const total = jornadas.reduce((sum, j) => sum + transcurrido(j.checkIn, j.abierta ? null : j.checkOut, ahora), 0);
  return <>{duracionCorta(total)}</>;
}

/** Tiempo de la jornada de una persona: en vivo si sigue abierta, «—» si no checó. */
function TiempoJornada({ m }: { m: Fila }) {
  if (m.estado === "AUSENTE" || !m.checkIn) return <span className={styles.tiempoVacio}>—</span>;
  return (
    <span className={styles.tiempo} data-estado={m.estado}>
      <LiveTimer since={m.checkIn} until={m.estado === "PRESENTE" ? null : m.checkOut} />
    </span>
  );
}

/** Marcas del servidor en una checada: sin conexión, revisar, fuera de sitio, cierre, corregida. */
function InsigniasChecada({ checada, compacta = false }: { checada?: ChecadaValidable; compacta?: boolean }) {
  const insignias = insigniasChecada(checada);
  if (!insignias.length) return null;
  if (compacta) {
    // En la tabla la fila mide 44 px: una sola marca en un renglón (la más grave) y «+N»; el motivo completo
    // va en el `title` y en el detalle del día.
    const orden: InsigniaChecada["clave"][] = ["fuera-sitio", "revisar", "offline", "cierre", "corregida"];
    const [principal, ...resto] = [...insignias].sort((a, b) => orden.indexOf(a.clave) - orden.indexOf(b.clave));
    const texto = principal.clave === "revisar" ? "Revisar" : principal.clave === "fuera-sitio" ? "Fuera de sitio" : principal.texto;
    const completo = insignias.map((i) => (i.detalle ? `${i.texto}: ${i.detalle}` : i.texto)).join("\n");
    return (
      <span className={styles.marcaCompacta}>
        <Badge tone={TONO_INSIGNIA[principal.clave]} size="sm" title={completo}>
          {texto}
        </Badge>
        {resto.length ? (
          <Badge tone="neutral" size="sm" title={completo}>
            +{resto.length}
          </Badge>
        ) : null}
      </span>
    );
  }
  return (
    <span className={styles.insignias}>
      {insignias.map((i) => (
        <Badge key={i.clave} tone={TONO_INSIGNIA[i.clave]} size="sm" title={i.detalle} className={styles.insignia}>
          {i.texto}
        </Badge>
      ))}
    </span>
  );
}

/** Punto de la hora: rojo si quedó fuera de sitio, ámbar si hay que revisarla. */
function tonoChecada(hora: string | undefined, checada: ChecadaValidable | undefined, base: Tone): Tone {
  if (!hora) return "neutral";
  const claves = insigniasChecada(checada).map((i) => i.clave);
  if (claves.includes("fuera-sitio")) return "danger";
  if (claves.includes("revisar")) return "warning";
  return base;
}

function ultimaFoto(m: Fila, tipo: "entrada" | "salida") {
  return [...(m.attendances ?? [])].filter((a) => a.type === tipo && a.photoUrl).pop();
}

export default function ErpAsistenciasPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const attCfg = useMemo(() => getAttendanceSectionConfig(user), [user]);
  const isManager = attCfg.canManageTeam;
  const canRegister = attCfg.canRegisterSelf;
  const [corregidas, setCorregidas] = useState(0);
  // Mapa del equipo y recorridos: dirección y RH, a todos; Luis y David, a su gente (Adam, 24-12-2026). Los demás jefes ven
  // las checadas de su gente, con su punto y su distancia al sitio, no el rastro del día.
  const canLiveGps = puedeVerUbicacionDeOtros(user);
  // «Mi recorrido del día» solo a quien checa y manda su GPS. Dirección (Christian, Getzemani, Claudia) ve el
  // mapa del equipo pero no se rastrea: a ellos no les sale (Adam, 17-12: «él no tiene localización de GPS»).
  const canSeeOwnTrajectory = canLiveGps && canRegister && !isNonEmployeeEmail(user?.email);
  const angosto = useAngosto();

  const [tab, setTab] = useState<TabId>("equipo");
  // Los avisos de comida abren /erp/asistencias?tab=comidas.
  useEffect(() => {
    const inicial = new URLSearchParams(window.location.search).get("tab");
    if (inicial === "comidas" || inicial === "equipo" || inicial === "guardias" || inicial === "festivos") setTab(inicial);
    else if (inicial === "horarios") setTab(inicial);
    else if (inicial === "rechazos" && isManager) setTab(inicial);
    else if (inicial === "trayectoria" && canLiveGps) setTab(inicial);
  }, [canLiveGps, isManager]);
  const [vistaHorario, setVistaHorario] = useState<"semana" | "siempre">("semana");
  const [dateFilter, setDateFilter] = useState(todayIso());
  // Un tramo sin cierre solo «sigue» si el día que se ve es hoy.
  const esHoy = dateFilter === todayIso();
  const [filterEstado, setFilterEstado] = useState<FilterEstado>("TODOS");
  const [busqueda, setBusqueda] = useState("");
  const [vista, setVista] = useState<ViewId>("lista");
  const vistaEfectiva: ViewId = angosto ? "tablero" : vista;

  const [members, setMembers] = useState<ApiAttendanceUser[]>([]);
  /** Día al que corresponden los datos que se ven: un fallo no borra lo de ese mismo día. */
  const [cargadoPara, setCargadoPara] = useState<string | null>(null);
  const cargadoParaRef = useRef<string | null>(null);
  const [teamGps, setTeamGps] = useState<LocationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);
  const [actualizadoEn, setActualizadoEn] = useState<Date | null>(null);
  // Salida de emergencia: a quién le está registrando la checada un jefe.
  const [registrandoPara, setRegistrandoPara] = useState<{ id: number; nombre: string } | null>(null);
  // Ficha del día de una persona (fotos, uniforme, mapas y correcciones).
  const [detalleId, setDetalleId] = useState<number | null>(null);
  const [sinEntradaIds, setSinEntradaIds] = useState<Set<number>>(() => new Set());

  // CEO / plataforma (Christian, Claudia equivalente, Adam): toda la empresa.
  // Encargados: solo su gente (árbol de managerId).
  const companyWideViewer = Boolean(
    user?.isSuperAdmin ||
      user?.roleKey === "ceo" ||
      isCeoEquivalentEmail(user?.email) ||
      isDeveloperSuperAdminEmail(user?.email),
  );

  const loadEquipo = useCallback(
    async (quiet = false) => {
      if (!token) return;
      if (!isManager) {
        setMembers([]);
        setLoading(false);
        return;
      }
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const scopeQs = companyWideViewer ? "" : "&scope=subtree";
        const raw = await erpFetch<{ users?: ApiAttendanceUser[] } | ApiAttendanceUser[]>(
          `attendance/hierarchy/range?from=${dateFilter}&to=${dateFilter}${scopeQs}`,
          token,
        );
        const list = Array.isArray(raw) ? raw : (raw?.users ?? []);
        // Christian/Adam/Claudia/cuenta demo no son empleados: no deben verse como "sin checada".
        const equipo = list.filter((u) => !isNonEmployeeEmail(u.email));
        setMembers(equipo);
        try {
          const board = await erpFetch<{ users?: { id: number; entradaHoyAt?: string | null; currentActivity?: unknown; openActivities?: unknown[]; status?: string | null }[] }>(
            `me/board?desde=${dateFilter}&hasta=${dateFilter}${companyWideViewer ? "" : "&scope=subtree"}`,
            token,
          );
          setSinEntradaIds(idsTrabajandoSinEntrada(board?.users ?? []));
        } catch {
          /* la marca es auxiliar; la lista de asistencia ya cargó */
        }
        cargadoParaRef.current = dateFilter;
        setCargadoPara(dateFilter);
        setRefreshError(null);
        setActualizadoEn(new Date());
      } catch (e) {
        const texto = formatApiError(e, "No se pudo cargar la asistencia de tu equipo.");
        // Un refresco que falla no borra la lista del mismo día: solo avisa.
        if (quiet || cargadoParaRef.current === dateFilter) {
          setRefreshError(texto);
        } else {
          setMembers([]);
          cargadoParaRef.current = null;
          setCargadoPara(null);
          setError(texto);
        }
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [token, dateFilter, isManager, companyWideViewer],
  );

  // Dónde está cada quien ahora: solo hoy y solo dirección. Las checadas del día las trae loadEquipo.
  const loadTrayectoria = useCallback(async () => {
    if (!token || !canLiveGps || !esHoy) {
      setTeamGps([]);
      return;
    }
    try {
      const team = await erpFetch<LocationRecord[]>("gps/team", token);
      setTeamGps(Array.isArray(team) ? team : []);
    } catch (e) {
      setTeamGps([]);
      setError(formatApiError(e, "No se pudo cargar dónde está tu equipo."));
    }
  }, [token, canLiveGps, esHoy]);

  useEffect(() => {
    // Comidas, rechazos, horarios y guardias cargan lo suyo.
    setError(null);
    if (tab === "equipo") void loadEquipo();
    else if (tab === "trayectoria") {
      // El mapa del día usa las checadas del equipo (entrada, salida y su ubicación).
      void loadEquipo();
      void loadTrayectoria();
    }
  }, [tab, loadEquipo, loadTrayectoria]);

  // Live: CEO (manage-only) también debe ver checadas ajenas al instante.
  // Antes el poll/socket exigía canRegister → Christian nunca refrescaba.
  useEffect(() => {
    if (!isManager || !token || tab !== "equipo") return;
    const bump = () => void loadEquipo(true);
    const onVis = () => {
      if (document.visibilityState === "visible") bump();
    };
    window.addEventListener("focus", bump);
    window.addEventListener("attendance:updated", bump);
    document.addEventListener("visibilitychange", onVis);

    const socket = createRealtimeSocket(getSocketBaseUrl(), {
      transports: ["polling", "websocket"],
    });
    socket.on("attendance:updated", bump);
    socket.on("entity:updated", (payload: { model?: string }) => {
      if (payload?.model === "Attendance" || payload?.model === "AttendanceDay") bump();
    });

    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") bump();
    }, 15_000);
    return () => {
      window.removeEventListener("focus", bump);
      window.removeEventListener("attendance:updated", bump);
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(id);
      socket.disconnect();
    };
  }, [isManager, token, tab, loadEquipo]);

  const mapped = useMemo<Fila[]>(() => {
    const meId = user?.id;
    return members
      .map((raw) => {
        const checkIn = latestByType(raw.attendances, "entrada");
        const checkOut = latestByType(raw.attendances, "salida");
        const dayInfo = raw.days?.find((d) => d.date === dateFilter || d.date?.startsWith(dateFilter));
        const falta = faltaDelDia(raw.justificaciones, dateFilter);
        const estado: Estado = dayInfo?.isOpen
          ? "PRESENTE"
          : checkIn && checkOut
            ? "COMPLETO"
            : checkIn
              ? "PRESENTE"
              : falta
                ? "JUSTIFICADA"
                : "AUSENTE";
        return {
          ...raw,
          checkIn,
          checkOut,
          estado,
          falta,
          entryMapUrl: attendanceMapUrl(raw.attendances, "entrada"),
          exitMapUrl: attendanceMapUrl(raw.attendances, "salida"),
          totalMinutes: dayInfo?.totalMinutes ?? raw.totalMinutes ?? 0,
          nombre: raw.userName?.trim() || raw.email || `Usuario #${raw.userId}`,
        };
      })
      .sort((a, b) => {
        if (meId != null) {
          if (a.userId === meId) return -1;
          if (b.userId === meId) return 1;
        }
        return ESTADO_ORDER[a.estado] - ESTADO_ORDER[b.estado] || a.nombre.localeCompare(b.nombre, "es");
      });
  }, [members, dateFilter, user?.id]);

  const personasRecorrido = useMemo(
    () =>
      personasEnMapa(
        mapped.map((m) => ({
          userId: m.userId,
          nombre: m.nombre,
          puesto: m.roleName ?? m.department ?? null,
          avatarUrl: m.avatarUrl ?? null,
          attendances: m.attendances,
        })),
        teamGps,
        esHoy,
      ),
    [mapped, teamGps, esHoy],
  );
  const checadasDe = useCallback(
    (userId: number) => members.find((m) => m.userId === userId)?.attendances ?? [],
    [members],
  );

  const presentes = mapped.filter((m) => m.estado === "PRESENTE").length;
  const completos = mapped.filter((m) => m.estado === "COMPLETO").length;
  const ausentes = mapped.filter((m) => m.estado === "AUSENTE").length;
  // Sábado y domingo solo trabaja quien tiene guardia: «19 sin checada» en rojo un domingo asustaba
  // sin razón (07-11). Ese día la cifra va neutra y lo dice.
  const finDeSemana = (() => {
    const d = new Date(`${dateFilter}T12:00:00`);
    return !Number.isNaN(d.getTime()) && (d.getDay() === 0 || d.getDay() === 6);
  })();
  const justificadas = mapped.filter((m) => m.estado === "JUSTIFICADA").length;
  const jornadas = useMemo<Jornada[]>(
    () => mapped.map((m) => ({ checkIn: m.checkIn, checkOut: m.checkOut, abierta: m.estado === "PRESENTE" })),
    [mapped],
  );

  const refrescar = async () => {
    setRefrescando(true);
    try {
      await loadEquipo(true);
    } finally {
      setRefrescando(false);
    }
  };

  // Faltas justificadas: Christian (y su equivalente) y RH (Tere, 18-12) las marcan o las quitan; la API lo vuelve a exigir.
  const puedeJustificar = isCeoEquivalentEmail(user?.email) || String(user?.roleKey ?? "").toLowerCase() === "rh";
  const [justificando, setJustificando] = useState<{ userId: number; nombre: string } | null>(null);
  const [motivoFalta, setMotivoFalta] = useState("");
  const [guardandoFalta, setGuardandoFalta] = useState(false);
  const [errorFalta, setErrorFalta] = useState<string | null>(null);
  const [confirmFalta, setConfirmFalta] = useState<ConfirmState | null>(null);

  // Corregir la hora de una checada: dirección (CEO-equivalentes) y RH. La API lo vuelve a exigir.
  // La lista vive en la API (`attendance/correccion/permisos`); el correo y el rol solo cubren mientras carga.
  const puedeCorregirLocal =
    isCeoEquivalentEmail(user?.email) ||
    isDeveloperSuperAdminEmail(user?.email) ||
    ["rh", "rrhh", "recursos_humanos"].includes(String(user?.roleKey ?? "").toLowerCase());
  const [permisosCorreccion, setPermisosCorreccion] = useState<{ corregirHora: boolean; quitarEntrada: boolean } | null>(null);
  useEffect(() => {
    if (!token) return;
    let vigente = true;
    erpFetch<{ corregirHora: boolean; quitarEntrada: boolean }>("attendance/correccion/permisos", token)
      .then((r) => {
        if (vigente && r) setPermisosCorreccion(r);
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [token]);
  const puedeCorregir = permisosCorreccion ? permisosCorreccion.corregirHora : puedeCorregirLocal;
  const puedeQuitarEntrada = permisosCorreccion ? permisosCorreccion.quitarEntrada : puedeCorregirLocal;
  const [versionBitacora, setVersionBitacora] = useState(0);

  // Quitar una entrada mal puesta (y su salida si la tiene): dirección y RH, con motivo. La API lo vuelve a exigir.
  const [quitando, setQuitando] = useState<{ id: number; nombre: string; timestamp: string; salida: string | null } | null>(null);
  const [motivoQuitar, setMotivoQuitar] = useState("");
  const [conSalida, setConSalida] = useState(false);
  const [guardandoQuitar, setGuardandoQuitar] = useState(false);
  const [errorQuitar, setErrorQuitar] = useState<string | null>(null);
  const [corrigiendo, setCorrigiendo] = useState<{
    id: number;
    nombre: string;
    tipo: "entrada" | "salida";
    timestamp: string;
  } | null>(null);
  const [horaCorreccion, setHoraCorreccion] = useState("");
  const [motivoCorreccion, setMotivoCorreccion] = useState("");
  const [guardandoCorreccion, setGuardandoCorreccion] = useState(false);
  const [errorCorreccion, setErrorCorreccion] = useState<string | null>(null);

  /** `AAAA-MM-DDTHH:mm` local, que es lo que entiende `datetime-local`. */
  const paraInputLocal = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  const abrirCorreccion = (checada: ChecadaValidable | undefined, nombre: string, tipo: "entrada" | "salida") => {
    if (!checada?.id || !checada.timestamp) return;
    setDetalleId(null);
    setErrorCorreccion(null);
    setMotivoCorreccion("");
    setHoraCorreccion(paraInputLocal(checada.timestamp));
    setCorrigiendo({ id: checada.id, nombre, tipo, timestamp: checada.timestamp });
  };

  // Deshacer la salida de alguien de su equipo, el mismo día y con motivo. La API exige que sea su jefe.
  const [deshaciendo, setDeshaciendo] = useState<{ id: number; nombre: string; timestamp: string } | null>(null);
  const [motivoDeshacer, setMotivoDeshacer] = useState("");
  const [guardandoDeshacer, setGuardandoDeshacer] = useState(false);
  const [errorDeshacer, setErrorDeshacer] = useState<string | null>(null);

  const abrirDeshacer = (checada: ChecadaValidable | undefined, nombre: string) => {
    if (!checada?.id || !checada.timestamp) return;
    setDetalleId(null);
    setErrorDeshacer(null);
    setMotivoDeshacer("");
    setDeshaciendo({ id: checada.id, nombre, timestamp: checada.timestamp });
  };

  const abrirQuitar = (checada: ChecadaValidable | undefined, nombre: string, salida: string | null) => {
    if (!checada?.id || !checada.timestamp) return;
    setDetalleId(null);
    setErrorQuitar(null);
    setMotivoQuitar("");
    setConSalida(false);
    setQuitando({ id: checada.id, nombre, timestamp: checada.timestamp, salida });
  };

  const guardarQuitar = async () => {
    if (!quitando || motivoQuitar.trim().length < MOTIVO_CORRECCION_MINIMO) return;
    if (quitando.salida && !conSalida) return;
    setGuardandoQuitar(true);
    setErrorQuitar(null);
    try {
      await erpFetch(`attendance/${quitando.id}/quitar-entrada`, token, {
        method: "POST",
        body: JSON.stringify({ motivo: motivoQuitar.trim(), conSalida: Boolean(quitando.salida) && conSalida }),
      });
      setQuitando(null);
      setVersionBitacora((v) => v + 1);
      await loadEquipo(true);
    } catch (e) {
      setErrorQuitar(formatApiError(e, "No se pudo quitar la entrada"));
    } finally {
      setGuardandoQuitar(false);
    }
  };

  const guardarDeshacer = async () => {
    if (!deshaciendo || motivoDeshacer.trim().length < MOTIVO_CORRECCION_MINIMO) return;
    setGuardandoDeshacer(true);
    setErrorDeshacer(null);
    try {
      await erpFetch(`attendance/${deshaciendo.id}/deshacer-salida`, token, {
        method: "POST",
        body: JSON.stringify({ motivo: motivoDeshacer.trim() }),
      });
      setDeshaciendo(null);
      setVersionBitacora((v) => v + 1);
      await loadEquipo(true);
    } catch (e) {
      setErrorDeshacer(formatApiError(e));
    } finally {
      setGuardandoDeshacer(false);
    }
  };

  const guardarCorreccion = async () => {
    if (!corrigiendo || motivoCorreccion.trim().length < MOTIVO_CORRECCION_MINIMO) return;
    const nueva = new Date(horaCorreccion);
    if (Number.isNaN(nueva.getTime())) {
      setErrorCorreccion("La hora no es válida");
      return;
    }
    setGuardandoCorreccion(true);
    setErrorCorreccion(null);
    try {
      await erpFetch(`attendance/${corrigiendo.id}/correccion`, token, {
        method: "PATCH",
        body: JSON.stringify({ timestamp: nueva.toISOString(), motivo: motivoCorreccion.trim() }),
      });
      setCorrigiendo(null);
      setVersionBitacora((v) => v + 1);
      await loadEquipo(true);
    } catch (e) {
      setErrorCorreccion(formatApiError(e, "No se pudo corregir la checada"));
    } finally {
      setGuardandoCorreccion(false);
    }
  };

  /** Refleja el ✓ / ✗ de uniforme sin recargar todo el equipo. */
  const actualizarUniforme = (userId: number, attendanceId: number, ok: boolean | null, at: string | null) => {
    setMembers((prev) =>
      prev.map((u) =>
        u.userId !== userId
          ? u
          : {
              ...u,
              attendances: (u.attendances ?? []).map((a) =>
                a.id === attendanceId ? { ...a, uniformeOk: ok, uniformeRevisadoAt: at } : a,
              ),
            },
      ),
    );
  };

  const abrirJustificar = (userId: number, nombre: string) => {
    setDetalleId(null);
    setMotivoFalta("");
    setErrorFalta(null);
    setJustificando({ userId, nombre });
  };

  const abrirRegistro = (id: number, nombre: string) => {
    setDetalleId(null);
    setRegistrandoPara({ id, nombre });
  };

  const guardarJustificacion = async () => {
    if (!justificando || motivoFalta.trim().length < MOTIVO_FALTA_MINIMO) return;
    setGuardandoFalta(true);
    setErrorFalta(null);
    try {
      await justificarFalta(token, { userId: justificando.userId, fecha: dateFilter, motivo: motivoFalta.trim() });
      setJustificando(null);
      await loadEquipo(true);
    } catch (e) {
      setErrorFalta(formatApiError(e, "No se pudo justificar la falta"));
    } finally {
      setGuardandoFalta(false);
    }
  };

  const pedirQuitarFalta = (falta: FaltaJustificada, nombre: string) => {
    setDetalleId(null);
    setConfirmFalta({
      title: "Quitar falta justificada",
      message: `El ${dateFilter} de ${nombre} volverá a mostrarse como «Sin checada».`,
      confirmLabel: "Quitar",
      danger: true,
      fn: async () => {
        try {
          await quitarFaltaJustificada(token, falta.id);
          await loadEquipo(true);
        } catch (e) {
          setError(formatApiError(e, "No se pudo quitar la falta justificada"));
        }
      },
    });
  };

  const elegirEstado = (key: FilterEstado) => setFilterEstado((prev) => (prev === key && key !== "TODOS" ? "TODOS" : key));

  const filtered = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return mapped.filter(
      (m) =>
        (filterEstado === "TODOS" || m.estado === filterEstado) &&
        (!q || normalizar(`${m.nombre} ${m.roleName ?? ""} ${m.department ?? ""}`).includes(q)),
    );
  }, [mapped, filterEstado, busqueda]);

  const detalle = detalleId == null ? null : (mapped.find((m) => m.userId === detalleId) ?? null);
  const esOtro = (m: Fila) => isManager && m.userId !== user?.id;
  const horaActualizado = actualizadoEn ? horaCorta(actualizadoEn.toISOString()) : null;

  /* ─── Piezas de la pestaña Equipo ─────────────────────────────────────── */

  const fechaControl = (
    <DateInput
      aria-label="Día"
      value={dateFilter}
      max={todayIso()}
      onChange={(e) => setDateFilter(e.target.value)}
      className={styles.fecha}
    />
  );

  const accionesDePersona = (m: Fila, size: "sm" | "md" = "sm") => (
    <>
      {m.estado === "AUSENTE" && puedeJustificar ? (
        <Button
          size={size}
          variant="ghost"
          iconStart={<EventBusyOutlinedIcon fontSize="inherit" aria-hidden="true" />}
          onClick={() => abrirJustificar(m.userId, m.nombre)}
        >
          Justificar falta
        </Button>
      ) : null}
      {/* Teléfono roto, sin batería u olvidado: que su falta no la pague en la nómina. */}
      {esOtro(m) ? (
        <Button
          size={size}
          variant="ghost"
          iconStart={<HowToRegOutlinedIcon fontSize="inherit" aria-hidden="true" />}
          onClick={() => abrirRegistro(m.userId, m.nombre)}
        >
          Registrar checada
        </Button>
      ) : null}
    </>
  );

  const columnas: Column<Fila>[] = [
    {
      key: "persona",
      label: "Persona",
      render: (m) => (
        <Link
          href={`/erp/pizarra/${m.userId}`}
          className={styles.personaLink}
          title={`${m.nombre}: ver qué está haciendo`}
          onClick={(e) => e.stopPropagation()}
        >
          <PersonCell name={m.nombre} avatarUrl={m.avatarUrl} subtitle={puestoDe(m)} size={32} />
        </Link>
      ),
    },
    {
      key: "entrada",
      label: "Entrada",
      render: (m) => {
        const c = checadaDelTipo(m.attendances, "entrada");
        return (
          <WhenCell
            time={
              <span className={styles.horaConMarca}>
                {horaCorta(m.checkIn)}
                <InsigniasChecada checada={c} compacta />
              </span>
            }
            hint={m.minutosTarde ? `${duracion(m.minutosTarde)} tarde` : undefined}
            tone={tonoChecada(m.checkIn, c, m.minutosTarde ? "warning" : "success")}
          />
        );
      },
    },
    {
      key: "salida",
      label: "Salida",
      render: (m) => {
        const c = checadaDelTipo(m.attendances, "salida");
        return (
          <WhenCell
            time={
              <span className={styles.horaConMarca}>
                {horaCorta(m.checkOut)}
                <InsigniasChecada checada={c} compacta />
              </span>
            }
            tone={tonoChecada(m.checkOut, c, "info")}
          />
        );
      },
    },
    { key: "tiempo", label: "Tiempo", numeric: true, render: (m) => <TiempoJornada m={m} /> },
    {
      key: "estado",
      label: "Estado",
      render: (m) => {
        const aviso = avisoUbicacion(m.sinUbicacion, esHoy);
        return (
          <span className={styles.estadoCelda}>
            <StatusBadge
              label={etiquetaTrabajandoSinEntrada(m, sinEntradaIds) ?? ESTADO_META[m.estado].label}
              tone={etiquetaTrabajandoSinEntrada(m, sinEntradaIds) ? "danger" : ESTADO_META[m.estado].tone}
              size="sm"
              title={etiquetaTrabajandoSinEntrada(m, sinEntradaIds) ?? (m.falta ? `Falta justificada · ${m.falta.motivo}` : undefined)}
            />
            {aviso ? (
              // Mismo renglón que el estado; el rango de horas completo va en el title y en el detalle del día.
              <Badge tone={aviso.tono} size="sm" title={`${aviso.texto}\n${aviso.detalle}`}>
                {aviso.texto.replace(/ desde .*$| \d.*$/, "")}
              </Badge>
            ) : null}
          </span>
        );
      },
    },
  ];

  const tablaEquipo = (
    <DataTable
      flush
      density="compact"
      columns={columnas}
      rows={filtered}
      rowKey={(m) => m.userId}
      onRowClick={(m) => setDetalleId(m.userId)}
      ariaLabel="Asistencia del equipo"
      rowActionsLabel="Acciones"
      rowActions={(m) => (
        <>
          {accionesDePersona(m)}
          <Button
            size="sm"
            variant="ghost"
            icon
            aria-label={`Ver el día de ${m.nombre}`}
            title="Ver el día"
            onClick={() => setDetalleId(m.userId)}
          >
            <ChevronRightIcon fontSize="small" aria-hidden="true" />
          </Button>
        </>
      )}
    />
  );

  const tarjetasEquipo = (
    <ul className={styles.tarjetas} aria-label="Asistencia del equipo">
      {filtered.map((m) => {
        const cEntrada = checadaDelTipo(m.attendances, "entrada");
        const cSalida = checadaDelTipo(m.attendances, "salida");
        return (
          <li key={m.userId} className={styles.tarjeta} data-estado={m.estado}>
            <div className={styles.tarjetaHead}>
              <PersonaTocable foto="sola" id={m.userId} nombre={m.nombre} avatarUrl={m.avatarUrl}><Avatar name={m.nombre} avatarUrl={m.avatarUrl} size={44} /></PersonaTocable>
              <div className={styles.tarjetaQuien}>
                <Link href={`/erp/pizarra/${m.userId}`} className={styles.tarjetaNombre} aria-label={`${m.nombre}: ver qué está haciendo`}>
                  {m.nombre}
                </Link>
                <span className={styles.tarjetaPuesto}>{puestoDe(m)}</span>
              </div>
              <StatusBadge label={ESTADO_META[m.estado].label} tone={ESTADO_META[m.estado].tone} size="sm" />
            </div>
            {/* Sin entrada ni salida, la fila de tres guiones solo alargaba la tarjeta (capataz 19-12). */}
            {!m.checkIn && !m.checkOut ? null : (
            <dl className={styles.horas}>
              <div>
                <dt>Entrada</dt>
                <dd>
                  <span className={styles.hora}>{horaCorta(m.checkIn)}</span>
                  <InsigniasChecada checada={cEntrada} />
                </dd>
              </div>
              <div>
                <dt>Salida</dt>
                <dd>
                  <span className={styles.hora}>{horaCorta(m.checkOut)}</span>
                  <InsigniasChecada checada={cSalida} />
                </dd>
              </div>
              <div className={styles.horasTiempo}>
                <dt>{m.estado === "PRESENTE" ? "En vivo" : "Tiempo"}</dt>
                <dd>
                  <TiempoJornada m={m} />
                </dd>
              </div>
            </dl>
            )}
            {m.falta ? <p className={styles.faltaLinea}>Falta justificada · {m.falta.motivo}</p> : null}
            <div className={styles.tarjetaAcciones}>
              {accionesDePersona(m)}
              <Button size="sm" variant="tertiary" iconEnd={<ChevronRightIcon fontSize="inherit" aria-hidden="true" />} onClick={() => setDetalleId(m.userId)}>
                Ver el día
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );

  const miJornada = canRegister ? (
    <Card aria-label="Mi jornada">
      <CardHead
        title="Mi jornada"
        actions={
          <InfoPopover label="¿Por qué ya no puedo checar aquí?" title="Se checa desde la app">
            <p className={styles.popParrafo}>
              Un navegador puede decir que está donde quiera —la ubicación de una pestaña se cambia desde la
              consola en dos líneas— y de estas checadas sale la nómina. Por eso ahora solo se checa desde la
              app, que sabe si el GPS es simulado y de cuándo es la medición.
            </p>
            <p className={styles.popParrafo}>
              ¿Teléfono roto, sin batería u olvidado en casa? Tu jefe puede registrar tu checada desde esta
              misma pantalla, con el motivo; queda a su nombre y marcada para revisión.
            </p>
          </InfoPopover>
        }
      />
      <div className={styles.cardBody}>
        {/* Solo con la excepción temporal que abre dirección aparece el formulario; si no, «usa la app». */}
        <ChecarEnWeb token={token} />
        {/* «Hoy» y «Esta semana» en lista, como «Mi día» de las apps (maqueta v4). */}
        <MiSemanaAsistencia key={`semana-${corregidas}`} token={token} />
        {/* Los avisos insistentes solo paran al checar, al iniciar una actividad o con un motivo válido. */}
        <MotivoDelDia token={token} />
        <div style={{ marginTop: 14 }}>
          <Corregir
            modulo="asistencia"
            registro={diaEnMexico(new Date())}
            dias={diasParaCorregir(diaEnMexico(new Date()))}
            etiqueta="Corregir mi jornada"
            onHecho={() => setCorregidas((n) => n + 1)}
          />
        </div>
      </div>
    </Card>
  ) : null;

  const barraFecha = (
    <div className={styles.barra}>
      <label className={styles.barraEtiqueta}>
        <span>Día</span>
        {fechaControl}
      </label>
    </div>
  );

  /* ─── Lo que va en la plantilla según la pestaña ──────────────────────── */

  const enEquipo = tab === "equipo" && isManager;
  const cargandoEquipo = enEquipo && loading && cargadoPara !== dateFilter;
  let stats: ReactNode = null;
  let before: ReactNode = null;
  let toolbar: ReactNode = null;
  let contenido: ReactNode = null;
  let footer: ReactNode = null;
  let vacio = false;
  let vacioState: ModuleEmpty | undefined;

  if (enEquipo) {
    stats = (
      <StatRow ariaLabel="Resumen del día">
        <Stat
          label="En jornada"
          value={presentes}
          suffix={mapped.length ? `/ ${mapped.length}` : undefined}
          tone={presentes > 0 ? "success" : "default"}
          icon={<LoginOutlinedIcon aria-hidden="true" />}
          iconTone="success"
          hint="Con la jornada abierta"
          onClick={() => elegirEstado("PRESENTE")}
          pressed={filterEstado === "PRESENTE"}
          loading={cargandoEquipo}
        />
        <Stat
          label="Ya salieron"
          value={completos}
          icon={<LogoutOutlinedIcon aria-hidden="true" />}
          iconTone="info"
          hint="Entrada y salida registradas"
          onClick={() => elegirEstado("COMPLETO")}
          pressed={filterEstado === "COMPLETO"}
          loading={cargandoEquipo}
        />
        <Stat
          label="Sin checada"
          value={ausentes}
          tone={ausentes > 0 && !finDeSemana ? "danger" : "default"}
          icon={<PersonOffOutlinedIcon aria-hidden="true" />}
          iconTone={ausentes > 0 && !finDeSemana ? "danger" : "neutral"}
          hint={
            finDeSemana
              ? "Fin de semana: solo checa quien tiene guardia"
              : justificadas > 0
                ? `${justificadas} con falta justificada`
                : "Sin entrada registrada"
          }
          onClick={() => elegirEstado("AUSENTE")}
          pressed={filterEstado === "AUSENTE"}
          loading={cargandoEquipo}
        />
        <Stat
          label="Horas trabajadas"
          value={<LiveTotal jornadas={jornadas} />}
          icon={<ScheduleOutlinedIcon aria-hidden="true" />}
          hint="Todo tu equipo junto, en vivo"
          href={KPIS_PATH}
          loading={cargandoEquipo}
        />
      </StatRow>
    );
    before =
      miJornada || isManager || refreshError || (error && mapped.length > 0) ? (
        <div className={styles.pila}>
          {isManager ? <MotivosEquipo token={token} /> : null}
          {refreshError ? (
            <Alert
              tone="warning"
              action={
                <Button size="sm" onClick={() => void refrescar()} disabled={refrescando}>
                  Reintentar
                </Button>
              }
            >
              No se pudo actualizar; ves los datos de las {horaActualizado ?? "última carga"}. {refreshError}
            </Alert>
          ) : null}
          {error && mapped.length > 0 ? (
            <Alert tone="danger" role="alert" onDismiss={() => setError(null)}>
              {error}
            </Alert>
          ) : null}
          {miJornada}
        </div>
      ) : null;
    const chips: { key: FilterEstado; label: string; n: number; dot?: Tone }[] = [
      { key: "TODOS", label: "Todos", n: mapped.length },
      { key: "PRESENTE", label: "En jornada", n: presentes, dot: "success" },
      { key: "COMPLETO", label: "Ya salieron", n: completos, dot: "info" },
      ...(justificadas > 0 || puedeJustificar
        ? [{ key: "JUSTIFICADA" as const, label: "Falta justificada", n: justificadas, dot: "violet" as const }]
        : []),
      { key: "AUSENTE", label: "Sin checada", n: ausentes, dot: "neutral" },
    ];
    toolbar = (
      <ModuleToolbar
        search={
          <SearchInput
            placeholder="Buscar persona"
            aria-label="Buscar persona"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        }
        chips={
          <FilterChips ariaLabel="Filtrar por estado">
            {chips.map((c) => (
              <FilterChip key={c.key} active={filterEstado === c.key} count={c.n} dot={c.dot} onClick={() => setFilterEstado(c.key)}>
                {c.label}
              </FilterChip>
            ))}
          </FilterChips>
        }
        end={
          <>
            {fechaControl}
            <Button
              size="sm"
              variant="ghost"
              iconStart={<RefreshOutlinedIcon fontSize="inherit" aria-hidden="true" />}
              loading={refrescando}
              disabled={loading}
              onClick={() => void refrescar()}
            >
              Actualizar
            </Button>
            <span className={styles.vistaSwitch}>
              <ViewSwitch value={vista} onChange={setVista} views={["lista", "tablero"]} ariaLabel="Ver como" />
            </span>
          </>
        }
      />
    );
    contenido = vistaEfectiva === "lista" ? tablaEquipo : tarjetasEquipo;
    footer = (
      <ListFooter total={filtered.length} unit={filtered.length === 1 ? "persona" : "personas"}>
        {horaActualizado ? <span className={styles.actualizado}>Actualizado a las {horaActualizado}</span> : null}
      </ListFooter>
    );
    vacio = !cargandoEquipo && filtered.length === 0;
    vacioState =
      error && mapped.length === 0
        ? {
            tone: "danger",
            title: "No se pudo cargar la asistencia",
            description: error,
            action: (
              <Button variant="primary" onClick={() => void loadEquipo()}>
                Reintentar
              </Button>
            ),
          }
        : mapped.length === 0
          ? {
              icon: <GroupsOutlinedIcon fontSize="inherit" aria-hidden="true" />,
              title: "Nadie en tu equipo este día",
              description: "Cuando alguien de tu equipo registre su entrada, aparece aquí.",
            }
          : {
              icon: <GroupsOutlinedIcon fontSize="inherit" aria-hidden="true" />,
              tone: "neutral",
              title: "Nadie en este grupo",
              description: busqueda.trim() ? "Nadie coincide con la búsqueda." : "Toca «Todos» para ver a todo el equipo.",
              action: (
                <Button
                  onClick={() => {
                    setFilterEstado("TODOS");
                    setBusqueda("");
                  }}
                >
                  Ver todo el equipo
                </Button>
              ),
            };
  } else if (tab === "equipo") {
    contenido = miJornada ?? (
      <EmptyState
        icon={<GroupsOutlinedIcon fontSize="inherit" aria-hidden="true" />}
        title="Vista de equipo"
        description="Aquí aparece la asistencia de tu equipo cuando tienes personas a tu cargo."
      />
    );
  } else if (tab === "comidas") {
    before = barraFecha;
    contenido = <ComidasPanel fecha={dateFilter} />;
  } else if (tab === "rechazos" && isManager) {
    before = barraFecha;
    contenido = <ChecadasRechazadas token={token} desde={dateFilter} hasta={dateFilter} />;
  } else if (tab === "horarios" && !isManager) {
    contenido = <MiHorario token={token} />;
  } else if (tab === "horarios") {
    before = (
      <Segmented
        ariaLabel="Qué horario ver"
        items={[
          { id: "semana", label: "Por semana" },
          { id: "siempre", label: "El de siempre" },
        ]}
        value={vistaHorario}
        onChange={setVistaHorario}
      />
    );
    contenido =
      vistaHorario === "semana" ? (
        <SemanaHorarios token={token} />
      ) : (
        <HorariosEquipo
          token={token}
          personas={mapped.map((m) => ({ id: m.userId, nombre: m.nombre, puesto: m.roleName ?? m.department }))}
        />
      );
  } else if (tab === "guardias") {
    contenido = <GuardiasPanel token={token} />;
  } else if (tab === "festivos") {
    contenido = <FestivosPanel token={token} />;
  } else if (tab === "trayectoria" && canLiveGps) {
    before = (
      <div className={styles.pila}>
        {barraFecha}
        {error ? (
          <Alert
            tone="danger"
            role="alert"
            action={
              <Button size="sm" onClick={() => void loadTrayectoria()}>
                Reintentar
              </Button>
            }
          >
            {error}
          </Alert>
        ) : null}
      </div>
    );
    contenido = (
      <RecorridosDelEquipo
        token={token}
        fecha={dateFilter}
        esHoy={esHoy}
        personas={personasRecorrido}
        checadasDe={checadasDe}
        cargando={loading}
      />
    );
  }

  const pestanas: TabItem<TabId>[] = [
    {
      id: "equipo",
      label: isManager ? "Equipo del día" : "Mi jornada",
      count: isManager && cargadoPara === dateFilter ? mapped.length : undefined,
    },
    { id: "comidas", label: "Comidas" },
    // Quién intentó checar y no pudo, y el horario de cada quien: quien tiene equipo.
    ...(isManager
      ? [
          { id: "rechazos" as const, label: "Checadas rechazadas" },
        ]
      : []),
    { id: "horarios", label: isManager ? "Horarios" : "Mi horario" },
    // Mapa del equipo y recorridos: dirección, RH y cada jefe con su gente (la API recorta).
    ...(canLiveGps ? [{ id: "trayectoria" as const, label: "Recorrido del día" }] : []),
    { id: "guardias", label: "Guardias" },
    { id: "festivos", label: "Días festivos" },
  ];

  const descripcion =
    tab === "equipo"
      ? isManager
        ? "Quién llegó, a qué hora y cuánto lleva trabajando tu equipo."
        : "Tu entrada, tu salida y tus horas de hoy."
      : tab === "comidas"
        ? isManager
          ? canRegister
            ? "Tus comidas y las de tu equipo."
            : "Las comidas de tu equipo."
          : "Tus comidas del día."
        : tab === "rechazos"
          ? "Quién intentó checar y no pudo, y por qué."
          : tab === "horarios"
            ? isManager
              ? "A qué hora entra y sale cada persona, día por día."
              : "A qué hora entras y sales hoy y los próximos días."
            : tab === "guardias"
              ? "Quién trabaja cada sábado y domingo de las próximas semanas."
              : tab === "festivos"
                ? "Qué días no se labora y, en los que sí, con qué horario y quién trabaja."
                : esHoy
                  ? "Dónde está tu equipo ahora y por dónde anduvo cada quien."
                  : "Por dónde anduvo cada persona ese día.";

  /* ─── Ficha del día de una persona ────────────────────────────────────── */

  const fichaDetalle = detalle
    ? (() => {
        const m = detalle;
        const checadaEntrada = checadaDelTipo(m.attendances, "entrada");
        const mapasPropios = m.userId === user?.id && !canSeeOwnTrajectory && (m.entryMapUrl || m.exitMapUrl);
        return (
          <div className={styles.ficha}>
            <div className={styles.fichaHead}>
              <PersonaTocable foto="sola" id={m.userId} nombre={m.nombre} avatarUrl={m.avatarUrl}><Avatar name={m.nombre} avatarUrl={m.avatarUrl} size={52} /></PersonaTocable>
              <div className={styles.fichaResumen}>
                <StatusBadge label={ESTADO_META[m.estado].label} tone={ESTADO_META[m.estado].tone} />
                <span className={styles.fichaTiempo}>
                  <TiempoJornada m={m} />
                  {m.estado === "PRESENTE" ? <span className={styles.fichaPista}>trabajando, en vivo</span> : null}
                </span>
              </div>
              <ButtonLink href={`/erp/pizarra/${m.userId}`} size="sm" variant="secondary">
                Ver qué está haciendo
              </ButtonLink>
            </div>

            <div className={styles.fichaChecadas}>
              {(["entrada", "salida"] as const).map((tipo) => {
                const checada = checadaDelTipo(m.attendances, tipo);
                const hora = tipo === "entrada" ? m.checkIn : m.checkOut;
                const foto = ultimaFoto(m, tipo);
                const titulo = tipo === "entrada" ? "Entrada" : "Salida";
                return (
                  <section key={tipo} className={styles.checada} aria-label={titulo}>
                    <div className={styles.checadaTexto}>
                      <span className={styles.etiqueta}>{titulo}</span>
                      <span className={styles.checadaHora}>{horaCorta(hora)}</span>
                      <InsigniasChecada checada={checada} />
                      {puedeCorregir && checada?.id ? (
                        <Button size="sm" variant="tertiary" onClick={() => abrirCorreccion(checada, m.nombre, tipo)}>
                          Corregir hora
                        </Button>
                      ) : null}
                      {tipo === "entrada" && puedeQuitarEntrada && checada?.id && m.userId !== user?.id ? (
                        <Button
                          size="sm"
                          variant="tertiary"
                          onClick={() =>
                            abrirQuitar(checada, m.nombre, checadaDelTipo(m.attendances, "salida")?.timestamp ?? null)
                          }
                        >
                          Quitar entrada
                        </Button>
                      ) : null}
                      {tipo === "salida" && esHoy && checada?.id && m.userId !== user?.id ? (
                        <Button size="sm" variant="tertiary" onClick={() => abrirDeshacer(checada, m.nombre)}>
                          Deshacer salida
                        </Button>
                      ) : null}
                    </div>
                    {foto?.photoUrl ? (
                      <SessionImage src={resolveAssetUrl(foto.photoUrl)} alt={titulo} className={styles.checadaFoto} />
                    ) : null}
                  </section>
                );
              })}
            </div>

            <BitacoraDia token={token} userId={m.userId} fecha={dateFilter} version={versionBitacora} />

            {/* KPI «cumplimiento con uniforme»: el jefe lo marca viendo la foto de entrada. */}
            {checadaEntrada?.id ? (
              <div className={styles.uniforme}>
                <span className={styles.etiqueta}>Uniforme</span>
                <UniformeControl
                  attendanceId={checadaEntrada.id}
                  uniformeOk={checadaEntrada.uniformeOk}
                  revisadoAt={checadaEntrada.uniformeRevisadoAt}
                  editable={m.userId !== user?.id}
                  token={token}
                  onCambio={(ok, at) => actualizarUniforme(m.userId, checadaEntrada.id!, ok, at)}
                />
              </div>
            ) : null}

            {m.falta ? (
              <Alert
                tone="info"
                icon={<EventBusyOutlinedIcon fontSize="inherit" aria-hidden="true" />}
                title={`Falta justificada · ${m.falta.motivo}`}
                action={
                  puedeJustificar ? (
                    <Button size="sm" variant="ghost" onClick={() => pedirQuitarFalta(m.falta!, m.nombre)}>
                      Quitar
                    </Button>
                  ) : undefined
                }
              >
                {m.falta.justificadaPor?.nombre ? `Justificó ${m.falta.justificadaPor.nombre}` : "Justificada"}
                {" · "}
                {new Date(m.falta.justificadaAt).toLocaleString("es-MX", {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </Alert>
            ) : null}

            {/* AttendanceGpsDayPanel no se pinta en tu propia ficha sin recorrido: ahí los mapas van aparte. */}
            {mapasPropios ? (
              <div className={styles.mapas}>
                {m.entryMapUrl ? (
                  <a href={m.entryMapUrl} target="_blank" rel="noopener noreferrer" className={rec.lugar}>
                    <PlaceOutlinedIcon aria-hidden="true" />
                    Entrada en mapa
                  </a>
                ) : null}
                {m.exitMapUrl ? (
                  <a href={m.exitMapUrl} target="_blank" rel="noopener noreferrer" className={rec.lugar}>
                    <PlaceOutlinedIcon aria-hidden="true" />
                    Salida en mapa
                  </a>
                ) : null}
              </div>
            ) : null}

            {m.estado === "PRESENTE" || m.estado === "COMPLETO" ? (
              <AttendanceGpsDayPanel
                token={token}
                userId={m.userId}
                date={dateFilter}
                attendances={m.attendances}
                hasCheckIn={Boolean(m.checkIn)}
                viewerUserId={user?.id}
                canViewOwnTrajectory={canSeeOwnTrajectory}
                canViewTrajectory={canLiveGps}
              />
            ) : null}
          </div>
        );
      })()
    : null;

  const accionesDetalle =
    detalle && ((detalle.estado === "AUSENTE" && puedeJustificar) || esOtro(detalle)) ? (
      <>
        {detalle.estado === "AUSENTE" && puedeJustificar ? (
          <Button onClick={() => abrirJustificar(detalle.userId, detalle.nombre)}>Justificar falta</Button>
        ) : null}
        {esOtro(detalle) ? (
          <Button variant="primary" onClick={() => abrirRegistro(detalle.userId, detalle.nombre)}>
            Registrar checada
          </Button>
        ) : null}
      </>
    ) : undefined;

  return (
    <>
      <ModulePage
        title="Asistencia del día"
        description={descripcion}
        secondaryActions={
          <>
            <ButtonLink href={AUSENCIAS_PATH} iconStart={<EventBusyOutlinedIcon fontSize="inherit" aria-hidden="true" />}>
              Vacaciones y permisos
            </ButtonLink>
            {isManager ? (
              <ButtonLink href={KPIS_PATH} iconStart={<InsightsOutlinedIcon fontSize="inherit" aria-hidden="true" />}>
                Desempeño del equipo
              </ButtonLink>
            ) : null}
          </>
        }
        tabs={<Tabs items={pestanas} value={tab} onChange={setTab} ariaLabel="Secciones de asistencia" />}
        stats={stats}
        before={before}
        toolbar={toolbar}
        footer={enEquipo && !vacio ? footer : undefined}
        loading={cargandoEquipo}
        empty={vacio}
        emptyState={vacioState}
        card={enEquipo}
        listLabel={enEquipo ? "Equipo del día" : undefined}
      >
        {contenido}
      </ModulePage>

      <Modal
        open={detalle != null}
        onClose={() => setDetalleId(null)}
        title={detalle?.nombre ?? ""}
        description={detalle ? puestoDe(detalle) : undefined}
        size="lg"
        footer={accionesDetalle}
      >
        {fichaDetalle}
      </Modal>

      <Modal
        open={justificando != null}
        onClose={() => !guardandoFalta && setJustificando(null)}
        title="Justificar falta"
        footer={
          <>
            <Button variant="ghost" onClick={() => setJustificando(null)} disabled={guardandoFalta}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => void guardarJustificacion()}
              disabled={motivoFalta.trim().length < MOTIVO_FALTA_MINIMO}
              loading={guardandoFalta}
            >
              Justificar falta
            </Button>
          </>
        }
      >
        <div className={styles.modalCuerpo}>
          <p className={styles.modalTexto}>
            {justificando?.nombre} · {dateFilter}. El día quedará como «Falta justificada» con tu motivo; no se crea
            ninguna checada. Se avisa a la persona y a sus jefes.
          </p>
          <Field label="Motivo" required hint={`${motivoFalta.trim().length}/${MOTIVO_FALTA_MINIMO} caracteres mínimo`}>
            <Textarea
              value={motivoFalta}
              onChange={(e) => setMotivoFalta(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Ej. Cita médica con comprobante del IMSS."
            />
          </Field>
          {errorFalta ? (
            <Alert tone="danger" role="alert">
              {errorFalta}
            </Alert>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={corrigiendo != null}
        onClose={() => !guardandoCorreccion && setCorrigiendo(null)}
        title="Corregir hora de la checada"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCorrigiendo(null)} disabled={guardandoCorreccion}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => void guardarCorreccion()}
              disabled={motivoCorreccion.trim().length < MOTIVO_CORRECCION_MINIMO || !horaCorreccion}
              loading={guardandoCorreccion}
            >
              Guardar corrección
            </Button>
          </>
        }
      >
        <div className={styles.modalCuerpo}>
          <p className={styles.modalTexto}>
            {corrigiendo?.nombre} · {corrigiendo?.tipo === "entrada" ? "Entrada" : "Salida"} de las{" "}
            {corrigiendo ? horaCorta(corrigiendo.timestamp) : ""}. La checada original no se borra: queda el antes, el
            después, tu motivo y tu nombre. Se avisa a la persona y a sus jefes.
          </p>
          <Field label="Hora correcta" required>
            <DateInput type="datetime-local" value={horaCorreccion} onChange={(e) => setHoraCorreccion(e.target.value)} />
          </Field>
          <Field
            label="Motivo"
            required
            hint={`${motivoCorreccion.trim().length}/${MOTIVO_CORRECCION_MINIMO} caracteres mínimo`}
          >
            <Textarea
              value={motivoCorreccion}
              onChange={(e) => setMotivoCorreccion(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Ej. Entró a la planta a las 8:05 y el teléfono no tenía señal."
            />
          </Field>
          {errorCorreccion ? (
            <Alert tone="danger" role="alert">
              {errorCorreccion}
            </Alert>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={deshaciendo != null}
        onClose={() => !guardandoDeshacer && setDeshaciendo(null)}
        title="Deshacer la salida"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeshaciendo(null)} disabled={guardandoDeshacer}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => void guardarDeshacer()}
              disabled={motivoDeshacer.trim().length < MOTIVO_CORRECCION_MINIMO}
              loading={guardandoDeshacer}
            >
              Deshacer salida
            </Button>
          </>
        }
      >
        <div className={styles.modalCuerpo}>
          <p className={styles.modalTexto}>
            {deshaciendo?.nombre} · Salida de las {deshaciendo ? horaCorta(deshaciendo.timestamp) : ""}. Su jornada vuelve a
            quedar abierta y regresa lo que quedó «No cumplida» por esta salida. Sus relojes no se reabren: los reanuda en
            su actividad. Queda tu nombre y tu motivo, y se avisa a la persona y a sus jefes.
          </p>
          <Field
            label="Motivo"
            required
            hint={`${motivoDeshacer.trim().length}/${MOTIVO_CORRECCION_MINIMO} caracteres mínimo`}
          >
            <Textarea
              value={motivoDeshacer}
              onChange={(e) => setMotivoDeshacer(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Ej. Marcó su salida por error y siguió en la obra."
            />
          </Field>
          {errorDeshacer ? (
            <Alert tone="danger" role="alert">
              {errorDeshacer}
            </Alert>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={quitando != null}
        onClose={() => !guardandoQuitar && setQuitando(null)}
        title="Quitar la entrada"
        footer={
          <>
            <Button variant="ghost" onClick={() => setQuitando(null)} disabled={guardandoQuitar}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => void guardarQuitar()}
              disabled={motivoQuitar.trim().length < MOTIVO_CORRECCION_MINIMO || (Boolean(quitando?.salida) && !conSalida)}
              loading={guardandoQuitar}
            >
              {quitando?.salida ? "Quitar entrada y salida" : "Quitar entrada"}
            </Button>
          </>
        }
      >
        <div className={styles.modalCuerpo}>
          <p className={styles.modalTexto}>
            {quitando?.nombre} · Entrada de las {quitando ? horaCorta(quitando.timestamp) : ""}. Ese día queda sin jornada y
            deja de contar para la nómina. Queda tu nombre y tu motivo, y se avisa a la persona.
          </p>
          {quitando?.salida ? (
            <Checkbox
              checked={conSalida}
              onChange={(e) => setConSalida(e.target.checked)}
              label={`También quitar su salida de las ${horaCorta(quitando.salida)}`}
              description="Una jornada no se queda con salida y sin entrada."
            />
          ) : null}
          <Field
            label="Motivo"
            required
            hint={`${motivoQuitar.trim().length}/${MOTIVO_CORRECCION_MINIMO} caracteres mínimo`}
          >
            <Textarea
              value={motivoQuitar}
              onChange={(e) => setMotivoQuitar(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Ej. Checó en su día de descanso por error."
            />
          </Field>
          {errorQuitar ? (
            <Alert tone="danger" role="alert">
              {errorQuitar}
            </Alert>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog state={confirmFalta} onClose={() => setConfirmFalta(null)} />

      {registrandoPara ? (
        <RegistroAsistido
          token={token}
          persona={registrandoPara}
          fecha={dateFilter}
          onClose={() => setRegistrandoPara(null)}
          onRegistrada={() => {
            setVersionBitacora((v) => v + 1);
            void loadEquipo();
          }}
        />
      ) : null}
    </>
  );
}
