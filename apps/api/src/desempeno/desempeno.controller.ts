import { Controller, Get, Param, ParseIntPipe, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { DesempenoService } from './desempeno.service.js';
import { AtencionService } from './atencion.service.js';

/** Desempeño: todos lo ven; cada quien el ranking de su rango y dirección los dos. */
@Controller('desempeno')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class DesempenoController {
  constructor(
    private readonly service: DesempenoService,
    private readonly atencionService: AtencionService,
  ) {}

  private viewer(req: any) {
    const u = req?.user ?? {};
    return { id: Number(u.id), email: u.email, roleKey: u.roleKey, isSuperAdmin: Boolean(u.isSuperAdmin) };
  }

  @RBAC({})
  @Get()
  ranking(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('grupo') grupo?: string,
  ) {
    return this.service.ranking(this.viewer(req), companyId, { desde, hasta, grupo });
  }

  /**
   * «Tu lugar» del Inicio: posición entre los de su rango, índice, promedio y tendencia de quien pregunta.
   * `periodo=semana` (por omisión) o `mes`. Quien no se mide recibe `sinLugar`. Las apps lo consumen igual.
   */
  @RBAC({})
  @Get('mi-lugar')
  miLugar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query('periodo') periodo?: string) {
    return this.service.miLugar(this.viewer(req), companyId, { periodo });
  }

  /** Atención a solicitudes de viáticos y vehículos (Liz). La ven ella, dirección y RH; el resto, lista vacía. */
  @RBAC({})
  @Get('atencion')
  atencion(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query('dias') dias?: string) {
    return this.atencionService.atencion(this.viewer(req), companyId, { dias });
  }

  @RBAC({})
  @Get('persona/:id')
  detalle(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    return this.service.detalle(this.viewer(req), companyId, id, { desde, hasta });
  }
}
