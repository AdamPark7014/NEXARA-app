import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { isNonEmployeeEmail } from '../common/platform-accounts.js';
import { ReglasNuevasService } from '../common/reglas-nuevas/reglas-nuevas.service.js';
import { WORKDAY_TIMEZONE, workDateColumn, workDateKey } from '../common/time/workday.js';
import { minutoDelDia } from '../attendance/recordatorio-entrada.js';
import { buscarPorCerrar } from './por-cerrar.js';
import { enVentanaDeCierre, salidaDeLaPersona, textoAvisoCierre } from './recordatorio-cierre.js';

/** Dónde se anota «a esta persona ya se le avisó hoy» (`user_preferences`). */
export const PREF_RECORDATORIO_CIERRE = 'recordatorio_cierre';

export type ResultadoRecordatorioCierre = {
  enJornada: number;
  enVentana: number;
  conPendientes: number;
  avisados: number;
  /** A cuántas personas se les habría avisado (modo aprendizaje). */
  habrianRecibido: number;
};

/**
 * Aviso único antes del cierre de la jornada (ver `recordatorio-cierre.ts`).
 *
 * Es la regla `recordatorio_cierre` y nace en APRENDIZAJE: no manda nada, solo cuenta a cuántas personas les habría
 * avisado (se ve en `GET /api/reglas-nuevas/resumen`). Activa, manda UN push por persona y día, solo a la persona
 * (ni al jefe ni al cliente). No toca asistencia, minutos ni estatus: solo lee y avisa.
 *
 * La salida de cada persona es la misma que usa el cierre «No cumplida» (su `horaSalida` o, sin ella, las 18:00).
 * Alcance real: el cron corre de lunes a sábado de 15:00 a 19:55, así que solo llega a quien sale entre las 15:30 y
 * las 20:00; quien sale antes (sábado de medio día, turno de mañana) o después no recibe el aviso.
 */
@Injectable()
export class RecordatorioCierreService {
  private readonly logger = new Logger(RecordatorioCierreService.name);
  /** Para contar una sola vez por persona y día en aprendizaje (el cron pasa cada 5 minutos). */
  private contados = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly reglas?: ReglasNuevasService,
  ) {}

  /** El interruptor va DENTRO del trabajo (regla del catálogo de tareas). */
  @Cron('*/5 15-19 * * 1-6', { name: 'recordatorio-cierre', timeZone: WORKDAY_TIMEZONE })
  async cron(): Promise<void> {
    await runScheduledJob('actividades:recordatorio-cierre', this.logger, async () => {
      await this.revisar();
    });
  }

  async revisar(ahora: Date = new Date()): Promise<ResultadoRecordatorioCierre> {
    const r: ResultadoRecordatorioCierre = { enJornada: 0, enVentana: 0, conPendientes: 0, avisados: 0, habrianRecibido: 0 };
    if (!this.reglas) return r;
    // Apagada: ni una consulta de más.
    if ((await this.reglas.modo('recordatorio_cierre')) === 'apagada') return r;

    const hoy = workDateKey(ahora);
    const dias = await this.prisma.attendanceDay.findMany({
      where: { date: workDateColumn(ahora), isOpen: true },
      select: {
        userId: true,
        companyId: true,
        user: { select: { email: true, isActive: true, horario: { select: { horaEntrada: true, horaSalida: true } } } },
      },
    });
    const minuto = minutoDelDia(ahora);
    const enVentana = new Map<number, number>();
    for (const d of dias as any[]) {
      if (d.user?.isActive === false || isNonEmployeeEmail(d.user?.email)) continue;
      r.enJornada += 1;
      const salida = salidaDeLaPersona(
        d.user?.horario ? { entrada: d.user.horario.horaEntrada, salida: d.user.horario.horaSalida } : null,
      );
      if (enVentanaDeCierre(minuto, salida)) enVentana.set(d.userId, d.companyId);
    }
    r.enVentana = enVentana.size;
    if (!enVentana.size) return r;

    const ids = [...enVentana.keys()];
    const [porCerrar, previas] = await Promise.all([
      buscarPorCerrar(this.prisma as any, { userIds: ids, ahora, tope: 500 }),
      this.prisma.userPreference.findMany({
        where: { userId: { in: ids }, key: PREF_RECORDATORIO_CIERRE },
        select: { userId: true, value: true },
      }),
    ]);
    const previo = new Map(previas.map((p) => [p.userId, p.value]));

    if (this.contados.size > 5_000) this.contados.clear();
    for (const [userId, companyId] of enVentana) {
      const pendientes = porCerrar.get(userId) ?? [];
      const tiene = pendientes.length > 0;
      if (tiene) r.conPendientes += 1;
      if (previo.get(userId) === hoy) continue; // ya se le avisó hoy
      const marca = `${hoy}|${userId}`;
      const yaContado = this.contados.has(marca);
      // Se cuenta una vez por persona y día; si ya se contó, solo se pregunta el modo.
      const modo = yaContado
        ? await this.reglas.modo('recordatorio_cierre')
        : (await this.reglas.decidir('recordatorio_cierre', { companyId, chocaria: tiene }, ahora.getTime())).modo;
      this.contados.add(marca);
      if (!tiene) continue;
      if (modo !== 'activa') {
        if (!yaContado) r.habrianRecibido += 1;
        continue;
      }
      if (!this.notifications) continue;
      // Gana una sola instancia aunque corran varias: quien logra escribir el día manda el aviso.
      if (!(await this.reclamar(userId, hoy, previo.get(userId)))) continue;
      const texto = textoAvisoCierre(pendientes);
      try {
        await this.notifications.createNotification({
          userId,
          // No `SLA_ALERT` con `entityType: 'User'`: esa combinación la cuenta el aviso de «sin actividad».
          type: 'ACTIVITY_OVERDUE',
          category: 'activities',
          title: texto.title,
          message: texto.message,
          icon: 'atraso',
          relatedEntityId: userId,
          entityType: 'User',
          relatedUrl: '/erp/pizarra?vista=mias',
          priority: 'high',
          channel: 'ops',
          collapseKey: `nx_cierre_u${userId}`,
          reemplazar: true,
          entrega: 'recordatorio',
          dedupeSeconds: 240,
          companyId,
        } as never);
        r.avisados += 1;
      } catch (e) {
        this.logger.warn(`Aviso antes del cierre: ${(e as Error)?.name ?? 'error'}`);
      }
    }
    if (r.habrianRecibido > 0) {
      this.logger.log(`Aviso antes del cierre en aprendizaje: lo habrían recibido ${r.habrianRecibido} persona(s); no se mandó`);
    }
    return r;
  }

  /** El mismo reclamo atómico que el recordatorio de entrada: actualizar solo si el día guardado es anterior. */
  private async reclamar(userId: number, hoy: string, previo: string | undefined): Promise<boolean> {
    if (previo != null && previo >= hoy) return false;
    if (previo != null) {
      const { count } = await this.prisma.userPreference.updateMany({
        where: { userId, key: PREF_RECORDATORIO_CIERRE, value: { lt: hoy } },
        data: { value: hoy },
      });
      return count === 1;
    }
    try {
      await this.prisma.userPreference.create({ data: { userId, key: PREF_RECORDATORIO_CIERRE, value: hoy } });
      return true;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
      throw error;
    }
  }
}
