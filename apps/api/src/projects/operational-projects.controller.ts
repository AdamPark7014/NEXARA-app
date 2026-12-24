import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  ParseIntPipe,
  Body,
  Query,
  UseGuards,
  BadRequestException,
  ForbiddenException,
  UseInterceptors,
} from '@nestjs/common';
import { ALTA_RAPIDA_PROHIBIDA, puedeAltaRapidaDeProyecto } from './alta-rapida-access.js';
import { OperationalProjectsService } from './operational-projects.service.js';
import { ProyectoNasService } from './proyecto-nas.service.js';
import { CreateOperationalProjectDto, UpdateOperationalProjectDto, ProjectStatusChangeDto, AssignProjectEngineerDto, CreateProjectActivityDto, QuickCreateOperationalProjectDto } from './dto/create-operational-project.dto.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { EditaElProyecto, EditaElProyectoGuard } from './edita-el-proyecto.guard.js';
import { OcultarMontosInterceptor } from '../common/visibilidad/ocultar-montos.interceptor.js';

@Controller('operational-projects')
@UseGuards(RbacGuard, EditaElProyectoGuard)
@UseInterceptors(OcultarMontosInterceptor)
export class OperationalProjectsController {
  constructor(
    private readonly operationalProjectsService: OperationalProjectsService,
    private readonly proyectoNas: ProyectoNasService,
  ) {}

  private parseOptionalNumber(value?: string): number | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    const parsed = Number(value);
    if (!Number.isInteger(parsed)) {
      throw new BadRequestException('El identificador debe ser un número');
    }
    return parsed;
  }

  @Post()
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  create(@Body() createDto: CreateOperationalProjectDto, @CurrentUser() user: any) {
    return this.operationalProjectsService.create(createDto, user.id, user);
  }

  /**
   * Alta mínima desde el formulario de actividad (nombre + cliente de proyecto).
   * Quién puede, en `alta-rapida-access.ts`; el alta completa (fechas, equipo,
   * alcance) sigue en POST / y exige gestión de actividades.
   */
  @Post('alta-rapida')
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.PEOPLE_VIEW,
    ],
  })
  async quickCreate(
    @Body() dto: QuickCreateOperationalProjectDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!puedeAltaRapidaDeProyecto(user)) throw new ForbiddenException(ALTA_RAPIDA_PROHIBIDA);
    // Quien lo da de alta no siempre ve montos: contesta el proyecto, sin presupuesto ni costos.
    const { budgetAmount: _b, salesProject: _s, ...proyecto } = await this.operationalProjectsService.quickCreate(dto, user, companyId);
    return proyecto;
  }

  @Get()
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.PEOPLE_VIEW,
    ],
  })
  findAll(
    @CurrentCompanyId() companyId: number | null,
    @Query('vendorId') vendorId?: string,
    @Query('clientId') clientId?: string,
    @Query('status') status?: string,
  ) {
    return this.operationalProjectsService.findAll(
      this.parseOptionalNumber(vendorId),
      this.parseOptionalNumber(clientId),
      status,
      companyId,
    );
  }

  @Post('link-orphans-crm')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  linkOrphans(@CurrentUser() user: any) {
    return this.operationalProjectsService.linkOrphansToCrm(user.id);
  }

  @Post(':id/link-crm')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  linkCrm(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.operationalProjectsService.ensureCommercialMirror(id, user.id, companyId);
  }

  /** Conector de la NAS: el proyecto que corresponde a una carpeta (`?ref=INFRAESTRUCTURA/Proyecto X`). */
  @Get('nas/por-ref')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  nasPorRef(@Query('ref') ref: string, @Query('fuente') fuente: string | undefined, @CurrentCompanyId() companyId: number | null) {
    if (!ref?.trim()) throw new BadRequestException('Falta ?ref con la ruta de la carpeta');
    return this.proyectoNas.porFuenteRef(ref, companyId, fuente?.trim() || undefined);
  }

  /** Conector de la NAS: cotizaciones y evidencia aprobada del proyecto, con la carpeta destino de cada cosa. */
  @Get(':id/nas')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  nasExport(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.proyectoNas.exportar(id, companyId);
  }

  @Get(':id')
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.PEOPLE_VIEW,
    ],
  })
  findById(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.operationalProjectsService.findById(id, companyId);
  }

  @Patch(':id')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateDto: UpdateOperationalProjectDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.operationalProjectsService.update(id, updateDto, companyId);
  }

  @Patch(':id/status')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  changeStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() statusDto: ProjectStatusChangeDto,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: any,
  ) {
    return this.operationalProjectsService.changeStatus(id, statusDto, companyId, user);
  }

  /** Desactivar (queda «En pausa»): solo Christian. */
  @Post(':id/desactivar')
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.ACTIVITIES_MANAGE] })
  deactivate(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: any,
  ) {
    return this.operationalProjectsService.setActive(id, false, user, companyId);
  }

  @Post(':id/reactivar')
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.ACTIVITIES_MANAGE] })
  reactivate(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: any,
  ) {
    return this.operationalProjectsService.setActive(id, true, user, companyId);
  }

  /** Pasar a Comercial (Adam, 18-12-2026): lo comercial dado de alta como proyecto va al cliente comercial. Solo Christian. */
  @Post(':id/pasar-a-comercial')
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.ACTIVITIES_MANAGE] })
  pasarAComercial(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: any,
  ) {
    return this.operationalProjectsService.pasarAComercial(id, user, companyId);
  }

  /** Eliminar (borrado lógico: las actividades conservan su historial): solo Christian. */
  @Delete(':id')
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.ACTIVITIES_MANAGE] })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: any,
  ) {
    return this.operationalProjectsService.remove(id, user, companyId);
  }

  @Post(':id/engineers')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  assignEngineer(
    @Param('id', ParseIntPipe) projectId: number,
    @Body() assignDto: AssignProjectEngineerDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.operationalProjectsService.assignEngineer(projectId, assignDto, companyId);
  }

  @Delete(':projectId/engineers/:engineerId')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  removeEngineer(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('engineerId', ParseIntPipe) engineerId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.operationalProjectsService.removeEngineer(projectId, engineerId, companyId);
  }

  @Get(':id/activities')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ACCESS] })
  getActivities(
    @Param('id', ParseIntPipe) projectId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.operationalProjectsService.getProjectActivities(projectId, companyId);
  }

  @Post(':id/activities')
  @EditaElProyecto()
  createActivity(
    @Param('id', ParseIntPipe) projectId: number,
    @Body() dto: CreateProjectActivityDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    // La misma regla que `POST /activities`: sin administrar actividades, uno solo se asigna a sí mismo.
    if (!user?.isSuperAdmin && !user?.permissions?.includes(PERMISSIONS.ACTIVITIES_MANAGE) && Number(dto.responsableId) !== Number(user?.id)) {
      throw new ForbiddenException('Aquí solo puedes ponerte la actividad a ti. Para otra persona, pídesela a su encargado.');
    }
    return this.operationalProjectsService.createProjectActivity(projectId, dto, user.id, companyId);
  }

  /** Qué documentar en un paso (levantamiento, planos…), redactado por la IA para este proyecto. No crea nada. */
  @Post(':id/pasos/:paso/indicaciones')
  @EditaElProyecto()
  indicacionesDePaso(
    @Param('id', ParseIntPipe) projectId: number,
    @Param('paso') paso: string,
    @Body() body: { nota?: string | null },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.operationalProjectsService.indicacionesDePaso(projectId, paso, body?.nota ?? null, companyId);
  }

  @Post(':id/activities/from-sites')
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  createSiteActivities(
    @Param('id', ParseIntPipe) projectId: number,
    @Body() body: { responsableId?: number },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.operationalProjectsService.createSiteActivities(projectId, user.id, body.responsableId, companyId);
  }

  @Get(':id/engineers-activity-count')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ACCESS] })
  getEngineersActivityCount(
    @Param('id', ParseIntPipe) projectId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.operationalProjectsService.getProjectEngineersActivityCount(projectId, companyId);
  }

  @Get(':id/duration')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ACCESS] })
  getProjectDuration(
    @Param('id', ParseIntPipe) projectId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.operationalProjectsService.getProjectDuration(projectId, companyId);
  }
}
