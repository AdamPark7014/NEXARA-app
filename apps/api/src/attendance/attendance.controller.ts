import { Controller, Post, Body, Req, UseGuards, Get, Patch, Query, Res, Delete, Param, ParseIntPipe } from '@nestjs/common';
import type { Response } from 'express';
import { AttendanceService } from './attendance.service';
import { AttendanceHybridService } from './attendance-hybrid.service';
import { AttendanceJustificationsService } from './attendance-justifications.service';
import { CreateAttendanceDto } from './dto/create-attendance.dto';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { ExcelExportService } from '../common/excel-export.service.js';
import { COLUMNAS_ASISTENCIA_HIBRIDA } from '../common/excel/reportes.js';
import { workDateKey } from '../common/time/workday.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { armarEstadoJornada } from './estado-jornada.js';
import { listarTrabajandoSinJornada } from './trabajando-sin-jornada.js';

@Controller('attendance')
export class AttendanceController {
  constructor(
    private readonly attendanceService: AttendanceService,
    private readonly hybridService: AttendanceHybridService,
    private readonly excelExport: ExcelExportService,
    private readonly justifications: AttendanceJustificationsService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * ¿Puede la web checar ahora? Solo cuando dirección abrió la ventana temporal de la empresa. La pantalla
   * lo consulta para decidir si ofrece el formulario o el aviso «se checa desde la app».
   */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @Get('web-checkin')
  async webCheckin(@CurrentCompanyId() companyId: number | null, @Req() req: any) {
    if (companyId == null) return { abierta: false, hasta: null };
    // También vale la ventana que dirección le abrió solo a esta persona.
    const v = await this.attendanceService.ventanaWeb(companyId, new Date(), req?.user?.id ?? null);
    return { abierta: v.abierta, hasta: v.hasta ? v.hasta.toISOString() : null };
  }

  /**
   * Estado del candado para abrir la barrera al entrar (web/apps), no solo tras un 409.
   * GET /api/attendance/estado-jornada
   */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @Get('estado-jornada')
  async estadoJornada(@CurrentCompanyId() companyId: number | null, @Req() req: any) {
    const usuario = req?.user ?? null;
    const userId = Number(usuario?.id ?? 0);
    let jornadaAbierta = false;
    if (userId > 0) {
      try {
        const dia = await this.prisma.attendanceDay.findFirst({
          where: { userId, isOpen: true },
          select: { id: true },
        });
        jornadaAbierta = Boolean(dia);
      } catch {
        jornadaAbierta = false;
      }
    }
    const web =
      companyId == null
        ? { abierta: false, hasta: null as string | null }
        : await this.attendanceService.ventanaWeb(companyId, new Date(), userId || null);
    return armarEstadoJornada({
      usuario,
      jornadaAbierta,
      webCheckin: { abierta: web.abierta, hasta: web.hasta },
    });
  }

  /**
   * Solo lectura: quién tiene sesión de actividad abierta sin jornada abierta.
   * GET /api/attendance/trabajando-sin-entrada — Adam decide; no muta datos.
   */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  @Get('trabajando-sin-entrada')
  async trabajandoSinEntrada(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    if (companyId == null || soloSuAsistencia(req.user)) return { personas: [] as { userId: number; nombre: string }[] };
    const [sesiones, jornadas] = await Promise.all([
      this.prisma.activityWorkSession.findMany({
        where: { companyId, endedAt: null },
        select: { userId: true },
        take: 500,
      }),
      this.prisma.attendanceDay.findMany({
        where: { companyId, isOpen: true },
        select: { userId: true },
      }),
    ]);
    const ids = listarTrabajandoSinJornada(sesiones, jornadas, new Map()).map((p) => p.userId);
    if (!ids.length) return { personas: [] as { userId: number; nombre: string }[] };
    const gente = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, nombre: true },
    });
    const nombres = new Map(gente.map((u) => [u.id, u.nombre]));
    return { personas: listarTrabajandoSinJornada(sesiones, jornadas, nombres) };
  }

  /** Justificar la falta de un día (solo Christian): { userId, fecha: AAAA-MM-DD, motivo }. No crea checadas. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  @Post('justificaciones')
  justify(
    @Req() req: any,
    @Body() body: { userId?: number; fecha?: string; motivo?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.justifications.justify(this.actor(req), body, companyId);
  }

  /** Faltas justificadas de una persona (?userId&from&to); sin userId, las propias. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  @Get('justificaciones')
  listJustifications(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('userId') userId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.justifications.listForUser(this.actor(req), { userId, from, to }, companyId);
  }

  /** Quitar una falta justificada (solo Christian). */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  @Delete('justificaciones/:id')
  removeJustification(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.justifications.remove(this.actor(req), id, companyId);
  }

  /**
   * Intentos de checada que el servidor rechazó: quién, cuándo, desde dónde y por qué.
   * Filtros `?from&to&userId&motivo`. Cada quien ve a los suyos.
   */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ATTENDANCE_VIEW,
      PERMISSIONS.ATTENDANCE_MANAGE,
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.HR_MANAGE,
    ],
  })
  @Get('rechazos')
  rechazos(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('userId') userId?: string,
    @Query('motivo') motivo?: string,
  ) {
    return this.attendanceService.listarRechazos(
      this.actor(req),
      { from, to, userId, motivo },
      companyId,
    );
  }

  /**
   * Un jefe registra la checada de alguien de su equipo: `{ userId, type, timestamp?, motivo }`.
   * Es la salida de emergencia de «solo se checa desde la app» — teléfono roto, sin batería,
   * olvidado en casa. Queda quién la puso y por qué, y nace en REVISAR.
   */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ATTENDANCE_MANAGE,
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.HR_MANAGE,
    ],
  })
  @Post('registro-asistido')
  registroAsistido(
    @Req() req: any,
    @Body() body: { userId?: number; type?: string; timestamp?: string; motivo?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.attendanceService.registrarPorJefe(this.actor(req), body, companyId);
  }

  /** Qué se detiene y qué queda «No cumplida» si checa salida ahora. No registra nada. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  @Get('salida/riesgo')
  riesgoSalida(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    return this.attendanceService.riesgoSalida(Number(req.user?.id), companyId);
  }

  /** La propia persona, dentro de 10 minutos: el servicio lo revisa. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  @Post('salida/deshacer')
  deshacerMiSalida(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    return this.attendanceService.deshacerMiSalida(Number(req.user?.id), companyId);
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  @Get('salidas-deshechas')
  salidasDeshechas(
    @Req() req: any,
    @Query('userId') userId: string,
    @Query('fecha') fecha: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.attendanceService.salidasDeshechas(this.actor(req), { userId: Number(userId), fecha }, companyId);
  }

  /** Su jefe, dirección o RH, con motivo: el servicio lo revisa, como en el uniforme. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  @Post(':id/deshacer-salida')
  deshacerSalidaDe(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { motivo?: string },
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.attendanceService.deshacerSalidaDe(this.actor(req), id, body, companyId);
  }

  /** Qué correcciones puede hacer quien pregunta: web y apps enseñan solo esos botones. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_MANAGE] })
  @Get('correccion/permisos')
  permisosCorreccion(@Req() req: any) {
    return this.attendanceService.permisosCorreccion(this.actor(req));
  }

  /** Todo lo corregido en el día de una persona (horas, salidas deshechas, entradas quitadas, checadas puestas). */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_MANAGE] })
  @Get('correccion/bitacora')
  bitacoraDia(
    @Req() req: any,
    @Query('userId') userId: string,
    @Query('fecha') fecha: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.attendanceService.bitacoraDia(this.actor(req), { userId: Number(userId), fecha }, companyId);
  }

  /** Quitar una entrada mal puesta (y su salida si se confirma): dirección y RH, con motivo. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_MANAGE] })
  @Post(':id/quitar-entrada')
  quitarEntrada(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { motivo?: string; conSalida?: boolean },
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.attendanceService.quitarEntrada(this.actor(req), id, body, companyId);
  }

  private actor(req: any) {
    const u = req?.user ?? {};
    return {
      id: Number(u.id),
      email: u.email ?? null,
      roleKey: u.roleKey ?? null,
      isSuperAdmin: Boolean(u.isSuperAdmin),
      permissions: Array.isArray(u.permissions) ? u.permissions : [],
    };
  }

  /**
   * Corregir la hora de una checada: sólo dirección (CEO-equivalentes) y RH, con
   * motivo de al menos 10 caracteres. Queda el antes, el después y quién lo hizo.
   */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    // RH no tiene `attendance.manage` (su permiso es `hr.manage`); el servicio
    // vuelve a exigir que sea dirección o RH.
    anyPermissions: [PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_MANAGE],
  })
  @Patch(':id/correccion')
  correccion(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { timestamp?: string; motivo?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.attendanceService.corregirChecada(this.actor(req), id, body, companyId);
  }

  /**
   * Uniforme en la entrada: { ok: true | false | null }. Lo marcan sus jefes (organigrama y
   * despacho), dirección y RH al revisar la foto; nadie el suyo. El servicio lo vuelve a exigir.
   */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ATTENDANCE_VIEW,
      PERMISSIONS.ATTENDANCE_MANAGE,
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.HR_MANAGE,
    ],
  })
  @Patch(':id/uniforme')
  uniforme(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { ok?: boolean | null },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.attendanceService.marcarUniforme(this.actor(req), id, body, companyId);
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  @Post()
  async register(
    @Body() dto: CreateAttendanceDto,
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    // req.user.id debe estar disponible si usas JWT
    return this.attendanceService.register(dto, req.user?.id, req, companyId);
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  @Get('current')
  async current(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    const day = await this.attendanceService.getCurrentDay(req.user?.id, companyId);
    return day ?? null;
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  @Get('history')
  async history(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('date') date?: string,
  ) {
    return this.attendanceService.getHistory(req.user?.id, date, companyId);
  }

  /** Fotos y checadas de un colaborador — bandeja RRHH / ficha de persona. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.HR_MANAGE] })
  @Get('for-user')
  async forUser(
    @CurrentCompanyId() companyId: number | null,
    @Query('userId') userId?: string,
    @Query('limit') limit?: string,
  ) {
    const id = parseInt(userId || '', 10);
    const take = limit ? parseInt(limit, 10) : 20;
    return this.attendanceService.getPunchesForUser(id, take, companyId);
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  @Get('day')
  async day(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('date') date?: string,
  ) {
    return this.attendanceService.getDaySummary(req.user?.id, date, companyId);
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  @Get('range')
  async range(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.attendanceService.getRangeSummary(req.user?.id, from, to, companyId);
  }

  /**
   * Endpoint para obtener estadisticas jerarquicas de asistencia
   * Solo usuarios nivel 40+ pueden acceder
   */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  // RH (HR_VIEW) lo lee para el tablero de asistencias de toda la empresa (18-11-2026).
  // Entra quien ve la suya; de quién la ve lo decide el servicio, que a los demás les contesta 403 (29-12-2026).
  @RBAC({ anyPermissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.HR_VIEW] })
  @Get('hierarchy/range')
  async hierarchyRange(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('departmentId') departmentId?: string,
    @Query('scope') scope?: string,
  ) {
    const currentUser = req.user;
    return this.attendanceService.getHierarchyAttendanceRange(
      currentUser,
      from,
      to,
      departmentId ? parseInt(departmentId) : undefined,
      companyId,
      scope === 'subtree' ? 'subtree' : undefined,
    );
  }

  /**
   * Contraste honest ERP checador ↔ accesos Integra ACS.
   * No escribe fichajes: solo vincula por employeeNumber ↔ personId/personCode.
   */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ATTENDANCE_MANAGE,
      PERMISSIONS.ATTENDANCE_VIEW,
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.CONSOLE_ADMIN,
    ],
  })
  @Get('hybrid')
  async hybrid(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('date') date?: string,
    @Query('siteId') siteId?: string,
  ) {
    const canManage = Boolean(
      req.user?.isSuperAdmin ||
        req.user?.permissions?.includes(PERMISSIONS.ATTENDANCE_MANAGE) ||
        req.user?.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN),
    );
    const day = date || workDateKey(new Date());
    return this.hybridService.getHybridDay(req.user, day, companyId, {
      siteId: siteId ? parseInt(siteId, 10) : null,
      selfOnly: !canManage,
    });
  }

  /** Excel del contraste híbrido del día (ruta literal antes de params genéricos). */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.ATTENDANCE_MANAGE,
      PERMISSIONS.ATTENDANCE_VIEW,
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.CONSOLE_ADMIN,
    ],
  })
  @Get('hybrid/export.xlsx')
  async hybridExport(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('date') date?: string,
    @Query('siteId') siteId?: string,
    @Res() res?: Response,
  ) {
    const canManage = Boolean(
      req.user?.isSuperAdmin ||
        req.user?.permissions?.includes(PERMISSIONS.ATTENDANCE_MANAGE) ||
        req.user?.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN),
    );
    const day = date || workDateKey(new Date());
    const data = await this.hybridService.getHybridDay(req.user, day, companyId, {
      siteId: siteId ? parseInt(siteId, 10) : null,
      selfOnly: !canManage,
    });
    // Las columnas leen el item tal cual (`excel/reportes.ts`); solo se le añade el día.
    const rows = (data.items || []).map((item: any) => ({ ...item, fecha: data.date }));
    const resumen = data.summary ?? {};
    const buffer = await this.excelExport.exportarReporte({
      titulo: 'Asistencia híbrida · checador ERP ↔ accesos ACS',
      subtitulo: `Día ${day}`,
      hoja: 'Asistencia',
      columnas: COLUMNAS_ASISTENCIA_HIBRIDA,
      filas: rows,
      generadoPor: req.user?.nombre ?? null,
      filtros: [
        { etiqueta: 'Fecha', valor: day },
        { etiqueta: 'Sitio', valor: siteId ? `#${siteId}` : 'Todos' },
        { etiqueta: 'Alcance', valor: canManage ? 'Toda la empresa' : 'Solo mi registro' },
      ],
      notas: [
        `Vinculados: ${resumen.linked ?? 0} · Solo ERP: ${resumen.erpOnly ?? 0} · Solo ACS: ${resumen.acsOnly ?? 0} · Con alertas: ${resumen.withFlags ?? 0}`,
        'Las jornadas se miden en la zona horaria de la empresa; las duraciones están en formato [h]:mm.',
      ],
    });
    res!.header(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res!.header(
      'Content-Disposition',
      `attachment; filename="asistencia-hibrida-${day}.xlsx"`,
    );
    return res!.send(Buffer.from(buffer));
  }
}
