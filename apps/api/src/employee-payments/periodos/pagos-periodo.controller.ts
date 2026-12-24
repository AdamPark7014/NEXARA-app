import type { Response } from 'express';
import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';

import { PERMISSIONS } from '../../common/permissions.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { FileInterceptor } from '../../common/files/interceptores-subida.js';
import type { ArchivoComprobante } from '../nomina-pago.service.js';
import { PagosPeriodoService } from './pagos-periodo.service.js';

type CuerpoPago = {
  userId: number | string;
  desde: string;
  hasta: string;
  forma: string;
  fecha?: string;
  total: number | string;
  /** Fechas separadas por coma: los descuentos sugeridos que sí se aplican. */
  descontar?: string;
  ajusteMonto?: number | string;
  ajusteMotivo?: string;
};

/** Pagar de cuándo a cuándo (`/api/employee-payments/periodos`). Todo aquí es de dirección; el servicio lo vuelve a exigir. */
@Controller('employee-payments/periodos')
@UseGuards(AuthGuard('jwt'), RbacGuard)
@RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE] })
export class PagosPeriodoController {
  constructor(private readonly periodos: PagosPeriodoService) {}

  private viewer(user: any) {
    return {
      id: Number(user?.id),
      roleKey: user?.roleKey ?? null,
      email: user?.email ?? null,
      isSuperAdmin: Boolean(user?.isSuperAdmin),
      permissions: Array.isArray(user?.permissions) ? (user.permissions as string[]) : [],
    };
  }

  private actor(user: any) {
    return { id: Number(user?.id) || 0, nombre: user?.nombre ?? null };
  }

  @Get()
  equipo(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Query('desde') desde: string, @Query('hasta') hasta: string) {
    return this.periodos.equipo(this.viewer(user), companyId, desde, hasta);
  }

  @Get('persona')
  persona(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('userId') userId: string,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
  ) {
    return this.periodos.persona(this.viewer(user), companyId, { userId: Number(userId), desde, hasta });
  }

  /** JSON o multipart con `comprobante` (obligatorio si no fue en efectivo). */
  @Post()
  @UseInterceptors(FileInterceptor('comprobante', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  pagar(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Body() b: CuerpoPago, @UploadedFile() archivo?: ArchivoComprobante) {
    if (!b?.userId) throw new BadRequestException('Elige a la persona');
    const conAjuste = b.ajusteMonto != null && String(b.ajusteMonto).trim() !== '';
    return this.periodos.pagar(
      this.viewer(user),
      this.actor(user),
      companyId,
      {
        userId: Number(b.userId),
        desde: b.desde,
        hasta: b.hasta,
        forma: b.forma,
        fecha: b.fecha,
        total: Number(b.total),
        descontar: String(b.descontar ?? '').split(',').map((x) => x.trim()).filter(Boolean),
        ajuste: conAjuste ? { monto: Number(b.ajusteMonto), motivo: String(b.ajusteMotivo ?? '') } : null,
      },
      archivo ?? null,
    );
  }

  @Post(':id/recibo')
  recibo(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.periodos.emitirRecibo(this.viewer(user), this.actor(user), companyId, id);
  }

  @Post(':id/anular')
  anular(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: { motivo?: string }) {
    return this.periodos.anular(this.viewer(user), this.actor(user), companyId, id, String(b?.motivo ?? ''));
  }

  @Get(':id/comprobante')
  async comprobante(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const a = await this.periodos.comprobante(this.viewer(user), companyId, id);
    res.header('Content-Type', a.mime);
    res.header('Content-Disposition', `inline; filename="${a.nombre}"`);
    res.header('Cache-Control', 'private, no-store');
    res.header('X-Content-Type-Options', 'nosniff');
    a.flujo.on('error', () => res.destroy());
    a.flujo.pipe(res);
  }
}
