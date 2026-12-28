import { Controller, ForbiddenException, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { asignaAlgo, ligaEntreTodas, puedeAsignar } from './acceso-asignar.js';
import { AsignacionesService } from './asignaciones.service.js';

/** El formulario de asignar, igual para vehículo, viático, herramienta y material. */
@Controller('asignaciones')
@UseGuards(RbacGuard)
export class AsignacionesController {
  constructor(private readonly asignaciones: AsignacionesService) {}

  /** Qué puede asignar quien pregunta (para pintar «Asignar») y a quién. */
  @Get('opciones')
  @RBAC({ anyPermissions: [PERMISSIONS.VEHICLES_REQUEST, PERMISSIONS.VEHICLES_REVIEW, PERMISSIONS.TOOLS_REQUEST, PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.STOCK_MANAGE, PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_VIEW] })
  opciones(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.asignaciones.opciones(companyId, puedeAsignar(user), Number(user?.id) || undefined);
  }

  /** Para elegir a cuál se carga un viático o un vehículo: entre todas quien asigna, ventas y finanzas; los demás, las suyas. */
  @Get('actividades')
  @RBAC({ anyPermissions: [PERMISSIONS.VEHICLES_REVIEW, PERMISSIONS.VEHICLES_REQUEST, PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_CREATE] })
  buscar(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.asignaciones.buscarParaLigar(companyId, q, ligaEntreTodas(user) ? undefined : Number(user?.id) || -1);
  }

  /** En qué anda la persona a la que se le asigna. */
  @Get('personas/:id/actividades')
  @RBAC({ anyPermissions: [PERMISSIONS.VEHICLES_REVIEW, PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.STOCK_MANAGE, PERMISSIONS.VIATICS_MANAGE] })
  actividades(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    if (!asignaAlgo(puedeAsignar(user))) throw new ForbiddenException('No asignas recursos');
    return this.asignaciones.actividadesDe(companyId, id);
  }

  /** Lo que ya se le asignó o le pidieron a una actividad. Cada quien ve solo los recursos que puede asignar. */
  @Get('actividades/:id/recursos')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.STOCK_MANAGE, PERMISSIONS.VIATICS_MANAGE] })
  recursos(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    const puede = puedeAsignar(user);
    if (!asignaAlgo(puede)) throw new ForbiddenException('No asignas recursos');
    return this.asignaciones.recursosDe(companyId, id, puede);
  }
}
