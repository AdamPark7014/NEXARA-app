import type { Response } from 'express';
import {
  BadRequestException,
  ForbiddenException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { ModulePolicyService } from '../common/tenant/module-policy.service.js';
import { esSuperAdmin } from '../common/tenant/module-policy.js';
import { ControlNominaService } from './control-nomina.service.js';
import { NominaPagoService, type ArchivoComprobante } from './nomina-pago.service.js';
import { RecibosNominaService } from './recibos/recibos-nomina.service.js';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { nombreArchivoControl } from './control-nomina-excel.js';
import { respuestaSinMontos } from './control-nomina.js';
import { esContadoraNomina, esRhNomina } from './nomina-alcance.js';
import {
  AceptarSugeridosControlDto,
  ActualizarFilaControlDto,
  AjustarDiaControlDto,
  CrearDescuentoControlDto,
  ReabrirSemanaControlDto,
  SemanaControlDto,
} from './dto/control-nomina.dto.js';

/**
 * Control de nómina semanal (`/api/employee-payments/control-semanal`).
 *
 * Lectura/montos/edición de filas: contabilidad (CONTABILIDAD_*), RH (toda la plantilla) y la
 * contadora (finanzas@ / rol contabilidad) con alcance configurable. La política de módulo
 * `employee-payments` (p. ej. solo CEO en prod) no bloquea a RH ni a la contadora.
 * Cerrar/reabrir semana: solo CONTABILIDAD_MANAGE (dirección/contabilidad), no se amplía a RH.
 */
@Controller('employee-payments/control-semanal')
export class ControlNominaController {
  constructor(
    private readonly service: ControlNominaService,
    private readonly pagos: NominaPagoService,
    private readonly policy: ModulePolicyService,
    private readonly recibos: RecibosNominaService,
  ) {}

  private viewer(user: any) {
    return {
      id: Number(user?.id),
      roleKey: user?.roleKey ?? null,
      email: user?.email ?? null,
      isSuperAdmin: Boolean(user?.isSuperAdmin),
      permissions: Array.isArray(user?.permissions) ? (user.permissions as string[]) : [],
    };
  }

  private actor(user: any) {
    return { id: Number(user?.id) || 0, nombre: user?.nombre ?? null };
  }

  /** Qué puede hacer quien consulta: ver montos y editar. */
  private async acceso(user: any, companyId: number | null) {
    const permisos: string[] = Array.isArray(user?.permissions) ? user.permissions : [];
    const superAdmin = esSuperAdmin(user);
    const v = this.viewer(user);
    const rh = esRhNomina(v);
    const contadora = esContadoraNomina(v);
    const modulo =
      (await this.policy.puedeUsar('employee-payments', user, companyId)) || rh || contadora;
    const contable =
      superAdmin ||
      permisos.includes(PERMISSIONS.CONTABILIDAD_VIEW) ||
      permisos.includes(PERMISSIONS.CONTABILIDAD_MANAGE);
    // Adam, 18-12-2026 («Sin montos»): RH (Tere) revisa horas, faltas y extras, sin sueldos ni totales.
    return {
      verMontos: modulo && (contable || contadora) && (superAdmin || !rh),
      puedeEditar: modulo && (superAdmin || permisos.includes(PERMISSIONS.CONTABILIDAD_MANAGE) || rh),
    };
  }

  /** Guardar un cambio contesta con la fila recalculada: quien no ve montos al consultar tampoco los recibe aquí. */
  private async segunMontos<R extends object>(user: any, companyId: number | null, r: R): Promise<R> {
    return (await this.acceso(user, companyId)).verMontos ? r : respuestaSinMontos(r);
  }

  /**
   * Cerrar o reabrir la semana (FIN-07): dirección, quien administra contabilidad y la contadora
   * (Paulina). Antes la contadora no podía cerrar porque su Mesa no trae CONTABILIDAD_MANAGE. Pagar
   * sigue siendo solo de dirección (regla de Christian, `registrar-pago`).
   */
  private puedeCerrar(user: any): boolean {
    const permisos: string[] = Array.isArray(user?.permissions) ? user.permissions : [];
    return esSuperAdmin(user) || permisos.includes(PERMISSIONS.CONTABILIDAD_MANAGE) || esContadoraNomina(this.viewer(user));
  }

  private exigirCierre(user: any) {
    if (this.puedeCerrar(user)) return;
    throw new ForbiddenException('Cerrar la semana de nómina es de contabilidad o dirección');
  }

  private gate(user: any, companyId: number | null) {
    const v = this.viewer(user);
    if (esRhNomina(v) || esContadoraNomina(v)) return;
    return this.policy.exigir('employee-payments', user, companyId);
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE],
  })
  @Get()
  async consultar(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('semana') semana?: string,
  ) {
    if (!semana) throw new BadRequestException('semana es obligatoria (AAAA-MM-DD, el lunes)');
    return this.service.consultar(this.viewer(user), companyId, semana, {
      ...(await this.acceso(user, companyId)),
      puedeCerrar: this.puedeCerrar(user),
    });
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE],
  })
  @Get('export.xlsx')
  async exportar(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
    @Query('semana') semana?: string,
  ) {
    if (!semana) throw new BadRequestException('semana es obligatoria (AAAA-MM-DD, el lunes)');
    const { buffer, lunes } = await this.service.excel(this.viewer(user), companyId, semana, {
      ...(await this.acceso(user, companyId)),
      generadoPor: user?.nombre ?? null,
    });
    res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.header('Content-Disposition', `attachment; filename="${nombreArchivoControl(lunes)}"`);
    return res.send(buffer);
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE] })
  @Patch('dia')
  async ajustarDia(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: AjustarDiaControlDto,
  ) {
    await this.gate(user, companyId);
    return this.segunMontos(user, companyId, await this.service.ajustarDia(this.viewer(user), this.actor(user), companyId, body));
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE] })
  @Patch('fila')
  async actualizarFila(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: ActualizarFilaControlDto,
  ) {
    await this.gate(user, companyId);
    return this.segunMontos(user, companyId, await this.service.actualizarFila(this.viewer(user), this.actor(user), companyId, body));
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE] })
  @Post('descuentos/sugeridos/aceptar')
  async aceptarSugeridos(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: AceptarSugeridosControlDto,
  ) {
    await this.gate(user, companyId);
    return this.segunMontos(user, companyId, await this.service.aceptarSugeridos(this.viewer(user), this.actor(user), companyId, body));
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE] })
  @Post('descuentos')
  async crearDescuento(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: CrearDescuentoControlDto,
  ) {
    await this.gate(user, companyId);
    return this.segunMontos(user, companyId, await this.service.crearDescuento(this.viewer(user), this.actor(user), companyId, body));
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE] })
  @Delete('descuentos/:id')
  async borrarDescuento(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.gate(user, companyId);
    return this.segunMontos(user, companyId, await this.service.borrarDescuento(this.viewer(user), this.actor(user), companyId, id));
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.CONTABILIDAD_VIEW] })
  @Post('cerrar')
  async cerrar(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: SemanaControlDto,
  ) {
    await this.gate(user, companyId);
    this.exigirCierre(user);
    return this.service.cerrar(this.viewer(user), this.actor(user), companyId, body);
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.CONTABILIDAD_VIEW] })
  @Post('reabrir')
  async reabrir(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: ReabrirSemanaControlDto,
  ) {
    await this.gate(user, companyId);
    this.exigirCierre(user);
    return this.service.reabrir(this.actor(user), companyId, body);
  }

  /** GET …/pago?semana — sugerido, ajuste, pagado y saldo de cada persona. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE],
  })
  @Get('pago')
  async pagoSemana(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Query('semana') semana?: string) {
    if (!semana) throw new BadRequestException('semana es obligatoria');
    return this.pagos.semana(this.viewer(user), companyId, semana, await this.acceso(user, companyId));
  }

  /** PATCH …/pago — ajusta el pago (monto ± y motivo). Semana abierta. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE] })
  @Patch('pago')
  async ajustarPago(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { semana: string; userId: number; monto: number; motivo: string },
  ) {
    await this.gate(user, companyId);
    if (!body?.semana) throw new BadRequestException('semana es obligatoria');
    return this.pagos.ajustar(this.viewer(user), this.actor(user), companyId, body, await this.acceso(user, companyId));
  }

  /** POST …/registrar-pago — solo dirección; JSON o multipart con `comprobante`; parcialidades. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE] })
  @Post('registrar-pago')
  @UseInterceptors(FileInterceptor('comprobante', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  async registrarPago(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { semana: string; userId: number | string; monto: number | string; fecha?: string; forma: string },
    @UploadedFile() archivo?: ArchivoComprobante,
  ) {
    await this.gate(user, companyId);
    if (!body?.semana) throw new BadRequestException('semana es obligatoria');
    return this.pagos.registrar(
      this.viewer(user),
      this.actor(user),
      companyId,
      { ...body, userId: Number(body.userId), monto: Number(body.monto) },
      await this.acceso(user, companyId),
      archivo ?? null,
    );
  }

  /** GET …/dispersion?semana — CSV para pagar la semana desde el banco (solo dirección). */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE] })
  @Get('dispersion')
  async dispersion(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
    @Query('semana') semana?: string,
  ) {
    if (!semana) throw new BadRequestException('semana es obligatoria');
    await this.gate(user, companyId);
    const r = await this.pagos.dispersion(this.viewer(user), companyId, semana, await this.acceso(user, companyId));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="dispersion-nomina-${semana}.csv"`);
    res.setHeader('X-Personas', String(r.personas));
    res.setHeader('X-Total', r.total.toFixed(2));
    res.setHeader('X-Sin-Clabe', encodeURIComponent(JSON.stringify(r.sinClabe.map((p) => p.nombre))));
    // BOM para que Excel abra los acentos bien.
    res.send(`﻿${r.csv}`);
  }

  /** GET …/comprobante/:id — el archivo, solo con el mismo alcance que el pago. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE],
  })
  @Get('comprobante/:id')
  async comprobante(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    await this.gate(user, companyId);
    const a = await this.pagos.comprobante(this.viewer(user), companyId, Number(id), await this.acceso(user, companyId));
    res.header('Content-Type', a.mime);
    res.header('Content-Disposition', `inline; filename="${a.nombre}"`);
    res.header('Cache-Control', 'private, no-store');
    res.header('X-Content-Type-Options', 'nosniff');
    a.flujo.on('error', () => res.destroy());
    a.flujo.pipe(res);
  }

  /** GET …/como-se-calculo?semana&userId — renglones, saldo y movimientos. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.HR_MANAGE],
  })
  @Get('como-se-calculo')
  async comoSeCalculo(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('semana') semana?: string,
    @Query('userId') userId?: string,
  ) {
    if (!semana) throw new BadRequestException('semana es obligatoria');
    const uid = Number(userId);
    if (!uid) throw new BadRequestException('userId es obligatorio');
    await this.gate(user, companyId);
    return this.pagos.detalle(this.viewer(user), companyId, { semana, userId: uid }, await this.acceso(user, companyId));
  }
  // ── Recibos de nómina (docs/RECIBOS-NOMINA.md). Emitir, anular y reenviar: solo el director general. ──

  /** GET …/recibos?semana — los recibos de la semana (dirección y contabilidad con montos). */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE] })
  @Get('recibos')
  async recibosDeSemana(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Query('semana') semana?: string) {
    if (!semana) throw new BadRequestException('semana es obligatoria');
    await this.gate(user, companyId);
    return this.recibos.deSemana(this.viewer(user), companyId, semana, await this.acceso(user, companyId));
  }

  /** POST …/recibos/emitir — para una semana ya pagada completa. */
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE] })
  @Post('recibos/emitir')
  async emitirRecibo(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Body() body: { semana: string; userId: number | string }) {
    await this.gate(user, companyId);
    return this.recibos.emitir(this.viewer(user), this.actor(user).id, companyId, { semana: body?.semana, userId: Number(body?.userId) }, await this.acceso(user, companyId));
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE] })
  @Post('recibos/:id/reenviar')
  async reenviarRecibo(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.recibos.reenviar(this.viewer(user), companyId, id);
  }

  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_MANAGE] })
  @Post('recibos/:id/anular')
  async anularRecibo(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { motivo?: string },
  ) {
    return this.recibos.anular(this.viewer(user), companyId, id, String(body?.motivo ?? ''));
  }
}
