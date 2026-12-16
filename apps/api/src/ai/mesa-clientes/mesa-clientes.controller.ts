import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { StaffOnlyGuard } from '../../common/security/staff-only.guard.js';
import { RbacGuard } from '../../common/rbac.guard.js';
import { MesaClientesService, type QuienMesa } from './mesa-clientes.service.js';

/**
 * Mesa de clientes del Chat: un hilo por prospecto del sitio. Vive bajo `/api/chat/**` con los guardias del chat;
 * qué hilos ve cada quien lo decide el chat (audiencias) y quién mete o saca gente lo decide el servicio (gerencia).
 */
@Controller('chat/mesa-clientes')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard, RbacGuard)
export class MesaClientesController {
  constructor(private readonly mesa: MesaClientesService) {}

  /** Los hilos que esta persona ve, lo más reciente primero, y si lleva la mesa. */
  @Get()
  lista(@CurrentUser() user: QuienMesa, @CurrentCompanyId() companyId: number | null) {
    return this.mesa.lista(user, requireCompanyId(companyId));
  }

  /** A quién se puede meter a un hilo (solo gerencia). */
  @Get('personal')
  personal(@CurrentUser() user: QuienMesa, @CurrentCompanyId() companyId: number | null) {
    return this.mesa.personal(user, requireCompanyId(companyId));
  }

  @Get(':leadId/mensajes')
  mensajes(@CurrentUser() user: QuienMesa, @CurrentCompanyId() companyId: number | null, @Param('leadId', ParseIntPipe) leadId: number) {
    return this.mesa.mensajes(user, requireCompanyId(companyId), leadId);
  }

  @Post(':leadId/mensajes')
  escribir(
    @CurrentUser() user: QuienMesa,
    @CurrentCompanyId() companyId: number | null,
    @Param('leadId', ParseIntPipe) leadId: number,
    @Body() body: { texto?: unknown },
  ) {
    return this.mesa.escribir(user, requireCompanyId(companyId), leadId, body?.texto);
  }

  @Post(':leadId/personas')
  agregar(
    @CurrentUser() user: QuienMesa,
    @CurrentCompanyId() companyId: number | null,
    @Param('leadId', ParseIntPipe) leadId: number,
    @Body() body: { userId?: unknown },
  ) {
    return this.mesa.agregar(user, requireCompanyId(companyId), leadId, Number(body?.userId));
  }

  @Delete(':leadId/personas/:userId')
  quitar(
    @CurrentUser() user: QuienMesa,
    @CurrentCompanyId() companyId: number | null,
    @Param('leadId', ParseIntPipe) leadId: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.mesa.quitar(user, requireCompanyId(companyId), leadId, userId);
  }
}
