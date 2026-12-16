import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit, Optional } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DomainEventBusService } from '../../domain-events/domain-event-bus.service.js';
import { DOMAIN_EVENTS, type PasajeDeTraslado, type PuntoDeGps, type SalidaDeJornada } from '../../domain-events/domain-event.types.js';
import { sitioOficina } from '../../attendance/asistencia-confiable.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { isClosedStatus } from '../activity-status.js';
import { planearRuta, type PlanDeRuta } from './ruta-google.js';
import { decodificarPolilinea, evaluarDesvio, metrosARuta, pasajeDe, resumenDeRuta, type Pasaje, type PasoRuta } from './ruta-plan.js';
import {
  esTipoTrayecto,
  generaPasaje,
  modoDe,
  puntoDe,
  trayectoDto,
  validarInicio,
  type FinTrayecto,
  type ModoTrayecto,
  type TipoTrayecto,
  type TrayectoDto,
} from './trayectos.js';

export type TrayectoViewer = { id: number };
export type IniciarTrayectoBody = { tipo?: unknown; lat?: unknown; lng?: unknown; modo?: unknown };
export type TerminarTrayectoBody = { lat?: unknown; lng?: unknown };
export type RutaTrayectoQuery = { tipo?: unknown; modo?: unknown; lat?: unknown; lng?: unknown };

/** La ruta antes de salir: por dónde, cuánto tarda y cuánto cuesta. */
export type RutaTrayectoDto = {
  tipo: TipoTrayecto;
  modo: ModoTrayecto;
  minutos: number;
  km: number;
  /** google | osrm | aproximado */
  fuente: string;
  /** Sin ruta de Google: el tiempo es de calles o en línea recta, y no hay pasos ni línea que dibujar. */
  aproximada: boolean;
  pasos: PasoRuta[];
  polilinea: string | null;
  pasaje: Pasaje;
  caminataMin: number;
  destino: { lat: number; lng: number; nombre: string | null };
};

export type DesvioRevisado = { trayectoId: number; activityId: number; metros: number; fuera: boolean; avisado: boolean };

/** Dos ubicaciones a menos de esto son la misma medición. */
const MISMO_INSTANTE_MS = 30_000;

/** Lo que rige si Parámetros no contesta: lo de fábrica. */
const FABRICA = { tarifa: 8.5, aViaticos: true, desvioM: 300 };

/**
 * Trayecto de una actividad: ida y regreso medidos aparte del reloj, con lo que daba la ruta al
 * salir. Reglas en `trayectos.ts`. La ida se cierra sola al iniciar la actividad
 * (`cerrarAbiertos(..., 'INICIO')` desde `MyActivitiesService.iniciar`) y todo lo abierto, al
 * checar la salida (bus de dominio). Cada lectura y escritura filtra por empresa.
 */
@Injectable()
export class TrayectosService implements OnModuleInit {
  private readonly logger = new Logger(TrayectosService.name);

  /** Quién calcula la ruta (Google → calles → aproximado). Aparte para poder probar sin red. */
  protected planear: typeof planearRuta = planearRuta;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly domainEvents?: DomainEventBusService,
    @Optional() private readonly parametros?: ParametrosService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  onModuleInit() {
    this.domainEvents?.subscribe<SalidaDeJornada>(DOMAIN_EVENTS.ATTENDANCE_CHECKOUT, async (salida) => {
      await this.cerrarAbiertos({ userId: salida.userId, companyId: salida.companyId, at: new Date(salida.at), motivo: 'SALIDA' });
    });
    // Cada ubicación que manda el teléfono se mide contra la ruta del trayecto abierto.
    this.domainEvents?.subscribe<PuntoDeGps>(DOMAIN_EVENTS.GPS_PUNTO, async (p) => {
      await this.revisarPunto({ userId: p.userId, companyId: p.companyId, lat: p.lat, lng: p.lng, at: new Date(p.at) }).catch((error) =>
        this.logger.warn(`Desvío de ${p.userId}: ${error instanceof Error ? error.message : String(error)}`),
      );
    });
  }

  /** Antes de salir: la ruta desde donde está la persona (o la oficina), con pasos, minutos y pasaje. No guarda nada. */
  async ruta(viewer: TrayectoViewer, companyId: number | null, activityId: number, q: RutaTrayectoQuery): Promise<RutaTrayectoDto> {
    const tipo = esTipoTrayecto(q?.tipo) ? q.tipo : 'IDA';
    const a = await this.actividad(companyId, activityId);
    const ve = this.participa(a, viewer.id) || a.creadoPorId === viewer.id;
    if (!ve) throw new ForbiddenException('No participas en esta actividad');
    const destino = this.destinoDe(a.destino);
    if (!destino) throw new BadRequestException('Esta actividad no tiene un lugar a dónde ir: ponle la dirección del sitio para ver la ruta.');
    const modo = modoDe(q?.modo, modoDe(a.trasladoModo));
    const r = await this.planDe(a, tipo, modo, puntoDe(q?.lat, q?.lng), new Date());
    if (!r) throw new BadRequestException('No se pudo calcular la ruta. Intenta de nuevo en un momento.');
    return {
      tipo,
      modo,
      minutos: r.plan.minutos,
      km: r.plan.km,
      fuente: r.plan.fuente,
      aproximada: r.plan.fuente !== 'google',
      pasos: r.plan.pasos,
      polilinea: r.plan.polilinea,
      pasaje: r.pasaje,
      caminataMin: resumenDeRuta(r.plan.pasos).caminataMin,
      destino,
    };
  }

  /** Los tramos de la actividad: los propios y, para quien la lleva (responsable o creador), los de todos. */
  async lista(viewer: TrayectoViewer, companyId: number | null, activityId: number): Promise<TrayectoDto[]> {
    const a = await this.actividad(companyId, activityId);
    const ve = this.participa(a, viewer.id) || a.responsableId === viewer.id || a.creadoPorId === viewer.id;
    if (!ve) throw new ForbiddenException('No participas en esta actividad');
    const todos = a.responsableId === viewer.id || a.creadoPorId === viewer.id;
    const filas = await this.prisma.activityTrayecto.findMany({
      where: { activityId, companyId: a.companyId, ...(todos ? {} : { userId: viewer.id }) },
      orderBy: { startedAt: 'asc' },
    });
    const ahora = new Date();
    return filas.map((f) => trayectoDto(f, ahora));
  }

  /** «Iniciar trayecto» (IDA) o «Regreso a la oficina» (REGRESO). */
  async iniciar(viewer: TrayectoViewer, companyId: number | null, activityId: number, body: IniciarTrayectoBody): Promise<TrayectoDto> {
    const tipo = body?.tipo;
    if (!esTipoTrayecto(tipo)) throw new BadRequestException('Indica si es la ida o el regreso.');
    const a = await this.actividad(companyId, activityId);
    if (!this.participa(a, viewer.id)) throw new ForbiddenException('Solo quien la hace registra su trayecto.');
    if (tipo === 'IDA' && isClosedStatus(a.estatus)) throw new BadRequestException('La actividad ya está cerrada.');

    const previos = await this.prisma.activityTrayecto.findMany({
      where: { activityId, userId: viewer.id, companyId: a.companyId },
      select: { tipo: true, endedAt: true },
    });
    const error = validarInicio(tipo, previos);
    if (error) throw new BadRequestException(error);

    const ahora = new Date();
    // Nadie va a dos lugares a la vez: lo que tuviera abierto (de esta u otra actividad) se cierra.
    await this.cerrarAbiertos({ userId: viewer.id, companyId: a.companyId, at: ahora, motivo: 'NUEVO' });

    const modo = modoDe(body?.modo, modoDe(a.trasladoModo));
    const punto = puntoDe(body?.lat, body?.lng);
    // Si la ruta falla, el trayecto empieza igual: solo se queda sin estimado ni línea.
    const r = await this.planDe(a, tipo, modo, punto, ahora).catch((error) => {
      this.logger.warn(`Ruta del trayecto: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    });
    const conPasaje = modo === 'TRANSPORTE' && r != null;
    const fila = await this.prisma.activityTrayecto.create({
      data: {
        activityId,
        userId: viewer.id,
        companyId: a.companyId,
        tipo,
        modo,
        startedAt: ahora,
        startLat: punto?.lat ?? null,
        startLng: punto?.lng ?? null,
        estimadoMin: r?.plan.minutos ?? null,
        estimadoFuente: r?.plan.fuente ?? null,
        rutaPolilinea: r?.plan.polilinea ?? null,
        ...(r?.plan.pasos.length ? { rutaPasos: r.plan.pasos as unknown as Prisma.InputJsonValue } : {}),
        rutaKm: r?.plan.km ?? null,
        pasaje: conPasaje ? r.pasaje.monto : null,
        pasajeFuente: conPasaje ? r.pasaje.fuente : null,
        pasajeAbordajes: conPasaje ? r.pasaje.abordajes : null,
      },
    });
    return trayectoDto(fila, ahora);
  }

  /** «Llegué»: cierra el tramo abierto de esta actividad. */
  async terminar(viewer: TrayectoViewer, companyId: number | null, activityId: number, body: TerminarTrayectoBody): Promise<TrayectoDto> {
    const a = await this.actividad(companyId, activityId);
    const abierto = await this.prisma.activityTrayecto.findFirst({
      where: { activityId, userId: viewer.id, companyId: a.companyId, endedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    if (!abierto) throw new BadRequestException('No tienes un trayecto en curso en esta actividad.');
    const ahora = new Date();
    const punto = puntoDe(body?.lat, body?.lng);
    const fila = await this.prisma.activityTrayecto.update({
      where: { id: abierto.id },
      data: { endedAt: ahora, finMotivo: 'LLEGADA', endLat: punto?.lat ?? null, endLng: punto?.lng ?? null },
    });
    await this.pedirPasajes([fila]);
    return trayectoDto(fila, ahora);
  }

  /**
   * Una ubicación del teléfono contra la ruta del trayecto abierto. Dos seguidas fuera de la tolerancia
   * (`traslados.desvio_metros`) avisan a la persona; no se repite antes de diez minutos. null = nada que medir.
   */
  async revisarPunto(p: { userId: number; companyId: number | null; lat: unknown; lng: unknown; at: Date }): Promise<DesvioRevisado | null> {
    const punto = puntoDe(p.lat, p.lng);
    if (!punto) return null;
    const { desvioM } = await this.reglas(p.companyId);
    if (desvioM <= 0) return null;
    const abierto = await this.prisma.activityTrayecto.findFirst({
      where: { userId: p.userId, endedAt: null, rutaPolilinea: { not: null }, ...(p.companyId != null ? { companyId: p.companyId } : {}) },
      orderBy: { startedAt: 'desc' },
      select: { id: true, activityId: true, companyId: true, rutaPolilinea: true, desvioSeguidos: true, desvioAvisoAt: true, desvioMaxM: true, desvioRevisadoAt: true },
    });
    if (!abierto) return null;
    const metros = metrosARuta(punto, decodificarPolilinea(abierto.rutaPolilinea));
    if (metros == null) return null;
    // El ping de jornada y el de la app pueden llegar juntos: la misma ubicación no cuenta dos veces.
    const previa = abierto.desvioRevisadoAt?.getTime();
    if (previa != null && Math.abs(p.at.getTime() - previa) < MISMO_INSTANTE_MS) {
      return { trayectoId: abierto.id, activityId: abierto.activityId, metros, fuera: metros > desvioM, avisado: false };
    }
    const r = evaluarDesvio({ metros, umbralM: desvioM, seguidos: abierto.desvioSeguidos ?? 0, ultimoAviso: abierto.desvioAvisoAt ?? null, ahora: p.at });
    await this.prisma.activityTrayecto.update({
      where: { id: abierto.id },
      data: {
        desvioSeguidos: r.seguidos,
        desvioRevisadoAt: p.at,
        ...(r.fuera ? { desvioMaxM: Math.max(abierto.desvioMaxM ?? 0, metros) } : {}),
        ...(r.avisar ? { desvioAvisos: { increment: 1 }, desvioAvisoAt: p.at } : {}),
      },
    });
    if (r.avisar) {
      const lejos = metros >= 1000 ? `${(metros / 1000).toFixed(1)} km` : `${metros} m`;
      await this.notifications
        ?.createNotification({
          userId: p.userId,
          type: 'SLA_ALERT',
          category: 'activities',
          title: 'Te saliste de la ruta',
          message: `Vas a ${lejos} del camino a tu destino. Abre el trayecto para ver por dónde seguir.`,
          icon: 'atraso',
          relatedEntityId: abierto.activityId,
          entityType: 'TrayectoDesvio',
          relatedUrl: `/erp/actividades/${abierto.activityId}`,
          priority: 'high',
          channel: 'ops',
          // El espacio entre avisos ya lo cuida `evaluarDesvio`.
          dedupeSeconds: 0,
          companyId: abierto.companyId,
        })
        .catch((error) => this.logger.warn(`Aviso de desvío: ${error instanceof Error ? error.message : String(error)}`));
    }
    return { trayectoId: abierto.id, activityId: abierto.activityId, metros, fuera: r.fuera, avisado: r.avisar };
  }

  /** Cierra lo abierto de una persona (toda, o solo una actividad o un tipo). Devuelve cuántos. */
  async cerrarAbiertos(p: {
    userId: number;
    /** null: sin empresa en el request (el middleware de aislamiento la pone igual). */
    companyId: number | null;
    at: Date;
    motivo: FinTrayecto;
    activityId?: number;
    tipo?: TipoTrayecto;
  }): Promise<number> {
    try {
      const where = {
        userId: p.userId,
        ...(p.companyId != null ? { companyId: p.companyId } : {}),
        endedAt: null,
        ...(p.activityId != null ? { activityId: p.activityId } : {}),
        ...(p.tipo ? { tipo: p.tipo } : {}),
      };
      // Los que van en transporte se leen antes de cerrarlos: su pasaje puede ir a viáticos.
      const conPasaje =
        p.motivo === 'NUEVO'
          ? []
          : await this.prisma.activityTrayecto
              .findMany({
                where: { ...where, modo: 'TRANSPORTE', pasaje: { gt: 0 }, viaticoId: null },
                select: { id: true, userId: true, companyId: true, activityId: true, tipo: true, modo: true, pasaje: true, pasajeFuente: true, pasajeAbordajes: true, viaticoId: true },
              })
              .catch(() => []);
      const r = await this.prisma.activityTrayecto.updateMany({ where, data: { endedAt: p.at, finMotivo: p.motivo } });
      await this.pedirPasajes((conPasaje ?? []).map((f) => ({ ...f, finMotivo: p.motivo })));
      return r.count;
    } catch (error) {
      this.logger.warn(`Cerrar trayectos de ${p.userId}: ${error instanceof Error ? error.message : String(error)}`);
      return 0;
    }
  }

  private async actividad(companyId: number | null, activityId: number) {
    const a = await this.prisma.activity.findFirst({
      where: { id: activityId, deletedAt: null, ...(companyId != null ? { companyId } : {}) },
      select: {
        id: true,
        companyId: true,
        estatus: true,
        responsableId: true,
        creadoPorId: true,
        destino: true,
        trasladoModo: true,
        assignees: { where: { retiradoAt: null }, select: { userId: true } },
      },
    });
    if (!a) throw new NotFoundException('Actividad no encontrada');
    return a;
  }

  private participa(a: { responsableId: number; assignees: Array<{ userId: number }> }, userId: number): boolean {
    return a.responsableId === userId || a.assignees.some((m) => m.userId === userId);
  }

  private destinoDe(destino: unknown): { lat: number; lng: number; nombre: string | null } | null {
    const d = destino && typeof destino === 'object' ? (destino as { lat?: unknown; lng?: unknown; nombre?: unknown; direccion?: unknown }) : null;
    const punto = d ? puntoDe(d.lat, d.lng) : null;
    if (!punto) return null;
    const nombre = String(d?.nombre ?? d?.direccion ?? '').trim();
    return { ...punto, nombre: nombre || null };
  }

  /** Tarifa del camión, si el pasaje va a viáticos y a cuántos metros se avisa el desvío (Parámetros › Traslados). */
  private async reglas(companyId: number | null): Promise<{ tarifa: number; aViaticos: boolean; desvioM: number }> {
    if (!this.parametros) return FABRICA;
    try {
      const [tarifa, aViaticos, desvioM] = await Promise.all([
        this.parametros.numero('traslados.pasaje_tarifa', companyId),
        this.parametros.numero('traslados.pasaje_a_viaticos', companyId),
        this.parametros.numero('traslados.desvio_metros', companyId),
      ]);
      return { tarifa, aViaticos: aViaticos === 1, desvioM };
    } catch {
      return FABRICA;
    }
  }

  /**
   * La ruta del tramo. La ida sale de donde está la persona (o de la oficina, si el teléfono no dio ubicación)
   * y llega al sitio; el regreso sale de donde está (o del sitio) y llega a la oficina. null sin destino.
   */
  private async planDe(
    a: { companyId: number; destino: unknown },
    tipo: TipoTrayecto,
    modo: ModoTrayecto,
    desde: { lat: number; lng: number } | null,
    salida: Date,
  ): Promise<{ plan: PlanDeRuta; pasaje: Pasaje } | null> {
    const sitio = this.destinoDe(a.destino);
    if (!sitio) return null;
    const o = sitioOficina();
    const oficina = { lat: o.latitude, lng: o.longitude };
    const lugar = { lat: sitio.lat, lng: sitio.lng };
    const origen = desde ?? (tipo === 'IDA' ? oficina : lugar);
    const fin = tipo === 'IDA' ? lugar : oficina;
    const plan = await this.planear(origen, fin, modo, { googleKey: process.env.GOOGLE_MAPS_API_KEY, osrmUrl: process.env.OSRM_URL, salida });
    const { tarifa } = await this.reglas(a.companyId);
    return { plan, pasaje: pasajeDe({ modo, abordajes: plan.abordajes, tarifaGoogle: plan.tarifaGoogle, tarifa }) };
  }

  /** Publica el pasaje de cada tramo que sí lo genera; Viáticos lo vuelve solicitud (`ViaticosService`). */
  private async pedirPasajes(
    filas: Array<{ id: number; userId: number; companyId: number; activityId: number; tipo: string; modo: string; finMotivo: string | null; pasaje: unknown; pasajeFuente?: string | null; pasajeAbordajes?: number | null; viaticoId?: number | null }>,
  ): Promise<void> {
    const candidatos = filas.filter((f) => generaPasaje(f));
    if (!candidatos.length || !this.domainEvents) return;
    for (const f of candidatos) {
      const { aViaticos } = await this.reglas(f.companyId);
      if (!aViaticos) continue;
      this.domainEvents.publish<PasajeDeTraslado>(DOMAIN_EVENTS.TRASLADO_PASAJE, {
        trayectoId: f.id,
        userId: f.userId,
        companyId: f.companyId,
        activityId: f.activityId,
        tipo: f.tipo === 'REGRESO' ? 'REGRESO' : 'IDA',
        monto: Number(f.pasaje),
        fuente: f.pasajeFuente ?? 'tarifa',
        abordajes: f.pasajeAbordajes ?? 0,
      });
    }
  }
}
