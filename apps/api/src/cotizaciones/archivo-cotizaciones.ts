/**
 * Archivo de cotizaciones (Adam, 18-12-2026: «todo lo que pase de su fecha quede archivado… las cotizaciones que
 * pasaron de su fecha de expiración quedan en el archivo de cotizaciones… se pueden reactivar… que quede un archivo y
 * que los puedas ver»).
 *
 * Archivar no borra nada: la cotización sale de la lista de trabajo (`GET cotizaciones/core`) y se ve en
 * `GET cotizaciones/archivo`. Reactivar la regresa como borrador con vigencia nueva, para que la tarea diaria no la
 * vuelva a archivar al día siguiente. Lo enviado y vencido lo marca antes `marcarVencidas` (06:00); esto corre después.
 */
import { BadRequestException, Controller, Get, Injectable, Logger, NotFoundException, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { companyWhere } from '../common/tenant/tenant-scope.js';
import { whereCotizacionesVisibles, type Actor } from '../common/visibilidad/visibilidad.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { condicionesPorOmision } from './personalizacion.js';
import { CotizacionesService } from './cotizaciones.service.js';

export type MotivoArchivoCotizacion = 'VENCIDA' | 'BORRADOR_VIEJO' | 'MANUAL';

const DIA_MS = 24 * 60 * 60 * 1000;

/** Inicio del día (UTC) de `hoy`: la vigencia «hasta el 18» vale todo el 18. */
const inicioDelDia = (hoy: Date) => new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()));

/**
 * Por qué va al archivo, o null si sigue en la lista. Vencida = marcada `EXPIRED` o borrador cuya vigencia ya pasó.
 * Aprobadas y rechazadas no: tienen su propio lugar (ganadas/perdidas).
 */
export function motivoDeArchivo(
  c: { status?: string | null; validUntil?: Date | string | null; archivadaAt?: Date | string | null },
  hoy: Date = new Date(),
): MotivoArchivoCotizacion | null {
  if (c.archivadaAt) return null;
  const estado = String(c.status ?? '').toUpperCase();
  if (estado === 'EXPIRED') return 'VENCIDA';
  if (estado === 'DRAFT' && c.validUntil && new Date(c.validUntil).getTime() < inicioDelDia(hoy).getTime()) return 'VENCIDA';
  return null;
}

/** Lo que se guarda al reactivar: fuera del archivo, vencida → borrador, y vigencia nueva si ya pasó. */
export function datosDeReactivacion(
  c: { status?: string | null; validUntil?: Date | string | null; segmento?: string | null },
  hoy: Date = new Date(),
): Record<string, unknown> {
  const vencida = String(c.status ?? '').toUpperCase() === 'EXPIRED';
  const pasada = !c.validUntil || new Date(c.validUntil).getTime() < inicioDelDia(hoy).getTime();
  const dias = condicionesPorOmision(c.segmento).vigenciaDias || 15;
  return {
    archivadaAt: null,
    archivadaMotivo: null,
    ...(vencida ? { status: 'DRAFT', expiredAt: null } : {}),
    ...(vencida || pasada ? { validUntil: new Date(inicioDelDia(hoy).getTime() + dias * DIA_MS) } : {}),
  };
}

@Injectable()
export class ArchivoCotizacionesService {
  private readonly logger = new Logger(ArchivoCotizacionesService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('15 6 * * *', { name: 'cotizaciones-al-archivo', timeZone: WORKDAY_TIMEZONE })
  async cronArchivar() {
    await runScheduledJob('cotizaciones-al-archivo', this.logger, () => this.archivarVencidas());
  }

  /** Pasa al archivo las vencidas (enviadas que vencieron y borradores con la vigencia pasada). */
  async archivarVencidas(hoy: Date = new Date()): Promise<number> {
    const r = await this.prisma.cotizacion.updateMany({
      where: {
        archivadaAt: null,
        deletedAt: null,
        OR: [{ status: 'EXPIRED' }, { status: 'DRAFT', validUntil: { not: null, lt: inicioDelDia(hoy) } }],
      },
      data: { archivadaAt: hoy, archivadaMotivo: 'VENCIDA' },
    });
    if (r.count) this.logger.log(`Cotizaciones al archivo: ${r.count}`);
    return r.count;
  }

  /** La regresa a la lista de trabajo. Solo quien la ve en el archivo. */
  async reactivar(id: number, companyId: number | null, actor?: Actor, hoy: Date = new Date()) {
    const c = await this.prisma.cotizacion.findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId), ...(actor ? { AND: [whereCotizacionesVisibles(actor)] } : {}) },
      select: { id: true, quoteNumber: true, status: true, validUntil: true, segmento: true, archivadaAt: true },
    });
    if (!c) throw new NotFoundException('Esa cotización no existe o no la puedes ver.');
    if (!c.archivadaAt) throw new BadRequestException('Esa cotización no está en el archivo.');
    const data = datosDeReactivacion(c, hoy);
    await this.prisma.cotizacion.update({ where: { id }, data });
    return { id, quoteNumber: c.quoteNumber, reactivada: true, status: data.status ?? c.status, validUntil: data.validUntil ?? c.validUntil };
  }
}

@Controller('cotizaciones')
@UseGuards(UrlAccessGuard, RbacGuard)
export class ArchivoCotizacionesController {
  constructor(
    private readonly archivo: ArchivoCotizacionesService,
    private readonly cotizaciones: CotizacionesService,
  ) {}

  /** El archivo: la misma fila que la lista de trabajo. Va antes de `:id`. */
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('archivo')
  lista(@CurrentUser() user: any, @Query() query: PaginationQueryDto, @CurrentCompanyId() companyId: number | null) {
    return this.cotizaciones.listaCore(query, companyId, user, 'archivo');
  }

  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/reactivar')
  reactivar(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.archivo.reactivar(id, companyId, user);
  }
}
