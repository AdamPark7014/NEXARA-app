"use client";

/**
 * ERP · Usuarios y roles
 * ======================
 * Gestión de identidades: indicadores, riesgo, sesiones,
 * actividad de acceso, acciones masivas y alta/edición de cuentas.
 */

import { useEffect, useState, useCallback, useDeferredValue, useMemo, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import PageHeader from "@/components/ui/PageHeader";
import HrModuleRail from "@/components/hr/HrModuleRail";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import InlineAlert from "@/components/ui/InlineAlert";
import DataTable, { Tag, type Column } from "@/components/ui/DataTable";
import { FormField, FormGrid } from "@/components/ui/FormField";
import { SkeletonList } from "@/components/PageState";
import { Avatar, Badge, Selector, Stat, StatRow, StatusBadge } from "@/components/base";
import LoginOutlinedIcon from "@mui/icons-material/LoginOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import HourglassEmptyRoundedIcon from "@mui/icons-material/HourglassEmptyRounded";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import GppMaybeOutlinedIcon from "@mui/icons-material/GppMaybeOutlined";
import styles from "./usuarios.module.css";
import { useUser } from "@/components/UserContext";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import AccesoCuentasEnlace from "@/components/team/AccesoCuentasEnlace";
import { buildApiUrl } from "@/lib/api-base";
import { formatApiError } from "@/lib/erp-api";
import { getOrgRoleLabel } from "@/lib/org-roles";
import { getErpGovernanceSectionConfig } from "@/lib/section-views";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import { toast } from "@/components/Toast";
import FilterToolbar from "@/components/FilterToolbar";
import { exportToExcel } from "@/lib/export-excel";
import { DashGrid, DashCol, DashPanel, DashPill } from "@/components/dashboard/DashKit";
import { defaultModesFromWebModuleIds, normalizeModuleAccess, type ModuleAccessMap } from "@/lib/access-tree";
import { ACCESOS_PERSONA, accesosCambiaron } from "@/lib/accesos-persona";
import { cuadrosDelPuesto, resumenDeAccesos, tieneAccesosPropios, type CuadroDelPuesto } from "@/lib/usuarios-accesos";
import AccesosDePersona from "@/components/usuarios/AccesosDePersona";
import DesactivarCuenta, { type CotizacionAbierta } from "@/components/usuarios/DesactivarCuenta";
import { puedeBorrarDefinitivo } from "@/lib/borrado-definitivo";

const UserAccessTree = dynamic(() => import("@/components/UserAccessTree"), {
  ssr: false,
  loading: () => <SkeletonList rows={3} />,
});
const RoleAccessMatrix = dynamic(() => import("@/components/RoleAccessMatrix"), {
  ssr: false,
  loading: () => <SkeletonList rows={4} tableLike />,
});

/* ─── tipos ─────────────────────────────────────────────────────────── */
interface ApiUser {
  avatarUrl?: string | null;
  moduleAccess?: Record<string, string> | null;
  id: number;
  nombre: string;
  email: string;
  isActive: boolean;
  employeeNumber?: string | null;
  orgRoleKey?: string | null;
  roleId?: number;
  departmentId?: number;
  managerId?: number | null;
  role?: { id: number; nombre: string; orgRoleKey?: string };
  department?: { id: number; nombre: string };
  manager?: { id: number; nombre: string };
  lastLoginAt?: string | null;
  lastLoginDevice?: string | null;
  lastLoginIp?: string | null;
  failedLoginCount?: number;
  lockedUntil?: string | null;
  mfaEnabled?: boolean;
  passwordChangedAt?: string | null;
  createdAt?: string;
  fechaCreacion?: string;
  riskScore?: number;
  riskLevel?: "low" | "medium" | "high";
  riskFactors?: string[];
  activeSessions?: number;
  /** Accesos propios encima del puesto (`User.accesos`). */
  accesos?: string[] | null;
}

interface ApiRole { id: number; nombre: string; orgRoleKey?: string }
interface OrgRoleTemplate {
  orgRoleKey: string;
  nombre: string;
  label: string;
  description?: string;
  flags?: Record<string, boolean>;
}
interface ApiDept { id: number; nombre: string }

interface IamInsights {
  generatedAt: string;
  kpis: {
    total: number;
    active: number;
    inactive: number;
    neverLoggedIn: number;
    activeLast7d: number;
    activeLast30d: number;
    stale30d: number;
    locked: number;
    highRisk: number;
    createdLast7d: number;
    createdLast30d: number;
    mfaEnabled: number;
    mfaCoveragePct: number;
    activeSessions: number;
    retentionProxy30d: number;
  };
  distributions: {
    byDepartment: Array<{ name: string; count: number }>;
    byRole: Array<{ name: string; count: number }>;
    byDevice: Array<{ name: string; count: number }>;
  };
  trends: {
    loginsSuccess14d: Array<{ date: string; count: number }>;
    loginsFailed14d: Array<{ date: string; count: number }>;
    peakHours: Array<{ hour: number; count: number }>;
  };
  riskTop: Array<{
    id: number;
    nombre: string;
    email: string;
    riskScore: number;
    riskLevel: string;
    riskFactors: string[];
    lastLoginAt?: string | null;
    failedLoginCount?: number;
  }>;
  alerts: Array<{ severity: "danger" | "warning"; message: string }>;
}

interface UserSessionRow {
  id: number;
  device?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt?: string | null;
  revokeReason?: string | null;
}

interface AuthActivityRow {
  id: number;
  action: string;
  changes?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: string;
}

type ModalMode = "create" | "edit" | "password" | "role" | null;
type DrawerTab = "sessions" | "activity";

/* ─── API helper ─────────────────────────────────────────────────────── */
async function apiFetch(path: string, token: string, opts?: RequestInit) {
  const res = await fetch(buildApiUrl(path), {
    ...opts,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(opts?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => res.statusText);
    throw new Error(msg);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

/** Sin fontSize: FormField fija 16 px (evita el zoom de iOS). */
const inp: React.CSSProperties = {
  width: "100%", padding: "7px 12px", border: "1px solid var(--border)",
  borderRadius: 8, background: "var(--surface)", color: "var(--foreground)",
  boxSizing: "border-box", minHeight: "var(--ui-control-h)",
};

const checkRow: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 10, minHeight: 40, fontSize: "var(--ui-text-base)", cursor: "pointer",
};

const emptyForm = {
  nombre: "",
  email: "",
  password: "",
  roleId: "",
  departmentId: "",
  managerId: "",
  employeeNumber: "",
  autoEmployeeNumber: true,
  autoPassword: true,
  moduleAccess: null as ModuleAccessMap | null,
};

function generateTempPassword() {
  const chunk = Math.random().toString(36).slice(2, 8);
  return `Nexara-${chunk}!`;
}

function asList<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object" && Array.isArray((payload as { data?: T[] }).data)) {
    return (payload as { data: T[] }).data;
  }
  return [];
}

function userRoleId(u: ApiUser): string {
  const id = u.role?.id ?? u.roleId;
  return id != null ? String(id) : "";
}

function userDepartmentId(u: ApiUser): string {
  const id = u.department?.id ?? u.departmentId;
  return id != null ? String(id) : "";
}

function userManagerId(u: ApiUser): string {
  const id = u.manager?.id ?? u.managerId;
  return id != null ? String(id) : "";
}

function formatWhen(iso?: string | null) {
  if (!iso) return "Nunca";
  return new Date(iso).toLocaleString("es-MX", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
}

function humanizeKey(key: string): string {
  const s = key.replace(/[_-]+/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

/** Nombre visible del rol: nunca la clave interna (p. ej. `ing_soporte`). */
function friendlyRole(nombre?: string | null, orgRoleKey?: string | null): string {
  const raw = (nombre ?? "").trim();
  if (raw && !/^[a-z0-9_]+$/.test(raw)) return raw;
  const label = getOrgRoleLabel(raw || null, orgRoleKey ?? null);
  if (label) return label;
  if (raw) return humanizeKey(raw);
  return orgRoleKey ? humanizeKey(orgRoleKey) : "Sin rol";
}

function userRoleLabel(u: ApiUser): string {
  if (!u.role && !u.orgRoleKey) return "Sin rol";
  return friendlyRole(u.role?.nombre, u.role?.orgRoleKey ?? u.orgRoleKey);
}

/** «COORDINADOR DE OPERACIONES» → «Coordinador de operaciones». Las siglas cortas (CEO, RH) se quedan como están. */
function enFrase(texto: string): string {
  if (texto.length <= 4 || texto !== texto.toUpperCase()) return texto;
  return texto.charAt(0) + texto.slice(1).toLowerCase();
}

function isLocked(u: ApiUser): boolean {
  return !!u.lockedUntil && new Date(u.lockedUntil) > new Date();
}

const AUTH_ACTION_LABEL: Record<string, string> = {
  LOGIN_SUCCESS: "Inicio de sesión",
  LOGIN_FAILED: "Intento fallido de inicio de sesión",
  LOGIN: "Inicio de sesión",
  LOGOUT: "Cierre de sesión",
  PASSWORD_RESET: "Contraseña restablecida",
  PASSWORD_CHANGE: "Contraseña cambiada",
  MFA_ENABLED: "Verificación en dos pasos activada",
  MFA_DISABLED: "Verificación en dos pasos desactivada",
  SESSION_REVOKED: "Sesión cerrada por un administrador",
  ACCOUNT_LOCKED: "Cuenta bloqueada",
  ACCOUNT_UNLOCKED: "Cuenta desbloqueada",
};

function authActionLabel(action: string): string {
  return AUTH_ACTION_LABEL[action.toUpperCase()] ?? humanizeKey(action.toLowerCase());
}

const RISK_LABEL: Record<string, string> = { high: "Alto", medium: "Medio", low: "Bajo" };

/** La casilla sigue de 18 px, pero toda esta zona la marca: con el dedo, 18 px no se atinan. */
const ZONA_DE_CASILLA: React.CSSProperties = { display: "grid", placeItems: "center", minWidth: 32, minHeight: 32, cursor: "pointer" };

function MiniBars({
  points,
  color = "var(--primary)",
  label,
}: {
  points: Array<{ label: string; count: number }>;
  color?: string;
  label: string;
}) {
  const max = Math.max(1, ...points.map((p) => p.count));
  const total = points.reduce((s, p) => s + p.count, 0);
  // Sin datos, 14 rayitas grises no dicen nada y abren una franja vacía: una línea clara en su lugar.
  if (total === 0) {
    return <p style={{ margin: 0, fontSize: "var(--ui-text-sm)", color: "var(--text-secondary)" }}>Ninguno en los últimos 14 días.</p>;
  }
  return (
    <div role="img" aria-label={`${label}: ${total} en total`} style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 72 }}>
      {points.map((p) => (
        <div key={p.label} title={`${p.label}: ${p.count}`} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
          <div style={{
            width: "100%",
            height: `${Math.max(4, (p.count / max) * 56)}px`,
            background: color,
            borderRadius: "6px 6px 0 0",
            opacity: p.count ? 1 : 0.25,
          }} />
          <span aria-hidden="true" style={{ fontSize: 13, color: "var(--text-tertiary)", transform: "rotate(-40deg)", whiteSpace: "nowrap" }}>
            {p.label.slice(5)}
          </span>
        </div>
      ))}
    </div>
  );
}

function RiskTag({ level, score }: { level?: string; score?: number }) {
  const tone = level === "high" ? "danger" : level === "medium" ? "warning" : "positive";
  return (
    <Tag variant={tone} size="md">
      {RISK_LABEL[level ?? "low"] ?? "Bajo"} · <span style={{ fontVariantNumeric: "tabular-nums" }}>{score ?? 0}</span>
    </Tag>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-tertiary)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
      {children}
    </div>
  );
}

type RowAction = { label: string; onSelect: () => void; tone?: "danger" | "success" };

/** Menú «Más» por fila: evita la hilera de botones crípticos. */
function RowMenu({ label, actions }: { label: string; actions: RowAction[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (actions.length === 0) return null;
  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Más acciones para ${label}`}
        onClick={() => setOpen((v) => !v)}
        className={styles.mas}
      >
        ⋯
      </button>
      {open && (
        <div
          role="menu"
          style={{
            position: "absolute", right: 0, top: "calc(100% + 4px)", zIndex: 30, minWidth: 210,
            background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
            boxShadow: "0 12px 32px color-mix(in srgb, var(--shadow, #000) 22%, transparent)", padding: 4,
          }}
        >
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); a.onSelect(); }}
              style={{
                display: "block", width: "100%", textAlign: "left", minHeight: 40, padding: "8px 12px",
                background: "transparent", border: "none", borderRadius: 8, cursor: "pointer", fontSize: "var(--ui-text-base)",
                color: a.tone === "danger" ? "var(--danger)" : a.tone === "success" ? "var(--success)" : "var(--text-primary)",
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   PAGE
═══════════════════════════════════════════════════════════════════════ */
export default function UsersPage() {
  const { user: currentUser } = useUser();
  /** En el teléfono solo salen las cifras que piden algo: las que están en cero no ocupan renglón. */
  const enTelefono = useAnchoMenorQue(768);
  const token = currentUser?.token ?? "";
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const cfg = useMemo(() => getErpGovernanceSectionConfig(currentUser, "users"), [currentUser]);

  useEffect(() => {
    setHighlightId(new URLSearchParams(window.location.search).get("highlight"));
  }, []);

  const [users, setUsers] = useState<ApiUser[]>([]);
  const [insights, setInsights] = useState<IamInsights | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [roles, setRoles] = useState<ApiRole[]>([]);
  const [depts, setDepts] = useState<ApiDept[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modal, setModal] = useState<ModalMode>(null);
  const [target, setTarget] = useState<ApiUser | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  /** Quién ve qué (20-11-2026): accesos por persona; solo superadmin los ve y cambia. */
  const [accesos, setAccesos] = useState<string[] | null>(null);
  const [accesosOriginales, setAccesosOriginales] = useState<string[]>([]);
  /** Panel de la persona (fila 1.6): cuadros que le da su puesto y accesos propios que se cambian ahí mismo. */
  const [drawerCuadros, setDrawerCuadros] = useState<CuadroDelPuesto[] | null>(null);
  const [guardandoAccesos, setGuardandoAccesos] = useState(false);
  /** Desactivar con cotizaciones abiertas: primero a quién pasan (fila 1.6). */
  const [desactivar, setDesactivar] = useState<{ u: ApiUser; cotizaciones: CotizacionAbierta[] } | null>(null);
  const [desactivando, setDesactivando] = useState(false);
  const [roleDefaultModes, setRoleDefaultModes] = useState<ModuleAccessMap>(() => defaultModesFromWebModuleIds([]));
  const [pwForm, setPwForm] = useState({ newPassword: "", confirm: "" });
  const [createdCreds, setCreatedCreds] = useState<{
    nombre: string;
    email: string;
    password: string;
    employeeNumber?: string | null;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [roleTemplates, setRoleTemplates] = useState<OrgRoleTemplate[]>([]);
  const [roleForm, setRoleForm] = useState({ nombre: "", templateKey: "" });

  const [userSearch, setUserSearch] = useState("");
  const deferredSearch = useDeferredValue(userSearch);
  const [filterActive, setFilterActive] = useState("");
  const [filterRisk, setFilterRisk] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const [drawerUser, setDrawerUser] = useState<ApiUser | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("sessions");
  const [sessions, setSessions] = useState<UserSessionRow[]>([]);
  const [activity, setActivity] = useState<AuthActivityRow[]>([]);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [integraSchedule, setIntegraSchedule] = useState<{
    employeeNumber?: string | null;
    schedule?: {
      key: string;
      label: string;
      description: string;
      hint: string;
      beginTime: string;
      endTime: string;
      doorScope: string;
      planTemplateNo: string;
      integraEditorPath: string;
    };
    targetIps?: string[];
    note?: string;
  } | null>(null);

  const [myMfa, setMyMfa] = useState<{ mfaEnabled: boolean; mfaEnabledAt?: string | null } | null>(null);
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [mfaToken, setMfaToken] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null); setMetaError(null);
    try {
      const [usersResult, rolesResult, deptsResult, insightsResult] = await Promise.allSettled([
        apiFetch("users", token),
        apiFetch("users/roles", token),
        apiFetch("users/departments", token),
        apiFetch("users/iam/insights", token),
      ]);

      if (usersResult.status === "rejected") throw usersResult.reason;
      setUsers(asList<ApiUser>(usersResult.value));
      setLoaded(true);

      if (insightsResult.status === "fulfilled") {
        setInsights(insightsResult.value as IamInsights);
      }

      const metaProblems: string[] = [];
      if (rolesResult.status === "fulfilled") setRoles(asList<ApiRole>(rolesResult.value));
      else metaProblems.push("los roles");
      if (deptsResult.status === "fulfilled") setDepts(asList<ApiDept>(deptsResult.value));
      else metaProblems.push("los departamentos");
      if (metaProblems.length > 0) {
        setMetaError(`No se pudieron cargar ${metaProblems.join(" ni ")}. Sin ellos no es posible dar de alta ni editar cuentas.`);
      }
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar los usuarios."));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!token) return;
    void apiFetch("users/mfa/status", token)
      .then((s) => setMyMfa(s))
      .catch(() => setMyMfa(null));
  }, [token]);

  useEffect(() => {
    if (!drawerUser) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawerUser(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerUser]);

  const startMfaSetup = async () => {
    if (!token) return;
    setMfaBusy(true);
    try {
      const data = await apiFetch("users/mfa/setup", token, { method: "POST", body: "{}" });
      setMfaSetup({ secret: data.secret, otpauthUrl: data.otpauthUrl });
      setMfaToken("");
      toast.success("Código generado: agrégalo a tu app de autenticación");
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo iniciar la verificación en dos pasos"));
    } finally {
      setMfaBusy(false);
    }
  };

  const confirmMfa = async () => {
    if (!token || mfaToken.length < 6) return;
    setMfaBusy(true);
    try {
      await apiFetch("users/mfa/confirm", token, {
        method: "POST",
        body: JSON.stringify({ token: mfaToken }),
      });
      setMyMfa({ mfaEnabled: true, mfaEnabledAt: new Date().toISOString() });
      setMfaSetup(null);
      setMfaToken("");
      toast.success("Verificación en dos pasos activada");
      void load();
    } catch (e) {
      toast.error(formatApiError(e, "El código no es válido"));
    } finally {
      setMfaBusy(false);
    }
  };

  const disableMfa = async () => {
    if (!token) return;
    setMfaBusy(true);
    try {
      await apiFetch("users/mfa/disable", token, {
        method: "POST",
        body: JSON.stringify({ token: mfaToken || undefined }),
      });
      setMyMfa({ mfaEnabled: false, mfaEnabledAt: null });
      setMfaSetup(null);
      setMfaToken("");
      toast.success("Verificación en dos pasos desactivada");
      void load();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo desactivar"));
    } finally {
      setMfaBusy(false);
    }
  };

  /** Prende o apaga un acceso propio desde el panel; se deshace desde el aviso (maqueta: «se puede deshacer»). */
  const cambiarAccesos = async (u: ApiUser, siguientes: string[], deshaciendo = false) => {
    const anteriores = u.accesos ?? [];
    setGuardandoAccesos(true);
    try {
      const r = (await apiFetch(`users/${u.id}/accesos`, token, { method: "PATCH", body: JSON.stringify({ accesos: siguientes }) })) as
        | { accesos?: string[] }
        | null;
      const guardados = Array.isArray(r?.accesos) ? r!.accesos! : siguientes;
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, accesos: guardados } : x)));
      setDrawerUser((d) => (d && d.id === u.id ? { ...d, accesos: guardados } : d));
      if (!deshaciendo) {
        toast.success({
          message: `Accesos de ${u.nombre} guardados: ${resumenDeAccesos(guardados).toLowerCase()}.`,
          durationMs: 10000,
          onUndo: () => void cambiarAccesos({ ...u, accesos: guardados }, anteriores, true),
        });
      }
    } catch (e) {
      toast.error(formatApiError(e, "No se pudieron guardar los accesos"));
    } finally {
      setGuardandoAccesos(false);
    }
  };

  const openDrawer = async (u: ApiUser, tab: DrawerTab = "sessions") => {
    setDrawerUser(u);
    setDrawerTab(tab);
    setDrawerLoading(true);
    setIntegraSchedule(null);
    setDrawerCuadros(null);
    const roleId = userRoleId(u);
    if (roleId) {
      void (apiFetch(`roles/${roleId}/nav-preview`, token) as Promise<{ webModuleIds?: string[] } | null>)
        .then((d) => setDrawerCuadros(cuadrosDelPuesto(Array.isArray(d?.webModuleIds) ? d!.webModuleIds! : [])))
        .catch(() => setDrawerCuadros([]));
    } else {
      setDrawerCuadros([]);
    }
    try {
      const [sess, act, sched] = await Promise.all([
        apiFetch(`users/${u.id}/sessions`, token),
        apiFetch(`users/${u.id}/auth-activity`, token),
        apiFetch(`users/${u.id}/integra-access-schedule`, token).catch(() => null),
      ]);
      setSessions(asList<UserSessionRow>(sess));
      setActivity(asList<AuthActivityRow>(act));
      setIntegraSchedule(sched);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo cargar el detalle de acceso"));
    } finally {
      setDrawerLoading(false);
    }
  };

  const resolveDefaultManagerId = useCallback(() => {
    const ceo = users.find((u) =>
      u.email?.toLowerCase() === "gerencia@nexara.com.mx" ||
      u.orgRoleKey === "ceo" ||
      u.role?.orgRoleKey === "ceo",
    );
    return ceo ? String(ceo.id) : "";
  }, [users]);

  const loadRoleNavPreview = useCallback(async (roleId: string) => {
    if (!token || !roleId) {
      setRoleDefaultModes(defaultModesFromWebModuleIds([]));
      return;
    }
    try {
      const res = await fetch(buildApiUrl(`roles/${roleId}/nav-preview`), {
        headers: { Authorization: `Bearer ${token}` },
        credentials: "include",
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setRoleDefaultModes(defaultModesFromWebModuleIds(Array.isArray(data.webModuleIds) ? data.webModuleIds : []));
    } catch {
      setRoleDefaultModes(defaultModesFromWebModuleIds([]));
    }
  }, [token]);

  const openCreate = () => {
    setTarget(null);
    const defaultRole =
      roles.find((r) => /empleado|staff|operador/i.test(r.nombre))?.id ??
      roles.find((r) => r.orgRoleKey && r.orgRoleKey !== "ceo" && r.orgRoleKey !== "super_admin")?.id ??
      roles[0]?.id;
    const roleId = defaultRole != null ? String(defaultRole) : "";
    setForm({
      ...emptyForm,
      managerId: resolveDefaultManagerId(),
      roleId,
      departmentId: depts[0] ? String(depts[0].id) : "",
      password: generateTempPassword(),
      autoPassword: true,
      autoEmployeeNumber: true,
      employeeNumber: "",
      moduleAccess: null,
    });
    void loadRoleNavPreview(roleId);
    setCreatedCreds(null);
    setSaveErr(null);
    setModal("create");
  };
  const openEdit = (u: ApiUser) => {
    setTarget(u);
    setAccesos(null);
    if (currentUser?.isSuperAdmin) {
      void (apiFetch(`users/${u.id}`, token) as Promise<{ accesos?: string[] } | null>)
        .then((full) => {
          const lista = Array.isArray(full?.accesos) ? full!.accesos! : [];
          setAccesos(lista);
          setAccesosOriginales(lista);
        })
        .catch(() => setAccesos(null));
    }
    const roleId = userRoleId(u);
    setForm({
      nombre: u.nombre,
      email: u.email,
      password: "",
      roleId,
      departmentId: userDepartmentId(u),
      managerId: userManagerId(u),
      employeeNumber: u.employeeNumber || "",
      autoEmployeeNumber: !u.employeeNumber,
      autoPassword: false,
      moduleAccess: normalizeModuleAccess(u.moduleAccess),
    });
    void loadRoleNavPreview(roleId);
    setSaveErr(null); setModal("edit");
  };
  const openPassword = (u: ApiUser) => {
    setTarget(u); setPwForm({ newPassword: "", confirm: "" }); setSaveErr(null); setModal("password");
  };
  const openRoleCreate = async () => {
    setSaveErr(null);
    setRoleForm({ nombre: "", templateKey: "" });
    setModal("role");
    if (!token || roleTemplates.length) return;
    try {
      const data = await apiFetch("roles/org-templates", token);
      setRoleTemplates(asList<OrgRoleTemplate>(data));
    } catch (e) {
      setRoleTemplates([]);
      setSaveErr(formatApiError(e, "No se pudieron cargar las plantillas de rol"));
    }
  };
  const closeModal = () => { setModal(null); setTarget(null); setSaveErr(null); };

  const saveUser = async () => {
    setSaving(true); setSaveErr(null);
    try {
      if (modal === "create") {
        const password = form.autoPassword ? (form.password || generateTempPassword()) : form.password;
        if (!form.nombre.trim() || !form.email.trim() || !password || !form.roleId) {
          setSaveErr("Nombre, correo, contraseña y rol son obligatorios.");
          setSaving(false);
          return;
        }
        if (!form.departmentId) {
          setSaveErr("No hay departamento disponible. Crea uno antes de dar de alta.");
          setSaving(false);
          return;
        }
        if (!form.autoEmployeeNumber && !form.employeeNumber.trim()) {
          setSaveErr("Indica el número de empleado o deja el automático.");
          setSaving(false);
          return;
        }
        const body: Record<string, unknown> = {
          nombre: form.nombre.trim(),
          email: form.email.trim(),
          password,
          roleId: Number(form.roleId),
          moduleAccess: form.moduleAccess,
          departmentId: Number(form.departmentId),
          ...(form.managerId ? { managerId: Number(form.managerId) } : {}),
          ...(!form.autoEmployeeNumber && form.employeeNumber.trim()
            ? { employeeNumber: form.employeeNumber.trim() }
            : {}),
        };
        const created = (await apiFetch("users", token, {
          method: "POST",
          body: JSON.stringify(body),
        })) as ApiUser;
        setCreatedCreds({
          nombre: created?.nombre || form.nombre.trim(),
          email: created?.email || form.email.trim(),
          password,
          employeeNumber: created?.employeeNumber ?? null,
        });
        setModal(null);
        setTarget(null);
        toast.success("Usuario creado: guarda la contraseña temporal");
        void load();
        return;
      } else if (modal === "edit" && target) {
        const body: Record<string, unknown> = {
          nombre: form.nombre.trim(),
          email: form.email.trim(),
          roleId: Number(form.roleId),
          moduleAccess: form.moduleAccess,
          departmentId: Number(form.departmentId),
          managerId: form.managerId ? Number(form.managerId) : null,
          employeeNumber: form.autoEmployeeNumber ? undefined : (form.employeeNumber.trim() || null),
        };
        if (!form.autoEmployeeNumber && form.employeeNumber.trim()) {
          body.employeeNumber = form.employeeNumber.trim();
        }
        await apiFetch(`users/${target.id}`, token, { method: "PATCH", body: JSON.stringify(body) });
        if (currentUser?.isSuperAdmin && accesos && accesosCambiaron(accesos, accesosOriginales)) {
          await apiFetch(`users/${target.id}/accesos`, token, { method: "PATCH", body: JSON.stringify({ accesos }) });
        }
        toast.success("Cambios guardados");
      }
      closeModal(); void load();
    } catch (e) {
      setSaveErr(formatApiError(e, "No se pudo guardar el usuario"));
    } finally { setSaving(false); }
  };

  const savePassword = async () => {
    if (!target) return;
    if (pwForm.newPassword.length < 6) { setSaveErr("La contraseña debe tener al menos 6 caracteres."); return; }
    if (pwForm.newPassword !== pwForm.confirm) { setSaveErr("Las contraseñas no coinciden."); return; }
    setSaving(true); setSaveErr(null);
    try {
      await apiFetch(`users/${target.id}`, token, { method: "PATCH", body: JSON.stringify({ password: pwForm.newPassword }) });
      closeModal();
      toast.success("Contraseña actualizada");
    } catch (e) {
      setSaveErr(formatApiError(e, "No se pudo cambiar la contraseña"));
    } finally { setSaving(false); }
  };

  const saveRole = async () => {
    if (!roleForm.nombre.trim()) { setSaveErr("Escribe el nombre del rol."); return; }
    setSaving(true); setSaveErr(null);
    try {
      const template = roleTemplates.find((t) => t.orgRoleKey === roleForm.templateKey);
      const body: Record<string, unknown> = {
        nombre: roleForm.nombre.trim(),
        ...(template?.flags ?? {}),
        ...(template?.orgRoleKey ? { orgRoleKey: template.orgRoleKey } : {}),
      };
      const created = await apiFetch("roles", token, { method: "POST", body: JSON.stringify(body) });
      setRoles((prev) => [...prev, created as ApiRole]);
      toast.success("Rol creado");
      closeModal();
      void load();
    } catch (e) {
      setSaveErr(formatApiError(e, "No se pudo crear el rol"));
    } finally { setSaving(false); }
  };

  const pasarYDesactivar = async (aUserId: number) => {
    if (!desactivar) return;
    const { u } = desactivar;
    setDesactivando(true);
    try {
      const r = (await apiFetch(`users/${u.id}/cotizaciones-abiertas/pasar`, token, {
        method: "POST",
        body: JSON.stringify({ aUserId }),
      })) as { pasadas?: number } | null;
      await apiFetch(`users/${u.id}/hr`, token, { method: "PATCH", body: JSON.stringify({ isActive: false }) });
      const quien = aUserId === currentUser?.id ? "ti" : users.find((x) => x.id === aUserId)?.nombre ?? "la persona elegida";
      const n = r?.pasadas ?? 0;
      toast.success(`Cuenta desactivada. ${n === 1 ? "Su cotización abierta pasó" : `Sus ${n} cotizaciones abiertas pasaron`} a ${quien}.`);
      setDesactivar(null);
      void load();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo desactivar la cuenta"));
    } finally {
      setDesactivando(false);
    }
  };

  const toggleActive = async (u: ApiUser) => {
    if (u.isActive) {
      // Si tiene cotizaciones abiertas, primero a quién pasan; si no se puede saber, la confirmación de siempre.
      const abiertas = await (apiFetch(`users/${u.id}/cotizaciones-abiertas`, token) as Promise<{ cotizaciones?: CotizacionAbierta[] } | null>)
        .then((r) => (Array.isArray(r?.cotizaciones) ? r!.cotizaciones! : []))
        .catch(() => [] as CotizacionAbierta[]);
      if (abiertas.length > 0) {
        setDesactivar({ u, cotizaciones: abiertas });
        return;
      }
    }
    setConfirmState({
      title: u.isActive ? "Desactivar cuenta" : "Activar cuenta",
      message: u.isActive
        ? `${u.nombre} ya no podrá iniciar sesión hasta que se vuelva a activar.`
        : `${u.nombre} podrá volver a iniciar sesión con sus accesos actuales.`,
      confirmLabel: u.isActive ? "Desactivar" : "Activar",
      danger: u.isActive,
      fn: async () => {
        try {
          await apiFetch(`users/${u.id}/hr`, token, { method: "PATCH", body: JSON.stringify({ isActive: !u.isActive }) });
          toast.success(u.isActive ? "Cuenta desactivada" : "Cuenta activada");
          void load();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo cambiar el estado"));
        }
      },
    });
  };

  const deleteUser = async (u: ApiUser) => {
    setConfirmState({
      title: "Eliminar usuario",
      message: `Se eliminará permanentemente a ${u.nombre} (${u.email}). Esta acción no se puede deshacer.`,
      confirmLabel: "Eliminar",
      danger: true,
      fn: async () => {
        try {
          await apiFetch(`users/${u.id}`, token, { method: "DELETE" });
          toast.success("Usuario eliminado");
          void load();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo eliminar el usuario"));
        }
      },
    });
  };

  const forceLogout = (u: ApiUser) => {
    setConfirmState({
      title: "Cerrar todas las sesiones",
      message: `${u.nombre} tendrá que volver a iniciar sesión en todos sus dispositivos.`,
      confirmLabel: "Cerrar sesiones",
      danger: true,
      fn: async () => {
        try {
          const res = await apiFetch(`users/${u.id}/sessions/revoke-all`, token, { method: "POST", body: "{}" });
          const n = Number(res?.revoked ?? 0);
          toast.success(n === 1 ? "Se cerró 1 sesión" : `Se cerraron ${n} sesiones`);
          if (drawerUser?.id === u.id) void openDrawer(u, "sessions");
          void load();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudieron cerrar las sesiones"));
        }
      },
    });
  };

  /** Quien perdió el teléfono: le quita el 2FA y le cierra las sesiones; vuelve a entrar con su contraseña. */
  const quitarDosPasos = (u: ApiUser) => {
    setConfirmState({
      title: "Quitar verificación en dos pasos",
      message: `${u.nombre} podrá entrar solo con su contraseña y se cerrarán sus sesiones abiertas. Úsalo si perdió o cambió su celular; después puede volver a activarla en Mi perfil.`,
      confirmLabel: "Quitar dos pasos",
      danger: true,
      fn: async () => {
        try {
          await apiFetch(`users/${u.id}/mfa/quitar`, token, { method: "POST", body: "{}" });
          toast.success("Se quitó la verificación en dos pasos");
          if (drawerUser?.id === u.id) setDrawerUser({ ...drawerUser, mfaEnabled: false });
          void load();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo quitar la verificación en dos pasos"));
        }
      },
    });
  };

  const eraseSubject = (u: ApiUser) => {
    setConfirmState({
      title: "Borrar datos personales",
      message: `Se anonimizarán los datos personales de ${u.nombre} (${u.email}) y la cuenta quedará desactivada. El histórico fiscal y operativo se conserva.`,
      confirmLabel: "Borrar datos personales",
      danger: true,
      fn: async () => {
        try {
          await apiFetch(`audit/privacy/erase/${u.id}`, token, { method: "POST", body: "{}" });
          toast.success("Datos personales anonimizados");
          setDrawerUser(null);
          void load();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudieron anonimizar los datos"));
        }
      },
    });
  };

  const unlockUser = async (u: ApiUser) => {
    try {
      await apiFetch(`users/${u.id}/unlock`, token, { method: "POST", body: "{}" });
      toast.success("Cuenta desbloqueada");
      void load();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo desbloquear"));
    }
  };

  const revokeOneSession = async (sessionId: number) => {
    try {
      await apiFetch(`users/sessions/${sessionId}/revoke`, token, { method: "POST", body: "{}" });
      toast.success("Sesión cerrada");
      if (drawerUser) void openDrawer(drawerUser, "sessions");
      void load();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo cerrar la sesión"));
    }
  };

  const bulkSetActive = (isActive: boolean) => {
    const ids = [...selected];
    if (!ids.length) return;
    setConfirmState({
      title: isActive ? "Activar cuentas" : "Desactivar cuentas",
      message: `¿${isActive ? "Activar" : "Desactivar"} ${ids.length === 1 ? "1 cuenta seleccionada" : `${ids.length} cuentas seleccionadas`}?`,
      confirmLabel: isActive ? "Activar" : "Desactivar",
      danger: !isActive,
      fn: async () => {
        try {
          const res = await apiFetch("users/bulk/active", token, {
            method: "POST",
            body: JSON.stringify({ ids, isActive }),
          });
          const n = Number(res?.updated ?? 0);
          toast.success(n === 1 ? "1 cuenta actualizada" : `${n} cuentas actualizadas`);
          setSelected(new Set());
          void load();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo aplicar la acción masiva"));
        }
      },
    });
  };

  const visibleUsers = useMemo(() => {
    let list = users;
    if (highlightId) {
      const id = Number(highlightId);
      if (!Number.isNaN(id)) list = [...list].sort((a, b) => (a.id === id ? -1 : b.id === id ? 1 : 0));
    }
    if (filterActive === "active") list = list.filter((u) => u.isActive);
    else if (filterActive === "inactive") list = list.filter((u) => !u.isActive);
    else if (filterActive === "never") list = list.filter((u) => u.isActive && !u.lastLoginAt);
    else if (filterActive === "locked") list = list.filter(isLocked);
    else if (filterActive === "propios") list = list.filter(tieneAccesosPropios);
    else if (filterActive === "stale") {
      const d30 = Date.now() - 30 * 86_400_000;
      list = list.filter((u) => u.isActive && u.lastLoginAt && new Date(u.lastLoginAt).getTime() < d30);
    }
    if (filterRisk === "high" || filterRisk === "medium" || filterRisk === "low") {
      list = list.filter((u) => u.riskLevel === filterRisk);
    }
    const q = deferredSearch.trim().toLowerCase();
    if (q) {
      list = list.filter((u) =>
        u.nombre.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        userRoleLabel(u).toLowerCase().includes(q) ||
        (u.employeeNumber ?? "").toLowerCase().includes(q) ||
        (u.department?.nombre ?? "").toLowerCase().includes(q),
      );
    }
    return list;
  }, [users, highlightId, deferredSearch, filterActive, filterRisk]);

  const activeManagers = useMemo(() => users.filter((u) => u.isActive), [users]);

  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selected.size === visibleUsers.length) setSelected(new Set());
    else setSelected(new Set(visibleUsers.map((u) => u.id)));
  };

  // Borrar una cuenta es definitivo: solo el nivel alto (Adam, 20-12-2026; `lib/borrado-definitivo.ts`).
  const canDelete = puedeBorrarDefinitivo(currentUser);

  const rowActions = (u: ApiUser): RowAction[] => {
    const list: RowAction[] = [
      { label: "Editar cuenta", onSelect: () => openEdit(u) },
      { label: "Ver sesiones y actividad", onSelect: () => void openDrawer(u, "sessions") },
      { label: "Cambiar contraseña", onSelect: () => openPassword(u) },
      { label: "Cerrar todas las sesiones", onSelect: () => forceLogout(u) },
    ];
    if (isLocked(u)) list.push({ label: "Desbloquear cuenta", onSelect: () => void unlockUser(u), tone: "success" });
    if (cfg.canApprove) {
      list.push({
        label: u.isActive ? "Desactivar cuenta" : "Activar cuenta",
        onSelect: () => void toggleActive(u),
        tone: u.isActive ? "danger" : "success",
      });
    }
    if (canDelete) list.push({ label: "Eliminar usuario", onSelect: () => void deleteUser(u), tone: "danger" });
    return list;
  };

  // Un renglón por cuenta (canon de ERP: 32 a 44 px). El riesgo solo se pinta cuando no es bajo: un «Bajo · 13» en
  // las 16 filas no ayuda a decidir nada y sí estorba para ver la que importa.
  const columns: Column<ApiUser>[] = [
    ...(cfg.canAssign ? [{
      key: "select" as const,
      label: (
        <label className={styles.casilla}>
          <input
            type="checkbox"
            checked={selected.size > 0 && selected.size === visibleUsers.length}
            onChange={toggleSelectAll}
            aria-label="Seleccionar todos"
          />
        </label>
      ) as unknown as string,
      width: 44,
      render: (u: ApiUser) => (
        <label className={styles.casilla}>
          <input
            type="checkbox"
            checked={selected.has(u.id)}
            onChange={() => toggleSelect(u.id)}
            aria-label={`Seleccionar a ${u.nombre}`}
          />
        </label>
      ),
    }] : []),
    {
      key: "nombre", label: "Persona",
      render: (u) => (
        <div className={styles.persona}>
          <Avatar name={u.nombre} avatarUrl={u.avatarUrl} size={28} />
          <div className={styles.personaTexto}>
            <button type="button" className={styles.nombre} onClick={() => void openDrawer(u)} title={`${u.nombre} · ${u.email}`}>
              {u.nombre}
            </button>
            <span className={`${styles.sub} ${styles.soloTelefono}`}>
              {enFrase(userRoleLabel(u))}{u.department?.nombre ? ` · ${u.department.nombre}` : ""}
            </span>
            {/* Solo la excepción: «Solo los de su puesto» en cada fila era el mismo renglón repetido por cada cuenta. */}
            {tieneAccesosPropios(u) ? <span className={styles.sub}>{resumenDeAccesos(u.accesos)}</span> : null}
          </div>
        </div>
      ),
    },
    { key: "email", label: "Correo", render: (u) => <span className={styles.tenue}>{u.email}</span> },
    { key: "role", label: "Rol", render: (u) => enFrase(userRoleLabel(u)) },
    {
      key: "department", label: "Área",
      render: (u) => (
        <span title={u.employeeNumber ? `Nº de empleado ${u.employeeNumber}` : undefined}>{u.department?.nombre ?? "—"}</span>
      ),
    },
    {
      key: "isActive", label: "Estado",
      render: (u) => (
        <span className={styles.enLinea}>
          {isLocked(u) ? (
            <StatusBadge size="sm" label="Bloqueada" tone="danger" />
          ) : (
            <StatusBadge size="sm" label={u.isActive ? "Activa" : "Inactiva"} tone={u.isActive ? "success" : "neutral"} />
          )}
          {u.riskLevel === "high" || u.riskLevel === "medium" ? (
            <Badge size="sm" tone={u.riskLevel === "high" ? "danger" : "warning"} title={`Puntaje de riesgo ${u.riskScore ?? 0}`}>
              Riesgo {RISK_LABEL[u.riskLevel].toLowerCase()}
            </Badge>
          ) : null}
        </span>
      ),
    },
    {
      key: "lastLoginAt", label: "Último acceso",
      render: (u) => (
        <span
          className={u.lastLoginAt ? undefined : styles.tenue}
          style={{ fontVariantNumeric: "tabular-nums" }}
          data-acceso={u.lastLoginAt ? "" : undefined}
          title={u.activeSessions ? `${u.activeSessions} ${u.activeSessions === 1 ? "sesión abierta" : "sesiones abiertas"}` : u.lastLoginDevice ?? undefined}
        >
          {formatWhen(u.lastLoginAt)}
        </span>
      ),
    },
    ...(cfg.canAssign ? [{
      key: "id" as const, label: "Acciones" as const, align: "right" as const,
      render: (u: ApiUser) => (
        <div className={styles.acciones}>
          {/* Lápiz sin letrero: 16 «Editar» seguidos solo llenaban la pantalla de palabras. */}
          <button type="button" className={`${styles.mas} ${styles.editar}`} onClick={() => openEdit(u)} aria-label={`Editar la cuenta de ${u.nombre}`} title="Editar cuenta">
            <EditOutlinedIcon sx={{ fontSize: 16 }} aria-hidden />
          </button>
          <RowMenu label={u.nombre} actions={rowActions(u)} />
        </div>
      ),
    }] : []),
  ];

  const k = insights?.kpis;
  // Cuatro ceros gigantes no dicen nada: sin cuentas por atender, la cifra dice «Ninguna» (capataz 13-12, ceros-dominantes).
  const NINGUNA = "Ninguna";
  // Una gráfica sin un solo dato es una tarjeta vacía: solo se pinta la que tiene algo que enseñar, y las que quedan
  // se reparten el renglón (revisión a ojo del 13-12).
  const hayIniciosDeSesion = Boolean(insights?.trends.loginsSuccess14d.some((p) => p.count > 0));
  const hayIntentosFallidos = Boolean(insights?.trends.loginsFailed14d.some((p) => p.count > 0));
  const anchoDeAcceso = hayIniciosDeSesion && hayIntentosFallidos ? 4 : hayIniciosDeSesion || hayIntentosFallidos ? 6 : 4;
  // Sin ninguna gráfica, riesgo, áreas y dispositivos comparten un solo renglón de tres.
  const anchoDeReparto = hayIniciosDeSesion || hayIntentosFallidos ? 6 : 4;
  // «Nunca han entrado» ya es la primera cifra de arriba, y ahí sí filtra la lista: no se repite como aviso.
  const avisosDeSeguridad = (insights?.alerts ?? []).filter((a) => !/nunca han? entrado/i.test(a.message));
  // Una cuenta de riesgo bajo no es «mayor riesgo»: solo salen las que de verdad conviene revisar.
  const conRiesgo = (insights?.riskTop ?? []).filter((r) => r.riskLevel !== "low").slice(0, 6);
  const initialLoading = loading && !loaded;
  const clearFilters = () => { setUserSearch(""); setFilterActive(""); setFilterRisk(""); };

  return (
    <>
      <PageHeader
        eyebrow="Gobierno · Seguridad"
        title="Usuarios y roles"
        actions={cfg.canAssign ? (
          <>
            {/* Solo el dueño lo ve: restablecer la contraseña de cualquier cuenta volviendo a escribir la suya. */}
            <AccesoCuentasEnlace />
            <span className={styles.enlaceFisico}>
              <Button variant="ghost" onClick={() => { window.location.href = "/integra/people"; }}>
                Personas de acceso físico
              </Button>
            </span>
            <Button variant="secondary" onClick={() => void openRoleCreate()}>Nuevo rol</Button>
            <Button variant="primary" iconLeft="+" onClick={openCreate} disabled={initialLoading}>Nuevo usuario</Button>
          </>
        ) : undefined}
      />
      <HrModuleRail />

      {/* Cuatro cifras, las que piden hacer algo, y cada una filtra la lista (reestructura, 12-12-2026). Las de uso
          (sesiones abiertas, uso sostenido, verificación en dos pasos) bajaron con la seguridad de acceso. Las tarjetas
          existen desde la carga, con su alto, para que la lista no brinque (capataz 06-12: CLS 0.26). */}
      <div className={styles.cifras} role="group" aria-label="Filtrar cuentas">
        <StatRow cols={4}>
          {enTelefono && k && !k.neverLoggedIn ? null : <Stat
            label="Nunca han entrado"
            value={k ? k.neverLoggedIn || NINGUNA : "—"}
            hint={k?.neverLoggedIn ? "sin primer acceso" : undefined}
            icon={<LoginOutlinedIcon />}
            tone={k?.neverLoggedIn ? "warning" : "default"}
            onClick={() => setFilterActive(filterActive === "never" ? "" : "never")}
            pressed={filterActive === "never"}
            loading={!k && initialLoading}
          />}
          {enTelefono && k && !k.stale30d ? null : <Stat
            label="Sin entrar en 30 días"
            value={k ? k.stale30d || NINGUNA : "—"}
            hint={k?.stale30d ? "quizá sin uso" : undefined}
            icon={<HourglassEmptyRoundedIcon />}
            tone={k?.stale30d ? "warning" : "default"}
            onClick={() => setFilterActive(filterActive === "stale" ? "" : "stale")}
            pressed={filterActive === "stale"}
            loading={!k && initialLoading}
          />}
          {enTelefono && k && !k.locked ? null : <Stat
            label="Bloqueadas"
            value={k ? k.locked || NINGUNA : "—"}
            hint={k?.locked ? "por intentos fallidos" : undefined}
            icon={<LockOutlinedIcon />}
            tone={k?.locked ? "danger" : "default"}
            onClick={() => setFilterActive(filterActive === "locked" ? "" : "locked")}
            pressed={filterActive === "locked"}
            loading={!k && initialLoading}
          />}
          {enTelefono && k && !k.highRisk ? null : <Stat
            label="Riesgo alto"
            value={k ? k.highRisk || NINGUNA : "—"}
            hint={k?.highRisk ? "accesos por revisar" : k && k.mfaEnabled < k.total ? `${k.total - k.mfaEnabled} sin dos pasos` : undefined}
            icon={<GppMaybeOutlinedIcon />}
            tone={k?.highRisk ? "danger" : "default"}
            onClick={() => setFilterRisk(filterRisk === "high" ? "" : "high")}
            pressed={filterRisk === "high"}
            loading={!k && initialLoading}
          />}
        </StatRow>
      </div>

      {metaError && (
        <InlineAlert
          variant="warning"
          message={metaError}
          action={<Button size="sm" variant="secondary" onClick={() => void load()}>Reintentar</Button>}
          style={{ margin: "16px 0" }}
        />
      )}
      {error && loaded && (
        <InlineAlert
          variant="warning"
          title="No se pudo actualizar"
          message={`${error} Mostramos la última información cargada.`}
          action={<Button size="sm" variant="secondary" onClick={() => void load()}>Reintentar</Button>}
          style={{ margin: "16px 0" }}
        />
      )}

      {selected.size > 0 && cfg.canAssign && (
        <div
          role="region"
          aria-label="Acciones sobre la selección"
          style={{
            display: "flex", alignItems: "center", gap: 10, marginTop: 16, marginBottom: 8, flexWrap: "wrap",
            padding: "10px 14px", borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)",
            position: "sticky", top: 8, zIndex: 5,
          }}
        >
          <strong style={{ fontSize: "var(--ui-text-base)" }}>
            {selected.size === 1 ? "1 seleccionada" : `${selected.size} seleccionadas`}
          </strong>
          <Button variant="secondary" size="sm" onClick={() => bulkSetActive(true)}>Activar</Button>
          <Button variant="secondary" size="sm" onClick={() => bulkSetActive(false)}>Desactivar</Button>
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>Quitar selección</Button>
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        <FilterToolbar
          search={{ value: userSearch, onChange: setUserSearch, placeholder: "Nombre, correo, puesto o área", ariaLabel: "Buscar usuarios" }}
          selects={[
            {
              label: "Estado",
              value: filterActive,
              onChange: setFilterActive,
              options: [
                { value: "active", label: "Activas" },
                { value: "inactive", label: "Inactivas" },
                { value: "never", label: "Nunca han entrado" },
                { value: "stale", label: "Sin entrar en 30 días" },
                { value: "locked", label: "Bloqueadas" },
                { value: "propios", label: "Con accesos propios" },
              ],
              allowAll: true,
              allLabel: "Todas las cuentas",
            },
            {
              label: "Riesgo",
              value: filterRisk,
              onChange: setFilterRisk,
              options: [
                { value: "high", label: "Alto" },
                { value: "medium", label: "Medio" },
                { value: "low", label: "Bajo" },
              ],
              allowAll: true,
            },
          ]}
          onClear={clearFilters}
          resultCount={loaded ? visibleUsers.length : null}
          rightActions={users.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              iconLeft="⬇"
              onClick={() => exportToExcel(visibleUsers, [
                { key: "nombre", label: "Nombre" },
                { key: "email", label: "Correo" },
                { key: "role", label: "Rol", format: (_v, u) => userRoleLabel(u) },
                { key: "department", label: "Área", format: (v) => (v as ApiUser["department"])?.nombre ?? "—" },
                { key: "employeeNumber", label: "Nº empleado" },
                { key: "isActive", label: "Estado", format: (v) => (v ? "Activa" : "Inactiva") },
                { key: "riskScore", label: "Puntaje de riesgo" },
                { key: "riskLevel", label: "Nivel de riesgo", format: (v) => RISK_LABEL[String(v ?? "low")] ?? "Bajo" },
                { key: "activeSessions", label: "Sesiones abiertas" },
                { key: "lastLoginAt", label: "Último acceso", format: (v) => (v ? new Date(String(v)).toLocaleDateString("es-MX") : "Nunca") },
                { key: "lastLoginDevice", label: "Dispositivo" },
                { key: "mfaEnabled", label: "Verificación en dos pasos", format: (v) => (v ? "Sí" : "No") },
              ], "usuarios")}
            >
              Exportar a Excel
            </Button>
          ) : undefined}
        />
      </div>

      {/* Sin título cuando ya cargó: la barra de arriba ya dice «16 resultados». */}
      <Section className={styles.seccion} title={initialLoading ? "Cargando cuentas" : !loaded ? "Cuentas" : undefined}>
        {highlightId && loaded && (
          <p style={{ fontSize: "var(--ui-text-sm)", color: "var(--text-secondary)", margin: "0 0 12px" }}>
            La cuenta solicitada aparece al inicio de la lista.
          </p>
        )}
        {initialLoading && !error && <SkeletonList rows={8} tableLike />}
        {!loaded && !loading && error && (
          <InlineAlert
            variant="danger"
            title="No se pudieron cargar los usuarios"
            message={error}
            action={<Button size="sm" variant="secondary" onClick={() => void load()}>Reintentar</Button>}
          />
        )}
        {loaded && (
          <DataTable
            className={styles.tabla}
            columns={columns}
            rows={visibleUsers}
            rowKey={(u) => u.id}
            onRowClick={(u) => void openDrawer(u)}
            ariaLabel="Usuarios"
            emptyTitle={users.length === 0 ? "Aún no hay usuarios" : "Sin coincidencias"}
            emptyDescription={users.length === 0 ? "Da de alta la primera cuenta para empezar." : "Ninguna cuenta coincide con la búsqueda o los filtros."}
            emptyAction={
              users.length === 0
                ? (cfg.canAssign ? <Button size="sm" variant="secondary" onClick={openCreate}>Nuevo usuario</Button> : undefined)
                : <Button size="sm" variant="secondary" onClick={clearFilters}>Limpiar filtros</Button>
            }
          />
        )}
      </Section>

      {/* La lista de cuentas va primero (reestructura, 12-12-2026): la seguridad de acceso y la propia se consultan
          después de encontrar a la persona, no antes. */}
      {token && loaded && (
        <Section
          className={styles.seccion}
          title="Mi seguridad"
          subtitle="Código de 6 dígitos además de la contraseña."
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end", marginBottom: 8 }}>
            <div style={{ flex: "1 1 260px", minWidth: 0 }}>
              <div style={{ fontSize: "var(--ui-text-base)", color: "var(--text-secondary)", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                Verificación en dos pasos:
                <DashPill tone={myMfa?.mfaEnabled ? "positive" : "warning"}>
                  {myMfa?.mfaEnabled ? "Activa" : "Desactivada"}
                </DashPill>
              </div>
              {mfaSetup && (
                <div style={{ fontSize: "var(--ui-text-sm)", color: "var(--text-secondary)", wordBreak: "break-all", lineHeight: 1.5, maxWidth: "70ch" }}>
                  Agrega esta clave en tu app de autenticación: <code style={{ userSelect: "all" }}>{mfaSetup.secret}</code>
                  <div style={{ marginTop: 4, color: "var(--text-tertiary)" }}>Enlace de configuración: {mfaSetup.otpauthUrl}</div>
                </div>
              )}
            </div>
            {(mfaSetup || myMfa?.mfaEnabled) && (
              <div style={{ width: 170 }}>
                <FormField label="Código de 6 dígitos">
                  <input
                    style={{ ...inp, letterSpacing: "0.2em", fontVariantNumeric: "tabular-nums" }}
                    value={mfaToken}
                    onChange={(e) => setMfaToken(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                  />
                </FormField>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {!myMfa?.mfaEnabled && !mfaSetup && (
                <Button variant="secondary" loading={mfaBusy} onClick={() => void startMfaSetup()}>
                  Activar verificación
                </Button>
              )}
              {mfaSetup && (
                <Button variant="primary" loading={mfaBusy} disabled={mfaToken.length < 6} onClick={() => void confirmMfa()}>
                  Confirmar código
                </Button>
              )}
              {myMfa?.mfaEnabled && (
                <Button variant="ghost" loading={mfaBusy} onClick={() => void disableMfa()}>
                  Desactivar
                </Button>
              )}
            </div>
          </div>
        </Section>
      )}

      {/* Los avisos de seguridad llegan después que la lista: aquí abajo no la empujan al aparecer. */}
      {avisosDeSeguridad.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "24px 0 0" }}>
          {avisosDeSeguridad.map((a) => (
            <InlineAlert key={a.message} variant={a.severity} message={a.message} dense />
          ))}
        </div>
      )}

      {/* Uso y seguridad en un renglón de datos, no en cifras grandes: informan, pero no hay nada que abrir desde aquí
          (las que sí piden hacer algo son las cuatro tarjetas de arriba). */}
      {k && loaded && (
        <dl className={styles.hechos} aria-label="Uso y seguridad de acceso">
          <div>
            <dt>Cuentas activas</dt>
            <dd>{k.active} de {k.total}</dd>
          </div>
          <div>
            <dt>Entraron esta semana</dt>
            <dd>{k.activeLast7d}</dd>
          </div>
          <div>
            <dt>Uso sostenido (30 días)</dt>
            <dd>{k.retentionProxy30d} %</dd>
          </div>
          <div>
            <dt>Sesiones abiertas</dt>
            <dd>{k.activeSessions}</dd>
          </div>
          <div>
            <dt>Verificación en dos pasos</dt>
            <dd className={k.mfaCoveragePct < 20 ? styles.aviso : undefined}>{k.mfaEnabled} de {k.total} cuentas</dd>
          </div>
        </dl>
      )}

      {insights && loaded && (
        <DashGrid>
          {hayIniciosDeSesion ? (
          <DashCol span={anchoDeAcceso}>
            <DashPanel title="Inicios de sesión" subtitle="Últimos 14 días">
              <MiniBars
                label="Inicios de sesión exitosos"
                points={insights.trends.loginsSuccess14d.map((p) => ({ label: p.date, count: p.count }))}
              />
            </DashPanel>
          </DashCol>
          ) : null}
          {hayIntentosFallidos ? (
          <DashCol span={anchoDeAcceso}>
            <DashPanel title="Intentos fallidos" subtitle="Últimos 14 días · un pico puede indicar un ataque">
              <MiniBars
                label="Intentos fallidos"
                points={insights.trends.loginsFailed14d.map((p) => ({ label: p.date, count: p.count }))}
                color="var(--danger)"
              />
            </DashPanel>
          </DashCol>
          ) : null}
          <DashCol span={anchoDeAcceso}>
            <DashPanel title="Mayor riesgo" subtitle="Cuentas que conviene revisar primero">
              <div style={{ display: "flex", flexDirection: "column" }}>
                {conRiesgo.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      const u = users.find((x) => x.id === r.id);
                      if (u) void openDrawer(u);
                    }}
                    style={{
                      display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, minHeight: 44,
                      background: "none", border: "none", padding: "4px 6px", borderRadius: 8, cursor: "pointer", textAlign: "left",
                    }}
                  >
                    <span style={{ fontSize: "var(--ui-text-sm)", fontWeight: 600, color: "var(--foreground)" }}>{r.nombre}</span>
                    <RiskTag level={r.riskLevel} score={r.riskScore} />
                  </button>
                ))}
                {!conRiesgo.length && (
                  <span style={{ fontSize: "var(--ui-text-sm)", color: "var(--text-tertiary)" }}>Ninguna cuenta con riesgo medio o alto.</span>
                )}
              </div>
            </DashPanel>
          </DashCol>
          <DashCol span={anchoDeReparto}>
            <DashPanel title="Cuentas por área" subtitle={`${insights.distributions.byDepartment.length} departamentos`}>
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {insights.distributions.byDepartment.slice(0, 6).map((d) => (
                  <div key={d.name} style={{ display: "grid", gridTemplateColumns: "minmax(90px, 140px) 1fr 32px", gap: 10, alignItems: "center" }}>
                    <span style={{ fontSize: "var(--ui-text-sm)", color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
                    <div style={{ height: 6, borderRadius: 999, background: "var(--surface)", overflow: "hidden" }}>
                      <div style={{
                        height: "100%",
                        width: `${(d.count / Math.max(1, insights.kpis.total)) * 100}%`,
                        background: "var(--primary)", borderRadius: 999,
                      }} />
                    </div>
                    <span style={{ fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{d.count}</span>
                  </div>
                ))}
              </div>
            </DashPanel>
          </DashCol>
          <DashCol span={anchoDeReparto}>
            <DashPanel title="Dispositivos de acceso" subtitle="Último dispositivo con el que entró cada cuenta">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {insights.distributions.byDevice.length === 0 && (
                  <span style={{ fontSize: "var(--ui-text-sm)", color: "var(--text-tertiary)" }}>Aún no hay datos de dispositivos.</span>
                )}
                {insights.distributions.byDevice.map((d) => (
                  <DashPill key={d.name} tone="accent">{d.name}: {d.count}</DashPill>
                ))}
              </div>
            </DashPanel>
          </DashCol>
        </DashGrid>
      )}

      {/* Qué alcanza cada rol: lo que el sistema aplica de verdad, no las casillas. */}
      {/* Espera a la lista: si sale antes, brinca cuando la tabla reemplaza al esqueleto (CLS). */}
      {loaded ? (
        <Section className={styles.seccion} style={{ marginTop: 32 }}>
          <RoleAccessMatrix token={token} />
        </Section>
      ) : null}

      {/* Panel lateral de acceso */}
      {drawerUser && (
        <div
          role="presentation"
          style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 200,
            display: "flex", justifyContent: "flex-end",
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setDrawerUser(null); }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="users-drawer-title"
            style={{
              width: "min(460px, 100%)", height: "100%", background: "var(--surface)",
              borderLeft: "1px solid var(--border)", padding: "20px 20px 28px", overflowY: "auto",
              display: "flex", flexDirection: "column", gap: 16,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ display: "flex", gap: 12, minWidth: 0 }}>
                <Avatar name={drawerUser.nombre} avatarUrl={drawerUser.avatarUrl} size={44} />
                <div style={{ minWidth: 0 }}>
                  <h2 id="users-drawer-title" style={{ margin: 0, fontSize: 18, fontFamily: "var(--nx-font-display)" }}>{drawerUser.nombre}</h2>
                  <p style={{ margin: "2px 0 0", fontSize: "var(--ui-text-sm)", color: "var(--text-secondary)", wordBreak: "break-all" }}>{drawerUser.email}</p>
                  <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <Tag variant="accent" size="md">{enFrase(userRoleLabel(drawerUser))}</Tag>
                    <RiskTag level={drawerUser.riskLevel} score={drawerUser.riskScore} />
                    <Tag variant={drawerUser.mfaEnabled ? "positive" : "warning"} size="md">
                      {drawerUser.mfaEnabled ? "Dos pasos activa" : "Sin dos pasos"}
                    </Tag>
                    {drawerUser.mfaEnabled && (
                      <Button size="xs" variant="ghost" onClick={() => quitarDosPasos(drawerUser)}>
                        Quitar dos pasos
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setDrawerUser(null)} aria-label="Cerrar panel" style={iconBtn}>✕</button>
            </div>

            <Link href={`/erp/hr/${drawerUser.id}`} style={{ fontSize: "var(--ui-text-sm)", color: "var(--primary)", fontWeight: 600 }}>
              Ver expediente de RR. HH. →
            </Link>

            {integraSchedule?.schedule && (
              <div style={{ padding: 12, borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                <SectionLabel>Horario de acceso físico</SectionLabel>
                <div style={{ fontSize: "var(--ui-text-base)", fontWeight: 600, color: "var(--foreground)" }}>
                  {integraSchedule.schedule.label}
                </div>
                <p style={{ margin: "6px 0 0", fontSize: "var(--ui-text-sm)", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                  {integraSchedule.schedule.hint}
                </p>
                <p style={{ margin: "8px 0 0", fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)" }}>
                  Nº de empleado en lectores: <strong style={{ fontVariantNumeric: "tabular-nums" }}>{integraSchedule.employeeNumber || "—"}</strong>
                  {integraSchedule.targetIps && integraSchedule.targetIps.length > 0
                    ? ` · ${integraSchedule.targetIps.length} ${integraSchedule.targetIps.length === 1 ? "lector" : "lectores"}`
                    : ""}
                </p>
                <Link
                  href={integraSchedule.schedule.integraEditorPath || "/integra/people"}
                  style={{ display: "inline-block", marginTop: 8, fontSize: "var(--ui-text-sm)", color: "var(--primary)" }}
                >
                  Editar horario semanal →
                </Link>
              </div>
            )}

            <AccesosDePersona
              key={drawerUser.id}
              puesto={enFrase(userRoleLabel(drawerUser))}
              cuadros={drawerCuadros}
              accesos={drawerUser.accesos ?? []}
              puedeCambiar={Boolean(currentUser?.isSuperAdmin)}
              guardando={guardandoAccesos}
              onCambiar={(siguientes) => void cambiarAccesos(drawerUser, siguientes)}
            />

            {drawerUser.riskFactors && drawerUser.riskFactors.length > 0 && (
              <div style={{ padding: 12, borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                <SectionLabel>Por qué tiene riesgo</SectionLabel>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: "var(--ui-text-sm)", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                  {drawerUser.riskFactors.map((f) => <li key={f}>{f}</li>)}
                </ul>
              </div>
            )}

            {cfg.canAssign && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Button variant="secondary" size="sm" onClick={() => forceLogout(drawerUser)}>Cerrar todas las sesiones</Button>
                {!drawerUser.email?.includes("@privacy.nexara.local") && (
                  <Button variant="danger" size="sm" onClick={() => eraseSubject(drawerUser)}>Borrar datos personales</Button>
                )}
              </div>
            )}

            <div role="tablist" aria-label="Detalle de acceso" style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--border)" }}>
              {([
                ["sessions", `Sesiones${sessions.length ? ` (${sessions.length})` : ""}`],
                ["activity", "Actividad"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === key}
                  onClick={() => setDrawerTab(key)}
                  style={{
                    minHeight: 40, padding: "8px 14px", background: "none", border: "none", cursor: "pointer", fontSize: "var(--ui-text-base)",
                    fontWeight: drawerTab === key ? 650 : 500,
                    color: drawerTab === key ? "var(--text-primary)" : "var(--text-secondary)",
                    borderBottom: `2px solid ${drawerTab === key ? "var(--primary)" : "transparent"}`, marginBottom: -1,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {drawerLoading ? (
              <SkeletonList rows={3} />
            ) : drawerTab === "sessions" ? (
              <div role="tabpanel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {sessions.length === 0 && <span style={{ fontSize: "var(--ui-text-sm)", color: "var(--text-tertiary)" }}>No hay sesiones registradas.</span>}
                {sessions.map((s) => {
                  const active = !s.revokedAt && new Date(s.expiresAt) > new Date();
                  return (
                    <div key={s.id} style={{ padding: 12, borderRadius: 10, border: "1px solid var(--border)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                        <strong style={{ fontSize: "var(--ui-text-base)" }}>{s.device || "Dispositivo sin nombre"}</strong>
                        <Tag variant={active ? "positive" : "neutral"} size="sm" dot>{active ? "Abierta" : s.revokedAt ? "Cerrada" : "Vencida"}</Tag>
                      </div>
                      <div style={{ fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)", marginTop: 6 }}>
                        Última actividad {formatWhen(s.lastSeenAt)}{s.ipAddress ? ` · IP ${s.ipAddress}` : ""}
                      </div>
                      {active && cfg.canAssign && (
                        <Button variant="ghost" size="sm" onClick={() => void revokeOneSession(s.id)} style={{ marginTop: 8, color: "var(--ui-danger-text, var(--danger))" }}>
                          Cerrar esta sesión
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <ul role="tabpanel" style={{ display: "flex", flexDirection: "column", listStyle: "none", margin: 0, padding: 0 }}>
                {activity.length === 0 && <li style={{ fontSize: "var(--ui-text-sm)", color: "var(--text-tertiary)" }}>Sin actividad de acceso reciente.</li>}
                {activity.map((a) => (
                  <li key={a.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                    <div style={{ fontSize: "var(--ui-text-sm)", fontWeight: 600 }}>{authActionLabel(a.action)}</div>
                    <div style={{ fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)" }}>
                      {formatWhen(a.createdAt)}{a.ipAddress ? ` · IP ${a.ipAddress}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}

      {desactivar && (
        <DesactivarCuenta
          open
          nombre={desactivar.u.nombre}
          cotizaciones={desactivar.cotizaciones}
          candidatos={[
            // Dirección no sale en la lista de cuentas: quien desactiva también puede quedárselas.
            ...(currentUser?.id && currentUser.id !== desactivar.u.id && !users.some((x) => x.id === currentUser.id)
              ? [{ id: currentUser.id, nombre: `${currentUser.nombre ?? "Yo"} (yo)` }]
              : []),
            ...users
              .filter((x) => x.isActive && x.id !== desactivar.u.id)
              .map((x) => ({ id: x.id, nombre: x.nombre, puesto: enFrase(userRoleLabel(x)) })),
          ]}
          ocupado={desactivando}
          onCancelar={() => setDesactivar(null)}
          onConfirmar={(aUserId) => void pasarYDesactivar(aUserId)}
        />
      )}

      <Modal
        open={modal === "create" || modal === "edit"}
        onClose={closeModal}
        title={modal === "create" ? "Nuevo usuario" : `Editar a ${target?.nombre ?? ""}`}
        maxWidth={600}
        footer={
          <>
            <Button variant="ghost" onClick={closeModal}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={() => void saveUser()}
              loading={saving}
              disabled={roles.length === 0 || depts.length === 0}
            >
              {modal === "create" ? "Crear usuario" : "Guardar cambios"}
            </Button>
          </>
        }
      >
        <p style={{ margin: "0 0 16px", fontSize: "var(--ui-text-sm)", color: "var(--text-secondary)", lineHeight: 1.5 }}>
          {modal === "create"
            ? "Con nombre, correo y rol basta. El número de empleado se genera solo y es el mismo que usan los lectores de acceso."
            : "Actualiza los datos, el rol y el número de empleado vinculado a los lectores de acceso."}
        </p>
        <FormGrid>
          <FormField label="Nombre completo" fullWidth>
            <input
              value={form.nombre}
              onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
              style={inp}
              placeholder="Ej. Ariadna Sierra"
              autoComplete="name"
              required
            />
          </FormField>
          <FormField label="Correo" fullWidth>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              style={inp}
              placeholder="nombre@empresa.com"
              autoComplete="email"
              required
            />
          </FormField>
          {modal === "create" && (
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={checkRow}>
                <input
                  type="checkbox"
                  checked={form.autoPassword}
                  style={{ width: 18, height: 18 }}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setForm((f) => ({
                      ...f,
                      autoPassword: on,
                      password: on ? generateTempPassword() : "",
                    }));
                  }}
                />
                Generar contraseña temporal automáticamente
              </label>
              {!form.autoPassword ? (
                <FormField label="Contraseña inicial" hint="Mínimo 6 caracteres.">
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    style={inp}
                    autoComplete="new-password"
                  />
                </FormField>
              ) : (
                <p style={{ margin: 0, fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)" }}>
                  Se mostrará una sola vez al crear la cuenta.
                </p>
              )}
            </div>
          )}
          <FormField label="Rol">
            <Selector
              value={form.roleId}
              onChange={(e) => {
                const roleId = e.target.value;
                setForm((f) => ({ ...f, roleId, moduleAccess: null }));
                void loadRoleNavPreview(roleId);
              }}
              disabled={roles.length === 0}
            >
              <option value="">Selecciona un rol</option>
              {roles.map((r) => (
                <option key={r.id} value={String(r.id)}>{friendlyRole(r.nombre, r.orgRoleKey)}</option>
              ))}
            </Selector>
          </FormField>
          <FormField label="Departamento">
            <Selector
              value={form.departmentId}
              onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))}
              disabled={depts.length === 0}
            >
              <option value="">Selecciona un departamento</option>
              {depts.map((d) => (
                <option key={d.id} value={String(d.id)}>{d.nombre}</option>
              ))}
            </Selector>
          </FormField>
          {modal === "edit" && currentUser?.isSuperAdmin && accesos ? (
            <FormField label="Accesos" optional fullWidth hint="Solo dirección general los cambia.">
              {ACCESOS_PERSONA.map((a) => (
                <label key={a.clave} style={checkRow}>
                  <input
                    type="checkbox"
                    style={{ width: 18, height: 18 }}
                    checked={accesos.includes(a.clave)}
                    onChange={(e) =>
                      setAccesos((prev) => {
                        const actual = prev ?? [];
                        return e.target.checked ? [...new Set([...actual, a.clave])] : actual.filter((x) => x !== a.clave);
                      })
                    }
                  />
                  <span style={{ display: "flex", flexDirection: "column" }}>
                    <span>{a.etiqueta}</span>
                    <span style={{ fontSize: "var(--ui-text-xs)", color: "var(--ui-fg-3)" }}>{a.ayuda}</span>
                  </span>
                </label>
              ))}
            </FormField>
          ) : null}
          {modal === "edit" && (
            <FormField label="Reporta a" optional fullWidth>
              <Selector
                value={form.managerId}
                onChange={(e) => setForm((f) => ({ ...f, managerId: e.target.value }))}
              >
                <option value="">Sin jefe directo</option>
                {activeManagers.filter((u) => u.id !== target?.id).map((u) => (
                  <option key={u.id} value={String(u.id)}>{u.nombre} · {userRoleLabel(u)}</option>
                ))}
              </Selector>
            </FormField>
          )}
          <div style={{ gridColumn: "1 / -1" }}>
            <UserAccessTree
              value={form.moduleAccess}
              defaultModes={roleDefaultModes}
              onChange={(next) => setForm((f) => ({ ...f, moduleAccess: next }))}
            />
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={checkRow}>
              <input
                type="checkbox"
                checked={form.autoEmployeeNumber}
                style={{ width: 18, height: 18 }}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    autoEmployeeNumber: e.target.checked,
                    employeeNumber: e.target.checked ? "" : f.employeeNumber,
                  }))
                }
              />
              Asignar número de empleado automáticamente
            </label>
            {!form.autoEmployeeNumber ? (
              <FormField label="Número de empleado" hint="Debe coincidir con el código registrado en los lectores de acceso.">
                <input
                  value={form.employeeNumber}
                  onChange={(e) => setForm((f) => ({ ...f, employeeNumber: e.target.value }))}
                  style={inp}
                  placeholder="Mismo código que en los lectores"
                />
              </FormField>
            ) : (
              <p style={{ margin: 0, fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)" }}>
                Se asigna el siguiente número libre de la empresa.
              </p>
            )}
            <p style={{ margin: "10px 0 0", fontSize: "var(--ui-text-xs)", color: "var(--text-secondary)", lineHeight: 1.5 }}>
              <strong style={{ fontWeight: 600 }}>Horario de acceso físico:</strong> al crear la cuenta o cambiar su rol o estado,
              se aplica automáticamente la plantilla correspondiente en los lectores. El horario semanal detallado se edita en Personas de acceso físico.
            </p>
          </div>
        </FormGrid>
        {saveErr && <InlineAlert message={saveErr} style={{ marginTop: 14 }} />}
      </Modal>

      <Modal
        open={!!createdCreds}
        onClose={() => setCreatedCreds(null)}
        title="Usuario creado"
        maxWidth={460}
        footer={createdCreds ? (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                void navigator.clipboard?.writeText(
                  `${createdCreds.email}\n${createdCreds.password}\n${createdCreds.employeeNumber || ""}`,
                );
                toast.success("Datos copiados");
              }}
            >
              Copiar datos
            </Button>
            <Button variant="secondary" onClick={() => { window.location.href = "/integra/people"; }}>
              Registrar rostro
            </Button>
            <Button variant="primary" onClick={() => setCreatedCreds(null)}>Listo</Button>
          </>
        ) : undefined}
      >
        {createdCreds && (
          <>
            <InlineAlert
              variant="warning"
              message="Guarda la contraseña temporal ahora: no volverá a mostrarse."
              dense
              style={{ marginBottom: 14 }}
            />
            <dl style={{ margin: 0, display: "grid", gap: 12, fontSize: "var(--ui-text-base)" }}>
              <div>
                <dt style={{ fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)" }}>Nombre</dt>
                <dd style={{ margin: 0, fontWeight: 600 }}>{createdCreds.nombre}</dd>
              </div>
              <div>
                <dt style={{ fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)" }}>Correo</dt>
                <dd style={{ margin: 0 }}>{createdCreds.email}</dd>
              </div>
              <div>
                <dt style={{ fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)" }}>Número de empleado</dt>
                <dd style={{ margin: 0, fontVariantNumeric: "tabular-nums" }}>
                  {createdCreds.employeeNumber || "Asignado automáticamente (consúltalo en la lista)"}
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: "var(--ui-text-xs)", color: "var(--text-tertiary)" }}>Contraseña temporal</dt>
                <dd style={{ margin: 0 }}>
                  <code style={{ userSelect: "all", fontSize: "var(--ui-text-base)" }}>{createdCreds.password}</code>
                </dd>
              </div>
            </dl>
          </>
        )}
      </Modal>

      <Modal
        open={modal === "role"}
        onClose={closeModal}
        title="Nuevo rol"
        footer={
          <>
            <Button variant="ghost" onClick={closeModal}>Cancelar</Button>
            <Button variant="primary" onClick={() => void saveRole()} loading={saving}>Crear rol</Button>
          </>
        }
      >
        <FormGrid>
          <FormField label="Nombre del rol" fullWidth>
            <input
              value={roleForm.nombre}
              onChange={(e) => setRoleForm((f) => ({ ...f, nombre: e.target.value }))}
              style={inp}
              placeholder="Ej. Coordinador de compras"
            />
          </FormField>
          <FormField label="Basar en un rol existente" optional fullWidth hint="Copia los permisos iniciales del rol elegido.">
            <Selector value={roleForm.templateKey} onChange={(e) => setRoleForm((f) => ({ ...f, templateKey: e.target.value }))}>
              <option value="">Empezar sin permisos</option>
              {roleTemplates.map((t) => (
                <option key={t.orgRoleKey} value={t.orgRoleKey}>{t.label || friendlyRole(t.nombre, t.orgRoleKey)}</option>
              ))}
            </Selector>
          </FormField>
        </FormGrid>
        {saveErr && <InlineAlert message={saveErr} style={{ marginTop: 14 }} />}
      </Modal>

      <Modal
        open={modal === "password" && !!target}
        onClose={closeModal}
        title="Cambiar contraseña"
        maxWidth={420}
        footer={
          <>
            <Button variant="ghost" onClick={closeModal}>Cancelar</Button>
            <Button variant="primary" onClick={() => void savePassword()} loading={saving}>Cambiar contraseña</Button>
          </>
        }
      >
        {target && (
          <p style={{ margin: "0 0 16px", fontSize: "var(--ui-text-sm)", color: "var(--text-secondary)" }}>{target.nombre} · {target.email}</p>
        )}
        <FormGrid>
          <FormField label="Nueva contraseña" fullWidth hint="Mínimo 6 caracteres.">
            <input
              type="password"
              value={pwForm.newPassword}
              onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
              style={inp}
              autoComplete="new-password"
            />
          </FormField>
          <FormField
            label="Confirmar contraseña"
            fullWidth
            error={pwForm.confirm && pwForm.confirm !== pwForm.newPassword ? "Las contraseñas no coinciden." : null}
          >
            <input
              type="password"
              value={pwForm.confirm}
              onChange={(e) => setPwForm((f) => ({ ...f, confirm: e.target.value }))}
              style={inp}
              autoComplete="new-password"
            />
          </FormField>
        </FormGrid>
        {saveErr && <InlineAlert message={saveErr} style={{ marginTop: 14 }} />}
      </Modal>

      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
    </>
  );
}

const iconBtn: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 36,
  height: 36,
  background: "none",
  border: "1px solid var(--border)",
  borderRadius: 8,
  cursor: "pointer",
  fontSize: 16,
  lineHeight: 1,
  color: "var(--text-secondary)",
};
