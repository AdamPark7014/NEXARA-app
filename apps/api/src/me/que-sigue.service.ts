import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ACTIVITY_STATUS, isClosedStatus, normalizeActivityStatus } from '../activities/activity-status.js';
import { faltaParaTimbrar } from '../accounting/falta-para-timbrar.js';
import type { CreateActivityDto } from '../activities/dto/create-activity.dto.js';
import { sinActividades } from '../common/platform-accounts.js';
import { workClock, workDateColumn, workDateKey } from '../common/time/workday.js';
import { diasSinLaborar } from '../festivos/festivos-datos.js';
import { diaEnPalabras } from '../supervision/plan-choques.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import { HORA_PLAN_DE_FABRICA, mananaIso, mandaPlan, parseFechaIso } from '../supervision/supervision-helpers.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DireccionService } from './direccion.service.js';
import { esDeTodaLaEmpresa } from './equipo-alcance.js';
import { MyActivitiesService, type TeamEvidenceViewer } from './my-activities.service.js';
import {
  areaDeTrabajo,
  armarSugerencias,
  DIAS_PARA_SEGUIR,
  limpiarPendiente,
  MAX_PENDIENTES_ABIERTOS,
  MAX_SUGERENCIAS,
  normalizarTitulo,
  planDeSugerencia,
  sugerenciaDeCobrar,
  sugerenciaDeDeposito,
  sugerenciaDePlan,
  sugerenciaDeTickets,
  sugerenciaDeTimbrar,
  debiaSalir,
  sugerenciasDeAlmacen,
  sugerenciasDeCoordinacion,
  sugerenciaParaAviso,
  type AreaDeTrabajo,
  type DatosQueSigue,
  type PlanDeActividad,
  type Sugerencia,
} from './que-sigue.js';
import { armarEnEspera, type DatosEnEspera, type EnEspera } from './en-espera.js';
import { montoQueVa } from '../viaticos/autorizan-viaticos.js';
import { faltaPorComprobar, pagadosSinCubrir } from '../viaticos/destino-gasto.js';
import { pagadoPorNomina, porDepositar, sumaPorNomina } from '../viaticos/pagado-por-nomina.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import { puedeAsignar } from '../asignaciones/acceso-asignar.js';

type Viewer = TeamEvidenceViewer;

/** «¿Qué sigue?» y la lista de pendientes de cada quien. Las reglas están en `que-sigue.ts`. */
@Injectable()
export class QueSigueService {
  private readonly logger = new Logger(QueSigueService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly actividades: MyActivitiesService,
    private readonly direccion: DireccionService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /** Una cuenta que falla se queda sin esa sugerencia; las demás siguen saliendo. */
  private async seguro<T>(respaldo: T, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      this.logger.warn(`sin dato: ${(error as Error).message}`);
      return respaldo;
    }
  }

  private async datos(viewer: Viewer, companyId: number, area: AreaDeTrabajo, ahora: Date): Promise<DatosQueSigue> {
    const hace7 = new Date(ahora.getTime() - 7 * 86_400_000);
    const hoy = workDateKey(ahora);
    const comercial = area === 'comercial';
    const [filas, pendientes, cotizaciones, contactos, recientes, porRevisar, obraSinLigar, bancoSinConciliar, tieneEquipo, viaticosPorComprobar, vehiculoPorRecoger] = await Promise.all([
      this.prisma.activityAssignee.findMany({
        where: { userId: viewer.id, retiradoAt: null, companyId, activity: { deletedAt: null } },
        orderBy: { asignadoAt: 'desc' },
        take: 100,
        select: {
          rol: true,
          activity: {
            select: {
              id: true,
              anNumber: true,
              titulo: true,
              estatus: true,
              assignmentCharge: true,
              activityEvidences: { where: { userId: viewer.id }, select: { status: true } },
            },
          },
        },
      }),
      this.prisma.pendientePersonal.findMany({
        where: { companyId, userId: viewer.id, hechoAt: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true, texto: true },
      }),
      comercial
        ? this.seguro([] as DatosQueSigue['cotizaciones'], async () => {
            const filas = await this.prisma.cotizacion.findMany({
              where: {
                companyId,
                deletedAt: null,
                status: 'DRAFT',
                validUntil: { gte: workDateColumn(ahora) },
                OR: [{ asignadoAId: viewer.id }, { asignadoAId: null, createdById: viewer.id }],
              },
              orderBy: { validUntil: 'asc' },
              take: 100,
              select: { id: true, quoteNumber: true, clientName: true, projectName: true, validUntil: true, total: true },
            });
            return filas.map((c) => ({
              id: c.id,
              folio: c.quoteNumber,
              cliente: c.clientName,
              proyecto: c.projectName,
              validUntil: c.validUntil as Date,
              total: Number(c.total ?? 0),
            }));
          })
        : ([] as DatosQueSigue['cotizaciones']),
      comercial
        ? this.seguro([] as DatosQueSigue['contactos'], async () => {
            const filas = await this.prisma.salesLead.findMany({
              where: {
                companyId,
                status: 'NEW',
                OR: [{ ownerId: null, source: 'contacto-page' }, { ownerId: viewer.id }],
              },
              orderBy: { createdAt: 'desc' },
              take: 20,
              select: { id: true, name: true, company: true, email: true, phone: true, notes: true, createdAt: true, ownerId: true },
            });
            return filas.map((l) => ({
              id: l.id,
              nombre: l.name?.trim() || l.company?.trim() || 'el contacto',
              email: l.email,
              phone: l.phone,
              notas: l.notes,
              createdAt: l.createdAt,
              esTuyo: l.ownerId === viewer.id,
            }));
          })
        : ([] as DatosQueSigue['contactos']),
      this.prisma.activity.findMany({
        where: { companyId, responsableId: viewer.id, deletedAt: null, fechaAsignacion: { gte: hace7 } },
        orderBy: { fechaAsignacion: 'desc' },
        take: 100,
        select: { id: true, titulo: true, coreKind: true, ticketTypeCustom: true, tiempoEstandarMin: true, fechaAsignacion: true },
      }),
      area === 'encargado'
        ? this.seguro(0, async () => (await this.actividades.pendingReviews(viewer, companyId)).pendientes.filter((p) => p.paraTi !== false).length)
        : 0,
      viewer.roleKey === 'arquitecto'
        ? this.seguro(0, async () => {
            const obra = await this.direccion.obra(viewer, companyId);
            return Math.max(0, obra.actividades - obra.ligadas);
          })
        : 0,
      area === 'contabilidad' ? this.seguro(0, () => this.prisma.bankTransaction.count({ where: { companyId, reconciliation: null } })) : 0,
      area === 'encargado'
        ? this.seguro(true, async () => (await this.prisma.user.count({ where: { managerId: viewer.id, isActive: true } })) > 0)
        : true,
      this.seguro([] as NonNullable<DatosQueSigue['viaticosPorComprobar']>, async () => {
        const ids = await pagadosSinCubrir(this.prisma, companyId, viewer.id);
        if (!ids.length) return [];
        return this.prisma.viatico.findMany({ where: { id: { in: ids } }, orderBy: { fechaSolicitud: 'desc' }, take: 100, select: { id: true, motivo: true } });
      }),
      this.seguro(null as { id: number; unidad: string; debiaSalir: string | null } | null, async () => {
        // Desde el día anterior: antes de eso no hay nada que recoger, y vencido ya no es suyo.
        const v = await this.prisma.vehicleControl.findFirst({
          where: {
            companyId,
            solicitanteId: viewer.id,
            estatusAprobacion: 'Aprobado',
            entregaEstatus: 'Pendiente',
            fechaInicioAprobada: { lte: new Date(ahora.getTime() + 86_400_000) },
            fechaFinAprobada: { gt: ahora },
          },
          orderBy: { fechaInicioAprobada: 'asc' },
          select: { id: true, nombreVehiculo: true, fechaInicioAprobada: true },
        });
        return v ? { id: v.id, unidad: v.nombreVehiculo?.trim() || 'tu vehículo', debiaSalir: debiaSalir(v.fechaInicioAprobada, ahora) } : null;
      }),
    ]);

    const abiertas = filas
      .map((f) => ({ rol: String(f.rol), a: f.activity }))
      .filter(({ rol, a }) => {
        if (a.assignmentCharge === 'despacho' && rol === 'LEAD') return false;
        if (isClosedStatus(a.estatus) || normalizeActivityStatus(a.estatus) === ACTIVITY_STATUS.POR_VALIDAR) return false;
        return !a.activityEvidences.some((e) => e.status === 'COMPLETED');
      })
      .map(({ a }) => ({ id: a.id, anNumber: a.anNumber, titulo: a.titulo, empezada: normalizeActivityStatus(a.estatus) === ACTIVITY_STATUS.EN_PROCESO }));

    const limiteSeguir = ahora.getTime() - DIAS_PARA_SEGUIR * 86_400_000;
    const [ultima] = recientes;
    return {
      area,
      abiertas,
      pendientes,
      cotizaciones,
      contactos,
      porRevisar,
      tieneEquipo,
      viaticosPorComprobar,
      vehiculoPorRecoger,
      obraSinLigar,
      bancoSinConciliar,
      ultima: ultima && ultima.fechaAsignacion.getTime() >= limiteSeguir ? ultima : null,
      hechasHoy: new Set(recientes.filter((a) => workDateKey(a.fechaAsignacion) === hoy).map((a) => normalizarTitulo(a.titulo))),
      hechasSemana: new Set(recientes.map((a) => normalizarTitulo(a.titulo))),
      ahora,
    };
  }

  /** El área de quien mira. `null`: dirección, Tere y Liz, que no llevan actividades propias. */
  private async areaDe(viewer: Viewer): Promise<AreaDeTrabajo | null> {
    if (esDeTodaLaEmpresa(viewer as never)) return null;
    const persona = await this.prisma.user.findUnique({ where: { id: viewer.id }, select: { roleKey: true, puesto: true, email: true } });
    if (sinActividades({ email: persona?.email, roleKey: persona?.roleKey ?? viewer.roleKey })) return null;
    return areaDeTrabajo({ roleKey: persona?.roleKey ?? viewer.roleKey, puesto: persona?.puesto });
  }

  async queSigue(viewer: Viewer, companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    const [area, deposito, enEspera] = await Promise.all([this.areaDe(viewer), this.porDepositar(viewer, companyId), this.enEspera(viewer, companyId)]);
    const [plan, delPuesto] = await Promise.all([area ? this.planPorMandar(viewer, companyId) : null, this.delPuesto(viewer, companyId, area)]);
    const puesto = [deposito, plan, ...delPuesto].filter((s): s is Sugerencia => s !== null);
    // `enEspera` va aparte de `aplica`: a quien no lleva actividades propias también le pueden deber una respuesta.
    if (!area) return { aplica: puesto.length > 0, area: null, sugerencias: puesto.slice(0, MAX_SUGERENCIAS), resumen: null, enEspera };
    const { sugerencias, resumen } = armarSugerencias(await this.datos(viewer, companyId, area, new Date()));
    return { aplica: true as const, area, sugerencias: [...puesto, ...sugerencias].slice(0, MAX_SUGERENCIAS), resumen, enEspera };
  }

  /**
   * Lo que pidió y sigue sin decidirse (vehículo, herramienta, material, viático): su Inicio callaba que no estaba autorizado.
   * Cada lectura va protegida: la que falla se queda sin su renglón y las demás salen.
   */
  private async enEspera(viewer: Viewer, companyId: number, ahora = new Date()): Promise<EnEspera | null> {
    const hace = (dias: number) => new Date(ahora.getTime() - dias * 86_400_000);
    const [vehiculos, herramientas, material, viaticos] = await Promise.all([
      this.seguro([] as DatosEnEspera['vehiculos'], async () => {
        // Con el regreso ya vencido no se espera nada: se vuelve a pedir. Sin regreso, solo lo pedido en el último mes.
        const filas = await this.prisma.vehicleControl.findMany({
          where: {
            companyId,
            solicitanteId: viewer.id,
            estatusAprobacion: 'Pendiente',
            entregaEstatus: 'Pendiente',
            OR: [{ fechaFinSolicitada: { gt: ahora } }, { fechaFinSolicitada: null, fechaSolicitud: { gte: hace(30) } }],
          },
          orderBy: [{ fechaInicioSolicitada: 'asc' }, { id: 'asc' }],
          take: 20,
          select: { id: true, nombreVehiculo: true, fechaInicioSolicitada: true, fechaFinSolicitada: true },
        });
        return filas.map((v) => ({ id: v.id, unidad: v.nombreVehiculo, inicio: v.fechaInicioSolicitada, fin: v.fechaFinSolicitada }));
      }),
      this.seguro([] as DatosEnEspera['herramientas'], async () => {
        // El día de regreso se guarda a mediodía: con un día de margen no se pierde la que regresa hoy.
        const filas = await this.prisma.toolRequest.findMany({
          where: { companyId, usuarioId: viewer.id, status: 'PENDING', expectedReturnDate: { gt: hace(1) } },
          orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
          take: 20,
          select: { id: true, toolName: true, startDate: true },
        });
        return filas.map((h) => ({ id: h.id, nombre: h.toolName, inicio: h.startDate }));
      }),
      this.seguro([] as DatosEnEspera['material'], async () => {
        const filas = await this.prisma.materialSolicitud.findMany({
          where: { companyId, usuarioId: viewer.id, estatus: 'PENDIENTE', createdAt: { gte: hace(30) } },
          orderBy: [{ paraCuando: 'asc' }, { id: 'asc' }],
          take: 20,
          select: { id: true, paraCuando: true, items: { orderBy: { id: 'asc' }, take: 20, select: { product: { select: { name: true } } } } },
        });
        return filas.map((m) => ({ id: m.id, articulos: m.items.map((i) => i.product?.name ?? ''), paraCuando: m.paraCuando }));
      }),
      this.seguro([] as DatosEnEspera['viaticos'], async () => {
        const filas = await this.prisma.viatico.findMany({
          where: { companyId, usuarioId: viewer.id, deletedAt: null, estatus: 'Pendiente', fechaSolicitud: { gte: hace(60) } },
          orderBy: { fechaSolicitud: 'desc' },
          take: 20,
          select: { id: true, montoSolicitado: true, approvalTrail: true, motivo: true },
        });
        // Lo que va a recibir: si una firma ya recortó la cifra, esa.
        return filas.map((v) => ({ id: v.id, monto: montoQueVa(Number(v.montoSolicitado), v.approvalTrail), motivo: v.motivo }));
      }),
    ]);
    return armarEnEspera({ vehiculos, herramientas, material, viaticos, ahora });
  }

  /** Lo que espera a su puesto: a quien lleva vehículos y viáticos, y a la contadora. Su Inicio no decía nada de su trabajo. */
  private async delPuesto(viewer: Viewer, companyId: number, area: AreaDeTrabajo | null, ahora = new Date()): Promise<Sugerencia[]> {
    if (viewer.roleKey === ROLES.COORD_ADMIN) {
      return this.seguro([] as Sugerencia[], async () => {
        const hoy = workDateKey(ahora);
        const [prestamos, sinComprobar] = await Promise.all([
          this.prisma.vehicleControl.findMany({
            where: { companyId, estatusAprobacion: 'Aprobado', entregaEstatus: { in: ['Pendiente', 'En uso'] } },
            take: 500,
            orderBy: { fechaFinAprobada: 'asc' },
            select: { entregaEstatus: true, fechaInicioAprobada: true, fechaFinAprobada: true, nombreVehiculo: true, solicitante: { select: { nombre: true } } },
          }),
          pagadosSinCubrir(this.prisma, companyId).then((ids) =>
            ids.length
              ? this.prisma.viatico.findMany({
                  where: { id: { in: ids } },
                  select: { montoComprobado: true, montoAprobado: true, montoSolicitado: true, User: { select: { nombre: true } } },
                })
              : [],
          ),
        ]);
        const fuera = prestamos.filter((p) => p.entregaEstatus === 'En uso');
        // Vencido sin recogerse ya no sale: no se le pide entregarlo.
        const salen = prestamos.filter((p) => p.entregaEstatus === 'Pendiente' && p.fechaInicioAprobada && workDateKey(p.fechaInicioAprobada) <= hoy && (!p.fechaFinAprobada || p.fechaFinAprobada > ahora));
        const tarde = fuera.filter((p) => p.fechaFinAprobada && p.fechaFinAprobada < ahora);
        // De lo que cuenta el título: lo que no ha vuelto, si no lo que sale, si no lo que anda fuera. Solo si es uno.
        const sinSalir = salen.filter((p) => debiaSalir(p.fechaInicioAprobada, ahora));
        const [unico, ...mas] = tarde.length ? tarde : sinSalir.length ? sinSalir : salen.length ? salen : fuera;
        return sugerenciasDeCoordinacion({
          salen: salen.length,
          sinSalir: sinSalir.length,
          fuera: fuera.length,
          tarde: tarde.length,
          cual: unico && !mas.length ? [unico.nombreVehiculo?.trim(), unico.solicitante?.nombre?.trim()].filter(Boolean).join(' · ') || null : null,
          sinComprobar: sinComprobar.map((v) => ({ persona: v.User?.nombre ?? null, falta: faltaPorComprobar(v) })),
        });
      });
    }
    if (area === 'contabilidad') {
      return this.seguro([] as Sugerencia[], async () => {
        const base = { companyId, deletedAt: null, isCancelled: false, type: 'ACCOUNTS_RECEIVABLE' as const };
        const [porTimbrar, vencidas, tickets] = await Promise.all([
          this.prisma.invoice.findMany({
            where: { ...base, status: { in: ['DRAFT', 'STAMPING'] } },
            take: 500,
            select: {
              receptorRfc: true, receptorZipCode: true, receptorRegime: true, emisorRfc: true, emisorRegime: true, cfdiUsage: true,
              items: { select: { satProductKey: true, satUnitKey: true } },
            },
          }),
          // Las mismas vencidas que cuenta Facturación: sin notas de crédito.
          this.prisma.invoice.findMany({
            where: { ...base, NOT: { cfdiRelationType: '01', cfdiRelatedUuids: { not: null } }, status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: workDateColumn(ahora) } },
            orderBy: { dueDate: 'asc' },
            take: 500,
            select: { totalAmount: true, paidAmount: true, currency: true, client: { select: { name: true } } },
          }),
          // Los mismos de «Por facturar» en Viáticos.
          this.prisma.viaticoTicket.findMany({
            where: { companyId, estado: 'APROBADO', puedeFacturar: true },
            orderBy: { fechaLimiteFacturacion: 'asc' },
            take: 200,
            select: { monto: true, fechaLimiteFacturacion: true },
          }),
        ]);
        const cobrar = sugerenciaDeCobrar(vencidas.map((f) => ({ cliente: f.client?.name ?? null, falta: Number(f.totalAmount) - Number(f.paidAmount), moneda: f.currency })));
        const porFacturar = sugerenciaDeTickets(tickets.map((t) => ({ monto: Number(t.monto), limite: t.fechaLimiteFacturacion })), workDateKey(ahora));
        const faltan = porTimbrar.map((f) => faltaParaTimbrar(f, 'de la empresa'));
        return [cobrar, porFacturar, sugerenciaDeTimbrar(faltan.map((f) => f.length), faltan.length === 1 ? faltan[0] : [])].filter((s): s is Sugerencia => s !== null);
      });
    }
    // Quien opera el almacén (entrega herramienta). Dirección también puede (`area` nula), pero no lo atiende.
    const entrega = area ? puedeAsignar(viewer as never) : null;
    if (entrega?.herramienta) {
      return this.seguro([] as Sugerencia[], async () => {
        const [herramientas, material] = await Promise.all([
          this.prisma.toolRequest.findMany({
            where: { companyId, status: 'APPROVED', startDate: { lte: new Date(ahora.getTime() + 12 * 3_600_000) } },
            orderBy: { startDate: 'asc' },
            take: 100,
            select: { toolName: true, usuario: { select: { nombre: true } } },
          }),
          entrega.material
            ? this.prisma.materialSolicitud.findMany({
                where: { companyId, estatus: 'APARTADO' },
                orderBy: { createdAt: 'asc' },
                take: 100,
                select: { usuario: { select: { nombre: true } } },
              })
            : [],
        ]);
        return sugerenciasDeAlmacen({
          herramientas: herramientas.map((t) => ({ nombre: t.toolName, persona: t.usuario?.nombre ?? null })),
          material: material.map((s) => ({ persona: s.usuario?.nombre ?? null })),
        });
      });
    }
    return [];
  }

  /** El plan del siguiente día hábil, a los mismos que Supervisión les avisa: la gente directa de quien programa. */
  private async planPorMandar(viewer: Viewer, companyId: number, ahora = new Date()): Promise<Sugerencia | null> {
    const reloj = workClock(ahora);
    if (!sugerenciaDePlan('', reloj, HORA_PLAN_DE_FABRICA)) return null;
    return this.seguro(null as Sugerencia | null, async () => {
      const [persona, gente] = await Promise.all([
        this.prisma.user.findUnique({ where: { id: viewer.id }, select: { manager: { select: { roleKey: true, isActive: true } } } }),
        this.prisma.user.count({ where: { managerId: viewer.id, isActive: true } }),
      ]);
      const jefe = persona?.manager;
      if (!jefe?.isActive || jefe.roleKey !== ROLES.DIR_OPERACIONES || !mandaPlan(viewer.roleKey, gente > 0)) return null;
      const hoy = workDateKey(ahora);
      const dia = mananaIso(hoy, await diasSinLaborar(this.prisma, companyId, hoy));
      const mandado = await this.prisma.planDiario.findFirst({ where: { companyId, autorId: viewer.id, fecha: parseFechaIso(dia) }, select: { id: true } });
      if (mandado) return null;
      const limite = (await this.parametros?.texto('avisos.plan_hora', companyId).catch(() => null)) || HORA_PLAN_DE_FABRICA;
      return sugerenciaDePlan(diaEnPalabras(dia), reloj, limite);
    });
  }

  /** Lo autorizado que espera depósito, solo para coordinación administrativa: su Inicio decía «Sin actividades» con dinero por mandar. */
  private async porDepositar(viewer: Viewer, companyId: number) {
    if (viewer.roleKey !== ROLES.COORD_ADMIN) return null;
    return this.seguro(null as Sugerencia | null, async () => {
      const filas = await this.prisma.viatico.findMany({
        where: { companyId, deletedAt: null, estatus: 'Aprobado' },
        orderBy: { fechaSolicitud: 'asc' },
        take: 500,
        select: { id: true, montoAprobado: true, montoSolicitado: true, User: { select: { nombre: true } } },
      });
      const nomina = await pagadoPorNomina(this.prisma, companyId, filas.map((v) => v.id));
      return sugerenciaDeDeposito(
        filas.map((v) => ({
          id: v.id,
          persona: v.User?.nombre ?? null,
          monto: porDepositar(v.montoAprobado ?? v.montoSolicitado, sumaPorNomina(nomina.get(v.id))),
        })),
      );
    });
  }

  /**
   * Lo que le saldría a otra persona, para que dirección lo vea sin entrar con su cuenta. De solo lectura y
   * sin sus pendientes: esas notas son suyas.
   */
  async queSigueDe(viewer: Viewer, companyIdRaw: number | null, userId: number) {
    if (!esDeTodaLaEmpresa(viewer as never)) throw new ForbiddenException('Solo dirección ve lo de otra persona');
    const companyId = requireCompanyId(companyIdRaw);
    const persona = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, email: true, roleKey: true, nombre: true },
    });
    if (!persona) throw new NotFoundException('Esa persona no existe');
    const suya: Viewer = { id: persona.id, email: persona.email, roleKey: persona.roleKey, isSuperAdmin: false, permissions: [] };
    const area = await this.areaDe(suya);
    if (!area) return { aplica: false as const, area: null, nombre: persona.nombre, sugerencias: [], resumen: null };
    const datos = await this.datos(suya, companyId, area, new Date());
    const { sugerencias, resumen } = armarSugerencias({ ...datos, pendientes: [] });
    return { aplica: true as const, area, nombre: persona.nombre, sugerencias, resumen };
  }

  /** Lo que dice el aviso de «sin actividad». `null`: que diga lo de siempre. */
  async paraAviso(userId: number, companyId: number, enviadosHoy: number) {
    const persona = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, roleKey: true } });
    if (!persona) return null;
    const viewer: Viewer = { id: persona.id, email: persona.email, roleKey: persona.roleKey, isSuperAdmin: false, permissions: [] };
    const area = await this.areaDe(viewer);
    if (!area) return null;
    const { sugerencias } = armarSugerencias(await this.datos(viewer, companyId, area, new Date()));
    const s = sugerenciaParaAviso(sugerencias, enviadosHoy);
    if (!s) return null;
    return { ...s.aviso, relatedUrl: s.accion === 'abrir' && s.href ? s.href : '/erp/pizarra?vista=mias' };
  }

  /** «Empezar»: crea la actividad a su nombre y arranca el reloj. La clave se vuelve a buscar aquí. */
  async empezar(viewer: Viewer, companyIdRaw: number | null, clave: string) {
    const companyId = requireCompanyId(companyIdRaw);
    const area = await this.areaDe(viewer);
    if (!area) throw new ForbiddenException('Esto no aplica a dirección general');
    const plan = planDeSugerencia(String(clave ?? ''), await this.datos(viewer, companyId, area, new Date()));
    if (!plan) throw new ConflictException('Esa sugerencia ya no está. Te enseñamos las de ahora.');
    return this.crear(viewer, companyId, plan);
  }

  private async crear(viewer: Viewer, companyId: number, plan: PlanDeActividad) {
    // Un contacto libre es de quien lo toma primero; si dos le dan a la vez, solo uno se lo queda.
    // Al tomarlo deja de ser nuevo, para no volverlo a sugerir.
    if (plan.contactoId != null) {
      const { count } = await this.prisma.salesLead.updateMany({
        where: { id: plan.contactoId, companyId, status: 'NEW', OR: [{ ownerId: null }, { ownerId: viewer.id }] },
        data: { ownerId: viewer.id, status: 'NURTURING' },
      });
      if (!count) throw new ConflictException('Ese contacto ya lo tomó otra persona.');
    }
    const copia =
      plan.copiaDe != null
        ? await this.prisma.activity.findFirst({
            where: { id: plan.copiaDe, companyId, responsableId: viewer.id },
            select: { coreKind: true, activityType: true, ticketType: true, ticketTypeCustom: true, workType: true, clientId: true, projectId: true },
          })
        : null;
    const creada = await this.actividades.selfCreate(
      viewer,
      companyId,
      {
        titulo: plan.titulo,
        indicaciones: plan.indicaciones,
        prioridad: 'MEDIA',
        estatus: 'Pendiente',
        activityType: copia?.activityType ?? 'INTERNAL',
        ticketType: copia?.ticketType ?? 'OTRO',
        ticketTypeCustom: copia?.ticketTypeCustom ?? 'Otra tarea',
        workType: copia?.workType ?? 'ISSUE',
        coreKind: copia?.coreKind ?? 'tarea',
        clientId: copia?.clientId ?? undefined,
        projectId: copia?.projectId ?? undefined,
        evidencePhotoRequired: 2,
        fechaInicio: new Date().toISOString(),
      } as unknown as CreateActivityDto,
      { tiempoFijoMin: plan.minutos },
    );
    if (plan.pendienteId != null) {
      await this.prisma.pendientePersonal.updateMany({
        where: { id: plan.pendienteId, companyId, userId: viewer.id, hechoAt: null },
        data: { hechoAt: new Date(), activityId: creada.id },
      });
    }
    // Ya existe aunque no arranque: la abre y la inicia a mano.
    const iniciada = await this.actividades.iniciar(viewer, companyId, creada.id).then(
      () => true,
      (error: Error) => {
        this.logger.warn(`no arrancó la actividad ${creada.id}: ${error.message}`);
        return false;
      },
    );
    return { activityId: creada.id, iniciada };
  }

  async listarPendientes(viewer: Viewer, companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    const pendientes = await this.prisma.pendientePersonal.findMany({
      where: { companyId, userId: viewer.id, hechoAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true, texto: true, createdAt: true },
    });
    return { pendientes };
  }

  async agregarPendiente(viewer: Viewer, companyIdRaw: number | null, texto: unknown) {
    const companyId = requireCompanyId(companyIdRaw);
    const limpio = limpiarPendiente(texto);
    if (!limpio) throw new BadRequestException('Escribe tu pendiente, en menos de 200 letras');
    const abiertos = await this.prisma.pendientePersonal.count({ where: { companyId, userId: viewer.id, hechoAt: null } });
    if (abiertos >= MAX_PENDIENTES_ABIERTOS) throw new BadRequestException('Tienes demasiados pendientes: palomea los que ya hiciste');
    return this.prisma.pendientePersonal.create({
      data: { companyId, userId: viewer.id, texto: limpio },
      select: { id: true, texto: true, createdAt: true },
    });
  }

  private async pendienteDe(viewer: Viewer, companyId: number, id: number) {
    const fila = await this.prisma.pendientePersonal.findFirst({ where: { id, companyId, userId: viewer.id } });
    if (!fila) throw new NotFoundException('Ese pendiente no existe');
    return fila;
  }

  async palomearPendiente(viewer: Viewer, companyIdRaw: number | null, id: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const fila = await this.pendienteDe(viewer, companyId, id);
    if (!fila.hechoAt) await this.prisma.pendientePersonal.updateMany({ where: { id, companyId, userId: viewer.id }, data: { hechoAt: new Date() } });
    return { ok: true };
  }

  async borrarPendiente(viewer: Viewer, companyIdRaw: number | null, id: number) {
    const companyId = requireCompanyId(companyIdRaw);
    await this.pendienteDe(viewer, companyId, id);
    await this.prisma.pendientePersonal.deleteMany({ where: { id, companyId, userId: viewer.id } });
    return { ok: true };
  }

  async empezarPendiente(viewer: Viewer, companyIdRaw: number | null, id: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const area = await this.areaDe(viewer);
    if (!area) throw new ForbiddenException('Esto no aplica a dirección general');
    const fila = await this.pendienteDe(viewer, companyId, id);
    if (fila.hechoAt) throw new ConflictException('Ese pendiente ya está hecho');
    return this.crear(viewer, companyId, { titulo: fila.texto, pendienteId: fila.id });
  }
}
