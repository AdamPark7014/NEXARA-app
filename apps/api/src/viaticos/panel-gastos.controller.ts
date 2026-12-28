import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { PanelGastosService } from './panel-gastos.service.js';
import { ViaticosService } from './viaticos.service.js';
import { rubrosPara } from './destino-gasto.js';

/**
 * Panel de viáticos y gastos operativos. Rutas fijas bajo `viatics/panel`: el módulo registra este controlador antes
 * que `ViaticosController` para que `GET viatics/:id` no se las trague.
 */
@Controller('viatics/panel')
@UseGuards(RbacGuard)
export class PanelGastosController {
  constructor(
    private readonly panel: PanelGastosService,
    private readonly viaticos: ViaticosService,
  ) {}

  /** La contadora también lo abre: factura desde «Por facturar» (sin ella la mesa le decía «No tienes permisos»). */
  @Get()
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.CONTABILIDAD_MANAGE] })
  ver(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('destino') destino?: string,
    @Query('etapa') etapa?: string,
  ) {
    return this.panel.panel(companyId, { destino, etapa }, user);
  }

  /** Rubros por omisión: sin hospedaje ni casetas si no es foráneo. */
  @Get('rubros')
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_CREATE] })
  rubros(@Query('foraneo') foraneo?: string) {
    return { rubros: rubrosPara(foraneo === 'true' || foraneo === '1') };
  }

  @Get('destinos')
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_CREATE, PERMISSIONS.VEHICLES_REQUEST] })
  destinos(@CurrentCompanyId() companyId: number | null) {
    return this.panel.destinos(companyId);
  }

  /** Lo del personal: sus viáticos, lo que le falta comprobar y el vehículo que trae. */
  @Get('mio')
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_CREATE] })
  mio(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.panel.mio(companyId, Number(user.id));
  }

  /**
   * Liz paga y sube la evidencia del envío (Adam, 13-12-2026). Mismo permiso que «marcar pagado»: genera la póliza.
   */
  @Post(':id/pagar')
  @RBAC({ anyPermissions: [PERMISSIONS.VIATICS_PAY, PERMISSIONS.CONTABILIDAD_MANAGE] })
  @UseInterceptors(FileInterceptor('comprobante', { dest: getUploadSubdir(__dirname, 'viatics'), limits: { fileSize: 12 * 1024 * 1024 } }))
  pagar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFile() comprobante?: any,
    @Body('monto') monto?: string,
  ) {
    // Sin comprobante solo se cierra lo que la nómina ya pagó completo: el servicio lo revisa.
    return this.viaticos.markPagado(id, Number(user.id), companyId, {
      comprobanteUrl: comprobante?.filename ? `/uploads/viatics/${comprobante.filename}` : null,
      monto: monto == null || monto === '' ? null : Number(monto),
    });
  }
}
