import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { workDateParts, workDateRange } from '../../common/time/workday.js';
import { crucesSatLibros, type CfdiCruce, type PolizaCruce } from './cruces-sat.js';
import { armarMiCierre } from './mi-cierre.js';
import { PLANTILLAS_DEFAULT, plantillaPorTipo } from './poliza-plantillas.js';
import { buildPolizasPeriodoXml, type PolizaXml } from './polizas-plz-xml.js';

@Injectable()
export class E2E4ContabilidadService {
  constructor(private readonly prisma: PrismaService) {}

  private sat() {
    return (this.prisma as unknown as { satCfdi: PrismaService['invoice'] }).satCfdi as {
      findMany: (args: unknown) => Promise<Array<Record<string, unknown>>>;
      count: (args: unknown) => Promise<number>;
    };
  }

  private plantillas() {
    return (this.prisma as unknown as { polizaPlantilla: { findMany: Function; upsert: Function } })
      .polizaPlantilla;
  }

  async cruces(companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    const cfdisRaw = await this.sat().findMany({
      where: { companyId },
      take: 2000,
      orderBy: { fecha: 'desc' },
    });
    const cfdis: CfdiCruce[] = cfdisRaw.map((c) => ({
      id: Number(c.id),
      uuid: String(c.uuid),
      total: Number(c.total),
      estatusSat: String(c.estatusSat ?? 'vigente'),
      journalEntryId: (c.journalEntryId as number | null) ?? null,
      invoiceId: (c.invoiceId as number | null) ?? null,
      lista69B: (c.lista69B as string | null) ?? null,
    }));
    const polizasRaw = await this.prisma.journalEntry.findMany({
      where: { companyId, status: 'POSTED' },
      take: 2000,
      select: { id: true, entryNumber: true, date: true, cfdiUuid: true },
    });
    const polizas: PolizaCruce[] = polizasRaw.map((p) => ({
      id: p.id,
      entryNumber: p.entryNumber,
      uuid: (p as { cfdiUuid?: string | null }).cfdiUuid ?? null,
      date: p.date.toISOString().slice(0, 10),
    }));
    return { total: crucesSatLibros(cfdis, polizas).length, items: crucesSatLibros(cfdis, polizas) };
  }

  /**
   * «Mi cierre» del mes (FIN-13). Antes leía campos que nadie escribe (`SatCfdi.journalEntryId`,
   * `SatCfdi.lista69B`), daba la DIOT por hecha y no filtraba por mes. Ahora cuenta lo real del mes de
   * México que se pide (por omisión, el actual): movimientos de banco sin conciliar, CFDI recibidos sin
   * póliza aceptada (los pagados con viático ya están cubiertos), cobros PPD sin REP y proveedores en
   * la lista 69-B. La DIOT no se lleva en la plataforma: queda pendiente hasta que exista.
   */
  async miCierre(companyIdRaw: number | null, mes?: number, anio?: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const hoy = workDateParts(new Date());
    const m = mes && mes >= 1 && mes <= 12 ? mes : hoy.month;
    const y = anio && anio >= 2000 && anio <= 2100 ? anio : hoy.year;
    const primero = `${y}-${String(m).padStart(2, '0')}-01`;
    const ultimo = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const rangoInstante = workDateRange(primero, ultimo);
    // Los movimientos de banco guardan el día a medianoche UTC.
    const rangoDia = { gte: new Date(`${primero}T00:00:00.000Z`), lte: new Date(`${ultimo}T23:59:59.999Z`) };

    const cuentas = await this.prisma.bankAccount.findMany({ where: { companyId }, select: { id: true }, take: 100 });
    let bancosConciliados = 0;
    for (const c of cuentas) {
      const pendientes = await this.prisma.bankTransaction.count({
        where: { bankAccountId: c.id, transactionDate: rangoDia, reconciliation: { is: null } },
      });
      if (pendientes === 0) bancosConciliados += 1;
    }

    const baseRecibidos = {
      companyId,
      deletedAt: null,
      origenSat: true,
      type: 'ACCOUNTS_PAYABLE' as const,
      isCancelled: false,
      issueDate: rangoInstante,
    };
    const cfdiRecibidosVigentes = await this.prisma.invoice.count({ where: baseRecibidos });
    const cfdiSinPoliza = await this.prisma.invoice.count({
      where: {
        ...baseRecibidos,
        NOT: [{ polizaPropuesta: { is: { estado: 'ACEPTADA' } } }, { notes: { contains: 'Pagado con el ticket de viático' } }],
      },
    });

    const ppdRows = await this.prisma.invoice.findMany({
      where: { companyId, deletedAt: null, type: 'ACCOUNTS_RECEIVABLE', satPaymentMethod: 'PPD', isCancelled: false },
      select: { id: true, payments: { where: { paymentDate: rangoInstante }, select: { cfdiPaymentUuid: true } } },
      take: 500,
    });
    const pagosPpd = ppdRows.flatMap((r) => r.payments);
    const repPendientes = pagosPpd.filter((p) => !p.cfdiPaymentUuid).length;

    const efos69b = await this.prisma.invoice.count({
      where: { ...baseRecibidos, supplier: { is: { lista69B: { not: null } } } },
    });

    return {
      mes: m,
      anio: y,
      ...armarMiCierre({
        bancosConciliados,
        bancosTotal: cuentas.length,
        cfdiSinPoliza,
        cfdiRecibidosVigentes,
        repPendientes,
        repTotal: pagosPpd.length,
        diotPendiente: true,
        efos69b,
      }),
    };
  }

  async listarPlantillas(companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    try {
      const rows = await this.plantillas().findMany({ where: { companyId, activa: true } });
      if (rows?.length) return { items: rows, fuente: 'db' as const };
    } catch {
      /* tabla aún no migrada */
    }
    return { items: PLANTILLAS_DEFAULT, fuente: 'default' as const };
  }

  async guardarPlantilla(
    companyIdRaw: number | null,
    body: { tipo: string; nombre: string; renglones: unknown },
  ) {
    const companyId = requireCompanyId(companyIdRaw);
    const tipo = String(body.tipo || '').toUpperCase().slice(0, 1);
    const base = plantillaPorTipo(tipo);
    return this.plantillas().upsert({
      where: { companyId_tipo: { companyId, tipo } },
      create: {
        companyId,
        tipo,
        nombre: (body.nombre || base?.nombre || tipo).slice(0, 120),
        renglones: (body.renglones ?? base?.renglones ?? []) as Prisma.InputJsonValue,
        activa: true,
      },
      update: {
        nombre: (body.nombre || base?.nombre || tipo).slice(0, 120),
        renglones: (body.renglones ?? base?.renglones ?? []) as Prisma.InputJsonValue,
        activa: true,
      },
    });
  }

  async exportPolizasXml(companyIdRaw: number | null, mes: number, anio: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const empresa = await this.prisma.companyProfile.findFirst({
      where: { id: companyId },
      select: { rfc: true },
    });
    const inicio = new Date(Date.UTC(anio, mes - 1, 1));
    const fin = new Date(Date.UTC(anio, mes, 0, 23, 59, 59));
    const entries = await this.prisma.journalEntry.findMany({
      where: { companyId, status: 'POSTED', date: { gte: inicio, lte: fin } },
      include: {
        lines: {
          include: {
            debitAccount: { select: { code: true } },
            creditAccount: { select: { code: true } },
          },
        },
      },
      take: 500,
      orderBy: { date: 'asc' },
    });
    const polizas: PolizaXml[] = entries.map((e) => ({
      numUnIdenPol: e.entryNumber,
      fecha: e.date.toISOString().slice(0, 10),
      concepto: e.description.slice(0, 300),
      lineas: e.lines.flatMap((l) => {
        const out: PolizaXml['lineas'] = [];
        const debe = Number(l.debit);
        const haber = Number(l.credit ?? 0);
        if (debe > 0 && l.debitAccount) {
          out.push({
            numCta: l.debitAccount.code,
            concepto: (l.description || e.description).slice(0, 300),
            debe,
            haber: 0,
          });
        }
        if (haber > 0) {
          const code = l.creditAccount?.code || l.debitAccount.code;
          out.push({
            numCta: code,
            concepto: (l.description || e.description).slice(0, 300),
            debe: 0,
            haber,
          });
        }
        return out;
      }),
    }));
    return buildPolizasPeriodoXml({
      rfc: empresa?.rfc || '',
      mes,
      anio,
      polizas,
    });
  }

  async tableroPpd(companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    const facturas = await this.prisma.invoice.findMany({
      where: {
        companyId,
        deletedAt: null,
        type: 'ACCOUNTS_RECEIVABLE',
        satPaymentMethod: 'PPD',
        isCancelled: false,
      },
      select: {
        id: true,
        invoiceNumber: true,
        totalAmount: true,
        paidAmount: true,
        cfdiUuid: true,
        issueDate: true,
      },
      take: 200,
      orderBy: { issueDate: 'desc' },
    });
    const conSaldo = facturas
      .filter((f) => Number(f.paidAmount) < Number(f.totalAmount) - 0.01)
      .map((f) => ({
        id: f.id,
        folio: f.invoiceNumber,
        saldo: Number(f.totalAmount) - Number(f.paidAmount),
        uuid: f.cfdiUuid,
      }));
    const pagos = await this.prisma.payment.findMany({
      where: { invoice: { companyId, satPaymentMethod: 'PPD' } },
      select: { id: true, amount: true, paymentDate: true, invoiceId: true },
      take: 200,
      orderBy: { paymentDate: 'desc' },
    });
    return {
      facturasConSaldo: conSaldo,
      pagosRecibidos: pagos.length,
      pagosSinRepEmitido: pagos.length,
      nota: 'REP emitido/recibido se completa al ligar CFDI tipo P del buzón SAT.',
    };
  }
}
