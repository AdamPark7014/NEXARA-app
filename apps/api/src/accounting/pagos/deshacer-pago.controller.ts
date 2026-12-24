import { Body, Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';
import { UrlAccessGuard } from '../../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { DeshacerPagoService } from './deshacer-pago.service.js';

export class DeshacerPagoDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  motivo?: string;
}

/** Quien puede registrar también puede deshacer: mismos permisos que las rutas que escriben. */
@Controller('accounting')
@UseGuards(UrlAccessGuard, RbacGuard)
export class DeshacerPagoController {
  constructor(private readonly deshacer: DeshacerPagoService) {}

  @Post('invoices/payments/:paymentId/deshacer')
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  pago(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Body() dto: DeshacerPagoDto,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.deshacer.pago(paymentId, dto?.motivo, user.id, companyId);
  }

  @Post('workspace/conciliacion/:movimientoId/deshacer')
  @RBAC({ permissions: [PERMISSIONS.BANKING_RECONCILE] })
  conciliacion(
    @Param('movimientoId', ParseIntPipe) movimientoId: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.deshacer.conciliacion(movimientoId, user.id, companyId);
  }
}
