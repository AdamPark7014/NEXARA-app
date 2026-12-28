import { VisibilidadService } from '../common/visibilidad/visibilidad.service.js';
import { catalogoDeTipos } from './tipos-actividad.js';
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseFilters,
  UseGuards,
  ForbiddenException,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  Res,
  Query,
  ParseIntPipe,
} from '@nestjs/common';
import { Response } from 'express';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { FiltroEdicionSimultanea } from '../common/edicion-simultanea/filtro-edicion-simultanea.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { ActivitiesService, EXPORT_LIST_TAKE } from './activities.service.js';
import { PropuestaAlCrearService } from './propuesta-al-crear.service.js';
import { UsersService } from '../users/users.service.js';
import { CreateActivityDto } from './dto/create-activity.dto.js';
import { UpdateActivityDto } from './dto/update-activity.dto.js';
import { GetActivitiesQueryDto } from './dto/get-activities-query.dto.js';
import { PERMISSIONS } from '../common/permissions.js';
import { soloSusTareas } from '../common/rbac/solo-lo-suyo.js';
import { esGestorOperativo, puedeGestionarActividades } from './puede-gestionar.js';
import { puedeVerDetalleActividad } from './detalle-actividad-propia.js';
import { ExcelExportService } from '../common/excel-export.service.js';
import { ExcelImportService } from '../common/excel-import.service.js';
import { COLUMNAS_ACTIVIDADES } from '../common/excel/reportes.js';
import {
  mensajeAsignacionDenegada,
  puedeDejarActividadA,
  type ActorAsignacion,
  type DestinoAsignacion,
  SOLO_TUS_TAREAS,
} from './asignacion-departamento.js';
import { assertBorradoDefinitivo } from '../common/borrado-definitivo.js';

@Controller('activities')
@UseGuards(UrlAccessGuard) // RBAC v2 — gate por URL/rol antes que RbacGuard legacy
export class ActivitiesController {
  constructor(
    private readonly activitiesService: ActivitiesService,
    private readonly usersService: UsersService,
    private readonly excelExport: ExcelExportService,
    private readonly excelImport: ExcelImportService,
    private readonly visibilidad: VisibilidadService,
    private readonly propuestaAlCrear: PropuestaAlCrearService,
  ) {}

  /**
   * Excel de actividades / órdenes de trabajo.
   *
   * `res` estaba declarado sin `@Res()`, así que Nest nunca lo inyectaba y el endpoint
   * reventaba con «Cannot read properties of undefined» antes de enviar nada.
   *
   * La empresa viaja a las tres consultas: sin ella el filtro cae en «sin empresa no hay filas»
   * y el archivo bajaba siempre sin renglones.
   */
  @Get('export/:format')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_EXPORT] })
  async export(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('format') format: string,
    @Res() res: Response,
  ) {
    if (format !== 'xlsx') {
      throw new BadRequestException('Solo se permite format=xlsx. CSV/JSON quedan deshabilitados.');
    }
    let result: any;
    let alcance: string;
    if (user.isSuperAdmin) {
      result = await this.activitiesService.findAll(undefined, companyId, null, EXPORT_LIST_TAKE);
      alcance = 'Todas las actividades de la empresa';
    } else if (this.hasTeamActivitiesScope(user)) {
      const scopeUsers = await this.usersService.findUsersForConsoleActivityScope();
      const allowedUserIds = scopeUsers.map((u: { id: number }) => u.id);
      result = await this.activitiesService.findByAllowedUsers(allowedUserIds, companyId, null, EXPORT_LIST_TAKE);
      alcance = 'Actividades del equipo a cargo';
    } else {
      result = await this.activitiesService.findByResponsible(user.id, companyId, null, EXPORT_LIST_TAKE);
      alcance = 'Actividades de las que soy responsable';
    }
    const data: any[] = Array.isArray(result) ? result : (result?.data ?? []);
    if (data.length >= EXPORT_LIST_TAKE) {
      alcance += ` · las ${EXPORT_LIST_TAKE.toLocaleString('es-MX')} más recientes`;
    }
    const buffer = await this.excelExport.exportarReporte({
      titulo: 'Actividades y órdenes de trabajo',
      subtitulo: alcance,
      hoja: 'Actividades',
      columnas: COLUMNAS_ACTIVIDADES,
      filas: data,
      generadoPor: user?.nombre ?? null,
      // El alcance ya es el subtítulo: en la banda se repetiría, así que solo va al anexo.
      hojaInformacion: true,
      notas: [`Alcance: ${alcance}`],
    });
    res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment('actividades.xlsx');
    return res.send(buffer);
  }

  /** PDF agregado de OT (lista operativa). Ruta literal antes de `:id`. */
  @Get('report.pdf')
  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.ACTIVITIES_EXPORT,
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.CONSOLE_ADMIN,
    ],
  })
  async reportPdf(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Res() res?: Response,
  ) {
    let responsableIds: number[] | null = null;
    if (!user.isSuperAdmin) {
      if (this.hasTeamActivitiesScope(user)) {
        const scopeUsers = await this.usersService.findUsersForConsoleActivityScope();
        responsableIds = scopeUsers.map((u: { id: number }) => u.id);
      } else {
        responsableIds = [user.id];
      }
    }
    const buffer = await this.activitiesService.reportPdf(
      { from: from || undefined, to: to || undefined },
      user?.nombre ?? null,
      { companyId, responsableIds },
    );
    res!.header('Content-Type', 'application/pdf');
    res!.header(
      'Content-Disposition',
      `attachment; filename="actividades-${from || 'inicio'}-${to || 'hoy'}.pdf"`,
    );
    return res!.send(buffer);
  }

  // Importar actividades desde archivo JSON
  @Post('import')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_IMPORT] })
  @UseInterceptors(FileInterceptor('file'))
  async import(
    @UploadedFile() file: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!file) {
      throw new BadRequestException('Archivo requerido');
    }
    try {
      return await this.excelImport.importExcel('activity', file.buffer, companyId);
    } catch (e) {
      if (e instanceof ForbiddenException) throw e;
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Archivo inválido o error de importación',
      );
    }
  }

  /** Modelo único: áreas y sus tipos (web y apps leen de aquí). */
  @Get('tipos')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ACCESS] })
  tipos() {
    return catalogoDeTipos();
  }

  /**
   * Los clientes de Servicios para elegir en una actividad: solo nombre, sin datos de contacto ni fiscales. El padrón
   * (`ventas/clientes`) es de quien vende o administra; un técnico recibía 403 y no podía registrar su correctivo
   * (Adam, 24-12-2026: «todos los perfiles deben poder crear todo lo que conlleva su trabajo»).
   */
  @Get('clientes-de-servicio')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ACCESS] })
  clientesDeServicio(@CurrentCompanyId() companyId: number | null) {
    return this.activitiesService.clientesDeServicio(companyId);
  }

  /**
   * Lo mismo para lo comercial: los clientes finales, solo nombre. Recursos Humanos asigna actividades y un técnico
   * registra su traslado con un cliente final, pero sin el padrón la lista salía vacía y no se podía guardar (24-12-2026).
   * Son los mismos nombres que ya enseña «Ligar».
   */
  @Get('clientes-comerciales')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ACCESS] })
  clientesComerciales(@CurrentCompanyId() companyId: number | null) {
    return this.activitiesService.clientesComerciales(companyId);
  }

  /**
   * Siguiente folio AN. Lo pide el formulario al abrir y otra vez al guardar.
   * En producción (47b798c6) exigía ACTIVITIES_MANAGE y respondía 403
   * «No tienes permisos para esta acción» a administrativo (soluciones@, Daniela).
   * Cualquier empleado que puede crear una actividad lo puede leer.
   */
  @Get('next-an')
  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.PEOPLE_VIEW,
    ],
  })
  async getNextAn(@CurrentCompanyId() companyId: number | null) {
    const next = await this.activitiesService.getNextAnNumber(companyId);
    return { next };
  }

  /** Traslados (Adam, 16-12-2026): el título propone su proyecto («Traslado Tlaxcala») y la persona lo cambia si está mal. */
  @Get('traslado-propuesta')
  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.PEOPLE_VIEW,
    ],
  })
  async getPropuestaDeTraslado(
    @CurrentCompanyId() companyId: number | null,
    @Query('titulo') titulo?: string,
    @Query('indicaciones') indicaciones?: string,
  ) {
    return this.activitiesService.propuestaDeTraslado(String(titulo ?? '').slice(0, 300), companyId, String(indicaciones ?? '').slice(0, 1000));
  }

  @Get('detailed')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  findAllDetailed() {
    return this.activitiesService.findAllDetailed();
  }

  // Cualquier persona del equipo puede dar de alta una actividad a su nombre.
  // Asignarla a otra persona sigue exigiendo gestión de actividades.
  @Post()
  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.PEOPLE_VIEW,
    ],
  })
  async create(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() createActivityDto: CreateActivityDto,
  ) {
    const selfAssign = Number(createActivityDto.responsableId) === Number(user?.id);
    if (!selfAssign && !this.puedeGestionarActividades(user)) {
      throw new ForbiddenException(soloSusTareas(user) ? SOLO_TUS_TAREAS : 'No tienes permisos para asignar actividades a otra persona');
    }
    if (!user.isSuperAdmin && createActivityDto.creadoPorId !== user.id) {
      throw new ForbiddenException(
        'Solo puedes asignar actividades creadas por ti',
      );
    }
    if (selfAssign) {
      return this.activitiesService.create(
        {
          ...(await this.propuestaAlCrear.resolver(createActivityDto, user, companyId)),
          responsableId: user.id,
          creadoPorId: user.id,
          assignmentCharge: 'ejecucion',
        },
        companyId,
      );
    }

    const targetUser = await this.usersService.findOne(createActivityDto.responsableId, companyId);
    if (!targetUser) {
      throw new ForbiddenException('Usuario responsable no encontrado');
    }
    await this.assertResponsablePermitido(user, targetUser, companyId);
    return this.activitiesService.create(await this.propuestaAlCrear.resolver(createActivityDto, user, companyId), companyId);
  }

  @Get('summary')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  summary(@CurrentCompanyId() companyId: number | null) {
    return this.activitiesService.getSummary(companyId);
  }

  @Get('dispatch-board')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  async dispatchBoard(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (user.isSuperAdmin) {
      return this.activitiesService.getDispatchBoard(companyId);
    }
    if (this.hasTeamActivitiesScope(user)) {
      const scopeUsers = await this.usersService.findUsersForConsoleActivityScope();
      const allowedUserIds = scopeUsers.map((u: { id: number }) => u.id);
      return this.activitiesService.getDispatchBoard(companyId, allowedUserIds);
    }
    return this.activitiesService.getDispatchBoard(companyId, [user.id]);
  }

  @Get()
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  async findAll(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query() query: GetActivitiesQueryDto,
  ) {
    const { scope } = query;
    // Quién ve qué: dentro de cada actividad solo van las evidencias de quien mira y su gente.
    const autores = await this.visibilidad.autoresVisibles(user, companyId);

    if (scope === 'mine') {
      return this.activitiesService.findByResponsible(user.id, companyId, autores);
    }

    if (user.isSuperAdmin) {
      return this.activitiesService.findAll(query, companyId, autores);
    } else if (this.hasTeamActivitiesScope(user)) {
      // CEO / plataforma: company-wide; managers: subtree por managerId
      return this.activitiesService.findAllScoped(user, companyId, query, autores);
    } else {
      return this.activitiesService.findByResponsible(user.id, companyId, autores);
    }
  }

  @Get(':id')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  async findOne(
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user?: any,
  ) {
    const autores = await this.visibilidad.autoresVisibles(user, companyId);
    const actividad = await this.activitiesService.findOne(+id, companyId, autores);
    if (!puedeVerDetalleActividad(user, actividad as any)) {
      throw new ForbiddenException('Esta actividad no es tuya ni estás en su equipo');
    }
    return actividad;
  }

  @Get(':id/report')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  async report(
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
  ) {
    const result = await this.activitiesService.generateTicketReport(+id, companyId);
    if (!result) return res.status(404).send('Ticket no encontrado');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=reporte-ticket-${id}.pdf`);
    return res.send(result.pdf);
  }

  /** Acepta `versionEsperada` (edición simultánea): el 409 lo contesta `FiltroEdicionSimultanea` con su cuerpo completo. */
  @Patch(':id')
  @UseGuards(RbacGuard)
  @UseFilters(FiltroEdicionSimultanea)
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.HR_MANAGE] })
  async update(
    @Param('id') id: string,
    @Body() updateActivityDto: UpdateActivityDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    await this.activitiesService.assertPuedeCorregir(+id, user, companyId);
    if (updateActivityDto.responsableId != null) {
      const prev = await this.activitiesService.findOne(+id, companyId);
      if (prev && Number(prev.responsableId) !== Number(updateActivityDto.responsableId)) {
        const targetUser = await this.usersService.findOne(
          Number(updateActivityDto.responsableId),
          companyId,
        );
        if (!targetUser) {
          throw new ForbiddenException('Usuario responsable no encontrado');
        }
        await this.assertResponsablePermitido(user, targetUser, companyId);
      }
    }
    const actor = user?.id ? { id: user.id, nombre: user.nombre, email: user.email ?? null, roleKey: user.roleKey ?? null } : undefined;
    return this.activitiesService.update(+id, updateActivityDto, actor, companyId);
  }

  /** Cuánto tomó de verdad. Guard amplio a propósito: solo quien la ejecutó, lo decide el servicio. */
  @Post(':id/tiempo-dicho')
  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.CONSOLE_ADMIN,
    ],
  })
  decirTiempo(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { minutos?: number },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.activitiesService.decirTiempo(id, body?.minutos, user?.id ? { id: user.id } : undefined, companyId);
  }

  /**
   * Cancelar con motivo (mín. 10 caracteres). Guard amplio a propósito: quién puede (superiores de
   * quien la ejecuta, incluido un encargado sin ACTIVITIES_MANAGE) lo decide el servicio.
   */
  @Post(':id/cancelar')
  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.CONSOLE_ADMIN,
    ],
  })
  cancel(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { motivo?: string },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const actor = user?.id ? { id: user.id, nombre: user.nombre, email: user.email ?? null, roleKey: user.roleKey ?? null } : undefined;
    return this.activitiesService.cancel(id, body?.motivo, actor, companyId);
  }

  /** Ingeniero de campo: actualizar estatus de su propia OT (iniciar/finalizar). */
  @Patch(':id/execute')
  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.EVIDENCES_CREATE,
    ],
  })
  async executeOwn(
    @Param('id') id: string,
    @Body() body: { estatus?: string; fechaInicio?: string; fechaFinalizacion?: string },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const activity = await this.activitiesService.findOne(+id, companyId);
    if (!activity) throw new ForbiddenException('Actividad no encontrada');
    if (!user?.isSuperAdmin && activity.responsableId !== user.id) {
      throw new ForbiddenException('Solo puedes actualizar actividades asignadas a ti');
    }
    const allowed: UpdateActivityDto = {};
    if (body.estatus) allowed.estatus = body.estatus;
    if (body.fechaInicio) allowed.fechaInicio = body.fechaInicio;
    if (body.fechaFinalizacion) allowed.fechaFinalizacion = body.fechaFinalizacion;
    const actor = user?.id ? { id: user.id, nombre: user.nombre, email: user.email ?? null, roleKey: user.roleKey ?? null } : undefined;
    return this.activitiesService.update(+id, allowed, actor, companyId);
  }

  @Delete(':id')
  remove(
    @Param('id') id: string,
    @CurrentUser() user: { id?: number; email?: string | null },
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertBorradoDefinitivo(user, 'actividades');
    return this.activitiesService.remove(+id, companyId, Number(user?.id), user?.email ?? null);
  }

  /**
   * Mismo departamento, alcance de asignación (Luis → Antonio) o apoyo entre mandos.
   * El empleado sin coordinación no sale de su departamento.
   */
  private async assertResponsablePermitido(
    user: any,
    targetUser: {
      id: number;
      email?: string | null;
      departmentId?: number | null;
      roleKey?: string | null;
      managerId?: number | null;
    },
    companyId: number | null,
  ) {
    const actor: ActorAsignacion = {
      id: Number(user?.id),
      email: user?.email ?? null,
      roleKey: user?.roleKey ?? null,
      departmentId: user?.departmentId ?? null,
      isSuperAdmin: Boolean(user?.isSuperAdmin),
    };
    const target: DestinoAsignacion = {
      id: targetUser.id,
      email: targetUser.email ?? '',
      managerId: targetUser.managerId ?? null,
      departmentId: targetUser.departmentId ?? null,
      roleKey: targetUser.roleKey ?? null,
    };
    const roster = await this.usersService.listAssignmentRoster(companyId);
    if (!puedeDejarActividadA(actor, target, roster)) {
      throw new ForbiddenException(mensajeAsignacionDenegada(actor));
    }
  }

  /**
   * Determina si el usuario tiene scope de equipo para actividades.
   * Cubre tanto el modelo legacy (CONSOLE_ADMIN) como v2 (roleKey de manager).
   */
  /** Gestión de actividades ajenas: mandos de operación, encargado de soporte o el permiso. */
  private puedeGestionarActividades(user: any): boolean {
    return puedeGestionarActividades(user);
  }

  private isOpsManager(user: any): boolean {
    return esGestorOperativo(user);
  }

  /** Vista de OT del equipo: managers OPS + ingeniero de soporte/NOC. */
  private hasTeamActivitiesScope(user: any): boolean {
    if (this.isOpsManager(user)) return true;
    return user?.roleKey === 'ing_soporte';
  }
}
