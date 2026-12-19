import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationHierarchyService } from '../../notifications/notification-hierarchy.service.js';
import { saveBase64Photo } from '../../common/file-upload.util';
import {
  RADIO_ACTIVIDAD_M,
  distanciaM,
  mensajeSalidaFueraDeZona,
  puntoReal,
  salidaDeZonaJustificada,
  type Punto,
} from './geocerca';
import { exigeMismaUbicacionPorTipo } from './misma-ubicacion.js';
import { puedeVerGpsDireccion } from '../../attendance/asistencia-confiable.js';
import { puedeDecidir } from '../../attendance/motivos-aviso.js';
import { esDireccion, type Alcanzador } from '../../me/equipo-alcance.js';

/** Estatus de actividad que ya no se siguen. */
const CERRADAS = ['Finalizada', 'Cancelada', 'Completada', 'No cumplida'];

type AlertaFila = {
  id: number;
  detectedAt: Date;
  returnedAt: Date | null;
  distanceM: number;
  maxDistanceM: number;
  radiusM: number;
  status: string;
  justification: string | null;
  justificationPhotoUrl: string | null;
  justifiedAt: Date | null;
  revision?: string | null;
  revisadoAt?: Date | null;
  notaRevision?: string | null;
  latitude: unknown;
  longitude: unknown;
};

export function alertaDto(a: AlertaFila) {
  return {
    id: a.id,
    detectedAt: a.detectedAt,
    returnedAt: a.returnedAt,
    distanciaM: a.distanceM,
    maxDistanciaM: a.maxDistanceM,
    radioM: a.radiusM,
    status: a.status,
    abierta: a.returnedAt == null,
    justificacion: a.justification,
    fotoUrl: a.justificationPhotoUrl,
    justificadaAt: a.justifiedAt,
    /** Revisión del jefe: `pendiente` | `aceptada` | `objetada`; null si aún no justifica (o es de antes). */
    revision: a.revision ?? null,
    revisadaAt: a.revisadoAt ?? null,
    notaRevision: a.notaRevision ?? null,
    latitude: Number(a.latitude),
    longitude: Number(a.longitude),
  };
}

/**
 * Geocerca de actividades (`RADIO_ACTIVIDAD_M` alrededor de la foto de entrada):
 * - cada punto GPS de quien tiene una actividad iniciada se mide contra su punto de inicio;
 * - al salir del radio se abre una alerta y se avisa por push a la persona, sus jefes,
 *   el responsable/encargados de la actividad y Christian;
 * - la foto de salida no se acepta fuera del radio en servicio, proyecto, obra y tarea
 *   (menos las tareas que terminan en otro lado: ver `misma-ubicacion.ts`). En lo demás
 *   —comercial— la foto de salida sigue siendo obligatoria y con GPS, pero no tiene que
 *   coincidir con el inicio;
 * - la persona puede justificar la salida con motivo y foto.
 */
@Injectable()
export class ActivityGeofenceService {
  private readonly logger = new Logger(ActivityGeofenceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationHierarchy: NotificationHierarchyService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /** Radio de la zona de la empresa (parámetro `actividades.radio_geocerca_m`; sin él, 500 m). */
  private async radio(companyId: number | null | undefined): Promise<number> {
    if (!this.parametros) return RADIO_ACTIVIDAD_M;
    return this.parametros.numero('actividades.radio_geocerca_m', companyId ?? null).catch(() => RADIO_ACTIVIDAD_M);
  }

  /** Punto de inicio de esa persona en esa actividad (foto de entrada), si lo hay. */
  async origen(activityId: number, userId: number) {
    // findFirst, no findUnique(activityId_userId): el aislamiento mete companyId y
    // esa llave compuesta dentro de un AND no es un argumento de Prisma.
    const e = await this.prisma.activityEvidence.findFirst({
      where: { activityId, userId },
      select: {
        entryLatitude: true,
        entryLongitude: true,
        entryPhotoUploadedAt: true,
        exitPhotoUploadedAt: true,
        status: true,
        companyId: true,
      },
    });
    if (!e) return null;
    const punto = puntoReal(e.entryLatitude, e.entryLongitude);
    if (!punto) return null;
    return { punto, at: e.entryPhotoUploadedAt, salidaAt: e.exitPhotoUploadedAt, status: e.status, companyId: e.companyId };
  }

  /**
   * ¿La salida tiene que tomarse en el punto de inicio? Lo decide el tipo de la actividad
   * (y, en tareas, su subtipo), no el área del responsable: ver `misma-ubicacion.ts`.
   */
  async exigeMismaUbicacion(activityId: number): Promise<boolean> {
    const act = await this.prisma.activity.findFirst({
      where: { id: activityId },
      select: { coreKind: true, ticketTypeCustom: true, tipoClave: true },
    });
    return exigeMismaUbicacionPorTipo(act?.coreKind, act?.ticketTypeCustom, act?.tipoClave);
  }

  /** Si justificó su salida de zona, la foto de salida ya no se exige en el punto de inicio. */
  private async justificoSalida(activityId: number, userId: number): Promise<boolean> {
    const alertas = await this.prisma.activityGeofenceAlert.findMany({
      where: { activityId, userId },
      select: { detectedAt: true, status: true },
    });
    return salidaDeZonaJustificada(alertas);
  }

  /**
   * La foto de salida solo se acepta dentro del radio del punto de inicio, en los tipos que lo
   * exigen y mientras no haya justificado su salida de zona.
   */
  async validarSalida(activityId: number, userId: number, latitude: number, longitude: number) {
    if (!(await this.exigeMismaUbicacion(activityId))) return;
    const o = await this.origen(activityId, userId);
    const punto = puntoReal(latitude, longitude);
    if (!o || !punto) return; // sin punto de inicio (evidencias viejas) no hay contra qué medir
    const d = distanciaM(o.punto, punto);
    const radio = await this.radio(o.companyId);
    if (d > radio) {
      if (await this.justificoSalida(activityId, userId)) return;
      // Deja la alerta abierta para que la pueda justificar desde la actividad.
      await this.evaluarActividad(activityId, userId, o.companyId, o.punto, punto).catch(() => undefined);
      throw new BadRequestException(mensajeSalidaFueraDeZona(d, radio));
    }
  }

  /**
   * Mide un punto GPS contra las actividades iniciadas de la persona. Nunca lanza: lo llama el
   * registro de ubicación y un fallo aquí no debe perder el punto.
   */
  async evaluarPunto(params: { userId: number; latitude: number; longitude: number; actividadId?: number | null }) {
    const punto = puntoReal(params.latitude, params.longitude);
    if (!punto) return;
    try {
      const abiertas = await this.prisma.activityEvidence.findMany({
        where: {
          userId: params.userId,
          status: { notIn: ['ENTRY_PHOTO', 'COMPLETED'] },
          entryLatitude: { not: null },
          entryLongitude: { not: null },
          ...(params.actividadId ? { activityId: params.actividadId } : {}),
          activity: { deletedAt: null, estatus: { notIn: CERRADAS } },
        },
        select: {
          activityId: true,
          entryLatitude: true,
          entryLongitude: true,
          companyId: true,
          activity: { select: { coreKind: true, ticketTypeCustom: true, tipoClave: true } },
        },
      });
      for (const e of abiertas) {
        // Comercial, Entrega, Recolección y Compra: moverse es el trabajo. Ya no exigen la foto de salida en el mismo
        // lugar y tampoco levantan alerta de zona (Adam, 30-11-2026; auditoría de módulos, actividades fila 7).
        if (!exigeMismaUbicacionPorTipo(e.activity?.coreKind, e.activity?.ticketTypeCustom, e.activity?.tipoClave)) continue;
        const origen = puntoReal(e.entryLatitude, e.entryLongitude);
        if (!origen) continue;
        await this.evaluarActividad(e.activityId, params.userId, e.companyId, origen, punto);
      }
    } catch (err) {
      this.logger.warn(`Geocerca: no se pudo evaluar el punto de ${params.userId}: ${(err as Error).message}`);
    }
  }

  private async evaluarActividad(activityId: number, userId: number, companyId: number, origen: Punto, punto: Punto) {
    const d = distanciaM(origen, punto);
    const radio = await this.radio(companyId);
    const abierta = await this.prisma.activityGeofenceAlert.findFirst({
      where: { activityId, userId, returnedAt: null },
      orderBy: { detectedAt: 'desc' },
    });
    if (d > radio) {
      if (abierta) {
        if (d > abierta.maxDistanceM) {
          await this.prisma.activityGeofenceAlert.update({ where: { id: abierta.id }, data: { maxDistanceM: d } });
        }
        return;
      }
      const alerta = await this.prisma.activityGeofenceAlert.create({
        data: {
          activityId,
          userId,
          companyId,
          originLatitude: origen.lat,
          originLongitude: origen.lng,
          latitude: punto.lat,
          longitude: punto.lng,
          distanceM: d,
          maxDistanceM: d,
          radiusM: radio,
        },
      });
      void Promise.resolve(
        this.notificationHierarchy.notifyActivityOutOfZone({ activityId, userId, distanciaM: d, alertId: alerta.id }),
      ).catch(() => undefined);
      return;
    }
    if (abierta) {
      await this.prisma.activityGeofenceAlert.update({ where: { id: abierta.id }, data: { returnedAt: new Date() } });
    }
  }

  /**
   * Lo que ve la persona en su actividad: punto de inicio, alertas y —solo para
   * dirección— el recorrido.
   *
   * `puntos` es telemetría: dónde estuvo alguien minuto a minuto. Las alertas de
   * zona y su justificación siguen visibles para quien las tiene que revisar;
   * el rastro completo se queda en dirección (contrato del viernes 18-09, A).
   */
  async estado(activityId: number, userId: number, viewer?: { email?: string | null } | null) {
    const o = await this.origen(activityId, userId);
    const alertas = await this.prisma.activityGeofenceAlert.findMany({
      where: { activityId, userId },
      orderBy: { detectedAt: 'desc' },
    });
    const verRecorrido = puedeVerGpsDireccion(viewer);
    let puntos: Array<{ latitude: number; longitude: number; at: Date; distanciaM: number | null }> = [];
    if (o?.at) {
      const filas = await this.prisma.locationTracking.findMany({
        where: {
          usuarioId: userId,
          ultimaActualizacion: { gte: o.at, ...(o.salidaAt ? { lte: o.salidaAt } : {}) },
        },
        orderBy: { ultimaActualizacion: 'desc' },
        take: 40,
        select: { latitud: true, longitud: true, ultimaActualizacion: true },
      });
      puntos = filas
        .map((f) => {
          const p = puntoReal(f.latitud, f.longitud);
          if (!p) return null;
          return { latitude: p.lat, longitude: p.lng, at: f.ultimaActualizacion, distanciaM: distanciaM(o.punto, p) };
        })
        .filter((p): p is NonNullable<typeof p> => p != null);
    }
    const ultimo = puntos[0] ?? null;
    const radio = await this.radio(o?.companyId);
    const salidaJustificada = salidaDeZonaJustificada(alertas);
    // Las apps (web, Android, iOS) solo pre-bloquean la foto de salida con esta bandera en true.
    const exigeMismaUbicacion = !salidaJustificada && (await this.exigeMismaUbicacion(activityId));
    return {
      activityId,
      /** Según el tipo de actividad: la foto de salida tiene que coincidir con el inicio, salvo salida justificada. */
      exigeMismaUbicacion,
      salidaJustificada,
      radioM: radio,
      origen: o ? { latitude: o.punto.lat, longitude: o.punto.lng, at: o.at } : null,
      seguimientoActivo: Boolean(o && !o.salidaAt && o.status !== 'COMPLETED'),
      dentro: ultimo ? ultimo.distanciaM != null && ultimo.distanciaM <= radio : null,
      ultimo,
      // El rastro completo, solo dirección; «dentro/fuera» y las alertas siguen para todos.
      puntos: verRecorrido ? puntos : [],
      alertas: alertas.map(alertaDto),
    };
  }

  /** La persona explica por qué salió del radio (motivo obligatorio, foto opcional pero recomendada). */
  async justificar(params: {
    activityId: number;
    alertId: number;
    userId: number;
    motivo: string;
    fotoBase64?: string | null;
  }) {
    const alerta = await this.prisma.activityGeofenceAlert.findFirst({
      where: { id: params.alertId, activityId: params.activityId },
    });
    if (!alerta) throw new NotFoundException('Alerta no encontrada');
    if (alerta.userId !== params.userId) {
      throw new ForbiddenException('Solo quien salió de la zona puede justificarlo');
    }
    const motivo = (params.motivo ?? '').trim();
    if (motivo.length < 5) {
      throw new BadRequestException('Escribe el motivo (al menos 5 caracteres)');
    }
    let fotoUrl: string | null = alerta.justificationPhotoUrl;
    const foto = params.fotoBase64?.trim();
    if (foto) {
      fotoUrl = saveBase64Photo(foto.startsWith('data:') ? foto : `data:image/jpeg;base64,${foto}`, __dirname, 'activities');
    }
    const actualizada = await this.prisma.activityGeofenceAlert.update({
      where: { id: alerta.id },
      // Toda justificación (también la que sigue a una objeción) queda pendiente de que su jefe la revise.
      data: {
        justification: motivo,
        justificationPhotoUrl: fotoUrl,
        justifiedAt: new Date(),
        status: 'JUSTIFICADA',
        revision: 'pendiente',
        revisadoPorId: null,
        revisadoAt: null,
        notaRevision: null,
      },
    });
    void Promise.resolve(
      this.notificationHierarchy.notifyActivityOutOfZoneJustified({
        activityId: params.activityId,
        userId: params.userId,
        motivo,
        alertId: alerta.id,
      }),
    ).catch(() => undefined);
    return alertaDto(actualizada);
  }

  /**
   * El jefe directo (o dirección) acepta u objeta la justificación de una salida de zona (decisión 3 de Adam,
   * 30-11-2026). Objetar pide nota, devuelve la alerta a ABIERTA (la persona vuelve a justificar y la foto de salida
   * se exige otra vez en el punto de inicio) y le avisa. Nunca la misma persona.
   */
  async revisar(params: {
    activityId: number;
    alertId: number;
    actor: Alcanzador;
    decision: unknown;
    nota?: unknown;
  }) {
    const decision = params.decision === 'aceptar' ? 'aceptada' : params.decision === 'objetar' ? 'objetada' : null;
    if (!decision) throw new BadRequestException('Indica si la aceptas u objetas');
    const nota = typeof params.nota === 'string' ? params.nota.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    if (decision === 'objetada' && nota.length < 5) throw new BadRequestException('Escribe por qué la objetas');

    const alerta = await this.prisma.activityGeofenceAlert.findFirst({
      where: { id: params.alertId, activityId: params.activityId },
    });
    if (!alerta) throw new NotFoundException('Alerta no encontrada');
    const persona = await this.prisma.user.findUnique({ where: { id: alerta.userId }, select: { managerId: true } });
    if (
      !puedeDecidir({
        decideId: params.actor.id,
        personaId: alerta.userId,
        jefeDirectoId: persona?.managerId ?? null,
        esDireccion: esDireccion(params.actor),
      })
    ) {
      throw new ForbiddenException('Solo su jefe directo o dirección revisan esta justificación');
    }
    if (alerta.status !== 'JUSTIFICADA' || (alerta.revision != null && alerta.revision !== 'pendiente')) {
      throw new BadRequestException('Esa salida no tiene una justificación por revisar');
    }

    const ahora = new Date();
    // Condicional: si dos personas deciden a la vez, solo una gana.
    const { count } = await this.prisma.activityGeofenceAlert.updateMany({
      where: { id: alerta.id, status: 'JUSTIFICADA', OR: [{ revision: null }, { revision: 'pendiente' }] },
      data: {
        revision: decision,
        revisadoPorId: params.actor.id,
        revisadoAt: ahora,
        notaRevision: nota || null,
        ...(decision === 'objetada' ? { status: 'ABIERTA' } : {}),
      },
    });
    if (count !== 1) throw new BadRequestException('Esa justificación ya se revisó');
    const actualizada = await this.prisma.activityGeofenceAlert.findFirst({ where: { id: alerta.id } });

    if (decision === 'objetada') {
      void Promise.resolve(
        this.notificationHierarchy.notifyActivityOutOfZoneObjected?.({
          activityId: params.activityId,
          userId: alerta.userId,
          actorId: params.actor.id,
          nota,
          alertId: alerta.id,
        }),
      ).catch(() => undefined);
    }
    return alertaDto(actualizada ?? { ...alerta, revision: decision, revisadoAt: ahora, notaRevision: nota || null });
  }
}
