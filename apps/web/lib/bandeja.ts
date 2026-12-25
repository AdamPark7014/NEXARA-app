/**
 * Bandeja única de Aprobaciones (Adam, 15-11-2026: «hay módulos sin info, ¿para qué?»). Junta lo que
 * espera la firma de quien la abre y que vive en otros módulos: evidencias por revisar, viáticos por
 * autorizar, horas extra y descuentos de la semana, solicitudes de equipo y firmas de flujo.
 *
 * Cada fuente se pide por separado y lo que no le toca a esa persona (403) o falla se calla: la bandeja
 * enseña lo que sí pudo leer y nunca un error de permisos.
 */
import { erpFetch } from "@/lib/erp-api";
import { financeFetch } from "@/lib/finance-api";
import { rutaControlSemanal } from "@/lib/control-nomina-api";
import { modulosOcultos } from "@/lib/use-hidden-modules";
import { lunesDe, sumarDias } from "@/lib/control-nomina";
import { accionDe, leerDecisiones, type ClaveDecision, type ComoSeDecide, type ElementoDecision, type GrupoDecision } from "@/lib/decisiones";

export type ElementoBandeja = { titulo: string; detalle?: string; persona?: string; avatarUrl?: string | null };

export type GrupoBandeja = {
  clave: "extras" | "descuentos" | "bajasRevisar" | ClaveDecision;
  titulo: string;
  cantidad: number;
  /** Una frase con lo que importa: importe, horas, desde cuándo. */
  resumen: string;
  accion: string;
  href: string;
  ejemplos: ElementoBandeja[];
  /** Importe total en MXN cuando el grupo es de dinero (viáticos): así no sale «Sin importe» junto a «$950 pedidos». */
  importe?: number;
  /** Grupos de `me/decisiones`: cada elemento se decide ahí mismo (aprobar o rechazar con motivo). */
  decisiones?: ElementoDecision[];
  /** Con qué verbo y qué ruta se deciden esos elementos. */
  accionDecision?: string;
  decision?: ComoSeDecide | null;
};

const MXN0 = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });

/** Los grupos de «Lo que me toca decidir» con la forma de la bandeja. */
export function gruposDeDecision(decisiones: GrupoDecision[] | null | undefined): GrupoBandeja[] {
  return (decisiones ?? [])
    .filter((g) => g.cantidad > 0)
    .map((g) => {
      // La cuenta va en el encabezado y el importe de una sola, en su renglón: aquí solo lo que no dice ninguno.
      const resumen =
        (g.clave === "gastos" || g.clave === "viaticos") && g.importe && g.cantidad > 1
          ? `Suman ${MXN0.format(g.importe)}`
          : g.clave === "cotizaciones"
            ? g.cantidad === 1 ? "Te pidieron revisarla antes de enviarla" : "Te pidieron revisarlas antes de enviarlas"
            : "";
      return {
        clave: g.clave,
        titulo: g.titulo,
        cantidad: g.cantidad,
        resumen,
        accion: g.clave === "cotizaciones" ? "Ver cotizaciones" : "Ver todo",
        href: g.href,
        ejemplos: [],
        importe: g.importe ?? undefined,
        decisiones: g.elementos,
        accionDecision: accionDe(g),
        decision: g.decision,
      };
    });
}

/**
 * Los grupos de `me/decisiones` con los que la bandeja arma de cada módulo, sin repetir: lo que la API ya junta manda,
 * porque trae solo lo que le toca a esta persona y se decide ahí mismo. Las evidencias (se revisan en lote, con sus
 * fotos) y las firmas de flujo (tienen su propia lista con la cadena completa) se quedan como estaban.
 */
const CON_LISTA_PROPIA: ReadonlySet<string> = new Set(["evidencias", "firmas"]);
export function faltanDePersonal(grupos: readonly GrupoBandeja[] | null | undefined): boolean {
  const g = grupos?.find((x) => x.clave === "rhSolicitudes");
  return !!g && (g.decisiones?.length ?? 0) < g.cantidad;
}
export function juntarBandeja(respuesta: { grupos?: GrupoDecision[]; cubre?: ClaveDecision[] } | null | undefined, deModulos: GrupoBandeja[]): GrupoBandeja[] {
  const { grupos, cubre } = leerDecisiones(respuesta);
  const ya = new Set<string>(cubre.filter((c) => !CON_LISTA_PROPIA.has(c)));
  return [...gruposDeDecision(grupos.filter((g) => !CON_LISTA_PROPIA.has(g.clave))), ...deModulos.filter((g) => !ya.has(g.clave))];
}

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const callado = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
const sinEnvoltura = (r: unknown) => (r && typeof r === "object" && "data" in (r as object) ? (r as { data: unknown }).data : r);

type Revision = { titulo?: string; anNumber?: string; paraTi?: boolean; persona?: { nombre?: string; avatarUrl?: string | null } };
type Solicitud = { title?: string; status?: string; fromUser?: { nombre?: string } };
type Viatico = { estatus?: string; estado?: string; status?: string; montoSolicitado?: number; monto?: number; destino?: string; motivo?: string; user?: { nombre?: string }; puedeDecidir?: { aprobar?: boolean } | null };

/** Arma los grupos con lo que ya se trajo (sin red): lo que la pantalla y las pruebas usan. */
export function armarBandeja(d: {
  revisiones?: { pendientes?: Revision[] } | null;
  solicitudes?: { received?: Solicitud[] } | null;
  viaticos?: Viatico[] | null;
  semana?: { lunes: string; totales?: Record<string, unknown> } | null;
  firmas?: Array<{ titulo?: string; title?: string; definitionName?: string }> | null;
  bajasPendientes?: Array<{ id: number; user?: { nombre?: string }; motivo?: string; fechaBaja?: string }> | null;
  bajasVoBo?: Array<{ id: number; user?: { nombre?: string }; justificacion?: string | null }> | null;
  rhSolicitudes?: Array<{ id: number; tipo?: string; user?: { nombre?: string } }> | null;
}): GrupoBandeja[] {
  const grupos: GrupoBandeja[] = [];

  const evidencias = (d.revisiones?.pendientes ?? []).filter((p) => p.paraTi !== false);
  if (evidencias.length) {
    grupos.push({
      clave: "evidencias",
      titulo: "Evidencias por revisar",
      cantidad: evidencias.length,
      resumen: `${evidencias.length === 1 ? "Una actividad espera" : `${evidencias.length} actividades esperan`} tu visto bueno para cerrarse.`,
      accion: "Revisar evidencias",
      href: "/erp/pizarra?vista=revision",
      ejemplos: evidencias.slice(0, 3).map((p) => ({ titulo: p.titulo || p.anNumber || "Actividad", detalle: p.persona?.nombre, persona: p.persona?.nombre, avatarUrl: p.persona?.avatarUrl })),
    });
  }

  const viaticos = (d.viaticos ?? []).filter(
    // Solo los que esta persona firma ahora (lo dice la API): los que esperan a otro no son «por autorizar» suyos.
    (v) => (v.estatus ?? v.estado ?? v.status) === "Pendiente" && v.puedeDecidir?.aprobar !== false,
  );
  if (viaticos.length) {
    const total = viaticos.reduce((a, v) => a + n(v.montoSolicitado ?? v.monto), 0);
    grupos.push({
      clave: "viaticos",
      titulo: "Viáticos por autorizar",
      cantidad: viaticos.length,
      resumen: `${MXN.format(total)} pedidos en ${viaticos.length === 1 ? "una solicitud" : `${viaticos.length} solicitudes`}.`,
      accion: "Autorizar viáticos",
      href: "/erp/finance/viatics",
      importe: total,
      ejemplos: viaticos.slice(0, 3).map((v) => ({ titulo: v.user?.nombre || v.destino || "Solicitud", detalle: MXN.format(n(v.montoSolicitado ?? v.monto)) })),
    });
  }

  const t = d.semana?.totales ?? {};
  const extrasMin = n(t.extrasMinutosPendientes);
  if (extrasMin > 0) {
    grupos.push({
      clave: "extras",
      titulo: "Horas extra por decidir",
      cantidad: Math.round(extrasMin / 60),
      resumen: `${(extrasMin / 60).toFixed(1)} h de la semana pasada. No se pagan hasta que alguien las apruebe.`,
      accion: "Decidir horas extra",
      href: "/erp/finance/employee-payments?tab=control",
      ejemplos: [],
    });
  }
  const descuentos = n(t.descuentosSugeridosTotal);
  if (descuentos > 0) {
    const faltas = n(t.faltasInjustificadas);
    grupos.push({
      clave: "descuentos",
      titulo: "Descuentos por aceptar",
      cantidad: faltas || 1,
      resumen: `${MXN.format(descuentos)} por ${faltas === 1 ? "una falta" : `${faltas} faltas`} sin justificar de la semana pasada.`,
      accion: "Revisar descuentos",
      href: "/erp/finance/employee-payments?tab=control",
      ejemplos: [],
    });
  }

  const solicitudes = (d.solicitudes?.received ?? []).filter((s) => s.status === "PENDING");
  if (solicitudes.length) {
    grupos.push({
      clave: "solicitudes",
      titulo: "Solicitudes de tu equipo",
      cantidad: solicitudes.length,
      resumen: `${solicitudes.length === 1 ? "Alguien te pide" : `${solicitudes.length} personas te piden`} una actividad.`,
      accion: "Responder solicitudes",
      href: "/erp/pizarra?vista=solicitudes",
      ejemplos: solicitudes.slice(0, 3).map((s) => ({ titulo: s.title || "Solicitud", detalle: s.fromUser?.nombre })),
    });
  }

  const bajasPendientes = d.bajasPendientes ?? [];
  if (bajasPendientes.length) {
    grupos.push({
      clave: "bajas",
      titulo: "Bajas por aprobar",
      cantidad: bajasPendientes.length,
      resumen: bajasPendientes.length === 1
        ? "Una baja espera tu autorización para desactivar la cuenta."
        : `${bajasPendientes.length} bajas esperan tu autorización.`,
      accion: "Revisar bajas",
      href: "/erp/approvals",
      ejemplos: bajasPendientes.slice(0, 3).map((x) => ({
        titulo: x.user?.nombre || "Persona",
        detalle: x.motivo || undefined,
      })),
    });
  }

  const bajasVoBo = d.bajasVoBo ?? [];
  if (bajasVoBo.length) {
    grupos.push({
      clave: "bajasRevisar",
      titulo: "Bajas por confirmar",
      cantidad: bajasVoBo.length,
      resumen: "RH las aplicó diciendo que tú las autorizaste: confírmalas o reviértelas.",
      accion: "Revisar",
      href: "/erp/approvals",
      ejemplos: bajasVoBo.slice(0, 3).map((x) => ({
        titulo: x.user?.nombre || "Persona",
        detalle: x.justificacion || undefined,
      })),
    });
  }

  const rhSolicitudes = d.rhSolicitudes ?? [];
  if (rhSolicitudes.length) {
    grupos.push({
      clave: "rhSolicitudes",
      titulo: "Cambios de personal",
      cantidad: rhSolicitudes.length,
      resumen: rhSolicitudes.length === 1
        ? "Una solicitud de RH espera tu autorización."
        : `${rhSolicitudes.length} solicitudes de RH esperan tu autorización.`,
      accion: "Revisar cambios",
      href: "/erp/approvals#personal",
      ejemplos: rhSolicitudes.slice(0, 3).map((x) => ({
        titulo: x.user?.nombre || "Persona",
        detalle: x.tipo ? x.tipo.replace(/_/g, " ").toLowerCase() : undefined,
      })),
    });
  }

  const firmas = d.firmas ?? [];
  if (firmas.length) {
    grupos.push({
      clave: "firmas",
      titulo: "Firmas de flujo",
      cantidad: firmas.length,
      resumen: "Solicitudes que piden tu firma en su flujo de aprobación. Están abajo.",
      accion: "Ver firmas",
      href: "#firmas",
      ejemplos: firmas.slice(0, 3).map((f) => ({ titulo: f.titulo || f.title || f.definitionName || "Solicitud" })),
    });
  }

  return grupos;
}

/**
 * Quién puede ver bajas (`GET /api/users/bajas`, mismo criterio que la matriz). A los demás no se les
 * pide: finanzas@ recibía un 403 cada vez que se recontaba el menú (1,225 el 18-11-2026).
 * Sin rol conocido se pide como antes.
 */
// Igual que `BajasService.esRhODireccion` de la API: dirección es el CEO (y el dueño de la plataforma), no los
// directores de área. Con «dir_operaciones» y «dir_admin» aquí, cada pantalla de Luis pedía bajas y recibía 403 (07-12).
export const ROLES_CON_BAJAS = new Set(["super_admin", "ceo", "rh"]);
export function veBajas(roleKey?: string | null, isSuperAdmin?: boolean): boolean {
  if (isSuperAdmin) return true;
  if (!roleKey) return true;
  return ROLES_CON_BAJAS.has(roleKey);
}

/** Lo ligero, para el número del menú: sin el cálculo de nómina, que es pesado. */
export async function contarBandeja(
  token: string,
  quien: { roleKey?: string | null; isSuperAdmin?: boolean } = {},
): Promise<number> {
  const bajas = veBajas(quien.roleKey, quien.isSuperAdmin);
  const [revisiones, solicitudes, viaticos, firmas, bajasPendientes, rhSolicitudes, decisiones] = await Promise.all([
    callado(erpFetch<{ pendientes?: Revision[] }>("me/revisiones", token)),
    callado(erpFetch<{ received?: Solicitud[] }>("me/activity-requests", token)),
    callado(financeFetch("viatics", token).then((r) => sinEnvoltura(r) as Viatico[])),
    callado(erpFetch<unknown[]>("workflow/my-pending", token)),
    bajas ? callado(erpFetch<unknown[]>("users/bajas?estado=PENDIENTE", token)) : Promise.resolve(null),
    callado(erpFetch<unknown[]>("hr/solicitudes-aprobacion/mis-pendientes", token)),
    callado(erpFetch<{ grupos?: GrupoDecision[]; cubre?: ClaveDecision[] }>("me/decisiones", token)),
  ]);
  return juntarBandeja(decisiones, armarBandeja({
    revisiones,
    solicitudes,
    viaticos: Array.isArray(viaticos) ? viaticos : null,
    firmas: Array.isArray(firmas) ? (firmas as never[]) : null,
    bajasPendientes: Array.isArray(bajasPendientes) ? (bajasPendientes as never[]) : null,
    rhSolicitudes: Array.isArray(rhSolicitudes) ? (rhSolicitudes as never[]) : null,
  }))
    .filter((g) => g.clave !== "extras" && g.clave !== "descuentos")
    .reduce((a, g) => a + g.cantidad, 0);
}

/** Todo lo de la bandeja, con la semana de nómina que se paga (la anterior a la de hoy). */
export async function cargarBandeja(
  token: string,
  quien: { roleKey?: string | null; isSuperAdmin?: boolean } = {},
): Promise<GrupoBandeja[]> {
  const lunes = sumarDias(lunesDe(new Date()), -7);
  const bajas = veBajas(quien.roleKey, quien.isSuperAdmin);
  // La nómina de la semana solo a quien la API le deja Nómina en el menú: a los demás les respondía 403.
  const nomina = !(await modulosOcultos(token)).includes("employee-payments");
  const [revisiones, solicitudes, viaticos, semana, firmas, bajasPendientes, bajasAprobadas, rhSolicitudes, decisiones] = await Promise.all([
    callado(erpFetch<{ pendientes?: Revision[] }>("me/revisiones", token)),
    callado(erpFetch<{ received?: Solicitud[] }>("me/activity-requests", token)),
    callado(financeFetch("viatics", token).then((r) => sinEnvoltura(r) as Viatico[])),
    nomina
      ? callado(financeFetch(rutaControlSemanal(lunes), token).then((r) => sinEnvoltura(r) as { totales?: Record<string, unknown> }))
      : Promise.resolve(null),
    callado(erpFetch<unknown[]>("workflow/my-pending", token)),
    bajas ? callado(erpFetch<unknown[]>("users/bajas?estado=PENDIENTE", token)) : Promise.resolve(null),
    bajas ? callado(erpFetch<unknown[]>("users/bajas?estado=APROBADA", token)) : Promise.resolve(null),
    callado(erpFetch<unknown[]>("hr/solicitudes-aprobacion/mis-pendientes", token)),
    callado(erpFetch<{ grupos?: GrupoDecision[]; cubre?: ClaveDecision[] }>("me/decisiones", token)),
  ]);
  const vobo = Array.isArray(bajasAprobadas)
    ? (bajasAprobadas as Array<{ modo?: string; decididoPorId?: number | null }>).filter(
        // Solo las que esperan que dirección confirme que sí las autorizó (19-12); confirmadas salen de la bandeja.
        (x) => x.modo === "APLICADA_CON_VOBO" && x.decididoPorId == null,
      )
    : null;
  return juntarBandeja(decisiones, armarBandeja({
    revisiones,
    solicitudes,
    viaticos: Array.isArray(viaticos) ? viaticos : null,
    semana: semana ? { lunes, totales: semana.totales } : null,
    firmas: Array.isArray(firmas) ? (firmas as never[]) : null,
    bajasPendientes: Array.isArray(bajasPendientes) ? (bajasPendientes as never[]) : null,
    bajasVoBo: vobo as never[],
    rhSolicitudes: Array.isArray(rhSolicitudes) ? (rhSolicitudes as never[]) : null,
  }));
}
