/**
 * Toda cotización es una actividad (Adam, 18-12-2026: «generar una cotización siempre tiene que ser una actividad… se
 * lleva al cliente o se crea un cliente nuevo… la evidencia de esa actividad debe de ser hacer la cotización y
 * enviársela al cliente… si el cliente no aprueba la cotización, ese cliente se archiva»).
 *
 * - Una cotización que nace sin actividad crea la suya (comercial, a nombre de quien cotiza) y quedan ligadas.
 * - Cuando la cotización se manda a su proyecto o a su cliente final, su actividad se va con ella.
 * - La evidencia de esa actividad es la cotización enviada (`cotizaciones.service.sincronizarActividad` y el paso de
 *   hoja en `activity-evidence.service`); la foto de entrada y la de salida siguen como en toda actividad.
 * - Rechazada: el cliente final (y el prospecto que solo tenía esa cotización) se archiva.
 *
 * Aquí viven las reglas puras; el servicio de abajo las aplica.
 */
import { seccionesDelCliente } from '../activities/seccion-del-cliente.js';
import { BadRequestException, Controller, Get, Injectable, Logger, Optional, UseGuards } from '@nestjs/common';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service.js';

/** Lo que se le dice a quien quiere llenar la hoja de una actividad de cotización sin haberla enviado. */
export const MENSAJE_EVIDENCIA_COTIZACION =
  'La evidencia de esta actividad es la cotización: termínala y envíasela al cliente. Al enviarla, este paso queda hecho. Si se perdió, recházala con su motivo; si está duplicada, pide a tu jefe que cancele la actividad.';

export function tituloActividadDeCotizacion(c: { quoteNumber: string; clientCompany?: string | null; clientName?: string | null; projectName?: string | null }): string {
  const cliente = (c.clientCompany || c.clientName || '').trim();
  const que = (c.projectName || '').trim();
  const partes = ['Cotización', que || null, cliente ? `de ${cliente}` : null, `(${c.quoteNumber})`].filter(Boolean);
  return partes.join(' ').slice(0, 200);
}

/** ¿Es la actividad que crea «Nueva cotización» (web y apps la titulan «Cotización …»)? */
export function esActividadDeCotizacion(a: { titulo?: string | null; coreKind?: string | null }): boolean {
  return a.coreKind === 'comercial' && /^\s*cotizaci/i.test(a.titulo ?? '');
}

/** Estados de una actividad que ya se inició (foto de entrada tomada) o ya se terminó. */
const INICIADAS = ['En Proceso', 'Por Validar', 'Finalizada'];

/**
 * «Para hacer una cotización se debe de iniciar la actividad de la cotización» (Adam, 18-12-2026). null si se puede
 * cotizar; si no, lo que se le dice.
 */
export function motivoParaNoCotizar(
  a: { estatus?: string | null; titulo?: string | null; assignees?: Array<{ inicioRealAt?: Date | string | null }> } | null,
): string | null {
  if (!a) return 'Esa actividad no existe o no es de tu empresa.';
  if (String(a.estatus ?? '') === 'Cancelada') return 'Esa actividad está cancelada: no se puede cotizar desde ella.';
  // Iniciada: «En Proceso» o más, o alguien ya marcó su inicio real («Iniciar» deja una «Asignada» igual).
  if (INICIADAS.includes(String(a.estatus ?? '')) || (a.assignees ?? []).some((x) => !!x.inicioRealAt)) return null;
  return `Primero inicia la actividad «${(a.titulo ?? '').trim() || 'de la cotización'}» (foto de entrada) y luego haz la cotización.`;
}

/** Estados en que la cotización ya salió al cliente: la evidencia de su actividad está hecha. */
export function cotizacionYaEnviada(status: unknown): boolean {
  const s = String(status ?? '').toUpperCase();
  return s === 'SENT' || s === 'APPROVED';
}

/**
 * Lo que queda en el paso de hoja de la actividad, o null si la cotización sigue en curso.
 *
 * Una rechazada o vencida también lo cubre, con su motivo: ya no hay nada que enviar y sin esto la actividad se
 * quedaba atorada (Daniela, 28-12-2026). No la da por hecha: tras la foto de salida la revisa un superior.
 */
export function hojaDeCotizacion(
  c: { id: number; quoteNumber?: string | null; status: unknown; sentAt?: Date | null; rejectedReason?: string | null } | null,
): { tipo: 'cotizacion'; cotizacionId: number; folio: string | null; enviadaAt: Date | null; resultado?: string; motivo?: string } | null {
  if (!c) return null;
  const base = { tipo: 'cotizacion' as const, cotizacionId: c.id, folio: c.quoteNumber ?? null };
  if (cotizacionYaEnviada(c.status)) return { ...base, enviadaAt: c.sentAt ?? new Date() };
  const s = String(c.status ?? '').toUpperCase();
  if (s !== 'REJECTED' && s !== 'EXPIRED') return null;
  // Sin fecha de envío inventada: si nunca salió, quien revisa tiene que verlo.
  const motivo = s === 'REJECTED' ? (c.rejectedReason ?? '').trim() : '';
  return { ...base, enviadaAt: c.sentAt ?? null, resultado: s === 'REJECTED' ? 'rechazada' : 'vencida', ...(motivo ? { motivo } : {}) };
}

/**
 * A dónde se va la actividad cuando la cotización se manda: proyecto (con su cliente) o cliente final. Servicios usa
 * `servicio_clientes`, que no es el cliente de las actividades: ahí la actividad no se mueve (null).
 */
export function lugarDeLaActividad(
  c: { destino?: string | null; proyectoId?: number | null; clienteFinalId?: number | null },
  clienteDelProyecto: number | null,
): { projectId: number | null; clientId: number | null; clienteFinalId: number | null } | null {
  const destino = String(c.destino ?? '').toUpperCase();
  if (destino === 'PROYECTO' && c.proyectoId) return { projectId: c.proyectoId, clientId: clienteDelProyecto, clienteFinalId: null };
  if (destino === 'OPERATIVO' && c.clienteFinalId) return { projectId: null, clientId: null, clienteFinalId: c.clienteFinalId };
  return null;
}

/**
 * ¿Se archiva el cliente al rechazar? Solo si esta era su única cotización viva y no tiene trabajo en curso: un
 * cliente con otro proyecto, otra cotización o actividades abiertas sigue siendo cliente.
 */
export function seArchivaAlRechazar(c: { otrasCotizacionesVivas: number; proyectosVivos: number; actividadesAbiertas: number }): boolean {
  return c.otrasCotizacionesVivas === 0 && c.proyectosVivos === 0 && c.actividadesAbiertas === 0;
}

const CERRADAS = ['Finalizada', 'Cancelada'];
const VIVAS = ['DRAFT', 'SENT', 'APPROVED'] as const;

type ActividadesLike = { create: (dto: any, companyId?: number | null, opciones?: any) => Promise<{ id: number }> };

@Injectable()
export class ActividadDeCotizacionService {
  private readonly log = new Logger('ActividadDeCotizacion');

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}

  /** El alta de actividades vive en su módulo; se toma de la app para no hacer un ciclo de módulos. */
  private async actividades(): Promise<ActividadesLike | null> {
    if (!this.moduleRef) return null;
    try {
      const { ActivitiesService } = await import('../activities/activities.service.js');
      return this.moduleRef.get(ActivitiesService, { strict: false }) as unknown as ActividadesLike;
    } catch {
      return null;
    }
  }

  /** Antes de crear la cotización desde una actividad: la actividad tiene que estar iniciada. */
  async exigirIniciada(activityId: number, companyId: number): Promise<void> {
    const a = await this.prisma.activity.findFirst({
      where: { id: activityId, companyId, deletedAt: null },
      select: { estatus: true, titulo: true, assignees: { select: { inicioRealAt: true } } },
    });
    const motivo = motivoParaNoCotizar(a);
    if (motivo) throw new BadRequestException(motivo);
  }

  /**
   * Para la pantalla «Nueva cotización»: mis actividades de cotización sin cotización todavía (las iniciadas primero),
   * de donde se elige desde cuál cotizar.
   */
  async paraCotizar(userId: number, companyId: number) {
    const filas = await this.prisma.activity.findMany({
      where: {
        companyId,
        deletedAt: null,
        cotizacionId: null,
        coreKind: 'comercial',
        estatus: { notIn: ['Finalizada', 'Cancelada', 'Por Validar'] },
        OR: [{ responsableId: userId }, { assignees: { some: { userId } } }],
      },
      select: { id: true, anNumber: true, titulo: true, estatus: true, fechaInicio: true, assignees: { select: { inicioRealAt: true } } },
      orderBy: { id: 'desc' },
      take: 50,
    });
    return filas
      .map(({ assignees, ...a }) => ({ ...a, iniciada: motivoParaNoCotizar({ ...a, assignees }) === null }))
      .sort((x, y) => Number(y.iniciada) - Number(x.iniciada));
  }

  /** Cotización sin actividad: se crea la suya, a nombre de quien cotiza, y se ligan. Devuelve su id o null. */
  async crearParaCotizacion(
    c: {
      id: number;
      quoteNumber: string;
      clientCompany?: string | null;
      clientName?: string | null;
      projectName?: string | null;
      scope?: string | null;
      salesClientId?: number | null;
      companyId: number;
    },
    userId: number,
  ): Promise<number | null> {
    try {
      const yaTiene = await this.prisma.activity.count({ where: { cotizacionId: c.id, deletedAt: null } });
      if (yaTiene > 0) return null;
      const servicio = await this.actividades();
      if (!servicio) return null;
      const actividad = await servicio.create(
        {
          titulo: tituloActividadDeCotizacion(c),
          descripcion: (c.scope || '').trim().slice(0, 2000) || 'Hacer la cotización y enviársela al cliente.',
          indicaciones: 'Evidencia: la cotización enviada al cliente. Foto de entrada y de salida como siempre.',
          coreKind: 'comercial',
          activityType: 'INTERNAL',
          responsableId: userId,
          creadoPorId: userId,
          // Sin hora de inicio: nadie la citó, y con la de este momento el semáforo la marcaba «Atrasada» al minuto.
          // La entrega la calcula el alta desde ahora.
        },
        c.companyId,
        { sinAviso: true },
      );
      await this.prisma.activity.update({ where: { id: actividad.id }, data: { cotizacionId: c.id } });
      await this.ubicar(c.id);
      return actividad.id;
    } catch (error) {
      this.log.warn(`La cotización ${c.id} quedó sin actividad: ${(error as Error)?.message ?? error}`);
      return null;
    }
  }

  /**
   * Pone la actividad de la cotización en su parte: lo que diga la cotización (proyecto o cliente final) y, si no dice
   * nada, la del cliente ya existente. Una actividad que ya vive en un proyecto o cliente no se mueve por el cliente.
   */
  async ubicar(cotizacionId: number): Promise<void> {
    if ((await this.moverConSuCotizacion(cotizacionId)) > 0) return;
    const c = await this.prisma.cotizacion.findUnique({ where: { id: cotizacionId }, select: { salesClientId: true, companyId: true } });
    if (!c?.salesClientId) return;
    const lugar = await this.lugarDelCliente(c.salesClientId, c.companyId);
    if (!lugar.clientId && !lugar.clienteFinalId) return;
    await this.prisma.activity.updateMany({
      where: { cotizacionId, companyId: c.companyId, deletedAt: null, estatus: { notIn: CERRADAS }, projectId: null, clientId: null, clienteFinalId: null },
      data: lugar,
    });
  }

  /**
   * El cliente ya existe: la actividad va directo a su parte. Todo cliente del padrón tiene su cliente de operación, así
   * que tenerlo no lo hace de Servicios (22-12-2026: por eso salían como «Cliente de servicio»): va ahí si está en
   * Servicios, o con su proyecto si tiene uno abierto; si no, con su cliente final, y si no tiene, se queda donde nació.
   */
  private async lugarDelCliente(salesClientId: number | null, companyId: number): Promise<{ clientId?: number; clienteFinalId?: number; projectId?: number }> {
    if (!salesClientId) return {};
    const cliente = await this.prisma.salesClient.findFirst({ where: { id: salesClientId, companyId }, select: { serviceClientId: true } });
    const secciones = cliente?.serviceClientId ? await seccionesDelCliente(this.prisma, cliente.serviceClientId, companyId) : null;
    if (secciones?.servicios) return { clientId: secciones.id };
    if (secciones?.proyectosVigentes.length === 1) return { clientId: secciones.id, projectId: secciones.proyectosVigentes[0] };
    const final = await this.prisma.clienteFinal.findFirst({
      where: { companyId, origenSalesClientId: salesClientId, archivadoAt: null },
      select: { id: true },
    });
    if (final) return { clienteFinalId: final.id };
    return secciones?.proyectos ? { clientId: secciones.id } : {};
  }

  /** La cotización se mandó a su proyecto o cliente final: sus actividades abiertas se van con ella. */
  async moverConSuCotizacion(cotizacionId: number): Promise<number> {
    const c = await this.prisma.cotizacion.findUnique({
      where: { id: cotizacionId },
      select: { destino: true, proyectoId: true, clienteFinalId: true, companyId: true },
    });
    if (!c) return 0;
    const proyecto = c.proyectoId
      ? await this.prisma.operationalProject.findFirst({ where: { id: c.proyectoId, companyId: c.companyId }, select: { clientId: true } })
      : null;
    const lugar = lugarDeLaActividad(c, proyecto?.clientId ?? null);
    if (!lugar) return 0;
    const r = await this.prisma.activity.updateMany({
      where: { cotizacionId, companyId: c.companyId, deletedAt: null, estatus: { notIn: CERRADAS } },
      data: lugar,
    });
    return r.count;
  }

  /**
   * Rechazada: su cliente final se archiva, y el prospecto (cliente comercial que solo existía por cotizaciones) se
   * marca Inactivo, siempre que no tengan otra cotización viva, proyecto ni actividades abiertas fuera de esta.
   */
  async archivarClienteSiRechazo(cotizacionId: number): Promise<{ clienteFinal: boolean; prospecto: boolean }> {
    const r = { clienteFinal: false, prospecto: false };
    const c = await this.prisma.cotizacion.findUnique({
      where: { id: cotizacionId },
      select: { companyId: true, clienteFinalId: true, salesClientId: true },
    });
    if (!c) return r;

    if (c.clienteFinalId) {
      const [otras, abiertas] = await Promise.all([
        this.prisma.cotizacion.count({ where: { clienteFinalId: c.clienteFinalId, id: { not: cotizacionId }, deletedAt: null, status: { in: [...VIVAS] } } }),
        this.prisma.activity.count({
          where: { clienteFinalId: c.clienteFinalId, deletedAt: null, estatus: { notIn: CERRADAS }, NOT: { cotizacionId } },
        }),
      ]);
      if (seArchivaAlRechazar({ otrasCotizacionesVivas: otras, proyectosVivos: 0, actividadesAbiertas: abiertas })) {
        const u = await this.prisma.clienteFinal.updateMany({
          where: { id: c.clienteFinalId, companyId: c.companyId, archivadoAt: null },
          data: { archivadoAt: new Date() },
        });
        r.clienteFinal = u.count > 0;
      }
    }

    if (c.salesClientId) {
      const cliente = await this.prisma.salesClient.findFirst({
        where: { id: c.salesClientId, companyId: c.companyId },
        select: { tipo: true, serviceClientId: true, status: true, sectors: { select: { sector: true } } },
      });
      const soloComercial =
        cliente &&
        !cliente.serviceClientId &&
        String(cliente.tipo) === 'COMERCIAL' &&
        cliente.sectors.every((s) => String(s.sector) === 'COMERCIAL');
      if (soloComercial && cliente!.status !== 'Inactivo') {
        const [otras, proyectos] = await Promise.all([
          this.prisma.cotizacion.count({ where: { salesClientId: c.salesClientId, id: { not: cotizacionId }, deletedAt: null, status: { in: [...VIVAS] } } }),
          this.prisma.cotizacion.count({
            where: { salesClientId: c.salesClientId, deletedAt: null, OR: [{ proyectoId: { not: null } }, { proyectos: { some: { deletedAt: null } } }] },
          }),
        ]);
        if (seArchivaAlRechazar({ otrasCotizacionesVivas: otras, proyectosVivos: proyectos, actividadesAbiertas: 0 })) {
          await this.prisma.salesClient.update({ where: { id: c.salesClientId }, data: { status: 'Inactivo' } });
          r.prospecto = true;
        }
      }
    }
    return r;
  }
}

/** `GET /cotizaciones/para-cotizar`: mis actividades de cotización, para empezar una cotización desde ellas. */
@Controller('cotizaciones')
@UseGuards(UrlAccessGuard)
export class ActividadDeCotizacionController {
  constructor(private readonly service: ActividadDeCotizacionService) {}

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('para-cotizar')
  paraCotizar(@CurrentUser() user: { id: number }, @CurrentCompanyId() companyId: number | null) {
    return this.service.paraCotizar(user.id, requireCompanyId(companyId));
  }
}
