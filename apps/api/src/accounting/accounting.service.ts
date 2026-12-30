import { conceptosPrevios, FACTURA_DE_PARTIDA, partidaFacturada } from './partida-facturada.js';
import { contarEs } from '../common/contar-es.js';
import { separarDuplicados } from './banco/estado-cuenta-parsers.js';
import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { PacService } from '../pac/pac.service.js';
import { SatService } from '../pac/sat.service.js';
import { assertCompanyAccess, companyWhere, requireCompanyId, resolveRequiredCompanyId } from '../common/tenant/tenant-scope.js';
import { FolioService } from '../common/folio/folio.service.js';
import { assertRefsBelongToCompany } from '../common/tenant/assert-refs.js';
import { cents } from '../pac/cfdi-xml.builder.js';
import { validarCfdiParaTimbrar, validarComplementoPago } from '../pac/validacion-cfdi.js';
import type { PacPaymentComplementInput, PacStampInput } from '../pac/pac.types.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { BASE_CHART_OF_ACCOUNTS } from './base-chart-of-accounts.js';
import { enPesos, polizaFacturaEmitida, polizaPagoFactura, type RenglonPoliza } from './mesa-contable/polizas-mesa.js';
import { celdaCsv } from '../common/security/celda-csv.js';
import { addDaysToKey, ultimosDiasLaborales, workDateColumn, workDateKey, workDateKeyOf, workDateParts } from '../common/time/workday.js';
import { resolverProyectoDeFactura } from './factura-proyecto.js';
import { calcularConceptos, conceptosDeNotaCredito } from './facturas/conceptos.js';
import { impuestosDelPago } from './facturas/impuestos-del-pago.js';

/** Más que el tiempo de espera del proveedor (45 s por llamada): pasado esto, nadie sigue timbrando esa factura. */
const TIMBRADO_ATORADO_MS = 3 * 60_000;

const ABIERTAS = new Set(['SENT', 'PARTIALLY_PAID', 'OVERDUE']);

const UUID_CFDI = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const escapeXml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function nombreDeComplemento(pago: { id: number; invoice: { invoiceNumber: string } }): string {
  return `complemento-${pago.invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}-${pago.id}`;
}

/** Motivo SAT normalizado (01 a 04). Con el 01 exige el folio fiscal del CFDI que lo sustituye. */
function motivoDeCancelacion(crudo: string, sustituto: string | undefined, propio: string): '01' | '02' | '03' | '04' {
  const motivo = (crudo || '').trim().padStart(2, '0');
  if (!['01', '02', '03', '04'].includes(motivo)) {
    throw new BadRequestException('Motivo SAT inválido (01, 02, 03 o 04)');
  }
  if (motivo === '01') {
    const uuid = String(sustituto ?? '').trim();
    if (!uuid) throw new BadRequestException('Motivo 01 requiere UUID sustituto');
    if (!UUID_CFDI.test(uuid)) {
      throw new BadRequestException(`El UUID sustituto (${uuid}) no tiene el formato de un folio fiscal.`);
    }
    if (uuid.toLowerCase() === propio.toLowerCase()) {
      throw new BadRequestException('El UUID sustituto no puede ser el de la misma factura que se cancela.');
    }
  }
  return motivo as '01' | '02' | '03' | '04';
}

/** Quita los XML: en un listado de cien facturas viajaban todos. */
function paraPantalla<
  T extends {
    cfdiXml?: string | null;
    payments?: Array<{ cfdiXml?: string | null }>;
    status?: string;
    dueDate?: Date | null;
    cfdiRelationType?: string | null;
    cfdiRelatedUuids?: string | null;
    receptorName?: string | null;
    client?: { name?: string | null; legalName?: string | null } | null;
  },
>(factura: T) {
  const { cfdiXml: _xml, ...resto } = factura;
  const esNotaCredito = factura.cfdiRelationType === '01' && Boolean(factura.cfdiRelatedUuids);
  return {
    ...resto,
    ...(factura.payments ? { payments: factura.payments.map(({ cfdiXml: _x, ...p }) => p) } : {}),
    // Una factura ligada a un cliente dice su nombre aunque no se hayan capturado los datos fiscales.
    receptorName: factura.receptorName?.trim() || factura.client?.legalName?.trim() || factura.client?.name?.trim() || null,
    esNotaCredito,
    // Nadie escribe OVERDUE al pasar la fecha: se calcula al leer.
    vencida:
      !esNotaCredito &&
      ABIERTAS.has(factura.status ?? '') &&
      Boolean(factura.dueDate && new Date(factura.dueDate) < workDateColumn(new Date())),
  } as Omit<T, 'cfdiXml'> & { esNotaCredito: boolean; vencida: boolean };
}

/** Lo que el SAT pide y a la factura le falta. La misma lista frena el timbrado y se enseña antes de intentarlo. */
export function faltaParaTimbrar(
  f: {
    receptorName?: string | null;
    receptorRfc?: string | null;
    receptorZipCode?: string | null;
    receptorRegime?: string | null;
    emisorRfc?: string | null;
    emisorRegime?: string | null;
    cfdiUsage?: string | null;
    items?: Array<{ satProductKey?: string | null; satUnitKey?: string | null }> | null;
  },
  emisorZipCode?: string | null,
): string[] {
  const falta: string[] = [];
  if (!f.receptorRfc) falta.push('RFC del receptor');
  if (!f.receptorZipCode) falta.push('CP fiscal del receptor (CFDI 4.0)');
  if (!f.receptorRegime) falta.push('régimen fiscal del receptor (CFDI 4.0)');
  if (!f.emisorRfc) falta.push('RFC del emisor');
  if (!f.emisorRegime) falta.push('régimen fiscal del emisor');
  if (!f.cfdiUsage) falta.push('uso de CFDI');
  if (!f.items?.length) falta.push('al menos un concepto');
  if (!emisorZipCode) falta.push('CP fiscal del emisor (LugarExpedicion — configurar en perfil de empresa o ajustes fiscales)');
  const sinClave = (f.items ?? []).filter((it) => !it.satProductKey || !it.satUnitKey).length;
  if (sinClave > 0) falta.push(`claves SAT (ClaveProdServ + ClaveUnidad) en ${contarEs(sinClave, 'concepto')}`);
  return falta;
}

@Injectable()
export class AccountingService {
  private readonly logger = new Logger(AccountingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationHierarchy: NotificationHierarchyService,
    private readonly pacService: PacService,
    private readonly satService: SatService,
    private readonly folio: FolioService,
    private readonly domainEvents: DomainEventBusService,
  ) {}

  private readonly satPaymentFormValues = new Set([
    'FP01', 'FP02', 'FP03', 'FP04', 'FP05', 'FP06', 'FP08', 'FP12', 'FP13', 'FP14',
    'FP15', 'FP17', 'FP23', 'FP24', 'FP25', 'FP26', 'FP27', 'FP28', 'FP29', 'FP30',
    'FP31', 'FP99',
  ]);

  private readonly satPaymentMethodValues = new Set(['PUE', 'PPD']);

  private readonly cfdiUsageValues = new Set([
    'G01', 'G02', 'G03', 'I01', 'I02', 'I03', 'I04', 'I05', 'I06', 'I07', 'I08',
    'D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D10', 'P01', 'S01', 'CP01',
  ]);

  private readonly fiscalRegimeValues = new Set([
    'R601', 'R603', 'R605', 'R606', 'R607', 'R608', 'R610', 'R611', 'R612', 'R614',
    'R615', 'R616', 'R620', 'R621', 'R622', 'R623', 'R624', 'R625', 'R626',
  ]);

  private normalizeSatPaymentForm(value?: string) {
    if (!value) return undefined;
    const raw = String(value).trim().toUpperCase();
    const normalized = raw.startsWith('FP')
      ? raw
      : /^\d{1,2}$/.test(raw)
        ? `FP${raw.padStart(2, '0')}`
        : raw;

    if (!this.satPaymentFormValues.has(normalized)) {
      throw new BadRequestException(`Forma de pago SAT inválida: ${value}`);
    }
    return normalized;
  }

  /** Mapea método de pago interno (SPEI, CASH…) a forma de pago SAT (FPxx). */
  private methodToSatPaymentForm(method?: string): string {
    const m = String(method || 'SPEI').trim().toUpperCase();
    if (m === 'SPEI' || m === 'TRANSFER' || m === 'BANK_TRANSFER') return 'FP03';
    if (m === 'CASH' || m === 'EFECTIVO') return 'FP01';
    if (m === 'CHECK' || m === 'CHEQUE') return 'FP02';
    if (m === 'CARD' || m === 'CREDIT_CARD' || m === 'TARJETA') return 'FP04';
    return 'FP99';
  }

  private normalizeSatPaymentMethod(value?: string) {
    if (!value) return undefined;
    const normalized = String(value).trim().toUpperCase();
    if (!this.satPaymentMethodValues.has(normalized)) {
      throw new BadRequestException(`Método de pago SAT inválido: ${value}`);
    }
    return normalized;
  }

  private normalizeCfdiUsage(value?: string) {
    if (!value) return undefined;
    const normalized = String(value).trim().toUpperCase();
    if (!this.cfdiUsageValues.has(normalized)) {
      throw new BadRequestException(`Uso CFDI inválido: ${value}`);
    }
    return normalized;
  }

  private normalizeFiscalRegime(value?: string) {
    if (!value) return undefined;
    const raw = String(value).trim().toUpperCase();
    const normalized = raw.startsWith('R')
      ? raw
      : /^\d{3}$/.test(raw)
        ? `R${raw}`
        : raw;

    if (!this.fiscalRegimeValues.has(normalized)) {
      throw new BadRequestException(`Régimen fiscal inválido: ${value}`);
    }
    return normalized;
  }

  private normalizeSettingKey(value?: string) {
    return (value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  private pickSettingValue(
    settings: Array<{ key: string; value: string; label?: string | null }>,
    candidates: string[],
  ): string | undefined {
    const normalizedCandidates = candidates.map((c) => this.normalizeSettingKey(c));
    const match = settings.find((s) => {
      const key = this.normalizeSettingKey(s.key);
      const label = this.normalizeSettingKey(s.label || '');
      return normalizedCandidates.some((candidate) => key.includes(candidate) || label.includes(candidate));
    });
    const value = match?.value?.trim();
    return value ? value : undefined;
  }

  /** Extrae CP mexicano (5 dígitos) de dirección fiscal u otros textos. */
  private extractMexicanZip(...sources: Array<string | null | undefined>): string | null {
    for (const src of sources) {
      if (!src) continue;
      const match = String(src).match(/\b(\d{5})\b/);
      if (match?.[1]) return match[1];
    }
    return null;
  }

  /** Claves SAT para líneas de orden de cierre → factura CFDI. */
  resolveSatKeysForOrderLine(line: {
    product?: {
      specifications?: unknown;
      itemType?: string;
      satProductKey?: string | null;
      satUnitKey?: string | null;
      unitName?: string | null;
    } | null;
    unit?: string | null;
    category?: string | null;
  }) {
    const spec =
      line.product?.specifications && typeof line.product.specifications === 'object'
        ? (line.product.specifications as Record<string, unknown>)
        : {};
    const satProductKey = String(
      line.product?.satProductKey ||
        spec.satProductKey ||
        spec.claveProdServ ||
        spec.claveProducto ||
        '80101500',
    ).trim();
    const defaultUnit = line.product?.itemType === 'PRODUCT' ? 'H87' : 'E48';
    const satUnitKey = String(
      line.product?.satUnitKey || spec.satUnitKey || spec.claveUnidad || defaultUnit,
    ).trim();
    const unitName =
      line.unit?.trim() ||
      line.product?.unitName?.trim() ||
      String(spec.unitName || 'Servicio');
    return { satProductKey, satUnitKey, unitName };
  }

  // ── Chart of Accounts ─────────────────────────────────────────────
  async createAccount(dto: {
    code: string;
    name: string;
    type: string;
    parentId?: number;
    description?: string;
    currency?: string;
    companyId?: number | null;
  }) {
    const companyId = await this.resolveCompanyId(dto.companyId);
    return this.prisma.account.create({
      data: {
        code: dto.code.trim(),
        name: dto.name.trim(),
        type: dto.type as any,
        parentId: dto.parentId ?? null,
        description: dto.description?.trim() || null,
        currency: dto.currency || 'MXN',
        companyId,
      },
      include: { parent: true },
    });
  }

  async listAccounts(filters?: { type?: string; isActive?: boolean; companyId?: number | null }) {
    const where: any = { ...companyWhere(filters?.companyId ?? null) };
    if (filters?.type) where.type = filters.type;
    if (filters?.isActive !== undefined) where.isActive = filters.isActive;
    return this.prisma.account.findMany({
      where,
      include: { parent: true, children: true },
      orderBy: { code: 'asc' },
    });
  }

  /**
   * Carga el catálogo base (~80 cuentas) sin pisar las que ya existen.
   * Pensado para el arranque: una empresa vacía deja de necesitar ~100 altas a mano.
   */
  async seedBaseChartOfAccounts(companyId?: number | null) {
    const cid = await this.resolveCompanyId(companyId);
    const existing = await this.prisma.account.findMany({
      where: { companyId: cid },
      select: { code: true },
    });
    const have = new Set(existing.map((a) => a.code));
    let created = 0;
    for (const account of BASE_CHART_OF_ACCOUNTS) {
      if (have.has(account.code)) continue;
      await this.prisma.account.create({
        data: {
          code: account.code,
          name: account.name,
          type: account.type,
          satAgrupador: account.satAgrupador ?? null,
          companyId: cid,
        },
      });
      created += 1;
    }
    return {
      created,
      skipped: BASE_CHART_OF_ACCOUNTS.length - created,
      total: BASE_CHART_OF_ACCOUNTS.length,
    };
  }

  async getAccount(id: number, companyId?: number | null) {
    const account = await this.prisma.account.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      include: { parent: true, children: true },
    });
    assertCompanyAccess(account, companyId, 'Cuenta');
    return account;
  }

  async updateAccount(
    id: number,
    dto: Partial<{ code: string; name: string; type: string; parentId: number; description: string; isActive: boolean; currency: string; satAgrupador: string }>,
    companyId?: number | null,
  ) {
    const account = await this.prisma.account.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      select: { id: true, companyId: true },
    });
    assertCompanyAccess(account, companyId, 'Cuenta');
    return this.prisma.account.update({ where: { id }, data: dto as any });
  }

  // ── Cumplimiento SAT: Contabilidad Electrónica (DIOT + Balanza) ────
  /** Cuentas con movimiento en el periodo que aún no tienen agrupador SAT asignado. */
  async getSatAgrupadorStatus(companyId?: number | null) {
    const accounts = await this.prisma.account.findMany({
      where: { ...companyWhere(companyId ?? null), isActive: true },
      select: { id: true, code: true, name: true, type: true, satAgrupador: true },
      orderBy: { code: 'asc' },
    });
    const missing = accounts.filter((a) => !a.satAgrupador);
    return {
      totalAccounts: accounts.length,
      mappedAccounts: accounts.length - missing.length,
      missingAccounts: missing,
      readyForBalanzaExport: missing.length === 0 && accounts.length > 0,
    };
  }

  /**
   * Reporte DIOT: agrega facturas de proveedor (AP) del periodo por proveedor,
   * con base e IVA trasladado — insumo directo para el llenado de la declaración
   * en el aplicativo del SAT (no reemplaza la clasificación fiscal fina por RFC).
   */
  async getDiotReport(month: number, year: number, companyId?: number | null) {
    const from = new Date(Date.UTC(year, month - 1, 1));
    const to = new Date(Date.UTC(year, month, 1));
    const invoices = await this.prisma.invoice.findMany({
      where: {
        type: 'ACCOUNTS_PAYABLE',
        isCancelled: false,
        issueDate: { gte: from, lt: to },
        ...companyWhere(companyId ?? null),
      },
      select: {
        id: true,
        invoiceNumber: true,
        subtotal: true,
        taxAmount: true,
        totalAmount: true,
        supplierId: true,
        supplier: { select: { id: true, name: true, rfc: true } },
      },
    });

    const bySupplier = new Map<
      number,
      { supplierId: number; supplierName: string; rfc: string | null; baseAmount: number; ivaAmount: number; totalAmount: number; invoiceCount: number }
    >();
    for (const inv of invoices) {
      if (!inv.supplierId) continue;
      const key = inv.supplierId;
      if (!bySupplier.has(key)) {
        bySupplier.set(key, {
          supplierId: key,
          supplierName: inv.supplier?.name ?? `Proveedor #${key}`,
          rfc: inv.supplier?.rfc ?? null,
          baseAmount: 0,
          ivaAmount: 0,
          totalAmount: 0,
          invoiceCount: 0,
        });
      }
      const entry = bySupplier.get(key)!;
      entry.baseAmount += Number(inv.subtotal);
      entry.ivaAmount += Number(inv.taxAmount);
      entry.totalAmount += Number(inv.totalAmount);
      entry.invoiceCount += 1;
    }

    const rows = [...bySupplier.values()].sort((a, b) => b.totalAmount - a.totalAmount);
    const missingRfc = rows.filter((r) => !r.rfc);

    return {
      period: { month, year },
      rows: rows.map((r) => ({
        ...r,
        baseAmount: Math.round(r.baseAmount * 100) / 100,
        ivaAmount: Math.round(r.ivaAmount * 100) / 100,
        totalAmount: Math.round(r.totalAmount * 100) / 100,
      })),
      totals: {
        baseAmount: Math.round(rows.reduce((s, r) => s + r.baseAmount, 0) * 100) / 100,
        ivaAmount: Math.round(rows.reduce((s, r) => s + r.ivaAmount, 0) * 100) / 100,
        totalAmount: Math.round(rows.reduce((s, r) => s + r.totalAmount, 0) * 100) / 100,
      },
      missingRfcSuppliers: missingRfc.map((r) => r.supplierName),
    };
  }

  getDiotReportCsv(report: Awaited<ReturnType<AccountingService['getDiotReport']>>): string {
    const header = 'RFC,Proveedor,Base 16% IVA,IVA Trasladado,Total,Facturas';
    const lines = report.rows.map((r) =>
      [
        // RFC y nombre vienen del XML de facturas de terceros: nunca como fórmula de Excel.
        celdaCsv(r.rfc ?? 'SIN RFC'),
        celdaCsv(r.supplierName),
        r.baseAmount.toFixed(2),
        r.ivaAmount.toFixed(2),
        r.totalAmount.toFixed(2),
        r.invoiceCount,
      ].join(','),
    );
    const totalLine = ['TOTAL', '', report.totals.baseAmount.toFixed(2), report.totals.ivaAmount.toFixed(2), report.totals.totalAmount.toFixed(2), ''].join(',');
    return [header, ...lines, totalLine].join('\n');
  }

  /**
   * Catálogo de cuentas en XML (estructura general Anexo 24 SAT).
   * Misma condición que la Balanza: requiere agrupador SAT completo.
   */
  async exportCatalogoCuentasXml(companyId?: number | null) {
    const status = await this.getSatAgrupadorStatus(companyId);
    if (!status.readyForBalanzaExport) {
      throw new BadRequestException(
        `${status.missingAccounts.length === 1 ? 'Falta 1 cuenta sin agrupador SAT asignado: complétala' : `Faltan ${status.missingAccounts.length} cuentas sin agrupador SAT asignado: complétalas`} antes de exportar el Catálogo de cuentas.`,
      );
    }
    const company = companyId ? await this.prisma.companyProfile.findUnique({ where: { id: companyId }, select: { rfc: true } }) : null;
    const accounts = await this.prisma.account.findMany({
      where: { ...companyWhere(companyId ?? null), isActive: true },
      orderBy: { code: 'asc' },
    });

    const levelByAccountId = new Map<number, number>();
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const levelOf = (accountId: number, guard = 0): number => {
      if (levelByAccountId.has(accountId)) return levelByAccountId.get(accountId)!;
      if (guard > 20) return 1; // corta ciclos accidentales en la jerarquía
      const acc = byId.get(accountId);
      const level = acc?.parentId && byId.has(acc.parentId) ? levelOf(acc.parentId, guard + 1) + 1 : 1;
      levelByAccountId.set(accountId, level);
      return level;
    };

    const naturOf = (type: string): 'D' | 'A' => (type === 'ASSET' || type === 'EXPENSE' ? 'D' : 'A');

    const periodo = workDateParts(new Date());
    const mm = String(periodo.month).padStart(2, '0');
    const rows = accounts
      .map((a) => {
        const parent = a.parentId ? byId.get(a.parentId) : null;
        return `    <Ctas CodAgrup="${escapeXml(a.satAgrupador ?? '')}" NumCta="${escapeXml(a.code)}" Desc="${escapeXml(a.name)}" Nivel="${levelOf(a.id)}" Natur="${naturOf(a.type)}"${parent ? ` SubCtaDe="${escapeXml(parent.code)}"` : ''}/>`;
      })
      .join('\n');

    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<catalogocuentas:Catalogo xmlns:catalogocuentas="http://www.sat.gob.mx/esquemas/ContabilidadE/1_3/CatalogoCuentas" Version="1.3" RFC="${escapeXml(company?.rfc ?? '')}" Mes="${mm}" Anio="${periodo.year}">`,
      rows,
      '</catalogocuentas:Catalogo>',
    ].join('\n');
  }

  /**
   * Balanza de comprobación en XML (estructura general Anexo 24 SAT).
   * Requiere que toda cuenta con movimiento en el periodo tenga `satAgrupador`
   * asignado — si falta alguna, no genera un XML potencialmente inválido y en
   * su lugar informa qué cuentas faltan mapear.
   */
  async exportBalanzaXml(month: number, year: number, companyId?: number | null) {
    const status = await this.getSatAgrupadorStatus(companyId);
    if (!status.readyForBalanzaExport) {
      throw new BadRequestException(
        `${status.missingAccounts.length === 1 ? 'Falta 1 cuenta sin agrupador SAT asignado: complétala' : `Faltan ${status.missingAccounts.length} cuentas sin agrupador SAT asignado: complétalas`} antes de exportar la Balanza.`,
      );
    }
    const company = companyId ? await this.prisma.companyProfile.findUnique({ where: { id: companyId }, select: { rfc: true } }) : null;
    const accounts = await this.prisma.account.findMany({
      where: { ...companyWhere(companyId ?? null), isActive: true },
      orderBy: { code: 'asc' },
    });

    const mm = String(month).padStart(2, '0');
    const ctas = accounts
      .map(
        (a) =>
          `    <Ctas NumCta="${escapeXml(a.code)}" SaldoIni="0.00" Debe="0.00" Haber="0.00" SaldoFin="${Number(a.balance).toFixed(2)}"/>`,
      )
      .join('\n');

    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<BCE:Balanza xmlns:BCE="http://www.sat.gob.mx/esquemas/ContabilidadE/1_3/BalanzaComprobacion" Version="1.3" RFC="${escapeXml(company?.rfc ?? '')}" Mes="${mm}" Anio="${year}" TipoEnvio="N">`,
      ctas,
      '</BCE:Balanza>',
    ].join('\n');
  }

  // ── Fiscal Periods ────────────────────────────────────────────────
  async createFiscalPeriod(dto: { name: string; startDate: string; endDate: string; companyId?: number | null }) {
    const companyId = await this.resolveCompanyId(dto.companyId);
    return this.prisma.fiscalPeriod.create({
      data: {
        name: dto.name.trim(),
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        companyId,
      },
    });
  }

  async listFiscalPeriods(companyId?: number | null) {
    return this.prisma.fiscalPeriod.findMany({
      where: { ...companyWhere(companyId ?? null) },
      orderBy: { startDate: 'desc' },
    });
  }

  async closeFiscalPeriod(id: number, userId: number, companyId?: number | null) {
    const period = await this.prisma.fiscalPeriod.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      select: { id: true, companyId: true },
    });
    assertCompanyAccess(period, companyId, 'Periodo fiscal');
    // Compare-and-swap: la condición «sigue abierto» va DENTRO del `where`.
    // Con el `if (periodo.isClosed)` de la capa de arriba como única defensa,
    // dos peticiones simultáneas leían `isClosed: false` a la vez y las dos
    // cerraban: la segunda pisaba `closedAt`/`closedById` y la bitácora
    // terminaba con dos cierres del mismo periodo.
    const cambiados = await this.prisma.fiscalPeriod.updateMany({
      where: { id, isClosed: false, ...companyWhere(companyId ?? null) },
      data: { isClosed: true, closedAt: new Date(), closedById: userId },
    });
    if (cambiados.count === 0) {
      throw new BadRequestException('El periodo fiscal ya está cerrado');
    }
    return this.prisma.fiscalPeriod.findFirstOrThrow({
      where: { id, ...companyWhere(companyId ?? null) },
    });
  }

  async reopenFiscalPeriod(id: number, companyId?: number | null) {
    const period = await this.prisma.fiscalPeriod.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      select: { id: true, companyId: true },
    });
    assertCompanyAccess(period, companyId, 'Periodo fiscal');
    return this.prisma.fiscalPeriod.update({
      where: { id },
      data: { isClosed: false, closedAt: null, closedById: null },
    });
  }

  /**
   * Resuelve periodo abierto que cubre la fecha.
   * Si hay periodo cerrado → bloquea. Si no hay periodo → null (compat).
   */
  private async resolveOpenFiscalPeriodId(
    date: Date,
    explicit?: number | null,
    companyId?: number | null,
  ): Promise<number | null> {
    if (explicit != null && Number.isFinite(Number(explicit))) {
      const period = await this.prisma.fiscalPeriod.findFirst({
        where: { id: Number(explicit), ...companyWhere(companyId ?? null) },
      });
      assertCompanyAccess(period, companyId, 'Periodo fiscal');
      if (period.isClosed) {
        throw new BadRequestException(`Periodo fiscal cerrado (${period.name})`);
      }
      return period.id;
    }

    const day = new Date(date);
    day.setHours(12, 0, 0, 0);
    const covering = await this.prisma.fiscalPeriod.findFirst({
      where: {
        ...companyWhere(companyId ?? null),
        startDate: { lte: day },
        endDate: { gte: day },
      },
      orderBy: { startDate: 'desc' },
    });
    if (!covering) return null;
    if (covering.isClosed) {
      throw new BadRequestException(
        `Periodo fiscal cerrado (${covering.name}) — no se pueden postear asientos en esta fecha`,
      );
    }
    return covering.id;
  }

  private async assertDateNotInClosedPeriod(date: Date, companyId?: number | null) {
    await this.resolveOpenFiscalPeriodId(date, null, companyId);
  }

  /** Lo mismo, para los servicios de al lado que mueven dinero ya registrado (`pagos/deshacer-pago.service.ts`). */
  exigirPeriodoAbierto(fecha: Date, companyId?: number | null) {
    return this.assertDateNotInClosedPeriod(fecha, companyId);
  }

  // ── Journal Entries ───────────────────────────────────────────────
  private generateEntryNumber(companyId: number): Promise<string> {
    return this.folio.next('JOURNAL_ENTRY', companyId);
  }

  async createJournalEntry(dto: {
    date: string;
    description: string;
    reference?: string;
    fiscalPeriodId?: number;
    companyId?: number | null;
    lines: Array<{ debitAccountId: number; creditAccountId?: number; description?: string; debit: number; credit: number; costCenterId?: number }>;
  }, userId: number) {
    if (!Array.isArray(dto.lines) || dto.lines.length === 0) {
      // Sin esto, una póliza sin renglones cuadra por vacío (0 = 0) y se
      // guardaba: un asiento fantasma en los libros.
      throw new BadRequestException('La póliza necesita al menos un renglón');
    }
    for (const l of dto.lines) {
      const debe = Number(l.debit || 0);
      const haber = Number(l.credit || 0);
      if (!Number.isFinite(debe) || !Number.isFinite(haber) || debe < 0 || haber < 0) {
        // Un renglón con importes negativos también cuadra (-100 contra -100) y
        // corrompe la balanza sin que el total lo delate.
        throw new BadRequestException('Los importes de la póliza no pueden ser negativos');
      }
      if (debe === 0 && haber === 0) {
        throw new BadRequestException('Cada renglón debe mover Debe o Haber');
      }
    }

    const totalDebit = dto.lines.reduce((s, l) => s + (l.debit || 0), 0);
    const totalCredit = dto.lines.reduce((s, l) => s + (l.credit || 0), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Debe y Haber no cuadran');
    }

    const entryDate = new Date(dto.date);
    const companyId = await this.resolveCompanyId(dto.companyId);
    await this.assertJournalRefsBelongToCompany(dto.lines, companyId);
    const fiscalPeriodId = await this.resolveOpenFiscalPeriodId(
      entryDate,
      dto.fiscalPeriodId ?? null,
      companyId,
    );
    const entryNumber = await this.generateEntryNumber(companyId);
    return this.prisma.journalEntry.create({
      data: {
        entryNumber,
        date: entryDate,
        description: dto.description.trim(),
        reference: dto.reference?.trim() || null,
        fiscalPeriodId,
        companyId,
        totalDebit: new Prisma.Decimal(totalDebit),
        totalCredit: new Prisma.Decimal(totalCredit),
        createdById: userId,
        lines: {
          create: dto.lines.map((line) => ({
            debitAccountId: line.debitAccountId,
            creditAccountId: line.creditAccountId ?? null,
            description: line.description?.trim() || null,
            debit: new Prisma.Decimal(line.debit || 0),
            credit: new Prisma.Decimal(line.credit || 0),
            costCenterId: line.costCenterId ?? null,
          })),
        },
      },
      include: { lines: { include: { debitAccount: true, creditAccount: true, costCenter: true } } },
    });
  }

  private async resolveCompanyId(explicit?: number | null): Promise<number> {
    return resolveRequiredCompanyId(this.prisma, explicit);
  }

  /**
   * Las cuentas y centros de costo de la póliza tienen que ser de la empresa.
   *
   * El aislamiento por empresa se aplica sobre los `where` de las consultas,
   * pero un `create` escribe las claves foráneas tal cual: `debitAccountId`
   * llegaba del cuerpo de la petición y nadie comprobaba de quién era. Así,
   * alguien de una empresa podía asentar contra el catálogo de cuentas de otra
   * —descuadrando sus libros— y, probando ids, deducir qué cuentas existen.
   *
   * Se comprueba en bloque: una consulta por tipo, no una por renglón.
   */
  private async assertJournalRefsBelongToCompany(
    lines: Array<{ debitAccountId: number; creditAccountId?: number | null; costCenterId?: number | null }>,
    companyId: number,
  ): Promise<void> {
    const cuentaIds = new Set<number>();
    const centroIds = new Set<number>();
    for (const l of lines) {
      if (Number.isInteger(l.debitAccountId)) cuentaIds.add(l.debitAccountId);
      if (l.creditAccountId != null && Number.isInteger(l.creditAccountId)) {
        cuentaIds.add(l.creditAccountId);
      }
      if (l.costCenterId != null && Number.isInteger(l.costCenterId)) {
        centroIds.add(l.costCenterId);
      }
    }
    if (cuentaIds.size === 0) {
      throw new BadRequestException('Cada renglón necesita una cuenta de cargo');
    }

    await assertRefsBelongToCompany(companyId, [
      { modelo: this.prisma.account, ids: [...cuentaIds], etiqueta: 'Cuenta contable' },
      { modelo: this.prisma.costCenter, ids: [...centroIds], etiqueta: 'Centro de costo' },
    ]);
  }

  async listJournalEntries(
    filters?: { status?: string; from?: string; to?: string; companyId?: number | null },
    query?: PaginationQueryDto,
  ) {
    const where: any = { ...companyWhere(filters?.companyId ?? null) };
    if (filters?.status) where.status = filters.status;
    if (filters?.from || filters?.to) {
      where.date = {};
      if (filters.from) where.date.gte = new Date(filters.from);
      if (filters.to) where.date.lte = new Date(filters.to);
    }
    const include = { lines: { include: { debitAccount: true, creditAccount: true } }, createdBy: { select: { id: true, nombre: true, avatarUrl: true } } };
    const pageQuery = query ?? Object.assign(new PaginationQueryDto(), { page: 1, limit: 50 });
    const [data, total] = await Promise.all([
      this.prisma.journalEntry.findMany({
        where,
        include,
        orderBy: { date: 'desc' },
        skip: pageQuery.skip,
        take: pageQuery.take,
      }),
      this.prisma.journalEntry.count({ where }),
    ]);
    return buildPaginatedResponse(data, total, pageQuery);
  }

  async getJournalEntry(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: { lines: { include: { debitAccount: true, creditAccount: true, costCenter: true } }, createdBy: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
    assertCompanyAccess(entry, tenantId, 'Asiento');
    return entry;
  }

  async postJournalEntry(id: number, postedByUserId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: { lines: true, fiscalPeriod: true },
    });
    assertCompanyAccess(entry, tenantId, 'Asiento');
    if (entry.status === 'POSTED') throw new BadRequestException('Ya está contabilizado');
    if (entry.fiscalPeriod?.isClosed) throw new BadRequestException('Periodo fiscal cerrado');
    // Cubre asientos legacy sin fiscalPeriodId: bloquea por fecha si el periodo está cerrado
    const resolvedPeriodId =
      entry.fiscalPeriodId ?? (await this.resolveOpenFiscalPeriodId(entry.date, null, tenantId));

    // Todo corre en una sola transacción: la "reclamación" del asiento vía
    // updateMany con status distinto de POSTED en el WHERE hace que dos
    // clics/solicitudes concurrentes de "Contabilizar" no puedan ambas pasar
    // el chequeo y duplicar el efecto en los saldos de cuentas.
    const updated = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.journalEntry.updateMany({
        where: { id, status: { not: 'POSTED' } },
        data: {
          status: 'POSTED',
          postedAt: new Date(),
          ...(entry.fiscalPeriodId || resolvedPeriodId == null
            ? {}
            : { fiscalPeriodId: resolvedPeriodId }),
        },
      });
      if (claim.count === 0) {
        throw new BadRequestException('Ya está contabilizado');
      }

      // Debe/Haber se aplican sobre debitAccountId (misma convención que trial balance).
      await this.applyLineBalances(tx, entry.lines, 1);
      await this.refreshBudgetActuals(tx, entry.lines, entry.date, 1);

      return tx.journalEntry.findUniqueOrThrow({
        where: { id },
        include: { lines: { include: { debitAccount: true, creditAccount: true } } },
      });
    });

    const desc = entry.description?.trim() || 'Sin descripción';
    void this.notificationHierarchy
      .notifyJournalEntryPosted(postedByUserId, updated.id, entry.entryNumber, desc)
      .catch(() => undefined);
    return updated;
  }

  /**
   * Aplica movimiento neto (+debe − haber) a Account.balance sobre debitAccountId.
   * creditAccountId es metadato de contraparte; los reportes ya usan solo debitAccount.
   */
  private async applyLineBalances(
    tx: Prisma.TransactionClient,
    lines: Array<{ debitAccountId: number; debit: Prisma.Decimal; credit: Prisma.Decimal }>,
    sign: 1 | -1,
  ) {
    for (const line of lines) {
      const delta = line.debit.minus(line.credit);
      if (delta.equals(0)) continue;
      const signed = sign === 1 ? delta : delta.negated();
      await tx.account.update({
        where: { id: line.debitAccountId },
        data: { balance: { increment: signed } },
      });
    }
  }

  /** Actualiza Budget.actualAmount por centro de costo del asiento. */
  private async refreshBudgetActuals(
    tx: Prisma.TransactionClient,
    lines: Array<{ costCenterId: number | null; debit: Prisma.Decimal; credit: Prisma.Decimal }>,
    entryDate: Date,
    sign: 1 | -1,
  ) {
    const byCc = new Map<number, Prisma.Decimal>();
    for (const line of lines) {
      if (!line.costCenterId) continue;
      const delta = line.debit.minus(line.credit);
      if (delta.equals(0)) continue;
      const signed = sign === 1 ? delta : delta.negated();
      byCc.set(line.costCenterId, (byCc.get(line.costCenterId) ?? new Prisma.Decimal(0)).plus(signed));
    }
    if (byCc.size === 0) return;

    const year = entryDate.getFullYear();
    const month = entryDate.getMonth() + 1;
    for (const [costCenterId, delta] of byCc) {
      await tx.budget.updateMany({
        where: { costCenterId, year, month },
        data: { actualAmount: { increment: delta } },
      });
      await tx.budget.updateMany({
        where: { costCenterId, year, month: null },
        data: { actualAmount: { increment: delta } },
      });
    }
  }

  private async ensureDefaultAccounts(companyId?: number | null) {
    // Solo las cuentas que pisan los asientos automáticos (rápido).
    // El catálogo completo (~80) se carga a demanda vía POST …/seed-base.
    const cid = await this.resolveCompanyId(companyId);
    const defaults = BASE_CHART_OF_ACCOUNTS.filter((a) =>
      [
        '102.01', '105.01', '115.01', '201.01', '208.01', '209.01', '401.01', '501.01', '601.01', '601.02', '602.01',
        // Mesa contable: viáticos por comprobar, IVA acreditable, retenciones, anticipos, IVA no cobrado.
        '107.01', '110.02', '113.01', '205.01', '206.01', '208.02', '605.01',
      ].includes(a.code),
    );
    for (const account of defaults) {
      await this.prisma.account.upsert({
        where: { companyId_code: { companyId: cid, code: account.code } },
        create: {
          code: account.code,
          name: account.name,
          type: account.type,
          satAgrupador: account.satAgrupador ?? null,
          companyId: cid,
        },
        update: {},
      }).catch((err: unknown) => {
        // Un asiento pide varias cuentas a la vez: si otra petición la acaba de crear, ya está.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return;
        throw err;
      });
    }
  }

  private async getAccountByCode(code: string, companyId?: number | null) {
    const cid = await this.resolveCompanyId(companyId);
    await this.ensureDefaultAccounts(cid);
    const account = await this.prisma.account.findUnique({
      where: { companyId_code: { companyId: cid, code } },
    });
    if (!account) {
      throw new BadRequestException(`Cuenta contable ${code} no configurada`);
    }
    return account;
  }

  private async createAndPostAutoJournal(
    reference: string,
    description: string,
    date: string,
    lines: Array<{ debitAccountId: number; creditAccountId: number; debit: number; credit: number; label: string }>,
    userId: number,
    companyId?: number | null,
  ) {
    // `reference` es único POR EMPRESA (@@unique([companyId, reference])): buscarlo
    // sin filtro de empresa devolvía la póliza de otra empresa cuando dos usan el
    // mismo consecutivo (EXP-PAY-5 existe legítimamente en ambas).
    const tenantId = await this.resolveCompanyId(companyId);
    const existing = await this.prisma.journalEntry.findFirst({
      where: { reference, ...companyWhere(tenantId) },
    });
    if (existing) return existing;

    try {
      const entry = await this.createJournalEntry(
        {
          date,
          description,
          reference,
          companyId: tenantId,
          lines: lines.map((line) => ({
            debitAccountId: line.debitAccountId,
            creditAccountId: line.creditAccountId,
            description: line.label,
            debit: line.debit,
            credit: line.credit,
          })),
        },
        userId,
      );

      // Sin `tenantId`, postJournalEntry hacía requireCompanyId(undefined) y lanzaba
      // 403 SIEMPRE: toda póliza automática nacía en DRAFT y nunca se contabilizaba,
      // y "marcar pagado" reventaba para gastos, viáticos y pagos a empleados.
      return this.postJournalEntry(entry.id, userId, tenantId);
    } catch (err) {
      // Carrera: otro request creó el mismo reference (unique)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const raced = await this.prisma.journalEntry.findFirst({
          where: { reference, ...companyWhere(tenantId) },
        });
        if (raced) return raced;
      }
      throw err;
    }
  }

  /**
   * Póliza automática de egreso operativo (gasto / viático / pago a empleado).
   * Debe gasto  ·  Haber bancos. El viático va a «por comprobar» (107.01): es gasto hasta que se
   * comprueba, y esa segunda póliza la registra la Mesa contable con su IVA acreditable.
   */
  async postOperationalDisbursement(input: {
    kind: 'expense' | 'viatic' | 'payroll';
    entityId: number;
    amount: number;
    date?: Date | string | null;
    description: string;
    userId: number;
    companyId?: number | null;
  }) {
    const amount = Number(input.amount);
    if (!amount || amount <= 0) {
      throw new BadRequestException('Monto inválido para póliza operativa');
    }

    const expenseAccountCode =
      input.kind === 'viatic' ? '107.01' : input.kind === 'payroll' ? '602.01' : '601.01';
    const prefix =
      input.kind === 'viatic' ? 'VIAT-PAY' : input.kind === 'payroll' ? 'PAYR-PAY' : 'EXP-PAY';
    const reference = `${prefix}-${input.entityId}`;

    const [expenseAccount, bank] = await Promise.all([
      this.getAccountByCode(expenseAccountCode, input.companyId),
      this.getAccountByCode('102.01', input.companyId),
    ]);

    // Día de la empresa: con el reloj del servidor (UTC), una póliza de las 7 de la tarde se fechaba mañana.
    const date = workDateKeyOf(input.date);

    const entry = await this.createAndPostAutoJournal(
      reference,
      input.description,
      date,
      [
        {
          debitAccountId: expenseAccount.id,
          creditAccountId: bank.id,
          debit: amount,
          credit: 0,
          label: input.kind === 'viatic' ? `Viático por comprobar #${input.entityId}` : `Gasto ${input.kind} #${input.entityId}`,
        },
        {
          debitAccountId: bank.id,
          creditAccountId: expenseAccount.id,
          debit: 0,
          credit: amount,
          label: 'Salida de bancos',
        },
      ],
      input.userId,
      input.companyId,
    );

    return entry;
  }

  /**
   * COGS al despacho / merma / salida a producción.
   * Debe 501.01 Costo de ventas · Haber 115.01 Inventario.
   */
  async postInventoryIssueCogs(input: {
    stockMovementId: number;
    amount: number;
    date?: Date | string | null;
    description: string;
    userId: number;
    companyId?: number | null;
  }) {
    const amount = Number(input.amount);
    if (!amount || amount <= 0) return null;

    const reference = `SM-COGS-${input.stockMovementId}`;
    const [cogs, inventory] = await Promise.all([
      this.getAccountByCode('501.01', input.companyId),
      this.getAccountByCode('115.01', input.companyId),
    ]);

    // Día de la empresa: con el reloj del servidor (UTC), una póliza de las 7 de la tarde se fechaba mañana.
    const date = workDateKeyOf(input.date);

    return this.createAndPostAutoJournal(
      reference,
      input.description,
      date,
      [
        {
          debitAccountId: cogs.id,
          creditAccountId: inventory.id,
          debit: amount,
          credit: 0,
          label: `COGS movimiento #${input.stockMovementId}`,
        },
        {
          debitAccountId: inventory.id,
          creditAccountId: cogs.id,
          debit: 0,
          credit: amount,
          label: 'Salida de inventario',
        },
      ],
      input.userId,
      input.companyId,
    );
  }

  /**
   * Póliza de recepción de compra (inventario perpetuo).
   * Productos → Debe inventario; servicios → Debe gasto; IVA → 209.01; Haber proveedores.
   */
  async postPurchaseReceiptAccrual(input: {
    goodsReceiptId: number;
    userId: number;
    companyId?: number | null;
  }) {
    const reference = `GR-ACCRUAL-${input.goodsReceiptId}`;
    // La búsqueda por `reference` se hace DESPUÉS de resolver la empresa: sin ese
    // filtro devolvía la póliza de otra empresa con el mismo consecutivo.
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: {
        id: input.goodsReceiptId,
        ...(input.companyId != null && Number(input.companyId) > 0
          ? companyWhere(Number(input.companyId))
          : {}),
      },
      include: {
        items: {
          include: {
            purchaseOrderItem: {
              include: { product: { select: { id: true, itemType: true, name: true } } },
            },
          },
        },
        purchaseOrder: { select: { poNumber: true, supplierId: true } },
      },
    });
    if (!receipt) throw new BadRequestException('Recepción no encontrada');
    const tenantId = requireCompanyId(input.companyId ?? receipt.companyId);
    assertCompanyAccess(receipt, tenantId, 'Recepción');

    const existing = await this.prisma.journalEntry.findFirst({
      where: { reference, ...companyWhere(tenantId) },
    });
    if (existing) return existing;

    let inventoryBase = 0;
    let expenseBase = 0;
    let taxAmount = 0;

    for (const item of receipt.items) {
      const qty = Number(item.quantityReceived) || 0;
      if (qty <= 0) continue;
      const poItem = item.purchaseOrderItem;
      const unitPrice = Number(poItem.unitPrice) || 0;
      const taxRate = Number(poItem.taxRate) || 0;
      const base = qty * unitPrice;
      const tax = base * (taxRate / 100);
      taxAmount += tax;
      const itemType = poItem.product?.itemType || (poItem.productId ? 'PRODUCT' : 'SERVICE');
      if (itemType === 'PRODUCT') inventoryBase += base;
      else expenseBase += base;
    }

    // Landed cost (flete/seguro/aranceles/otros): ya prorrateado en el WAC de cada
    // StockMovement; aquí solo se refleja como mayor valor de inventario y CXP.
    const landedCostTotal =
      Number(receipt.freightCost || 0) +
      Number(receipt.insuranceCost || 0) +
      Number(receipt.customsCost || 0) +
      Number(receipt.otherLandedCost || 0);
    if (landedCostTotal > 0 && inventoryBase > 0) {
      inventoryBase += landedCostTotal;
    }

    const total = inventoryBase + expenseBase + taxAmount;
    if (total <= 0) {
      throw new BadRequestException('La recepción no tiene monto contable');
    }

    const [inventory, expense, taxAccount, payable] = await Promise.all([
      this.getAccountByCode('115.01', tenantId),
      this.getAccountByCode('601.01', tenantId),
      this.getAccountByCode('209.01', tenantId),
      this.getAccountByCode('201.01', tenantId),
    ]);

    const date = new Date(receipt.receiptDate).toISOString().slice(0, 10);
    const lines: Array<{
      debitAccountId: number;
      creditAccountId: number;
      debit: number;
      credit: number;
      label: string;
    }> = [];

    if (inventoryBase > 0) {
      lines.push({
        debitAccountId: inventory.id,
        creditAccountId: payable.id,
        debit: inventoryBase,
        credit: 0,
        label: 'Entrada de inventario',
      });
    }
    if (expenseBase > 0) {
      lines.push({
        debitAccountId: expense.id,
        creditAccountId: payable.id,
        debit: expenseBase,
        credit: 0,
        label: 'Servicios / gastos de compra',
      });
    }
    if (taxAmount > 0) {
      lines.push({
        debitAccountId: taxAccount.id,
        creditAccountId: payable.id,
        debit: taxAmount,
        credit: 0,
        label: 'IVA acreditable',
      });
    }
    lines.push({
      debitAccountId: payable.id,
      creditAccountId: inventoryBase > 0 ? inventory.id : expense.id,
      debit: 0,
      credit: total,
      label: `CXP recepción ${receipt.receiptNumber}`,
    });

    const entry = await this.createAndPostAutoJournal(
      reference,
      `Recepción ${receipt.receiptNumber} / OC ${receipt.purchaseOrder.poNumber}`,
      date,
      lines,
      input.userId,
      tenantId,
    );

    await this.prisma.goodsReceipt.update({
      where: { id: input.goodsReceiptId },
      data: { journalEntryId: entry.id },
    });

    return entry;
  }

  /**
   * Factura AP en borrador a partir de una recepción (NEXARA compras).
   */
  async createInvoiceFromGoodsReceipt(
    goodsReceiptId: number,
    userId: number,
    companyId?: number | null,
  ) {
    const scopedWhere =
      companyId != null && Number(companyId) > 0
        ? { goodsReceiptId, deletedAt: null, ...companyWhere(Number(companyId)) }
        : { goodsReceiptId, deletedAt: null };
    const existing = await this.prisma.invoice.findFirst({
      where: scopedWhere,
    });
    if (existing) return existing;

    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: {
        id: goodsReceiptId,
        ...(companyId != null && Number(companyId) > 0 ? companyWhere(Number(companyId)) : {}),
      },
      include: {
        items: {
          include: {
            purchaseOrderItem: {
              include: {
                product: {
                  select: {
                    id: true,
                    name: true,
                    satProductKey: true,
                    satUnitKey: true,
                    unitName: true,
                  },
                },
              },
            },
          },
        },
        purchaseOrder: {
          include: { supplier: true },
        },
      },
    });
    if (!receipt) throw new BadRequestException('Recepción no encontrada');
    const tenantId = requireCompanyId(companyId ?? receipt.companyId);
    assertCompanyAccess(receipt, tenantId, 'Recepción');

    const items = receipt.items
      .filter((i) => Number(i.quantityReceived) > 0)
      .map((i) => {
        const poItem = i.purchaseOrderItem;
        const qty = Number(i.quantityReceived);
        const unitPrice = Number(poItem.unitPrice);
        const taxRate = Number(poItem.taxRate) || 16;
        return {
          description: poItem.description || poItem.product?.name || 'Partida compra',
          quantity: qty,
          unitPrice,
          taxRate,
          ivaRate: taxRate,
          productId: poItem.productId ?? undefined,
          satProductKey: poItem.product?.satProductKey || undefined,
          satUnitKey: poItem.product?.satUnitKey || undefined,
          unitName: poItem.product?.unitName || undefined,
          purchaseOrderItemId: poItem.id,
          goodsReceiptItemId: i.id,
        };
      });

    if (!items.length) {
      throw new BadRequestException('La recepción no tiene partidas facturables');
    }

    const issueDate = new Date(receipt.receiptDate).toISOString().slice(0, 10);
    const due = new Date(receipt.receiptDate);
    due.setDate(due.getDate() + 30);

    const invoice = await this.createInvoice(
      {
        type: 'ACCOUNTS_PAYABLE',
        issueDate,
        dueDate: due.toISOString().slice(0, 10),
        supplierId: receipt.purchaseOrder.supplierId,
        currency: receipt.purchaseOrder.currency || 'MXN',
        notes: `Desde ${receipt.receiptNumber} / OC ${receipt.purchaseOrder.poNumber}`,
        receptorName: receipt.purchaseOrder.supplier?.name || undefined,
        items,
        companyId: tenantId,
      },
      userId,
    );

    await this.prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        purchaseOrderId: receipt.purchaseOrderId,
        goodsReceiptId: receipt.id,
        matchStatus: 'PENDING',
      },
    });

    return this.evaluateThreeWayMatch(invoice.id, userId, tenantId);
  }

  /**
   * 3-way match: cantidad factura ≤ recibida; precio ≈ OC (±2%).
   * Solo aplica a CXP ligadas a OC/GR.
   */
  async evaluateThreeWayMatch(invoiceId: number, userId?: number, companyId?: number | null) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null, ...companyWhere(companyId ?? null) },
      include: {
        items: true,
        purchaseOrder: { include: { items: true } },
        goodsReceipt: { include: { items: true } },
      },
    });
    assertCompanyAccess(invoice, companyId, 'Factura');

    if (invoice.type !== 'ACCOUNTS_PAYABLE' || (!invoice.purchaseOrderId && !invoice.goodsReceiptId)) {
      return this.prisma.invoice.update({
        where: { id: invoiceId },
        data: { matchStatus: 'NOT_REQUIRED', matchedAt: null, matchedById: null, matchNotes: null },
        include: { items: true, supplier: true, payments: true },
      });
    }

    if (invoice!.matchStatus === 'WAIVED') {
      return this.getInvoice(invoiceId, companyId);
    }

    const PRICE_TOL = 0.02;
    const qtyByPoItem = new Map<number, number>();
    if (invoice.goodsReceipt?.items?.length) {
      for (const gri of invoice.goodsReceipt.items) {
        const prev = qtyByPoItem.get(gri.purchaseOrderItemId) || 0;
        qtyByPoItem.set(gri.purchaseOrderItemId, prev + Number(gri.quantityReceived));
      }
    } else if (invoice.purchaseOrderId) {
      const griAll = await this.prisma.goodsReceiptItem.findMany({
        where: { goodsReceipt: { purchaseOrderId: invoice.purchaseOrderId } },
        select: { purchaseOrderItemId: true, quantityReceived: true },
      });
      for (const gri of griAll) {
        const prev = qtyByPoItem.get(gri.purchaseOrderItemId) || 0;
        qtyByPoItem.set(gri.purchaseOrderItemId, prev + Number(gri.quantityReceived));
      }
    }

    const poById = new Map((invoice.purchaseOrder?.items || []).map((i) => [i.id, i]));
    const variances: string[] = [];

    for (const line of invoice.items) {
      if (!line.purchaseOrderItemId) {
        variances.push(`Partida "${line.description}" sin vínculo a OC`);
        continue;
      }
      const poItem = poById.get(line.purchaseOrderItemId);
      if (!poItem) {
        variances.push(`Partida "${line.description}": ítem OC #${line.purchaseOrderItemId} no encontrado`);
        continue;
      }
      const invQty = Number(line.quantity);
      const invPrice = Number(line.unitPrice);
      const poQty = Number(poItem.quantity);
      const poPrice = Number(poItem.unitPrice);
      const receivedQty = qtyByPoItem.get(line.purchaseOrderItemId) ?? 0;

      if (invQty > receivedQty + 1e-6) {
        variances.push(
          `"${line.description}": qty factura ${invQty} > recibida ${receivedQty}`,
        );
      }
      if (invQty > poQty + 1e-6) {
        variances.push(
          `"${line.description}": qty factura ${invQty} > OC ${poQty}`,
        );
      }
      if (poPrice > 0) {
        const delta = Math.abs(invPrice - poPrice) / poPrice;
        if (delta > PRICE_TOL) {
          variances.push(
            `"${line.description}": precio ${invPrice} vs OC ${poPrice} (tol ${PRICE_TOL * 100}%)`,
          );
        }
      } else if (invPrice > 0) {
        variances.push(`"${line.description}": precio OC es 0 pero factura tiene ${invPrice}`);
      }
    }

    if (!invoice.items.length) {
      variances.push('Factura sin partidas');
    }

    const matched = variances.length === 0;
    return this.prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        matchStatus: matched ? 'MATCHED' : 'VARIANCE',
        matchedAt: matched ? new Date() : null,
        matchedById: matched ? (userId ?? null) : null,
        matchNotes: matched ? '3-way match OK' : variances.slice(0, 8).join('; ').slice(0, 500),
      },
      include: { items: true, supplier: true, payments: true, purchaseOrder: true, goodsReceipt: true },
    });
  }

  async waiveThreeWayMatch(invoiceId: number, userId: number, notes?: string, companyId?: number | null) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null, ...companyWhere(companyId ?? null) },
    });
    assertCompanyAccess(invoice, companyId, 'Factura');
    if (invoice.type !== 'ACCOUNTS_PAYABLE') {
      throw new BadRequestException('Solo aplica a facturas por pagar');
    }
    return this.prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        matchStatus: 'WAIVED',
        matchedAt: new Date(),
        matchedById: userId,
        matchNotes: (notes?.trim() || 'Match eximido manualmente').slice(0, 500),
      },
      include: { items: true, supplier: true, payments: true },
    });
  }

  private async autoJournalForStampedInvoice(
    invoice: {
      id: number;
      invoiceNumber: string;
      type: string;
      subtotal: Prisma.Decimal | number;
      taxAmount: Prisma.Decimal | number;
      totalAmount: Prisma.Decimal | number;
      issueDate: Date;
      satPaymentMethod?: string | null;
      esAnticipo?: boolean;
      cfdiRelationType?: string | null;
      cfdiRelatedUuids?: string | null;
      currency?: string | null;
      exchangeRate?: Prisma.Decimal | null;
      items?: Array<{
        taxBase: Prisma.Decimal | null;
        ivaAmount: Prisma.Decimal | null;
        iepsAmount: Prisma.Decimal | null;
        isrRetAmount: Prisma.Decimal | null;
        ivaRetAmount: Prisma.Decimal | null;
      }>;
    },
    userId: number,
    companyId?: number | null,
  ) {
    if (invoice.type !== 'ACCOUNTS_RECEIVABLE') return null;
    if (Number(invoice.totalAmount) <= 0) return null;

    // La nota de crédito es la póliza de una factura al revés: baja ingresos e IVA y lo que debe el cliente. Va PUE
    // ante el SAT, pero el IVA que baja es el de su factura: si era PPD, el todavía no cobrado.
    const esNota = invoice.cfdiRelationType === '01' && Boolean(invoice.cfdiRelatedUuids);
    const original = esNota
      ? await this.prisma.invoice.findFirst({
          where: { cfdiUuid: invoice.cfdiRelatedUuids as string, ...companyWhere(companyId ?? null) },
          select: { satPaymentMethod: true },
        })
      : null;
    const emitida = polizaFacturaEmitida({
      total: Number(invoice.totalAmount),
      subtotal: Number(invoice.subtotal),
      taxAmount: Number(invoice.taxAmount),
      metodoPago: original?.satPaymentMethod ?? invoice.satPaymentMethod,
      esAnticipo: invoice.esAnticipo,
      conceptos: (invoice.items ?? []).map((i) => ({
        taxBase: i.taxBase == null ? null : Number(i.taxBase),
        ivaAmount: Number(i.ivaAmount ?? 0),
        iepsAmount: Number(i.iepsAmount ?? 0),
        isrRetAmount: Number(i.isrRetAmount ?? 0),
        ivaRetAmount: Number(i.ivaRetAmount ?? 0),
      })),
    });
    const renglones = enPesos(emitida, invoice);

    return this.registrarPolizaMesa(
      `INV-STAMP-${invoice.id}`,
      `${esNota ? 'Nota de crédito timbrada' : 'Factura timbrada'} ${invoice.invoiceNumber}`,
      new Date(invoice.issueDate).toISOString().slice(0, 10),
      esNota ? renglones.map((r) => ({ ...r, debe: r.haber, haber: r.debe })) : renglones,
      userId,
      companyId,
    );
  }

  private async autoJournalForPayment(
    payment: { id: number; amount: Prisma.Decimal | number; paymentDate: Date },
    invoice: {
      id: number;
      invoiceNumber: string;
      type: string;
      totalAmount?: Prisma.Decimal | number;
      taxAmount?: Prisma.Decimal | number;
      satPaymentMethod?: string | null;
      currency?: string | null;
      exchangeRate?: Prisma.Decimal | null;
    },
    userId: number,
    companyId?: number | null,
  ) {
    const amount = Number(payment.amount);
    if (amount <= 0) return null;
    if (invoice.type !== 'ACCOUNTS_RECEIVABLE' && invoice.type !== 'ACCOUNTS_PAYABLE') return null;

    // Cobro: Debe bancos · Haber clientes, y en PPD el IVA de lo cobrado pasa a «cobrado».
    // Pago a proveedor: Debe proveedores · Haber bancos.
    const pago = polizaPagoFactura({
      tipo: invoice.type,
      importe: amount,
      facturaTotal: Number(invoice.totalAmount ?? 0),
      facturaIva: Number(invoice.taxAmount ?? 0),
      metodoPago: invoice.satPaymentMethod,
    });
    // Al mismo tipo de cambio con que se registró la factura, para que la cuenta del cliente quede en cero.
    const renglones = invoice.type === 'ACCOUNTS_RECEIVABLE' ? enPesos(pago, invoice) : pago;
    return this.registrarPolizaMesa(
      `PAY-${payment.id}`,
      `${invoice.type === 'ACCOUNTS_RECEIVABLE' ? 'Cobro' : 'Pago proveedor'} factura ${invoice.invoiceNumber}`,
      new Date(payment.paymentDate).toISOString().slice(0, 10),
      renglones,
      userId,
      companyId,
    );
  }

  /**
   * Da de alta, del catálogo base, las cuentas que una póliza va a pisar y la empresa aún no tiene
   * (p. ej. 601.10 combustibles la primera vez que se registra un gasto de gasolina). No toca las
   * que ya existen.
   */
  async asegurarCuentasBase(codigos: string[], companyId?: number | null) {
    const cid = await this.resolveCompanyId(companyId);
    for (const codigo of codigos) {
      const base = BASE_CHART_OF_ACCOUNTS.find((a) => a.code === codigo);
      if (!base) continue;
      await this.prisma.account.upsert({
        where: { companyId_code: { companyId: cid, code: base.code } },
        create: { code: base.code, name: base.name, type: base.type, satAgrupador: base.satAgrupador ?? null, companyId: cid },
        update: {},
      });
    }
  }

  /**
   * Registra (ya contabilizada) una póliza armada con códigos del catálogo base. La contrapartida
   * de cada renglón es el primer renglón del lado contrario: solo es informativa, los saldos se
   * suman por la cuenta del renglón.
   */
  async registrarPolizaMesa(
    reference: string,
    description: string,
    date: string,
    renglones: RenglonPoliza[],
    userId: number,
    companyId?: number | null,
  ) {
    const codigos = [...new Set(renglones.map((r) => r.codigo))];
    await this.asegurarCuentasBase(codigos, companyId);
    const cuentas = new Map<string, number>();
    for (const codigo of codigos) {
      cuentas.set(codigo, (await this.getAccountByCode(codigo, companyId)).id);
    }
    const primerDebe = renglones.find((r) => r.debe > 0);
    const primerHaber = renglones.find((r) => r.haber > 0);
    return this.createAndPostAutoJournal(
      reference,
      description,
      date,
      renglones.map((r) => {
        const contra = r.debe > 0 ? primerHaber : primerDebe;
        return {
          debitAccountId: cuentas.get(r.codigo)!,
          creditAccountId: cuentas.get(contra?.codigo ?? r.codigo)!,
          debit: r.debe,
          credit: r.haber,
          label: r.etiqueta,
        };
      }),
      userId,
      companyId,
    );
  }

  async reverseJournalEntry(id: number, userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const original = await this.prisma.journalEntry.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: { lines: true },
    });
    assertCompanyAccess(original, tenantId, 'Asiento');
    if (original.status !== 'POSTED') throw new BadRequestException('Solo se pueden revertir asientos contabilizados');
    await this.assertDateNotInClosedPeriod(original.date, tenantId);
    await this.assertDateNotInClosedPeriod(new Date(), tenantId);

    const entryNumber = await this.generateEntryNumber(original.companyId ?? tenantId);
    const reversalPeriodId = await this.resolveOpenFiscalPeriodId(new Date(), null, tenantId);

    // Transacción: (1) reclama el original atómicamente (evita reversas
    // duplicadas por doble clic / reintento concurrente), (2) crea la
    // contrapóliza, (3) aplica el ajuste de saldo por cuenta — el paso que
    // faltaba antes: la reversa se creaba ya POSTED pero nunca tocaba
    // Account.balance, así que el saldo mostrado en Catálogo de Cuentas
    // quedaba permanentemente desfasado del original que sí se revirtió.
    return this.prisma.$transaction(async (tx) => {
      const claim = await tx.journalEntry.updateMany({
        where: { id, status: 'POSTED' },
        data: { status: 'REVERSED' },
      });
      if (claim.count === 0) {
        throw new BadRequestException('Este asiento ya fue revertido o no está contabilizado');
      }

      const reversal = await tx.journalEntry.create({
        data: {
          entryNumber,
          date: new Date(),
          description: `Reversa de ${original.entryNumber}: ${original.description}`,
          status: 'POSTED',
          reversalOfId: original.id,
          fiscalPeriodId: reversalPeriodId,
          companyId: original.companyId,
          totalDebit: original.totalCredit,
          totalCredit: original.totalDebit,
          createdById: userId,
          postedAt: new Date(),
          lines: {
            create: original.lines.map((line) => ({
              debitAccountId: line.debitAccountId,
              creditAccountId: line.creditAccountId,
              description: `Reversa: ${line.description || ''}`,
              debit: line.credit,
              credit: line.debit,
              costCenterId: line.costCenterId,
            })),
          },
        },
        include: { lines: true },
      });

      await this.applyLineBalances(tx, reversal.lines, 1);
      await this.refreshBudgetActuals(tx, reversal.lines, reversal.date, 1);

      return reversal;
    });
  }

  // ── Trial Balance / Reports ───────────────────────────────────────
  async getTrialBalance(periodId?: number, companyId?: number | null) {
    const where: any = { status: 'POSTED', ...companyWhere(requireCompanyId(companyId)) };
    if (periodId) where.fiscalPeriodId = periodId;
    const entries = await this.prisma.journalEntry.findMany({
      where,
      include: { lines: { include: { debitAccount: true, creditAccount: true } } },
    });

    const balanceMap = new Map<number, { code: string; name: string; type: string; debit: number; credit: number }>();
    for (const entry of entries) {
      for (const line of entry.lines) {
        const acc = line.debitAccount;
        if (!balanceMap.has(acc.id)) {
          balanceMap.set(acc.id, { code: acc.code, name: acc.name, type: acc.type, debit: 0, credit: 0 });
        }
        const b = balanceMap.get(acc.id)!;
        b.debit += Number(line.debit);
        b.credit += Number(line.credit);
      }
    }

    return Array.from(balanceMap.values()).sort((a, b) => a.code.localeCompare(b.code));
  }

  // ── Income Statement (Estado de Resultados) ──────────────────────
  async getIncomeStatement(from?: string, to?: string, companyId?: number | null) {
    const where: any = { status: 'POSTED', ...companyWhere(requireCompanyId(companyId)) };
    if (from || to) {
      where.date = {};
      if (from) where.date.gte = new Date(from);
      if (to) where.date.lte = new Date(to);
    }
    const entries = await this.prisma.journalEntry.findMany({
      where,
      include: { lines: { include: { debitAccount: true, creditAccount: true } } },
    });

    let totalRevenue = 0;
    let totalExpenses = 0;
    const revenueAccounts: { code: string; name: string; amount: number }[] = [];
    const expenseAccounts: { code: string; name: string; amount: number }[] = [];
    const accountTotals = new Map<number, { code: string; name: string; type: string; total: number }>();

    for (const entry of entries) {
      for (const line of entry.lines) {
        const acc = line.debitAccount;
        if (!accountTotals.has(acc.id)) {
          accountTotals.set(acc.id, { code: acc.code, name: acc.name, type: acc.type, total: 0 });
        }
        const a = accountTotals.get(acc.id)!;
        a.total += Number(line.credit) - Number(line.debit);
      }
    }

    for (const a of accountTotals.values()) {
      if (a.type === 'REVENUE' || a.type === 'INCOME') {
        totalRevenue += a.total;
        revenueAccounts.push({ code: a.code, name: a.name, amount: a.total });
      } else if (a.type === 'EXPENSE') {
        totalExpenses += Math.abs(a.total);
        expenseAccounts.push({ code: a.code, name: a.name, amount: Math.abs(a.total) });
      }
    }

    return {
      revenue: revenueAccounts.sort((a, b) => a.code.localeCompare(b.code)),
      expenses: expenseAccounts.sort((a, b) => a.code.localeCompare(b.code)),
      totalRevenue,
      totalExpenses,
      netIncome: totalRevenue - totalExpenses,
    };
  }

  // ── Balance Sheet (Balance General) ──────────────────────────────
  async getBalanceSheet(asOf?: string, companyId?: number | null) {
    const where: any = { status: 'POSTED', ...companyWhere(requireCompanyId(companyId)) };
    if (asOf) where.date = { lte: new Date(asOf) };

    const entries = await this.prisma.journalEntry.findMany({
      where,
      include: { lines: { include: { debitAccount: true, creditAccount: true } } },
    });

    const accountTotals = new Map<number, { code: string; name: string; type: string; balance: number }>();
    for (const entry of entries) {
      for (const line of entry.lines) {
        const acc = line.debitAccount;
        if (!accountTotals.has(acc.id)) {
          accountTotals.set(acc.id, { code: acc.code, name: acc.name, type: acc.type, balance: 0 });
        }
        const a = accountTotals.get(acc.id)!;
        a.balance += Number(line.debit) - Number(line.credit);
      }
    }

    const assets: { code: string; name: string; balance: number }[] = [];
    const liabilities: { code: string; name: string; balance: number }[] = [];
    const equity: { code: string; name: string; balance: number }[] = [];
    let totalAssets = 0, totalLiabilities = 0, totalEquity = 0;

    for (const a of accountTotals.values()) {
      if (a.type === 'ASSET') {
        assets.push({ code: a.code, name: a.name, balance: a.balance });
        totalAssets += a.balance;
      } else if (a.type === 'LIABILITY') {
        liabilities.push({ code: a.code, name: a.name, balance: Math.abs(a.balance) });
        totalLiabilities += Math.abs(a.balance);
      } else if (a.type === 'EQUITY') {
        equity.push({ code: a.code, name: a.name, balance: Math.abs(a.balance) });
        totalEquity += Math.abs(a.balance);
      }
    }

    return {
      assets: assets.sort((a, b) => a.code.localeCompare(b.code)),
      liabilities: liabilities.sort((a, b) => a.code.localeCompare(b.code)),
      equity: equity.sort((a, b) => a.code.localeCompare(b.code)),
      totalAssets,
      totalLiabilities,
      totalEquity,
      balanceCheck: Math.abs(totalAssets - totalLiabilities - totalEquity) < 0.01,
    };
  }

  // ── Invoicing (AR / AP) ───────────────────────────────────────────
  private generateInvoiceNumber(companyId: number): Promise<string> {
    return this.folio.next('INVOICE', companyId);
  }

  async createInvoice(dto: {
    type: string;
    issueDate: string;
    dueDate: string;
    clientId?: number;
    supplierId?: number;
    currency?: string;
    notes?: string;
    // CFDI 4.0
    cfdiUsage?: string;
    satPaymentForm?: string;
    satPaymentMethod?: string;
    emisorRfc?: string;
    emisorName?: string;
    emisorRegime?: string;
    receptorRfc?: string;
    receptorName?: string;
    receptorRegime?: string;
    receptorZipCode?: string;
    exchangeRate?: number;
    cfdiSerie?: string;
    cfdiRelationType?: string;
    cfdiRelatedUuids?: string[];
    companyId?: number | null;
    /** Mesa contable: de qué servicio o cotización sale, y si es un anticipo. */
    activityId?: number;
    cotizacionId?: number;
    /** Proyecto de la vertiente Proyectos. Sin él se toma el de la cotización o la actividad. */
    proyectoId?: number;
    esAnticipo?: boolean;
    items: Array<{
      description: string;
      quantity: number;
      unitPrice: number;
      taxRate?: number;
      productId?: number;
      satProductKey?: string;
      satUnitKey?: string;
      unitName?: string;
      discount?: number;
      ivaRate?: number;
      iepsRate?: number;
      isrRetRate?: number;
      ivaRetRate?: number;
      purchaseOrderItemId?: number;
      goodsReceiptItemId?: number;
    }>;
  }, userId: number) {
    const companyId = await this.resolveCompanyId(dto.companyId);
    await this.assertDateNotInClosedPeriod(new Date(dto.issueDate), companyId);
    // `clientId` y `supplierId` llegan del cuerpo de la petición y se escribían
    // sin mirar de quién eran: una factura de esta empresa podía apuntar al
    // cliente de otra.
    await assertRefsBelongToCompany(companyId, [
      { modelo: this.prisma.salesClient, ids: [dto.clientId], etiqueta: 'Cliente' },
      { modelo: this.prisma.supplier, ids: [dto.supplierId], etiqueta: 'Proveedor' },
      { modelo: this.prisma.activity, ids: [dto.activityId], etiqueta: 'Actividad' },
      { modelo: this.prisma.cotizacion, ids: [dto.cotizacionId], etiqueta: 'Cotización' },
      {
        modelo: this.prisma.product,
        ids: dto.items.map((i) => i.productId),
        etiqueta: 'Producto',
      },
    ]);
    // La factura queda ligada a su proyecto: el elegido, o el de su cotización o actividad (punto 3.15).
    const proyectoId = await resolverProyectoDeFactura(this.prisma, {
      companyId,
      proyectoId: dto.proyectoId,
      cotizacionId: dto.cotizacionId,
      activityId: dto.activityId,
    });
    const invoiceNumber = await this.generateInvoiceNumber(companyId);
    const issuer = await this.getInvoiceIssuerProfile(companyId ?? undefined);
    const emisorRfc = dto.emisorRfc?.trim() || issuer.emisorRfc || null;
    const emisorName = dto.emisorName?.trim() || issuer.emisorName || null;
    const emisorRegime = dto.emisorRegime?.trim() || issuer.emisorRegime || null;
    const { items, subtotal, taxAmount, totalAmount } = calcularConceptos(dto.items);

    const invoice = await this.prisma.invoice.create({
      data: {
        invoiceNumber,
        type: dto.type as any,
        issueDate: new Date(dto.issueDate),
        dueDate: new Date(dto.dueDate),
        clientId: dto.clientId ?? null,
        supplierId: dto.supplierId ?? null,
        subtotal: new Prisma.Decimal(subtotal),
        taxAmount: new Prisma.Decimal(taxAmount),
        totalAmount: new Prisma.Decimal(totalAmount),
        currency: dto.currency || 'MXN',
        notes: dto.notes?.trim() || null,
        createdById: userId,
        companyId,
        // CFDI 4.0
        cfdiUsage: this.normalizeCfdiUsage(dto.cfdiUsage || 'G03') as any,
        satPaymentForm: this.normalizeSatPaymentForm(dto.satPaymentForm || '03') as any,
        satPaymentMethod: this.normalizeSatPaymentMethod(dto.satPaymentMethod || 'PUE') as any,
        emisorRfc: emisorRfc,
        emisorName: emisorName,
        emisorRegime: this.normalizeFiscalRegime(emisorRegime ?? undefined) as any,
        receptorRfc: dto.receptorRfc?.trim() || null,
        receptorName: dto.receptorName?.trim() || null,
        receptorRegime: this.normalizeFiscalRegime(dto.receptorRegime) as any,
        receptorZipCode: dto.receptorZipCode?.trim() || null,
        exchangeRate: dto.exchangeRate ? new Prisma.Decimal(dto.exchangeRate) : null,
        cfdiSerie: dto.cfdiSerie?.trim() || null,
        cfdiRelationType: dto.cfdiRelationType?.trim() || null,
        cfdiRelatedUuids: (dto.cfdiRelatedUuids || []).join(',') || null,
        activityId: dto.activityId ?? null,
        cotizacionId: dto.cotizacionId ?? null,
        proyectoId,
        esAnticipo: dto.esAnticipo ?? false,
        items: {
          create: items.map((i) => ({
            description: i.description.trim(),
            quantity: new Prisma.Decimal(i.quantity),
            unitPrice: new Prisma.Decimal(i.unitPrice),
            taxRate: new Prisma.Decimal(i.ivaRate ?? i.taxRate ?? 16),
            total: new Prisma.Decimal(i.total),
            productId: i.productId ?? null,
            satProductKey: i.satProductKey?.trim() || '80101500',
            satUnitKey: i.satUnitKey?.trim() || 'E48',
            unitName: i.unitName?.trim() || 'Servicio',
            discount: i.discount ? new Prisma.Decimal(i.discount) : undefined,
            taxBase: new Prisma.Decimal(i.base),
            ivaRate: new Prisma.Decimal(i.ivaRate ?? i.taxRate ?? 16),
            ivaAmount: new Prisma.Decimal(i.iva),
            iepsRate: i.iepsRate ? new Prisma.Decimal(i.iepsRate) : null,
            iepsAmount: i.ieps ? new Prisma.Decimal(i.ieps) : null,
            isrRetRate: i.isrRetRate ? new Prisma.Decimal(i.isrRetRate) : null,
            isrRetAmount: i.isrRet ? new Prisma.Decimal(i.isrRet) : null,
            ivaRetRate: i.ivaRetRate ? new Prisma.Decimal(i.ivaRetRate) : null,
            ivaRetAmount: i.ivaRet ? new Prisma.Decimal(i.ivaRet) : null,
            purchaseOrderItemId: i.purchaseOrderItemId ?? null,
            goodsReceiptItemId: i.goodsReceiptItemId ?? null,
          })),
        },
      },
      include: { items: true, client: true, supplier: true },
    });
    const totalHint = `${invoice.currency} ${Number(invoice.totalAmount).toLocaleString('es-MX', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    void this.notificationHierarchy
      .notifyInvoiceCreated(userId, invoice.id, invoice.invoiceNumber, totalHint)
      .catch(() => undefined);
    return invoice;
  }

  async createInvoiceFromSalesProject(
    projectId: number,
    userId: number,
    options?: { lineIds?: number[] },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const project = await this.prisma.salesProject.findFirst({
      where: { id: projectId, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(project, tenantId, 'Proyecto');

    const order = await this.prisma.salesProjectOrder.findUnique({
      where: { projectId },
      include: {
        lines: {
          orderBy: { sortOrder: 'asc' },
          include: { product: true, invoiceItem: { select: FACTURA_DE_PARTIDA } },
        },
        invoices: { where: { deletedAt: null }, select: { id: true, invoiceNumber: true, status: true, totalAmount: true } },
        project: { include: { opportunity: { include: { client: true } } } },
      },
    });

    if (!order) {
      throw new NotFoundException('No hay orden de venta para este proyecto');
    }
    if (!order.lines.length) {
      throw new BadRequestException('La orden no tiene líneas para facturar');
    }

    const client = order.project?.opportunity?.client;
    if (!client?.id) {
      throw new BadRequestException('Cliente comercial no encontrado para facturar');
    }

    const uninvoicedLines = order.lines.filter((line) => !partidaFacturada(line));
    const selectedLines = options?.lineIds?.length
      ? uninvoicedLines.filter((line) => options.lineIds!.includes(line.id))
      : uninvoicedLines;

    if (!selectedLines.length) {
      throw new BadRequestException('No hay líneas pendientes de facturar (todas ya fueron facturadas)');
    }

    // Hoy en la empresa, no en el reloj del servidor (UTC): por la tarde la factura salía con fecha de mañana.
    const today = workDateKey(new Date());
    const due = addDaysToKey(today, 30);
    const receptorZip =
      client.fiscalZipCode?.trim() ||
      this.extractMexicanZip(client.fiscalAddress) ||
      undefined;
    const receptorRegime = client.fiscalRegime?.trim() || '601';

    const invoice = await this.createInvoice(
      {
        type: 'ACCOUNTS_RECEIVABLE',
        issueDate: today,
        dueDate: due,
        clientId: client.id,
        notes: `Factura generada desde orden ${order.orderId} — ${order.project.name}${selectedLines.length < uninvoicedLines.length ? ' (parcial)' : ''}`,
        receptorRfc: client.taxId ?? undefined,
        receptorName: client.legalName || client.name,
        receptorZipCode: receptorZip,
        receptorRegime,
        cfdiUsage: 'G03',
        satPaymentForm: '03',
        satPaymentMethod: 'PUE',
        companyId: tenantId,
        items: selectedLines.map((line) => {
          const qty = Number(line.qty);
          const unitPrice = Number(line.unitPrice);
          const lineSubtotal = qty * unitPrice;
          const sat = this.resolveSatKeysForOrderLine(line);
          return {
            description: line.name,
            quantity: qty,
            unitPrice,
            taxRate: Number(line.tax),
            // Solo un IVA ausente cae a 16 %: una línea al 0 % (exenta/tasa cero) se factura al 0 %.
            ivaRate: line.tax == null ? 16 : Number(line.tax),
            productId: line.productId ?? undefined,
            unitName: sat.unitName,
            satProductKey: sat.satProductKey,
            satUnitKey: sat.satUnitKey,
            discount: lineSubtotal * (Number(line.discount) / 100),
          };
        }),
      },
      userId,
    );

    await this.prisma.invoice.update({
      where: { id: invoice.id },
      data: { salesProjectOrderId: order.id },
    });

    const createdItems = await this.prisma.invoiceItem.findMany({
      where: { invoiceId: invoice.id },
      orderBy: { id: 'asc' },
    });
    // La partida solo admite una liga: se suelta la de la factura que se borró o se canceló.
    await this.prisma.invoiceItem.updateMany({
      where: { salesOrderLineId: { in: selectedLines.map((l) => l.id) }, invoiceId: { not: invoice.id } },
      data: { salesOrderLineId: null },
    });
    for (let i = 0; i < createdItems.length && i < selectedLines.length; i += 1) {
      await this.prisma.invoiceItem.update({
        where: { id: createdItems[i].id },
        data: { salesOrderLineId: selectedLines[i].id },
      });
    }

    return this.getInvoice(invoice.id, tenantId);
  }

  /**
   * Timbra una factura borrador llamando al PAC configurado (Facturama / SW / Finkok / Mock).
   * Pasa a SENT y persiste UUID + XML + sello + número de certificado SAT.
   */
  async stampInvoice(id: number, userId: number, companyId?: number | null) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId ?? null) },
      include: { items: { include: { product: true } } },
    });
    assertCompanyAccess(invoice, companyId, 'Factura');
    await this.assertDateNotInClosedPeriod(invoice.issueDate, companyId);
    if (invoice.isCancelled) throw new BadRequestException('La factura está cancelada');
    if (invoice.cfdiUuid) throw new BadRequestException('La factura ya está timbrada');
    if (invoice.type === 'ACCOUNTS_PAYABLE') {
      throw new BadRequestException('Esta factura la emitió un proveedor: no se timbra desde aquí.');
    }
    // Se quedó a medias (se reinició el servidor, se cortó la red al guardar). Con un proveedor que busca el folio
    // antes de emitir se puede retomar: si ya estaba timbrada la recupera y si no, la timbra.
    const atorada =
      invoice.status === 'STAMPING' &&
      this.pacService.reintentoSeguro &&
      Date.now() - new Date(invoice.updatedAt).getTime() > TIMBRADO_ATORADO_MS;
    if (invoice.status === 'STAMPING' && !atorada) {
      throw new BadRequestException('Timbrado en curso; espera un par de minutos e intenta de nuevo');
    }
    if (invoice.status !== 'DRAFT' && !atorada) {
      throw new BadRequestException('Solo facturas en borrador pueden timbrarse');
    }
    await this.assertDateNotInClosedPeriod(invoice.issueDate, companyId);
    await this.assertDateNotInClosedPeriod(new Date(), companyId);
    // Validaciones CFDI 4.0 (SAT). Detectarlas aquí evita errores oscuros del PAC.
    const issuerProfile = await this.getInvoiceIssuerProfile(companyId ?? undefined);
    const cfdiErrors = faltaParaTimbrar(invoice, issuerProfile.emisorZipCode);
    if (cfdiErrors.length > 0) {
      throw new BadRequestException(
        `Faltan datos para timbrar CFDI 4.0: ${cfdiErrors.join(', ')}.`,
      );
    }

    const emisorRfc = invoice.emisorRfc as string;
    const receptorRfc = invoice.receptorRfc as string;
    const esNotaCredito = invoice.cfdiRelationType === '01' && Boolean(invoice.cfdiRelatedUuids);
    if (esNotaCredito) await this.assertNotaCreditoCabe(invoice);

    // El mismo folio que se manda es el que se guarda. Antes se recortaba a 12 dígitos solo al guardar y el de una
    // nota de crédito (14) quedaba distinto al del comprobante.
    const serie = invoice.cfdiSerie || 'A';
    const folio = invoice.cfdiFolio || invoice.invoiceNumber.replace(/[^0-9]/g, '').slice(0, 40) || String(invoice.id);
    const entrada: PacStampInput = {
      invoiceNumber: invoice.invoiceNumber,
      serie,
      folio,
      total: Number(invoice.totalAmount),
      subtotal: Number(invoice.subtotal),
      taxTotal: Number(invoice.taxAmount),
      currency: invoice.currency || 'MXN',
      exchangeRate: invoice.exchangeRate ? Number(invoice.exchangeRate) : null,
      paymentForm: invoice.satPaymentForm || 'FP99',
      paymentMethod: invoice.satPaymentMethod || 'PUE',
      cfdiUsage: invoice.cfdiUsage || 'G03',
      tipoComprobante: invoice.cfdiRelatedUuids && invoice.cfdiRelationType === '01' ? 'E' : 'I',
      relatedUuids: invoice.cfdiRelatedUuids?.split(',').map((u) => u.trim()).filter(Boolean),
      relationType: invoice.cfdiRelationType || undefined,
      emisor: {
        rfc: emisorRfc,
        name: invoice.emisorName || 'Emisor',
        regime: invoice.emisorRegime || 'R601',
        zipCode: issuerProfile.emisorZipCode,
      },
      receptor: {
        rfc: receptorRfc,
        name: invoice.receptorName || 'Receptor',
        zipCode: invoice.receptorZipCode,
        regime: invoice.receptorRegime,
      },
      items: invoice.items.map((item) => ({
        description: item.description,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        discount: Number(item.discount),
        taxRate: Number(item.taxRate),
        satProductKey: item.satProductKey,
        satUnitKey: item.satUnitKey,
        unitName: item.unitName,
        ivaRetAmount: item.ivaRetAmount ? Number(item.ivaRetAmount) : undefined,
        isrRetAmount: item.isrRetAmount ? Number(item.isrRetAmount) : undefined,
        iepsAmount: item.iepsAmount ? Number(item.iepsAmount) : undefined,
        iepsRate: item.iepsRate ? Number(item.iepsRate) : undefined,
      })),
    };
    // Reglas del SAT que el sandbox no revisa (régimen contra RFC, uso contra régimen, cuadre…): se frenan aquí,
    // antes de reservar la factura, con un mensaje que quien factura puede corregir.
    const problemas = validarCfdiParaTimbrar(entrada, issuerProfile.emisorRfc);
    if (problemas.length) {
      throw new BadRequestException(`No se puede timbrar la factura ${invoice.invoiceNumber}: ${problemas.join(' ')}`);
    }

    // Claim atómico DRAFT → STAMPING para evitar doble timbrado concurrente.
    const claim = await this.prisma.invoice.updateMany({
      where: {
        id,
        cfdiUuid: null,
        isCancelled: false,
        ...(atorada ? { status: 'STAMPING', updatedAt: invoice.updatedAt } : { status: 'DRAFT' }),
      },
      data: { status: 'STAMPING', updatedAt: new Date() },
    });
    if (claim.count === 0) {
      const current = await this.prisma.invoice.findUnique({ where: { id } });
      if (current?.cfdiUuid) throw new BadRequestException('La factura ya está timbrada');
      throw new BadRequestException('No se pudo iniciar el timbrado (conflicto concurrente)');
    }

    let stamp: Awaited<ReturnType<PacService['stamp']>>;
    try {
      stamp = await this.pacService.stamp(entrada);
    } catch (err) {
      await this.prisma.invoice.updateMany({
        where: { id, status: 'STAMPING', cfdiUuid: null },
        data: { status: 'DRAFT' },
      });
      throw err;
    }

    if (!stamp.uuid) {
      // El PAC pudo haber timbrado aunque no devolvió el UUID: revertir a borrador invitaría a un
      // segundo timbrado. Se deja en STAMPING (bloquea reintentos) hasta que alguien lo revise.
      throw new BadRequestException(
        `El proveedor de timbrado (${stamp.provider}) respondió sin UUID: la factura ${invoice.invoiceNumber} ` +
          'quedó en «timbrando» para evitar un doble timbrado; revisa en el portal del proveedor si se emitió antes de reintentar.',
      );
    }

    const persist = await this.prisma.invoice.updateMany({
      where: { id, status: 'STAMPING', cfdiUuid: null },
      data: {
        cfdiUuid: stamp.uuid,
        cfdiStampDate: stamp.stampedAt,
        satCertNumber: stamp.satCertNumber,
        status: 'SENT',
        cfdiSerie: serie,
        cfdiFolio: folio,
        cfdiXml: stamp.xml || invoice.cfdiXml,
        pdfUrl: stamp.pdfUrl || invoice.pdfUrl,
        pacDocumentId: stamp.pacDocumentId ?? null,
        createdById: invoice.createdById ?? userId,
      },
    });
    if (persist.count === 0) {
      const existing = await this.prisma.invoice.findUnique({
        where: { id },
        include: { items: { include: { product: true } }, client: true, supplier: true, payments: true },
      });
      if (existing?.cfdiUuid) return { ...existing, pacProvider: stamp.provider };
      throw new BadRequestException('No se pudo persistir el timbrado');
    }

    // Una nota de crédito no es dinero por cobrar: baja el saldo de la factura a la que se aplica.
    if (esNotaCredito) {
      await this.prisma.invoice.update({ where: { id }, data: { status: 'CREDITED' } });
      await this.recalcularSaldoConNotas(invoice.cfdiRelatedUuids, invoice.companyId);
    }

    const updated = await this.prisma.invoice.findUniqueOrThrow({
      where: { id },
      include: { items: { include: { product: true } }, client: true, supplier: true, payments: true },
    });

    // La factura ya está timbrada ante el SAT: un fallo generando la póliza no
    // debe revertir el timbrado. Pero tampoco puede desaparecer — si se traga,
    // queda una factura timbrada sin asiento contable y los libros no cuadran
    // sin que nadie lo sepa. Se registra con los datos necesarios para
    // regenerarla a mano.
    void this.autoJournalForStampedInvoice(updated, userId, updated.companyId).catch((error) => {
      this.logger.error(
        `Factura timbrada SIN póliza contable — requiere asiento manual. ` +
          `facturaId=${updated.id} folio=${updated.invoiceNumber} uuid=${updated.cfdiUuid ?? 'n/d'} ` +
          `total=${String(updated.totalAmount)} empresa=${updated.companyId}: ` +
          (error instanceof Error ? error.message : String(error)),
        error instanceof Error ? error.stack : undefined,
      );
    });

    return { ...updated, pacProvider: stamp.provider };
  }

  async listInvoices(
    filters?: { type?: string; status?: string; from?: string; to?: string; companyId?: number | null },
    query?: PaginationQueryDto,
  ) {
    const where: any = { deletedAt: null, ...companyWhere(filters?.companyId ?? null) };
    if (filters?.type) where.type = filters.type;
    if (filters?.status) where.status = filters.status;
    if (filters?.from || filters?.to) {
      where.issueDate = {};
      if (filters.from) where.issueDate.gte = new Date(filters.from);
      if (filters.to) where.issueDate.lte = new Date(filters.to);
    }
    const include = { items: true, client: true, supplier: true, payments: true };
    const pageQuery = query ?? Object.assign(new PaginationQueryDto(), { page: 1, limit: 50 });
    const [data, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        include,
        orderBy: { issueDate: 'desc' },
        skip: pageQuery.skip,
        take: pageQuery.take,
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return buildPaginatedResponse(data.map(paraPantalla), total, pageQuery);
  }

  /** Cifras de arriba de Facturación. Borradores y canceladas no cuentan; las notas de crédito timbradas restan. */
  async getInvoicesResumen(companyId?: number | null) {
    const base: Prisma.InvoiceWhereInput = { deletedAt: null, type: 'ACCOUNTS_RECEIVABLE', ...companyWhere(companyId ?? null) };
    const esNota: Prisma.InvoiceWhereInput = { cfdiRelationType: '01', cfdiRelatedUuids: { not: null } };
    const vivas: Prisma.InvoiceWhereInput = { ...base, isCancelled: false, status: { notIn: ['DRAFT', 'STAMPING', 'CANCELLED'] } };
    const [porMoneda, notas, porTimbrar, canceladas, vencidas] = await Promise.all([
      this.prisma.invoice.groupBy({ by: ['currency'], where: { ...vivas, NOT: esNota }, _sum: { totalAmount: true, paidAmount: true }, _count: { _all: true } }),
      this.prisma.invoice.aggregate({ where: { ...vivas, ...esNota, currency: 'MXN' }, _sum: { totalAmount: true } }),
      this.prisma.invoice.count({ where: { ...base, status: { in: ['DRAFT', 'STAMPING'] } } }),
      this.prisma.invoice.count({ where: { ...base, OR: [{ isCancelled: true }, { status: 'CANCELLED' }] } }),
      this.prisma.invoice.count({
        where: { ...vivas, NOT: esNota, status: { in: [...ABIERTAS] as any }, dueDate: { lt: workDateColumn(new Date()) } },
      }),
    ]);
    // Las cifras son en pesos; lo de otra moneda va aparte, porque sumarlo sería inventar un número.
    const enPesos = porMoneda.find((g) => g.currency === 'MXN');
    const total = cents(Number(enPesos?._sum.totalAmount ?? 0));
    const cubierto = cents(Number(enPesos?._sum.paidAmount ?? 0));
    const acreditado = cents(Number(notas._sum.totalAmount ?? 0));
    return {
      facturas: porMoneda.reduce((n, g) => n + g._count._all, 0),
      facturado: cents(total - acreditado),
      // Lo cubierto incluye las notas de crédito, que no son dinero que entró.
      cobrado: cents(cubierto - acreditado),
      porCobrar: cents(total - cubierto),
      otrasMonedas: porMoneda
        .filter((g) => g.currency !== 'MXN')
        .map((g) => ({ moneda: g.currency, porCobrar: cents(Number(g._sum.totalAmount ?? 0) - Number(g._sum.paidAmount ?? 0)) }))
        .filter((g) => g.porCobrar > 0),
      porTimbrar,
      canceladas,
      vencidas,
    };
  }

  /** La factura para una pantalla: sin el XML adentro (pesa y se baja aparte), con lo que se puede hacer con ella. */
  async getInvoiceFicha(id: number, companyId?: number | null) {
    const invoice = await this.getInvoice(id, companyId);
    const porTimbrar = invoice.type === 'ACCOUNTS_RECEIVABLE' && invoice.status === 'DRAFT' && !invoice.cfdiUuid && !invoice.isCancelled;
    return {
      ...paraPantalla(invoice),
      faltaParaTimbrar: porTimbrar
        ? faltaParaTimbrar(invoice, (await this.getInvoiceIssuerProfile(companyId ?? undefined)).emisorZipCode)
        : [],
      tieneXml: Boolean(invoice.cfdiUuid && (invoice.cfdiXml || invoice.pacDocumentId)),
      tienePdf: Boolean(invoice.cfdiUuid && ((invoice.pacDocumentId && this.pacService.entregaPdf) || invoice.pdfUrl)),
      correoSugerido: invoice.client?.billingEmail?.trim() || null,
      timbradoAtorado:
        invoice.status === 'STAMPING' &&
        this.pacService.reintentoSeguro &&
        Date.now() - new Date(invoice.updatedAt).getTime() > TIMBRADO_ATORADO_MS,
    };
  }

  async getInvoice(id: number, companyId?: number | null) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId ?? null) },
      include: { items: { include: { product: true } }, client: true, supplier: true, payments: true },
    });
    assertCompanyAccess(invoice, companyId, 'Factura');
    return invoice!;
  }

  async updateInvoiceDraft(
    id: number,
    dto: {
      issueDate?: string;
      dueDate?: string;
      receptorRfc?: string;
      receptorName?: string;
      receptorRegime?: string;
      receptorZipCode?: string;
      cfdiUsage?: string;
      satPaymentMethod?: string;
      satPaymentForm?: string;
      exchangeRate?: number;
      notes?: string;
      items?: Array<{
        description: string;
        quantity: number;
        unitPrice: number;
        taxRate?: number;
        satProductKey?: string;
        satUnitKey?: string;
        unitName?: string;
        discount?: number;
        ivaRate?: number;
        iepsRate?: number;
        isrRetRate?: number;
        ivaRetRate?: number;
        purchaseOrderItemId?: number;
        goodsReceiptItemId?: number;
      }>;
    },
    userId?: number,
    companyId?: number | null,
  ) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId ?? null) },
      include: { items: { orderBy: { id: 'asc' } } },
    });
    assertCompanyAccess(invoice, companyId, 'Factura');
    await this.assertDateNotInClosedPeriod(
      dto.issueDate ? new Date(dto.issueDate) : invoice.issueDate,
      companyId,
    );
    if (invoice.status !== 'DRAFT' || invoice.cfdiUuid) {
      throw new BadRequestException('Solo borradores sin timbrar pueden editarse');
    }
    if (dto.exchangeRate != null && (invoice.currency || 'MXN').toUpperCase() === 'MXN') {
      throw new BadRequestException('Esta factura va en pesos: no lleva tipo de cambio.');
    }
    const exchangeRate = dto.exchangeRate != null ? new Prisma.Decimal(dto.exchangeRate) : undefined;

    if (dto.items?.length) {
      // Quien edita desde una pantalla que no enseña descuento ni retenciones no los manda: si el concepto es el
      // mismo de antes, se conservan (antes se perdían y el total cambiaba sin avisar).
      const previos = conceptosPrevios(dto.items, invoice.items);
      const { items, subtotal, taxAmount, totalAmount } = calcularConceptos(
        dto.items.map((item, idx) => {
          const previo = previos[idx];
          const mismo = previo && previo.description.trim() === item.description.trim() ? previo : null;
          return {
            ...item,
            discount: item.discount ?? (mismo ? Number(mismo.discount) : undefined),
            iepsRate: item.iepsRate ?? (mismo?.iepsRate != null ? Number(mismo.iepsRate) : undefined),
            isrRetRate: item.isrRetRate ?? (mismo?.isrRetRate != null ? Number(mismo.isrRetRate) : undefined),
            ivaRetRate: item.ivaRetRate ?? (mismo?.ivaRetRate != null ? Number(mismo.ivaRetRate) : undefined),
            purchaseOrderItemId: item.purchaseOrderItemId ?? previo?.purchaseOrderItemId ?? null,
            goodsReceiptItemId: item.goodsReceiptItemId ?? previo?.goodsReceiptItemId ?? null,
            // Sin esto, corregir el borrador soltaba la partida de la orden y se podía facturar dos veces.
            salesOrderLineId: previo?.salesOrderLineId ?? null,
            productId: previo?.productId ?? null,
          };
        }),
      );

      await this.prisma.$transaction(async (tx) => {
        await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
        await tx.invoice.update({
          where: { id },
          data: {
            issueDate: dto.issueDate ? new Date(dto.issueDate) : undefined,
            dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
            receptorRfc: dto.receptorRfc?.trim() ?? undefined,
            receptorName: dto.receptorName?.trim() ?? undefined,
            receptorRegime: dto.receptorRegime ? (this.normalizeFiscalRegime(dto.receptorRegime) as any) : undefined,
            receptorZipCode: dto.receptorZipCode?.trim() ?? undefined,
            cfdiUsage: dto.cfdiUsage ? (this.normalizeCfdiUsage(dto.cfdiUsage) as any) : undefined,
            satPaymentMethod: dto.satPaymentMethod
              ? (this.normalizeSatPaymentMethod(dto.satPaymentMethod) as any)
              : undefined,
            satPaymentForm: dto.satPaymentForm ? (this.normalizeSatPaymentForm(dto.satPaymentForm) as any) : undefined,
            exchangeRate,
            notes: dto.notes !== undefined ? (dto.notes?.trim() || null) : undefined,
            subtotal: new Prisma.Decimal(subtotal),
            taxAmount: new Prisma.Decimal(taxAmount),
            totalAmount: new Prisma.Decimal(totalAmount),
            matchStatus:
              invoice.type === 'ACCOUNTS_PAYABLE' && (invoice.purchaseOrderId || invoice.goodsReceiptId)
                ? 'PENDING'
                : undefined,
            items: {
              create: items.map((i) => ({
                description: i.description.trim(),
                quantity: new Prisma.Decimal(i.quantity),
                unitPrice: new Prisma.Decimal(i.unitPrice),
                taxRate: new Prisma.Decimal(i.tasa),
                total: new Prisma.Decimal(i.total),
                discount: new Prisma.Decimal(i.discount || 0),
                taxBase: new Prisma.Decimal(i.base),
                ivaRate: new Prisma.Decimal(i.tasa),
                ivaAmount: new Prisma.Decimal(i.iva),
                iepsRate: i.iepsRate ? new Prisma.Decimal(i.iepsRate) : null,
                iepsAmount: i.ieps ? new Prisma.Decimal(i.ieps) : null,
                isrRetRate: i.isrRetRate ? new Prisma.Decimal(i.isrRetRate) : null,
                isrRetAmount: i.isrRet ? new Prisma.Decimal(i.isrRet) : null,
                ivaRetRate: i.ivaRetRate ? new Prisma.Decimal(i.ivaRetRate) : null,
                ivaRetAmount: i.ivaRet ? new Prisma.Decimal(i.ivaRet) : null,
                satProductKey: i.satProductKey?.trim() || null,
                satUnitKey: i.satUnitKey?.trim() || null,
                unitName: i.unitName?.trim() || 'Servicio',
                purchaseOrderItemId: i.purchaseOrderItemId,
                goodsReceiptItemId: i.goodsReceiptItemId,
                salesOrderLineId: i.salesOrderLineId,
                productId: i.productId,
              })),
            },
          },
        });
      });
    } else {
      await this.prisma.invoice.update({
        where: { id },
        data: {
          issueDate: dto.issueDate ? new Date(dto.issueDate) : undefined,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
          receptorRfc: dto.receptorRfc?.trim() ?? undefined,
          receptorName: dto.receptorName?.trim() ?? undefined,
          receptorRegime: dto.receptorRegime ? (this.normalizeFiscalRegime(dto.receptorRegime) as any) : undefined,
          receptorZipCode: dto.receptorZipCode?.trim() ?? undefined,
          cfdiUsage: dto.cfdiUsage ? (this.normalizeCfdiUsage(dto.cfdiUsage) as any) : undefined,
          satPaymentMethod: dto.satPaymentMethod
            ? (this.normalizeSatPaymentMethod(dto.satPaymentMethod) as any)
            : undefined,
          satPaymentForm: dto.satPaymentForm ? (this.normalizeSatPaymentForm(dto.satPaymentForm) as any) : undefined,
          exchangeRate,
          notes: dto.notes !== undefined ? (dto.notes?.trim() || null) : undefined,
        },
      });
    }

    if (invoice.type === 'ACCOUNTS_PAYABLE' && (invoice.purchaseOrderId || invoice.goodsReceiptId)) {
      return this.evaluateThreeWayMatch(id, userId, companyId);
    }
    return this.getInvoice(id, companyId);
  }

  async getInvoiceIssuerProfile(companyId?: number) {
    const settings = await this.prisma.systemSetting.findMany({
      where: {
        category: { in: ['empresa', 'fiscal'] },
        ...(companyId != null && Number(companyId) > 0
          ? { OR: [{ companyId: null }, { companyId: Number(companyId) }] }
          : { companyId: null }),
      },
      select: { key: true, value: true, label: true, companyId: true },
    });
    // Prefer tenant overrides over platform defaults for the same key
    const byKey = new Map<string, { key: string; value: string; label: string | null }>();
    for (const row of settings) {
      if (row.companyId == null) {
        if (!byKey.has(row.key)) byKey.set(row.key, row);
      } else {
        byKey.set(row.key, row);
      }
    }
    const merged = [...byKey.values()];

    const emisorRfc = this.pickSettingValue(merged, ['rfc', 'fiscalrfc', 'empresarfc']);
    const emisorName = this.pickSettingValue(merged, ['razonsocial', 'nombreempresa', 'empresa', 'socialname']);
    const emisorRegime = this.pickSettingValue(merged, ['regimenfiscal', 'regimen']);
    const emisorZipCode = this.pickSettingValue(merged, ['codigopostal', 'cp', 'zip']);

    if (emisorRfc || emisorName || emisorRegime || emisorZipCode) {
      return {
        emisorRfc: emisorRfc || null,
        emisorName: emisorName || null,
        emisorRegime: emisorRegime || null,
        emisorZipCode: emisorZipCode || null,
        source: 'settings',
      };
    }

    const company = companyId
      ? await this.prisma.companyProfile.findFirst({
          where: { id: companyId, isActive: true },
          select: { rfc: true, legalName: true, fiscalRegime: true, fiscalPostalCode: true },
        })
      : await this.prisma.companyProfile.findFirst({
          where: { isPrimary: true, isActive: true },
          select: { rfc: true, legalName: true, fiscalRegime: true, fiscalPostalCode: true },
        });
    if (company) {
      return {
        emisorRfc: company.rfc || null,
        emisorName: company.legalName || null,
        emisorRegime: company.fiscalRegime || null,
        emisorZipCode: company.fiscalPostalCode || null,
        source: 'company_profile',
      };
    }

    const latestInvoiceWithIssuer = await this.prisma.invoice.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { emisorRfc: { not: null } },
          { emisorName: { not: null } },
          { emisorRegime: { not: null } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: {
        emisorRfc: true,
        emisorName: true,
        emisorRegime: true,
      },
    });

    return {
      emisorRfc: latestInvoiceWithIssuer?.emisorRfc || null,
      emisorName: latestInvoiceWithIssuer?.emisorName || null,
      emisorRegime: latestInvoiceWithIssuer?.emisorRegime || null,
      emisorZipCode: null,
      source: latestInvoiceWithIssuer ? 'latest_invoice' : 'empty',
    };
  }

  async deleteInvoice(id: number, userId: number, companyId?: number | null) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      include: { payments: { select: { id: true } } },
    });

    assertCompanyAccess(invoice, companyId, 'Factura');
    await this.assertDateNotInClosedPeriod(invoice.issueDate, companyId);
    if (invoice.deletedAt) {
      throw new NotFoundException('Factura no encontrada');
    }

    if (invoice.payments.length > 0) {
      throw new BadRequestException('No se puede eliminar una factura con pagos registrados.');
    }

    if (!invoice.isCancelled && invoice.status !== 'DRAFT') {
      throw new BadRequestException('Solo se pueden eliminar facturas en borrador o canceladas.');
    }

    return this.prisma.invoice.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        updatedAt: new Date(),
        createdById: invoice.createdById ?? userId,
      },
      select: { id: true, invoiceNumber: true, deletedAt: true },
    });
  }

  async registerPayment(dto: {
    invoiceId: number;
    amount: number;
    paymentDate: string;
    method?: string;
    reference?: string;
    bankAccountId?: number;
    notes?: string;
    satPaymentForm?: string;
    speiTrackingKey?: string;
    exchangeRate?: number;
    operationNumber?: string;
    stampComplement?: boolean;
    /**
     * FIN-05: el cobro ya está en el estado de cuenta. Se liga a ese movimiento real en vez de crear
     * uno sintético (que luego salía dos veces) y no se vuelve a mover el saldo de la cuenta.
     */
    movimientoExistenteId?: number;
  }, userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.assertDateNotInClosedPeriod(new Date(dto.paymentDate), tenantId);

    if (!Number.isFinite(dto.amount) || dto.amount <= 0) {
      throw new BadRequestException('El monto del pago debe ser mayor a cero');
    }

    const speiKey = dto.speiTrackingKey?.trim() || null;
    if (speiKey) {
      const dup = await this.prisma.payment.findFirst({
        where: { speiTrackingKey: speiKey, ...companyWhere(tenantId) },
      });
      if (dup) throw new BadRequestException('La clave de rastreo SPEI ya está registrada');
    }

    const [payment, invoice] = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM invoices WHERE id = ${dto.invoiceId} FOR UPDATE`;
      const locked = await tx.invoice.findFirst({
        where: { id: dto.invoiceId, ...companyWhere(tenantId) },
      });
      if (!locked) throw new NotFoundException('Factura no encontrada');
      if (locked.isCancelled) throw new BadRequestException('La factura está cancelada');
      if (locked.deletedAt) throw new NotFoundException('Factura no encontrada');
      // Cobrar un borrador lo saca de borrador, y entonces ya no hay forma de timbrarlo.
      if (locked.type === 'ACCOUNTS_RECEIVABLE' && (locked.status === 'DRAFT' || locked.status === 'STAMPING') && !locked.cfdiUuid) {
        throw new BadRequestException('Primero timbra la factura: todavía es un borrador');
      }

      // Gate 3-way match en CXP ligadas a OC/GR
      if (
        locked.type === 'ACCOUNTS_PAYABLE' &&
        (locked.purchaseOrderId || locked.goodsReceiptId) &&
        locked.matchStatus !== 'MATCHED' &&
        locked.matchStatus !== 'WAIVED' &&
        locked.matchStatus !== 'NOT_REQUIRED'
      ) {
        throw new BadRequestException(
          `3-way match pendiente (${locked.matchStatus}): resuelve variaciones o exime el match antes de pagar.`,
        );
      }

      let paymentBankAccount: { id: number; companyId: number } | null = null;
      if (dto.bankAccountId) {
        paymentBankAccount = await tx.bankAccount.findFirst({
          where: { id: dto.bankAccountId, ...companyWhere(tenantId) },
          select: { id: true, companyId: true },
        });
        if (!paymentBankAccount) {
          throw new NotFoundException('Cuenta bancaria no encontrada');
        }
      }

      const newPaid = Number(locked.paidAmount) + dto.amount;
      const total = Number(locked.totalAmount);
      if (newPaid > total + 0.01) {
        throw new BadRequestException(
          `El pago excede el saldo pendiente (pagado ${Number(locked.paidAmount).toFixed(2)} de ${total.toFixed(2)})`,
        );
      }
      const newStatus = newPaid >= total - 0.01 ? 'PAID' : 'PARTIALLY_PAID';
      const isDebit = locked.type === 'ACCOUNTS_PAYABLE';

      // FIN-05: con movimiento real, se bloquea ese movimiento y se valida antes de tocar la factura:
      // mismo sentido y que no respalde ya otro pago (reintentos y dobles clics no cobran dos veces).
      let realMov: { id: number; companyId: number } | null = null;
      if (dto.movimientoExistenteId) {
        await tx.$executeRaw`SELECT id FROM bank_transactions WHERE id = ${dto.movimientoExistenteId} FOR UPDATE`;
        const real = await tx.bankTransaction.findFirst({
          where: { id: dto.movimientoExistenteId, ...companyWhere(tenantId) },
          select: { id: true, isDebit: true, companyId: true },
        });
        if (!real) throw new NotFoundException('Movimiento de banco no encontrado');
        if (real.isDebit !== isDebit) {
          throw new BadRequestException(
            isDebit ? 'Un pago a proveedor se liga a un cargo, no a un abono' : 'Un cobro se liga a un abono, no a un cargo',
          );
        }
        const yaLigado = await tx.movimientoVinculo.findFirst({
          where: { bankTransactionId: real.id, origen: 'PAGO' },
          select: { id: true },
        });
        if (yaLigado) throw new BadRequestException('Este movimiento ya respalda un pago registrado');
        realMov = { id: real.id, companyId: requireCompanyId(real.companyId) };
      }

      const createdPayment = await tx.payment.create({
        data: {
          invoiceId: dto.invoiceId,
          amount: new Prisma.Decimal(dto.amount),
          paymentDate: new Date(dto.paymentDate),
          method: (dto.method as any) || 'SPEI',
          reference: dto.reference?.trim() || null,
          bankAccountId: dto.bankAccountId ?? null,
          notes: dto.notes?.trim() || null,
          createdById: userId,
          companyId: tenantId,
          satPaymentForm: this.normalizeSatPaymentForm(
            dto.satPaymentForm || this.methodToSatPaymentForm(dto.method),
          ) as any,
          speiTrackingKey: speiKey,
          exchangeRate: dto.exchangeRate ? new Prisma.Decimal(dto.exchangeRate) : null,
          operationNumber: dto.operationNumber?.trim() || null,
        },
      });

      const paidClaim = await tx.invoice.updateMany({
        where: { id: dto.invoiceId, paidAmount: locked.paidAmount },
        data: { paidAmount: new Prisma.Decimal(newPaid), status: newStatus },
      });
      if (paidClaim.count === 0) {
        throw new BadRequestException('Conflicto al registrar el pago; reintenta');
      }

      if (realMov) {
        await tx.movimientoVinculo.create({
          data: {
            origen: 'PAGO',
            origenId: createdPayment.id,
            bankTransactionId: realMov.id,
            createdById: userId,
            companyId: requireCompanyId(realMov.companyId),
          },
        });
      } else if (paymentBankAccount) {
        const movimientoBanco = await tx.bankTransaction.create({
          data: {
            bankAccountId: paymentBankAccount.id,
            transactionDate: new Date(dto.paymentDate),
            description: `Pago factura ${locked.invoiceNumber}`,
            amount: new Prisma.Decimal(dto.amount),
            isDebit,
            externalRef: dto.reference?.trim() || dto.operationNumber?.trim() || null,
            speiTrackingKey: speiKey,
            concept: dto.notes?.trim() || `Pago ${locked.invoiceNumber}`,
            counterpartyName: locked.receptorName?.trim() || null,
            counterpartyRfc: locked.receptorRfc?.trim() || null,
            companyId: requireCompanyId(paymentBankAccount.companyId),
          },
        });

        // Mesa contable: el cobro o pago queda ligado al movimiento de banco que lo respalda.
        await tx.movimientoVinculo.create({
          data: {
            origen: 'PAGO',
            origenId: createdPayment.id,
            bankTransactionId: movimientoBanco.id,
            createdById: userId,
            companyId: requireCompanyId(paymentBankAccount.companyId),
          },
        });

        await tx.bankAccount.update({
          where: { id: paymentBankAccount.id },
          data: {
            currentBalance: isDebit
              ? { decrement: new Prisma.Decimal(dto.amount) }
              : { increment: new Prisma.Decimal(dto.amount) },
            lastSyncAt: new Date(),
          },
        });
      }

      return [createdPayment, locked] as const;
    });

    const amountLabel = `${invoice.currency} ${dto.amount.toLocaleString('es-MX', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    void this.notificationHierarchy
      .notifyPaymentRegistered(userId, payment.id, invoice.invoiceNumber, amountLabel)
      .catch(() => undefined);

    const newPaid = Number(invoice.paidAmount) + dto.amount;
    const fullyPaid = newPaid >= Number(invoice.totalAmount) - 0.01;
    this.domainEvents.publishEntityLifecycle('created', {
      entityType: 'PAYMENT',
      entityId: payment.id,
      companyId: invoice.companyId,
      userId,
      payload: {
        paymentId: payment.id,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        amount: dto.amount,
        currency: invoice.currency,
        status: fullyPaid ? 'PAID' : 'PARTIALLY_PAID',
      },
    });
    if (fullyPaid) {
      this.domainEvents.publishEntityLifecycle('updated', {
        entityType: 'INVOICE',
        entityId: invoice.id,
        companyId: invoice.companyId,
        userId,
        payload: {
          fullyPaid: true,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          totalAmount: Number(invoice.totalAmount),
          currency: invoice.currency,
          type: invoice.type,
        },
      });
    }

    let journalEntryId: number | null = null;
    try {
      const journal = await this.autoJournalForPayment(payment, invoice, userId, invoice.companyId);
      journalEntryId = journal?.id ?? null;
    } catch (error) {
      // El pago ya está guardado, así que fallar aquí no puede tumbar la
      // operación. Pero tragarlo en silencio deja dinero cobrado sin asiento y
      // los libros descuadrados sin que nadie lo sepa: se registra con lo justo
      // para rehacer la póliza a mano y localizarla por su referencia.
      this.logger.error(
        `Pago registrado SIN póliza contable — requiere asiento manual. ` +
          `pagoId=${payment.id} referencia=PAY-${payment.id} facturaId=${invoice.id} ` +
          `folio=${invoice.invoiceNumber} importe=${dto.amount} ${invoice.currency} ` +
          `empresa=${invoice.companyId}: ` +
          (error instanceof Error ? error.message : String(error)),
        error instanceof Error ? error.stack : undefined,
      );
    }

    const shouldStampComplement =
      Boolean(dto.stampComplement) ||
      (invoice.satPaymentMethod === 'PPD' && invoice.cfdiUuid && !invoice.isCancelled);

    if (shouldStampComplement) {
      try {
        const complement = await this.stampPaymentComplement(payment.id, userId, tenantId);
        return { ...payment, journalEntryId, complement };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Error al timbrar complemento';
        return { ...payment, journalEntryId, complementStampWarning: message };
      }
    }

    return { ...payment, journalEntryId };
  }

  async getInvoiceXml(id: number, companyId?: number | null) {
    // Sin la empresa, companyWhere(null) es deny-all y esto respondía 404 siempre:
    // descargar el XML de una factura timbrada nunca funcionó.
    const invoice = await this.getInvoice(id, companyId);
    let xml = invoice.cfdiXml;
    if (invoice.cfdiUuid && !xml && invoice.pacDocumentId) {
      // Quedó timbrada sin XML (falló la descarga al timbrar): se trae ahora y se guarda.
      xml = await this.pacService.downloadXml(invoice.pacDocumentId);
      if (xml) await this.prisma.invoice.update({ where: { id: invoice.id }, data: { cfdiXml: xml } });
    }
    if (!invoice.cfdiUuid || !xml) {
      throw new BadRequestException('La factura no tiene XML CFDI timbrado');
    }
    const safeName = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      filename: `${safeName}.xml`,
      contentType: 'application/xml',
      body: xml,
    };
  }

  async getInvoicePdf(id: number, companyId?: number | null) {
    const invoice = await this.getInvoice(id, companyId);
    const filename = `${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    // Facturama no publica una URL del PDF: se baja con las credenciales de la cuenta por el Id del CFDI.
    if (invoice.pacDocumentId && this.pacService.entregaPdf) {
      return { body: await this.pacService.downloadPdf(invoice.pacDocumentId), filename };
    }
    if (!invoice.pdfUrl) {
      throw new BadRequestException('PDF no disponible para esta factura (el PAC no generó representación impresa)');
    }
    return { url: invoice.pdfUrl, filename };
  }

  // ── Archivos y cancelación del complemento de pago ────────────────

  private async pagoConComplemento(paymentId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const pago = await this.prisma.payment.findFirst({
      where: { id: paymentId, invoice: { deletedAt: null, ...companyWhere(tenantId) } },
      include: { invoice: true },
    });
    if (!pago) throw new NotFoundException('Pago no encontrado');
    if (!pago.cfdiPaymentUuid) throw new BadRequestException('Este pago no tiene complemento timbrado');
    return pago;
  }

  async getComplementXml(paymentId: number, companyId?: number | null) {
    const pago = await this.pagoConComplemento(paymentId, companyId);
    let xml = pago.cfdiXml;
    if (!xml && pago.pacDocumentId) {
      xml = await this.pacService.downloadXml(pago.pacDocumentId);
      if (xml) await this.prisma.payment.update({ where: { id: pago.id }, data: { cfdiXml: xml } });
    }
    if (!xml) throw new BadRequestException('No hay XML guardado de este complemento');
    return { filename: `${nombreDeComplemento(pago)}.xml`, contentType: 'application/xml', body: xml };
  }

  async getComplementPdf(paymentId: number, companyId?: number | null) {
    const pago = await this.pagoConComplemento(paymentId, companyId);
    if (!pago.pacDocumentId || !this.pacService.entregaPdf) {
      throw new BadRequestException('PDF no disponible para este complemento');
    }
    return { filename: `${nombreDeComplemento(pago)}.pdf`, body: await this.pacService.downloadPdf(pago.pacDocumentId) };
  }

  /** Cancela el complemento ante el SAT. El pago se queda registrado y se le puede timbrar otro. */
  async cancelPaymentComplement(
    paymentId: number,
    dto: { cancelReason?: string; substitutionUuid?: string },
    companyId?: number | null,
  ) {
    const pago = await this.pagoConComplemento(paymentId, companyId);
    await this.assertDateNotInClosedPeriod(pago.paymentDate, companyId);
    await this.assertDateNotInClosedPeriod(new Date(), companyId);
    const uuid = pago.cfdiPaymentUuid as string;
    const motivo = motivoDeCancelacion(dto.cancelReason || '02', dto.substitutionUuid, uuid);
    if (!pago.invoice.emisorRfc) throw new BadRequestException('La factura no tiene RFC del emisor');
    const r = await this.pacService.cancel({
      uuid,
      emisorRfc: pago.invoice.emisorRfc,
      cancelReason: motivo,
      substitutionUuid: dto.substitutionUuid?.trim() || null,
      pacDocumentId: pago.pacDocumentId,
      serie: 'P',
      folio: String(pago.id),
    });
    if (r.accepted === false) {
      throw new BadRequestException(
        r.pendiente
          ? 'El SAT recibió la solicitud, pero el cliente tiene que aceptarla. El complemento sigue vigente; vuelve a cancelarlo cuando conteste.'
          : 'El proveedor de timbrado no aceptó la cancelación del complemento. Reintenta en unos minutos.',
      );
    }
    await this.prisma.payment.update({
      where: { id: pago.id },
      data: {
        cfdiPaymentUuid: null,
        pacDocumentId: null,
        cfdiXml: null,
        cfdiCancelledUuid: uuid,
        cfdiCancelledAt: r.cancelledAt,
      },
    });
    return { paymentId: pago.id, cancelledUuid: uuid, cancelledAt: r.cancelledAt };
  }

  // ── Banking ───────────────────────────────────────────────────────
  async createBankAccount(dto: {
    name: string;
    bankName: string;
    accountNumber: string;
    clabe?: string;
    currency?: string;
    bankCode?: string;
    rfc?: string;
    accountType?: string;
    branch?: string;
    speiEnabled?: boolean;
    currentBalance?: number;
    companyId?: number | null;
  }) {
    const companyId = requireCompanyId(dto.companyId);
    // El saldo inicial es el único que se teclea: de aquí en adelante lo mueven
    // los movimientos importados. Si se ignora, la cuenta nace en cero y la
    // primera conciliación arrastra el descuadre del saldo de apertura.
    const saldoInicial = Number(dto.currentBalance);
    return this.prisma.bankAccount.create({
      data: {
        name: dto.name.trim(),
        bankName: dto.bankName.trim(),
        accountNumber: dto.accountNumber.trim(),
        clabe: dto.clabe?.trim() || null,
        currency: dto.currency || 'MXN',
        currentBalance: Number.isFinite(saldoInicial) ? saldoInicial : 0,
        bankCode: dto.bankCode?.trim() || null,
        rfc: dto.rfc?.trim() || null,
        accountType: dto.accountType?.trim() || null,
        branch: dto.branch?.trim() || null,
        speiEnabled: dto.speiEnabled ?? true,
        companyId,
      },
    });
  }

  async listBankAccounts(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.bankAccount.findMany({
      where: { isActive: true, ...companyWhere(tenantId) },
      orderBy: { name: 'asc' },
    });
  }

  /** Lo mínimo para elegir la cuenta de un cobro: ni saldo, ni número, ni CLABE. */
  async cuentasDeCobro(companyId?: number | null) {
    return this.prisma.bankAccount.findMany({
      where: { isActive: true, ...companyWhere(requireCompanyId(companyId)) },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, bankName: true, currency: true },
    });
  }

  async updateBankAccount(
    id: number,
    dto: Partial<{
      name: string;
      bankName: string;
      accountNumber: string;
      clabe: string;
      isActive: boolean;
    }>,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const account = await this.prisma.bankAccount.findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(account, tenantId, 'Cuenta bancaria');
    return this.prisma.bankAccount.update({
      where: { id },
      data: {
        name: dto.name?.trim() ?? undefined,
        bankName: dto.bankName?.trim() ?? undefined,
        accountNumber: dto.accountNumber?.trim() ?? undefined,
        clabe: dto.clabe !== undefined ? (dto.clabe?.trim() || null) : undefined,
        isActive: dto.isActive ?? undefined,
      },
    });
  }

  async importBankTransactions(
    bankAccountId: number,
    transactions: Array<{
      transactionDate: string;
      description: string;
      amount: number;
      isDebit: boolean;
      externalRef?: string;
      speiTrackingKey?: string;
      counterpartyRfc?: string;
      counterpartyName?: string;
      counterpartyClabe?: string;
      counterpartyBank?: string;
      concept?: string;
      beneficiaryRef?: string;
    }>,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const account = await this.prisma.bankAccount.findFirst({
      where: { id: bankAccountId, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(account, tenantId, 'Cuenta bancaria');
    const accountCompanyId = requireCompanyId(account.companyId);
    for (const t of transactions) {
      await this.assertDateNotInClosedPeriod(new Date(t.transactionDate), tenantId);
    }
    // FIN-04: lo que ya está en la cuenta (mismo día, importe, sentido y referencia) no se vuelve a meter.
    const fechas = transactions.map((t) => new Date(t.transactionDate).getTime()).filter(Number.isFinite);
    const existentes = fechas.length
      ? await this.prisma.bankTransaction.findMany({
          where: {
            bankAccountId,
            transactionDate: { gte: new Date(Math.min(...fechas) - 86_400_000), lte: new Date(Math.max(...fechas) + 86_400_000) },
          },
          select: { transactionDate: true, amount: true, isDebit: true, externalRef: true, description: true },
        })
      : [];
    const { nuevos, duplicados } = separarDuplicados(
      transactions.map((t) => ({ ...t, date: t.transactionDate, reference: t.externalRef })),
      existentes.map((e) => ({ date: e.transactionDate, amount: Number(e.amount), isDebit: e.isDebit, reference: e.externalRef, description: e.description })),
    );
    const creados = await this.prisma.bankTransaction.createMany({
      data: nuevos.map((t) => ({
        bankAccountId,
        transactionDate: new Date(t.transactionDate),
        description: t.description.trim(),
        amount: new Prisma.Decimal(t.amount),
        isDebit: t.isDebit,
        externalRef: t.externalRef?.trim() || null,
        speiTrackingKey: t.speiTrackingKey?.trim() || null,
        counterpartyRfc: t.counterpartyRfc?.trim() || null,
        counterpartyName: t.counterpartyName?.trim() || null,
        counterpartyClabe: t.counterpartyClabe?.trim() || null,
        counterpartyBank: t.counterpartyBank?.trim() || null,
        concept: t.concept?.trim() || null,
        beneficiaryRef: t.beneficiaryRef?.trim() || null,
        companyId: accountCompanyId,
      })),
    });
    return { count: creados.count, duplicados: duplicados.length };
  }

  async listBankTransactions(
    bankAccountId: number,
    filters?: { from?: string; to?: string },
    query?: PaginationQueryDto,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const account = await this.prisma.bankAccount.findFirst({
      where: { id: bankAccountId, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(account, tenantId, 'Cuenta bancaria');
    const where: any = { bankAccountId, ...companyWhere(tenantId) };
    if (filters?.from || filters?.to) {
      where.transactionDate = {};
      if (filters.from) where.transactionDate.gte = new Date(filters.from);
      if (filters.to) where.transactionDate.lte = new Date(filters.to);
    }
    const pageQuery = query ?? Object.assign(new PaginationQueryDto(), { page: 1, limit: 50 });
    const [data, total] = await Promise.all([
      this.prisma.bankTransaction.findMany({
        where,
        include: { reconciliation: true },
        orderBy: { transactionDate: 'desc' },
        skip: pageQuery.skip,
        take: pageQuery.take,
      }),
      this.prisma.bankTransaction.count({ where }),
    ]);
    return buildPaginatedResponse(data, total, pageQuery);
  }

  async reconcileTransaction(
    transactionId: number,
    dto: { matchedAmount: number; notes?: string },
    userId: number,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const tx = await this.prisma.bankTransaction.findFirst({
      where: { id: transactionId, ...companyWhere(tenantId) },
      include: { reconciliation: true, bankAccount: true },
    });
    if (!tx) throw new NotFoundException('Transacción no encontrada');
    assertCompanyAccess(tx, tenantId, 'Transacción bancaria');
    assertCompanyAccess(tx.bankAccount, tenantId, 'Cuenta bancaria');
    await this.assertDateNotInClosedPeriod(tx.transactionDate, tenantId);
    if (tx.reconciliation) {
      throw new BadRequestException('Esta transacción ya está conciliada');
    }
    const matched = Number(dto.matchedAmount);
    if (!Number.isFinite(matched) || Math.abs(matched - Number(tx.amount)) > 0.01) {
      throw new BadRequestException(
        `El monto conciliado (${matched}) no coincide con la transacción (${Number(tx.amount)})`,
      );
    }
    try {
      return await this.prisma.bankReconciliation.create({
        data: {
          bankAccountId: tx.bankAccountId,
          bankTransactionId: transactionId,
          status: 'MATCHED',
          matchedAmount: new Prisma.Decimal(matched),
          notes: dto.notes?.trim() || null,
          reconciledAt: new Date(),
          reconciledById: userId,
          companyId: requireCompanyId(tx.bankAccount.companyId),
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new BadRequestException('Esta transacción ya está conciliada');
      }
      throw err;
    }
  }

  // ── Cost Centers ──────────────────────────────────────────────────
  async createCostCenter(
    dto: { code: string; name: string; departmentId?: number; defaultAccountId?: number },
    companyId?: number | null,
  ) {
    const cid = await this.resolveCompanyId(companyId);
    return this.prisma.costCenter.create({
      data: {
        code: dto.code,
        name: dto.name,
        departmentId: dto.departmentId,
        defaultAccountId: dto.defaultAccountId,
        companyId: cid,
      } as any,
    });
  }

  async listCostCenters(companyId?: number | null) {
    const cid = await this.resolveCompanyId(companyId);
    return this.prisma.costCenter.findMany({
      where: { isActive: true, companyId: cid },
      include: { department: true },
      orderBy: { code: 'asc' },
    });
  }

  // ── Budgets ───────────────────────────────────────────────────────
  async createBudget(
    dto: { name: string; costCenterId: number; year: number; month?: number; plannedAmount: number; notes?: string },
    companyId?: number | null,
  ) {
    const cid = await this.resolveCompanyId(companyId);
    const costCenter = await this.prisma.costCenter.findFirst({
      where: { id: dto.costCenterId, companyId: cid },
      select: { id: true },
    });
    if (!costCenter) throw new NotFoundException('Centro de costo no encontrado');
    return this.prisma.budget.create({
      data: {
        name: dto.name.trim(),
        costCenterId: dto.costCenterId,
        year: dto.year,
        month: dto.month ?? null,
        plannedAmount: new Prisma.Decimal(dto.plannedAmount),
        notes: dto.notes?.trim() || null,
        companyId: cid,
      },
      include: { costCenter: true },
    });
  }

  async listBudgets(filters?: { costCenterId?: number; year?: number }, companyId?: number | null) {
    const cid = await this.resolveCompanyId(companyId);
    const where: any = { companyId: cid };
    if (filters?.costCenterId) where.costCenterId = filters.costCenterId;
    if (filters?.year) where.year = filters.year;
    return this.prisma.budget.findMany({
      where,
      include: { costCenter: true },
      orderBy: [{ year: 'desc' }, { month: 'asc' }],
    });
  }

  async getBudgetVsActual(costCenterId: number, year: number, companyId?: number | null) {
    const cid = await this.resolveCompanyId(companyId);
    const budgets = await this.prisma.budget.findMany({
      where: { costCenterId, year, companyId: cid },
      orderBy: { month: 'asc' },
    });
    return budgets.map((b) => ({
      ...b,
      variance: Number(b.plannedAmount) - Number(b.actualAmount),
      variancePercent: Number(b.plannedAmount) > 0 ? ((Number(b.plannedAmount) - Number(b.actualAmount)) / Number(b.plannedAmount)) * 100 : 0,
    }));
  }

  // ── CFDI Cancel ───────────────────────────────────────────────────
  async cancelInvoice(
    id: number,
    dto: { cancelReason: string; substitutionUuid?: string },
    userId: number,
    companyId?: number | null,
  ) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
    });
    assertCompanyAccess(invoice, companyId, 'Factura');
    await this.assertDateNotInClosedPeriod(invoice.issueDate, companyId);
    await this.assertDateNotInClosedPeriod(new Date(), companyId);
    if (invoice.isCancelled) throw new BadRequestException('La factura ya está cancelada');
    if (!invoice.cfdiUuid) throw new BadRequestException('La factura no tiene UUID CFDI para cancelar');
    if (!invoice.emisorRfc) throw new BadRequestException('La factura no tiene RFC del emisor');

    const reasonNorm = motivoDeCancelacion(dto.cancelReason, dto.substitutionUuid, invoice.cfdiUuid);

    // El SAT no cancela una factura con comprobantes vigentes que dependen de ella.
    const complementos = await this.prisma.payment.count({ where: { invoiceId: id, cfdiPaymentUuid: { not: null } } });
    if (complementos > 0) {
      throw new BadRequestException(
        `Esta factura tiene ${contarEs(complementos, 'complemento')} de pago vigente${complementos === 1 ? '' : 's'}: cancélalo${complementos === 1 ? '' : 's'} primero.`,
      );
    }
    const notas = await this.notasDeCreditoVivas(invoice.cfdiUuid, invoice.companyId);
    if (notas.length > 0) {
      throw new BadRequestException(
        `Esta factura tiene una nota de crédito vigente (${notas.map((n) => n.invoiceNumber).join(', ')}): cancélala primero.`,
      );
    }

    const cancelResult = await this.pacService.cancel({
      uuid: invoice.cfdiUuid,
      emisorRfc: invoice.emisorRfc,
      cancelReason: reasonNorm,
      substitutionUuid: dto.substitutionUuid || null,
      pacDocumentId: invoice.pacDocumentId,
      serie: invoice.cfdiSerie,
      folio: invoice.cfdiFolio,
    });

    if (cancelResult.accepted === false && !cancelResult.pendiente) {
      throw new BadRequestException('El proveedor de timbrado no aceptó la cancelación: la factura sigue vigente. Reintenta en unos minutos.');
    }
    if (cancelResult.pendiente) {
      const enEspera = await this.prisma.invoice.update({
        where: { id },
        data: {
          cancelRequestedAt: invoice.cancelRequestedAt ?? new Date(),
          cancelReason: reasonNorm,
          substitutionUuid: dto.substitutionUuid?.trim() || null,
        },
        include: { items: true, client: true, supplier: true },
      });
      return { ...paraPantalla(enEspera), cancelacionPendiente: true, plazo: cancelResult.plazo ?? null };
    }
    return this.dejarCancelada(
      invoice,
      { motivo: reasonNorm, sustituto: dto.substitutionUuid?.trim() || null, cuando: cancelResult.cancelledAt },
      userId,
    );
  }

  /** Ya quedó cancelada ante el SAT: se marca, se revierte su póliza y, si era nota de crédito, se regresa el saldo. */
  private async dejarCancelada(
    invoice: { id: number; companyId: number; cfdiRelationType?: string | null; cfdiRelatedUuids?: string | null },
    c: { motivo: string | null; sustituto: string | null; cuando: Date },
    userId: number,
  ) {
    const id = invoice.id;
    const cancelada = await this.prisma.invoice.update({
      where: { id },
      data: {
        isCancelled: true,
        cancelledAt: c.cuando,
        cancelRequestedAt: null,
        cancelReason: c.motivo,
        substitutionUuid: c.sustituto,
        status: 'CANCELLED',
      },
      include: { items: true, client: true, supplier: true },
    });
    if (invoice.cfdiRelationType === '01' && invoice.cfdiRelatedUuids) {
      await this.recalcularSaldoConNotas(invoice.cfdiRelatedUuids, invoice.companyId);
    }

    // FIN-09: la factura cancelada ya no es ingreso. Se revierte su póliza de timbrado (`INV-STAMP-<id>`)
    // con contrapóliza y quién lo hizo. Ante el SAT ya quedó cancelada: si la reversa falla (periodo
    // cerrado, p. ej.) no se deshace la cancelación; queda en el log para corregirla en Contabilidad.
    const poliza = await this.prisma.journalEntry.findFirst({
      where: { reference: `INV-STAMP-${id}`, status: 'POSTED', ...companyWhere(invoice.companyId) },
      select: { id: true },
    });
    if (poliza) {
      await this.reverseJournalEntry(poliza.id, userId, invoice.companyId).catch((err) =>
        this.logger.warn(`Factura ${id} cancelada sin revertir su póliza ${poliza.id}: ${String((err as Error)?.message ?? err)}`),
      );
    }
    return paraPantalla(cancelada);
  }

  /** ¿Ya contestó el cliente la solicitud de cancelación? Pregunta al proveedor y al SAT, y deja la factura como esté. */
  async refreshCancellation(id: number, userId: number, companyId?: number | null) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId ?? null) },
    });
    assertCompanyAccess(invoice, companyId, 'Factura');
    if (invoice.isCancelled) return { resultado: 'cancelada' as const };
    if (!invoice.cancelRequestedAt || !invoice.cfdiUuid) {
      throw new BadRequestException('Esta factura no tiene una cancelación en espera');
    }
    const [enPac, enSat] = await Promise.all([
      invoice.pacDocumentId ? this.pacService.estadoCfdi(invoice.pacDocumentId).catch(() => 'desconocido' as const) : 'desconocido',
      this.queryCfdiStatus(id, companyId).catch(() => null),
    ]);
    if (enPac === 'cancelado' || /^cancelado/i.test(enSat?.estado ?? '')) {
      await this.dejarCancelada(
        invoice,
        { motivo: invoice.cancelReason, sustituto: invoice.substitutionUuid, cuando: new Date() },
        userId,
      );
      return { resultado: 'cancelada' as const };
    }
    if (/rechazad/i.test(enSat?.estatusCancelacion ?? '')) {
      await this.prisma.invoice.update({
        where: { id },
        data: { cancelRequestedAt: null, cancelReason: null, substitutionUuid: null },
      });
      return { resultado: 'rechazada' as const };
    }
    return { resultado: 'en_espera' as const, desde: invoice.cancelRequestedAt };
  }

  // ── Notas de crédito y saldo de la factura ────────────────────────

  private async notasDeCreditoVivas(cfdiUuid: string, companyId: number) {
    return this.prisma.invoice.findMany({
      where: {
        companyId,
        deletedAt: null,
        isCancelled: false,
        type: 'ACCOUNTS_RECEIVABLE',
        cfdiRelationType: '01',
        cfdiRelatedUuids: cfdiUuid,
        cfdiUuid: { not: null },
      },
      select: { id: true, invoiceNumber: true, totalAmount: true },
    });
  }

  private async assertNotaCreditoCabe(nota: { id: number; companyId: number; totalAmount: unknown; cfdiRelatedUuids: string | null }) {
    const original = await this.prisma.invoice.findFirst({
      where: { cfdiUuid: nota.cfdiRelatedUuids as string, companyId: nota.companyId, deletedAt: null },
    });
    if (!original) return;
    if (original.isCancelled) throw new BadRequestException('La factura original está cancelada');
    const notas = await this.notasDeCreditoVivas(original.cfdiUuid as string, original.companyId);
    const disponible = cents(
      Number(original.totalAmount) - notas.filter((n) => n.id !== nota.id).reduce((s, n) => s + Number(n.totalAmount), 0),
    );
    if (cents(Number(nota.totalAmount)) > disponible + 0.01) {
      throw new BadRequestException(
        `La nota de crédito ($${cents(Number(nota.totalAmount)).toFixed(2)}) pasa de lo que queda por acreditar de la factura ${original.invoiceNumber} ($${disponible.toFixed(2)}).`,
      );
    }
  }

  /** Lo pagado de la factura = sus cobros más sus notas de crédito vigentes. */
  private async recalcularSaldoConNotas(cfdiUuid: string | null, companyId: number) {
    if (!cfdiUuid) return;
    const original = await this.prisma.invoice.findFirst({
      where: { cfdiUuid, companyId, deletedAt: null },
      include: { payments: { select: { amount: true } } },
    });
    if (!original || original.isCancelled) return;
    const total = cents(Number(original.totalAmount));
    const acreditado = cents(
      (await this.notasDeCreditoVivas(cfdiUuid, companyId)).reduce((s, n) => s + Number(n.totalAmount), 0),
    );
    const cubierto = Math.min(total, cents(original.payments.reduce((s, p) => s + Number(p.amount), 0) + acreditado));
    await this.prisma.invoice.update({
      where: { id: original.id },
      data: {
        paidAmount: new Prisma.Decimal(cubierto),
        status:
          acreditado >= total - 0.01 ? 'CREDITED' : cubierto >= total - 0.01 ? 'PAID' : cubierto > 0 ? 'PARTIALLY_PAID' : 'SENT',
      },
    });
  }

  getPacInfo() {
    const provider = this.pacService.provider;
    const env = process.env['NODE_ENV'] || 'development';
    let configured = false;
    if (provider === 'facturama') {
      configured = Boolean(process.env['FACTURAMA_USER'] && process.env['FACTURAMA_PASSWORD']);
    } else if (provider === 'sw') {
      configured = Boolean(process.env['SW_TOKEN'] || (process.env['SW_USER'] && process.env['SW_PASSWORD']));
    } else if (provider === 'finkok') {
      configured = Boolean(process.env['FINKOK_USER'] && process.env['FINKOK_PASSWORD']);
    } else {
      configured = true;
    }
    const csd = this.pacService.csdInfo();
    const efirma = this.satService.isEfirmaConfigured();
    const productionWarning =
      env === 'production' && (provider === 'mock' || (this.pacService.fallbackToMock && !configured))
        // Este texto se pinta tal cual en la pantalla de facturación, así que
        // habla de lo que pasa —no se puede timbrar— y no de variables de
        // entorno ni de nombres de proveedores. El detalle técnico vive en la
        // pantalla de configuración, que es donde se resuelve.
        ? 'Todavía no se pueden timbrar facturas: falta conectar el servicio de timbrado.'
        : env === 'production' && !csd.configured && provider !== 'facturama'
          ? 'Falta el certificado de sello digital: sin él las facturas no se pueden sellar.'
          : null;
    return {
      provider,
      fallback: this.pacService.fallbackToMock,
      fallbackToMock: this.pacService.fallbackToMock,
      configured,
      csd,
      efirmaConfigured: efirma,
      env,
      /** `pruebas` = lo que se timbra no vale ante el SAT. */
      ambiente:
        provider === 'mock' || (provider === 'facturama' && !/^https:\/\/api\.facturama\.mx\/?$/i.test(process.env['FACTURAMA_BASE_URL'] ?? ''))
          ? 'pruebas'
          : 'produccion',
      productionWarning,
      tlsRequirement: 'TLS 1.2+ obligatorio (SAT). Verificar traefik-main static config.',
    };
  }

  /** Valida formato y checksum de un RFC mexicano. */
  validateRfc(rfc: string) {
    return this.satService.validateRfc(rfc);
  }

  lookupFiscalByRfc(rfc: string) {
    return this.satService.lookupFiscalByRfc(rfc);
  }

  /** Consulta estatus de un CFDI en el SAT (API REST pública). */
  async queryCfdiStatus(invoiceId: number, companyId?: number | null) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, ...companyWhere(companyId ?? null) },
    });
    assertCompanyAccess(invoice, companyId, 'Factura');
    if (!invoice.cfdiUuid) throw new BadRequestException('La factura no tiene UUID CFDI');
    if (!invoice.emisorRfc || !invoice.receptorRfc) {
      throw new BadRequestException('Faltan RFC emisor/receptor');
    }
    return this.satService.queryCfdiStatus({
      uuid: invoice.cfdiUuid,
      rfcEmisor: invoice.emisorRfc,
      rfcReceptor: invoice.receptorRfc,
      total: Number(invoice.totalAmount),
    });
  }

  /** Estado de configuración Descarga Masiva (requiere e.firma). */
  descargaMasivaStatus() {
    return this.satService.descargaMasivaStatus();
  }

  /**
   * Crea una nota de crédito (CFDI Egreso tipo E) vinculada a una factura timbrada.
   * La nota se crea en borrador; hay que timbrarla con stampInvoice().
   */
  async createCreditNote(
    originalInvoiceId: number,
    dto: {
      reason?: string;
      amount?: number;
      satPaymentForm?: string;
      items?: Array<{ description: string; quantity: number; unitPrice: number; taxRate?: number }>;
    },
    userId: number,
    companyId?: number | null,
  ) {
    const original = await this.prisma.invoice.findFirst({
      where: { id: originalInvoiceId, ...companyWhere(companyId ?? null) },
      include: { items: true },
    });
    assertCompanyAccess(original, companyId, 'Factura');
    await this.assertDateNotInClosedPeriod(original.issueDate, companyId);
    await this.assertDateNotInClosedPeriod(new Date(), companyId);
    if (!original.cfdiUuid) {
      throw new BadRequestException('Solo se pueden emitir notas de crédito contra facturas timbradas');
    }
    if (original.isCancelled) throw new BadRequestException('La factura original está cancelada');
    if (original.type === 'ACCOUNTS_PAYABLE') {
      throw new BadRequestException('La nota de crédito de una compra la emite el proveedor');
    }
    if (original.cfdiRelationType === '01') throw new BadRequestException('Esto ya es una nota de crédito');

    const previas = await this.notasDeCreditoVivas(original.cfdiUuid, original.companyId);
    const disponible = cents(Number(original.totalAmount) - previas.reduce((s, n) => s + Number(n.totalAmount), 0));
    if (disponible <= 0) throw new BadRequestException('La factura ya está acreditada por completo');
    const { items, subtotal, taxAmount, totalAmount } = conceptosDeNotaCredito(original, dto, disponible);
    if (totalAmount > disponible + 0.01) {
      throw new BadRequestException(`La nota de crédito no puede pasar de $${disponible.toFixed(2)}, lo que queda por acreditar.`);
    }
    const creditNumber = `NC-${original.invoiceNumber}-${Date.now().toString().slice(-6)}`;
    // El SAT la pide PUE con forma real: una factura PPD trae 99 y así no timbra. Sin otra indicación va «15 · Condonación».
    const formaNota =
      this.normalizeSatPaymentForm(dto.satPaymentForm) ||
      (original.satPaymentForm && original.satPaymentForm !== 'FP99' ? original.satPaymentForm : 'FP15');

    const creditNote = await this.prisma.invoice.create({
      data: {
        invoiceNumber: creditNumber,
        type: 'ACCOUNTS_RECEIVABLE',
        status: 'DRAFT',
        issueDate: new Date(),
        dueDate: new Date(),
        clientId: original.clientId,
        companyId: original.companyId,
        subtotal: new Prisma.Decimal(subtotal),
        taxAmount: new Prisma.Decimal(taxAmount),
        totalAmount: new Prisma.Decimal(totalAmount),
        currency: original.currency,
        notes: dto.reason || `Nota de crédito de ${original.invoiceNumber}`,
        cfdiUsage: 'G02',
        satPaymentForm: formaNota as any,
        satPaymentMethod: 'PUE',
        exchangeRate: original.exchangeRate,
        proyectoId: original.proyectoId,
        emisorRfc: original.emisorRfc,
        emisorName: original.emisorName,
        emisorRegime: original.emisorRegime,
        receptorRfc: original.receptorRfc,
        receptorName: original.receptorName,
        receptorRegime: original.receptorRegime,
        receptorZipCode: original.receptorZipCode,
        cfdiRelationType: '01',
        cfdiRelatedUuids: original.cfdiUuid,
        cfdiSerie: original.cfdiSerie,
        createdById: userId,
        items: {
          create: items.map((it) => ({
            description: it.description.slice(0, 300),
            quantity: new Prisma.Decimal(it.quantity),
            unitPrice: new Prisma.Decimal(it.unitPrice),
            taxRate: new Prisma.Decimal(it.tasa),
            discount: new Prisma.Decimal(it.discount || 0),
            total: new Prisma.Decimal(it.total),
            taxBase: new Prisma.Decimal(it.base),
            ivaRate: new Prisma.Decimal(it.tasa),
            ivaAmount: new Prisma.Decimal(it.iva),
            isrRetRate: it.isrRetRate ? new Prisma.Decimal(it.isrRetRate) : null,
            isrRetAmount: it.isrRet ? new Prisma.Decimal(it.isrRet) : null,
            ivaRetRate: it.ivaRetRate ? new Prisma.Decimal(it.ivaRetRate) : null,
            ivaRetAmount: it.ivaRet ? new Prisma.Decimal(it.ivaRet) : null,
            satProductKey: it.satProductKey || '84111506',
            satUnitKey: it.satUnitKey || 'ACT',
            unitName: it.unitName || 'Actividad',
          })),
        },
      },
      include: { items: true, client: true },
    });

    // La factura original cambia hasta que la nota se timbra: un borrador que nunca se timbró la dejaba «acreditada».
    return creditNote;
  }

  /**
   * Timbra un Complemento de Pago (CFDI tipo P, Pagos 2.0) para un pago registrado
   * contra una factura PPD timbrada.
   */
  async stampPaymentComplement(paymentId: number, userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const payment = await this.prisma.payment.findFirst({
      where: {
        id: paymentId,
        OR: [
          { ...companyWhere(tenantId) },
          { invoice: companyWhere(tenantId) },
        ],
      },
      include: { invoice: { include: { items: true, payments: true } } },
    });
    if (!payment) throw new NotFoundException('Pago no encontrado');
    if (payment.companyId != null) {
      assertCompanyAccess(payment, tenantId, 'Pago');
    } else {
      assertCompanyAccess(payment.invoice, tenantId, 'Pago');
    }
    if (payment.cfdiPaymentUuid) throw new BadRequestException('Este pago ya tiene complemento timbrado');
    const invoice = payment.invoice;
    if (!invoice?.cfdiUuid) throw new BadRequestException('La factura no está timbrada');
    if (invoice.satPaymentMethod !== 'PPD') {
      throw new BadRequestException('Complemento de pago solo aplica a facturas PPD (pago en parcialidades)');
    }
    if (!invoice.emisorRfc || !invoice.receptorRfc) {
      throw new BadRequestException('Faltan RFC emisor/receptor');
    }

    const issuerProfile = await this.getInvoiceIssuerProfile(tenantId);
    const previousPayments = invoice.payments.filter((p) => p.id !== payment.id && p.cfdiPaymentUuid);
    const previousPaid = previousPayments.reduce((s, p) => s + Number(p.amount), 0);
    const acreditado = (await this.notasDeCreditoVivas(invoice.cfdiUuid, invoice.companyId)).reduce(
      (s, n) => s + Number(n.totalAmount),
      0,
    );
    const previousBalance = cents(Number(invoice.totalAmount) - acreditado - previousPaid);
    const amountPaid = Number(payment.amount);
    const remainingBalance = Math.max(0, cents(previousBalance - amountPaid));
    // Pagos 2.0 lleva los impuestos de lo pagado. Con una tasa y sin retenciones basta la tasa; si no, uno por uno.
    const tasasIva = [...new Set(invoice.items.map((it) => Number(it.taxRate ?? 16)))];
    const conRetenciones = invoice.items.some((it) => Number(it.ivaRetAmount ?? 0) > 0 || Number(it.isrRetAmount ?? 0) > 0);
    const variosImpuestos = tasasIva.length > 1 || conRetenciones;
    if (variosImpuestos && !this.pacService.complementoConVariosImpuestos) {
      throw new BadRequestException(
        `La factura ${invoice.invoiceNumber} mezcla tasas de IVA o lleva retenciones: con el proveedor de timbrado actual su complemento de pago no está soportado.`,
      );
    }

    const entradaPago: PacPaymentComplementInput = {
      invoiceNumber: `PAGO-${invoice.invoiceNumber}-${payment.id}`,
      serie: 'P',
      folio: String(payment.id),
      emisor: {
        rfc: invoice.emisorRfc,
        name: invoice.emisorName || 'Emisor',
        regime: invoice.emisorRegime || 'R601',
        zipCode: issuerProfile.emisorZipCode,
      },
      receptor: {
        rfc: invoice.receptorRfc,
        name: invoice.receptorName || 'Receptor',
        zipCode: invoice.receptorZipCode,
        regime: invoice.receptorRegime,
      },
      payment: {
        date: payment.paymentDate.toISOString(),
        paymentForm: payment.satPaymentForm || 'FP03',
        amount: amountPaid,
        currency: invoice.currency || 'MXN',
        exchangeRate: payment.exchangeRate ? Number(payment.exchangeRate) : null,
        operationNumber: payment.operationNumber || payment.reference,
      },
      relatedDocs: [{
        uuid: invoice.cfdiUuid,
        serie: invoice.cfdiSerie,
        folio: invoice.cfdiFolio,
        currency: invoice.currency || 'MXN',
        paymentMethod: 'PPD',
        partialityNumber: previousPayments.length + 1,
        previousBalance,
        amountPaid,
        remainingBalance,
        ivaRate: tasasIva[0] ?? 16,
        ...(variosImpuestos ? { impuestos: impuestosDelPago(invoice.items, amountPaid, Number(invoice.totalAmount)) } : {}),
      }],
    };
    const problemasPago = validarComplementoPago(entradaPago, issuerProfile.emisorRfc);
    if (problemasPago.length) {
      throw new BadRequestException(`No se puede timbrar el complemento de pago: ${problemasPago.join(' ')}`);
    }
    const stamp = await this.pacService.stampPayment(entradaPago);
    if (!stamp.uuid) {
      throw new BadRequestException('El proveedor de timbrado respondió sin folio fiscal. Reintenta: si ya lo había timbrado, se recupera.');
    }

    const claim = await this.prisma.payment.updateMany({
      where: { id: paymentId, cfdiPaymentUuid: null },
      data: { cfdiPaymentUuid: stamp.uuid, pacDocumentId: stamp.pacDocumentId ?? null, cfdiXml: stamp.xml || null },
    });
    if (claim.count === 0) {
      const existing = await this.prisma.payment.findUnique({ where: { id: paymentId } });
      if (existing?.cfdiPaymentUuid) {
        return {
          paymentId,
          cfdiPaymentUuid: existing.cfdiPaymentUuid,
          xml: stamp.xml,
          provider: stamp.provider,
        };
      }
      throw new BadRequestException('No se pudo persistir el complemento de pago');
    }

    return { paymentId, cfdiPaymentUuid: stamp.uuid, xml: stamp.xml, provider: stamp.provider };
  }

  // ── Overdue invoices ──────────────────────────────────────────────
  async getOverdueInvoices(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.invoice.findMany({
      where: {
        deletedAt: null,
        status: { in: ['SENT', 'PARTIALLY_PAID'] },
        // Vence al terminar su día en la empresa, no a su medianoche UTC (18:00 de la víspera).
        dueDate: { lt: workDateColumn(new Date()) },
        isCancelled: false,
        ...companyWhere(tenantId),
      },
      include: { client: true, payments: true },
      orderBy: { dueDate: 'asc' },
    });
  }

  // ── Dashboard ejecutivo financiero (P&L + cash + AR/AP) ─────────────
  async getFinancialDashboard(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const now = new Date();
    // «Este mes» es el de la empresa, como valor de columna `@db.Date` (medianoche UTC). Con el reloj
    // del servidor, la tarde del último día del mes ya contaba el mes siguiente y el tablero salía en ceros.
    const { year, month } = workDateParts(now);
    const startOfMonth = new Date(Date.UTC(year, month - 1, 1));
    const startOfYear = new Date(Date.UTC(year, 0, 1));
    const startOfPrevMonth = new Date(Date.UTC(year, month - 2, 1));
    const endOfPrevMonth = new Date(Date.UTC(year, month - 1, 0));

    const [
      arAggregate,
      apAggregate,
      cashAccounts,
      monthRevenue,
      monthExpenses,
      ytdRevenue,
      ytdExpenses,
      prevMonthRevenue,
      topReceivables,
      topPayables,
      overdueCount,
      monthInvoiceCount,
      ytdInvoiceCount,
    ] = await Promise.all([
      this.prisma.invoice.aggregate({
        where: { currency: 'MXN', deletedAt: null, type: 'ACCOUNTS_RECEIVABLE', status: { in: ['SENT', 'PARTIALLY_PAID'] }, isCancelled: false, ...companyWhere(tenantId) },
        _sum: { totalAmount: true, paidAmount: true },
      }),
      this.prisma.invoice.aggregate({
        where: { currency: 'MXN', deletedAt: null, type: 'ACCOUNTS_PAYABLE', status: { in: ['SENT', 'PARTIALLY_PAID'] }, isCancelled: false, ...companyWhere(tenantId) },
        _sum: { totalAmount: true, paidAmount: true },
      }),
      this.prisma.bankAccount.findMany({
        where: { isActive: true, ...companyWhere(tenantId) },
        select: { id: true, name: true, bankName: true, currentBalance: true, currency: true },
      }).catch(() => []),
      this.prisma.invoice.aggregate({
        where: {
          currency: 'MXN',
          deletedAt: null,
          type: 'ACCOUNTS_RECEIVABLE',
          issueDate: { gte: startOfMonth },
          isCancelled: false,
          ...companyWhere(tenantId),
        },
        _sum: { subtotal: true, totalAmount: true },
      }),
      this.prisma.invoice.aggregate({
        where: {
          currency: 'MXN',
          deletedAt: null,
          type: 'ACCOUNTS_PAYABLE',
          issueDate: { gte: startOfMonth },
          isCancelled: false,
          ...companyWhere(tenantId),
        },
        _sum: { subtotal: true, totalAmount: true },
      }),
      this.prisma.invoice.aggregate({
        where: { currency: 'MXN', deletedAt: null, type: 'ACCOUNTS_RECEIVABLE', issueDate: { gte: startOfYear }, isCancelled: false, ...companyWhere(tenantId) },
        _sum: { subtotal: true, totalAmount: true },
      }),
      this.prisma.invoice.aggregate({
        where: { currency: 'MXN', deletedAt: null, type: 'ACCOUNTS_PAYABLE', issueDate: { gte: startOfYear }, isCancelled: false, ...companyWhere(tenantId) },
        _sum: { subtotal: true, totalAmount: true },
      }),
      this.prisma.invoice.aggregate({
        where: {
          currency: 'MXN',
          deletedAt: null,
          type: 'ACCOUNTS_RECEIVABLE',
          issueDate: { gte: startOfPrevMonth, lte: endOfPrevMonth },
          isCancelled: false,
          ...companyWhere(tenantId),
        },
        _sum: { subtotal: true, totalAmount: true },
      }),
      this.prisma.invoice.groupBy({
        by: ['receptorName'],
        where: { currency: 'MXN', deletedAt: null, type: 'ACCOUNTS_RECEIVABLE', status: { in: ['SENT', 'PARTIALLY_PAID'] }, isCancelled: false, ...companyWhere(tenantId) },
        _sum: { totalAmount: true, paidAmount: true },
        orderBy: { _sum: { totalAmount: 'desc' } },
        take: 5,
      }),
      this.prisma.invoice.groupBy({
        by: ['receptorName'],
        where: { currency: 'MXN', deletedAt: null, type: 'ACCOUNTS_PAYABLE', status: { in: ['SENT', 'PARTIALLY_PAID'] }, isCancelled: false, ...companyWhere(tenantId) },
        _sum: { totalAmount: true, paidAmount: true },
        orderBy: { _sum: { totalAmount: 'desc' } },
        take: 5,
      }),
      this.prisma.invoice.count({
        where: { deletedAt: null, status: { in: ['SENT', 'PARTIALLY_PAID'] }, dueDate: { lt: workDateColumn(now) }, isCancelled: false, ...companyWhere(tenantId) },
      }),
      this.prisma.invoice.count({ where: { deletedAt: null, issueDate: { gte: startOfMonth }, ...companyWhere(tenantId) } }),
      this.prisma.invoice.count({ where: { deletedAt: null, issueDate: { gte: startOfYear }, ...companyWhere(tenantId) } }),
    ]);

    const arTotal = Number(arAggregate._sum.totalAmount || 0);
    const arPaid = Number(arAggregate._sum.paidAmount || 0);
    const apTotal = Number(apAggregate._sum.totalAmount || 0);
    const apPaid = Number(apAggregate._sum.paidAmount || 0);

    const monthRev = Number(monthRevenue._sum.subtotal || 0);
    const monthExp = Number(monthExpenses._sum.subtotal || 0);
    const prevMonthRev = Number(prevMonthRevenue._sum.subtotal || 0);
    const monthProfit = monthRev - monthExp;
    const ytdRev = Number(ytdRevenue._sum.subtotal || 0);
    const ytdExp = Number(ytdExpenses._sum.subtotal || 0);
    const ytdProfit = ytdRev - ytdExp;

    // Pesos y dólares no se suman entre sí: las cuentas en otra moneda van en `accounts`, con la suya.
    const cashBalance = (cashAccounts as any[]).filter((a) => (a.currency || 'MXN') === 'MXN').reduce(
      (acc, a) => acc + Number(a.currentBalance || 0),
      0,
    );

    const monthGrowth = prevMonthRev > 0 ? ((monthRev - prevMonthRev) / prevMonthRev) * 100 : 0;

    return {
      cash: {
        totalBalance: cashBalance,
        accounts: cashAccounts,
      },
      profitAndLoss: {
        month: {
          revenue: monthRev,
          expenses: monthExp,
          profit: monthProfit,
          marginPct: monthRev > 0 ? +((monthProfit / monthRev) * 100).toFixed(1) : 0,
          growthVsPrev: +monthGrowth.toFixed(1),
        },
        ytd: {
          revenue: ytdRev,
          expenses: ytdExp,
          profit: ytdProfit,
          marginPct: ytdRev > 0 ? +((ytdProfit / ytdRev) * 100).toFixed(1) : 0,
        },
      },
      accountsReceivable: {
        total: arTotal,
        collected: arPaid,
        pending: arTotal - arPaid,
        invoices: arAggregate as any,
      },
      accountsPayable: {
        total: apTotal,
        paid: apPaid,
        pending: apTotal - apPaid,
      },
      workingCapital: cashBalance + (arTotal - arPaid) - (apTotal - apPaid),
      overdueInvoices: overdueCount,
      invoices: { month: monthInvoiceCount, ytd: ytdInvoiceCount },
      topReceivables: topReceivables.map((r: any) => ({
        name: r.receptorName,
        total: Number(r._sum.totalAmount || 0),
        paid: Number(r._sum.paidAmount || 0),
        pending: Number(r._sum.totalAmount || 0) - Number(r._sum.paidAmount || 0),
      })),
      topPayables: topPayables.map((r: any) => ({
        name: r.receptorName,
        total: Number(r._sum.totalAmount || 0),
        paid: Number(r._sum.paidAmount || 0),
        pending: Number(r._sum.totalAmount || 0) - Number(r._sum.paidAmount || 0),
      })),
    };
  }

  /**
   * Inteligencia financiera: aging AR/AP, cashflow 90d, DSO/DPO, runway proxy.
   */
  async getFinanceInsights(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const base = await this.getFinancialDashboard(tenantId);
    const now = new Date();
    const d90 = new Date(now.getTime() - 90 * 86_400_000);

    const openInvoices = await this.prisma.invoice.findMany({
      where: {
        deletedAt: null,
        isCancelled: false,
        status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] },
        currency: 'MXN',
        ...companyWhere(tenantId),
      },
      select: {
        id: true,
        type: true,
        totalAmount: true,
        paidAmount: true,
        dueDate: true,
        issueDate: true,
        receptorName: true,
        invoiceNumber: true,
      },
    });

    const bucket = () => ({ current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, amount: 0 });
    const arAging = bucket();
    const apAging = bucket();

    // El vencimiento es un día de calendario: lo que vence hoy es corriente hasta que el día termina.
    const hoyColumna = workDateColumn(now);
    const classify = (target: ReturnType<typeof bucket>, due: Date | null, pending: number) => {
      target.amount += pending;
      if (!due || due >= hoyColumna) {
        target.current += pending;
        return;
      }
      const days = Math.round((hoyColumna.getTime() - due.getTime()) / 86_400_000);
      if (days <= 30) target.d1_30 += pending;
      else if (days <= 60) target.d31_60 += pending;
      else if (days <= 90) target.d61_90 += pending;
      else target.d90_plus += pending;
    };

    for (const inv of openInvoices) {
      const pending = Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount));
      if (pending <= 0) continue;
      if (inv.type === 'ACCOUNTS_RECEIVABLE') classify(arAging, inv.dueDate, pending);
      else if (inv.type === 'ACCOUNTS_PAYABLE') classify(apAging, inv.dueDate, pending);
    }

    const payments = await this.prisma.payment.findMany({
      where: { paymentDate: { gte: d90 }, invoice: { currency: 'MXN', ...companyWhere(tenantId) } },
      select: {
        amount: true,
        paymentDate: true,
        invoice: { select: { type: true } },
      },
    });

    // Los últimos 90 días de la empresa; la fecha de pago es un día de calendario.
    const dayKey = (d: Date) => workDateKeyOf(d);
    const inflow: Record<string, number> = {};
    const outflow: Record<string, number> = {};
    for (const k of ultimosDiasLaborales(now, 90)) {
      inflow[k] = 0;
      outflow[k] = 0;
    }
    let cashIn90 = 0;
    let cashOut90 = 0;
    for (const p of payments) {
      const k = dayKey(p.paymentDate);
      const amt = Number(p.amount);
      if (!(k in inflow)) continue;
      if (p.invoice?.type === 'ACCOUNTS_PAYABLE') {
        outflow[k] += amt;
        cashOut90 += amt;
      } else {
        inflow[k] += amt;
        cashIn90 += amt;
      }
    }

    // DSO ≈ AR pendiente / (revenue 90d / 90)
    const rev90 = await this.prisma.invoice.aggregate({
      where: {
        currency: 'MXN',
        deletedAt: null,
        type: 'ACCOUNTS_RECEIVABLE',
        issueDate: { gte: d90 },
        isCancelled: false,
        ...companyWhere(tenantId),
      },
      _sum: { totalAmount: true },
    });
    const ap90 = await this.prisma.invoice.aggregate({
      where: {
        currency: 'MXN',
        deletedAt: null,
        type: 'ACCOUNTS_PAYABLE',
        issueDate: { gte: d90 },
        isCancelled: false,
        ...companyWhere(tenantId),
      },
      _sum: { totalAmount: true },
    });
    const dailyRev = Number(rev90._sum.totalAmount || 0) / 90;
    const dailyAp = Number(ap90._sum.totalAmount || 0) / 90;
    const dso = dailyRev > 0 ? Math.round((base.accountsReceivable.pending / dailyRev) * 10) / 10 : 0;
    const dpo = dailyAp > 0 ? Math.round((base.accountsPayable.pending / dailyAp) * 10) / 10 : 0;

    const monthlyBurn = Math.max(0, base.profitAndLoss.month.expenses - base.profitAndLoss.month.revenue);
    const netBurn = base.profitAndLoss.month.profit < 0 ? Math.abs(base.profitAndLoss.month.profit) : 0;
    const runwayMonths =
      netBurn > 0 ? Math.round((base.cash.totalBalance / netBurn) * 10) / 10 : null;

    const weeklyCashflow = [];
    // Semanas de siete días que terminan en el día de la empresa (las claves `AAAA-MM-DD` se comparan como texto).
    const hoyClave = workDateKey(now);
    for (let w = 12; w >= 0; w--) {
      const finClave = addDaysToKey(hoyClave, -7 * w);
      const inicioClave = addDaysToKey(finClave, -7);
      let inn = 0;
      let out = 0;
      for (const [k, v] of Object.entries(inflow)) {
        if (k > inicioClave && k <= finClave) inn += v;
      }
      for (const [k, v] of Object.entries(outflow)) {
        if (k > inicioClave && k <= finClave) out += v;
      }
      weeklyCashflow.push({
        weekEnding: finClave,
        inflow: Math.round(inn * 100) / 100,
        outflow: Math.round(out * 100) / 100,
        net: Math.round((inn - out) * 100) / 100,
      });
    }

    const roundBucket = (b: ReturnType<typeof bucket>) => ({
      current: Math.round(b.current * 100) / 100,
      d1_30: Math.round(b.d1_30 * 100) / 100,
      d31_60: Math.round(b.d31_60 * 100) / 100,
      d61_90: Math.round(b.d61_90 * 100) / 100,
      d90_plus: Math.round(b.d90_plus * 100) / 100,
      amount: Math.round(b.amount * 100) / 100,
    });

    return {
      generatedAt: now.toISOString(),
      ...base,
      aging: {
        ar: roundBucket(arAging),
        ap: roundBucket(apAging),
      },
      cashflow90d: {
        inflow: Math.round(cashIn90 * 100) / 100,
        outflow: Math.round(cashOut90 * 100) / 100,
        net: Math.round((cashIn90 - cashOut90) * 100) / 100,
        weekly: weeklyCashflow,
      },
      kpis: {
        dso,
        dpo,
        workingCapital: base.workingCapital,
        runwayMonths,
        monthlyBurn: Math.round(netBurn * 100) / 100,
        cashBalance: base.cash.totalBalance,
      },
      alerts: [
        ...(base.overdueInvoices
          ? [{ severity: 'danger' as const, message: contarEs(base.overdueInvoices, 'factura vencida', 'facturas vencidas') }]
          : []),
        ...(arAging.d90_plus > 0
          ? [{ severity: 'warning' as const, message: `CXC >90d: $${Math.round(arAging.d90_plus).toLocaleString('es-MX')}` }]
          : []),
        ...(runwayMonths != null && runwayMonths < 6
          ? [{ severity: 'danger' as const, message: `Runway estimado ${runwayMonths} meses` }]
          : []),
      ],
    };
  }

  // ── Invoice Dashboard ─────────────────────────────────────────────
  async getInvoiceDashboard(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const now = new Date();
    // El mes de la empresa, como valor de columna `@db.Date`.
    const { year, month } = workDateParts(now);
    const startOfMonth = new Date(Date.UTC(year, month - 1, 1));
    const endOfMonth = new Date(Date.UTC(year, month, 0));

    const [totalAR, totalAP, overdueCount, monthInvoices, recentPayments] = await Promise.all([
      this.prisma.invoice.aggregate({
        where: { currency: 'MXN', deletedAt: null, type: 'ACCOUNTS_RECEIVABLE', status: { in: ['SENT', 'PARTIALLY_PAID'] }, isCancelled: false, ...companyWhere(tenantId) },
        _sum: { totalAmount: true, paidAmount: true },
        _count: true,
      }),
      this.prisma.invoice.aggregate({
        where: { currency: 'MXN', deletedAt: null, type: 'ACCOUNTS_PAYABLE', status: { in: ['SENT', 'PARTIALLY_PAID'] }, isCancelled: false, ...companyWhere(tenantId) },
        _sum: { totalAmount: true, paidAmount: true },
        _count: true,
      }),
      this.prisma.invoice.count({
        where: { deletedAt: null, status: { in: ['SENT', 'PARTIALLY_PAID'] }, dueDate: { lt: workDateColumn(now) }, isCancelled: false, ...companyWhere(tenantId) },
      }),
      this.prisma.invoice.count({
        where: { deletedAt: null, issueDate: { gte: startOfMonth, lte: endOfMonth }, ...companyWhere(tenantId) },
      }),
      this.prisma.payment.findMany({
        where: { invoice: companyWhere(tenantId) },
        take: 10,
        orderBy: { paymentDate: 'desc' },
        include: { invoice: { select: { invoiceNumber: true, type: true, receptorName: true } } },
      }),
    ]);

    return {
      accountsReceivable: {
        total: Number(totalAR._sum.totalAmount || 0),
        collected: Number(totalAR._sum.paidAmount || 0),
        pending: Number(totalAR._sum.totalAmount || 0) - Number(totalAR._sum.paidAmount || 0),
        count: totalAR._count,
      },
      accountsPayable: {
        total: Number(totalAP._sum.totalAmount || 0),
        paid: Number(totalAP._sum.paidAmount || 0),
        pending: Number(totalAP._sum.totalAmount || 0) - Number(totalAP._sum.paidAmount || 0),
        count: totalAP._count,
      },
      overdueCount,
      monthInvoices,
      recentPayments,
    };
  }

  // ── Bank Account Summary ──────────────────────────────────────────
  async getBankAccountSummary(bankAccountId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const account = await this.prisma.bankAccount.findFirst({
      where: { id: bankAccountId, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(account, tenantId, 'Cuenta bancaria');

    // El mes de la empresa, como valor de columna `@db.Date`.
    const { year, month } = workDateParts(new Date());
    const startOfMonth = new Date(Date.UTC(year, month - 1, 1));

    const [monthSummary, unreconciled, lastTransactions] = await Promise.all([
      this.prisma.bankTransaction.groupBy({
        by: ['isDebit'],
        where: { bankAccountId, ...companyWhere(tenantId), transactionDate: { gte: startOfMonth } },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.bankTransaction.count({
        where: { bankAccountId, ...companyWhere(tenantId), reconciliation: null },
      }),
      this.prisma.bankTransaction.findMany({
        where: { bankAccountId, ...companyWhere(tenantId) },
        take: 20,
        orderBy: { transactionDate: 'desc' },
      }),
    ]);

    const debits = monthSummary.find((s) => s.isDebit)?._sum.amount || 0;
    const credits = monthSummary.find((s) => !s.isDebit)?._sum.amount || 0;

    return {
      account,
      monthDebits: Number(debits),
      monthCredits: Number(credits),
      monthNet: Number(credits) - Number(debits),
      unreconciledCount: unreconciled,
      lastTransactions,
    };
  }

  // ── SPEI Transaction lookup ───────────────────────────────────────
  async findTransactionBySpei(trackingKey: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const tx = await this.prisma.bankTransaction.findFirst({
      where: {
        speiTrackingKey: trackingKey.trim(),
        ...companyWhere(tenantId),
      },
      include: { bankAccount: true, reconciliation: true },
    });
    if (!tx) throw new NotFoundException('Transacción SPEI no encontrada');
    assertCompanyAccess(tx, tenantId, 'Transacción bancaria');
    assertCompanyAccess(tx.bankAccount, tenantId, 'Cuenta bancaria');
    return tx;
  }

  // ── Financial Reports PDF ────────────────────────────────────────
  async getFinancialReportsForPdf(
    fromDate?: string,
    toDate?: string,
    asOfDate?: string,
    companyId?: number | null,
  ) {
    // Get all three reports
    const [trialBalance, incomeStatement, balanceSheet] = await Promise.all([
      this.getTrialBalance(undefined, companyId),
      this.getIncomeStatement(fromDate, toDate, companyId),
      this.getBalanceSheet(asOfDate, companyId),
    ]);

    return {
      fromDate,
      toDate,
      asOfDate,
      trialBalance: trialBalance.map((t) => ({
        code: t.code,
        name: t.name,
        type: t.type,
        debit: t.debit,
        credit: t.credit,
        balance: t.debit - t.credit,
      })),
      incomeStatement: {
        totalRevenue: incomeStatement.totalRevenue,
        totalExpenses: incomeStatement.totalExpenses,
        netIncome: incomeStatement.netIncome,
        revenue: incomeStatement.revenue,
        expenses: incomeStatement.expenses,
      },
      balanceSheet,
    };
  }

  /**
   * Dashboard del hub Contadora (`/erp/contabilidad`).
   * Facade sobre facturas, bancos y prenómina — no inventa ledger.
   */
  async getWorkspaceDashboard(
    companyId?: number | null,
    from?: string,
    to?: string,
  ) {
    const tenantId = requireCompanyId(companyId);
    const now = new Date();
    const dayMs = 86_400_000;

    // `issueDate` y `dueDate` son columnas `@db.Date`: Prisma las devuelve a
    // medianoche **UTC**. Comparándolas contra una medianoche LOCAL, en un
    // servidor UTC−6 todo se corría un día: `dueToday` salía SIEMPRE en cero,
    // lo que vencía hoy se contaba como vencido y el conteo de facturas del mes
    // perdía el día 1. El día se representa siempre como medianoche UTC.
    const diaUtc = (valor: string): Date | null => {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor).trim());
      if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      const parsed = new Date(valor);
      if (Number.isNaN(parsed.getTime())) return null;
      return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
    };

    /** Hoy = el día del calendario de la empresa, expresado a medianoche UTC. */
    const startToday = workDateColumn(now);
    const fromDay = from
      ? diaUtc(from)
      : new Date(Date.UTC(startToday.getUTCFullYear(), startToday.getUTCMonth(), 1));
    const toDay = to ? diaUtc(to) : startToday;
    if (!fromDay || !toDay) throw new BadRequestException('Rango de fechas inválido');
    if (fromDay.getTime() > toDay.getTime()) {
      throw new BadRequestException('La fecha inicial es posterior a la final');
    }
    const fromDate = fromDay;
    const toDate = new Date(toDay.getTime() + dayMs - 1);

    const base = await this.getFinancialDashboard(tenantId);
    const openStatuses = ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] as const;
    const endToday = new Date(startToday.getTime() + dayMs - 1);
    const end7 = new Date(startToday.getTime() + 7 * dayMs);
    const end30 = new Date(startToday.getTime() + 30 * dayMs);

    const sumPending = (rows: { totalAmount: unknown; paidAmount: unknown }[]) =>
      rows.reduce((acc, r) => acc + Number(r.totalAmount || 0) - Number(r.paidAmount || 0), 0);

    const [
      issuedCount,
      receivedCount,
      prenominaDraft,
      arOpen,
      apOpen,
      missingXml,
      pendingRecon,
    ] = await Promise.all([
      this.prisma.invoice.count({
        where: {
          deletedAt: null,
          type: 'ACCOUNTS_RECEIVABLE',
          issueDate: { gte: fromDate, lte: toDate },
          isCancelled: false,
          ...companyWhere(tenantId),
        },
      }),
      this.prisma.invoice.count({
        where: {
          deletedAt: null,
          type: 'ACCOUNTS_PAYABLE',
          issueDate: { gte: fromDate, lte: toDate },
          isCancelled: false,
          ...companyWhere(tenantId),
        },
      }),
      this.prisma.employeePayment.aggregate({
        where: {
          deletedAt: null,
          status: { in: ['Borrador', 'DRAFT', 'borrador', 'draft'] },
          ...companyWhere(tenantId),
        },
        _sum: { amount: true },
      }).catch(() => ({ _sum: { amount: 0 } })),
      this.prisma.invoice.findMany({
        where: {
          deletedAt: null,
          type: 'ACCOUNTS_RECEIVABLE',
          status: { in: [...openStatuses] },
          isCancelled: false,
          currency: 'MXN',
          ...companyWhere(tenantId),
        },
        select: { totalAmount: true, paidAmount: true, dueDate: true },
      }),
      this.prisma.invoice.findMany({
        where: {
          deletedAt: null,
          type: 'ACCOUNTS_PAYABLE',
          status: { in: [...openStatuses] },
          isCancelled: false,
          currency: 'MXN',
          ...companyWhere(tenantId),
        },
        select: { totalAmount: true, paidAmount: true, dueDate: true },
      }),
      this.prisma.invoice.count({
        where: {
          deletedAt: null,
          type: 'ACCOUNTS_RECEIVABLE',
          status: { in: ['SENT', 'PARTIALLY_PAID'] },
          isCancelled: false,
          OR: [{ cfdiXml: null }, { cfdiXml: '' }],
          ...companyWhere(tenantId),
        },
      }),
      this.prisma.bankReconciliation.count({
        where: { status: 'PENDING', ...companyWhere(tenantId) },
      }).catch(() => 0),
    ]);

    const bucket = (
      rows: { totalAmount: unknown; paidAmount: unknown; dueDate: Date | null }[],
      pred: (due: Date | null) => boolean,
    ) => sumPending(rows.filter((r) => pred(r.dueDate)));

    const agingReceivable = {
      overdue: bucket(arOpen, (d) => !!d && d < startToday),
      dueToday: bucket(arOpen, (d) => !!d && d >= startToday && d <= endToday),
      next7: bucket(arOpen, (d) => !!d && d > endToday && d <= end7),
      next30: bucket(arOpen, (d) => !!d && d > end7 && d <= end30),
    };
    const agingPayable = {
      overdue: bucket(apOpen, (d) => !!d && d < startToday),
      next7: bucket(apOpen, (d) => !!d && d >= startToday && d <= end7),
      next30: bucket(apOpen, (d) => !!d && d > end7 && d <= end30),
    };

    const prenominaDraftTotal = Number(prenominaDraft._sum.amount || 0);
    const income = base.profitAndLoss.month.revenue;
    const expense = base.profitAndLoss.month.expenses;
    const alerts: { id: string; severity: 'warning' | 'danger' | 'info'; message: string; href?: string }[] = [];

    if (missingXml > 0) {
      alerts.push({
        id: 'missing-xml',
        severity: 'warning',
        message: `${contarEs(missingXml, 'factura emitida', 'facturas emitidas')} sin XML CFDI`,
        href: '/erp/contabilidad/facturas',
      });
    }
    if (agingPayable.overdue > 0) {
      alerts.push({
        id: 'ap-overdue',
        severity: 'danger',
        message: `CxP vencida: $${agingPayable.overdue.toLocaleString('es-MX')}`,
        href: '/erp/contabilidad/cuentas-por-pagar',
      });
    }
    if (agingReceivable.overdue > 0) {
      alerts.push({
        id: 'ar-overdue',
        severity: 'warning',
        message: `CxC vencida: $${agingReceivable.overdue.toLocaleString('es-MX')}`,
        href: '/erp/contabilidad/cuentas-por-cobrar',
      });
    }
    if (pendingRecon > 0) {
      alerts.push({
        id: 'bank-pending',
        severity: 'info',
        message: `${contarEs(pendingRecon, 'movimiento bancario', 'movimientos bancarios')} por conciliar`,
        href: '/erp/contabilidad/conciliacion',
      });
    }
    if (prenominaDraftTotal > 0) {
      alerts.push({
        id: 'prenomina-draft',
        severity: 'info',
        message: `Pre-nómina en borrador: $${prenominaDraftTotal.toLocaleString('es-MX')}`,
        href: '/erp/contabilidad/pre-nomina',
      });
    }

    return {
      period: {
        from: fromDate.toISOString().slice(0, 10),
        to: toDate.toISOString().slice(0, 10),
      },
      cashBalance: base.cash.totalBalance,
      accountsReceivablePending: base.accountsReceivable.pending,
      accountsPayablePending: base.accountsPayable.pending,
      invoicesPeriod: {
        issued: issuedCount,
        received: receivedCount,
        total: issuedCount + receivedCount,
      },
      prenominaDraftTotal,
      income,
      expense,
      netCashflow: income - expense,
      agingReceivable,
      agingPayable,
      alerts,
    };
  }
}
