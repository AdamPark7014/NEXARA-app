import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  UnauthorizedException,
  ForbiddenException,
  ParseIntPipe,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileFieldsInterceptor, FilesInterceptor } from '../common/files/interceptores-subida.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import {
  ToolRequestsService,
  CreateToolRequestDto,
  UpdateToolRequestDto,
  CreateInventoryItemDto,
  UpdateInventoryItemDto,
  ReplaceInventoryItemDto,
  AssignKitItemDto,
  ReportKitEventDto,
  ResolveKitEventDto,
} from './tool-requests.service.js';
import { assertCanCreateToolLoan, assertCanManageTools, hasToolsManageAccess } from './tools-access.js';
import { assertBorradoDefinitivo } from '../common/borrado-definitivo.js';
import { BusquedaRapidaService } from './busqueda-rapida.service.js';
import { ResumenHerramientasService } from './resumen-herramientas.service.js';
import { AsignarHerramientaService, type AsignarHerramientaDto } from './asignar-herramienta.service.js';
import { MAX_FOTOS_EVIDENCIA, fotosDelCuerpo } from './evidencia-prestamo.js';

interface MulterFile {
  filename: string;
}

/** Los archivos que multer ya guardó en `uploads/tools`, como fotos de evidencia. */
function fotosSubidas(archivos?: MulterFile[]): Array<{ url: string }> {
  return (archivos ?? [])
    .map((f) => f?.filename)
    .filter(Boolean)
    .map((filename) => ({ url: `/uploads/tools/${filename}` }));
}

@Controller('tool-requests')
@UseGuards(RbacGuard)
export class ToolRequestsController {
  constructor(
    private readonly toolRequestsService: ToolRequestsService,
    private readonly busquedaRapidaService: BusquedaRapidaService,
    private readonly resumenHerramientas: ResumenHerramientasService,
    private readonly asignarHerramienta: AsignarHerramientaService,
  ) {}

  // ===== INVENTARIO INTELIGENTE =====

  @Get('inventory/search')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_REQUEST, PERMISSIONS.TOOLS_MANAGE] })
  async searchInventory(@Query('q') q: string, @CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.searchInventoryOptions(q || '', companyId);
  }

  /**
   * Búsqueda rápida de inventario (Almacén y Herramientas): una caja, también con lector.
   * Herramientas para todo el personal; artículos de almacén solo con `stock.view`
   * (`incluyeAlmacen` lo dice). Va antes de `:id` para que no la tome como id.
   */
  @Get('busqueda-rapida')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_REQUEST, PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.STOCK_VIEW] })
  async busquedaRapida(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('q') q?: string,
    @Query('tipo') tipo?: string,
    @Query('limite') limite?: string,
  ) {
    return this.busquedaRapidaService.buscar({ q, tipo, limite, usuario: user }, companyId);
  }

  /** Portada de Herramientas: cifras, lo que espera respuesta, lo que no ha vuelto y los kits. Va antes de `:id`. */
  @Get('resumen')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.TOOLS_INVENTORY] })
  async resumen(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.resumenHerramientas.resumen(user, companyId);
  }

  // Dirección ve todo sin administrar (Adam, 04-11-2026): leer pide `tools.inventory` o `tools.manage`.
  @Get('inventory')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.TOOLS_INVENTORY] })
  async getInventory(
    @Query('q') q?: string,
    @Query('includeRetired') includeRetired?: string,
    @CurrentCompanyId() companyId?: number | null,
  ) {
    const items = await this.toolRequestsService.getInventory(q, includeRetired === 'true', companyId);
    return this.resumenHerramientas.conPoseedor(items, companyId);
  }

  @Post('inventory')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'panoramicPhoto', maxCount: 1 },
      { name: 'serialPhoto', maxCount: 1 },
    ], { dest: 'uploads/tools' }),
  )
  async createInventoryItem(
    @CurrentUser() user: any,
    @Body() data: Partial<CreateInventoryItemDto>,
    @UploadedFiles() files?: { panoramicPhoto?: MulterFile[]; serialPhoto?: MulterFile[] },
    @CurrentCompanyId() companyId?: number | null,
  ) {
    const panoramicPhotoUrl = files?.panoramicPhoto?.[0]?.filename
      ? `/uploads/tools/${files.panoramicPhoto[0].filename}`
      : data.panoramicPhotoUrl;
    const serialPhotoUrl = files?.serialPhoto?.[0]?.filename
      ? `/uploads/tools/${files.serialPhoto[0].filename}`
      : data.serialPhotoUrl;

    if (!panoramicPhotoUrl || !serialPhotoUrl) {
      throw new ForbiddenException('Las fotos panorámica y de serie son obligatorias');
    }

    return this.toolRequestsService.createInventoryItem(
      {
        toolName: String(data.toolName || ''),
        model: String(data.model || ''),
        serialNumber: String(data.serialNumber || ''),
        panoramicPhotoUrl,
        serialPhotoUrl,
      },
      user.id,
      companyId,
    );
  }

  /**
   * Guarda el código calculado a las herramientas anteriores a la nomenclatura (las que
   * tienen `codigoInterno`/`barcode` vacíos). Es un paso explícito de quien gestiona el
   * inventario: los GET del inventario y del lector solo leen. Por lotes, idempotente.
   */
  @Post('inventory/codigos/completar')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async completarCodigosInventario(@CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.completarCodigosPendientes(companyId);
  }

  /**
   * La herramienta de una etiqueta escaneada y quién la tiene. Lo consultan el lector
   * USB del mostrador y la cámara de las apps. Va antes de `inventory/:id/label` para
   * que ninguna ruta con parámetro se la quede. La variante con `?code=` existe porque
   * un código con «/» no cabe en un segmento de ruta.
   */
  @Get('inventory/por-codigo')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.TOOLS_REQUEST, PERMISSIONS.TOOLS_VIEW] })
  async inventoryByCodeQuery(
    @CurrentUser() user: any,
    @Query('code') code: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.buscarHerramientaPorCodigo(
      code,
      { id: user.id, email: user.email, isSuperAdmin: user.isSuperAdmin, permissions: user.permissions },
      companyId,
    );
  }

  @Get('inventory/por-codigo/:code')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.TOOLS_REQUEST, PERMISSIONS.TOOLS_VIEW] })
  async inventoryByCode(
    @CurrentUser() user: any,
    @Param('code') code: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.buscarHerramientaPorCodigo(
      code,
      { id: user.id, email: user.email, isSuperAdmin: user.isSuperAdmin, permissions: user.permissions },
      companyId,
    );
  }

  /** Etiqueta PDF o ZPL para impresora térmica. */
  @Get('inventory/:id/label')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async inventoryLabel(
    @Param('id') id: string,
    @Query('format') format: string | undefined,
    @Res() res: Response,
    @CurrentCompanyId() companyId?: number | null,
  ) {
    const fmt = String(format || '').toLowerCase() === 'zpl' ? 'zpl' : 'pdf';
    const label = await this.toolRequestsService.getInventoryLabel(Number(id), fmt, companyId);
    res.setHeader('Content-Type', label.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${label.filename}"`);
    return res.send(label.body);
  }

  @Put('inventory/:id')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'panoramicPhoto', maxCount: 1 },
      { name: 'serialPhoto', maxCount: 1 },
    ], { dest: 'uploads/tools' }),
  )
  async updateInventoryItem(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() data: UpdateInventoryItemDto,
    @UploadedFiles() files?: { panoramicPhoto?: MulterFile[]; serialPhoto?: MulterFile[] },
    @CurrentCompanyId() companyId?: number | null,
  ) {
    const patch: UpdateInventoryItemDto = {
      ...data,
      panoramicPhotoUrl: files?.panoramicPhoto?.[0]?.filename
        ? `/uploads/tools/${files.panoramicPhoto[0].filename}`
        : data.panoramicPhotoUrl,
      serialPhotoUrl: files?.serialPhoto?.[0]?.filename
        ? `/uploads/tools/${files.serialPhoto[0].filename}`
        : data.serialPhotoUrl,
    };

    return this.toolRequestsService.updateInventoryItem(parseInt(id, 10), patch, user.id, companyId);
  }

  /** Borrar la herramienta del inventario para siempre: solo nivel alto (Christian, Getzemani, Adam). */
  @Delete('inventory/:id')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.TOOLS_INVENTORY] })
  async eliminarHerramienta(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertBorradoDefinitivo(user, 'herramientas del inventario');
    return this.toolRequestsService.eliminarHerramientaDefinitiva(id, user?.id ?? null, companyId);
  }

  @Post('inventory/:id/replace')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'panoramicPhoto', maxCount: 1 },
      { name: 'serialPhoto', maxCount: 1 },
    ], { dest: 'uploads/tools' }),
  )
  async replaceInventoryItem(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() data: Partial<ReplaceInventoryItemDto>,
    @UploadedFiles() files?: { panoramicPhoto?: MulterFile[]; serialPhoto?: MulterFile[] },
    @CurrentCompanyId() companyId?: number | null,
  ) {
    const panoramicPhotoUrl = files?.panoramicPhoto?.[0]?.filename
      ? `/uploads/tools/${files.panoramicPhoto[0].filename}`
      : data.panoramicPhotoUrl;
    const serialPhotoUrl = files?.serialPhoto?.[0]?.filename
      ? `/uploads/tools/${files.serialPhoto[0].filename}`
      : data.serialPhotoUrl;

    if (!panoramicPhotoUrl || !serialPhotoUrl) {
      throw new ForbiddenException('Las fotos panorámica y de serie del reemplazo son obligatorias');
    }

    return this.toolRequestsService.replaceInventoryItem(
      parseInt(id, 10),
      {
        toolName: String(data.toolName || ''),
        model: String(data.model || ''),
        serialNumber: String(data.serialNumber || ''),
        panoramicPhotoUrl,
        serialPhotoUrl,
        retiredReason: data.retiredReason,
      },
      user.id,
      companyId,
    );
  }

  // ===== KIT / QUID =====

  @Get('kits/my')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async getMyKit(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.getMyKit(user.id, companyId);
  }

  @Get('kits/users')
  // RH también asigna actividades (Adam, 24-12-2026): ve el kit de la persona a la que asigna.
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.HR_MANAGE] })
  async getUsersKit(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('userId') userId?: string,
  ) {
    return this.toolRequestsService.getUsersKit(
      {
        id: user.id,
        email: user.email,
        isSuperAdmin: user.isSuperAdmin,
        roleKey: user.roleKey,
        permissions: user.permissions,
      },
      userId ? parseInt(userId, 10) : undefined,
      companyId,
    );
  }

  /** A quién se le puede asignar kit. El selector usaba «a quién le asigno actividades», y al encargado le salía vacío. */
  @Get('kits/personas')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async personasParaKit(@CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.personasParaKit(companyId);
  }

  @Post('kits/assign')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async assignKitItem(
    @CurrentUser() user: any,
    @Body() data: AssignKitItemDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.assignKitItem(
      {
        ...data,
        dueReturnDate: data.dueReturnDate ? new Date(data.dueReturnDate) : undefined,
      },
      {
        id: user.id,
        email: user.email,
        isSuperAdmin: user.isSuperAdmin,
        permissions: user.permissions,
      },
      companyId,
    );
  }

  /** Sacarla del kit de alguien: vuelve al almacén y queda disponible. */
  @Post('kits/:assignmentId/regresar')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async regresarKit(
    @CurrentUser() user: any,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.regresarKit(
      assignmentId,
      { id: user.id, email: user.email, isSuperAdmin: user.isSuperAdmin, permissions: user.permissions },
      companyId,
    );
  }

  // ===== REVISIÓN PERIÓDICA DEL KIT =====

  /** Kits con revisión vencida (o por vencer con `porVencer=true`). */
  @Get('kits/inspecciones/pendientes')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async kitsPorInspeccionar(
    @CurrentCompanyId() companyId: number | null,
    @Query('porVencer') porVencer?: string,
  ) {
    return this.toolRequestsService.kitsPorInspeccionar(companyId, {
      incluirPorVencer: porVencer === 'true',
    });
  }

  /** Cada cuántos días se revisa este kit. 0 o vacío = sin revisión periódica. */
  @Put('kits/:assignmentId/inspeccion-programada')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async programarInspeccion(
    @CurrentUser() user: any,
    @Param('assignmentId') assignmentId: string,
    @Body() data: { inspeccionCadaDias?: number | null },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.programarInspeccionKit(
      parseInt(assignmentId, 10),
      data?.inspeccionCadaDias,
      { id: user.id, isSuperAdmin: user.isSuperAdmin, permissions: user.permissions },
      companyId,
    );
  }

  /**
   * «Revisar kit»: estado, notas y fotos. Recorre la próxima revisión.
   *
   * Acepta las fotos como archivos (`multipart/form-data`, campo `fotos`) o como una
   * lista de URLs ya subidas. Las apps mandan archivos; la web, lo que tenga.
   */
  @Post('kits/:assignmentId/inspeccion')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  @UseInterceptors(FilesInterceptor('fotos', 8, { dest: 'uploads/kits' }))
  async registrarInspeccion(
    @CurrentUser() user: any,
    @Param('assignmentId') assignmentId: string,
    @Body() data: { estado?: string; notas?: string; fotos?: unknown },
    @UploadedFiles() archivos?: MulterFile[],
    @CurrentCompanyId() companyId?: number | null,
  ) {
    const subidas = (archivos ?? [])
      .map((f) => f?.filename)
      .filter(Boolean)
      .map((filename) => ({ url: `/uploads/kits/${filename}` }));
    // Con multipart, `fotos` del body llega como texto: se descarta si no es una lista.
    const delBody = Array.isArray(data?.fotos) ? data.fotos : [];

    return this.toolRequestsService.registrarInspeccionKit(
      parseInt(assignmentId, 10),
      { ...data, fotos: [...delBody, ...subidas] },
      { id: user.id, isSuperAdmin: user.isSuperAdmin, permissions: user.permissions },
      companyId,
    );
  }

  @Get('kits/:assignmentId/inspecciones')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async listarInspecciones(
    @CurrentUser() user: any,
    @Param('assignmentId') assignmentId: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.listarInspeccionesKit(
      parseInt(assignmentId, 10),
      { id: user.id, isSuperAdmin: user.isSuperAdmin, permissions: user.permissions },
      companyId,
    );
  }

  @Post('kits/:assignmentId/report')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async reportKitEvent(
    @CurrentUser() user: any,
    @Param('assignmentId') assignmentId: string,
    @Body() data: ReportKitEventDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.reportKitEvent(
      parseInt(assignmentId, 10),
      data,
      {
        id: user.id,
        isSuperAdmin: user.isSuperAdmin,
        permissions: user.permissions,
      },
      companyId,
    );
  }

  @Post('kits/events/:eventId/resolve')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async resolveKitEvent(
    @CurrentUser() user: any,
    @Param('eventId') eventId: string,
    @Body() data: ResolveKitEventDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.resolveKitEvent(
      parseInt(eventId, 10),
      data,
      {
        id: user.id,
        isSuperAdmin: user.isSuperAdmin,
        permissions: user.permissions,
      },
      companyId,
    );
  }

  // ===== RECOLECCIÓN EN ALMACÉN =====

  /** Mis actividades abiertas: el selector «¿para qué OT?» del formulario. */
  @Get('mis-actividades')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_REQUEST, PERMISSIONS.TOOLS_VIEW] })
  async misActividades(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.actividadesParaSolicitud(user.id, companyId);
  }

  /** «¿Para qué es?»: proyecto, servicio u operativo, con los proyectos y clientes que se pueden elegir. */
  @Get('destinos')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_REQUEST, PERMISSIONS.TOOLS_VIEW] })
  async destinos(@CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.destinosParaSolicitud(companyId);
  }

  /** Lo que el almacén tiene pendiente de entregar. */
  @Get('pickup/pendientes')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async pickupPendientes(@CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.pendientesDeRecoleccion(companyId);
  }

  /** El almacén teclea el código y ve qué entregar y a quién. */
  @Get('pickup/:code')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async pickupPorCodigo(
    @Param('code') code: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.buscarPorPickupCode(code, companyId);
  }

  // Crear solicitud de herramienta
  @Post()
  @RBAC({ permissions: [PERMISSIONS.TOOLS_REQUEST] })
  async create(
    @CurrentUser() user: any,
    @Body() data: CreateToolRequestDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertCanCreateToolLoan(user);
    // El usuario solo puede crear solicitudes para sí mismo
    if (data.usuarioId !== user.id) {
      throw new UnauthorizedException('No puedes crear solicitudes para otros usuarios');
    }
    return this.toolRequestsService.create(data, companyId, user);
  }

  /** Asignar una o varias sin que las pidan: nacen aprobadas, con código para recogerlas. */
  @Post('asignar')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async asignar(@CurrentUser() user: any, @Body() data: AsignarHerramientaDto, @CurrentCompanyId() companyId: number | null) {
    return this.asignarHerramienta.asignar(data ?? {}, { id: user.id, nombre: user.nombre, email: user.email }, companyId);
  }

  /** Quien la trae comprueba que la usó: fotos (`fotos`) y una nota opcional. */
  @Post(':id/comprobar')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  @UseInterceptors(FilesInterceptor('fotos', MAX_FOTOS_EVIDENCIA, { dest: 'uploads/tools' }))
  async comprobar(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() data: { nota?: string; fotos?: unknown } | undefined,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFiles() archivos?: MulterFile[],
  ) {
    return this.asignarHerramienta.comprobar(id, user.id, { nota: data?.nota, fotos: [...fotosDelCuerpo(data?.fotos), ...fotosSubidas(archivos)] }, companyId);
  }

  // Obtener todas las solicitudes (admin/superadmin)
  @Get()
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.TOOLS_INVENTORY] })
  async findAll(
    @CurrentUser() user: any,
    @Query() query: PaginationQueryDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.findAll(user, query, companyId);
  }

  // Obtener solicitudes del usuario actual
  @Get('my-requests')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async getMyRequests(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.findByUser(user.id, companyId);
  }

  // Obtener solicitudes por usuario (admin)
  @Get('user/:id')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async findByUser(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.findByUser(parseInt(id, 10), companyId);
  }

  // Obtener solicitudes por estado
  @Get('status/:status')
  @RBAC({ anyPermissions: [PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.TOOLS_INVENTORY] })
  async findByStatus(@Param('status') status: string, @CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.findByStatus(status as any, companyId);
  }

  // Obtener herramientas activas del usuario
  @Get('my-active')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async getMyActive(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.findActiveByUser(user.id, companyId);
  }

  // Obtener estadísticas del usuario
  @Get('my-stats')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async getMyStats(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.getStatsByUser(user.id, companyId);
  }

  // Obtener estadísticas por usuario (admin)
  @Get('stats/:id')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async getUserStats(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.getStatsByUser(parseInt(id, 10), companyId);
  }

  // Obtener solicitud por ID
  @Get(':id')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async findById(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const request = await this.toolRequestsService.findById(parseInt(id, 10), companyId);
    
    if (!request) {
      throw new ForbiddenException('Solicitud no encontrada');
    }
    
    // Manager = Christian/Iván (email o TOOLS_MANAGE). CONSOLE_ADMIN solo no basta.
    const isAdmin = hasToolsManageAccess(user?.email, user?.permissions);
    if (!isAdmin && request.usuarioId !== user.id) {
      throw new UnauthorizedException('No tienes permiso para ver esta solicitud');
    }
    
    return request;
  }

  // Actualizar solicitud
  @Put(':id')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async update(
    @Param('id') id: string,
    @Body() data: UpdateToolRequestDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.update(parseInt(id, 10), data, companyId);
  }

  // Aprobar solicitud
  @Post(':id/approve')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async approve(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertCanManageTools(user?.email);
    return this.toolRequestsService.approve(parseInt(id, 10), user.id, companyId, user?.email);
  }

  /**
   * Entregar herramienta. Con código de recolección hay que teclearlo.
   *
   * Lleva las fotos de cómo sale («antes») como archivos (`multipart/form-data`, campo `fotos`)
   * o como lista de URLs ya subidas. Las apps anteriores al 21-11 mandan JSON sin fotos y siguen
   * entregando: el préstamo queda marcado «sin foto de entrega».
   */
  @Post(':id/deliver')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  @UseInterceptors(FilesInterceptor('fotos', MAX_FOTOS_EVIDENCIA, { dest: 'uploads/tools' }))
  async deliver(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() data: { pickupCode?: string; recogidaPorId?: number | string; fotos?: unknown } | undefined,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFiles() archivos?: MulterFile[],
  ) {
    assertCanManageTools(user?.email);
    const recogidaPorId = Number(data?.recogidaPorId);
    return this.toolRequestsService.deliver(parseInt(id, 10), companyId, {
      pickupCode: data?.pickupCode,
      recogidaPorId: Number.isInteger(recogidaPorId) && recogidaPorId > 0 ? recogidaPorId : undefined,
      managerEmail: user?.email,
      entregadoPorId: user?.id ?? null,
      fotos: [...fotosDelCuerpo(data?.fotos), ...fotosSubidas(archivos)],
    });
  }

  /**
   * Recibir la herramienta de vuelta: en qué estado llega (`condicion`), qué le pasó y las fotos
   * de «después» (campo `fotos`, igual que al entregar).
   */
  @Post(':id/return')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  @UseInterceptors(FilesInterceptor('fotos', MAX_FOTOS_EVIDENCIA, { dest: 'uploads/tools' }))
  async return(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() data: { damageDescription?: string; damagePhotoUrl?: string; condicion?: string; fotos?: unknown } | undefined,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFiles() archivos?: MulterFile[],
  ) {
    return this.toolRequestsService.return(
      parseInt(id, 10),
      data?.damageDescription,
      data?.damagePhotoUrl,
      companyId,
      {
        condicion: data?.condicion,
        fotos: [...fotosDelCuerpo(data?.fotos), ...fotosSubidas(archivos)],
        recibidoPorId: user?.id ?? null,
      },
    );
  }

  // Rechazar solicitud
  @Post(':id/reject')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async reject(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() data: { adminNotes: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertCanManageTools(user?.email);
    return this.toolRequestsService.reject(
      parseInt(id, 10),
      user.id,
      data.adminNotes,
      companyId,
      user?.email,
    );
  }

  /** Quien la pidió se arrepiente antes de que le contesten. No se borra: queda cerrada y dice quién la canceló. */
  @Post(':id/cancelar')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_REQUEST] })
  async cancelar(@CurrentUser() user: any, @Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.toolRequestsService.cancelarPropia(parseInt(id, 10), user.id, companyId);
  }

  /** «Otra fecha» en una solicitud y «Renovar» en una herramienta que ya anda fuera. */
  @Post(':id/mover-devolucion')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async moverDevolucion(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() data: { dia?: string } | undefined,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.moverDevolucion(id, data?.dia, { id: user.id, email: user.email }, companyId);
  }

  /** «Avisarle»: recordatorio a quien trae la herramienta. */
  @Post(':id/recordar')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async recordarDevolucion(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.recordarDevolucion(id, { email: user.email }, companyId);
  }

  // Eliminar solicitud: borrado definitivo, solo nivel alto (Adam, 20-12-2026).
  @Delete(':id')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async delete(@CurrentUser() user: any, @Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    assertBorradoDefinitivo(user, 'solicitudes de herramienta');
    return this.toolRequestsService.delete(parseInt(id, 10), companyId);
  }

  // ===== RENOVACIONES =====

  // Solicitar renovación de herramienta
  @Post(':id/renewal-request')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async requestRenewal(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() data: { newReturnDate: Date; renewalReason?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.requestRenewal(
      {
        toolRequestId: parseInt(id, 10),
        newReturnDate: new Date(data.newReturnDate),
        renewalReason: data.renewalReason,
      },
      user.id,
      companyId,
    );
  }

  // Obtener renovaciones pendientes (admin)
  @Get('renewals/pending')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async getPendingRenewals(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.findRenewals(undefined, 'PENDING', {
      id: user.id,
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
      permissions: user.permissions,
      departmentId: user.departmentId,
    }, companyId);
  }

  // Obtener renovaciones de una herramienta
  @Get('renewals/by-tool/:toolId')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async getRenewalsByTool(
    @CurrentUser() user: any,
    @Param('toolId') toolId: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.toolRequestsService.findRenewals(parseInt(toolId, 10), undefined, {
      id: user.id,
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
      permissions: user.permissions,
      departmentId: user.departmentId,
    }, companyId);
  }

  // Aprobar renovación
  @Post('renewals/:renewalId/approve')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async approveRenewal(
    @CurrentUser() user: any,
    @Param('renewalId') renewalId: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertCanManageTools(user?.email);
    return this.toolRequestsService.approveRenewal(
      parseInt(renewalId, 10),
      {
        id: user.id,
        email: user.email,
        isSuperAdmin: user.isSuperAdmin,
        permissions: user.permissions,
        departmentId: user.departmentId,
      },
      companyId,
    );
  }

  // Rechazar renovación
  @Post('renewals/:renewalId/reject')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async rejectRenewal(
    @CurrentUser() user: any,
    @Param('renewalId') renewalId: string,
    @Body() data: { reason: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertCanManageTools(user?.email);
    return this.toolRequestsService.rejectRenewal(
      parseInt(renewalId, 10),
      {
        id: user.id,
        email: user.email,
        isSuperAdmin: user.isSuperAdmin,
        permissions: user.permissions,
        departmentId: user.departmentId,
      },
      data.reason,
      companyId,
    );
  }

  // ===== NOTIFICACIONES =====

  // Obtener notificaciones del usuario
  @Get('notifications/my')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async getMyNotifications(@CurrentUser() user: any) {
    return this.toolRequestsService.getUserNotifications(user.id);
  }

  // Marcar notificación como leída
  @Put('notifications/:notificationId/read')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_VIEW] })
  async markNotificationAsRead(@Param('notificationId') notificationId: string) {
    return this.toolRequestsService.markNotificationAsRead(parseInt(notificationId, 10));
  }

  // Verificar herramientas próximas a vencer (cron job endpoint)
  @Post('check-expiring')
  @RBAC({ permissions: [PERMISSIONS.TOOLS_MANAGE] })
  async checkExpiringTools() {
    const count = await this.toolRequestsService.checkExpiringTools();
    return {
      message: `Se verificaron herramientas próximas a vencer`,
      notificationsCreated: count,
    };
  }}