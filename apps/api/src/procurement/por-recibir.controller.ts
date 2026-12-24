import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { ProcurementService } from './procurement.service.js';

/**
 * «Por recibir» en Almacén: quien mueve existencias registra lo que llegó de una orden ya aprobada. Es la misma
 * recepción de Compras, pero sin precios: Iván maneja el almacén y Compras le contestaba 403.
 */
@Controller('stock/por-recibir')
@UseGuards(RbacGuard)
export class PorRecibirController {
  constructor(private readonly svc: ProcurementService) {}

  @Get()
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  async listar(@CurrentCompanyId() companyId: number | null, @Req() req: { rbac?: { scope?: string } }) {
    // Quien solo consulta el almacén (el supervisor general) no recibe: con el botón a la vista, contestaba 403.
    if (req.rbac?.scope === 'read') return { puedeRecibir: false, ordenes: [], almacenes: [], recibidas: [] };
    return { puedeRecibir: true, ...(await this.svc.ordenesPorRecibir(companyId)) };
  }

  @Post(':id')
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  recibir(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: unknown,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.svc.recibirEnAlmacen(id, body, Number(user.id), companyId);
  }
}
