import { Controller, Get, Post, Param, Body, Query, UseGuards, Patch, Delete, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AccountingService } from './accounting.service.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import {
  CancelComplementDto,
  CancelInvoiceDto,
  CreateCreditNoteDto,
  CreateInvoiceDto,
  EnviarFacturaDto,
  RegisterPaymentDto,
  UpdateInvoiceDraftDto,
} from './dto/invoice.dto.js';
import { FacturasEntregaService } from './facturas/facturas-entrega.service.js';
import { ListInvoicesQueryDto } from './dto/list-query.dto.js';

import { DescargaMasivaService } from '../pac/descarga-masiva/descarga-masiva.service.js';
@Controller('accounting/invoices')
@UseGuards(UrlAccessGuard)
export class InvoicesController {
  constructor(
    private readonly service: AccountingService,
    private readonly descargaMasiva: DescargaMasivaService,
    private readonly entrega: FacturasEntregaService,
  ) {}

  @Post()
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  create(
    @CurrentUser() user: { id: number },
    @Body() dto: CreateInvoiceDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.createInvoice({ ...dto, companyId }, user.id);
  }

  @Get()
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  findAll(@Query() query: ListInvoicesQueryDto, @CurrentCompanyId() companyId: number | null) {
    return this.service.listInvoices(
      { type: query.type, status: query.status, from: query.from, to: query.to, companyId },
      query,
    );
  }

  /** A qué cuenta entró un cobro: solo el nombre de cada cuenta. Los saldos y movimientos siguen pidiendo Bancos. */
  @Get('cuentas-de-cobro')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  cuentasDeCobro(@CurrentCompanyId() companyId: number | null) {
    return this.service.cuentasDeCobro(companyId);
  }

  @Get('dashboard')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  dashboard(@CurrentCompanyId() companyId: number | null) {
    return this.service.getInvoiceDashboard(companyId);
  }

  // Dinero de toda la empresa: pide contabilidad, no basta con facturar ni con ver gastos (`contabilidad.view`).
  @Get('financial-dashboard')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ACCOUNTING_VIEW, PERMISSIONS.CONSOLE_ADMIN] })
  financialDashboard(@CurrentCompanyId() companyId: number | null) {
    return this.service.getFinancialDashboard(companyId);
  }

  @Get('insights')
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.ACCOUNTING_VIEW, PERMISSIONS.CONSOLE_ADMIN] })
  financeInsights(@CurrentCompanyId() companyId: number | null) {
    return this.service.getFinanceInsights(companyId);
  }

  @Get('issuer-profile')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  issuerProfile(@CurrentCompanyId() companyId: number | null) {
    return this.service.getInvoiceIssuerProfile(companyId ?? undefined);
  }

  @Get('pac-info')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  pacInfo() {
    return this.service.getPacInfo();
  }

  @Get('resumen')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  resumen(@CurrentCompanyId() companyId: number | null) {
    return this.service.getInvoicesResumen(companyId);
  }

  /** ¿Contesta el proveedor de timbrado y están las series? No gasta folios. `forzar=1` no usa lo guardado. */
  @Get('pac-conexion')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  pacConexion(@CurrentCompanyId() companyId: number | null, @Query('forzar') forzar?: string) {
    return this.entrega.conexion(companyId, forzar === '1');
  }

  /** Da de alta en Facturama las series que falten: es configuración de la cuenta, pide contabilidad. */
  @Post('pac-series')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE, PERMISSIONS.ACCOUNTING_MANAGE] })
  pacSeries(@CurrentCompanyId() companyId: number | null) {
    return this.entrega.crearSeries(companyId);
  }

  @Get('overdue')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  overdue(@CurrentCompanyId() companyId: number | null) {
    return this.service.getOverdueInvoices(companyId);
  }

  @Post('from-sales-project/:projectId')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  createFromSalesProject(
    @Param('projectId') projectId: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body?: { lineIds?: number[] },
  ) {
    return this.service.createInvoiceFromSalesProject(+projectId, user.id, body, companyId);
  }

  // Trae todos los CFDI de la empresa: pide las dos cosas, facturar y contabilidad.
  @Get('sat/descarga-masiva')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW, PERMISSIONS.ACCOUNTING_VIEW] })
  descargaMasivaStatus() {
    return this.service.descargaMasivaStatus();
  }

  /** Pide al SAT los CFDI de un periodo (emitidos o recibidos, XML o metadatos). Necesita la e.firma. */
  @Post('sat/descarga-masiva/solicitudes')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE, PERMISSIONS.ACCOUNTING_MANAGE] })
  solicitarDescargaMasiva(@Body() body: { desde: string; hasta: string; tipo: 'emitidos' | 'recibidos'; formato: 'xml' | 'metadata' }) {
    return this.descargaMasiva.solicitar({
      desde: String(body?.desde ?? ''),
      hasta: String(body?.hasta ?? ''),
      tipo: body?.tipo,
      formato: body?.formato ?? 'xml',
    });
  }

  @Get('sat/descarga-masiva/solicitudes/:id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE, PERMISSIONS.ACCOUNTING_MANAGE] })
  verificarDescargaMasiva(@Param('id') id: string) {
    return this.descargaMasiva.verificar(id);
  }

  @Post('sat/descarga-masiva/paquetes/:id/descargar')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE, PERMISSIONS.ACCOUNTING_MANAGE] })
  descargarPaqueteSat(@Param('id') id: string) {
    return this.descargaMasiva.descargar(id);
  }

  @Get('sat/validate-rfc/:rfc')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  validateRfc(@Param('rfc') rfc: string) {
    return this.service.validateRfc(rfc);
  }

  @Get('sat/fiscal-lookup/:rfc')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  fiscalLookup(@Param('rfc') rfc: string) {
    return this.service.lookupFiscalByRfc(rfc);
  }

  @Post('payments/:paymentId/stamp-complement')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  stampPaymentComplement(
    @Param('paymentId') paymentId: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.stampPaymentComplement(+paymentId, user.id, companyId);
  }

  @Get('payments/:paymentId/xml')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  async complementXml(
    @Param('paymentId') paymentId: string,
    @Res() res: Response,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const xml = await this.service.getComplementXml(+paymentId, companyId);
    res.setHeader('Content-Type', xml.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${xml.filename}"`);
    res.send(xml.body);
  }

  @Get('payments/:paymentId/pdf')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  async complementPdf(
    @Param('paymentId') paymentId: string,
    @Res() res: Response,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const pdf = await this.service.getComplementPdf(+paymentId, companyId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${pdf.filename}"`);
    res.send(pdf.body);
  }

  @Patch('payments/:paymentId/cancel-complement')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  cancelComplement(
    @Param('paymentId') paymentId: string,
    @Body() dto: CancelComplementDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.cancelPaymentComplement(+paymentId, dto, companyId);
  }

  @Post('payments/:paymentId/send')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  sendComplement(
    @Param('paymentId') paymentId: string,
    @CurrentUser() user: { id: number },
    @Body() dto: EnviarFacturaDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.entrega.enviarComplemento(+paymentId, dto, user.id, companyId);
  }

  @Get(':id/xml')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  async getXml(
    @Param('id') id: string,
    @Res() res: Response,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const xml = await this.service.getInvoiceXml(+id, companyId);
    res.setHeader('Content-Type', xml.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${xml.filename}"`);
    res.send(xml.body);
  }

  @Get(':id/pdf')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  async getPdf(
    @Param('id') id: string,
    @Res() res: Response,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const pdf = await this.service.getInvoicePdf(+id, companyId);
    if ('body' in pdf) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${pdf.filename}"`);
      res.send(pdf.body);
      return;
    }
    res.redirect(pdf.url);
  }

  @Get(':id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  findOne(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.service.getInvoiceFicha(+id, companyId);
  }

  @Patch(':id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  updateDraft(
    @Param('id') id: string,
    @CurrentUser() user: { id: number },
    @Body() dto: UpdateInvoiceDraftDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.updateInvoiceDraft(+id, dto, user.id, companyId);
  }

  @Post(':id/match/evaluate')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  evaluateMatch(
    @Param('id') id: string,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.evaluateThreeWayMatch(+id, user.id, companyId);
  }

  @Post(':id/match/waive')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  waiveMatch(
    @Param('id') id: string,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body?: { notes?: string },
  ) {
    return this.service.waiveThreeWayMatch(+id, user.id, body?.notes, companyId);
  }

  @Post(':id/payments')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  registerPayment(
    @Param('id') id: string,
    @CurrentUser() user: { id: number },
    @Body() dto: RegisterPaymentDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.registerPayment({ ...dto, invoiceId: +id }, user.id, companyId);
  }

  @Post(':id/stamp')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  stamp(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.stampInvoice(+id, user.id, companyId);
  }

  @Post(':id/credit-note')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  createCreditNote(
    @Param('id') id: string,
    @CurrentUser() user: { id: number },
    @Body() dto: CreateCreditNoteDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.createCreditNote(+id, dto, user.id, companyId);
  }

  @Get(':id/sat-status')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_VIEW] })
  satStatus(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.service.queryCfdiStatus(+id, companyId);
  }

  @Patch(':id/cancel')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  cancel(
    @Param('id') id: string,
    @CurrentUser() user: { id: number },
    @Body() dto: CancelInvoiceDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.cancelInvoice(+id, dto, user.id, companyId);
  }

  /** ¿Ya contestó el cliente la cancelación? */
  @Post(':id/cancel/refresh')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  refreshCancel(
    @Param('id') id: string,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.refreshCancellation(+id, user.id, companyId);
  }

  @Post(':id/send')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  send(
    @Param('id') id: string,
    @CurrentUser() user: { id: number },
    @Body() dto: EnviarFacturaDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.entrega.enviarFactura(+id, dto, user.id, companyId);
  }

  @Delete(':id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.INVOICING_MANAGE] })
  remove(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.deleteInvoice(+id, user.id, companyId);
  }
}
