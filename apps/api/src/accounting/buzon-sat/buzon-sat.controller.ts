import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '../../common/files/interceptores-subida.js';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';
import { UrlAccessGuard } from '../../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { BuzonSatService } from './buzon-sat.service.js';
import { PolizaPropuestaService } from './poliza-propuesta.service.js';
import { FacturaIaService } from './factura-ia.service.js';
import { E2E4ContabilidadService } from './e2-e4.service.js';
import type { RenglonPoliza } from '../mesa-contable/polizas-mesa.js';
import { workDateParts } from '../../common/time/workday.js';

const VER = [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.ACCOUNTING_VIEW, PERMISSIONS.INVOICING_VIEW];
const MANAGE = [PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.ACCOUNTING_MANAGE, PERMISSIONS.INVOICING_MANAGE];

class XmlDto {
  @IsString()
  @MaxLength(2_000_000)
  xml!: string;
}

class CorregirDto {
  @IsString()
  @MaxLength(40)
  cuentaGastoCodigo!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  centroCosto?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  explicacion?: string;
}

class AceptarDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  cuentaGastoCodigo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  centroCosto?: string;

  @IsOptional()
  renglones?: RenglonPoliza[];
}

class ArmarFacturaDto {
  @IsOptional()
  @IsString()
  @MaxLength(100_000)
  texto?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  cotizacionId?: number;
}

@Controller('accounting/buzon-sat')
@UseGuards(UrlAccessGuard, RbacGuard)
export class BuzonSatController {
  constructor(
    private readonly buzon: BuzonSatService,
    private readonly polizas: PolizaPropuestaService,
    private readonly facturaIa: FacturaIaService,
    private readonly e2e4: E2E4ContabilidadService,
  ) {}

  @Get()
  @RBAC({ anyPermissions: VER })
  listar(
    @CurrentCompanyId() companyId: number | null,
    @Query('pestana') pestana?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('q') q?: string,
  ) {
    return this.buzon.listar(companyId, { pestana, desde, hasta, q });
  }

  @Get('excel')
  @RBAC({ anyPermissions: VER })
  async excel(
    @CurrentCompanyId() companyId: number | null,
    @Query('pestana') pestana?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Res() res?: Response,
    @CurrentUser() user?: { nombre?: string | null },
  ) {
    const { buffer, nombre } = await this.buzon.excel(companyId, { pestana, desde, hasta }, user?.nombre ?? null);
    res!.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res!.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res!.send(buffer);
  }

  @Post('importar-xml')
  @RBAC({ anyPermissions: MANAGE })
  importar(
    @Body() dto: XmlDto,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: { id: number },
  ) {
    return this.buzon.importarXml(companyId, dto.xml, user.id);
  }

  /**
   * «Subir XML o ZIP» del buzón (FIN-01): la contadora sube un XML o el ZIP que bajó del portal del
   * SAT. Se guarda cada CFDI igual que el buzón automático; los repetidos no se duplican.
   */
  @Post('importar-archivo')
  @RBAC({ anyPermissions: MANAGE })
  @UseInterceptors(FileInterceptor('archivo', { storage: memoryStorage(), limits: { fileSize: 40 * 1024 * 1024 } }))
  importarArchivo(
    @UploadedFile() archivo: { originalname?: string; buffer?: Buffer } | undefined,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: { id: number },
  ) {
    if (!archivo?.buffer?.length) throw new BadRequestException('Sube un XML o un ZIP del SAT.');
    return this.buzon.importarArchivo(companyId, archivo.originalname ?? '', archivo.buffer, user.id);
  }

  @Post('lista-69b')
  @RBAC({ anyPermissions: MANAGE })
  lista69b(@Body() body: { csv?: string }) {
    return this.buzon.actualizarLista69B(body?.csv);
  }

  @Post('correr-ahora')
  @RBAC({ anyPermissions: MANAGE })
  correr(@CurrentCompanyId() companyId: number | null) {
    return this.buzon.correrDescargaAutomatica(companyId ?? undefined);
  }

  @Get('por-contabilizar')
  @RBAC({ anyPermissions: VER })
  porContabilizar(@CurrentCompanyId() companyId: number | null) {
    return this.polizas.listarPendientes(companyId);
  }

  @Post('por-contabilizar/:id/aceptar')
  @RBAC({ anyPermissions: MANAGE })
  aceptar(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: AceptarDto,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: { id: number },
  ) {
    return this.polizas.aceptar(companyId, id, user.id, body);
  }

  @Post('por-contabilizar/aceptar-alta')
  @RBAC({ anyPermissions: MANAGE })
  aceptarAlta(@CurrentCompanyId() companyId: number | null, @CurrentUser() user: { id: number }) {
    return this.polizas.aceptarAltaConfianza(companyId, user.id);
  }

  @Post('por-contabilizar/:id/corregir')
  @RBAC({ anyPermissions: MANAGE })
  corregir(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: CorregirDto,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: { id: number },
  ) {
    return this.polizas.corregir(companyId, id, user.id, body);
  }

  @Post('armar-factura')
  @RBAC({ anyPermissions: MANAGE })
  armarFactura(
    @Body() body: ArmarFacturaDto,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: { id: number },
  ) {
    return this.facturaIa.armarBorrador(companyId, user.id, body);
  }

  @Get('cruces')
  @RBAC({ anyPermissions: VER })
  cruces(@CurrentCompanyId() companyId: number | null) {
    return this.e2e4.cruces(companyId);
  }

  @Get('mi-cierre')
  @RBAC({ anyPermissions: VER })
  miCierre(
    @CurrentCompanyId() companyId: number | null,
    @Query('mes') mes?: string,
    @Query('anio') anio?: string,
  ) {
    return this.e2e4.miCierre(companyId, mes ? Number(mes) : undefined, anio ? Number(anio) : undefined);
  }

  @Get('plantillas-poliza')
  @RBAC({ anyPermissions: VER })
  listarPlantillas(@CurrentCompanyId() companyId: number | null) {
    return this.e2e4.listarPlantillas(companyId);
  }

  @Post('plantillas-poliza')
  @RBAC({ anyPermissions: MANAGE })
  guardarPlantilla(
    @Body() body: { tipo: string; nombre: string; renglones: unknown },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.e2e4.guardarPlantilla(companyId, body);
  }

  @Get('ppd')
  @RBAC({ anyPermissions: VER })
  tableroPpd(@CurrentCompanyId() companyId: number | null) {
    return this.e2e4.tableroPpd(companyId);
  }

  @Get('polizas-xml')
  @RBAC({ anyPermissions: VER })
  async exportXml(
    @CurrentCompanyId() companyId: number | null,
    @Query('mes') mes?: string,
    @Query('anio') anio?: string,
    @Res() res?: Response,
  ) {
    const hoy = workDateParts(new Date());
    const m = Number(mes) || hoy.month;
    const a = Number(anio) || hoy.year;
    const xml = await this.e2e4.exportPolizasXml(companyId, m, a);
    res!.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res!.setHeader('Content-Disposition', `attachment; filename="polizas-${a}-${String(m).padStart(2, '0')}.xml"`);
    res!.send(xml);
  }
}
