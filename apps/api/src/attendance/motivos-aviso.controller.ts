import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { MotivosAvisoService } from './motivos-aviso.service.js';

/**
 * Motivos de los avisos insistentes («No has registrado tu entrada», «No tienes actividad en curso»).
 * Cualquier persona registra el suyo; su jefe directo o dirección lo acepta u objeta (el servicio lo revisa).
 */
@Controller('attendance/motivos-aviso')
@UseGuards(AuthGuard('jwt'))
export class MotivosAvisoController {
  constructor(private readonly motivos: MotivosAvisoService) {}

  /** La lista cerrada de motivos por aviso. */
  @Get('catalogo')
  catalogo() {
    return this.motivos.catalogo();
  }

  /** Mis motivos de hoy. */
  @Get('mios')
  mios(@Req() req: any) {
    return this.motivos.mios({ id: Number(req?.user?.id) });
  }

  /** Registrar mi motivo de hoy: `{ aviso, categoria, detalle, autorizoId? }`. */
  @Post()
  registrar(@Req() req: any, @Body() body: any, @CurrentCompanyId() companyId: number | null) {
    return this.motivos.registrar({ id: Number(req?.user?.id) }, body ?? {}, companyId);
  }

  /** Lo que espera mi decisión (mi gente directa; dirección, toda la empresa). */
  @Get('por-decidir')
  porDecidir(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    return this.motivos.porDecidir(this.actor(req), companyId);
  }

  /** `{ decision: 'aceptar' | 'objetar', nota? }`; objetar pide nota. */
  @Post(':id/decidir')
  decidir(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.motivos.decidir(this.actor(req), id, body ?? {}, companyId);
  }

  private actor(req: any) {
    const u = req?.user ?? {};
    return { id: Number(u.id), email: u.email ?? null, roleKey: u.roleKey ?? null, isSuperAdmin: Boolean(u.isSuperAdmin) };
  }
}
