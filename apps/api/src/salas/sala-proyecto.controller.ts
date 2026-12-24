import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { ClientPortalGuard } from '../client-portal/client-portal.guard.js';
import { SalaProyectoService } from './sala-proyecto.service.js';

/** `GET /api/chat/salas/proyecto/:id` → `{ channelId }` (la crea o la pone al día). Va bajo `/chat` como el resto del Chat. */
@Controller('chat/salas')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard)
export class SalaProyectoController {
  constructor(private readonly sala: SalaProyectoService) {}

  @Get('proyecto/:id')
  abrir(@CurrentUser() u: { id: number }, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.sala.abrir(u.id, c, id);
  }
}

/** El carril del cliente de un proyecto suyo, visto desde su portal. El cliente sale del token, nunca del cuerpo. */
@Controller('client-portal/projects')
@UseGuards(ClientPortalGuard)
export class SalaProyectoPortalController {
  constructor(private readonly sala: SalaProyectoService) {}

  @Get(':id/sala')
  ver(@CurrentUser() u: { clientId: number }, @Param('id', ParseIntPipe) id: number, @Query('desde') desde?: string) {
    const n = Number(desde);
    return this.sala.verPortal(u.clientId, id, Number.isInteger(n) && n > 0 ? n : undefined);
  }

  @Post(':id/sala')
  @HttpCode(200)
  escribir(@CurrentUser() u: { clientId: number }, @Param('id', ParseIntPipe) id: number, @Body() body: { texto?: unknown }) {
    return this.sala.escribirPortal(u.clientId, id, body?.texto);
  }
}
