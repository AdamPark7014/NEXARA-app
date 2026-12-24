import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';
import { UrlAccessGuard } from '../../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { ModulePolicyService } from '../../common/tenant/module-policy.service.js';
import { esSuperAdmin, type UsuarioDePolitica } from '../../common/tenant/module-policy.js';
import { PorFacturarService } from './por-facturar.service.js';
import { PagosGastosService } from './pagos-gastos.service.js';
import { EstadosFinancierosService } from './estados-financieros.service.js';
import { RevisionFacturaService } from './revision-factura.service.js';
import { HoyContableService } from './hoy.service.js';
import type { AccesoHoy } from './hoy.js';
import { esContadoraNomina, veNominaCompleta } from '../../employee-payments/nomina-alcance.js';

class OrigenDto {
  @IsString()
  origen!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  origenId!: number;
}

class DescartarDto extends OrigenDto {
  @IsString()
  @MaxLength(300)
  motivo!: string;
}

class CfdiRecibidoDto {
  /** El XML como texto (la pantalla lee el archivo y lo manda). */
  @IsOptional()
  @IsString()
  @MaxLength(2_000_000)
  xml?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  uuid?: string;
}

class LigarBancoDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  bankTransactionId!: number;
}

const VER = [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.ACCOUNTING_VIEW, PERMISSIONS.INVOICING_VIEW];

export type UsuarioMesa = UsuarioDePolitica & { id: number; permissions?: string[] };

/**
 * Qué botones le tocan en la portada: los mismos permisos que piden las rutas que escriben, para que nadie vea uno
 * que el servidor le va a negar. La nómina pide además `contabilidad.manage`, que la Mesa por persona no trae, y estar
 * entre quienes ven sueldos (`nomina-alcance`): coordinación administrativa administra contabilidad, pero no sueldos.
 */
export function accesoDeLaPortada(user: UsuarioMesa, politicaDeNomina: boolean): AccesoHoy {
  const todo = esSuperAdmin(user);
  const tiene = (...p: string[]) => todo || p.some((x) => (user.permissions ?? []).includes(x));
  return {
    facturar: tiene(PERMISSIONS.INVOICING_MANAGE),
    verBanco: tiene(PERMISSIONS.BANKING_VIEW),
    cuadrar: tiene(PERMISSIONS.BANKING_RECONCILE),
    cerrar: tiene(PERMISSIONS.ACCOUNTING_CLOSE_PERIOD),
    nomina: politicaDeNomina && tiene(PERMISSIONS.CONTABILIDAD_MANAGE) && (veNominaCompleta(user) || esContadoraNomina(user)),
  };
}

/**
 * Mesa contable: el espacio de la contadora (por facturar, pagos y gastos, estados financieros).
 * Ver `.ai/RELEVO.md` del 29-10-2026 y el mockup aprobado.
 */
@Controller('accounting/workspace/mesa')
@UseGuards(UrlAccessGuard, RbacGuard)
export class MesaContableController {
  constructor(
    private readonly porFacturar: PorFacturarService,
    private readonly pagosGastos: PagosGastosService,
    private readonly estados: EstadosFinancierosService,
    private readonly revision: RevisionFacturaService,
    private readonly portada: HoyContableService,
    private readonly policy: ModulePolicyService,
  ) {}

  /** Un pago de nómina dice a quién y cuánto: solo para quien ve «Pagos a personal» en su empresa. */
  private async exigirNomina(origen: string, user: UsuarioMesa, companyId: number | null) {
    if (String(origen ?? '').toUpperCase() === 'NOMINA') {
      await this.policy.exigir('employee-payments', user, companyId);
    }
  }

  /** Portada de Contabilidad: lo que no puede esperar, los atajos del día y el dinero del periodo. */
  @Get('hoy')
  @RBAC({ anyPermissions: VER })
  async hoy(
    @CurrentUser() user: UsuarioMesa,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const verNomina = await this.policy.puedeUsar('employee-payments', user, companyId);
    return this.portada.hoy(companyId, { from, to }, accesoDeLaPortada(user, verNomina));
  }

  @Get('resumen')
  @RBAC({ anyPermissions: VER })
  async resumen(@CurrentUser() user: UsuarioMesa, @CurrentCompanyId() companyId: number | null) {
    const verNomina = await this.policy.puedeUsar('employee-payments', user, companyId);
    const [porFacturar, pagosPendientes] = await Promise.all([
      this.porFacturar.resumenConteo(companyId),
      this.pagosGastos.conteoPendientes(companyId, { verNomina }),
    ]);
    return { porFacturar, pagosPendientes };
  }

  // ── Por facturar ──
  @Get('por-facturar')
  @RBAC({ anyPermissions: VER })
  listarPorFacturar(@CurrentCompanyId() companyId: number | null, @Query('origen') origen?: string) {
    return this.porFacturar.listar(companyId, origen);
  }

  @Post('por-facturar/preparar')
  @RBAC({ anyPermissions: [PERMISSIONS.INVOICING_MANAGE, PERMISSIONS.CONTABILIDAD_MANAGE] })
  preparar(@Body() dto: OrigenDto, @CurrentUser() user: { id: number }, @CurrentCompanyId() companyId: number | null) {
    return this.porFacturar.preparar(dto, user.id, companyId);
  }

  @Post('por-facturar/descartar')
  @RBAC({ anyPermissions: [PERMISSIONS.INVOICING_MANAGE, PERMISSIONS.CONTABILIDAD_MANAGE] })
  descartar(@Body() dto: DescartarDto, @CurrentUser() user: { id: number }, @CurrentCompanyId() companyId: number | null) {
    return this.porFacturar.descartar(dto, user.id, companyId);
  }

  @Get('facturas/:id/revision')
  @RBAC({ anyPermissions: VER })
  revisarFactura(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.revision.revisar(companyId, id);
  }

  // ── Pagos y gastos ──
  @Get('pagos-gastos')
  @RBAC({ anyPermissions: VER })
  async pagosYGastos(
    @CurrentUser() user: UsuarioMesa,
    @CurrentCompanyId() companyId: number | null,
    @Query('mes') mes?: string,
    @Query('tipo') tipo?: string,
    @Query('soloPendientes') soloPendientes?: string,
  ) {
    const verNomina = await this.policy.puedeUsar('employee-payments', user, companyId);
    return this.pagosGastos.listar(companyId, { mes, tipo, soloPendientes }, { verNomina });
  }

  @Get('pagos-gastos/:origen/:origenId')
  @RBAC({ anyPermissions: VER })
  async detalle(
    @Param('origen') origen: string,
    @Param('origenId', ParseIntPipe) origenId: number,
    @CurrentUser() user: UsuarioMesa,
    @CurrentCompanyId() companyId: number | null,
  ) {
    await this.exigirNomina(origen, user, companyId);
    return this.pagosGastos.detalle(companyId, origen, origenId);
  }

  @Post('pagos-gastos/:origen/:origenId/cfdi')
  @RBAC({ anyPermissions: [PERMISSIONS.ACCOUNTING_MANAGE, PERMISSIONS.CONTABILIDAD_MANAGE] })
  async ligarCfdi(
    @Param('origen') origen: string,
    @Param('origenId', ParseIntPipe) origenId: number,
    @Body() dto: CfdiRecibidoDto,
    @CurrentUser() user: UsuarioMesa,
    @CurrentCompanyId() companyId: number | null,
  ) {
    await this.exigirNomina(origen, user, companyId);
    return this.pagosGastos.ligarCfdi(companyId, origen, origenId, dto, user.id);
  }

  @Post('pagos-gastos/:origen/:origenId/banco')
  @RBAC({ anyPermissions: [PERMISSIONS.BANKING_RECONCILE, PERMISSIONS.CONTABILIDAD_MANAGE] })
  async ligarBanco(
    @Param('origen') origen: string,
    @Param('origenId', ParseIntPipe) origenId: number,
    @Body() dto: LigarBancoDto,
    @CurrentUser() user: UsuarioMesa,
    @CurrentCompanyId() companyId: number | null,
  ) {
    await this.exigirNomina(origen, user, companyId);
    return this.pagosGastos.ligarBanco(companyId, origen, origenId, dto.bankTransactionId, user.id);
  }

  @Post('pagos-gastos/:origen/:origenId/poliza')
  @RBAC({ anyPermissions: [PERMISSIONS.ACCOUNTING_POST, PERMISSIONS.CONTABILIDAD_MANAGE] })
  async registrarPoliza(
    @Param('origen') origen: string,
    @Param('origenId', ParseIntPipe) origenId: number,
    @CurrentUser() user: UsuarioMesa,
    @CurrentCompanyId() companyId: number | null,
  ) {
    await this.exigirNomina(origen, user, companyId);
    return this.pagosGastos.registrarPoliza(companyId, origen, origenId, user.id);
  }

  @Delete('vinculos/:id')
  @RBAC({ anyPermissions: [PERMISSIONS.ACCOUNTING_MANAGE, PERMISSIONS.CONTABILIDAD_MANAGE] })
  quitarVinculo(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.pagosGastos.quitarVinculo(companyId, id);
  }

  // ── Estados financieros ──
  @Get('estados')
  @RBAC({ anyPermissions: VER })
  estadosFinancieros(
    @CurrentCompanyId() companyId: number | null,
    @Query('vista') vista?: string,
    @Query('periodo') periodo?: string,
    @Query('fecha') fecha?: string,
  ) {
    return vista === 'balance' ? this.estados.balance(companyId, fecha) : this.estados.resultados(companyId, periodo, fecha);
  }

  @Get('estados/excel')
  @RBAC({ anyPermissions: VER })
  async excel(
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
    @Query('periodo') periodo?: string,
    @Query('fecha') fecha?: string,
    @CurrentUser() user?: { nombre?: string | null },
  ) {
    const { buffer, nombre } = await this.estados.excel(companyId, periodo, fecha, user?.nombre ?? null);
    res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.header('Content-Disposition', `attachment; filename="${nombre}"`);
    return res.send(buffer);
  }
}
