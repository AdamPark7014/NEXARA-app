import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ActivityTeamService, type AssigneeRole } from './activity-team.service.js';
import { ActivityNonComplianceService } from './activity-non-compliance.service.js';
import type { PedidoDondeVive } from './donde-vive.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { soloSusTareas } from '../common/rbac/solo-lo-suyo.js';
import { SOLO_TUS_TAREAS } from './asignacion-departamento.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';

/**
 * Equipo, reasignaciones y material de una actividad.
 *
 * Consultar el equipo o el material va con permiso de lectura de actividades;
 * modificarlo exige gestión, porque cambia a quién se le imputan horas y
 * viáticos.
 */
@Controller('activities/:id/team')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class ActivityTeamController {
  constructor(private readonly service: ActivityTeamService) {}

  @Get()
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE] })
  list(
    @Param('id', ParseIntPipe) activityId: number,
    @CurrentCompanyId() companyId: number | null,
    @Query('incluirRetirados') incluirRetirados?: string,
  ) {
    return this.service.listTeam(activityId, companyId, incluirRetirados === 'true');
  }

  @Post()
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  async add(
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: { userId: number; rol?: AssigneeRole; horasPlan?: number; indicaciones?: string },
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: any,
  ) {
    await this.service.assertPuedeAsignar(
      {
        id: Number(user?.id),
        email: user?.email ?? null,
        roleKey: user?.roleKey ?? null,
        isSuperAdmin: Boolean(user?.isSuperAdmin),
      },
      activityId,
      Number(body?.userId),
      companyId,
    );
    return this.service.addMember(activityId, body, companyId, Number(user?.id) || null);
  }

  @Delete(':userId')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  remove(
    @Param('id', ParseIntPipe) activityId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user?: any,
  ) {
    if (soloSusTareas(user)) throw new ForbiddenException(SOLO_TUS_TAREAS);
    return this.service.removeMember(activityId, userId, companyId);
  }

  @Patch(':userId/horas')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  setHours(
    @Param('id', ParseIntPipe) activityId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() body: { horasReales: number },
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user?: any,
  ) {
    if (soloSusTareas(user)) throw new ForbiddenException(SOLO_TUS_TAREAS);
    return this.service.setActualHours(activityId, userId, Number(body?.horasReales), companyId);
  }
}

/**
 * «No cumplidas» por reprogramar, en lote (plan a 10, ola 2): la lista de quien manda y reprogramar varias con un
 * motivo. Antes de `activities/:id` para que «no-cumplidas» no se lea como un id. El servicio decide quién puede.
 */
@Controller('activities/no-cumplidas')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class ActivityNoCumplidasController {
  constructor(private readonly incumplimientos: ActivityNonComplianceService) {}

  @Get('por-reprogramar')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  porReprogramar(@Query('dias') dias: string | undefined, @CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.incumplimientos.porReprogramar({ id: Number(user?.id), email: user?.email ?? null, roleKey: user?.roleKey ?? null }, companyId, dias);
  }

  @Post('reprogramar-lote')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  reprogramarLote(
    @Body() body: { ids?: number[]; fecha?: string; motivo?: string },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.incumplimientos.reprogramarLote(body ?? {}, { id: Number(user?.id), email: user?.email ?? null, roleKey: user?.roleKey ?? null }, companyId);
  }
}

@Controller('activities/:id')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class ActivityReassignController {
  constructor(
    private readonly service: ActivityTeamService,
    private readonly incumplimientos: ActivityNonComplianceService,
  ) {}

  /**
   * Registrar que no se cumplió, con causa y observaciones (mín. 10). Mismo guard amplio que
   * cancelar: quién puede (superiores de quien la ejecuta) lo decide el servicio.
   */
  @Post('no-cumplida')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  noCumplida(
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: { causa?: string; observaciones?: string },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.incumplimientos.registrar(
      activityId,
      body ?? {},
      { id: Number(user?.id), email: user?.email ?? null, roleKey: user?.roleKey ?? null },
      companyId,
    );
  }

  /** Reabrir una actividad no cumplida con fecha nueva y motivo. El incumplimiento queda registrado. */
  @Post('reprogramar')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  reprogramar(
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: { fecha?: string; motivo?: string },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.incumplimientos.reprogramar(
      activityId,
      body ?? {},
      { id: Number(user?.id), email: user?.email ?? null, roleKey: user?.roleKey ?? null },
      companyId,
    );
  }

  @Get('incumplimientos')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE] })
  incumplimientosDe(
    @Param('id', ParseIntPipe) activityId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.incumplimientos.historial(activityId, companyId);
  }

  /**
   * «Pasar a otro compañero» con motivo. Guard amplio a propósito: un encargado sin
   * ACTIVITIES_MANAGE también es superior; la regla la aplica el servicio.
   */
  @Post('reasignar')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  reassign(
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: { aUsuarioId: number; deUsuarioId?: number; motivo?: string; retirarAnterior?: boolean },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.reassign(
      activityId,
      body,
      { id: Number(user?.id), email: user?.email ?? null, roleKey: user?.roleKey ?? null },
      companyId,
    );
  }

  /** Qué se puede elegir al ligar y dónde vive hoy. Mismas personas que pueden ligar. */
  @Get('ligar')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  opcionesParaLigar(
    @Param('id', ParseIntPipe) activityId: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.opcionesParaLigar(activityId, quienLiga(user), companyId);
  }

  /**
   * «Ligar»: de qué proyecto o servicio es (o de ninguno) y si es de campo o administrativa. Guard amplio como
   * «reasignar»: quien la tiene, quien la asignó o su jefe; la regla la aplica el servicio.
   */
  @Post('ligar')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  ligar(
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: PedidoDondeVive,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.ligar(activityId, body ?? ({} as any), quienLiga(user), companyId);
  }

  /** Acciones de superior disponibles para quien consulta: cancelar y a quién puede reemplazar. */
  @Get('acciones')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  acciones(
    @Param('id', ParseIntPipe) activityId: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.superiorActions(activityId, { id: Number(user?.id), email: user?.email ?? null, roleKey: user?.roleKey ?? null }, companyId);
  }

  @Get('reasignaciones')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE] })
  history(
    @Param('id', ParseIntPipe) activityId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.listReassignments(activityId, companyId);
  }

  @Get('materiales')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE] })
  materials(
    @Param('id', ParseIntPipe) activityId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.listMaterials(activityId, companyId);
  }

  @Get('timeline')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE] })
  timeline(
    @Param('id', ParseIntPipe) activityId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.buildTimeline(activityId, companyId);
  }
}

/** Lo que el servicio necesita de quien liga: su cadena (id, correo) y, para ver comerciales del padrón, rol y permisos. */
function quienLiga(user: any) {
  return {
    id: Number(user?.id),
    email: user?.email ?? null,
    roleKey: user?.roleKey ?? null,
    isSuperAdmin: Boolean(user?.isSuperAdmin),
    permissions: Array.isArray(user?.permissions) ? user.permissions : [],
    orgRoleKey: user?.orgRoleKey ?? null,
    role: user?.role ?? null,
  };
}
