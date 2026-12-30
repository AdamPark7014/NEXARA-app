import type { Response } from 'express';
import {
  Controller,
  NotFoundException,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  ForbiddenException,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { ExpensesService } from './expenses.service.js';
import { leerDatosDelPago } from './datos-del-pago.js';
import { motivoParaNoAutorizar, puedeRegresarGasto, quienRevierteDe, type QuienAutoriza } from './autorizacion-gasto.js';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';

/** Dirección para el tope de $5,000: el CEO (por rol o correo) y super admin. Antes solo contaba super admin. */
function quienAutorizaDe(user: any): QuienAutoriza {
  return {
    id: user?.id,
    esDireccion: Boolean(user?.isSuperAdmin || user?.roleKey === 'ceo' || isCeoEquivalentEmail(user?.email)),
  };
}

/**
 * Cada gasto pendiente dice si quien mira lo puede autorizar (auditoría 19-12), con las mismas reglas que al
 * autorizar: así la pantalla no enseña «Autorizar» a quien el servidor se lo va a negar.
 */
function conDecision(resultado: any, user: any) {
  const gestor = Boolean(user?.isSuperAdmin || user?.permissions?.includes(PERMISSIONS.CONTABILIDAD_MANAGE));
  const quien = quienAutorizaDe(user);
  const marcar = (g: any) => {
    if (!g) return g;
    // Corrección (20-12-2026): autorizado, rechazado o pagado dice si quien mira puede regresar la decisión.
    if (['Aprobado', 'Rechazado', 'Pagado'].includes(g.estatusPago)) return { ...g, puedeRegresar: puedeRegresarGasto(g, user) };
    if (g.estado !== 'Pendiente') return g;
    const motivo = gestor ? motivoParaNoAutorizar(g, quien) : 'Necesitas permiso de contabilidad.';
    return { ...g, puedeAutorizar: !motivo, motivoNoAutorizar: motivo };
  };
  if (Array.isArray(resultado)) return resultado.map(marcar);
  if (resultado && Array.isArray(resultado.data)) return { ...resultado, data: resultado.data.map(marcar) };
  return resultado;
}
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { CreateExpenseDto } from './dto/create-expense.dto.js';
import { UpdateExpenseDto } from './dto/update-expense.dto.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { getUploadSubdir } from '../common/upload-paths.js';

@Controller('expenses')
@UseGuards(UrlAccessGuard)
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Get('analytics')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_VIEW] })
  analytics(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const departmentId = user.isSuperAdmin || user.permissions?.includes(PERMISSIONS.CONTABILIDAD_MANAGE)
      ? undefined
      : user.departmentId;
    return this.expensesService.analytics({ from, to }, departmentId, companyId);
  }

  @Get('report.pdf')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_VIEW] })
  async reportPdf(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Res() res?: Response,
  ) {
    const departmentId = user.isSuperAdmin || user.permissions?.includes(PERMISSIONS.CONTABILIDAD_MANAGE)
      ? undefined
      : user.departmentId;
    const buffer = await this.expensesService.reportPdf(
      { from, to },
      user?.nombre ?? null,
      departmentId,
      companyId,
    );
    res!.header('Content-Type', 'application/pdf');
    res!.header(
      'Content-Disposition',
      `attachment; filename="gastos-${from || 'inicio'}-${to || 'hoy'}.pdf"`,
    );
    return res!.send(buffer);
  }

  @Post()
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_VIEW] })
  @UseInterceptors(FileInterceptor('ticketEvidencia', { dest: getUploadSubdir(__dirname, 'expenses') }))
  create(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: CreateExpenseDto & Record<string, unknown>,
    @UploadedFile() file?: any,
  ) {
    const elevated =
      user.isSuperAdmin ||
      user.permissions?.includes(PERMISSIONS.CONTABILIDAD_MANAGE) ||
      user.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN);
    const usuarioId =
      elevated && body.usuarioId != null ? Number(body.usuarioId) : Number(user.id);

    const ticketEvidenciaUrl = file
      ? `/uploads/expenses/${file.filename}`
      : body.ticketEvidenciaUrl
        ? String(body.ticketEvidenciaUrl)
        : null;

    if (body.concepto && body.monto !== undefined) {
      return this.expensesService.createAdministrative({
        usuarioId,
        createdById: user.id,
        companyId,
        concepto: String(body.concepto),
        monto: Number(body.monto),
        categoria: body.categoria ? String(body.categoria) : undefined,
        esRecurrente: Boolean(body.esRecurrente === true || body.esRecurrente === 'true'),
        fecha: body.fecha ? String(body.fecha) : undefined,
        ticketEvidenciaUrl,
        actividadId: body.actividadId ? Number(body.actividadId) : undefined,
      });
    }
    if (!elevated && body.usuarioId != null && Number(body.usuarioId) !== Number(user.id)) {
      throw new ForbiddenException('Solo puedes crear tus propios gastos');
    }
    return this.expensesService.create({
      ...body,
      usuarioId,
      ticketEvidenciaUrl: ticketEvidenciaUrl || undefined,
      estatusPago: 'Pendiente',
    } as CreateExpenseDto);
  }

  @Get()
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_VIEW] })
  findAll(
    @CurrentUser() user: any,
    @Query() query: PaginationQueryDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const anotar = (r: any) => conDecision(r, user);
    if (
      user.isSuperAdmin ||
      user.permissions?.includes(PERMISSIONS.CONTABILIDAD_MANAGE) ||
      user.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN)
    ) {
      return this.expensesService.findAll(query, companyId).then(anotar);
    }
    return this.expensesService.findByDepartment(user.departmentId, query, companyId).then(anotar);
  }

  @Get(':id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_VIEW] })
  async findOne(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const gasto: any = await this.expensesService.findOne(+id, companyId);
    // Igual que la lista (auditoría 19-12): sin permiso de contabilidad, solo lo de tu área o lo tuyo.
    const gestor =
      user?.isSuperAdmin ||
      user?.permissions?.includes(PERMISSIONS.CONTABILIDAD_MANAGE) ||
      user?.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN);
    const propio = [gasto?.usuarioId, gasto?.createdById].some((v) => v != null && Number(v) === Number(user?.id));
    const deSuArea = user?.departmentId != null && Number(gasto?.usuario?.departmentId) === Number(user.departmentId);
    if (!gestor && !propio && !deSuArea) throw new NotFoundException('Gasto no encontrado');
    return gasto;
  }

  @Patch(':id/approve')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_MANAGE] })
  approve(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { action?: 'approve' | 'reject'; note?: string },
  ) {
    const action = body.action === 'reject' ? 'reject' : 'approve';
    return this.expensesService.approveOrReject(+id, action, body.note, user?.id, companyId, {
      quienAutoriza: quienAutorizaDe(user),
    });
  }

  /**
   * Regresar una decisión (Adam, 20-12-2026): autorizado o rechazado vuelve a pendiente; pagado vuelve a autorizado
   * solo con el dueño, con contrapóliza. Motivo obligatorio. Las reglas viven en `motivoParaNoRevertir`.
   */
  @Post(':id/revertir')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  revertir(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { motivo?: string },
  ) {
    return this.expensesService.revertirDecision(+id, quienRevierteDe(user, [PERMISSIONS.CONTABILIDAD_MANAGE]), body?.motivo ?? '', companyId);
  }

  /**
   * Marcar pagado. Opcional: `comprobante` (multipart), el PDF o la imagen de la transferencia — casi siempre llega
   * como archivo del banco, no como foto (Adam, 20-12-2026). También opcionales: `fechaPago` (AAAA-MM-DD), `formaPago`
   * y `referenciaPago`.
   */
  @Patch(':id/pagado')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_MANAGE] })
  @UseInterceptors(FileInterceptor('comprobante', { dest: getUploadSubdir(__dirname, 'expenses'), limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  markPagado(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFile() file?: any,
    @Body() body?: Record<string, unknown>,
  ) {
    if (file) {
      const nombre = String(file.originalname || '').toLowerCase();
      const tipo = String(file.mimetype || '');
      const valido = tipo === 'application/pdf' || tipo.startsWith('image/') || /\.(pdf|png|jpe?g|webp|heic)$/.test(nombre);
      if (!valido) throw new BadRequestException('El comprobante debe ser PDF o imagen');
    }
    const datos = leerDatosDelPago(body);
    return this.expensesService.markPagado(+id, user?.id, companyId, file ? `/uploads/expenses/${file.filename}` : undefined, datos);
  }

  /**
   * Corregir un gasto. Contabilidad (`contabilidad.manage`) cambia cualquiera, como siempre. Quien lo pidió corrige el
   * suyo —concepto, monto, categoría, fecha o comprobante— solo mientras siga pendiente y nadie lo haya tocado (el
   * servicio lo revisa y contesta con el motivo).
   */
  @Patch(':id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_VIEW] })
  @UseInterceptors(FileInterceptor('ticketEvidencia', { dest: getUploadSubdir(__dirname, 'expenses') }))
  update(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: UpdateExpenseDto & Record<string, unknown>,
    @UploadedFile() file?: any,
  ) {
    const gestor = Boolean(user?.isSuperAdmin || user?.permissions?.includes(PERMISSIONS.CONTABILIDAD_MANAGE));
    const ticketEvidenciaUrl = file
      ? `/uploads/expenses/${file.filename}`
      : body.ticketEvidenciaUrl
        ? String(body.ticketEvidenciaUrl)
        : undefined;

    const camposAdministrativos =
      body.concepto !== undefined ||
      body.monto !== undefined ||
      body.categoria !== undefined ||
      ticketEvidenciaUrl !== undefined;
    // Quien lo pidió también puede corregir solo la fecha o si es recurrente; contabilidad conserva su camino de siempre.
    const pidioAlgo = camposAdministrativos || body.fecha !== undefined || body.esRecurrente !== undefined;
    if (camposAdministrativos || !gestor) {
      if (!pidioAlgo) {
        throw new BadRequestException('Indica qué corregir: concepto, monto, categoría, fecha o comprobante.');
      }
      const cambios = {
        concepto: body.concepto ? String(body.concepto) : undefined,
        monto: body.monto !== undefined ? Number(body.monto) : undefined,
        categoria: body.categoria ? String(body.categoria) : undefined,
        esRecurrente:
          body.esRecurrente !== undefined
            ? Boolean(body.esRecurrente === true || body.esRecurrente === 'true')
            : undefined,
        fecha: body.fecha ? String(body.fecha) : undefined,
        ticketEvidenciaUrl,
      };
      return gestor
        ? this.expensesService.updateAdministrative(+id, cambios, companyId, user?.id ?? null)
        : this.expensesService.updatePropio(+id, cambios, user?.id, companyId);
    }
    const { estatusPago: _e, usuarioId: _u, ...safe } = body as UpdateExpenseDto & Record<string, unknown>;
    return this.expensesService.update(+id, safe as UpdateExpenseDto, companyId, user?.id ?? null);
  }

  /**
   * Cancelar un gasto propio. Solo quien lo pidió, mientras siga pendiente y sin que nadie lo haya tocado. Borrado
   * lógico con estado «Cancelado»; queda en el historial y en la auditoría.
   */
  @Post(':id/cancelar')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_VIEW] })
  cancelar(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
    @Body() body?: { motivo?: string },
  ) {
    return this.expensesService.cancelarPropio(+id, user?.id, companyId, body?.motivo);
  }

  @Delete(':id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONTABILIDAD_MANAGE] })
  remove(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.expensesService.remove(+id, user?.id, companyId);
  }
}
