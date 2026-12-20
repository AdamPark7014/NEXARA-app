import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { DecisionesService } from './decisiones.service.js';

/** «Lo que me toca decidir»: lo que espera a quien abre la bandeja y que puede decidir (ver DecisionesService). */
@Controller('me')
@UseGuards(AuthGuard('jwt'))
export class DecisionesController {
  constructor(private readonly decisiones: DecisionesService) {}

  @Get('decisiones')
  misDecisiones(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.decisiones.misDecisiones(user, companyId);
  }
}
