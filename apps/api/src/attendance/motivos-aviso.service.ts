import { ACTIVITY_STATUS, statusVariants } from '../activities/activity-status.js';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ClaudeService } from '../ai/claude/claude.service.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import {
  avisoADireccion,
  limpiarJustificacion,
  peticionJustificacion,
  respuestaExcusa,
  type LecturaJustificacion,
} from './justificacion-ia.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { workDateColumn, workDayBounds } from '../common/time/workday.js';
import { soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import { esDireccion, type Alcanzador } from '../me/equipo-alcance.js';
import { primerNombre } from '../celebrations/celebraciones.js';
import {
  CATEGORIAS,
  avisoAlJefe,
  avisoObjetado,
  categoriaDe,
  pausaHasta,
  puedeDecidir,
  validarMotivo,
  esperaAsignacion,
  respuestaSinAsignar,
  type AvisoConMotivo,
} from './motivos-aviso.js';

/** Hasta que exista la bandeja de motivos en la web (espera la muestra), abre Asistencias. */
const URL_MOTIVOS_EQUIPO = '/erp/asistencias';
const URL_ASISTENCIA = '/erp/asistencias';

export type MotivoAvisoDto = {
  id: number;
  userId: number;
  persona: string | null;
  fecha: string;
  aviso: AvisoConMotivo;
  categoria: string;
  etiqueta: string;
  detalle: string;
  autorizoId: number | null;
  hasta: string | null;
  estado: 'pendiente' | 'aceptado' | 'objetado';
  decididoPorId: number | null;
  decididoAt: string | null;
  nota: string | null;
  creadoAt: string;
};

type Fila = {
  id: number;
  userId: number;
  fecha: Date;
  aviso: string;
  categoria: string;
  detalle: string;
  autorizoId: number | null;
  hasta: Date | null;
  estado: string;
  decididoPorId: number | null;
  decididoAt: Date | null;
  nota: string | null;
  createdAt: Date;
};

export function aDto(f: Fila, persona: string | null = null): MotivoAvisoDto {
  const aviso = f.aviso as AvisoConMotivo;
  return {
    id: f.id,
    userId: f.userId,
    persona,
    fecha: f.fecha.toISOString().slice(0, 10),
    aviso,
    categoria: f.categoria,
    etiqueta: categoriaDe(aviso, f.categoria)?.etiqueta ?? f.categoria,
    detalle: f.detalle,
    autorizoId: f.autorizoId,
    hasta: f.hasta ? f.hasta.toISOString() : null,
    estado: f.estado as MotivoAvisoDto['estado'],
    decididoPorId: f.decididoPorId,
    decididoAt: f.decididoAt ? f.decididoAt.toISOString() : null,
    nota: f.nota,
    creadoAt: f.createdAt.toISOString(),
  };
}

/**
 * Motivos de los avisos insistentes. Reglas en `motivos-aviso.ts`. Lo que calla los avisos lo leen
 * `recordatorio-entrada.service.ts` y `activities/recordatorios-jornada.service.ts` con `callados()`.
 */

/** Lo suyo que sigue abierto: de ahí sale «empieza por uno». */
const PENDIENTES = [ACTIVITY_STATUS.PENDIENTE, ACTIVITY_STATUS.ASIGNADA, ACTIVITY_STATUS.EN_PROCESO, ACTIVITY_STATUS.RECHAZADA].flatMap((e) => statusVariants(e));
@Injectable()
export class MotivosAvisoService {
  private readonly logger = new Logger(MotivosAvisoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly claude?: ClaudeService,
  ) {}

  /** La IA lee el motivo libre. Cualquier falla devuelve `null` y el motivo sigue el camino de siempre. */
  private async leerJustificacion(
    aviso: 'sin_entrada' | 'sin_actividad',
    detalle: string,
    companyId: number,
  ): Promise<LecturaJustificacion | null> {
    if (!this.claude?.disponible()) return null;
    try {
      const { datos } = await this.claude.json<Partial<LecturaJustificacion>>({
        ...peticionJustificacion({ aviso, detalle }),
        proceso: 'justificacion-aviso',
        companyId,
      });
      return limpiarJustificacion(datos);
    } catch (e) {
      this.logger.warn(`Justificación con IA: ${String(e)}`);
      return null;
    }
  }

  private async pendientesDe(userId: number, companyId: number) {
    return this.prisma.activity.findMany({
      where: { companyId, responsableId: userId, deletedAt: null, estatus: { in: PENDIENTES } },
      select: { anNumber: true, titulo: true },
      orderBy: [{ fechaEntregaEsperada: 'asc' }, { id: 'asc' }],
      take: 3,
    });
  }

  /** La lista cerrada, para que web y apps no la escriban a mano. */
  catalogo() {
    return CATEGORIAS;
  }

  /** La persona registra su motivo (siempre el suyo, del día de hoy). */
  async registrar(
    actor: { id: number },
    body: { aviso?: unknown; categoria?: unknown; detalle?: unknown; autorizoId?: unknown },
    companyId: number | null | undefined,
    ahora = new Date(),
  ): Promise<MotivoAvisoDto> {
    const tenantId = requireCompanyId(companyId);
    const fecha = workDateColumn(ahora);
    const aviso = String(body?.aviso ?? '');
    const motivosHoy = await this.prisma.motivoAviso.count({ where: { userId: actor.id, fecha, aviso } });
    const yo = await this.prisma.user.findUnique({ where: { id: actor.id }, select: { nombre: true, managerId: true } });
    const categoria = String(body?.categoria ?? '');
    let autorizoId = body?.autorizoId == null || body.autorizoId === '' ? null : Number(body.autorizoId);
    // Sin decir quién lo autorizó, queda a nombre de su jefe directo (que de todos modos lo revisa): así la app no
    // necesita un buscador de personas.
    if (autorizoId == null && (aviso === 'sin_entrada' || aviso === 'sin_actividad')) {
      if (categoriaDe(aviso, categoria)?.pideAutorizo && yo?.managerId) autorizoId = yo.managerId;
    }
    // «No me asignan nada» no calla los avisos: que sea proactivo, con sus pendientes a la vista (Adam, 16-12-2026).
    if (aviso === 'sin_actividad' && esperaAsignacion(String(body?.detalle ?? ''))) {
      throw new BadRequestException({ code: 'SIN_ASIGNAR', message: respuestaSinAsignar(await this.pendientesDe(actor.id, tenantId)) });
    }
    const r = validarMotivo(
      {
        aviso,
        categoria,
        detalle: String(body?.detalle ?? ''),
        autorizoId,
      },
      { userId: actor.id, motivosHoy },
    );
    if (!r.ok) throw new BadRequestException(r.error);
    const m = r.motivo;

    // Texto libre: la IA decide si es real (pasa también a dirección) o excusa (los avisos siguen).
    const lectura = m.categoria === 'otro' ? await this.leerJustificacion(m.aviso, m.detalle, tenantId) : null;
    if (lectura?.veredicto === 'sin_asignar' && m.aviso === 'sin_actividad') {
      throw new BadRequestException({ code: 'SIN_ASIGNAR', message: respuestaSinAsignar(await this.pendientesDe(actor.id, tenantId)) });
    }
    if (lectura && lectura.veredicto !== 'real') {
      throw new BadRequestException({ code: 'EXCUSA', message: respuestaExcusa(lectura, m.aviso) });
    }

    if (m.autorizoId != null) {
      const autorizo = await this.prisma.user.findFirst({
        where: { id: m.autorizoId, isActive: true, companyMemberships: { some: { companyId: tenantId } } },
        select: { id: true },
      });
      if (!autorizo) throw new BadRequestException('Quien lo autorizó no está en el equipo');
    }

    const { end } = workDayBounds(ahora);
    const fila = await this.prisma.motivoAviso.create({
      data: {
        companyId: tenantId,
        userId: actor.id,
        fecha,
        aviso: m.aviso,
        categoria: m.categoria,
        detalle: m.detalle,
        autorizoId: m.autorizoId,
        hasta: pausaHasta(m.aviso, m.categoria, ahora, end),
      },
    });

    // A su jefe directo (y a quien lo autorizó, si es otra persona): que lo acepte u objete.
    const nombre = primerNombre(yo?.nombre) || 'Alguien de tu equipo';
    const { title, message } = avisoAlJefe({ nombre, aviso: m.aviso, etiqueta: m.etiqueta, detalle: m.detalle });
    const destinos = new Set<number>();
    if (yo?.managerId && yo.managerId !== actor.id) destinos.add(yo.managerId);
    if (m.autorizoId && m.autorizoId !== actor.id) destinos.add(m.autorizoId);
    for (const userId of destinos) {
      await this.notifications
        .createNotification({
          userId,
          type: 'ATTENDANCE_ABSENCE',
          category: 'attendance',
          title,
          message,
          icon: 'entrada_tarde',
          relatedEntityId: fila.id,
          triggerUserId: fila.userId,
          entityType: 'MotivoAviso',
          relatedUrl: URL_MOTIVOS_EQUIPO,
          priority: 'high',
          channel: 'attendance',
          companyId: tenantId,
        })
        .catch((e: unknown) => this.logger.warn(`Aviso de motivo ${fila.id} a u${userId}: ${String(e)}`));
    }
    // Motivo libre que la IA leyó como real: dirección también lo ve, con una frase de qué pasó.
    if (lectura?.veredicto === 'real') {
      const direccion = await this.prisma.user.findMany({
        where: { isActive: true, roleKey: ROLES.CEO, companyMemberships: { some: { companyId: tenantId } } },
        select: { id: true },
      });
      const aviso = avisoADireccion({ nombre: yo?.nombre || nombre, aviso: m.aviso, resumen: lectura.resumen, detalle: m.detalle });
      for (const d of direccion) {
        if (d.id === actor.id || destinos.has(d.id)) continue;
        await this.notifications
          .createNotification({
            userId: d.id,
            type: 'ATTENDANCE_ABSENCE',
            category: 'attendance',
            title: aviso.title,
            message: aviso.message,
            icon: 'entrada_tarde',
            relatedEntityId: fila.id,
            triggerUserId: fila.userId,
            entityType: 'MotivoAviso',
            relatedUrl: URL_MOTIVOS_EQUIPO,
            priority: 'normal',
            channel: 'attendance',
            companyId: tenantId,
          })
          .catch((e: unknown) => this.logger.warn(`Motivo ${fila.id} a dirección u${d.id}: ${String(e)}`));
      }
    }
    return aDto(fila, yo?.nombre ?? null);
  }

  /** Mis motivos de hoy (para que la app muestre «Motivo registrado · pendiente»). */
  async mios(actor: { id: number }, ahora = new Date()): Promise<MotivoAvisoDto[]> {
    const filas = await this.prisma.motivoAviso.findMany({
      where: { userId: actor.id, fecha: workDateColumn(ahora) },
      orderBy: { createdAt: 'desc' },
    });
    return filas.map((f) => aDto(f));
  }

  /** Lo que espera mi decisión: los de mi gente directa (dirección: los de toda la empresa) de los últimos 7 días. */
  async porDecidir(actor: Alcanzador, companyId: number | null | undefined, ahora = new Date()): Promise<MotivoAvisoDto[]> {
    const tenantId = requireCompanyId(companyId);
    const desde = workDateColumn(new Date(ahora.getTime() - 7 * 86_400_000));
    if (soloSuAsistencia(actor)) return [];
    const direccion = esDireccion(actor);
    const gente = direccion
      ? null
      : (await this.prisma.user.findMany({ where: { managerId: actor.id, isActive: true }, select: { id: true } })).map(
          (u) => u.id,
        );
    if (gente && !gente.length) return [];
    const filas = await this.prisma.motivoAviso.findMany({
      where: {
        companyId: tenantId,
        estado: 'pendiente',
        fecha: { gte: desde },
        userId: gente ? { in: gente } : { not: actor.id },
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    const nombres = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: [...new Set(filas.map((f) => f.userId))] } },
          select: { id: true, nombre: true },
        })
      ).map((u) => [u.id, u.nombre]),
    );
    return filas.map((f) => aDto(f, nombres.get(f.userId) ?? null));
  }

  /** El jefe directo (o dirección) acepta u objeta. Objetar pide nota y devuelve los avisos. */
  async decidir(
    actor: Alcanzador,
    id: number,
    body: { decision?: unknown; nota?: unknown },
    companyId: number | null | undefined,
    ahora = new Date(),
  ): Promise<MotivoAvisoDto> {
    const tenantId = requireCompanyId(companyId);
    const decision = body?.decision === 'aceptar' ? 'aceptado' : body?.decision === 'objetar' ? 'objetado' : null;
    if (!decision) throw new BadRequestException('Indica si lo aceptas u objetas');
    const nota = typeof body?.nota === 'string' ? body.nota.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    if (decision === 'objetado' && nota.length < 5) throw new BadRequestException('Escribe por qué lo objetas');

    const fila = await this.prisma.motivoAviso.findFirst({ where: { id, companyId: tenantId } });
    if (!fila) throw new NotFoundException('Motivo no encontrado');
    const persona = await this.prisma.user.findUnique({ where: { id: fila.userId }, select: { managerId: true } });
    if (
      soloSuAsistencia(actor) ||
      !puedeDecidir({
        decideId: actor.id,
        personaId: fila.userId,
        jefeDirectoId: persona?.managerId ?? null,
        esDireccion: esDireccion(actor),
      })
    ) {
      throw new ForbiddenException('Solo su jefe directo o dirección deciden este motivo');
    }
    if (fila.estado !== 'pendiente') throw new BadRequestException('Ese motivo ya se decidió');

    // Condicional: si dos personas deciden a la vez, solo una gana.
    const { count } = await this.prisma.motivoAviso.updateMany({
      where: { id, estado: 'pendiente' },
      data: { estado: decision, decididoPorId: actor.id, decididoAt: ahora, nota: nota || null },
    });
    if (count !== 1) throw new BadRequestException('Ese motivo ya se decidió');
    const actualizado = { ...fila, estado: decision, decididoPorId: actor.id, decididoAt: ahora, nota: nota || null };

    if (decision === 'objetado') {
      const etiqueta = categoriaDe(fila.aviso as AvisoConMotivo, fila.categoria)?.etiqueta ?? fila.categoria;
      const { title, message } = avisoObjetado({ etiqueta, nota: nota || null });
      await this.notifications
        .createNotification({
          userId: fila.userId,
          type: 'ATTENDANCE_ABSENCE',
          category: 'attendance',
          title,
          message,
          icon: 'entrada_tarde',
          relatedEntityId: fila.id,
          triggerUserId: actor.id,
          entityType: 'MotivoAviso',
          relatedUrl: URL_ASISTENCIA,
          priority: 'high',
          channel: 'attendance',
          companyId: tenantId,
        })
        .catch((e: unknown) => this.logger.warn(`Aviso de objeción ${fila.id}: ${String(e)}`));
    }
    return aDto(actualizado);
  }
}
