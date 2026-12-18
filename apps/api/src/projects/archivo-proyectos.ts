/**
 * Archivo de proyectos (Adam, 18-12-2026: «todo lo que pase de su fecha quede archivado… los proyectos… se pueden
 * reactivar… que quede un archivo y que los puedas ver»).
 *
 * Vencido = pasó su fecha de fin planeada sin haber arrancado o estando en pausa («Planeado» o «En pausa»). Un proyecto
 * en curso y atrasado NO se archiva: es trabajo vivo y su retraso lo marca el semáforo. Archivar no borra nada: sale de
 * `GET proyectos` y se ve con `GET proyectos?archivo=1`. Reactivar pide la nueva fecha de fin si la vieja ya pasó, para
 * que la tarea diaria no lo vuelva a archivar.
 */
import { BadRequestException, Body, Controller, Injectable, Logger, NotFoundException, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { IsDateString, IsOptional } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { ProyectoVisibleGuard } from '../common/visibilidad/proyecto-visible.guard.js';

export const ESTADOS_QUE_VENCEN = ['PLANNED', 'ON_HOLD'] as const;

const inicioDelDia = (hoy: Date) => new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()));

/** ¿Va al archivo? Solo «Planeado» o «En pausa» con la fecha de fin ya pasada. */
export function proyectoVencido(
  p: { status?: string | null; endDate?: Date | string | null; archivadoAt?: Date | string | null; deletedAt?: Date | string | null },
  hoy: Date = new Date(),
): boolean {
  if (p.archivadoAt || p.deletedAt || !p.endDate) return false;
  if (!(ESTADOS_QUE_VENCEN as readonly string[]).includes(String(p.status ?? ''))) return false;
  return new Date(p.endDate).getTime() < inicioDelDia(hoy).getTime();
}

/**
 * Lo que se guarda al reactivar. Con la fecha de fin vencida exige la nueva (si no, mañana se archivaría otra vez);
 * devuelve el motivo del rechazo como texto para que la API lo diga tal cual.
 */
export function datosDeReactivacionProyecto(
  p: { endDate?: Date | string | null },
  fin: string | null | undefined,
  hoy: Date = new Date(),
): { data: Record<string, unknown> } | { error: string } {
  const nuevo = fin ? new Date(`${fin.slice(0, 10)}T12:00:00.000Z`) : null;
  if (nuevo && Number.isNaN(nuevo.getTime())) return { error: 'La nueva fecha de fin no es válida.' };
  if (nuevo && nuevo.getTime() < inicioDelDia(hoy).getTime()) return { error: 'La nueva fecha de fin ya pasó: elige una de hoy en adelante.' };
  const vencida = !p.endDate || new Date(p.endDate).getTime() < inicioDelDia(hoy).getTime();
  if (vencida && !nuevo && p.endDate) return { error: 'Su fecha de fin ya pasó: pon la nueva para reactivarlo.' };
  return { data: { archivadoAt: null, archivadoMotivo: null, ...(nuevo ? { endDate: nuevo } : {}) } };
}

export class ReactivarProyectoDto {
  /** Nueva fecha de fin planeada (AAAA-MM-DD). Obligatoria si la que tenía ya pasó. */
  @IsOptional()
  @IsDateString()
  fin?: string;
}

@Injectable()
export class ArchivoProyectosService {
  private readonly logger = new Logger(ArchivoProyectosService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('20 6 * * *', { name: 'proyectos-al-archivo', timeZone: WORKDAY_TIMEZONE })
  async cronArchivar() {
    await runScheduledJob('proyectos-al-archivo', this.logger, () => this.archivarVencidos());
  }

  async archivarVencidos(hoy: Date = new Date()): Promise<number> {
    const r = await this.prisma.operationalProject.updateMany({
      where: {
        archivadoAt: null,
        deletedAt: null,
        status: { in: [...ESTADOS_QUE_VENCEN] },
        endDate: { not: null, lt: inicioDelDia(hoy) },
      },
      data: { archivadoAt: hoy, archivadoMotivo: 'VENCIDO' },
    });
    if (r.count) this.logger.log(`Proyectos al archivo: ${r.count}`);
    return r.count;
  }

  async reactivar(id: number, companyId: number | null, fin?: string | null, hoy: Date = new Date()) {
    const tenantId = requireCompanyId(companyId);
    const p = await this.prisma.operationalProject.findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
      select: { id: true, title: true, endDate: true, archivadoAt: true },
    });
    if (!p) throw new NotFoundException('Ese proyecto no existe o no es de tu empresa.');
    if (!p.archivadoAt) throw new BadRequestException('Ese proyecto no está en el archivo.');
    const r = datosDeReactivacionProyecto(p, fin, hoy);
    if ('error' in r) throw new BadRequestException(r.error);
    const hecho = await this.prisma.operationalProject.update({ where: { id }, data: r.data, select: { id: true, title: true, endDate: true, status: true } });
    return { ...hecho, reactivado: true };
  }
}

@Controller('proyectos')
@UseGuards(RbacGuard, ProyectoVisibleGuard)
export class ArchivoProyectosController {
  constructor(private readonly archivo: ArchivoProyectosService) {}

  @Post(':id/reactivar')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  reactivar(@Param('id', ParseIntPipe) id: number, @Body() dto: ReactivarProyectoDto, @CurrentCompanyId() companyId: number | null) {
    return this.archivo.reactivar(id, companyId, dto?.fin);
  }
}
