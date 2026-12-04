import { BadRequestException, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AccountingService } from '../accounting.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import {
  type BancoLayout,
  parseCsvEstadoCuenta,
  parseExcelFilasEstadoCuenta,
  parseOfxEstadoCuenta,
  separarDuplicados,
  type MovimientoImportado,
} from './estado-cuenta-parsers.js';
import { topPropuestas, type CandidatoMatch } from './reglas-conciliacion.js';

@Injectable()
export class EstadoCuentaImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
  ) {}

  async importarArchivo(
    accountId: number,
    companyIdRaw: number | null,
    texto: string,
    filename: string,
    layout: BancoLayout = 'auto',
  ) {
    const companyId = requireCompanyId(companyIdRaw);
    const lower = filename.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      throw new BadRequestException('Excel binario: convierte a CSV/OFX o envía filas ya parseadas.');
    }
    const movs = lower.endsWith('.ofx') || lower.endsWith('.qfx')
      ? parseOfxEstadoCuenta(texto)
      : parseCsvEstadoCuenta(texto, layout);
    if (!movs.length) throw new BadRequestException('No se leyeron movimientos del archivo.');
    const transactions = movs.map((m) => ({
      transactionDate: m.date,
      description: m.description,
      amount: m.amount,
      isDebit: m.isDebit,
      externalRef: m.reference ?? undefined,
    }));
    return this.accounting.importBankTransactions(accountId, transactions, companyId);
  }

  async importarFilasExcel(
    accountId: number,
    companyIdRaw: number | null,
    filas: Array<Array<string | number | null | undefined>>,
    layout: BancoLayout = 'auto',
  ) {
    const companyId = requireCompanyId(companyIdRaw);
    const movs = parseExcelFilasEstadoCuenta(filas, layout);
    const transactions = movs.map((m) => ({
      transactionDate: m.date,
      description: m.description,
      amount: m.amount,
      isDebit: m.isDebit,
      externalRef: m.reference ?? undefined,
    }));
    return this.accounting.importBankTransactions(accountId, transactions, companyId);
  }

  /** CSV, OFX o Excel (.xlsx) tal como se baja de la banca en línea. */
  async leerArchivoSubido(buffer: Buffer, nombre: string, layout: BancoLayout = 'auto'): Promise<MovimientoImportado[]> {
    const lower = nombre.toLowerCase();
    let movs: MovimientoImportado[];
    if (lower.endsWith('.xlsx')) {
      const libro = new ExcelJS.Workbook();
      try {
        await libro.xlsx.load(buffer as unknown as ArrayBuffer);
      } catch {
        throw new BadRequestException('No se pudo abrir el Excel. Súbelo como lo bajaste del banco (.xlsx) o en CSV.');
      }
      const hoja = libro.worksheets[0];
      const filas: Array<Array<string | number | null>> = [];
      hoja?.eachRow({ includeEmpty: false }, (row) => {
        const valores = (row.values as unknown[]).slice(1).map((v) => {
          if (v == null) return null;
          if (v instanceof Date) return v.toISOString().slice(0, 10);
          if (typeof v === 'object' && v && 'text' in v) return String((v as { text: unknown }).text);
          if (typeof v === 'object' && v && 'result' in v) return (v as { result: number | string }).result;
          return v as string | number;
        });
        filas.push(valores);
      });
      movs = parseExcelFilasEstadoCuenta(filas, layout);
    } else if (lower.endsWith('.xls')) {
      throw new BadRequestException('Excel viejo (.xls): guárdalo como .xlsx o CSV y vuelve a subirlo.');
    } else {
      const texto = buffer.toString('utf8');
      movs = lower.endsWith('.ofx') || lower.endsWith('.qfx') ? parseOfxEstadoCuenta(texto) : parseCsvEstadoCuenta(texto, layout);
    }
    if (!movs.length) throw new BadRequestException('No se leyeron movimientos del archivo. Revisa que sea el estado de cuenta.');
    return movs;
  }

  /**
   * Vista previa de un estado de cuenta (FIN-04): qué se leyó, qué ya estaba y el saldo final que dice
   * el archivo contra el que lleva la plataforma. No guarda nada.
   */
  async vistaPrevia(accountId: number, companyIdRaw: number | null, buffer: Buffer, nombre: string, layout: BancoLayout = 'auto') {
    const companyId = requireCompanyId(companyIdRaw);
    const cuenta = await this.prisma.bankAccount.findFirst({ where: { id: accountId, companyId } });
    if (!cuenta) throw new BadRequestException('Cuenta bancaria no encontrada.');
    const movs = await this.leerArchivoSubido(buffer, nombre, layout);
    const tiempos = movs.map((m) => Date.parse(`${m.date.slice(0, 10)}T12:00:00Z`)).filter(Number.isFinite);
    const existentes = tiempos.length
      ? await this.prisma.bankTransaction.findMany({
          where: {
            bankAccountId: accountId,
            transactionDate: { gte: new Date(Math.min(...tiempos) - 86_400_000), lte: new Date(Math.max(...tiempos) + 86_400_000) },
          },
          select: { transactionDate: true, amount: true, isDebit: true, externalRef: true, description: true },
        })
      : [];
    const { nuevos, duplicados } = separarDuplicados(
      movs,
      existentes.map((e) => ({ date: e.transactionDate, amount: Number(e.amount), isDebit: e.isDebit, reference: e.externalRef, description: e.description })),
    );
    const duplicadoSet = new Set(duplicados);
    const ultimoConSaldo = [...movs].reverse().find((m) => m.balance != null);
    const saldoArchivo = ultimoConSaldo?.balance ?? null;
    const saldoPlataforma = Number(cuenta.currentBalance ?? 0);
    const suma = (lista: MovimientoImportado[], cargo: boolean) =>
      Math.round(lista.filter((m) => m.isDebit === cargo).reduce((a, m) => a + Math.abs(m.amount), 0) * 100) / 100;
    return {
      total: movs.length,
      nuevos: nuevos.length,
      duplicados: duplicados.length,
      abonos: suma(nuevos, false),
      cargos: suma(nuevos, true),
      saldoArchivo,
      saldoPlataforma,
      diferencia: saldoArchivo == null ? null : Math.round((saldoArchivo - saldoPlataforma) * 100) / 100,
      movimientos: movs.slice(0, 500).map((m) => ({ ...m, yaEstaba: duplicadoSet.has(m) })),
    };
  }

  /** Guarda lo nuevo del archivo; lo repetido se salta. */
  async importarSubido(accountId: number, companyIdRaw: number | null, buffer: Buffer, nombre: string, layout: BancoLayout = 'auto') {
    const companyId = requireCompanyId(companyIdRaw);
    const movs = await this.leerArchivoSubido(buffer, nombre, layout);
    return this.accounting.importBankTransactions(
      accountId,
      movs.map((m) => ({
        transactionDate: m.date,
        description: m.description,
        amount: Math.abs(m.amount),
        isDebit: m.isDebit,
        externalRef: m.reference ?? undefined,
      })),
      companyId,
    );
  }

  async proponerMatches(accountId: number, companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    const pagina = Object.assign(new PaginationQueryDto(), { page: 1, limit: 100 });
    const txs = await this.accounting.listBankTransactions(accountId, {}, pagina, companyId);
    const items: unknown[] = Array.isArray(txs) ? txs : (txs as { data?: unknown[] }).data ?? [];
    const invoices = await this.prisma.invoice.findMany({
      where: { companyId, deletedAt: null },
      select: {
        id: true,
        invoiceNumber: true,
        issueDate: true,
        totalAmount: true,
        emisorRfc: true,
        receptorRfc: true,
        type: true,
      },
      take: 300,
    });
    const candidatos: CandidatoMatch[] = invoices.map((inv) => ({
      id: inv.id,
      kind: 'INVOICE' as const,
      folio: inv.invoiceNumber,
      date: inv.issueDate.toISOString().slice(0, 10),
      amount: Number(inv.totalAmount),
      rfc: inv.type === 'ACCOUNTS_PAYABLE' ? inv.emisorRfc : inv.receptorRfc,
    }));
    return (items as Array<Record<string, unknown>>).slice(0, 50).map((t) => {
      const mov = {
        id: Number(t.id),
        date: String(t.transactionDate ?? t.date ?? '').slice(0, 10),
        amount: Math.abs(Number(t.amount ?? 0)),
        isDebit: Boolean(t.isDebit),
        description: (t.description as string) ?? null,
        reference: (t.reference as string) ?? null,
        counterpartyRfc: (t.counterpartyRfc as string) ?? null,
      };
      return {
        movimientoId: mov.id,
        propuestas: topPropuestas(mov, candidatos, 3),
      };
    });
  }
}
