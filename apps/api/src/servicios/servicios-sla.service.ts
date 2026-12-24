import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { ESTADOS_ABIERTOS, HORAS_LIMITE_POR_PRIORIDAD, ticketVencido } from './servicios-reglas.js';

/**
 * Avisa una sola vez cuando un ticket de servicio pasa su tiempo límite sin resolverse (auditoría 19-12): a quien
 * lo atiende y al encargado del cliente. Deja el evento «TIEMPO_VENCIDO» en el historial del ticket, que es también
 * la marca para no repetir el aviso.
 */
@Injectable()
export class ServiciosSlaService {
  private readonly logger = new Logger(ServiciosSlaService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  @Cron('*/15 * * * *', { name: 'servicios-tiempo-limite' })
  async revisarCadaRato() {
    await runScheduledJob('servicios:tiempo-limite', this.logger, () => this.revisar());
  }

  async revisar(ahora = new Date()) {
    const minHoras = Math.min(...Object.values(HORAS_LIMITE_POR_PRIORIDAD));
    const candidatos = await this.prisma.servicioTicket.findMany({
      where: {
        estado: { in: [...ESTADOS_ABIERTOS] },
        // Lo de más de 30 días ya no se avisa de golpe: el primer barrido no debe soltar una lluvia de avisos viejos.
        createdAt: { lt: new Date(ahora.getTime() - minHoras * 3_600_000), gte: new Date(ahora.getTime() - 30 * 86_400_000) },
        eventos: { none: { tipo: 'TIEMPO_VENCIDO' } },
      },
      select: {
        id: true, companyId: true, folioTexto: true, titulo: true, prioridad: true, estado: true, createdAt: true,
        atiendeId: true, cliente: { select: { nombre: true, encargadoId: true } },
      },
      take: 200,
    });
    let avisados = 0;
    for (const t of candidatos) {
      if (!ticketVencido(t, ahora)) continue;
      await this.prisma.servicioTicketEvento.create({
        data: { ticketId: t.id, tipo: 'TIEMPO_VENCIDO', detalle: `Pasó su tiempo límite (${t.prioridad.toLowerCase()}) sin resolverse`, autorNombre: 'Sistema' },
      });
      const destinos = [...new Set([t.atiendeId, t.cliente?.encargadoId].filter((x): x is number => typeof x === 'number'))];
      for (const userId of destinos) {
        await this.notifications
          ?.createNotification({
            userId,
            type: 'SERVICIO_TIEMPO_VENCIDO',
            category: 'servicios',
            title: `${t.folioTexto} va tarde`,
            message: `${t.cliente?.nombre ?? 'Cliente'} · ${t.titulo}: pasó su tiempo límite sin resolverse.`,
            icon: 'vencida',
            relatedEntityId: t.id,
            entityType: 'ServicioTicket',
            relatedUrl: `/erp/servicios/tickets/${t.id}`,
            companyId: t.companyId,
          })
          .catch(() => this.logger.warn(`No se pudo avisar del ticket ${t.id}`));
      }
      avisados++;
    }
    return { revisados: candidatos.length, avisados };
  }
}
