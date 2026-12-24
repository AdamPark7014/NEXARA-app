import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { SupervisionService } from './supervision.service.js';

@Controller('supervision')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class SupervisionController {
  constructor(private readonly service: SupervisionService) {}

  private sesion(req: any) {
    const u = req?.user ?? {};
    return {
      id: Number(u.id),
      email: u.email,
      roleKey: u.roleKey,
      isSuperAdmin: Boolean(u.isSuperAdmin),
      isClient: Boolean(u.isClient),
      isBranchUser: Boolean(u.isBranchUser),
      nombre: u.nombre,
    };
  }

  @RBAC({})
  @Post('plan')
  enviar(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { fecha?: string; texto?: string; renglones?: unknown; pegarTexto?: string; autorId?: number },
  ) {
    return this.service.enviarPlan(this.sesion(req), companyId, body ?? {});
  }

  @RBAC({})
  @Get('planes')
  listar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query('fecha') fecha?: string) {
    return this.service.listarPlanes(this.sesion(req), companyId, fecha);
  }

  @RBAC({})
  @Get('equipo')
  equipo(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query('fecha') fecha?: string) {
    return this.service.equipoParaPlan(this.sesion(req), companyId, fecha);
  }

  /** Parte un texto pegado o dictado en renglones. Propone; no guarda nada. */
  @RBAC({})
  @Post('separar')
  separar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() body: { texto?: string; autorId?: number }) {
    return this.service.separarTexto(this.sesion(req), companyId, body ?? {});
  }

  @RBAC({})
  @Post('recordar')
  recordar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() body: { autorId?: number; fecha?: string }) {
    return this.service.recordarPlan(this.sesion(req), companyId, body ?? {});
  }

  @RBAC({})
  @Post('plan/:id/retomar')
  retomar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.retomarPlan(this.sesion(req), companyId, id);
  }

  @RBAC({})
  @Post('plan/:id/renglon')
  guardarRenglon(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { renglon?: unknown },
  ) {
    return this.service.guardarRenglon(this.sesion(req), companyId, id, body?.renglon);
  }

  @RBAC({})
  @Post('plan/:id/renglon/:renglonId/quitar')
  quitarRenglon(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Param('renglonId') renglonId: string,
  ) {
    return this.service.quitarRenglon(this.sesion(req), companyId, id, renglonId);
  }

  /** El responsable de uno de los dos proyectos dice si la persona se mueve ese día. */
  @RBAC({})
  @Post('plan/:id/renglon/:renglonId/mover')
  mover(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Param('renglonId') renglonId: string,
    @Body() body: { mover?: boolean },
  ) {
    return this.service.decidirMover(this.sesion(req), companyId, id, renglonId, body?.mover === true);
  }

  @RBAC({})
  @Post('plan/:id/programado')
  programado(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.programarPlan(this.sesion(req), companyId, id);
  }

  @RBAC({})
  @Post('plan/:id/devolver')
  devolver(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { nota?: string },
  ) {
    return this.service.devolverPlan(this.sesion(req), companyId, id, body?.nota);
  }

  @RBAC({})
  @Post('plan/:id/programar-renglon')
  programarRenglon(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { renglonId?: string },
  ) {
    return this.service.programarRenglon(this.sesion(req), companyId, id, String(body?.renglonId ?? ''));
  }

  @RBAC({})
  @Post('plan/:id/programar-todo')
  programarTodo(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.programarTodo(this.sesion(req), companyId, id);
  }

  @RBAC({})
  @Get('cierre')
  cierre(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query('fecha') fecha?: string) {
    return this.service.resumenCierre(this.sesion(req), companyId, fecha);
  }

  @RBAC({})
  @Post('cierre')
  entregar(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { fecha?: string; comentario?: string },
  ) {
    return this.service.entregarCierre(this.sesion(req), companyId, body ?? {});
  }
}
