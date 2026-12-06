"use client";

import { useCallback, useEffect, useState } from "react";
import { buildApiUrl } from "@/lib/api-base";
import { contar } from "@/lib/plural";
import s from "./RoleAccessMatrix.module.css";

/**
 * Qué alcanza realmente cada rol.
 *
 * El acceso está repartido entre las banderas del rol, su plantilla, la matriz
 * de URLs y la lista de permisos. Sin esta vista no había forma de responder
 * "¿qué podrá hacer este rol?" sin asignárselo a alguien y esperar a que
 * chocara con un permiso denegado.
 */

type ModuleAccess = { module: string; scope: string; methods: string };

type RoleAccess = {
  id: number;
  nombre: string;
  orgRoleKey: string | null;
  nivelAutoridad: number;
  acceso: {
    resolvedRoleKey: string | null;
    recognizedByMatrix: boolean;
    isSuperAdmin: boolean;
    modules: ModuleAccess[];
    panels: string[];
  };
};

const SCOPE_LABEL: Record<string, string> = {
  read: "Consulta",
  write: "Edición",
  approve: "Aprobación",
  admin: "Administración",
};

/** Nombre en español de cada módulo de la matriz (07-11): la cabecera mostraba los códigos internos. */
const MODULO_LABEL: Record<string, string> = {
  "access-control": "Control de acceso",
  "account-access": "Cuentas y acceso",
  "accounting": "Contabilidad",
  "activities": "Actividades",
  "activity-evidence": "Evidencias de actividad",
  "ai": "Asistente IA",
  "assets": "Activos",
  "attendance": "Asistencia",
  "case-studies": "Casos de éxito",
  "catalog": "Catálogo",
  "cctv-disenos": "Diseños de cámaras",
  "chat": "Chat",
  "client-ticket-requests": "Solicitudes de clientes",
  "clients": "Clientes",
  "company": "Empresa",
  "contact-messages": "Mensajes del sitio",
  "costos": "Costos",
  "cotizaciones": "Cotizaciones",
  "devices": "Dispositivos",
  "documents": "Documentos",
  "evidences": "Evidencias",
  "executive": "Vista ejecutiva",
  "expenses": "Gastos",
  "festivos": "Días festivos",
  "formatos-actividad": "Formatos de actividad",
  "gps": "GPS",
  "grabaciones-reuniones": "Grabaciones de reuniones",
  "hero-slides": "Portada del sitio",
  "hero-video": "Video del sitio",
  "integra": "INTEGRA",
  "internal-comunicados": "Comunicados",
  "inventories": "Inventarios",
  "kb": "Base de conocimiento",
  "lab": "Laboratorio",
  "lunch-breaks": "Comidas",
  "maintenance": "Mantenimiento",
  "maintenance-contracts": "Contratos de mantenimiento",
  "me": "Mi cuenta",
  "news": "Noticias",
  "newsletter": "Boletín",
  "noc": "Monitoreo (NOC)",
  "operational-projects": "Proyectos operativos",
  "procurement": "Compras",
  "projects": "Proyectos (comercial)",
  "proyectos": "Proyectos",
  "reuniones": "Reuniones",
  "service-clients": "Clientes de servicio",
  "service-sheets": "Hojas de servicio",
  "sla": "SLA",
  "sla-tracker": "Seguimiento de SLA",
  "smart-quote": "Cotizador",
  "social-posts": "Redes sociales",
  "stock": "Existencias",
  "studio": "Contenido del sitio",
  "tool-requests": "Préstamo de herramientas",
  "users": "Usuarios",
  "vehicles": "Vehículos",
  "ventas": "Ventas",
  "viaticos": "Viáticos",
  "viatics": "Viáticos (aprobación)",
  "warehouse": "Almacén",
  "workflow": "Flujos de aprobación",
};

const etiquetaModulo = (m: string) => MODULO_LABEL[m] ?? m;

const SCOPE_STYLE: Record<string, { bg: string; fg: string }> = {
  read: { bg: "var(--ui-neutral-bg, var(--ui-surface-2))", fg: "var(--ui-fg-2)" },
  write: { bg: "var(--ui-info-bg)", fg: "var(--ui-info-text, var(--ui-info))" },
  approve: { bg: "var(--ui-warning-bg)", fg: "var(--ui-warning-text, var(--ui-warning))" },
  admin: { bg: "var(--ui-success-bg)", fg: "var(--ui-success-text, var(--ui-success))" },
};

const ORDEN_ALCANCE = ["admin", "approve", "write", "read"] as const;

const estiloAlcance = (alcance: string): React.CSSProperties => {
  const e = SCOPE_STYLE[alcance] ?? SCOPE_STYLE.read;
  return { background: e.bg, color: e.fg };
};

export default function RoleAccessMatrix({ token }: { token?: string | null }) {
  const [roles, setRoles] = useState<RoleAccess[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl("roles/access-matrix"), {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) throw new Error(`No se pudo cargar la matriz (${res.status})`);
      setRoles(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar la matriz de accesos");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const orphanRoles = roles.filter((r) => !r.acceso.recognizedByMatrix);

  if (loading) return <p style={{ color: "var(--ui-fg-2)" }}>Cargando matriz de accesos…</p>;
  if (error) return <p style={{ color: "var(--ui-danger-text, var(--ui-danger))" }}>{error}</p>;

  return (
    <section style={{ display: "grid", gap: 16 }}>
      <header>
        <h3 style={{ margin: 0, fontSize: "var(--ui-section-title, 16px)", fontWeight: 650 }}>Qué alcanza cada rol</h3>
        <p style={{ margin: "4px 0 0", color: "var(--ui-fg-2)", fontSize: 14 }}>
          Resuelto contra la matriz de permisos. Es lo que el sistema aplica de verdad,
          no lo que dicen las casillas del formulario.
        </p>
      </header>

      {orphanRoles.length > 0 && (
        <div
          role="alert"
          style={{
            padding: 12,
            borderRadius: 8,
            background: "var(--ui-danger-bg)",
            color: "var(--ui-danger-text, var(--ui-danger))",
            fontSize: 14,
          }}
        >
          <strong>
            {contar(orphanRoles.length, "rol", "roles")} sin plantilla reconocida:{" "}
            {orphanRoles.map((r) => r.nombre).join(", ")}.
          </strong>{" "}
          No tienen línea base de permisos; quien los use no podrá entrar a casi nada.
          Reasígnalos a una plantilla desde la edición del rol.
        </div>
      )}

      <ul className={s.lista}>
        {roles.map((role) => {
          const abierto = expanded === role.id;
          const porAlcance = ORDEN_ALCANCE.map((alcance) => ({
            alcance,
            modulos: role.acceso.modules
              .filter((x) => x.scope === alcance)
              .sort((a, b) => etiquetaModulo(a.module).localeCompare(etiquetaModulo(b.module), "es")),
          })).filter((g) => g.modulos.length > 0);
          const total = role.acceso.modules.length;
          const idDetalle = `rol-acceso-${role.id}`;
          return (
            <li key={role.id} className={s.rol}>
              <button
                type="button"
                className={s.cabeza}
                aria-expanded={abierto}
                aria-controls={idDetalle}
                onClick={() => setExpanded(abierto ? null : role.id)}
              >
                <span className={s.nombre}>
                  <strong>{role.nombre}</strong>
                  <span>
                    {role.acceso.isSuperAdmin
                      ? "Acceso total a todos los módulos"
                      : `${role.acceso.resolvedRoleKey ?? "Sin plantilla"} · ${contar(total, "módulo", "módulos")}`}
                  </span>
                </span>
                {!role.acceso.isSuperAdmin ? (
                  <span className={s.cuentas} aria-hidden="true">
                    {porAlcance.map((g) => (
                      <span key={g.alcance} className={s.chip} style={estiloAlcance(g.alcance)}>
                        {g.modulos.length} {SCOPE_LABEL[g.alcance]}
                      </span>
                    ))}
                  </span>
                ) : null}
                <span className={s.flecha} aria-hidden="true">›</span>
              </button>
              {abierto ? (
                <div id={idDetalle} className={s.detalle}>
                  {role.acceso.isSuperAdmin ? (
                    <p style={{ margin: 0, color: "var(--ui-fg-2)" }}>Este rol entra a todo y puede administrar cada módulo.</p>
                  ) : porAlcance.length === 0 ? (
                    <p style={{ margin: 0, color: "var(--ui-fg-2)" }}>Este rol no alcanza ningún módulo.</p>
                  ) : (
                    porAlcance.map((g) => (
                      <div key={g.alcance} className={s.grupo}>
                        <h4>
                          {SCOPE_LABEL[g.alcance]} · {g.modulos.length}
                        </h4>
                        <ul className={s.modulos}>
                          {g.modulos.map((x) => (
                            <li key={x.module} className={s.chip} style={estiloAlcance(g.alcance)} title={`Métodos: ${x.methods}`}>
                              {etiquetaModulo(x.module)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <p className={s.leyenda}>
        Consulta: solo ve. Edición: crea y cambia. Aprobación: además autoriza. Administración: control completo del módulo.
      </p>
    </section>
  );
}

