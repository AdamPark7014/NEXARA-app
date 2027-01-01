import { BadRequestException, Body, Controller, HttpCode, Injectable, NotFoundException, Optional, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { whereCotizacionesVisibles, type Actor } from '../common/visibilidad/visibilidad.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { limpiarDestino, type DestinoEntrada } from './destino-cotizacion.js';
import { areaValida, yaEsDeUnProyecto } from './seccion-cotizacion.js';
import { ActividadDeCotizacionService } from './actividad-de-cotizacion.js';

@Injectable()
export class DestinoCotizacionService {
  constructor(
    private readonly prisma: PrismaService,
    /** Su actividad se va con ella (Adam, 18-12-2026). Sin él, como antes. */
    @Optional() private readonly actividad?: ActividadDeCotizacionService,
  ) {}

  /** Manda la cotización a su proyecto, cliente de servicio o cliente final; con `destino: null` la regresa. */
  async mandar(actor: Actor & { id: number }, companyId: number | null, id: number, cuerpo: DestinoEntrada & { suCliente?: unknown }) {
    const company = requireCompanyId(companyId);
    const suCliente = cuerpo?.suCliente === true && String(cuerpo.destino ?? '').toUpperCase() === 'OPERATIVO' && !cuerpo.clienteFinalId;
    let r = limpiarDestino(cuerpo ?? {});
    if ('error' in r && !suCliente) throw new BadRequestException(r.error);
    const cot = await this.prisma.cotizacion.findFirst({
      where: { id, companyId: company, deletedAt: null, AND: [whereCotizacionesVisibles(actor)] },
      select: { id: true, salesClientId: true, clientCompany: true, clientName: true, clientPhone: true, clientEmail: true },
    });
    if (!cot) throw new NotFoundException('Cotización no encontrada');
    if (suCliente) r = limpiarDestino({ destino: 'OPERATIVO', clienteFinalId: await this.suClienteFinal(company, cot, actor.id) });
    if ('error' in r) throw new BadRequestException(r.error);
    const d = r.datos;
    let a: string | null = null;
    if (d.proyectoId) {
      const p = await this.prisma.operationalProject.findFirst({ where: { id: d.proyectoId, companyId: company, deletedAt: null }, select: { title: true } });
      if (!p) throw new BadRequestException('Ese proyecto no existe.');
      a = p.title;
    } else if (d.clienteFinalId) {
      const c = await this.prisma.clienteFinal.findFirst({ where: { id: d.clienteFinalId, companyId: company }, select: { nombre: true, archivadoAt: true } });
      if (!c) throw new BadRequestException('Ese cliente final no existe.');
      if (c.archivadoAt) throw new BadRequestException('Ese cliente está archivado: reactívalo primero.');
      a = c.nombre;
    } else if (d.servicioClienteId) {
      try {
        const filas = await this.prisma.$queryRaw<Array<{ nombre: string }>>`
          SELECT "nombre" FROM "servicio_clientes" WHERE "id" = ${d.servicioClienteId} AND "companyId" = ${company} LIMIT 1`;
        if (!filas.length) throw new BadRequestException('Ese cliente de servicio no existe.');
        a = filas[0]!.nombre;
      } catch (e) {
        if (e instanceof BadRequestException) throw e;
        throw new BadRequestException('Servicios todavía no está listo para recibir cotizaciones.');
      }
    }
    await this.prisma.cotizacion.update({
      where: { id },
      // Lo que se elige aquí manda: el área que traía por su autor ya no cuenta.
      data: { ...d, ...(d.destino ? { area: null } : {}), destinoAt: d.destino ? new Date() : null, destinoPorId: d.destino ? actor.id : null },
    });
    if (d.destino) await this.actividad?.moverConSuCotizacion(id).catch(() => 0);
    return { id, destino: d.destino, a, clienteFinalId: d.clienteFinalId };
  }

  /** El cliente final de la propia cotización: el que ya salió de su cliente o se llama igual; si no hay, se da de alta. */
  private async suClienteFinal(
    companyId: number,
    cot: { salesClientId: number | null; clientCompany: string | null; clientName: string | null; clientPhone: string | null; clientEmail: string | null },
    actorId: number,
  ): Promise<number | null> {
    const empresa = cot.clientCompany?.trim() || null;
    const persona = cot.clientName?.trim() || null;
    const nombre = (empresa ?? persona)?.slice(0, 200);
    if (!nombre) return null;
    const ya = await this.prisma.clienteFinal.findFirst({
      where: { companyId, OR: [...(cot.salesClientId ? [{ origenSalesClientId: cot.salesClientId }] : []), { nombre: { equals: nombre, mode: 'insensitive' as const } }] },
      orderBy: [{ archivadoAt: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }],
      select: { id: true, archivadoAt: true },
    });
    if (ya?.archivadoAt) await this.prisma.clienteFinal.update({ where: { id: ya.id }, data: { archivadoAt: null } });
    if (ya) return ya.id;
    const nuevo = await this.prisma.clienteFinal.create({
      data: {
        companyId,
        nombre,
        contacto: empresa && persona && persona !== empresa ? persona.slice(0, 160) : null,
        telefono: cot.clientPhone?.trim().slice(0, 40) || null,
        correo: cot.clientEmail?.trim().slice(0, 200) || null,
        origenSalesClientId: cot.salesClientId,
        createdById: actorId,
      },
      select: { id: true },
    });
    return nuevo.id;
  }

  /** Cambia de qué área es, sin mandarla a ningún lado. `null` la deja donde diga su destino. */
  async cambiarArea(actor: Actor & { id: number }, companyId: number | null, id: number, cuerpo: { area?: unknown }) {
    const company = requireCompanyId(companyId);
    const pedida = cuerpo?.area ?? null;
    const area = areaValida(pedida);
    if (pedida !== null && !area) throw new BadRequestException('Elige si es de Proyectos, Servicios o Comercial.');
    const cot = await this.prisma.cotizacion.findFirst({
      where: { id, companyId: company, deletedAt: null, AND: [whereCotizacionesVisibles(actor)] },
      select: { proyectoId: true, proyectos: { where: { deletedAt: null, status: { not: 'CANCELLED' } }, select: { id: true }, take: 1 } },
    });
    if (!cot) throw new NotFoundException('Cotización no encontrada');
    if (area !== 'PROYECTO' && yaEsDeUnProyecto(cot)) throw new BadRequestException('Ya está en un proyecto. Para cambiarla, mándala a otro lado.');
    await this.prisma.cotizacion.update({ where: { id }, data: { area } });
    return { id, area };
  }
}

/** `POST /cotizaciones/:id/destino`. Controlador propio para no crecer el de la cotización. */
@Controller('cotizaciones')
@UseGuards(UrlAccessGuard)
export class DestinoCotizacionController {
  constructor(private readonly service: DestinoCotizacionService) {}

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/destino')
  @HttpCode(200)
  mandar(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: DestinoEntrada & { suCliente?: unknown }) {
    return this.service.mandar(user, companyId, id, cuerpo);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/area')
  @HttpCode(200)
  cambiarArea(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: { area?: unknown }) {
    return this.service.cambiarArea(user, companyId, id, cuerpo);
  }
}
