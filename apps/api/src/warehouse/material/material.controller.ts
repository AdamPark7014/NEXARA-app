import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { puedeAsignar } from '../../asignaciones/acceso-asignar.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { FilesInterceptor } from '../../common/files/interceptores-subida.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';
import { UrlAccessGuard } from '../../common/rbac/url-access.guard.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { MAX_FOTOS_MATERIAL } from './material-reglas.js';
import { MaterialService, type PedirMaterialDto } from './material.service.js';

type Archivo = { filename: string };
/** Las subidas (campo `fotos`) o, en JSON, las que ya estaban subidas. */
const fotosDe = (cuerpo: { fotos?: unknown } | undefined, archivos?: Archivo[]) => [
  ...(Array.isArray(cuerpo?.fotos) ? cuerpo.fotos : []),
  ...(archivos ?? []).filter((a) => a?.filename).map((a) => ({ url: `/uploads/almacen/${a.filename}` })),
];
const DEL_PERSONAL = { anyPermissions: [PERMISSIONS.TOOLS_REQUEST, PERMISSIONS.TOOLS_VIEW, PERMISSIONS.STOCK_MANAGE] };
const DEL_ALMACEN = { permissions: [PERMISSIONS.STOCK_MANAGE] };

/** Material de almacén para una persona: lo pide o se lo asignan, lo recoge, lo comprueba y regresa lo que sobró. */
@Controller('stock/material')
@UseGuards(UrlAccessGuard, RbacGuard)
export class MaterialController {
  constructor(private readonly material: MaterialService) {}

  @Get('catalogo')
  @RBAC(DEL_PERSONAL)
  catalogo(@Query('q') q: string | undefined, @CurrentCompanyId() companyId: number | null) {
    return this.material.catalogo(q, companyId);
  }

  @Get('mio')
  @RBAC(DEL_PERSONAL)
  mio(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.material.mio(user.id, companyId);
  }

  @Get()
  @RBAC(DEL_ALMACEN)
  lista(@Query('ver') ver: string | undefined, @CurrentCompanyId() companyId: number | null) {
    return this.material.lista(companyId, ver === 'todas' ? 'todas' : 'abiertas');
  }

  @Post()
  @RBAC(DEL_PERSONAL)
  pedir(@CurrentUser() user: any, @Body() d: PedirMaterialDto, @CurrentCompanyId() companyId: number | null) {
    return this.material.pedir(d ?? {}, user, companyId);
  }

  @Post('asignar')
  @RBAC(DEL_ALMACEN)
  asignar(@CurrentUser() user: any, @Body() d: PedirMaterialDto, @CurrentCompanyId() companyId: number | null) {
    return this.material.asignar(d ?? {}, user, companyId);
  }

  @Post(':id/aprobar')
  @RBAC(DEL_ALMACEN)
  aprobar(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number, @Body() d: { items?: unknown }, @CurrentCompanyId() companyId: number | null) {
    return this.material.aprobar(id, d ?? {}, user, companyId);
  }

  @Post(':id/rechazar')
  @RBAC(DEL_ALMACEN)
  rechazar(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number, @Body() d: { motivo?: unknown }, @CurrentCompanyId() companyId: number | null) {
    return this.material.rechazar(id, d ?? {}, user, companyId);
  }

  @Post(':id/cancelar')
  @RBAC(DEL_PERSONAL)
  cancelar(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.material.cancelar(id, user, puedeAsignar(user).material, companyId);
  }

  @Post(':id/entregar')
  @RBAC(DEL_ALMACEN)
  @UseInterceptors(FilesInterceptor('fotos', MAX_FOTOS_MATERIAL, { dest: 'uploads/almacen' }))
  entregar(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() d: { fotos?: unknown } | undefined,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFiles() archivos?: Archivo[],
  ) {
    return this.material.entregar(id, { fotos: fotosDe(d, archivos) }, user, companyId);
  }

  /** `items` llega como lista o, en multipart, como su texto JSON: `[{ id, cantidad }]` con lo que se usó. */
  @Post(':id/comprobar')
  @RBAC(DEL_PERSONAL)
  @UseInterceptors(FilesInterceptor('fotos', MAX_FOTOS_MATERIAL, { dest: 'uploads/almacen' }))
  comprobar(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() d: { items?: unknown; nota?: unknown; fotos?: unknown } | undefined,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFiles() archivos?: Archivo[],
  ) {
    return this.material.comprobar(id, { items: d?.items, nota: d?.nota, fotos: fotosDe(d, archivos) }, user, companyId);
  }

  @Post(':id/recibir')
  @RBAC(DEL_ALMACEN)
  recibir(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number, @Body() d: { items?: unknown }, @CurrentCompanyId() companyId: number | null) {
    return this.material.recibir(id, d ?? {}, user, companyId);
  }
}
