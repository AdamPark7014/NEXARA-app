import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { PERMISSIONS } from '../common/permissions.js';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';
import { motivoParaNoAutorizar } from '../expenses/autorizacion-gasto.js';
import { canManageTools } from '../tool-requests/tools-access.js';

/**
 * «Lo que me toca decidir» (plan a 10, 20-12-2026): gastos, préstamos de vehículo, herramientas y cotizaciones que
 * esperan a quien abre la bandeja, con lo necesario para decidir de un toque. Se suma a lo que la bandeja ya junta
 * (evidencias, viáticos, horas extra, RH, firmas). Cada grupo sale solo si la persona puede decidirlo: la misma
 * regla de la ruta que decide (nadie decide lo suyo; gastos grandes, dirección). Decidir usa las rutas de siempre.
 */
export type ElementoDecision = {
  id: number;
  titulo: string;
  detalle: string;
  /** Quién lo pidió. */
  persona: string | null;
  monto: number | null;
  fecha: string | null;
  href: string;
  /** Se puede aprobar aquí mismo (si no, solo se abre). */
  aprobable: boolean;
  /** Por qué no se puede aprobar aquí (p. ej. «los gastos de más de… los autoriza dirección»). */
  motivoNo?: string | null;
};

export type GrupoDecision = {
  clave: 'gastos' | 'vehiculos' | 'herramientas' | 'cotizaciones';
  titulo: string;
  cantidad: number;
  importe: number | null;
  href: string;
  elementos: ElementoDecision[];
};

const MAX = 20;
const nombre = (u?: { nombre?: string | null; apellidoPaterno?: string | null } | null) =>
  u ? [u.nombre, u.apellidoPaterno].filter(Boolean).join(' ') || null : null;
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function esDireccionDecide(actor: any): boolean {
  return Boolean(actor?.isSuperAdmin || actor?.roleKey === 'ceo' || isCeoEquivalentEmail(actor?.email));
}

export function puedeDecidir(actor: any) {
  const p: string[] = actor?.permissions ?? [];
  const sa = Boolean(actor?.isSuperAdmin);
  return {
    gastos: sa || p.includes(PERMISSIONS.CONTABILIDAD_MANAGE),
    vehiculos: sa || p.includes(PERMISSIONS.VEHICLES_REVIEW),
    // La ruta de aprobar exige tools.manage y además ser dirección o Iván.
    herramientas: (sa || p.includes(PERMISSIONS.TOOLS_MANAGE)) && canManageTools(actor?.email),
    cotizaciones: sa || p.includes(PERMISSIONS.COTIZACIONES_ACCESS),
  };
}

@Injectable()
export class DecisionesService {
  constructor(private readonly prisma: PrismaService) {}

  async misDecisiones(actor: any, companyId: number | null): Promise<{ grupos: GrupoDecision[]; total: number }> {
    const yo = Number(actor?.id) || 0;
    const puede = puedeDecidir(actor);
    const empresa = companyId ? { companyId } : {};
    const db = this.prisma as any;
    const usuario = { select: { nombre: true, apellidoPaterno: true } };

    const [gastos, vehiculos, herramientas, cotizaciones] = await Promise.all([
      puede.gastos
        ? db.expense.findMany({
            where: { ...empresa, deletedAt: null, isAdministrative: true, estatusPago: 'Pendiente', NOT: { usuarioId: yo } },
            orderBy: { fechaSolicitud: 'asc' },
            take: 200,
            select: { id: true, concepto: true, categoria: true, montoSolicitado: true, fechaSolicitud: true, usuarioId: true, createdById: true, usuario },
          })
        : [],
      puede.vehiculos
        ? db.vehicleControl.findMany({
            where: { ...empresa, estatusAprobacion: 'Pendiente', NOT: { solicitanteId: yo } },
            orderBy: { fechaSolicitud: 'asc' },
            take: 200,
            select: { id: true, nombreVehiculo: true, placasVehiculo: true, motivoUso: true, fechaSolicitud: true, fechaInicioSolicitada: true, solicitante: usuario },
          })
        : [],
      puede.herramientas
        ? db.toolRequest.findMany({
            where: { ...empresa, status: 'PENDING', NOT: { usuarioId: yo } },
            orderBy: { requestDate: 'asc' },
            take: 200,
            select: { id: true, toolName: true, requestDate: true, usuario },
          })
        : [],
      puede.cotizaciones && yo
        ? db.cotizacion.findMany({
            where: {
              ...empresa,
              deletedAt: null,
              status: 'DRAFT',
              participantes: { some: { userId: yo, rol: 'REVISION_PEDIDA' }, none: { userId: yo, rol: 'REVISO' } },
            },
            orderBy: { updatedAt: 'asc' },
            take: 200,
            select: { id: true, quoteNumber: true, folioEnviado: true, projectName: true, clientName: true, clientCompany: true, total: true, updatedAt: true, createdBy: usuario },
          })
        : [],
    ]);

    return armarDecisiones({ actor, gastos, vehiculos, herramientas, cotizaciones });
  }
}

/** Sin base de datos: lo que las pruebas revisan. */
export function armarDecisiones(d: { actor: any; gastos: any[]; vehiculos: any[]; herramientas: any[]; cotizaciones: any[] }) {
  const quien = { id: Number(d.actor?.id) || null, esDireccion: esDireccionDecide(d.actor) };
  const grupos: GrupoDecision[] = [];
  const push = (g: Omit<GrupoDecision, 'cantidad' | 'elementos'>, todos: ElementoDecision[]) => {
    if (!todos.length) return;
    grupos.push({ ...g, cantidad: todos.length, elementos: todos.slice(0, MAX) });
  };

  const gastos = d.gastos.map((g): ElementoDecision => {
    const motivoNo = motivoParaNoAutorizar(g, quien);
    return {
      id: g.id,
      titulo: g.concepto || g.categoria || `Gasto ${g.id}`,
      detalle: g.categoria && g.concepto ? g.categoria : '',
      persona: nombre(g.usuario),
      monto: num(g.montoSolicitado),
      fecha: g.fechaSolicitud ? new Date(g.fechaSolicitud).toISOString() : null,
      href: '/erp/finance/expenses',
      aprobable: !motivoNo,
      motivoNo,
    };
  });
  push(
    { clave: 'gastos', titulo: 'Gastos por autorizar', importe: gastos.reduce((s, x) => s + (x.monto ?? 0), 0), href: '/erp/finance/expenses' },
    gastos,
  );

  push(
    { clave: 'vehiculos', titulo: 'Préstamos de vehículo', importe: null, href: '/erp/vehiculos/revision' },
    d.vehiculos.map((v) => ({
      id: v.id,
      titulo: [v.nombreVehiculo, v.placasVehiculo].filter(Boolean).join(' · ') || `Solicitud ${v.id}`,
      detalle: v.motivoUso || '',
      persona: nombre(v.solicitante),
      monto: null,
      fecha: (v.fechaInicioSolicitada ?? v.fechaSolicitud) ? new Date(v.fechaInicioSolicitada ?? v.fechaSolicitud).toISOString() : null,
      href: '/erp/vehiculos/revision',
      aprobable: true,
    })),
  );

  push(
    { clave: 'herramientas', titulo: 'Herramienta por aprobar', importe: null, href: '/erp/almacen/herramientas' },
    d.herramientas.map((h) => ({
      id: h.id,
      titulo: h.toolName || `Solicitud ${h.id}`,
      detalle: '',
      persona: nombre(h.usuario),
      monto: null,
      fecha: h.requestDate ? new Date(h.requestDate).toISOString() : null,
      href: '/erp/almacen/herramientas',
      aprobable: true,
    })),
  );

  push(
    { clave: 'cotizaciones', titulo: 'Cotizaciones por revisar', importe: null, href: '/erp/cotizaciones' },
    d.cotizaciones.map((c) => ({
      id: c.id,
      titulo: [c.folioEnviado || c.quoteNumber, c.clientCompany || c.clientName].filter(Boolean).join(' · ') || `Cotización ${c.id}`,
      detalle: c.projectName || '',
      persona: nombre(c.createdBy),
      monto: num(c.total),
      fecha: c.updatedAt ? new Date(c.updatedAt).toISOString() : null,
      href: `/erp/cotizaciones/${c.id}`,
      // Revisar es abrirla y leerla: no se marca «revisada» sin verla.
      aprobable: false,
    })),
  );

  return { grupos, total: grupos.reduce((s, g) => s + g.cantidad, 0) };
}
