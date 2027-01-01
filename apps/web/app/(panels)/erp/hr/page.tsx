"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import MoreHorizRoundedIcon from "@mui/icons-material/MoreHorizRounded";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import Section from "@/components/ui/Section";
import MetricStrip from "@/components/ui/MetricStrip";
import Button from "@/components/ui/Button";
import DataTable, { Tag, type Column } from "@/components/ui/DataTable";
import InlineAlert from "@/components/ui/InlineAlert";
import Modal from "@/components/ui/Modal";
import { FormField, FormGrid } from "@/components/ui/FormField";
import FilterToolbar from "@/components/FilterToolbar";
import HrModuleRail, { type SeccionDePersonas } from "@/components/hr/HrModuleRail";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import ImportarPersonalExcel from "@/components/hr/ImportarPersonalExcel";
import { SkeletonList } from "@/components/PageState";
import { Avatar, SearchInput, Selector, SelectorFecha, buttonClass } from "@/components/base";
import { PageHead } from "@/components/base/PageHead";
import { FilterButton, FilterChip, FilterChips } from "@/components/base/ModulePage";
import { MenuFila } from "@/components/mesa-contable/piezas";
import { exportToExcel } from "@/lib/export-excel";
import ExcelExportadorDinamico from "@/components/excel/ExcelExportadorDinamico";
import { useUser } from "@/components/UserContext";
import { puedeBorrarDefinitivo } from "@/lib/borrado-definitivo";
import { buildApiUrl } from "@/lib/api-base";
import { formatApiError } from "@/lib/erp-api";
import { decidirAusencia } from "@/lib/ausencias-api";
import { getHrSectionConfig } from "@/lib/section-views";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { formatoFechaLocal } from "@/lib/fecha-calendario";
import s from "./personas.module.css";

type HrEmpleado = {
  id: number;
  nombre: string;
  email: string;
  employeeNumber?: string | null;
  avatarUrl?: string | null;
  puesto?: string | null;
  tipoContrato?: string | null;
  estadoRRHH?: string | null;
  isActive?: boolean;
  fechaIngreso?: string | null;
  fechaCreacion?: string;
  department?: { id: number; nombre: string } | null;
  role?: { id: number; nombre: string; nivelAutoridad?: number | null } | null;
  managerId?: number | null;
  manager?: { id: number; nombre: string } | null;
};

type ApiRole = { id: number; nombre: string };
type ApiDept = { id: number; nombre: string };

const TIPO_CONTRATO = ["Planta", "Honorarios", "Contratista"] as const;
const ESTADOS_RRHH = ["Activo", "Vacaciones", "Incidencia", "Baja"] as const;

/** Quien no tiene contrato anotado en su ficha; no es un valor de la base, es la falta de uno. */
const SIN_CONTRATO = "__sin";

const LEAVE_TYPE_LABEL: Record<string, string> = {
  VACATION: "Vacaciones",
  SICK: "Enfermedad",
  PERSONAL: "Personal",
  MATERNITY: "Maternidad",
  PATERNITY: "Paternidad",
  BEREAVEMENT: "Duelo",
  UNPAID: "Sin goce de sueldo",
};
const LEAVE_TYPES = Object.keys(LEAVE_TYPE_LABEL);

const LEAVE_STATUS_LABEL: Record<string, string> = {
  PENDING: "Pendiente",
  APPROVED: "Aprobado",
  REJECTED: "Rechazado",
  CANCELLED: "Cancelado",
};

const REVIEW_PERIOD_LABEL: Record<string, string> = {
  MONTHLY: "Mensual",
  QUARTERLY: "Trimestral",
  SEMI_ANNUAL: "Semestral",
  ANNUAL: "Anual",
};
const REVIEW_PERIODS = Object.keys(REVIEW_PERIOD_LABEL);

const REVIEW_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Borrador",
  SUBMITTED: "Enviada",
  ACKNOWLEDGED: "Recibida",
};

const ESTADO_VARIANT: Record<string, "positive" | "accent" | "warning" | "danger"> = {
  Activo: "positive",
  Vacaciones: "accent",
  Incidencia: "warning",
  Baja: "danger",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type LeaveRequest = {
  id: number;
  type: string;
  status: string;
  startDate: string;
  endDate: string;
  days: number;
  horaDesde?: string | null;
  horaHasta?: string | null;
  reason?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  user?: { id: number; nombre: string; email?: string } | null;
  approvedBy?: { id: number; nombre: string } | null;
  /** Lo dice la API: dirección decide todos; Recursos Humanos, todos menos el suyo. */
  puedeDecidir?: boolean;
  puedeRegresar?: boolean;
};

type PerformanceReview = {
  id: number;
  period: string;
  reviewDate: string;
  overallRating: number;
  strengths?: string | null;
  areasOfImprovement?: string | null;
  goals?: string | null;
  comments?: string | null;
  status: string;
  user?: { id: number; nombre: string } | null;
  reviewer?: { id: number; nombre: string } | null;
};

type HrDashboard = { pendingLeaves: number; approvedLeavesThisMonth: number; totalReviews: number; avgRating: number };

function isoLocal(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function tenureLabel(months: number): string {
  if (months < 1) return "Menos de 1 mes";
  if (months < 12) return `${months} ${months === 1 ? "mes" : "meses"}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = `${years} ${years === 1 ? "año" : "años"}`;
  return rest ? `${y} y ${rest} ${rest === 1 ? "mes" : "meses"}` : y;
}

/** Ingreso, permisos y evaluaciones son días de calendario: se pintan tal cual, sin pasar por la hora local. */
function shortDate(value: string): string {
  return formatoFechaLocal(value, { day: "2-digit", month: "short", year: "numeric" });
}

const HTTP_FALLBACK: Record<number, string> = {
  400: "Revisa los datos capturados.",
  401: "Tu sesión expiró. Vuelve a iniciar sesión.",
  403: "No tienes permiso para esta acción.",
  404: "No encontramos el registro.",
  409: "Ya existe un registro con esos datos.",
};

const emptyLeaveForm = { userId: "", type: "VACATION", startDate: "", endDate: "", reason: "" };
const emptyReviewForm = { userId: "", period: "ANNUAL", reviewDate: isoLocal(), overallRating: 3, strengths: "", areasOfImprovement: "", goals: "", comments: "" };

async function apiFetch(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...((init.headers as Record<string, string>) || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let msg = "";
    try {
      const parsed = JSON.parse(text)?.message;
      msg = Array.isArray(parsed) ? parsed.join(", ") : parsed || "";
    } catch {
      msg = text.trim().startsWith("<") ? "" : text;
    }
    throw new Error(msg || HTTP_FALLBACK[res.status] || "El servidor no respondió. Intenta de nuevo en unos minutos.");
  }
  if (res.status === 204) return null;
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}

const emptyCreateForm = { nombre: "", email: "", password: "", roleId: "", departmentId: "", puesto: "", tipoContrato: "Planta" as string };

const selectStyle: React.CSSProperties = { width: "100%", minHeight: "var(--ui-control-h)", padding: "7px 12px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--foreground)" };
const muted: React.CSSProperties = { fontSize: "var(--ui-text-sm)", color: "var(--text-tertiary)" };

export default function HrPage() {
  return (
    <Suspense fallback={<SkeletonList rows={6} tableLike />}>
      <Personas />
    </Suspense>
  );
}

function Personas() {
  const { user } = useUser();
  const router = useRouter();
  const cfg = useMemo(() => getHrSectionConfig(user), [user]);

  const [items, setItems] = useState<HrEmpleado[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editing, setEditing] = useState<HrEmpleado | null>(null);
  const [editForm, setEditForm] = useState<Partial<HrEmpleado>>({});
  const [editDirty, setEditDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const deferredFilter = useDeferredValue(filter);
  const [filterDept, setFilterDept] = useState("");
  // Los indicadores abren la lista ya filtrada: «?estado=Baja».
  const estadoPedido = useSearchParams().get("estado") ?? "";
  const [filterEstado, setFilterEstado] = useState(estadoPedido);
  const [filterJefe, setFilterJefe] = useState("");
  const [filterContrato, setFilterContrato] = useState("");

  const [roles, setRoles] = useState<ApiRole[]>([]);
  const [depts, setDepts] = useState<ApiDept[]>([]);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({ ...emptyCreateForm });
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [createTouched, setCreateTouched] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  // La sección vive en la dirección: «Atrás» regresa a la anterior y se puede compartir o guardar.
  const pedida = useSearchParams().get("seccion");
  const tab: SeccionDePersonas = pedida === "permisos" || pedida === "evaluaciones" ? pedida : "personas";
  const [masFiltros, setMasFiltros] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [importando, setImportando] = useState(false);

  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [leavesLoading, setLeavesLoading] = useState(false);
  const [leavesLoaded, setLeavesLoaded] = useState(false);
  const [leavesError, setLeavesError] = useState<string | null>(null);
  const [leaveStatusFilter, setLeaveStatusFilter] = useState("");
  const [leaveTypeFilter, setLeaveTypeFilter] = useState("");
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [leaveForm, setLeaveForm] = useState({ ...emptyLeaveForm });
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [leaveSaveErr, setLeaveSaveErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [reviews, setReviews] = useState<PerformanceReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewForm, setReviewForm] = useState({ ...emptyReviewForm });
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewSaveErr, setReviewSaveErr] = useState<string | null>(null);

  const fetchStaff = useCallback(async () => {
    if (!user?.token) return;
    setLoading(true);
    try {
      // Sin `limit`, el API regresa la plantilla completa en un arreglo (no paginado):
      // con `?limit=50` cualquier empresa con más de 50 personas perdía personal de la lista sin aviso.
      const [data, rolesData, deptsData] = await Promise.all([
        apiFetch("users/hr-staff", user.token),
        apiFetch("users/roles", user.token),
        apiFetch("users/departments", user.token),
      ]);
      setItems(Array.isArray(data) ? data : (data?.data ?? []));
      setRoles(Array.isArray(rolesData) ? rolesData : []);
      setDepts(Array.isArray(deptsData) ? deptsData : []);
      setLoaded(true);
      setLoadError(null);
    } catch (e) {
      setLoadError(formatApiError(e, "No se pudo cargar la plantilla."));
    } finally {
      setLoading(false);
    }
  }, [user?.token]);

  useEffect(() => { void fetchStaff(); }, [fetchStaff]);

  useEffect(() => {
    if (!cfg.canAccess) {
      router.replace("/erp/hr/attendance");
    }
  }, [cfg.canAccess, router]);

  const filtered = useMemo(() => {
    let rows = items;
    const q = deferredFilter.trim().toLowerCase();
    if (q) rows = rows.filter((e) =>
      e.nombre.toLowerCase().includes(q) ||
      e.email.toLowerCase().includes(q) ||
      (e.employeeNumber ?? "").toLowerCase().includes(q) ||
      (e.puesto ?? "").toLowerCase().includes(q) ||
      (e.department?.nombre ?? "").toLowerCase().includes(q)
    );
    if (filterDept) rows = rows.filter((e) => String(e.department?.id ?? "") === filterDept);
    if (filterEstado) {
      if (filterEstado === "activo") rows = rows.filter((e) => e.isActive !== false && e.estadoRRHH !== "Baja");
      else if (filterEstado === "baja") rows = rows.filter((e) => e.estadoRRHH === "Baja");
      else rows = rows.filter((e) => e.estadoRRHH === filterEstado);
    }
    if (filterJefe) rows = rows.filter((e) => String(e.managerId ?? e.manager?.id ?? "") === filterJefe);
    if (filterContrato) rows = rows.filter((e) => (e.tipoContrato || SIN_CONTRATO) === filterContrato);
    return rows;
  }, [items, deferredFilter, filterDept, filterEstado, filterJefe, filterContrato]);

  const jefesOpciones = useMemo(() => {
    const map = new Map<number, string>();
    for (const e of items) {
      const id = e.managerId ?? e.manager?.id;
      const nombre = e.manager?.nombre;
      if (id != null && nombre) map.set(id, nombre);
      else if (id != null && !map.has(id)) {
        const jefe = items.find((x) => x.id === id);
        if (jefe) map.set(id, jefe.nombre);
      }
    }
    return Array.from(map.entries()).map(([id, nombre]) => ({ value: String(id), label: nombre })).sort((a, b) => a.label.localeCompare(b.label));
  }, [items]);

  const stats = useMemo(() => {
    let vac = 0, incidencias = 0, honorarios = 0, sinContrato = 0;
    for (const e of items) {
      if (e.estadoRRHH === "Vacaciones") vac++;
      if (e.estadoRRHH === "Incidencia") incidencias++;
      if (e.tipoContrato === "Honorarios") honorarios++;
      if (!e.tipoContrato) sinContrato++;
    }
    return { total: items.length, vac, incidencias, honorarios, sinContrato };
  }, [items]);

  // Cada ficha es una pregunta sola: al elegir una se quita la otra, pero se conservan área y jefe.
  const elegirFicha = (estado: string, contrato: string) => { setFilterEstado(estado); setFilterContrato(contrato); };
  const fichas: Array<{ texto: string; cuenta: number; estado: string; contrato: string; aviso?: boolean }> = [
    { texto: "Todas", cuenta: stats.total, estado: "", contrato: "" },
    { texto: "Sin contrato", cuenta: stats.sinContrato, estado: "", contrato: SIN_CONTRATO, aviso: true },
    { texto: "De vacaciones", cuenta: stats.vac, estado: "Vacaciones", contrato: "" },
    { texto: "Con incidencia", cuenta: stats.incidencias, estado: "Incidencia", contrato: "", aviso: true },
    { texto: "Por honorarios", cuenta: stats.honorarios, estado: "", contrato: "Honorarios" },
  ];
  const enFicha = fichas.some((f) => f.estado === filterEstado && f.contrato === filterContrato);
  const filtrosDeMas = [filterDept, filterJefe, ...(enFicha ? [] : [filterEstado, filterContrato])].filter(Boolean).length;
  const quitarFiltros = () => { setFilter(""); setFilterDept(""); setFilterEstado(""); setFilterJefe(""); setFilterContrato(""); };

  const openEdit = (e: HrEmpleado) => {
    setEditing(e);
    setSaveErr(null);
    setEditDirty(false);
    setEditForm({
      puesto: e.puesto ?? "",
      tipoContrato: e.tipoContrato ?? "Planta",
      estadoRRHH: e.estadoRRHH ?? "Activo",
      isActive: e.isActive !== false,
      fechaIngreso: e.fechaIngreso ? e.fechaIngreso.slice(0, 10) : "",
    });
  };

  const patchEdit = (patch: Partial<HrEmpleado>) => {
    setEditForm((f) => ({ ...f, ...patch }));
    setEditDirty(true);
  };

  const saveEdit = async () => {
    if (!editing || !user?.token) return;
    setSaving(true);
    setSaveErr(null);
    try {
      await apiFetch(`users/${editing.id}/hr`, user.token, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });
      setItems((prev) => prev.map((i) => (i.id === editing.id ? { ...i, ...editForm } : i)));
      setEditing(null);
    } catch (e) {
      setSaveErr(formatApiError(e, "No se pudieron guardar los cambios."));
    } finally {
      setSaving(false);
    }
  };

  const applyToggleActive = async (e: HrEmpleado) => {
    if (!user?.token) return;
    const next = e.isActive === false;
    setBusyId(`emp-${e.id}`);
    try {
      await apiFetch(`users/${e.id}/hr`, user.token, {
        method: "PATCH",
        body: JSON.stringify({ isActive: next, estadoRRHH: next ? "Activo" : "Baja" }),
      });
      setItems((prev) => prev.map((i) => i.id === e.id ? { ...i, isActive: next, estadoRRHH: next ? "Activo" : "Baja" } : i));
    } catch (err) {
      setActionErr(formatApiError(err, next ? "No se pudo reactivar a la persona." : "No se pudo dar de baja a la persona."));
    } finally {
      setBusyId(null);
    }
  };

  const toggleActive = (e: HrEmpleado) => {
    if (e.isActive === false) {
      void applyToggleActive(e);
      return;
    }
    setConfirmState({
      title: "Dar de baja",
      message: `${e.nombre} quedará con estado «Baja» y su cuenta se desactivará. Podrás reactivarla después.`,
      confirmLabel: "Dar de baja",
      fn: () => applyToggleActive(e),
    });
  };

  const openCreate = () => { setCreateForm({ ...emptyCreateForm }); setCreateErr(null); setCreateTouched(false); setCreating(true); };

  const createErrors = useMemo(() => {
    const errs: Partial<Record<keyof typeof emptyCreateForm, string>> = {};
    if (!createForm.nombre.trim()) errs.nombre = "Escribe el nombre completo.";
    if (!createForm.email.trim()) errs.email = "Escribe el correo.";
    else if (!EMAIL_PATTERN.test(createForm.email.trim())) errs.email = "El correo no parece válido.";
    if (!createForm.password) errs.password = "Asigna una contraseña temporal.";
    else if (createForm.password.length < 8) errs.password = "Debe tener al menos 8 caracteres.";
    if (!createForm.roleId) errs.roleId = "Elige un rol.";
    if (!createForm.departmentId) errs.departmentId = "Elige un departamento.";
    return errs;
  }, [createForm]);

  const submitCreate = async () => {
    if (!user?.token) return;
    setCreateTouched(true);
    if (Object.keys(createErrors).length > 0) {
      setCreateErr("Completa los campos marcados.");
      return;
    }
    setSaving(true);
    setCreateErr(null);
    try {
      const created = await apiFetch("users", user.token, {
        method: "POST",
        body: JSON.stringify({
          nombre: createForm.nombre,
          email: createForm.email,
          password: createForm.password,
          roleId: Number(createForm.roleId),
          departmentId: Number(createForm.departmentId),
          puesto: createForm.puesto || undefined,
          tipoContrato: createForm.tipoContrato,
        }),
      });
      if (created) setItems((prev) => [created, ...prev]);
      setCreating(false);
    } catch (e) {
      setCreateErr(formatApiError(e, "No se pudo dar de alta a la persona."));
    } finally {
      setSaving(false);
    }
  };

  const deleteEmpleado = (e: HrEmpleado) => {
    if (!user?.token) return;
    setConfirmState({
      title: "Eliminar persona",
      message: `Se eliminará permanentemente a ${e.nombre} (${e.email}). Esta acción no se puede deshacer. Si solo dejó de trabajar aquí, usa «Dar de baja».`,
      confirmLabel: "Eliminar",
      fn: async () => {
        try {
          await apiFetch(`users/${e.id}`, user.token, { method: "DELETE" });
          setItems((prev) => prev.filter((i) => i.id !== e.id));
        } catch (err) {
          setActionErr(formatApiError(err, "No se pudo eliminar a la persona."));
        }
      },
    });
  };

  // ── Solicitudes de permiso ──────────────────────────────────────────
  const loadLeaves = useCallback(async () => {
    if (!user?.token) return;
    setLeavesLoading(true);
    try {
      const qs = new URLSearchParams();
      if (leaveStatusFilter) qs.set("status", leaveStatusFilter);
      if (leaveTypeFilter) qs.set("type", leaveTypeFilter);
      const data = await apiFetch(`hr/leaves?${qs}`, user.token);
      setLeaves(Array.isArray(data) ? data : (data?.data ?? []));
      setLeavesLoaded(true);
      setLeavesError(null);
    } catch (e) {
      setLeavesError(formatApiError(e, "No se pudieron cargar las solicitudes de permiso."));
    } finally {
      setLeavesLoading(false);
    }
  }, [user?.token, leaveStatusFilter, leaveTypeFilter]);

  const leaveRangeError = leaveForm.startDate && leaveForm.endDate && leaveForm.endDate < leaveForm.startDate
    ? "La fecha de fin no puede ser anterior al inicio."
    : null;

  const saveLeave = async () => {
    if (!user?.token || !leaveForm.userId || !leaveForm.startDate || !leaveForm.endDate) {
      setLeaveSaveErr("Elige a la persona y las fechas de inicio y fin.");
      return;
    }
    if (leaveRangeError) {
      setLeaveSaveErr(leaveRangeError);
      return;
    }
    setLeaveSaving(true);
    setLeaveSaveErr(null);
    try {
      const created = await apiFetch("hr/leaves", user.token, {
        method: "POST",
        body: JSON.stringify({
          userId: Number(leaveForm.userId),
          type: leaveForm.type,
          startDate: leaveForm.startDate,
          endDate: leaveForm.endDate,
          reason: leaveForm.reason.trim() || undefined,
        }),
      });
      setLeaves((prev) => [created, ...prev]);
      setShowLeaveForm(false);
      setLeaveForm({ ...emptyLeaveForm });
    } catch (e) {
      setLeaveSaveErr(formatApiError(e, "No se pudo crear la solicitud."));
    } finally {
      setLeaveSaving(false);
    }
  };

  const approveLeave = async (leave: LeaveRequest) => {
    if (!user?.token) return;
    setBusyId(`leave-${leave.id}`);
    try {
      await decidirAusencia(user.token, leave.id, true);
      await loadLeaves();
    } catch (e) {
      setActionErr(formatApiError(e, "No se pudo aprobar la solicitud."));
    } finally {
      setBusyId(null);
    }
  };

  const [pedirRegreso, setPedirRegreso] = useState<PedirTextoEstado | null>(null);
  /** Regresar a pendiente un permiso ya decidido (20-12): RH, dirección o quien lo decidió en 24 h; la API lo revisa. */
  const regresarLeave = (leave: LeaveRequest) => {
    setActionErr(null);
    setPedirRegreso({
      titulo: "Regresar a pendiente",
      etiqueta: "Motivo",
      descripcion: `El permiso de ${leave.user?.nombre ?? "esta persona"} vuelve a esperar decisión y se le avisa. Queda en la bitácora con tu nombre.`,
      confirmar: "Regresar a pendiente",
      minimo: 10,
      peligro: true,
      fn: async (motivo) => {
        if (!user?.token) return;
        await apiFetch(`hr/leaves/${leave.id}/regresar`, user.token, {
          method: "POST",
          body: JSON.stringify({ motivo }),
        });
        await loadLeaves();
      },
    });
  };

  const rejectLeave = (leave: LeaveRequest) => {
    setActionErr(null);
    setPedirRegreso({
      titulo: "Rechazar permiso",
      etiqueta: "Motivo",
      descripcion: `Se le avisa a ${leave.user?.nombre ?? "esta persona"} con el motivo que escribas.`,
      confirmar: "Rechazar",
      minimo: 3,
      peligro: true,
      fn: async (motivo) => {
        if (!user?.token) return;
        await decidirAusencia(user.token, leave.id, false, motivo);
        await loadLeaves();
      },
    });
  };

  // ── Evaluaciones de desempeño ─────────────────────────────────────────
  const loadReviews = useCallback(async () => {
    if (!user?.token) return;
    setReviewsLoading(true);
    try {
      const data = await apiFetch("hr/reviews", user.token);
      setReviews(Array.isArray(data) ? data : (data?.data ?? []));
      setReviewsLoaded(true);
      setReviewsError(null);
    } catch (e) {
      setReviewsError(formatApiError(e, "No se pudieron cargar las evaluaciones."));
    } finally {
      setReviewsLoading(false);
    }
  }, [user?.token]);

  const ratingError = reviewForm.overallRating < 1 || reviewForm.overallRating > 5 || Number.isNaN(reviewForm.overallRating)
    ? "La calificación va de 1 a 5."
    : null;

  const saveReview = async () => {
    if (!user?.token || !reviewForm.userId || !reviewForm.reviewDate) {
      setReviewSaveErr("Elige a la persona y la fecha de evaluación.");
      return;
    }
    if (ratingError) {
      setReviewSaveErr(ratingError);
      return;
    }
    setReviewSaving(true);
    setReviewSaveErr(null);
    try {
      const created = await apiFetch("hr/reviews", user.token, {
        method: "POST",
        body: JSON.stringify({
          userId: Number(reviewForm.userId),
          period: reviewForm.period,
          reviewDate: reviewForm.reviewDate,
          overallRating: Number(reviewForm.overallRating),
          strengths: reviewForm.strengths.trim() || undefined,
          areasOfImprovement: reviewForm.areasOfImprovement.trim() || undefined,
          goals: reviewForm.goals.trim() || undefined,
          comments: reviewForm.comments.trim() || undefined,
        }),
      });
      setReviews((prev) => [created, ...prev]);
      setShowReviewForm(false);
      setReviewForm({ ...emptyReviewForm, reviewDate: isoLocal() });
    } catch (e) {
      setReviewSaveErr(formatApiError(e, "No se pudo crear la evaluación."));
    } finally {
      setReviewSaving(false);
    }
  };

  const submitReview = async (review: PerformanceReview) => {
    if (!user?.token) return;
    setBusyId(`review-${review.id}`);
    try {
      const updated = await apiFetch(`hr/reviews/${review.id}/submit`, user.token, { method: "PATCH" });
      setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, ...updated } : r)));
    } catch (e) {
      setActionErr(formatApiError(e, "No se pudo enviar la evaluación."));
    } finally {
      setBusyId(null);
    }
  };

  const acknowledgeReview = async (review: PerformanceReview) => {
    if (!user?.token) return;
    setBusyId(`review-${review.id}`);
    try {
      const updated = await apiFetch(`hr/reviews/${review.id}/acknowledge`, user.token, { method: "PATCH" });
      setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, ...updated } : r)));
    } catch (e) {
      setActionErr(formatApiError(e, "No se pudo confirmar la evaluación."));
    } finally {
      setBusyId(null);
    }
  };

  useEffect(() => {
    if (tab === "permisos") void loadLeaves();
  }, [tab, loadLeaves]);

  // Precarga silenciosa para el contador de pendientes en la pestaña.
  useEffect(() => {
    if (user?.token) void loadLeaves();
  }, [user?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (tab === "evaluaciones") void loadReviews();
  }, [tab, loadReviews]);

  const leaveStats = useMemo(() => {
    let pending = 0, approved = 0, rejected = 0;
    for (const l of leaves) {
      if (l.status === "PENDING") pending++;
      else if (l.status === "APPROVED") approved++;
      else if (l.status === "REJECTED") rejected++;
    }
    return { pending, approved, rejected };
  }, [leaves]);
  const pendingLeavesCount = leaveStats.pending;
  // Sin una sola solicitud, ni tres ceros ni filtros: basta el aviso. Con un filtro puesto se quedan, para poder quitarlo.
  const hayPermisos = leavesLoaded && (leaves.length > 0 || Boolean(leaveStatusFilter || leaveTypeFilter));

  const enTelefono = useAnchoMenorQue(768);
  // Con la tableta parada la antigüedad partía el puesto en tres renglones; está en la ficha.
  const enTableta = useAnchoMenorQue(1000);
  const puestoDe = (e: HrEmpleado) => e.puesto || e.role?.nombre || "Sin puesto";
  const situacionDe = (e: HrEmpleado) => (e.isActive === false && e.estadoRRHH !== "Baja" ? "Cuenta apagada" : e.estadoRRHH ?? "Activo");
  // Un renglón por persona. La situación solo se dice cuando no es la normal; número y correo están en su ficha.
  const columns: Column<HrEmpleado>[] = [
    {
      key: "nombre", label: "Persona",
      render: (e) => (
        <div className={s.persona}>
          <Avatar url={e.avatarUrl} name={e.nombre} size={28} />
          <Link href={`/erp/hr/${e.id}`} title={[e.employeeNumber, e.email].filter(Boolean).join(" · ")}>{e.nombre}</Link>
          {situacionDe(e) !== "Activo" && (
            <Tag size="sm" dot variant={ESTADO_VARIANT[e.estadoRRHH ?? ""] ?? "default"}>{situacionDe(e)}</Tag>
          )}
        </div>
      ),
    },
    { key: "puesto", label: "Puesto", render: (e) => <span className={e.puesto || e.role?.nombre ? s.puesto : s.gris} title={puestoDe(e)}>{puestoDe(e)}</span> },
    { key: "area", label: "Área", render: (e) => e.department?.nombre ?? <span className={s.gris}>Sin área</span> },
    {
      key: "tipoContrato", label: "Contrato", width: 120,
      render: (e) => e.tipoContrato || <span className={s.falta}>Falta</span>,
    },
    {
      key: "fechaIngreso", label: "Antigüedad", width: 160,
      render: (e) => {
        const d = e.fechaIngreso ?? e.fechaCreacion;
        if (!d) return <span className={s.gris}>Sin fecha</span>;
        const months = Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / (1000 * 60 * 60 * 24 * 30.44)));
        return (
          <span className={s.unRenglon} title={`${e.fechaIngreso ? "Ingresó" : "Dada de alta en el sistema"} el ${shortDate(d)}`}>
            {tenureLabel(months)}
          </span>
        );
      },
    },
    {
      key: "acciones", label: <span className="ui-sr-only">Acciones</span>, align: "right", width: 60,
      render: (e) => (
        <div className={s.menu}><MenuFila
          etiqueta={`Acciones de ${e.nombre}`}
          opciones={[
            { texto: "Editar ficha", onElegir: () => openEdit(e) },
            ...(cfg.canEdit ? [{ texto: e.isActive === false ? "Reactivar" : "Dar de baja", onElegir: () => toggleActive(e) }] : []),
            ...(cfg.canEdit && puedeBorrarDefinitivo(user) ? [{ texto: "Eliminar", onElegir: () => deleteEmpleado(e) }] : []),
          ]}
        /></div>
      ),
    },
  ];

  const leaveColumns: Column<LeaveRequest>[] = [
    { key: "user", label: "Persona", render: (l) => (
      <div>
        <div style={{ fontWeight: 700, fontSize: "var(--ui-text-sm)" }}><PersonaTocable id={l.user?.id} nombre={l.user?.nombre ?? "Sin asignar"}>{l.user?.nombre ?? "Sin asignar"}</PersonaTocable></div>
        <div style={muted}>{LEAVE_TYPE_LABEL[l.type] ?? "Otro"}</div>
      </div>
    ) },
    { key: "range", label: "Fechas", render: (l) => (
      <div style={{ fontSize: "var(--ui-text-sm)", fontVariantNumeric: "tabular-nums" }}>
        {l.startDate.slice(0, 10) === l.endDate.slice(0, 10) ? shortDate(l.startDate) : `${shortDate(l.startDate)} – ${shortDate(l.endDate)}`}
        {l.horaDesde && l.horaHasta ? <div style={muted}>De {l.horaDesde} a {l.horaHasta}</div> : null}
      </div>
    ), width: 210 },
    { key: "days", label: "Días", render: (l) => l.horaDesde && l.horaHasta
      ? <span style={muted}>Horas</span>
      : <strong style={{ fontSize: "var(--ui-text-sm)", fontVariantNumeric: "tabular-nums" }}>{l.days}</strong>, width: 70, numeric: true, align: "right" },
    { key: "reason", label: "Motivo", render: (l) => l.reason ? <span style={{ fontSize: "var(--ui-text-sm)" }}>{l.reason}</span> : <span style={muted}>Sin motivo</span> },
    { key: "status", label: "Estado", width: 300, render: (l) => (
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Tag size="sm" dot variant={l.status === "APPROVED" ? "positive" : l.status === "REJECTED" ? "danger" : l.status === "CANCELLED" ? "neutral" : "warning"}>
          {LEAVE_STATUS_LABEL[l.status] ?? "Sin estado"}
        </Tag>
        {l.puedeDecidir && (
          <>
            <Button size="sm" variant="secondary" loading={busyId === `leave-${l.id}`} onClick={() => void approveLeave(l)}>Aprobar</Button>
            <Button size="sm" variant="ghost" onClick={() => rejectLeave(l)}>Rechazar</Button>
          </>
        )}
        {l.puedeRegresar && (
          <Button size="sm" variant="ghost" onClick={() => regresarLeave(l)}>Regresar</Button>
        )}
      </div>
    ) },
  ];

  const reviewColumns: Column<PerformanceReview>[] = [
    { key: "user", label: "Persona", render: (r) => (
      <div>
        <div style={{ fontWeight: 700, fontSize: "var(--ui-text-sm)" }}><PersonaTocable id={r.user?.id} nombre={r.user?.nombre ?? "Sin asignar"}>{r.user?.nombre ?? "Sin asignar"}</PersonaTocable></div>
        <div style={muted}>Evaluó: {r.reviewer?.nombre ?? "Sin registrar"}</div>
      </div>
    ) },
    { key: "period", label: "Periodo", render: (r) => (
      <div>
        <Tag size="sm" variant="default">{REVIEW_PERIOD_LABEL[r.period] ?? "Otro"}</Tag>
        <div style={{ ...muted, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{shortDate(r.reviewDate)}</div>
      </div>
    ), width: 150 },
    { key: "overallRating", label: "Calificación", render: (r) => {
      const rounded = Math.max(0, Math.min(5, Math.round(r.overallRating)));
      return (
        <span
          aria-label={`${r.overallRating} de 5`}
          style={{ fontSize: "var(--ui-text-sm)", fontWeight: 700, color: r.overallRating >= 4 ? "var(--success)" : r.overallRating >= 3 ? "var(--text-primary)" : "var(--danger)" }}
        >
          <span aria-hidden="true">{"★".repeat(rounded)}{"☆".repeat(5 - rounded)}</span>{" "}
          <span style={{ fontWeight: 500, color: "var(--text-tertiary)", fontVariantNumeric: "tabular-nums" }}>{r.overallRating}</span>
        </span>
      );
    }, width: 160 },
    { key: "status", label: "Estado", width: 260, render: (r) => (
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Tag size="sm" dot variant={r.status === "ACKNOWLEDGED" ? "positive" : r.status === "SUBMITTED" ? "accent" : "default"}>
          {REVIEW_STATUS_LABEL[r.status] ?? "Sin estado"}
        </Tag>
        {r.status === "DRAFT" && cfg.canEdit && (
          <Button size="sm" variant="secondary" loading={busyId === `review-${r.id}`} onClick={() => void submitReview(r)}>Enviar</Button>
        )}
        {r.status === "SUBMITTED" && (
          <Button size="sm" variant="secondary" loading={busyId === `review-${r.id}`} onClick={() => void acknowledgeReview(r)}>Confirmar recibido</Button>
        )}
      </div>
    ) },
  ];

  const exportarSinFormato = () => exportToExcel(filtered, [
                { key: "nombre", label: "Nombre" },
                { key: "email", label: "Correo" },
                { key: "puesto", label: "Puesto" },
                { key: "department", label: "Área", format: (v) => (v as HrEmpleado["department"])?.nombre ?? "—" },
                { key: "estadoRRHH", label: "Situación" },
                { key: "tipoContrato", label: "Contrato" },
                { key: "manager", label: "Jefe", format: (v) => (v as HrEmpleado["manager"])?.nombre ?? "—" },
              ], "plantilla");

  if (!cfg.canAccess) return null;

  const initialLoading = loading && !loaded;
  const createDirty = Object.entries(createForm).some(([k, v]) => v !== (emptyCreateForm as Record<string, string>)[k]);
  const createFieldErr = (k: keyof typeof emptyCreateForm) => (createTouched ? createErrors[k] ?? null : null);
  const leaveDirty = Object.entries(leaveForm).some(([k, v]) => v !== (emptyLeaveForm as Record<string, string>)[k]);
  const reviewDirty = Boolean(reviewForm.userId || reviewForm.strengths || reviewForm.areasOfImprovement || reviewForm.goals || reviewForm.comments);
  const staffOptions = items.map((emp) => <option key={emp.id} value={emp.id}>{emp.nombre}</option>);

  return (
    <>
      <PageHead
        className={s.cabeza}
        area={null}
        title={cfg.title}
        density="ops"
        actions={
          <>
            {!enTelefono && tab === "personas" && loaded && filtered.length > 0 && (
              <Button variant="secondary" onClick={() => setExportando(true)}>Exportar</Button>
            )}
            {/* Las altas viven en «Personas»; en las demás secciones manda la acción de esa sección. */}
            {tab === "personas" && cfg.canCreate && (
              <Button variant="primary" iconLeft={enTelefono ? "+" : undefined} onClick={openCreate}>{enTelefono ? "Alta" : "Alta de personal"}</Button>
            )}
            {tab === "personas" && (
              <Desplegable boton={<MoreHorizRoundedIcon fontSize="small" />} etiqueta="Más opciones de Personas" claseBoton={buttonClass("secondary", { icon: true })}>
                {(cerrar) => (
                  <>
                    {enTelefono && loaded && filtered.length > 0 ? <OpcionDeMenu onClick={() => (cerrar(), setExportando(true))}>Exportar Excel</OpcionDeMenu> : null}
                    {!enTelefono && loaded && filtered.length > 0 ? <OpcionDeMenu onClick={() => (cerrar(), exportarSinFormato())}>Excel sin formato</OpcionDeMenu> : null}
                    {!enTelefono && user?.token ? <OpcionDeMenu onClick={() => (cerrar(), setImportando(true))}>Importar Excel de personal</OpcionDeMenu> : null}
                    <OpcionDeMenu onClick={() => (cerrar(), void fetchStaff())}>Actualizar</OpcionDeMenu>
                  </>
                )}
              </Desplegable>
            )}
          </>
        }
      />

      <HrModuleRail seccion={tab} permisosPorAprobar={pendingLeavesCount} />

      {actionErr && (
        <InlineAlert
          variant="danger"
          message={actionErr}
          onDismiss={() => setActionErr(null)}
          style={{ marginBottom: 12 }}
        />
      )}

      {tab === "personas" && (
        <>
          {loaded && loadError && (
            <InlineAlert
              variant="warning"
              title="No se pudo actualizar"
              message={`${loadError} Mostramos la última información cargada.`}
              action={<Button size="sm" variant="secondary" onClick={() => void fetchStaff()}>Reintentar</Button>}
              style={{ marginBottom: 12 }}
            />
          )}

          <div className={s.barra}>
            <div className={s.busca}>
              <SearchInput value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Nombre, puesto o área" aria-label="Buscar en la plantilla" />
            </div>
            <FilterChips ariaLabel="Qué personas ver" className={s.fichas}>
              {/* Una ficha en cero no se pinta: no encontraría a nadie. */}
              {fichas.map((f) => (
                <FilterChip
                  key={f.texto}
                  active={f.estado === filterEstado && f.contrato === filterContrato}
                  count={loaded ? f.cuenta : f.estado || f.contrato ? 0 : undefined}
                  dot={f.aviso ? "warning" : undefined}
                  onClick={() => elegirFicha(f.estado, f.contrato)}
                >
                  {f.texto}
                </FilterChip>
              ))}
            </FilterChips>
            <FilterButton className={s.masFiltros} label={enTelefono ? "Filtros" : "Más filtros"} count={filtrosDeMas} expanded={masFiltros} onClick={() => setMasFiltros((v) => !v)} />
          </div>

          {masFiltros && (
          <FilterToolbar
            selects={[
              ...(depts.length > 0 ? [{
                label: "Área",
                value: filterDept,
                onChange: setFilterDept,
                options: depts.map((d) => ({ value: String(d.id), label: d.nombre })),
                allowAll: true,
              }] : []),
              {
                label: "Situación",
                value: filterEstado,
                onChange: setFilterEstado,
                options: [
                  { value: "activo", label: "Activas" },
                  { value: "Vacaciones", label: "De vacaciones" },
                  { value: "Incidencia", label: "Con incidencia" },
                  { value: "Baja", label: "Dadas de baja" },
                ],
                allowAll: true,
              },
              {
                label: "Contrato",
                value: filterContrato,
                onChange: setFilterContrato,
                options: [...TIPO_CONTRATO.map((t) => ({ value: t as string, label: t as string })), { value: SIN_CONTRATO, label: "Sin contrato" }],
                allowAll: true,
              },
              ...(jefesOpciones.length > 0 ? [{
                label: "Jefe",
                value: filterJefe,
                onChange: setFilterJefe,
                options: jefesOpciones,
                allowAll: true,
              }] : []),
            ]}
            onClear={quitarFiltros}
            resultCount={loaded ? filtered.length : null}
          />
          )}

          <Section>
            {initialLoading && <SkeletonList rows={6} tableLike />}
            {!loaded && !loading && loadError && (
              <InlineAlert
                variant="danger"
                title="No se pudo cargar la plantilla"
                message={loadError}
                action={<Button size="sm" variant="secondary" onClick={() => void fetchStaff()}>Reintentar</Button>}
              />
            )}
            {loaded && enTelefono && filtered.length > 0 && (
              <ul className={s.lista} aria-label="Plantilla de personal">
                {filtered.map((e) => (
                  <li key={e.id}>
                    <Link className={s.renglon} href={`/erp/hr/${e.id}`}>
                      <Avatar url={e.avatarUrl} name={e.nombre} size={36} />
                      <span className={s.quien}>
                        <strong>{e.nombre}</strong>
                        <span>{puestoDe(e)}</span>
                      </span>
                      {situacionDe(e) !== "Activo" ? <span className={s.nota}>{situacionDe(e)}</span> : !e.tipoContrato ? <span className={`${s.nota} ${s.falta}`}>Sin contrato</span> : null}
                      <ChevronRightRoundedIcon fontSize="small" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {loaded && !(enTelefono && filtered.length > 0) && (
              <DataTable
                columns={enTableta ? columns.filter((c) => c.key !== "fechaIngreso") : columns}
                rows={filtered}
                rowKey={(e) => e.id}
                onRowClick={(e) => router.push(`/erp/hr/${e.id}`)}
                ariaLabel="Plantilla de personal"
                density="compact"
                emptyTitle={items.length === 0 ? "Aún no hay personas registradas" : "Nadie coincide con los filtros"}
                emptyDescription={items.length === 0 ? "Da de alta a la primera persona para empezar." : "Prueba con otro nombre o quita los filtros."}
                emptyAction={items.length === 0 && cfg.canCreate
                  ? <Button size="sm" variant="secondary" onClick={openCreate}>Alta de personal</Button>
                  : items.length > 0
                    ? <Button size="sm" variant="secondary" onClick={quitarFiltros}>Quitar filtros</Button>
                    : undefined}
              />
            )}
          </Section>
        </>
      )}

      {tab === "permisos" && (
        <Section
          title="Solicitudes de permiso"
          actions={cfg.canCreate ? (
            <Button variant="primary" size="sm" iconLeft="+" onClick={() => { setLeaveForm({ ...emptyLeaveForm }); setLeaveSaveErr(null); setShowLeaveForm(true); }}>
              Nueva solicitud
            </Button>
          ) : undefined}
        >
          {hayPermisos && (
            <MetricStrip
              ariaLabel="Resumen de permisos"
              metrics={[
                { label: "Por aprobar", value: leaveStats.pending, tone: leaveStats.pending > 0 ? "warning" : "success", onClick: () => setLeaveStatusFilter("PENDING") },
                { label: "Aprobados", value: leaveStats.approved, tone: "success", onClick: () => setLeaveStatusFilter("APPROVED") },
                { label: "Rechazados", value: leaveStats.rejected, onClick: () => setLeaveStatusFilter("REJECTED") },
              ]}
            />
          )}
          {hayPermisos && <div style={{ marginTop: 14 }}>
            <FilterToolbar
              selects={[
                {
                  label: "Estado",
                  value: leaveStatusFilter,
                  onChange: setLeaveStatusFilter,
                  options: Object.entries(LEAVE_STATUS_LABEL).map(([value, label]) => ({ value, label })),
                  allowAll: true,
                },
                {
                  label: "Tipo",
                  value: leaveTypeFilter,
                  onChange: setLeaveTypeFilter,
                  options: LEAVE_TYPES.map((t) => ({ value: t, label: LEAVE_TYPE_LABEL[t] })),
                  allowAll: true,
                },
              ]}
              onClear={() => { setLeaveStatusFilter(""); setLeaveTypeFilter(""); }}
              resultCount={leavesLoaded ? leaves.length : null}
            />
          </div>}
          {leavesError && (
            <InlineAlert
              variant={leavesLoaded ? "warning" : "danger"}
              title={leavesLoaded ? "No se pudo actualizar" : "No se pudieron cargar los permisos"}
              message={leavesLoaded ? `${leavesError} Mostramos la última información cargada.` : leavesError}
              action={<Button size="sm" variant="secondary" onClick={() => void loadLeaves()}>Reintentar</Button>}
              style={{ marginBottom: 12 }}
            />
          )}
          {leavesLoading && !leavesLoaded ? (
            <SkeletonList rows={4} tableLike />
          ) : leavesLoaded ? (
            <DataTable
              columns={leaveColumns}
              rows={leaves}
              rowKey={(l) => l.id}
              ariaLabel="Solicitudes de permiso"
              emptyTitle="Sin solicitudes"
              emptyDescription={leaveStatusFilter || leaveTypeFilter ? "No hay solicitudes con estos filtros." : "Aún no se ha registrado ninguna solicitud de permiso."}
            />
          ) : null}
        </Section>
      )}

      {tab === "evaluaciones" && (
        <Section
          title="Evaluaciones de desempeño"
          actions={cfg.canCreate ? (
            <Button variant="primary" size="sm" iconLeft="+" onClick={() => { setReviewForm({ ...emptyReviewForm, reviewDate: isoLocal() }); setReviewSaveErr(null); setShowReviewForm(true); }}>
              Nueva evaluación
            </Button>
          ) : undefined}
        >
          {reviewsError && (
            <InlineAlert
              variant={reviewsLoaded ? "warning" : "danger"}
              title={reviewsLoaded ? "No se pudo actualizar" : "No se pudieron cargar las evaluaciones"}
              message={reviewsLoaded ? `${reviewsError} Mostramos la última información cargada.` : reviewsError}
              action={<Button size="sm" variant="secondary" onClick={() => void loadReviews()}>Reintentar</Button>}
              style={{ marginBottom: 12 }}
            />
          )}
          {reviewsLoading && !reviewsLoaded ? (
            <SkeletonList rows={4} tableLike />
          ) : reviewsLoaded ? (
            <DataTable
              columns={reviewColumns}
              rows={reviews}
              rowKey={(r) => r.id}
              ariaLabel="Evaluaciones de desempeño"
              emptyTitle="Sin evaluaciones"
              emptyDescription="Registra la primera evaluación de desempeño."
            />
          ) : null}
        </Section>
      )}

      {exportando && (
        <ExcelExportadorDinamico
                onCerrar={() => setExportando(false)}
                preferenciaKey="nx-excel-cols-hr-plantilla"
                titulo="Plantilla de personal"
                filename="plantilla-rh"
                rows={filtered.map((e) => ({
                  fecha: (e.fechaIngreso ?? e.fechaCreacion ?? "").toString().slice(0, 10),
                  nombre: e.nombre,
                  email: e.email,
                  puesto: e.puesto ?? "",
                  area: e.department?.nombre ?? "",
                  estado: e.estadoRRHH ?? "",
                  contrato: e.tipoContrato ?? "",
                  jefe: e.manager?.nombre ?? (e.managerId != null ? String(e.managerId) : ""),
                }))}
                getFecha={(r) => r.fecha || null}
                getPersonaArea={(r) => `${r.nombre} ${r.area}`}
                estadoKey="estado"
                estados={ESTADOS_RRHH.map((s) => ({ value: s, label: s }))}
                columns={[
                  { key: "nombre", label: "Nombre" },
                  { key: "email", label: "Correo" },
                  { key: "puesto", label: "Puesto" },
                  { key: "area", label: "Área" },
                  { key: "estado", label: "Situación" },
                  { key: "contrato", label: "Contrato" },
                  { key: "jefe", label: "Jefe" },
                  { key: "fecha", label: "Ingreso" },
                ]}
                generadoPor={user?.nombre}
              />
      )}
      {importando && user?.token ? <ImportarPersonalExcel token={user.token} onCerrar={() => setImportando(false)} /> : null}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        dirty={editDirty && !saving}
        maxWidth={520}
        title={editing ? `Ficha de ${editing.nombre}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void saveEdit()} loading={saving} disabled={!editDirty}>
              Guardar cambios
            </Button>
          </>
        }
      >
        {editing && (
          <>
            <p style={{ ...muted, margin: "0 0 16px" }}>{editing.email}</p>
            <FormGrid>
              <FormField label="Puesto" fullWidth optional>
                <input
                  value={editForm.puesto ?? ""}
                  onChange={(e) => patchEdit({ puesto: e.target.value })}
                  placeholder="Ej. Ingeniero de campo"
                  style={selectStyle}
                />
              </FormField>
              <FormField label="Tipo de contrato">
                <Selector value={editForm.tipoContrato ?? "Planta"} onChange={(e) => patchEdit({ tipoContrato: e.target.value })}>
                  {TIPO_CONTRATO.map((t) => <option key={t} value={t}>{t}</option>)}
                </Selector>
              </FormField>
              <FormField label="Situación laboral">
                <Selector value={editForm.estadoRRHH ?? "Activo"} onChange={(e) => patchEdit({ estadoRRHH: e.target.value })}>
                  {ESTADOS_RRHH.map((s) => <option key={s} value={s}>{s}</option>)}
                </Selector>
              </FormField>
              <FormField label="Fecha de ingreso" optional>
                <SelectorFecha
                  value={(editForm.fechaIngreso as string | undefined) ?? ""}
                  onChange={(e) => patchEdit({ fechaIngreso: e.target.value })}
                />
              </FormField>
            </FormGrid>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", minHeight: 40, marginTop: 12 }}>
              <input
                type="checkbox"
                checked={editForm.isActive !== false}
                onChange={(e) => patchEdit({ isActive: e.target.checked })}
                style={{ width: 18, height: 18 }}
              />
              <span style={{ fontSize: 14 }}>Cuenta activa en el sistema</span>
            </label>
            {saveErr && <InlineAlert message={saveErr} style={{ marginTop: 12 }} />}
          </>
        )}
      </Modal>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        dirty={createDirty && !saving}
        maxWidth={560}
        title="Alta de personal"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreating(false)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void submitCreate()} loading={saving}>Dar de alta</Button>
          </>
        }
      >
        <FormGrid>
          <FormField label="Nombre completo" fullWidth error={createFieldErr("nombre")}>
            <input value={createForm.nombre} onChange={(e) => setCreateForm((f) => ({ ...f, nombre: e.target.value }))}
              placeholder="Nombre y apellidos" autoComplete="off" style={selectStyle} />
          </FormField>
          <FormField label="Correo" error={createFieldErr("email")}>
            <input type="email" inputMode="email" value={createForm.email} onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="usuario@nexara.com.mx" autoComplete="off" style={selectStyle} />
          </FormField>
          <FormField label="Contraseña temporal" error={createFieldErr("password")} hint="Mínimo 8 caracteres. La persona podrá cambiarla.">
            <input type="password" value={createForm.password} onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
              autoComplete="new-password" style={selectStyle} />
          </FormField>
          <FormField label="Rol" error={createFieldErr("roleId")} hint="Define a qué partes del sistema tendrá acceso.">
            <Selector value={createForm.roleId} onChange={(e) => setCreateForm((f) => ({ ...f, roleId: e.target.value }))}>
              <option value="">Elige un rol</option>
              {roles.map((r) => <option key={r.id} value={String(r.id)}>{r.nombre}</option>)}
            </Selector>
          </FormField>
          <FormField label="Departamento" error={createFieldErr("departmentId")}>
            <Selector value={createForm.departmentId} onChange={(e) => setCreateForm((f) => ({ ...f, departmentId: e.target.value }))}>
              <option value="">Elige un departamento</option>
              {depts.map((d) => <option key={d.id} value={String(d.id)}>{d.nombre}</option>)}
            </Selector>
          </FormField>
          <FormField label="Puesto" optional>
            <input value={createForm.puesto} onChange={(e) => setCreateForm((f) => ({ ...f, puesto: e.target.value }))}
              placeholder="Ej. Ingeniero de campo" style={selectStyle} />
          </FormField>
          <FormField label="Tipo de contrato">
            <Selector value={createForm.tipoContrato} onChange={(e) => setCreateForm((f) => ({ ...f, tipoContrato: e.target.value }))}>
              {TIPO_CONTRATO.map((t) => <option key={t} value={t}>{t}</option>)}
            </Selector>
          </FormField>
        </FormGrid>
        {createErr && <InlineAlert message={createErr} style={{ marginTop: 14 }} />}
      </Modal>

      <Modal
        open={showLeaveForm}
        onClose={() => { setShowLeaveForm(false); setLeaveSaveErr(null); }}
        dirty={leaveDirty && !leaveSaving}
        maxWidth={560}
        title="Nueva solicitud de permiso"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setShowLeaveForm(false); setLeaveSaveErr(null); }}>Cancelar</Button>
            <Button variant="primary" onClick={() => void saveLeave()} loading={leaveSaving} disabled={!!leaveRangeError}>Crear solicitud</Button>
          </>
        }
      >
        <FormGrid>
          <FormField label="Persona">
            <Selector value={leaveForm.userId} onChange={(e) => setLeaveForm((f) => ({ ...f, userId: e.target.value }))}>
              <option value="">Elige a la persona</option>
              {staffOptions}
            </Selector>
          </FormField>
          <FormField label="Tipo de permiso">
            <Selector value={leaveForm.type} onChange={(e) => setLeaveForm((f) => ({ ...f, type: e.target.value }))}>
              {LEAVE_TYPES.map((t) => <option key={t} value={t}>{LEAVE_TYPE_LABEL[t]}</option>)}
            </Selector>
          </FormField>
          <FormField label="Desde">
            <SelectorFecha value={leaveForm.startDate} onChange={(e) => setLeaveForm((f) => ({ ...f, startDate: e.target.value }))} />
          </FormField>
          <FormField label="Hasta" error={leaveRangeError}>
            <SelectorFecha min={leaveForm.startDate || undefined} value={leaveForm.endDate} onChange={(e) => setLeaveForm((f) => ({ ...f, endDate: e.target.value }))} />
          </FormField>
          <FormField label="Motivo" fullWidth optional>
            <input value={leaveForm.reason} onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))} style={selectStyle} />
          </FormField>
        </FormGrid>
        {leaveSaveErr && <InlineAlert message={leaveSaveErr} style={{ marginTop: 14 }} />}
      </Modal>

      <Modal
        open={showReviewForm}
        onClose={() => { setShowReviewForm(false); setReviewSaveErr(null); }}
        dirty={reviewDirty && !reviewSaving}
        maxWidth={640}
        title="Nueva evaluación de desempeño"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setShowReviewForm(false); setReviewSaveErr(null); }}>Cancelar</Button>
            <Button variant="primary" onClick={() => void saveReview()} loading={reviewSaving} disabled={!!ratingError}>Crear evaluación</Button>
          </>
        }
      >
        <FormGrid>
          <FormField label="Persona">
            <Selector value={reviewForm.userId} onChange={(e) => setReviewForm((f) => ({ ...f, userId: e.target.value }))}>
              <option value="">Elige a la persona</option>
              {staffOptions}
            </Selector>
          </FormField>
          <FormField label="Periodo">
            <Selector value={reviewForm.period} onChange={(e) => setReviewForm((f) => ({ ...f, period: e.target.value }))}>
              {REVIEW_PERIODS.map((p) => <option key={p} value={p}>{REVIEW_PERIOD_LABEL[p]}</option>)}
            </Selector>
          </FormField>
          <FormField label="Fecha de evaluación">
            <SelectorFecha value={reviewForm.reviewDate} onChange={(e) => setReviewForm((f) => ({ ...f, reviewDate: e.target.value }))} />
          </FormField>
          <FormField label="Calificación general" hint="De 1 a 5; admite medios puntos." error={ratingError}>
            <input type="number" inputMode="decimal" min={1} max={5} step="0.5" value={reviewForm.overallRating} onChange={(e) => setReviewForm((f) => ({ ...f, overallRating: +e.target.value }))} style={selectStyle} />
          </FormField>
          <FormField label="Fortalezas" fullWidth optional>
            <textarea rows={2} value={reviewForm.strengths} onChange={(e) => setReviewForm((f) => ({ ...f, strengths: e.target.value }))} style={{ ...selectStyle, resize: "vertical" }} />
          </FormField>
          <FormField label="Áreas de mejora" fullWidth optional>
            <textarea rows={2} value={reviewForm.areasOfImprovement} onChange={(e) => setReviewForm((f) => ({ ...f, areasOfImprovement: e.target.value }))} style={{ ...selectStyle, resize: "vertical" }} />
          </FormField>
          <FormField label="Metas" fullWidth optional>
            <textarea rows={2} value={reviewForm.goals} onChange={(e) => setReviewForm((f) => ({ ...f, goals: e.target.value }))} style={{ ...selectStyle, resize: "vertical" }} />
          </FormField>
          <FormField label="Comentarios" fullWidth optional>
            <textarea rows={2} value={reviewForm.comments} onChange={(e) => setReviewForm((f) => ({ ...f, comments: e.target.value }))} style={{ ...selectStyle, resize: "vertical" }} />
          </FormField>
        </FormGrid>
        {reviewSaveErr && <InlineAlert message={reviewSaveErr} style={{ marginTop: 14 }} />}
      </Modal>

      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
      <PedirTexto estado={pedirRegreso} onCerrar={() => setPedirRegreso(null)} />
    </>
  );
}
