import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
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
