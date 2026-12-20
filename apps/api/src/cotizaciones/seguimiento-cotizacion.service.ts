import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { appUrls } from '../common/app-urls.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { WORKDAY_TIMEZONE, workDateColumn } from '../common/time/workday.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  etapaDeSeguimiento,
  DIAS_SEGUNDA_PREGUNTA,
  HORAS_BORRADOR_MINIMO,
  reglasSeguimientoDesde,
  SEGUIMIENTO_FABRICA,
  textoBorradores,
  textoSeguimiento,
  type ReglasSeguimiento,
} from './seguimiento-cotizacion.js';

/**
 * Una vez al día le pregunta a quien hizo la cotización lo que el sistema no puede saber solo. Varias
 * instancias corren el cron a la vez: gana quien marca la fila con el `updateMany` condicional.
 */
@Injectable()
export class SeguimientoCotizacionService {
  private readonly logger = new Logger(SeguimientoCotizacionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    /** Parámetros › Cotizaciones. Sin él, o si falla, rigen las reglas de fábrica: el aviso sale igual. */
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /** Las reglas de cada empresa que aparece en las filas, leídas una vez por corrida. */
  private async reglasPorEmpresa(empresas: Array<number | null>): Promise<(companyId: number | null) => ReglasSeguimiento> {
    const mapa = new Map<number | null, ReglasSeguimiento>();
    if (this.parametros) {
      for (const companyId of new Set(empresas)) {
        const crudas = await this.parametros.cotizaciones(companyId).catch(() => null);
        if (crudas) mapa.set(companyId, reglasSeguimientoDesde(crudas));
      }
    }
    return (companyId) => mapa.get(companyId) ?? SEGUIMIENTO_FABRICA;
  }

  @Cron('0 10 * * 1-6', { name: 'cotizaciones-seguimiento', timeZone: WORKDAY_TIMEZONE })
  async correr() {
    await runScheduledJob('cotizaciones:seguimiento', this.logger, () => this.revisar());
  }

  /** Expuesto para las pruebas. */
  async revisar(ahora = new Date()): Promise<{ seguimientos: number; borradores: number }> {
    const seguimientos = await this.preguntarRespuesta(ahora);
    const borradores = await this.preguntarSiLaMando(ahora);
    if (seguimientos || borradores) {
      this.logger.log(`Seguimiento de cotizaciones: ${seguimientos} por respuesta, ${borradores} por borrador`);
    }
    return { seguimientos, borradores };
  }

  private async preguntarRespuesta(ahora: Date): Promise<number> {
    const enviadas = await this.prisma.cotizacion.findMany({
      where: { status: 'SENT', deletedAt: null, sentAt: { not: null }, createdById: { not: null } },
      select: {
        id: true,
        quoteNumber: true,
        clientCompany: true,
        clientName: true,
        sentAt: true,
        seguimientoEtapa: true,
        createdById: true,
        companyId: true,
      },
      take: 500,
    });
    const reglasDe = await this.reglasPorEmpresa(enviadas.map((c) => c.companyId));
    let enviados = 0;
    for (const c of enviadas) {
      const etapa = etapaDeSeguimiento({ sentAt: c.sentAt as Date, etapaActual: c.seguimientoEtapa, ahora }, reglasDe(c.companyId));
      if (etapa == null) continue;
      const { count } = await this.prisma.cotizacion.updateMany({
        where: { id: c.id, seguimientoEtapa: c.seguimientoEtapa },
        data: { seguimientoEtapa: etapa },
      });
      if (!count) continue;
      const { title, message } = textoSeguimiento({ ...c, sentAt: c.sentAt as Date, ahora });
      await this.notifications.createNotification({
        userId: c.createdById as number,
        type: 'QUOTE_SENT',
        category: 'quotes',
        title,
        message,
        entityType: 'Cotizacion',
        relatedEntityId: c.id,
        relatedUrl: appUrls.erpCotizaciones(c.id),
        entrega: 'siempre',
        dedupeSeconds: 0,
        companyId: c.companyId,
      });
      enviados += 1;
    }
    return enviados;
  }

  /** Una sola tarjeta por autor, y cada cotización se pregunta una vez. */
  private async preguntarSiLaMando(ahora: Date): Promise<number> {
    // Cada empresa elige sus horas: se trae desde el mínimo que se puede elegir y cada fila se decide con su regla.
    const HORA_MS = 60 * 60 * 1000;
    const limite = new Date(ahora.getTime() - HORAS_BORRADOR_MINIMO * HORA_MS);
    const candidatos = await this.prisma.cotizacion.findMany({
      where: {
        status: 'DRAFT',
        deletedAt: null,
        // Primera pregunta a las horas de la regla; segunda (y última) a los 7 días si sigue en borrador.
        // Medido 20-12: 42 de 81 cotizaciones en 60 días nunca salieron con una sola pregunta.
        OR: [
          { borradorAvisadoAt: null, createdAt: { lte: limite } },
          { borradorAvisadoAt: { not: null }, createdAt: { lte: new Date(ahora.getTime() - DIAS_SEGUNDA_PREGUNTA * 24 * HORA_MS) } },
        ],
        createdById: { not: null },
        AND: [{ OR: [{ validUntil: null }, { validUntil: { gte: workDateColumn(ahora) } }] }],
      },
      select: { id: true, createdById: true, companyId: true, createdAt: true, updatedAt: true, borradorAvisadoAt: true },
      // Los más viejos primero: si hubiera más de 500, los recién creados esperan a la corrida de mañana.
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    const reglasDe = await this.reglasPorEmpresa(candidatos.map((b) => b.companyId));
    const segundaDesde = (b: { createdAt: Date }) => b.createdAt.getTime() + DIAS_SEGUNDA_PREGUNTA * 24 * HORA_MS;
    const borradores = candidatos.filter((b) =>
      b.borradorAvisadoAt == null
        ? ahora.getTime() - b.createdAt.getTime() >= reglasDe(b.companyId).horasBorrador * HORA_MS
        : b.borradorAvisadoAt.getTime() < segundaDesde(b),
    );
    const porAutor = new Map<number, typeof borradores>();
    for (const b of borradores) {
      const autor = b.createdById as number;
      porAutor.set(autor, [...(porAutor.get(autor) ?? []), b]);
    }
    let tarjetas = 0;
    for (const [autor, suyas] of porAutor) {
      // Es un aviso del sistema, no un cambio de una persona: cada fila conserva su `updatedAt`, que es la versión que
      // comparan los editores (`versionEsperada`). Va fila por fila y con el `updatedAt` leído en el `where`: si una
      // persona guardó entre la lectura y ahora, esa fila no se marca (se pregunta otro día) y su versión no se toca.
      const marcadas: typeof suyas = [];
      for (const b of suyas) {
        const { count } = await this.prisma.cotizacion.updateMany({
          where: { id: b.id, borradorAvisadoAt: b.borradorAvisadoAt ?? null, updatedAt: b.updatedAt },
          data: { borradorAvisadoAt: ahora, updatedAt: b.updatedAt },
        });
        if (count) marcadas.push(b);
      }
      if (!marcadas.length) continue;
      const count = marcadas.length;
      const { title, message } = textoBorradores(count, marcadas.every((b) => b.borradorAvisadoAt != null));
      await this.notifications.createNotification({
        userId: autor,
        type: 'QUOTE_SENT',
        category: 'quotes',
        title,
        message,
        entityType: 'CotizacionBorradores',
        relatedUrl: count === 1 ? appUrls.erpCotizaciones(marcadas[0].id) : '/erp/cotizaciones',
        entrega: 'siempre',
        dedupeSeconds: 0,
        companyId: marcadas[0].companyId,
      });
      tarjetas += 1;
    }
    return tarjetas;
  }
}
