import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { puedeGestionarActividades } from '../activities/puede-gestionar.js';
import { soloSusTareas } from '../common/rbac/solo-lo-suyo.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { cotizacionVisible, whereCotizacionesVisibles } from '../common/visibilidad/visibilidad.js';
import { VENTAS_CANCELADAS, coincideCliente, finalesParecidos, mismoNombre, ultimoMovimiento, ventasEnOrden } from './clientes-finales.js';
import {
  CORE_KIND_DE,
  ESTATUS_CERRADOS_DB,
  estaAbierta,
  esTipoOperativo,
  limpiarActividadOperativa,
  limpiarClienteFinal,
  tipoDeCoreKind,
  type ClienteFinalEntrada,
  type TipoOperativo,
} from './operativo-reglas.js';
import { ESTADOS_ABIERTOS_PROSPECTO } from './prospectos-reglas.js';

export type ActorOperativo = {
  id: number;
  email?: string | null;
  roleKey?: string | null;
  isSuperAdmin?: boolean;
  permissions?: string[] | null;
  accesos?: string[] | null;
};

const TOPE = 100;
/** Los clientes finales de una empresa son decenas: se leen todos y se buscan sin acentos en memoria. */
const TOPE_CLIENTES = 1000;

/** Lo que distingue a una actividad de Operativo: sin proyecto y sin cliente de servicio. */
const SIN_VERTIENTE = { projectId: null, clientId: null, deletedAt: null } as const;

/** Lizeth, ventas y finanzas solo ven las suyas (Adam, 28-12-2026); los demás, las de la empresa. */
const soloSuyas = (actor?: ActorOperativo) => (actor && soloSusTareas(actor) ? { responsableId: actor.id } : {});

const persona = { select: { id: true, nombre: true, avatarUrl: true } } as const;

@Injectable()
export class OperativoService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly actividadesSvc?: ActivitiesService,
  ) {}

  /** Cuántas hay abiertas de cada cosa: el encabezado de la pantalla. */
  async resumen(companyId: number | null, actor?: ActorOperativo) {
    const company = requireCompanyId(companyId);
    const abiertas = (tipo: TipoOperativo) =>
      this.prisma.activity.count({
        where: { companyId: company, ...SIN_VERTIENTE, ...soloSuyas(actor), coreKind: { in: [...CORE_KIND_DE[tipo]] }, estatus: { notIn: ESTATUS_CERRADOS_DB } },
      });
    const [comercial, tarea, clientes, archivados, prospectos] = await Promise.all([
      abiertas('comercial'),
      abiertas('tarea'),
      this.prisma.clienteFinal.count({ where: { companyId: company, archivadoAt: null } }),
      this.prisma.clienteFinal.count({ where: { companyId: company, archivadoAt: { not: null } } }),
      this.prisma.salesLead.count({ where: { companyId: company, status: { in: [...ESTADOS_ABIERTOS_PROSPECTO] } } }),
    ]);
    return { comercialAbiertas: comercial, tareasAbiertas: tarea, clientesFinales: clientes, clientesArchivados: archivados, prospectos };
  }

  async actividades(
    actor: ActorOperativo,
    companyId: number | null,
    q: { tipo?: unknown; estado?: unknown; buscar?: unknown; clienteFinalId?: unknown; responsableId?: unknown },
  ) {
    const company = requireCompanyId(companyId);
    if (!esTipoOperativo(q.tipo)) throw new BadRequestException('tipo debe ser comercial o tarea');
    const terminadas = q.estado === 'terminadas';
    const buscar = typeof q.buscar === 'string' ? q.buscar.trim().slice(0, 80) : '';
    const clienteFinalId = Number(q.clienteFinalId) || undefined;
    const responsableId = Number(q.responsableId) || undefined;
    const filas = await this.prisma.activity.findMany({
      where: {
        companyId: company,
        ...SIN_VERTIENTE,
        coreKind: { in: [...CORE_KIND_DE[q.tipo]] },
        estatus: terminadas ? { in: ESTATUS_CERRADOS_DB } : { notIn: ESTATUS_CERRADOS_DB },
        ...(clienteFinalId ? { clienteFinalId } : {}),
        ...(responsableId ? { responsableId } : {}),
        ...soloSuyas(actor),
        ...(buscar
          ? {
              OR: [
                { titulo: { contains: buscar, mode: 'insensitive' as const } },
                { anNumber: { contains: buscar, mode: 'insensitive' as const } },
                { clienteFinal: { nombre: { contains: buscar, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      },
      orderBy: terminadas ? [{ fechaFinalizacion: 'desc' }, { id: 'desc' }] : [{ fechaEntregaEsperada: 'asc' }, { id: 'desc' }],
      take: TOPE,
      select: {
        id: true,
        anNumber: true,
        titulo: true,
        estatus: true,
        coreKind: true,
        fechaEntregaEsperada: true,
        fechaFinalizacion: true,
        tiempoEstimadoMin: true,
        responsable: persona,
        clienteFinal: { select: { id: true, nombre: true } },
        cotizacion: {
          select: {
            id: true,
            quoteNumber: true,
            total: true,
            status: true,
            createdById: true,
            asignadoAId: true,
            participantes: { where: { userId: actor.id }, select: { userId: true } },
          },
        },
      },
    });
    return filas.map((a) => ({
      id: a.id,
      folio: a.anNumber,
      titulo: a.titulo,
      estatus: a.estatus,
      abierta: estaAbierta(a.estatus),
      tipo: tipoDeCoreKind(a.coreKind),
      entrega: a.fechaEntregaEsperada,
      terminada: a.fechaFinalizacion,
      minutos: a.tiempoEstimadoMin,
      responsable: a.responsable,
      clienteFinal: a.clienteFinal,
      // La venta se ve; su cotización, solo quien puede verla en Cotizaciones.
      cotizacion: a.cotizacion && cotizacionVisible(actor, a.cotizacion)
        ? { id: a.cotizacion.id, folio: a.cotizacion.quoteNumber, total: Number(a.cotizacion.total ?? 0), estado: a.cotizacion.status }
        : null,
    }));
  }

  async crearActividad(actor: ActorOperativo, companyId: number | null, cuerpo: unknown) {
    const company = requireCompanyId(companyId);
    const r = limpiarActividadOperativa((cuerpo ?? {}) as Record<string, unknown>);
    if ('error' in r) throw new BadRequestException(r.error);
    const d = r.datos;
    const responsableId = d.responsableId ?? actor.id;
    if (responsableId !== actor.id && !puedeGestionarActividades(actor)) {
      throw new ForbiddenException('Solo puedes darte actividades a ti. Para asignar a otra persona pide a tu jefe.');
    }
    const responsable = await this.prisma.user.findFirst({ where: { id: responsableId, companyMemberships: { some: { companyId: company } } }, select: { id: true } });
    if (!responsable) throw new BadRequestException('Esa persona no es de tu empresa.');
    if (d.clienteFinalId) await this.clienteVigente(company, d.clienteFinalId);
    if (d.cotizacionId) {
      const cot = await this.prisma.cotizacion.findFirst({ where: { id: d.cotizacionId, companyId: company, deletedAt: null }, select: { id: true } });
      if (!cot) throw new BadRequestException('Esa cotización no existe.');
    }
    if (!this.actividadesSvc) throw new BadRequestException('Actividades no está disponible.');
    const alta = {
      titulo: d.titulo,
      descripcion: d.descripcion ?? undefined,
      responsableId,
      creadoPorId: actor.id,
      activityType: 'INTERNAL',
      coreKind: d.tipo,
      assignmentCharge: 'ejecucion',
      ...(d.fecha ? { periodoInicio: d.fecha, periodoFin: d.fecha } : {}),
      ...(d.clienteFinalId ? { clienteFinalId: d.clienteFinalId } : {}),
      ...(d.cotizacionId ? { cotizacionId: d.cotizacionId } : {}),
    };
    const creada = await this.actividadesSvc.create(alta as never, company);
    return { id: creada.id, folio: creada.anNumber };
  }

  async clientes(actor: ActorOperativo, companyId: number | null, q: { buscar?: unknown; archivados?: unknown }) {
    const company = requireCompanyId(companyId);
    const buscar = typeof q.buscar === 'string' ? q.buscar.trim().slice(0, 80) : '';
    const archivados = q.archivados === '1' || q.archivados === 'true';
    const ventas = { deletedAt: null, estatus: { notIn: VENTAS_CANCELADAS }, ...soloSuyas(actor) };
    const cotizaciones = { deletedAt: null, AND: [whereCotizacionesVisibles(actor)] };
    const filas = await this.prisma.clienteFinal.findMany({
      where: { companyId: company, archivadoAt: archivados ? { not: null } : null },
      orderBy: { nombre: 'asc' },
      take: TOPE_CLIENTES,
      select: {
        id: true,
        nombre: true,
        contacto: true,
        telefono: true,
        correo: true,
        rfc: true,
        archivadoAt: true,
        updatedAt: true,
        actividades: { where: ventas, orderBy: [{ fechaAsignacion: 'desc' }, { id: 'desc' }], take: 1, select: { estatus: true, fechaFinalizacion: true, fechaAsignacion: true } },
        cotizaciones: { where: cotizaciones, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { status: true, sentAt: true, createdAt: true } },
        _count: { select: { actividades: { where: ventas }, cotizaciones: { where: cotizaciones } } },
      },
    });
    return filas
      .filter((c) => coincideCliente(c, buscar))
      .map(({ _count, actividades, cotizaciones: cots, ...c }) => ({
        ...c,
        ventas: _count.actividades,
        cotizaciones: _count.cotizaciones,
        ultimo: ultimoMovimiento(actividades[0], cots[0]),
      }));
  }

  /** Antes de dar de alta: los que ya existen y se parecen, también los archivados. */
  async clientesParecidos(companyId: number | null, q: { nombre?: unknown; rfc?: unknown }) {
    const company = requireCompanyId(companyId);
    const nombre = typeof q.nombre === 'string' ? q.nombre.trim().slice(0, 200) : '';
    if (nombre.length < 2) return [];
    return finalesParecidos({ nombre, rfc: typeof q.rfc === 'string' ? q.rfc : null }, await this.padron(company));
  }

  async cliente(actor: ActorOperativo, companyId: number | null, id: number) {
    const company = requireCompanyId(companyId);
    const c = await this.prisma.clienteFinal.findFirst({
      where: { id, companyId: company },
      include: {
        actividades: {
          where: { deletedAt: null, ...soloSuyas(actor) },
          orderBy: [{ fechaAsignacion: 'desc' }, { id: 'desc' }],
          take: 50,
          select: { id: true, anNumber: true, titulo: true, estatus: true, fechaAsignacion: true, fechaEntregaEsperada: true, fechaFinalizacion: true, responsable: persona },
        },
        cotizaciones: {
          where: { deletedAt: null, AND: [whereCotizacionesVisibles(actor)] },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 50,
          select: { id: true, quoteNumber: true, projectName: true, status: true, total: true, issueDate: true, sentAt: true },
        },
        documentos: {
          where: { deletedAt: null },
          orderBy: { id: 'desc' },
          take: 50,
          select: { id: true, folio: true, titulo: true, tipo: true, estado: true, createdAt: true, emitidoAt: true },
        },
      },
    });
    if (!c) throw new NotFoundException('Ese cliente final no existe.');
    return {
      ...c,
      actividades: ventasEnOrden(c.actividades.map((a) => ({ ...a, abierta: estaAbierta(a.estatus), cuenta: !VENTAS_CANCELADAS.includes(a.estatus) }))),
      cotizaciones: c.cotizaciones.map((q) => ({ ...q, total: Number(q.total ?? 0) })),
    };
  }

  async crearCliente(actor: ActorOperativo, companyId: number | null, cuerpo: ClienteFinalEntrada) {
    const company = requireCompanyId(companyId);
    const r = limpiarClienteFinal(cuerpo ?? {});
    if ('error' in r) throw new BadRequestException(r.error);
    const nombre = r.datos.nombre!;
    const repetido = (await this.padron(company)).find((c) => mismoNombre(c.nombre, nombre));
    if (repetido) {
      throw new BadRequestException(
        repetido.archivadoAt ? `«${repetido.nombre}» ya existe y está archivado: reactívalo.` : `«${repetido.nombre}» ya existe: búscalo en la lista.`,
      );
    }
    return this.prisma.clienteFinal.create({
      data: { ...(r.datos as Required<typeof r.datos>), companyId: company, createdById: actor.id },
      select: { id: true, nombre: true },
    });
  }

  async editarCliente(companyId: number | null, id: number, cuerpo: ClienteFinalEntrada) {
    const company = requireCompanyId(companyId);
    await this.clienteDeLaEmpresa(company, id);
    const r = limpiarClienteFinal(cuerpo ?? {}, true);
    if ('error' in r) throw new BadRequestException(r.error);
    if (r.datos.nombre) {
      const nuevo = r.datos.nombre;
      const repetido = (await this.padron(company)).some((c) => c.id !== id && mismoNombre(c.nombre, nuevo));
      if (repetido) throw new BadRequestException(`Ya hay otro cliente que se llama «${r.datos.nombre}».`);
    }
    return this.prisma.clienteFinal.update({ where: { id }, data: r.datos, select: { id: true, nombre: true } });
  }

  async archivarCliente(companyId: number | null, id: number, archivar: boolean) {
    const company = requireCompanyId(companyId);
    await this.clienteDeLaEmpresa(company, id);
    return this.prisma.clienteFinal.update({
      where: { id },
      data: { archivadoAt: archivar ? new Date() : null },
      select: { id: true, archivadoAt: true },
    });
  }

  /** Vigentes y archivados, con lo justo para comparar nombres. */
  private padron(company: number) {
    return this.prisma.clienteFinal.findMany({
      where: { companyId: company },
      orderBy: { id: 'asc' },
      take: TOPE_CLIENTES * 2,
      select: { id: true, nombre: true, contacto: true, rfc: true, archivadoAt: true },
    });
  }

  private async clienteDeLaEmpresa(company: number, id: number) {
    const c = await this.prisma.clienteFinal.findFirst({ where: { id, companyId: company }, select: { id: true, archivadoAt: true } });
    if (!c) throw new NotFoundException('Ese cliente final no existe.');
    return c;
  }

  private async clienteVigente(company: number, id: number) {
    const c = await this.clienteDeLaEmpresa(company, id);
    if (c.archivadoAt) throw new BadRequestException('Ese cliente está archivado: reactívalo primero.');
    return c;
  }
}
