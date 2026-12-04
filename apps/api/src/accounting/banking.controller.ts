import { BadRequestException, Controller, Get, Post, Patch, Param, Body, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { memoryStorage } from 'multer';
import { AccountingService } from './accounting.service.js';
import { EstadoCuentaImportService } from './banco/estado-cuenta-import.service.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import {
  CreateBankAccountDto,
  ImportBankTransactionsDto,
  ReconcileTransactionDto,
  UpdateBankAccountDto,
} from './dto/banking.dto.js';
import { ListBankTransactionsQueryDto } from './dto/list-query.dto.js';

@Controller('accounting/banking')
@UseGuards(UrlAccessGuard)
export class BankingController {
  constructor(
    private readonly service: AccountingService,
    private readonly importService: EstadoCuentaImportService,
  ) {}

  @Post('accounts')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_MANAGE] })
  createAccount(@Body() dto: CreateBankAccountDto, @CurrentCompanyId() companyId: number | null) {
    return this.service.createBankAccount({ ...dto, companyId });
  }

  @Get('accounts')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_VIEW] })
  listAccounts(@CurrentCompanyId() companyId: number | null) {
    return this.service.listBankAccounts(companyId);
  }

  @Get('accounts/:id/summary')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_VIEW] })
  accountSummary(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.service.getBankAccountSummary(+id, companyId);
  }

  @Patch('accounts/:id')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_MANAGE] })
  updateAccount(
    @Param('id') id: string,
    @Body() dto: UpdateBankAccountDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.updateBankAccount(+id, dto, companyId);
  }

  @Get('accounts/:id/transactions')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_VIEW] })
  listTransactions(
    @Param('id') id: string,
    @Query() query: ListBankTransactionsQueryDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.listBankTransactions(+id, { from: query.from, to: query.to }, query, companyId);
  }

  @Post('accounts/:id/transactions/import')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_MANAGE] })
  importTransactions(
    @Param('id') id: string,
    @Body() dto: ImportBankTransactionsDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.importBankTransactions(+id, dto.transactions, companyId);
  }

@Post('accounts/:id/transactions/import-file')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_MANAGE] })
  importFile(
    @Param('id') id: string,
    @Body() body: { texto: string; filename: string; layout?: 'bbva' | 'banorte' | 'santander' | 'auto' },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.importService.importarArchivo(+id, companyId, body.texto, body.filename, body.layout ?? 'auto');
  }

  /**
   * «Subir estado de cuenta» (FIN-04): CSV, OFX o Excel. Con `soloVer=1` regresa la vista previa sin
   * guardar; sin él guarda lo nuevo y salta lo que ya estaba.
   */
  @Post('accounts/:id/estado-cuenta')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_MANAGE] })
  @UseInterceptors(FileInterceptor('archivo', { storage: memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } }))
  subirEstadoCuenta(
    @Param('id') id: string,
    @UploadedFile() archivo: { originalname?: string; buffer?: Buffer } | undefined,
    @Query('soloVer') soloVer: string | undefined,
    @Query('layout') layout: string | undefined,
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!archivo?.buffer?.length) throw new BadRequestException('Sube el estado de cuenta (CSV, OFX o Excel).');
    const formato = (['bbva', 'banorte', 'santander'] as const).find((b) => b === layout) ?? 'auto';
    const nombre = archivo.originalname ?? 'estado.csv';
    return soloVer === '1'
      ? this.importService.vistaPrevia(+id, companyId, archivo.buffer, nombre, formato)
      : this.importService.importarSubido(+id, companyId, archivo.buffer, nombre, formato);
  }

  @Get('accounts/:id/match-proposals')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_VIEW] })
  matchProposals(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.importService.proponerMatches(+id, companyId);
  }

  @Get('spei/:trackingKey')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_VIEW] })
  findBySpei(
    @Param('trackingKey') trackingKey: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.findTransactionBySpei(trackingKey, companyId);
  }

  @Patch('transactions/:id/reconcile')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.BANKING_RECONCILE] })
  reconcile(
    @Param('id') id: string,
    @CurrentUser() user: { id: number },
    @Body() dto: ReconcileTransactionDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.reconcileTransaction(+id, dto, user.id, companyId);
  }
}
