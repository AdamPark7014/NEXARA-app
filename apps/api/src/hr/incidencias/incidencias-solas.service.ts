import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { TipoIncidenciaPersonal } from '@prisma/client';
import { SolicitudAprobacionService } from '../../common/aprobaciones/solicitud-aprobacion.service.js';
import { runScheduledJob } from '../../common/cron/run-scheduled-job.js';
import { WORKDAY_TIMEZONE, addDaysToKey, parseWorkDate, workDateKey, workDayStart } from '../../common/time/workday.js';
import { noSeMide } from '../../common/platform-accounts.js';
import { KpisEquipoService } from '../../me/kpis-equipo.service.js';
import { lunesDe } from '../../employee-payments/control-nomina.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { diaDePrestamo } from '../../tool-requests/plazo-prestamo.js';
import {
  REINCIDENCIA,
  decisionInicial,
  hechoDeHerramienta,
  hechosDeActividades,
  hechosDeAsistencia,
  type Asunto,
  type Hecho,
} from './incidencias-reglas.js';

/** Con «0» en `system_settings` dejan de llegar solas (el resto del módulo sigue igual). */
export const CLAVE_INCIDENCIAS_SOLAS = 'rh.incidencias_solas';
export const RUTA_INCIDENCIAS = '/erp/hr/incidencias';
/** Una herramienta vencida hace más que esto es un asunto viejo de Almacén: no se levanta de golpe. */
const DIAS_DE_ATRASO = 7;

const mediodia = (fecha: string) => new Date(`${fecha}T12:00:00.000Z`);
const dia = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Las incidencias llegan solas: nadie tiene que acordarse de levantarlas. Cada hora mira ayer y hoy en Asistencia,
 * Almacén y Actividades, agrega lo nuevo y cierra lo que ya se corrigió en su módulo (una falta justificada, una entrada
 * que se registró después). Lo que ya decidió una persona no se toca.
 */
@Injectable()
export class IncidenciasSolasService {
  private readonly logger = new Logger(IncidenciasSolasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly kpis: KpisEquipoService,
    private readonly aprobaciones: SolicitudAprobacionService,
    private readonly avisos: NotificationsService,
  ) {}

  @Cron('25 8-22 * * *', { name: 'rh-incidencias-solas', timeZone: WORKDAY_TIMEZONE })
  async cadaHora() {
    await runScheduledJob('rh-incidencias-solas', this.logger, async () => {
      const empresas = await this.prisma.companyProfile.findMany({ where: { isActive: true }, select: { id: true } });
      for (const e of empresas) {
        // Que una empresa falle no deja sin revisar a las demás.
        await this.revisar(e.id).catch((error) => this.logger.warn(`Incidencias de la empresa ${e.id}: ${error instanceof Error ? error.message : error}`));
      }
    });
  }

  async revisar(companyId: number, ahora = new Date()): Promise<{ nuevas: number; porDecidir: number; cerradas: number }> {
    const vacio = { nuevas: 0, porDecidir: 0, cerradas: 0 };
    const ajuste = await this.prisma.systemSetting.findFirst({ where: { key: CLAVE_INCIDENCIAS_SOLAS, companyId }, select: { value: true } });
    if (String(ajuste?.value ?? '').trim() === '0') return vacio;

    const hoy = workDateKey(ahora);
    const ayer = addDaysToKey(hoy, -1);
    const [asistencia, herramientas, actividades] = await Promise.all([
      this.deAsistencia(companyId, ayer, hoy),
      this.deHerramientas(companyId, hoy),
      this.deActividades(companyId, ayer, hoy),
    ]);
    const hechos = [...asistencia.hechos, ...herramientas, ...actividades];
    const previas = await this.prisma.incidenciaPersonal.findMany({
      where: {
        companyId,
        clave: { not: null },
        OR: [{ clave: { in: hechos.map((h) => h.clave) } }, { asunto: { not: 'HERRAMIENTA_TARDE' }, fecha: { gte: mediodia(addDaysToKey(ayer, -1)) } }],
      },
    });
    const porClave = new Map(previas.map((p) => [p.clave as string, p]));
    const nuevas: Array<{ userId: number; concepto: string }> = [];
    let cantidad = 0;
    let cerradas = 0;

    for (const h of hechos) {
      const ya = porClave.get(h.clave);
      if (!ya) {
        const decision = decisionInicial(h.asunto, await this.previasDe(companyId, h));
        const { count } = await this.prisma.incidenciaPersonal.createMany({
          skipDuplicates: true,
          data: [
            {
              companyId,
              userId: h.userId,
              fecha: mediodia(h.fecha),
              tipo: h.tipo as TipoIncidenciaPersonal,
              concepto: h.concepto,
              cantidad: h.cantidad,
              // Las apps la listan por semana de nómina.
              semanaNomina: lunesDe(h.fecha),
              origen: h.origen,
              asunto: h.asunto,
              clave: h.clave,
              referenciaId: h.referenciaId,
              decision,
              decididaAt: decision ? ahora : null,
            },
          ],
        });
        cantidad += count;
        if (count && !decision) nuevas.push({ userId: h.userId, concepto: h.concepto });
        continue;
      }
      // Solo se actualiza lo que nadie ha decidido.
      if (ya.decididaPorId != null || ya.estado === 'APLICADA') continue;
      const seCerroSola = ya.decision === 'SIN_EFECTO' || ya.decision === 'JUSTIFICADA';
      if (!seCerroSola && ya.concepto === h.concepto) continue;
      await this.prisma.incidenciaPersonal.updateMany({
        where: { id: ya.id, companyId, decididaPorId: null, estado: { not: 'APLICADA' } },
        data: {
          concepto: h.concepto,
          cantidad: h.cantidad,
          ...(seCerroSola
            ? { estado: 'REGISTRADA', tipo: h.tipo as TipoIncidenciaPersonal, decision: decisionInicial(h.asunto, await this.previasDe(companyId, h)), decisionNota: null, decididaAt: null }
            : {}),
        },
      });
    }

    // Lo que ya no es: se corrigió en su módulo.
    const vigentes = new Set(hechos.map((h) => h.clave));
    const dias = new Set([ayer, hoy]);
    for (const p of previas) {
      if (vigentes.has(p.clave as string) || p.decididaPorId != null || p.estado !== 'REGISTRADA') continue;
      if (p.decision === 'SIN_EFECTO' || p.decision === 'JUSTIFICADA' || p.asunto === 'HERRAMIENTA_TARDE' || !dias.has(dia(p.fecha))) continue;
      // Quien ya no se mide (vacaciones a medias, cuenta desactivada) no se corrige solo: no se sabe qué pasó.
      if (p.origen === 'ASISTENCIA' && !asistencia.revisadas.has(p.userId)) continue;
      await this.cerrar(companyId, p.id, p.origen === 'ACTIVIDADES' ? 'Se corrigió en Actividades.' : 'Se corrigió en Asistencia.');
      cerradas += 1;
    }
    cerradas += await this.justificadas(companyId);

    if (nuevas.length) await this.avisarARh(companyId, nuevas);
    return { nuevas: cantidad, porDecidir: nuevas.length, cerradas };
  }

  /** Una falta que se justificó en Asistencia se cierra aquí sola, sin importar cuándo se justificó. */
  async justificadas(companyId: number): Promise<number> {
    const abiertas = await this.prisma.incidenciaPersonal.findMany({
      where: { companyId, asunto: 'SIN_CHECADA', estado: 'REGISTRADA', decision: null },
      select: { id: true, userId: true, fecha: true },
      take: 500,
    });
    if (!abiertas.length) return 0;
    const faltas = await this.prisma.attendanceJustification.findMany({
      where: { companyId, userId: { in: [...new Set(abiertas.map((a) => a.userId))] }, date: { in: abiertas.map((a) => new Date(`${dia(a.fecha)}T00:00:00.000Z`)) } },
      select: { userId: true, date: true, reason: true },
    });
    const motivo = new Map(faltas.map((f) => [`${f.userId}:${dia(f.date)}`, f.reason]));
    let n = 0;
    for (const a of abiertas) {
      const porque = motivo.get(`${a.userId}:${dia(a.fecha)}`);
      if (!porque) continue;
      const { count } = await this.prisma.incidenciaPersonal.updateMany({
        where: { id: a.id, companyId, decision: null },
        data: { decision: 'JUSTIFICADA', tipo: 'FALTA_JUSTIFICADA', decisionNota: porque.slice(0, 500), decididaAt: new Date() },
      });
      n += count;
    }
    return n;
  }

  private async cerrar(companyId: number, id: number, nota: string) {
    await this.prisma.incidenciaPersonal.updateMany({
      where: { id, companyId, decididaPorId: null, estado: 'REGISTRADA' },
      data: { decision: 'SIN_EFECTO', estado: 'CANCELADA', decisionNota: nota, decididaAt: new Date() },
    });
  }

  private async previasDe(companyId: number, h: { userId: number; asunto: Asunto; fecha: string; clave: string }): Promise<number> {
    return this.prisma.incidenciaPersonal.count({
      where: {
        companyId,
        userId: h.userId,
        asunto: h.asunto,
        clave: { not: h.clave },
        fecha: { gte: mediodia(addDaysToKey(h.fecha, -REINCIDENCIA.dias)), lte: mediodia(h.fecha) },
        estado: { not: 'CANCELADA' },
        NOT: { decision: { in: ['SIN_EFECTO', 'JUSTIFICADA'] } },
      },
    });
  }

  /** Los mismos días que usan los indicadores y la prenómina: horario de cada quien, festivos, permisos y justificadas. */
  private async deAsistencia(companyId: number, desde: string, hasta: string): Promise<{ hechos: Hecho[]; revisadas: Set<number> }> {
    const r = await this.kpis.getEquipo({ id: 0, isSuperAdmin: true }, companyId, { desde, hasta }, null, { conDias: true });
    return {
      hechos: r.personas.flatMap((p) => (p.dias ?? []).flatMap((d) => hechosDeAsistencia(p.persona.id, d))),
      revisadas: new Set(r.personas.map((p) => p.persona.id)),
    };
  }

  private async deHerramientas(companyId: number, hoy: string): Promise<Hecho[]> {
    const filas = await this.prisma.toolRequest.findMany({
      where: { companyId, status: 'IN_USE', returnDate: null, expectedReturnDate: { gte: workDayStart(parseWorkDate(addDaysToKey(hoy, -DIAS_DE_ATRASO))), lt: workDayStart(parseWorkDate(hoy)) }, usuario: { isActive: true } },
      select: { id: true, usuarioId: true, toolName: true, expectedReturnDate: true },
      orderBy: { id: 'asc' },
      take: 500,
    });
    return filas.flatMap((f) => {
      const vencio = diaDePrestamo(f.expectedReturnDate);
      const h = vencio ? hechoDeHerramienta({ ...f, vencio }, hoy) : null;
      return h ? [h] : [];
    });
  }

  private async deActividades(companyId: number, desde: string, hasta: string): Promise<Hecho[]> {
    const filas = await this.prisma.activityNonCompliance.findMany({
      where: { companyId, registradoAt: { gte: workDayStart(parseWorkDate(desde)) }, activity: { deletedAt: null } },
      select: { activityId: true, limite: true, registradoAt: true, pendientesIds: true },
    });
    const ids = [...new Set(filas.flatMap((f) => f.pendientesIds))];
    if (!ids.length) return [];
    // La dirección y quienes no llevan actividades no se miden.
    const gente = await this.prisma.user.findMany({ where: { id: { in: ids }, isActive: true, companyMemberships: { some: { companyId } } }, select: { id: true, email: true, roleKey: true } });
    const medibles = new Set(gente.filter((u) => !noSeMide(u)).map((u) => u.id));
    return hechosDeActividades(
      filas.map((f) => ({ activityId: f.activityId, fecha: workDateKey(f.limite ?? f.registradoAt), pendientesIds: f.pendientesIds.filter((id) => medibles.has(id)) })),
      // El barrido nocturno puede cerrar algo vencido hace días: no se levanta una incidencia vieja.
    ).filter((h) => h.fecha >= desde && h.fecha <= hasta);
  }

  private async avisarARh(companyId: number, nuevas: Array<{ userId: number; concepto: string }>) {
    const rh = await this.aprobaciones.idsRh(companyId);
    if (!rh.length) return;
    const gente = await this.prisma.user.findMany({ where: { id: { in: nuevas.map((n) => n.userId) } }, select: { id: true, nombre: true } });
    const nombre = new Map(gente.map((g) => [g.id, g.nombre]));
    const lista = nuevas.slice(0, 3).map((n) => `${nombre.get(n.userId) ?? 'Alguien'}: ${n.concepto.toLowerCase()}`);
    for (const userId of rh) {
      await this.avisos
        .createNotification({
          userId,
          type: 'INCIDENCIAS_POR_DECIDIR',
          category: 'hr',
          title: nuevas.length === 1 ? 'Una incidencia por decidir' : `${nuevas.length} incidencias por decidir`,
          message: `${lista.join('. ')}${nuevas.length > 3 ? ` y ${nuevas.length - 3} más` : ''}.`,
          relatedEntityId: companyId,
          entityType: 'IncidenciasDelDia',
          relatedUrl: RUTA_INCIDENCIAS,
          priority: 'normal',
          companyId,
          dedupeSeconds: 0,
        })
        .catch((error) => this.logger.warn(`Aviso de incidencias: ${error instanceof Error ? error.message : error}`));
    }
  }
}
