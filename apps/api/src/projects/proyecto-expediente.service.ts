import { sinMargenAjeno, sinViaticosAjenos, soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import { esSuyaLaCotizacion, sinSuMargen } from '../cotizaciones/margen-ajeno.js';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import {
  actividadDelDiseno,
  asistenciasDelProyecto,
  conEntradaYSalida,
  claseDeActividad,
  conversion,
  cotizacionesDelProyecto,
  facturasDelProyecto,
  genteDelProyecto,
  puedeVerFacturas,
  resumenFacturas,
  type ActividadFila,
  type FacturaFila,
  type SesionFila,
} from './proyecto-expediente.js';
import { FUENTE_PROSPECTO, flujoDelProyecto } from './proyecto-flujo.js';

const TOPE = 300;

/** Solo lectura: junta lo que ya existe alrededor de un proyecto. No crea ni mueve datos. */
@Injectable()
export class ProyectoExpedienteService {
  constructor(private readonly prisma: PrismaService) {}

  async expediente(
    id: number,
    companyId?: number | null,
    /** Quién mira: decide si salen las facturas (son de Contabilidad). */
    user?: { id?: number | null; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean | null; permissions?: string[] | null } | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const proyecto = await this.prisma.operationalProject.findFirst({
      where: { id, ...(companyWhere(tenantId) as Prisma.OperationalProjectWhereInput) },
      select: {
        id: true, companyId: true, clientId: true, cotizacionId: true, status: true, responsableId: true, fuente: true, fuenteRef: true,
        milestones: { select: { plannedDate: true, status: true } },
      },
    });
    assertCompanyAccess(proyecto as any, tenantId, 'Proyecto');
    const p = proyecto as NonNullable<typeof proyecto>;

    const [clientesComerciales, actividades] = await Promise.all([
      this.prisma.salesClient.findMany({ where: { companyId: tenantId, serviceClientId: p.clientId }, select: { id: true } }),
      this.prisma.activity.findMany({
        where: { companyId: tenantId, projectId: p.id, deletedAt: null },
        select: {
          id: true, titulo: true, estatus: true, ticketTypeCustom: true, coreKind: true, cotizacionId: true, cctvDisenoId: true, responsableId: true,
          tiempoEstimadoMin: true, assignees: { select: { userId: true, horasPlan: true, horasReales: true } },
        },
        orderBy: { id: 'desc' },
        take: 1000,
      }),
    ]);
    const salesIds = clientesComerciales.map((c) => c.id);
    const actividadIds = actividades.map((a) => a.id);
    const cotPorActividad = new Set(actividades.map((a) => a.cotizacionId).filter((x): x is number => x != null));
    const idsLigados = [...new Set([...(p.cotizacionId ? [p.cotizacionId] : []), ...cotPorActividad])];

    const leidas = await this.prisma.cotizacion.findMany({
      where: {
        companyId: tenantId,
        deletedAt: null,
        OR: [{ proyectoId: p.id }, ...(salesIds.length ? [{ salesClientId: { in: salesIds } }] : []), ...(idsLigados.length ? [{ id: { in: idsLigados } }] : [])],
      },
      select: {
        id: true, status: true, folioEnviado: true, projectName: true, subtotal: true, total: true, currency: true,
        createdAt: true, updatedAt: true, createdById: true, proyectoId: true, destino: true,
        asignadoAId: true, marginPercent: true, marginMode: true,
      },
      orderBy: { updatedAt: 'desc' },
      take: TOPE,
    });
    const reservado = sinMargenAjeno(user);
    const cotizaciones = leidas.map((c) => (reservado && !esSuyaLaCotizacion(c, user?.id) ? sinSuMargen(c) : c));
    const cotIds = cotizaciones.map((c) => c.id);

    // Diseños mandados con «Mandar al proyecto»: dejan un plano `cctv-<disenoId>-…pdf` en los documentos del proyecto.
    // De paso salen los planos y las actas del proyecto, que son dos pasos de su flujo (punto 3.1).
    const planosYActas = await this.prisma.projectDocument.findMany({
      where: { projectId: p.id, kind: { in: ['PLANO', 'ACTA'] } },
      select: { kind: true, fileUrl: true },
    });
    const planosCctv = planosYActas.filter((d) => d.kind === 'PLANO' && d.fileUrl.startsWith('/uploads/project-docs/cctv-'));
    // Diseños «del proyecto»: los que ya se mandaron como planos y los que una actividad del proyecto está armando (3.16, 8.6).
    const actividadDeDiseno = new Map<number, (typeof actividades)[number]>();
    for (const a of actividades) if (a.cctvDisenoId != null && !actividadDeDiseno.has(a.cctvDisenoId)) actividadDeDiseno.set(a.cctvDisenoId, a);
    const disenoIds = [
      ...new Set([
        ...planosCctv.map((d) => Number(/\/cctv-(\d+)-/.exec(d.fileUrl)?.[1])).filter((n) => Number.isInteger(n) && n > 0),
        ...actividadDeDiseno.keys(),
      ]),
    ];

    const [disenos, viaticos, vehiculos, herramientas, sesiones] = await Promise.all([
      salesIds.length || cotIds.length || disenoIds.length
        ? this.prisma.cctvDiseno.findMany({
            where: {
              companyId: tenantId,
              archivadoAt: null,
              OR: [
                ...(salesIds.length ? [{ clienteId: { in: salesIds } }] : []),
                ...(cotIds.length ? [{ cotizacionId: { in: cotIds } }] : []),
                ...(disenoIds.length ? [{ id: { in: disenoIds } }] : []),
              ],
            },
            select: { id: true, nombre: true, estado: true, cotizacionId: true, resumen: true, updatedAt: true, creadoPorId: true },
            orderBy: { updatedAt: 'desc' },
            take: TOPE,
          })
        : [],
      // `viaticos.projectId` es el proyecto comercial viejo (`sales_projects`); el de esta vertiente es `proyectoId`.
      // Cuentan los viáticos del proyecto y los de sus actividades.
      true
        ? this.prisma.viatico.findMany({
            where: {
              companyId: tenantId,
              deletedAt: null,
              // Los de otros, el arquitecto solo en los proyectos que lleva (Adam, 29-12-2026).
              ...(sinViaticosAjenos(user) && p.responsableId !== user?.id ? { usuarioId: user?.id ?? -1 } : {}),
              OR: [{ proyectoId: p.id }, ...(actividadIds.length ? [{ actividadId: { in: actividadIds } }] : [])],
            },
            select: {
              id: true, usuarioId: true, actividadId: true, categoria: true, motivo: true, estatus: true,
              montoSolicitado: true, montoAprobado: true, montoComprobado: true, fechaSolicitud: true,
            },
            orderBy: { fechaSolicitud: 'desc' },
            take: TOPE,
          })
        : [],
      true
        ? this.prisma.vehicleControl.findMany({
            where: { OR: [{ proyectoId: p.id }, ...(actividadIds.length ? [{ actividadId: { in: actividadIds } }] : [])] },
            select: {
              id: true, actividadId: true, vehicleId: true, nombreVehiculo: true, placasVehiculo: true, solicitanteId: true,
              encargadoId: true, estatusAprobacion: true, fechaInicio: true, fechaFin: true, fechaInicioSolicitada: true,
              fechaFinSolicitada: true, odometroInicio: true, odometroFin: true,
            },
            orderBy: { id: 'desc' },
            take: TOPE,
          })
        : [],
      // Herramienta pedida para el proyecto (propósito) o para una de sus actividades.
      this.prisma.toolRequest.findMany({
        where: {
          companyId: tenantId,
          OR: [{ proyectoId: p.id }, ...(actividadIds.length ? [{ activityId: { in: actividadIds } }] : [])],
        },
        select: {
          id: true, toolName: true, model: true, serialNumber: true, status: true, usuarioId: true, activityId: true,
          proyectoId: true, startDate: true, expectedReturnDate: true, returnDate: true,
        },
        orderBy: { id: 'desc' },
        take: TOPE,
      }),
      // Sesiones de trabajo de las actividades del proyecto: de ahí salen las asistencias.
      actividadIds.length
        ? (this.prisma.activityWorkSession.findMany({
            where: { companyId: tenantId, activityId: { in: actividadIds } },
            select: { userId: true, activityId: true, startedAt: true, endedAt: true },
            orderBy: { startedAt: 'desc' },
            take: 2000,
          }) as Promise<SesionFila[]>)
        : ([] as SesionFila[]),
    ]);

    const userIds = new Set<number>();
    for (const a of actividades) {
      userIds.add(a.responsableId);
      for (const x of a.assignees) userIds.add(x.userId);
    }
    for (const c of cotizaciones) if (c.createdById) userIds.add(c.createdById);
    for (const v of viaticos) userIds.add(v.usuarioId);
    for (const d of disenos) userIds.add(d.creadoPorId);
    for (const h of herramientas) userIds.add(h.usuarioId);
    for (const s of sesiones) userIds.add(s.userId);
    for (const v of vehiculos) {
      userIds.add(v.solicitanteId);
      if (v.encargadoId) userIds.add(v.encargadoId);
    }
    const usuarios = userIds.size
      ? await this.prisma.user.findMany({ where: { id: { in: [...userIds] } }, select: { id: true, nombre: true } })
      : [];
    const nombres = new Map(usuarios.map((u) => [u.id, u.nombre]));
    const tituloDe = new Map(actividades.map((a) => [a.id, a.titulo]));

    const filasCot = cotizacionesDelProyecto(cotizaciones, p.cotizacionId, cotPorActividad, nombres, p.id);
    const delProyecto = filasCot.filter((c) => c.ligada);
    const acts = actividades as unknown as ActividadFila[];

    // Entrada y salida del proyecto, aparte de la asistencia del día (punto 3.14): a cada renglón se le suma
    // cuándo llegó al sitio (trayecto de ida) y la jornada general de ese día (checadas). Solo se consulta
    // lo de los días y la gente que sí trabajó en el proyecto.
    const filasAsistencia = asistenciasDelProyecto(sesiones, nombres);
    let asistencias = conEntradaYSalida(filasAsistencia, [], []);
    if (filasAsistencia.length) {
      const dias = filasAsistencia.map((f) => f.dia).sort();
      const gente = [...new Set(filasAsistencia.map((f) => f.userId))];
      const [trayectos, checadas] = await Promise.all([
        this.prisma.activityTrayecto.findMany({
          where: { companyId: tenantId, activityId: { in: actividadIds }, tipo: 'IDA', endedAt: { not: null } },
          select: { userId: true, activityId: true, tipo: true, endedAt: true, finMotivo: true, endLat: true, endLng: true },
          orderBy: { endedAt: 'desc' },
          take: 2000,
        }),
        this.prisma.attendance.findMany({
          where: {
            companyId: tenantId,
            // La entrada y salida del día es asistencia; cuándo trabajó en el proyecto, no.
            userId: { in: soloSuAsistencia(user) ? gente.filter((g) => g === user?.id) : gente },
            workDate: { gte: new Date(`${dias[0]}T00:00:00Z`), lte: new Date(`${dias[dias.length - 1]}T00:00:00Z`) },
          },
          select: { userId: true, type: true, timestamp: true, workDate: true },
          orderBy: { timestamp: 'desc' },
          take: 5000,
        }),
      ]);
      asistencias = conEntradaYSalida(filasAsistencia, trayectos, checadas);
    }

    // Facturas a clientes: ligadas directo, o por una cotización o actividad de este proyecto (punto 3.15).
    let facturas: { filas: ReturnType<typeof facturasDelProyecto>; resumen: ReturnType<typeof resumenFacturas> } | null = null;
    if (puedeVerFacturas(user)) {
      const cotizacionIds = new Set(delProyecto.map((c) => c.id));
      const actividadSet = new Set(actividadIds);
      const crudas = (await this.prisma.invoice.findMany({
        where: {
          companyId: tenantId,
          deletedAt: null,
          type: 'ACCOUNTS_RECEIVABLE',
          OR: [
            { proyectoId: p.id },
            ...(cotizacionIds.size ? [{ cotizacionId: { in: [...cotizacionIds] } }] : []),
            ...(actividadSet.size ? [{ activityId: { in: [...actividadSet] } }] : []),
          ],
        },
        select: {
          id: true, invoiceNumber: true, status: true, issueDate: true, totalAmount: true, paidAmount: true,
          currency: true, esAnticipo: true, cfdiUuid: true, proyectoId: true, cotizacionId: true, activityId: true,
        },
        orderBy: { issueDate: 'desc' },
        take: TOPE,
      })) as FacturaFila[];
      const filas = facturasDelProyecto(crudas, { proyectoId: p.id, cotizacionIds, actividadIds: actividadSet });
      facturas = { filas, resumen: resumenFacturas(filas) };
    }
    const administrativas = acts.filter((a) => claseDeActividad(a) === 'administrativa').length;

    // El flujo completo, del prospecto al cierre (punto 3.1). Solo cuenta lo que es de este proyecto.
    const refProspecto = p.fuente === FUENTE_PROSPECTO ? Number(p.fuenteRef) : NaN;
    const prospecto =
      Number.isInteger(refProspecto) && refProspecto > 0
        ? await this.prisma.salesLead.findFirst({ where: { id: refProspecto, companyId: tenantId }, select: { id: true, name: true, company: true } })
        : null;
    const cotizacionesLigadas = new Set(delProyecto.map((c) => c.id));
    const disenosMandados = new Set(disenoIds);
    const flujo = flujoDelProyecto({
      status: p.status,
      prospecto: prospecto
        ? { id: prospecto.id, nombre: [prospecto.name?.trim(), prospecto.company?.trim() ? `(${prospecto.company.trim()})` : ''].filter(Boolean).join(' ') || null }
        : null,
      actividades: actividades.map((a) => ({ titulo: a.titulo, estatus: a.estatus, subtipo: a.ticketTypeCustom })),
      cotizaciones: cotizaciones.filter((c) => cotizacionesLigadas.has(c.id)).map((c) => ({ id: c.id, status: c.status, folio: c.folioEnviado })),
      planos: planosYActas.filter((d) => d.kind === 'PLANO').length - planosCctv.length,
      disenos: disenos.filter((d) => disenosMandados.has(d.id) || (d.cotizacionId != null && cotizacionesLigadas.has(d.cotizacionId))).length,
      etapas: (p.milestones ?? []).filter((h) => h.status !== 'CANCELADO'),
      actas: planosYActas.filter((d) => d.kind === 'ACTA').length,
      trabajoIniciado: p.status === 'ACTIVE' || sesiones.length > 0,
    });

    return {
      proyectoId: p.id,
      flujo,
      cotizaciones: {
        delProyecto,
        otrasDelCliente: filasCot.filter((c) => !c.ligada && !c.enOtroLado),
        conversion: conversion(delProyecto),
      },
      disenos: disenos.map((d) => ({
        id: d.id, nombre: d.nombre, estado: d.estado, cotizacionId: d.cotizacionId, resumen: d.resumen,
        hechoPor: nombres.get(d.creadoPorId) ?? null, updatedAt: d.updatedAt,
        actividad: actividadDelDiseno(actividadDeDiseno.get(d.id)),
      })),
      viaticos: viaticos.map((v) => ({
        id: v.id, persona: nombres.get(v.usuarioId) ?? null, categoria: v.categoria, motivo: v.motivo, estatus: v.estatus,
        actividad: v.actividadId ? tituloDe.get(v.actividadId) ?? null : null,
        montoSolicitado: Number(v.montoSolicitado ?? 0),
        montoAprobado: v.montoAprobado == null ? null : Number(v.montoAprobado),
        montoComprobado: v.montoComprobado == null ? null : Number(v.montoComprobado),
        fecha: v.fechaSolicitud,
      })),
      vehiculos: vehiculos.map((v) => ({
        id: v.id, vehicleId: v.vehicleId, vehiculo: v.nombreVehiculo, placas: v.placasVehiculo,
        actividad: v.actividadId ? tituloDe.get(v.actividadId) ?? null : null,
        persona: nombres.get(v.encargadoId ?? v.solicitanteId) ?? null,
        estatus: v.estatusAprobacion,
        desde: v.fechaInicio ?? v.fechaInicioSolicitada, hasta: v.fechaFin ?? v.fechaFinSolicitada,
        km: v.odometroInicio != null && v.odometroFin != null && v.odometroFin >= v.odometroInicio ? v.odometroFin - v.odometroInicio : null,
      })),
      herramientas: herramientas.map((h) => ({
        id: h.id, herramienta: h.toolName, modelo: h.model, serie: h.serialNumber,
        persona: nombres.get(h.usuarioId) ?? null,
        actividad: h.activityId ? tituloDe.get(h.activityId) ?? null : null,
        estatus: h.status,
        desde: h.startDate, devolucionEsperada: h.expectedReturnDate, devuelta: h.returnDate,
      })),
      facturas,
      asistencias,
      gente: genteDelProyecto(acts, nombres),
      actividades: { total: acts.length, campo: acts.length - administrativas, administrativas },
    };
  }
}
