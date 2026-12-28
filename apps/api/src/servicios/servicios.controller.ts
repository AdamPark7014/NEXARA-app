import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { appSinSelectorDeActividad, exigirActividad } from '../asignaciones/acceso-asignar.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { ServiciosService } from './servicios.service.js';
import { assertBorradoDefinitivo } from '../common/borrado-definitivo.js';

const IMAGEN = /^image\/(jpeg|png|webp|heic|heif)$/;

/**
 * Servicios (vertiente 2): clientes de servicio, sucursales, tickets con folio por cliente,
 * entrada y salida por ticket, fotos de antes y después, estancias y viáticos.
 * Quién puede qué lo decide el servicio (`servicios-reglas.ts`), no la matriz de URLs.
 */
@Controller('servicios')
@UseGuards(UrlAccessGuard)
export class ServiciosController {
  constructor(private readonly s: ServiciosService) {}

  @Get('panel')
  panel(@CurrentUser() u: any, @CurrentCompanyId() c: number | null) {
    return this.s.panel(u, c);
  }

  @Get('opciones')
  opciones(@CurrentUser() u: any, @CurrentCompanyId() c: number | null) {
    return this.s.opciones(u, c);
  }

  @Get('personas')
  personas(@CurrentUser() u: any, @CurrentCompanyId() c: number | null) {
    return this.s.personas(u, c);
  }

  @Get('archivados')
  archivados(@CurrentUser() u: any, @CurrentCompanyId() c: number | null) {
    return this.s.archivados(u, c);
  }

  @Post('clientes')
  crearCliente(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Body() b: any) {
    return this.s.crearCliente(u, c, b ?? {});
  }

  @Get('clientes/:id')
  cliente(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.s.cliente(u, c, id);
  }

  @Patch('clientes/:id')
  editarCliente(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    return this.s.editarCliente(u, c, id, b ?? {});
  }

  @Post('clientes/:id/archivar')
  @HttpCode(200)
  archivar(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.s.archivarCliente(u, c, id, true);
  }

  @Post('clientes/:id/reactivar')
  @HttpCode(200)
  reactivar(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.s.archivarCliente(u, c, id, false);
  }

  @Delete('clientes/:id')
  borrar(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    assertBorradoDefinitivo(u, 'clientes de servicio');
    return this.s.borrarCliente(u, c, id);
  }

  @Put('clientes/:id/acceso')
  accesoCliente(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    return this.s.accesoCliente(u, c, id, b ?? {});
  }

  @Post('clientes/:id/sucursales')
  crearSucursal(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    return this.s.crearSucursalInterna(u, c, id, b ?? {});
  }

  @Get('clientes/:id/viaticos')
  viaticos(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.s.viaticosCliente(u, c, id);
  }

  @Post('clientes/:id/estancias')
  estancia(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any, @Headers('user-agent') agente?: string) {
    if (!appSinSelectorDeActividad(agente)) exigirActividad(b?.actividadId);
    return this.s.crearEstancia(u, c, id, b ?? {});
  }

  @Patch('sucursales/:id')
  editarSucursal(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    return this.s.editarSucursal(u, c, id, b ?? {});
  }

  @Put('sucursales/:id/acceso')
  accesoSucursal(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    return this.s.accesoSucursal(u, c, id, b ?? {});
  }

  @Get('tickets')
  tickets(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Query() q: any) {
    return this.s.listarTickets(u, c, q ?? {});
  }

  /** Va antes de `tickets/:id`: si no, «resumen» se leería como un número de ticket. */
  @Get('tickets/resumen')
  resumenTickets(@CurrentUser() u: any, @CurrentCompanyId() c: number | null) {
    return this.s.resumenTickets(u, c);
  }

  @Post('tickets')
  crearTicket(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Body() b: any) {
    return this.s.crearTicketInterno(u, c, b ?? {});
  }

  @Get('tickets/:id')
  ticket(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.s.ticket(u, c, id);
  }

  @Post('tickets/:id/asignar')
  @HttpCode(200)
  asignar(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    return this.s.asignar(u, c, id, b ?? {});
  }

  @Post('tickets/:id/entrada')
  @HttpCode(200)
  entrada(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    return this.s.entrada(u, c, id, b ?? {});
  }

  @Post('tickets/:id/salida')
  @HttpCode(200)
  salida(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    return this.s.salida(u, c, id, b ?? {});
  }

  @Post('tickets/:id/resolver')
  @HttpCode(200)
  resolver(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    return this.s.resolver(u, c, id, b ?? {});
  }

  @Post('tickets/:id/:accion(cerrar|reabrir|cancelar)')
  @HttpCode(200)
  estado(
    @CurrentUser() u: any,
    @CurrentCompanyId() c: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Param('accion') accion: 'cerrar' | 'reabrir' | 'cancelar',
    @Body() b: any,
  ) {
    return this.s.cambiarEstado(u, c, id, accion, b ?? {});
  }

  @Post('tickets/:id/evidencias')
  @UseInterceptors(
    FileInterceptor('foto', {
      dest: getUploadSubdir(__dirname, 'servicio-evidencias'),
      limits: { fileSize: 12 * 1024 * 1024 },
      fileFilter: (_req: any, file: any, cb: any) =>
        cb(IMAGEN.test(file.mimetype) ? null : new BadRequestException('Sube una foto JPG, PNG o WebP.'), IMAGEN.test(file.mimetype)),
    } as any),
  )
  evidencia(
    @CurrentUser() u: any,
    @CurrentCompanyId() c: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() b: any,
    @UploadedFile() file?: { filename?: string },
  ) {
    if (!file?.filename) throw new BadRequestException('Sube la foto.');
    return this.s.subirEvidencia(u, c, id, b ?? {}, `/uploads/servicio-evidencias/${file.filename}`);
  }

  @Post('viaticos')
  viatico(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Body() b: any, @Headers('user-agent') agente?: string) {
    if (!appSinSelectorDeActividad(agente)) exigirActividad(b?.actividadId);
    return this.s.crearViatico(u, c, b ?? {});
  }
}
