import type { Response } from 'express';
import { readFile, unlink } from 'node:fs/promises';
import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Param,
  Patch,
  Put,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { quienRevierteDe } from '../expenses/autorizacion-gasto.js';
import { ViaticosService } from './viaticos.service.js';
import { appSinSelectorDeActividad, exigirActividad } from '../asignaciones/acceso-asignar.js';
import { PERMISSIONS } from '../common/permissions.js';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { ExcelExportService } from '../common/excel-export.service.js';
import { COLUMNAS_VIATICOS } from '../common/excel/reportes.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { CreateViaticoDto } from './dto/create-viatico.dto.js';
import { AssignViaticoDto } from './dto/assign-viatico.dto.js';
import { AssignViaticoLoteDto } from './dto/assign-viatico-lote.dto.js';
import { UpdateViaticoDto } from './dto/update-viatico.dto.js';
import { ComprobarViaticoDto, SetViaticoRepartoDto } from './dto/viatico-reparto.dto.js';

@Controller('viatics')
@UseGuards(UrlAccessGuard)
export class ViaticosController {
  constructor(
    private readonly viaticosService: ViaticosService,
    private readonly excelExport: ExcelExportService,
  ) {}

  @Get()
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_VIEW, PERMISSIONS.VIATICS_MANAGE] })
  async findAll(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Query() query: PaginationQueryDto) {
    return this.viaticosService.findAll(user, query, companyId);
  }

  @Get('analytics')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_VIEW, PERMISSIONS.VIATICS_MANAGE] })
  analytics(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('projectId') projectId?: string,
  ) {
    return this.viaticosService.analytics(
      {
        from: from || undefined,
        to: to || undefined,
        projectId: projectId ? Number(projectId) : undefined,
      },
      user,
      companyId,
    );
  }

  @Get('report.pdf')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_VIEW, PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_EXPORT] })
  async reportPdf(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('projectId') projectId?: string,
    @Res() res?: Response,
  ) {
    const buffer = await this.viaticosService.reportPdf(
      {
        from: from || undefined,
        to: to || undefined,
        projectId: projectId ? Number(projectId) : undefined,
      },
      user?.nombre ?? null,
      user,
      companyId,
    );
    res!.header('Content-Type', 'application/pdf');
    res!.header(
      'Content-Disposition',
      `attachment; filename="viaticos-${from || 'inicio'}-${to || 'hoy'}.pdf"`,
    );
    return res!.send(buffer);
  }

  @Post()
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_CREATE] })
  @UseInterceptors(FileInterceptor('ticketEvidencia', { dest: getUploadSubdir(__dirname, 'viatics') }))
  create(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: CreateViaticoDto,
    @UploadedFile() file?: any,
    @Headers('user-agent') agente?: string,
  ) {
    if (!appSinSelectorDeActividad(agente)) exigirActividad(body.actividadId, [body.partes ?? []].flat().map((p: any) => p?.actividadId));
    const ticketEvidenciaUrl = file
      ? `/uploads/viatics/${file.filename}`
      : body.ticketEvidenciaUrl ?? body.comprobante ?? null;
    return this.viaticosService.create(
      {
        usuarioId: (() => {
          const elevated =
            user.isSuperAdmin ||
            user.permissions?.includes(PERMISSIONS.VIATICS_MANAGE) ||
            user.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN);
          return elevated && body.usuarioId ? Number(body.usuarioId) : user.id;
        })(),
        actividadId: body.actividadId ? Number(body.actividadId) : null,
        projectId: body.projectId ? Number(body.projectId) : null,
        vehicleId: body.vehicleId ? Number(body.vehicleId) : null,
        destino: body.destino,
        proyectoId: body.proyectoId,
        servicioClienteId: body.servicioClienteId,
        foraneo: body.foraneo,
        categoria: body.categoria,
        montoSolicitado: Number(body.montoSolicitado),
        motivo: body.motivo ?? body.concepto,
        ticketEvidenciaUrl,
        estatus: 'Pendiente',
        partes: body.partes,
      },
      user,
      companyId,
    );
  }

  /**
   * Asigna el mismo viático a varias personas y/o varias actividades de una vez:
   * la cuadrilla que sale el lunes a cubrir la semana. `montoPorPersona` es lo
   * que recibe cada beneficiario, no el total del lote.
   */
  @Post('assign/lote')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  assignLote(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: AssignViaticoLoteDto,
  ) {
    exigirActividad(body.actividadIds);
    return this.viaticosService.assignLote(
      {
        usuarioIds: body.usuarioIds,
        actividadIds: body.actividadIds,
        projectId: body.projectId ?? null,
        vehicleId: body.vehicleId ?? null,
        categoria: body.categoria,
        montoPorPersona: Number(body.montoPorPersona),
        motivo: body.motivo,
        desde: body.desde,
        hasta: body.hasta,
        destino: body.destino,
        proyectoId: body.proyectoId,
        servicioClienteId: body.servicioClienteId,
        foraneo: body.foraneo,
      },
      user,
      companyId,
    );
  }

  /** Asigna viático a un usuario para actividad/proyecto (sin evidencia previa). */
  @Post('assign')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  assign(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: AssignViaticoDto,
  ) {
    if (!body.usuarioId) {
      throw new BadRequestException('Debes indicar el usuario beneficiario');
    }
    exigirActividad(body.actividadId, (body.partes ?? []).map((p) => p.actividadId));
    return this.viaticosService.assign(
      {
        usuarioId: Number(body.usuarioId),
        actividadId: body.actividadId ? Number(body.actividadId) : null,
        projectId: body.projectId ? Number(body.projectId) : null,
        vehicleId: body.vehicleId ? Number(body.vehicleId) : null,
        destino: body.destino,
        proyectoId: body.proyectoId,
        servicioClienteId: body.servicioClienteId,
        foraneo: body.foraneo,
        categoria: body.categoria,
        montoSolicitado: Number(body.montoSolicitado),
        motivo: body.motivo ?? body.concepto,
        partes: body.partes,
      },
      user,
      companyId,
    );
  }

  /**
   * Reparte el costo de un viático entre varias actividades.
   *
   * Vive aparte del alta porque el reparto se decide cuando se sabe qué visitas
   * cubrió el viaje —a veces al volver—, y porque el alta con ticket viaja en
   * `multipart`, donde una lista anidada no sobrevive.
   *
   * Mismos permisos que crear un viático: quien lo pidió sabe entre qué
   * actividades repartirlo. El servicio impide tocar los de terceros a quien no
   * administra viáticos.
   */
  @Put(':id/reparto')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_CREATE] })
  setReparto(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: SetViaticoRepartoDto,
  ) {
    return this.viaticosService.setReparto(+id, body.partes, user, companyId);
  }

  /** Comprueba el anticipo con tickets y deja el saldo a favor o en contra. */
  @Patch(':id/comprobar')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_CREATE] })
  @UseInterceptors(FileInterceptor('ticketEvidencia', { dest: getUploadSubdir(__dirname, 'viatics') }))
  async comprobar(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: ComprobarViaticoDto,
    @UploadedFile() file?: any,
  ) {
    const foto = file?.path ? await readFile(file.path).catch(() => undefined) : undefined;
    try {
      return await this.viaticosService.comprobar(
        +id,
        {
          montoComprobado: body.montoComprobado,
          ticketEvidenciaUrl: file ? `/uploads/viatics/${file.filename}` : body.ticketEvidenciaUrl,
          nota: body.nota,
          foto,
        },
        user,
        companyId,
      );
    } catch (e) {
      // No se registró nada: la foto no se queda suelta en el servidor.
      if (file?.path) await unlink(file.path).catch(() => undefined);
      throw e;
    }
  }

  @Get('export/:format')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.VIATICS_EXPORT] })
  async export(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('format') format: string,
    @Res() res: Response,
  ) {
    if (format !== 'xlsx') {
      throw new BadRequestException('Solo se permite format=xlsx. CSV/JSON están deshabilitados.');
    }
    const result = await this.viaticosService.findAll(user, undefined, companyId);
    const data: any[] = Array.isArray(result) ? result : (result as any).data;
    const buffer = await this.excelExport.exportarReporte({
      titulo: 'Viáticos',
      subtitulo: 'Solicitudes y asignaciones visibles según tu rol',
      hoja: 'Viáticos',
      columnas: COLUMNAS_VIATICOS,
      filas: data ?? [],
      generadoPor: user?.nombre ?? null,
      hojaInformacion: true,
    });
    res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment('viaticos.xlsx');
    return res.send(buffer);
  }

  @Post('import')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.VIATICS_IMPORT] })
  @UseInterceptors(FileInterceptor('file'))
  async import(
    @UploadedFile() _file: any,
    @Res() res: Response,
    @CurrentCompanyId() companyId: number | null,
  ) {
    try {
      this.viaticosService.importMany([{ _disabled: true }], companyId);
    } catch (err) {
      if (err instanceof BadRequestException) {
        return res.status(HttpStatus.BAD_REQUEST).json({
          message:
            'Importación masiva de viáticos deshabilitada — usa el flujo de solicitud con evidencia.',
        });
      }
      throw err;
    }
    return res.status(HttpStatus.BAD_REQUEST).json({
      message:
        'Importación masiva de viáticos deshabilitada — usa el flujo de solicitud con evidencia.',
    });
  }

  @Get(':id')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_VIEW, PERMISSIONS.VIATICS_MANAGE] })
  findOne(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.viaticosService.findOne(+id, user, companyId);
  }

  @Patch(':id/approve')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  approve(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { action?: 'approve' | 'reject'; note?: string; montoAprobado?: number | string },
  ) {
    const action = body.action === 'reject' ? 'reject' : 'approve';
    return this.viaticosService.approveOrReject(
      +id,
      user,
      action,
      body.note,
      companyId,
      body.montoAprobado,
    );
  }

  /**
   * Pagar genera la póliza: solo contabilidad, la gestora (coord_admin) y dirección, que son quienes
   * tienen `VIATICS_PAY`. Los coordinadores administran viáticos pero ya no los pagan (VI-07).
   */
  @Patch(':id/pagado')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_PAY, PERMISSIONS.CONTABILIDAD_MANAGE] })
  markPagado(
    @Param('id') _id: string,
    @CurrentUser() _user: any,
    @CurrentCompanyId() _companyId: number | null,
  ) {
    // Sin la evidencia de la transferencia no hay pago (Adam, 18-12-2026; auditoría 19-12): esta puerta marcaba
    // «Pagado» y levantaba la póliza sin comprobante. Se paga en `POST viatics/panel/:id/pagar`, que lo exige; las
    // dos apps y la mesa de la web ya van por ahí.
    throw new BadRequestException(
      'Para pagar un viático sube la evidencia de la transferencia en Gestión de viáticos: sin comprobante no se registra el pago.',
    );
  }

  /**
   * Corregir un viático. Administración (`viatics.manage`) cambia cualquiera, como siempre. Quien lo pidió corrige el
   * suyo —categoría, motivo, monto, comprobante o reparto— solo mientras siga pendiente y sin firmas (el servicio lo
   * revisa y contesta con el motivo).
   */
  @Patch(':id')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_CREATE] })
  @UseInterceptors(FileInterceptor('ticketEvidencia', { dest: getUploadSubdir(__dirname, 'viatics') }))
  update(
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: UpdateViaticoDto,
    @UploadedFile() file?: any,
    @CurrentUser() user?: { id?: number | null; isSuperAdmin?: boolean; permissions?: string[] },
  ) {
    const data: Record<string, unknown> = {};
    if (file) data.ticketEvidenciaUrl = `/uploads/viatics/${file.filename}`;
    if (body.ticketEvidenciaUrl !== undefined) data.ticketEvidenciaUrl = body.ticketEvidenciaUrl;
    if (body.comprobante !== undefined) data.ticketEvidenciaUrl = body.comprobante;
    if (body.motivo !== undefined || body.concepto !== undefined) {
      data.motivo = body.motivo ?? body.concepto;
    }
    if (body.montoSolicitado !== undefined) {
      data.montoSolicitado = Number(body.montoSolicitado);
    }
    if (body.categoria !== undefined) data.categoria = body.categoria;
    if (body.projectId !== undefined) {
      data.projectId = body.projectId ? Number(body.projectId) : null;
    }
    if (body.actividadId !== undefined) {
      data.actividadId = body.actividadId ? Number(body.actividadId) : null;
    }
    if (body.vehicleId !== undefined) {
      data.vehicleId = body.vehicleId ? Number(body.vehicleId) : null;
    }
    if (body.partes !== undefined) data.partes = body.partes;
    for (const k of ['destino', 'proyectoId', 'servicioClienteId', 'foraneo'] as const) if (body[k] !== undefined) data[k] = body[k];
    const gestor = Boolean(user?.isSuperAdmin || user?.permissions?.includes(PERMISSIONS.VIATICS_MANAGE));
    return gestor
      ? this.viaticosService.update(+id, data, companyId, user?.id ?? null)
      : this.viaticosService.updatePropio(+id, data, user?.id, companyId);
  }

  /**
   * Regresar una decisión (Adam, 20-12-2026): autorizado o rechazado vuelve a pendiente; pagado vuelve a autorizado
   * solo con el dueño, con contrapóliza y sin comprobantes. Motivo obligatorio.
   */
  @Post(':id/revertir')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  revertir(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { motivo?: string },
  ) {
    return this.viaticosService.revertirDecision(
      +id,
      quienRevierteDe(user, [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONTABILIDAD_MANAGE]),
      body?.motivo ?? '',
      companyId,
    );
  }

  /**
   * Cancelar un viático propio. Solo quien lo pidió, mientras siga pendiente y sin firmas. Borrado lógico con estado
   * «Cancelado»; queda en el historial y en la auditoría.
   */
  @Post(':id/cancelar')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_CREATE] })
  cancelar(
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: { id?: number | null },
    @Body() body?: { motivo?: string },
  ) {
    return this.viaticosService.cancelarPropio(+id, user?.id, companyId, body?.motivo);
  }
}
