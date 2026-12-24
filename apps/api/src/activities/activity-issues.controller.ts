import {
  Body,
  Controller,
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
import {
  ActivityIssuesService,
  type IncidentSeverity,
  type IncidentType,
  type RecommendationPriority,
  type RecommendationStatus,
  type RecommendationType,
} from './activity-issues.service.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { ocultarMontos } from '../common/visibilidad/montos.js';
import { esRecursosHumanos } from './activity-superiors.js';
import { puedeGestionarActividades } from './puede-gestionar.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';

const VER = { anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE] };

/** La misma regla que asignar: quien reparte el trabajo, y Recursos Humanos (Adam, 24-12-2026). */
function exigirGestion(user: any) {
  if (!puedeGestionarActividades(user)) {
    throw new ForbiddenException('Solo quien reparte el trabajo registra o cierra incidencias y recomendaciones');
  }
}

/** Recursos Humanos no ve precios ni cotizaciones (Adam, 18-12-2026): el costo estimado le llega en `null`. */
function sinMontosParaRh<T>(user: any, valor: T): T {
  return esRecursosHumanos(user) ? ocultarMontos(valor) : valor;
}

/**
 * Reportes agregados. Va **antes** que los controladores con `:id` en el módulo
 * para que `activities/reportes/...` no se interprete como una actividad con id
 * "reportes" y se caiga con un 400.
 */
@Controller('activities/reportes')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class ActivityIssuesReportController {
  constructor(private readonly service: ActivityIssuesService) {}

  @Get('incidencias')
  @RBAC(VER)
  incidents(
    @CurrentCompanyId() companyId: number | null,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    return this.service.incidentSummary(companyId, { desde, hasta });
  }

  /** Lo que Ingeniería detectó y Ventas todavía no ha convertido. */
  @Get('recomendaciones-abiertas')
  @RBAC(VER)
  async pending(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return sinMontosParaRh(user, await this.service.pendingRecommendations(companyId));
  }
}

/**
 * Incidencias de un servicio.
 *
 * Registrarlas es de quien reparte el trabajo: una incidencia explica por qué un
 * trabajo tardó o no se cerró, y acaba en el reporte que ve Dirección.
 */
@Controller('activities/:id/incidencias')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class ActivityIncidentsController {
  constructor(private readonly service: ActivityIssuesService) {}

  @Get()
  @RBAC(VER)
  list(
    @Param('id', ParseIntPipe) activityId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.listIncidents(activityId, companyId);
  }

  @Post()
  @RBAC(VER)
  add(
    @Param('id', ParseIntPipe) activityId: number,
    @Body()
    body: {
      tipo: IncidentType;
      severidad?: IncidentSeverity;
      descripcion: string;
      accionTomada?: string;
      horasPerdidas?: number;
    },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    exigirGestion(user);
    return this.service.addIncident(activityId, body, Number(user?.id) || null, companyId);
  }

  @Patch(':incidentId/resolver')
  @RBAC(VER)
  resolve(
    @Param('id', ParseIntPipe) activityId: number,
    @Param('incidentId', ParseIntPipe) incidentId: number,
    @Body() body: { accionTomada?: string },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    exigirGestion(user);
    return this.service.resolveIncident(
      activityId,
      incidentId,
      body ?? {},
      Number(user?.id) || null,
      companyId,
    );
  }

  @Patch(':incidentId/reabrir')
  @RBAC(VER)
  reopen(
    @Param('id', ParseIntPipe) activityId: number,
    @Param('incidentId', ParseIntPipe) incidentId: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    exigirGestion(user);
    return this.service.reopenIncident(activityId, incidentId, companyId);
  }
}

/** Recomendaciones técnicas del servicio: la puerta de Ingeniería a Ventas. */
@Controller('activities/:id/recomendaciones')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class ActivityRecommendationsController {
  constructor(private readonly service: ActivityIssuesService) {}

  @Get()
  @RBAC(VER)
  async list(
    @Param('id', ParseIntPipe) activityId: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return sinMontosParaRh(user, await this.service.listRecommendations(activityId, companyId));
  }

  @Post()
  @RBAC(VER)
  add(
    @Param('id', ParseIntPipe) activityId: number,
    @Body()
    body: {
      tipo: RecommendationType;
      prioridad?: RecommendationPriority;
      descripcion: string;
      costoEstimado?: number;
    },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    exigirGestion(user);
    if (esRecursosHumanos(user)) delete body?.costoEstimado;
    return this.service.addRecommendation(activityId, body, Number(user?.id) || null, companyId);
  }

  @Patch(':recommendationId')
  @RBAC(VER)
  async update(
    @Param('id', ParseIntPipe) activityId: number,
    @Param('recommendationId', ParseIntPipe) recommendationId: number,
    @Body()
    body: {
      estado?: RecommendationStatus;
      prioridad?: RecommendationPriority;
      cotizacionId?: number | null;
      costoEstimado?: number | null;
    },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    exigirGestion(user);
    const cambio = { ...(body ?? {}) };
    if (esRecursosHumanos(user)) {
      delete cambio.costoEstimado;
      delete cambio.cotizacionId;
    }
    return sinMontosParaRh(user, await this.service.updateRecommendation(activityId, recommendationId, cambio, companyId));
  }
}
