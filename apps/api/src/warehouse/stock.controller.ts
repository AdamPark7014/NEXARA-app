import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  ParseIntPipe,
} from '@nestjs/common';
import type { Response } from 'express';
import { WarehouseService } from './warehouse.service.js';
import { ReabastecimientoService } from './reabastecimiento.service.js';
import { CodigosBarrasService } from './codigos-barras.service.js';
import { ResumenAlmacenService } from './resumen-almacen.service.js';
// Importados como valor (no `import type`): el ValidationPipe necesita la clase en los metadatos.
import { AltaPorCodigoDto, MovimientoPorCodigoDto } from './dto/codigos-barras.dto.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { FilesInterceptor } from '../common/files/interceptores-subida.js';
import { MAX_FOTOS_POR_SUBIDA } from './evidencia-salida.js';
import { assertBorradoDefinitivo } from '../common/borrado-definitivo.js';

@Controller('stock')
@UseGuards(UrlAccessGuard)
export class StockController {
  constructor(
    private readonly service: WarehouseService,
    private readonly reabastecimiento: ReabastecimientoService,
    private readonly codigos: CodigosBarrasService,
    private readonly resumenAlmacen: ResumenAlmacenService,
  ) {}

  /** Lo primero que se ve en Almacén. Cada bloque sale solo para quien puede abrirlo (herramientas, valor). */
  @Get('resumen')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  resumen(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.resumenAlmacen.resumen(user, companyId);
  }

  // ── Reabastecimiento ──────────────────────────────────────────────
  /**
   * Qué hay que comprar y cuánto. Por defecto solo lo que tocó el mínimo; `todos=true`
   * enseña el panorama completo del material circulante.
   */
  @Get('reabastecimiento')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  reabastecimientoListar(
    @CurrentCompanyId() companyId: number | null,
    @Query('warehouseId') warehouseId?: string,
    @Query('todos') todos?: string,
  ) {
    return this.reabastecimiento.listar(companyId, {
      warehouseId: warehouseId ? +warehouseId : undefined,
      todos: todos === 'true',
    });
  }

  /** Botón «Recalcular»: rehace mínimos y máximos sin esperar al job de la madrugada. */
  @Post('reabastecimiento/recalcular')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  reabastecimientoRecalcular(
    @CurrentCompanyId() companyId: number | null,
    @Body() dto?: { warehouseId?: number; productId?: number },
  ) {
    return this.reabastecimiento.recalcular(companyId, {
      warehouseId: dto?.warehouseId ? Number(dto.warehouseId) : undefined,
      productId: dto?.productId ? Number(dto.productId) : undefined,
    });
  }

  // ── Norma de empaque ──────────────────────────────────────────────
  @Get('products/:productId/empaques')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  listPackagings(
    @Param('productId', ParseIntPipe) productId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.listPackagings(productId, companyId);
  }

  /**
   * Igual que `barcode/:code` pero con el código en la query: un código con «/» no
   * cabe en un segmento de ruta.
   */
  @Get('barcode')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  findByBarcodeQuery(
    @Query('code') code: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.findByBarcode(code, companyId);
  }

  /** Lookup por código de barras: cuña USB en la web, cámara en las apps. */
  @Get('barcode/:code')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  findByBarcode(
    @Param('code') code: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.findByBarcode(code, companyId);
  }

  /**
   * Catálogo internacional de UPC/EAN, para prellenar un alta. Siempre responde 200:
   * si el servicio externo falla, `encontrado` viene en false con el motivo.
   */
  @Get('upc-lookup/:code')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  consultarUpc(@Param('code') code: string) {
    return this.codigos.consultarUpc(code);
  }

  /** «Dar de alta este producto» desde el lector, con el código ya puesto. */
  @Post('products/por-codigo')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  altaPorCodigo(@Body() dto: AltaPorCodigoDto, @CurrentCompanyId() companyId: number | null) {
    return this.codigos.altaPorCodigo(dto, companyId);
  }

  /** Liga un código de barras a un producto que ya existe. */
  @Patch('products/:productId/codigo-barras')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  asignarCodigo(
    @Param('productId', ParseIntPipe) productId: number,
    @Body() dto: { codigo?: string; reemplazar?: boolean },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.codigos.asignarCodigo(productId, dto, companyId);
  }

  @Post('products/:productId/empaques')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  createPackaging(
    @Param('productId', ParseIntPipe) productId: number,
    @Body() dto: { nombre: string; piezasPorUnidad: number; codigoBarras?: string; esDefaultCompra?: boolean },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.createPackaging(productId, dto, companyId);
  }

  @Delete('empaques/:id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  deletePackaging(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertBorradoDefinitivo(user, 'una presentación');
    return this.service.deletePackaging(id, companyId);
  }

  /**
   * Borrar un artículo del almacén para siempre (existencia, movimientos y lotes). Solo nivel alto
   * (Christian, Getzemani, Adam); quien opera el almacén registra entradas y salidas, no borra.
   */
  @Delete('products/:productId')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.STOCK_MANAGE, PERMISSIONS.STOCK_VIEW] })
  eliminarArticulo(
    @CurrentUser() user: any,
    @Param('productId', ParseIntPipe) productId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertBorradoDefinitivo(user, 'artículos del almacén');
    return this.service.eliminarArticuloDefinitivo(productId, user?.id ?? null, companyId);
  }

  @Get('levels')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  getLevels(
    @CurrentCompanyId() companyId: number | null,
    @Query('warehouseId') warehouseId?: string,
    @Query('productId') productId?: string,
    @Query('belowReorder') belowReorder?: string,
  ) {
    return this.service.getStockLevels({
      warehouseId: warehouseId ? +warehouseId : undefined,
      productId: productId ? +productId : undefined,
      belowReorder: belowReorder === 'true',
      companyId,
    });
  }

  @Get('levels/:id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  getLevel(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.service.getStockLevel(+id, companyId);
  }

  @Patch('levels/:id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  updateConfig(
    @Param('id') id: string,
    @Body() dto: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.updateStockConfig(+id, dto, companyId);
  }

  @Post('movements')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  createMovement(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Body() dto: any) {
    return this.service.createStockMovement(dto, user.id, companyId);
  }

  /** Movimiento con solo el código escaneado: lo que usan las apps con la cámara. */
  @Post('movements/por-codigo')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  createMovementByCode(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() dto: MovimientoPorCodigoDto,
  ) {
    return this.codigos.movimientoPorCodigo(dto, user.id, companyId);
  }

  /** Quién puede recibir el material de una salida: personal activo de la empresa. */
  @Get('receptores')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  receptores(@CurrentCompanyId() companyId: number | null) {
    return this.service.receptoresDeMaterial(companyId);
  }

  /** Actividades abiertas de quien recibe, para ligar la salida al trabajo. */
  @Get('receptores/:id/actividades')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  actividadesDeReceptor(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.service.actividadesAbiertasDe(id, companyId);
  }

  /**
   * Evidencia de un movimiento ya registrado: fotos de lo que sale y de cada etiqueta de serie
   * (`multipart/form-data`, campo `fotos`) y números de serie (`series`, uno por renglón o lista).
   * Suma a lo que había.
   */
  @Post('movements/:id/evidencia')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  @UseInterceptors(FilesInterceptor('fotos', MAX_FOTOS_POR_SUBIDA, { dest: 'uploads/almacen' }))
  agregarEvidencia(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @Body() data: { series?: unknown; fotos?: unknown } | undefined,
    @UploadedFiles() archivos?: Array<{ filename: string }>,
  ) {
    const subidas = (archivos ?? [])
      .map((f) => f?.filename)
      .filter(Boolean)
      .map((filename) => ({ url: `/uploads/almacen/${filename}` }));
    // Con multipart, `fotos` del body llega como texto: solo cuenta si es una lista (JSON).
    const delBody = Array.isArray(data?.fotos) ? data.fotos : [];
    return this.service.agregarEvidenciaMovimiento(
      id,
      { fotos: [...delBody, ...subidas], series: data?.series },
      companyId,
    );
  }

  /** Kardex PDF — debe ir antes de movements/:id */
  @Get('movements/pdf')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  async movementsPdf(
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
    @Query('productId') productId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('type') type?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    try {
      const { pdf, filename } = await this.service.getStockMovementsPdfBuffer(
        {
          productId: productId ? +productId : undefined,
          warehouseId: warehouseId ? +warehouseId : undefined,
          type,
          from,
          to,
        },
        companyId,
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
      res.send(pdf);
    } catch (error) {
      const status = (error as { status?: number })?.status ?? 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Error al generar PDF de movimientos',
      });
    }
  }

  @Get('movements/:id/pdf')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  async movementSlipPdf(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
  ) {
    try {
      const { pdf, filename } = await this.service.getStockMovementSlipPdfBuffer(id, companyId);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
      res.send(pdf);
    } catch (error) {
      const status = (error as { status?: number })?.status ?? 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Error al generar comprobante de movimiento',
      });
    }
  }

  @Get('movements')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  listMovements(
    @CurrentCompanyId() companyId: number | null,
    @Query('productId') productId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('type') type?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.listStockMovements({
      productId: productId ? +productId : undefined,
      warehouseId: warehouseId ? +warehouseId : undefined,
      type, from, to,
    }, companyId);
  }

  @Post('lots')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  createLot(@CurrentCompanyId() companyId: number | null, @Body() dto: any) {
    return this.service.createLot(dto, companyId);
  }

  @Patch('lots/:id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  updateLot(@CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() dto: any) {
    return this.service.updateLot(id, dto ?? {}, companyId);
  }

  @Delete('lots/:id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  deleteLot(@CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.deleteLot(id, companyId);
  }

  @Get('lots')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  listLots(@CurrentCompanyId() companyId: number | null, @Query('productId') productId?: string) {
    return this.service.listLots(productId ? +productId : undefined, companyId);
  }

  @Get('insights')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  inventoryInsights(@CurrentCompanyId() companyId: number | null) {
    return this.service.getInventoryInsights(companyId);
  }

  @Get('valuation')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  valuation(
    @CurrentCompanyId() companyId: number | null,
    @Query('warehouseId') warehouseId?: string,
  ) {
    return this.service.getStockValuation(warehouseId ? +warehouseId : undefined, companyId);
  }

  @Get('alerts/low-stock')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  lowStockAlerts(@CurrentCompanyId() companyId: number | null) {
    return this.service.getLowStockAlerts(companyId);
  }

  // ── Cycle Counts ──────────────────────────────────────────────────
  @Post('cycle-counts')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  scheduleCycleCount(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Body() dto: any) {
    return this.service.scheduleCycleCount(dto, user.id, companyId);
  }

  @Get('cycle-counts')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  listCycleCounts(
    @CurrentCompanyId() companyId: number | null,
    @Query('warehouseId') warehouseId?: string,
    @Query('status') status?: string,
  ) {
    return this.service.listCycleCounts({
      warehouseId: warehouseId ? +warehouseId : undefined,
      status,
      companyId,
    });
  }

  @Get('cycle-counts/:id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  getCycleCount(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.service.getCycleCount(+id, companyId);
  }

  @Post('cycle-counts/:id/items')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  recordCycleCountItems(
    @Param('id') id: string,
    @Body() dto: { items: { productId: number; countedQty: number }[] },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.recordCycleCountItems(+id, dto.items, companyId);
  }

  @Post('cycle-counts/:id/close')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  closeCycleCount(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.closeCycleCount(+id, user.id, companyId);
  }

  @Post('cycle-counts/:id/cancel')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  cancelCycleCount(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.service.cancelCycleCount(+id, companyId);
  }

  // ── Stock Reservations ────────────────────────────────────────────
  @Post('reservations')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  createReservation(@CurrentUser() user: any, @Body() dto: any) {
    return this.service.createReservation(dto, user.id);
  }

  @Get('reservations')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_VIEW] })
  listReservations(
    @CurrentCompanyId() companyId: number | null,
    @Query('productId') productId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('status') status?: string,
  ) {
    return this.service.listReservations({
      productId: productId ? +productId : undefined,
      warehouseId: warehouseId ? +warehouseId : undefined,
      status,
      companyId,
    });
  }

  @Patch('reservations/:id/release')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.STOCK_MANAGE] })
  releaseReservation(
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.releaseReservation(+id, companyId);
  }
}
