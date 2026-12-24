import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { WORKDAY_TIMEZONE } from '../../common/time/workday.js';
import { runScheduledJob } from '../../common/cron/run-scheduled-job.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AccountingService } from '../accounting.service.js';

/** Cada mañana revisa las cancelaciones que esperan al cliente, para que nadie tenga que acordarse. */
@Injectable()
export class CancelacionesPendientesCron {
  private readonly logger = new Logger(CancelacionesPendientesCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
  ) {}

  @Cron('30 8 * * *', { name: 'cancelaciones-pendientes', timeZone: WORKDAY_TIMEZONE })
  async revisar() {
    await runScheduledJob('cancelaciones-pendientes', this.logger, async () => {
      const facturas = await this.prisma.invoice.findMany({
        where: { cancelRequestedAt: { not: null }, isCancelled: false, deletedAt: null },
        select: { id: true, companyId: true, createdById: true },
        take: 200,
      });
      for (const f of facturas) {
        if (!f.createdById) continue;
        await this.accounting
          .refreshCancellation(f.id, f.createdById, f.companyId)
          .catch((e) => this.logger.warn(`Factura ${f.id}: no se pudo revisar su cancelación: ${String((e as Error)?.message ?? e)}`));
      }
    });
  }
}
