import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { leerPedido } from './pedido-compra.js';
import { puedePedirCompra } from './pedir-compra-access.js';
import { ProcurementService } from './procurement.service.js';

/**
 * «Pedir compra» en Almacén: cada quien pide y ve lo suyo. Es la misma requisición de Compras, así que a quien aprueba
 * le llega igual. No devuelve costos ni proveedores.
 */
@Controller('me/pedidos-compra')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard)
export class MisPedidosCompraController {
  constructor(private readonly svc: ProcurementService) {}

  @Get()
  async listar(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (!puedePedirCompra(user)) return { puedePedir: false, pedidos: [] };
    return { puedePedir: true, pedidos: await this.svc.misPedidos(Number(user.id), companyId) };
  }

  @Post()
  async pedir(@Body() body: unknown, @CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    this.exigir(user);
    const creada = await this.svc.createRequisition(leerPedido(body), Number(user.id), companyId);
    return this.svc.miPedido(creada.id, Number(user.id), companyId);
  }

  /** Mientras nadie la decide, quien la pidió la retira. */
  @Post(':id/cancelar')
  @HttpCode(200)
  cancelar(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    this.exigir(user);
    return this.svc.cancelarMiPedido(id, Number(user.id), companyId);
  }

  private exigir(user: any) {
    if (!puedePedirCompra(user)) throw new ForbiddenException('Pedir compras no está abierto para ti: pídelo a tu jefe.');
  }
}
