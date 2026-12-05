import type { ExecutiveDashboard } from "@/lib/executive-api";

/**
 * «Por área» de la pantalla Hoy: qué pide atención en cada parte del negocio, a partir de las cifras reales del resumen
 * ejecutivo. Antes había un «índice de salud de 0 a 100» que arrancaba de 85-92 puntos inventados por área (y un 90 fijo
 * para Personas): con todo en ceros decía «Ventas 75 %». Ahora cada área dice su nivel solo si hay una señal real
 * (vencido, bajo mínimo, abierto de más) y, sin movimiento, lo dice tal cual.
 */

export type NivelArea = "bien" | "vigilar" | "atender" | "sin-movimiento";

export type AreaHoy = { clave: "ventas" | "operacion" | "finanzas" | "compras" | "soporte"; nombre: string; nota: string; nivel: NivelArea };

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("es-MX")} ${n === 1 ? uno : varios}`;
const compacto = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", notation: "compact" });

export function areasDeHoy(exec: ExecutiveDashboard, porCobrar: number | null): AreaHoy[] {
  const { headlineKpis: k, operations: o, finance: f, procurement: p, maintenance: m } = exec;

  const ventasNivel: NivelArea = k.revenueMtd === 0 && k.pipelineCount === 0 ? "sin-movimiento" : k.revenueMoMChange < -10 ? "vigilar" : "bien";
  const opNivel: NivelArea = o.otOverdue > 5 ? "atender" : o.otOverdue > 0 ? "vigilar" : o.activeProjects === 0 && o.otOpen === 0 ? "sin-movimiento" : "bien";
  const finNivel: NivelArea = f.overdueInvoices > 10 ? "atender" : f.overdueInvoices > 0 ? "vigilar" : f.invoicesCountMtd === 0 && !(porCobrar && porCobrar > 0) ? "sin-movimiento" : "bien";
  const comprasNivel: NivelArea = p.lowStockItems > 3 ? "atender" : p.lowStockItems > 0 || p.pendingPOs > 5 ? "vigilar" : "bien";
  const soporteNivel: NivelArea = o.ticketsOpen > 10 ? "vigilar" : o.ticketsOpen === 0 && m.activeContracts === 0 ? "sin-movimiento" : "bien";

  return [
    {
      clave: "ventas",
      nombre: "Ventas",
      nivel: ventasNivel,
      nota:
        k.pipelineCount > 0
          ? `${plural(k.pipelineCount, "oportunidad activa", "oportunidades activas")} · ${k.revenueMoMChange >= 0 ? "+" : ""}${k.revenueMoMChange}% vs mes anterior`
          : "Sin oportunidades activas",
    },
    {
      clave: "operacion",
      nombre: "Operación",
      nivel: opNivel,
      nota:
        o.otOverdue > 0
          ? `${plural(o.otOverdue, "orden de trabajo vencida", "órdenes de trabajo vencidas")} · ${plural(o.activeProjects, "proyecto activo", "proyectos activos")}`
          : `${plural(o.otOpen, "orden de trabajo abierta", "órdenes de trabajo abiertas")} · ${plural(o.activeProjects, "proyecto activo", "proyectos activos")}`,
    },
    {
      clave: "finanzas",
      nombre: "Finanzas",
      nivel: finNivel,
      nota:
        [
          // El importe por cobrar es de contabilidad (`accounting/dinero`): sin permiso, la nota no lo dice.
          porCobrar === null ? null : porCobrar > 0 ? `${compacto.format(porCobrar)} por cobrar` : "Cobranza al día",
          f.overdueInvoices > 0 ? plural(f.overdueInvoices, "factura vencida", "facturas vencidas") : null,
        ]
          .filter(Boolean)
          .join(" · ") || "Sin facturas este mes",
    },
    {
      clave: "compras",
      nombre: "Almacén y compras",
      nivel: comprasNivel,
      nota:
        p.lowStockItems > 0
          ? `${plural(p.lowStockItems, "producto bajo mínimo", "productos bajo mínimo")} · ${plural(p.pendingPOs, "orden de compra pendiente", "órdenes de compra pendientes")}`
          : `${plural(p.pendingPOs, "orden de compra pendiente", "órdenes de compra pendientes")} de aprobar`,
    },
    {
      clave: "soporte",
      nombre: "Soporte",
      nivel: soporteNivel,
      nota: `${plural(o.ticketsOpen, "ticket abierto", "tickets abiertos")} · ${plural(m.activeContracts, "contrato de mantenimiento", "contratos de mantenimiento")}`,
    },
  ];
}

export const ETIQUETA_NIVEL: Record<NivelArea, string> = {
  bien: "En orden",
  vigilar: "Vigilar",
  atender: "Atender",
  "sin-movimiento": "Sin movimiento",
};

export const TONO_NIVEL: Record<NivelArea, "positive" | "warning" | "danger" | "neutral"> = {
  bien: "positive",
  vigilar: "warning",
  atender: "danger",
  "sin-movimiento": "neutral",
};
