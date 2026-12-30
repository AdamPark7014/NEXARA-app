/**
 * Llamadas y videollamadas dentro de la plataforma (Adam, 16-12-2026): entre el personal, de los clientes del
 * portal (contesta la IA y la pasa al área) y de las reuniones programadas (a la hora les suena a todos; los de
 * fuera entran con un link y esperan a que alguien los deje pasar).
 *
 * Cada llamada contestada abre una reunión (`OperationalMeeting`, EXTRAORDINARIA): así la grabación, la minuta
 * con IA y quién la ve (los que estuvieron, sus jefes y dirección) son los de Reuniones, sin copiar nada.
 *
 * El audio y el video van por nuestro propio servidor de video (LiveKit). Aquí solo se decide quién entra: el
 * pase dura 10 minutos y solo se entrega a quien está DENTRO.
 */
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { PushDispatchService } from '../devices/push-dispatch.service.js';
import { ClaudeService } from '../ai/claude/claude.service.js';
import { TranscriptorService } from '../ai/voz/transcriptor.service.js';
import { GrabacionService } from '../meetings/grabacion.service.js';
import { estadoMinuta } from '../meetings/tablero.js';
import { esDireccion, type Alcanzador } from '../me/equipo-alcance.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { workDateColumn, workDateKey, WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { ESTADOS_ABIERTOS } from '../servicios/servicios-reglas.js';
import type { SesionPortal } from '../servicios/servicios-portal.service.js';
import {
  CARRILES,
  CLAVE_CONFIG,
  CONFIG_POR_OMISION,
  ETIQUETA_CARRIL,
  configDesde,
  resolverNombres,
  tandasDisponibles,
  type Carril,
  type ConfigLlamadas,
} from './rutas.js';
import {
  MAX_TURNOS_IA,
  PREGUNTA_BOTONES,
  SALUDO_RECEPCION,
  decidirPorReglas,
  decisionDesdeIa,
  decisionPorBoton,
  peticionRecepcion,
  type ContextoCliente,
  type DecisionRecepcion,
  type SalidaRecepcion,
  type TurnoRecepcion,
} from './recepcion.js';
import { codigoInvitados, configVideo, firmarPase, nombreSala, type ConfigVideo } from './sala-token.js';
import { ESPERA_ULTIMA_PARTE_MS, aceptaParteDeAudio } from './audio-minuta.js';

export type Actor = Alcanzador & { nombre?: string | null };

/** Una llamada interna que nadie contesta deja de sonar a los 45 s. */
const TIMBRE_INTERNA_S = 45;
/** Las reuniones suenan 60 s; quien no contestó puede entrar después desde la reunión. */
const TIMBRE_REUNION_S = 60;
/** A quien rechazó la reunión no se le vuelve a timbrar enseguida. */
const DESCANSO_TIMBRE_MS = 45_000;
const MAX_PARTICIPANTES = 12;
const MAX_INVITADOS = 20;
const ACTIVAS = ['RECEPCION', 'SONANDO', 'EN_CURSO'];
/**
 * Solo personal de NEXARA: una cuenta con papel de cliente no se llama ni se suma desde el equipo (Adam, 18-12-2026:
 * al cliente se le invita con su cuenta principal, aparte). `roleKey` puede venir vacío en cuentas viejas.
 */
const SOLO_PERSONAL = { OR: [{ roleKey: null }, { roleKey: { not: ROLES.CLIENTE } }] };
const NO_A_CLIENTES = 'A un cliente se le invita con «Invitar cliente», no como alguien del equipo.';

type Llamada = Awaited<ReturnType<PrismaService['llamada']['findFirstOrThrow']>>;
type Participante = Awaited<ReturnType<PrismaService['llamadaParticipante']['findFirstOrThrow']>>;

function horaMx(d: Date): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: WORKDAY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}

function aleatorio(): string {
  return randomBytes(12).toString('base64url');
}

function turnosDe(v: unknown): TurnoRecepcion[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((t) => t && typeof t === 'object' && typeof (t as TurnoRecepcion).texto === 'string')
    .map((t) => ({ rol: (t as TurnoRecepcion).rol === 'asistente' ? 'asistente' : 'cliente', texto: (t as TurnoRecepcion).texto }));
}

@Injectable()
export class LlamadasService implements OnModuleDestroy {
  private readonly logger = new Logger('Llamadas');
  /** Timbres en memoria (el barrido de cada minuto cubre los que se pierdan al reiniciar). */
  private readonly timbres = new Map<number, NodeJS.Timeout>();
  private readonly apagados = new Set<NodeJS.Timeout>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly push: PushDispatchService,
    private readonly claude: ClaudeService,
    private readonly transcriptor: TranscriptorService,
    private readonly grabacion: GrabacionService,
  ) {}

  onModuleDestroy() {
    for (const t of this.timbres.values()) clearTimeout(t);
    this.timbres.clear();
    for (const t of this.apagados) clearTimeout(t);
    this.apagados.clear();
  }

  // ── Configuración ────────────────────────────────────────────────────

  async config(companyId: number): Promise<ConfigLlamadas> {
    const fila = await this.prisma.systemSetting.findFirst({ where: { key: CLAVE_CONFIG, companyId } });
    if (fila?.value) {
      try {
        return configDesde(JSON.parse(fila.value));
      } catch {
        this.logger.warn('llamadas.config no es JSON: se usa la de fábrica');
      }
    }
    // Primera vez: los nombres que dictó Adam se buscan entre las personas activas.
    const personas = await this.prisma.user.findMany({
      where: { companyMemberships: { some: { companyId } }, isActive: true },
      select: { id: true, nombre: true },
    });
    return resolverNombres(CONFIG_POR_OMISION, personas.map((p) => ({ id: p.id, nombre: p.nombre ?? '' })));
  }

  async verConfig(actor: Actor, companyId: number) {
    const config = await this.config(companyId);
    const ids = [...new Set(CARRILES.flatMap((c) => config.carriles[c].flatMap((t) => t.userIds)))];
    const personas = await this.prisma.user.findMany({
      where: { id: { in: ids }, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, puesto: true, avatarUrl: true, isActive: true },
    });
    const puedeEditar = esDireccion(actor);
    return {
      config,
      personas,
      // A quién se puede poner en un área: el personal activo, también quien lo está cambiando, y nunca un cliente.
      equipo: puedeEditar
        ? await this.prisma.user.findMany({
            where: { companyMemberships: { some: { companyId } }, isActive: true, ...SOLO_PERSONAL },
            select: { id: true, nombre: true, puesto: true },
            orderBy: { nombre: 'asc' },
            take: 300,
          })
        : [],
      etiquetas: ETIQUETA_CARRIL,
      video: configVideo() != null,
      puedeEditar,
    };
  }

  async guardarConfig(actor: Actor, companyId: number, cuerpo: unknown) {
    if (!esDireccion(actor)) throw new ForbiddenException('Solo dirección cambia las llamadas.');
    const config = configDesde(cuerpo);
    const ids = [...new Set(CARRILES.flatMap((c) => config.carriles[c].flatMap((t) => t.userIds)))];
    const validos = await this.prisma.user.count({ where: { id: { in: ids }, companyMemberships: { some: { companyId } }, isActive: true, ...SOLO_PERSONAL } });
    if (validos !== ids.length) throw new BadRequestException('Alguien de las áreas de llamadas ya no está activo en el equipo.');
    const value = JSON.stringify(config);
    const existente = await this.prisma.systemSetting.findFirst({ where: { key: CLAVE_CONFIG, companyId } });
    if (existente) await this.prisma.systemSetting.update({ where: { id: existente.id }, data: { value } });
    else await this.prisma.systemSetting.create({ data: { key: CLAVE_CONFIG, value, category: 'llamadas', companyId } });
    return this.verConfig(actor, companyId);
  }

  async estado(actor: Actor, companyId: number) {
    const config = await this.config(companyId);
    return {
      activo: config.activo,
      video: configVideo() != null,
      minuta: config.minuta,
      puedeConfigurar: esDireccion(actor),
    };
  }

  /**
   * El equipo para «Agregar» y «Pasar»: cada persona activa con su puesto, el área de llamadas en la que está
   * (Soporte, Clientes y cotizaciones, Dirección) y si ahora mismo está en otra llamada. Así la lista se agrupa por
   * área y se ve quién está libre, como en la maqueta.
   */
  async colegas(actor: Actor, companyId: number) {
    const [config, personas, ocupados] = await Promise.all([
      this.config(companyId),
      this.prisma.user.findMany({
        where: { companyMemberships: { some: { companyId } }, isActive: true, id: { not: actor.id }, ...SOLO_PERSONAL },
        select: { id: true, nombre: true, puesto: true, avatarUrl: true },
        orderBy: { nombre: 'asc' },
        take: 300,
      }),
      this.ocupados(companyId),
    ]);
    const area = new Map<number, Carril>();
    for (const c of CARRILES) for (const t of config.carriles[c]) for (const id of t.userIds) if (!area.has(id)) area.set(id, c);
    return personas.map((p) => ({
      id: p.id,
      nombre: p.nombre ?? '',
      puesto: p.puesto ?? null,
      avatarUrl: p.avatarUrl ?? null,
      area: area.get(p.id) ?? null,
      areaNombre: area.has(p.id) ? ETIQUETA_CARRIL[area.get(p.id)!] : null,
      enLlamada: ocupados.has(p.id),
    }));
  }

  /** Clientes de servicio y si son cuenta clave (los que pueden pedir a la gerencia). Solo dirección los marca. */
  async cuentasClave(actor: Actor, companyId: number) {
    const clientes = await this.prisma.servicioCliente.findMany({
      where: { companyId, archivadoEn: null },
      orderBy: { nombre: 'asc' },
      take: 500,
      select: { id: true, nombre: true, cuentaClave: true },
    });
    return { clientes, puedeEditar: esDireccion(actor) };
  }

  async marcarCuentaClave(actor: Actor, companyId: number, clienteId: number, clave: unknown) {
    if (!esDireccion(actor)) throw new ForbiddenException('Solo dirección marca las cuentas clave.');
    if (typeof clave !== 'boolean') throw new BadRequestException('Indica si es cuenta clave.');
    const r = await this.prisma.servicioCliente.updateMany({ where: { id: clienteId, companyId, archivadoEn: null }, data: { cuentaClave: clave } });
    if (!r.count) throw new NotFoundException('Cliente no encontrado.');
    return { id: clienteId, cuentaClave: clave };
  }

  private async exigirActivo(companyId: number): Promise<ConfigLlamadas> {
    const config = await this.config(companyId);
    if (!config.activo) throw new ForbiddenException('Las llamadas no están activadas.');
    return config;
  }

  private video(): ConfigVideo {
    const cfg = configVideo();
    if (!cfg) throw new ServiceUnavailableException('El servidor de video aún no está instalado.');
    return cfg;
  }

  // ── Personal ─────────────────────────────────────────────────────────

  async llamar(actor: Actor, companyId: number, cuerpo: { userIds?: unknown; video?: unknown }) {
    await this.exigirActivo(companyId);
    this.video();
    const ids = [...new Set((Array.isArray(cuerpo.userIds) ? cuerpo.userIds : []).map(Number))]
      .filter((n) => Number.isInteger(n) && n > 0 && n !== actor.id)
      .slice(0, MAX_PARTICIPANTES - 1);
    if (!ids.length) throw new BadRequestException('Elige a quién llamar.');
    const personas = await this.prisma.user.findMany({
      where: { id: { in: ids }, companyMemberships: { some: { companyId } }, isActive: true },
      select: { id: true, roleKey: true },
    });
    if (personas.length !== ids.length) throw new BadRequestException('Alguien ya no está activo.');
    if (personas.some((p) => p.roleKey === ROLES.CLIENTE)) throw new BadRequestException(NO_A_CLIENTES);

    const llamada = await this.prisma.llamada.create({
      data: {
        companyId,
        sala: nombreSala(aleatorio),
        origen: 'INTERNA',
        estado: 'SONANDO',
        video: cuerpo.video === true,
        iniciadaPorId: actor.id,
        sonandoDesde: new Date(),
        participantes: {
          create: [
            { userId: actor.id, rol: 'ANFITRION', estado: 'DENTRO', entroAt: new Date() },
            ...ids.map((userId) => ({ userId, rol: 'PERSONAL', estado: 'SONANDO', invitadoPorId: actor.id })),
          ],
        },
      },
    });
    await this.sonar(llamada, ids, { de: actor.nombre ?? 'Alguien del equipo', nota: null });
    this.programarTimbre(llamada.id, 0, TIMBRE_INTERNA_S);
    return this.vista(llamada.id, actor.id, true);
  }

  async contestar(actor: Actor, id: number) {
    const { llamada, yo } = await this.miParticipacion(actor, id);
    if (yo.estado !== 'SONANDO') throw new BadRequestException('Esta llamada ya no te está sonando.');
    if (!ACTIVAS.includes(llamada.estado) || llamada.estado === 'RECEPCION') {
      throw new BadRequestException('La llamada ya terminó.');
    }
    const ahora = new Date();
    await this.prisma.llamadaParticipante.update({ where: { id: yo.id }, data: { estado: 'DENTRO', entroAt: ahora } });
    if (llamada.estado === 'SONANDO') {
      await this.prisma.llamada.update({ where: { id }, data: { estado: 'EN_CURSO', contestadaAt: ahora } });
      this.quitarTimbre(id);
      // A los demás les sigue sonando un rato (es su reunión), pero no para siempre.
      this.apagarTimbreEn(id, TIMBRE_REUNION_S);
    }
    // De un cliente contesta uno: a los demás de la tanda se les deja de sonar.
    if (llamada.origen === 'CLIENTE') {
      const otros = await this.prisma.llamadaParticipante.findMany({
        where: { llamadaId: id, estado: 'SONANDO', id: { not: yo.id }, rol: 'PERSONAL', invitadoPorId: null },
      });
      if (otros.length) {
        await this.prisma.llamadaParticipante.updateMany({
          where: { id: { in: otros.map((o) => o.id) } },
          data: { estado: 'NO_CONTESTO' },
        });
        this.cancelar(id, otros.map((o) => o.userId!).filter(Boolean), 'contestada');
      }
    }
    // «Pasar directo»: quien la pasó sale solo.
    if (yo.pasaDeId) {
      const quien = await this.prisma.llamadaParticipante.findFirst({
        where: { llamadaId: id, userId: yo.pasaDeId, estado: 'DENTRO' },
      });
      if (quien) {
        await this.prisma.llamadaParticipante.update({ where: { id: quien.id }, data: { estado: 'SALIO', salioAt: ahora } });
        this.realtime.emitToUser(yo.pasaDeId, 'llamada:salir', { id, motivo: 'pasada' });
      }
    }
    await this.asegurarReunion(id, actor.id);
    this.avisarSala(id, 'llamada:cambio');
    return this.vista(id, actor.id, true);
  }

  async rechazar(actor: Actor, id: number) {
    const { llamada, yo } = await this.miParticipacion(actor, id);
    if (yo.estado !== 'SONANDO') return this.vista(id, actor.id, false);
    await this.prisma.llamadaParticipante.update({ where: { id: yo.id }, data: { estado: 'RECHAZO' } });
    this.cancelar(id, [actor.id], 'rechazada');
    const siguenSonando = await this.prisma.llamadaParticipante.count({ where: { llamadaId: id, estado: 'SONANDO' } });
    if (llamada.estado === 'SONANDO' && siguenSonando === 0) {
      if (llamada.origen === 'CLIENTE') await this.siguienteTanda(id, llamada.tanda);
      else await this.terminar(id, 'PERDIDA');
    }
    this.avisarSala(id, 'llamada:cambio');
    return this.vista(id, actor.id, false);
  }

  async colgar(actor: Actor, id: number) {
    const { yo } = await this.miParticipacion(actor, id);
    if (yo.estado === 'DENTRO' || yo.estado === 'SONANDO') {
      await this.prisma.llamadaParticipante.update({
        where: { id: yo.id },
        data: { estado: yo.estado === 'DENTRO' ? 'SALIO' : 'RECHAZO', salioAt: new Date() },
      });
    }
    await this.cerrarSiVacia(id);
    this.avisarSala(id, 'llamada:cambio');
    return this.vista(id, actor.id, false);
  }

  /** Sumar a alguien («Agregar persona») o pasarle la llamada. */
  async sumar(
    actor: Actor,
    companyId: number,
    id: number,
    cuerpo: { userId?: unknown; modo?: unknown; nota?: unknown },
  ) {
    const { llamada, yo } = await this.miParticipacion(actor, id);
    if (yo.estado !== 'DENTRO') throw new ForbiddenException('Solo quien está en la llamada suma a alguien.');
    if (llamada.estado !== 'EN_CURSO' && llamada.estado !== 'SONANDO') throw new BadRequestException('La llamada ya terminó.');
    const userId = Number(cuerpo.userId);
    const persona = await this.prisma.user.findFirst({
      where: { id: userId, companyMemberships: { some: { companyId } }, isActive: true },
      select: { id: true, roleKey: true },
    });
    if (!persona || userId === actor.id) throw new BadRequestException('Elige a otra persona del equipo.');
    if (persona.roleKey === ROLES.CLIENTE) throw new BadRequestException(NO_A_CLIENTES);
    const total = await this.prisma.llamadaParticipante.count({
      where: { llamadaId: id, estado: { in: ['DENTRO', 'SONANDO'] } },
    });
    if (total >= MAX_PARTICIPANTES) throw new BadRequestException(`Caben ${MAX_PARTICIPANTES} personas por llamada.`);
    const ya = await this.prisma.llamadaParticipante.findFirst({
      where: { llamadaId: id, userId, estado: { in: ['DENTRO', 'SONANDO'] } },
    });
    if (ya) throw new BadRequestException('Esa persona ya está en la llamada.');

    const directo = cuerpo.modo === 'directo';
    const extra = typeof cuerpo.nota === 'string' ? cuerpo.nota.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
    const quien = actor.nombre ?? 'Alguien del equipo';
    const base = llamada.motivo ? `${llamada.motivo}` : '';
    const nota = cuerpo.modo
      ? `Te la pasa ${quien}${extra || base ? `: ${extra || base}` : ''}`.slice(0, 300)
      : `${quien} te suma a la llamada${extra ? `: ${extra}` : ''}`.slice(0, 300);
    await this.prisma.llamadaParticipante.create({
      data: {
        llamadaId: id,
        userId,
        rol: 'PERSONAL',
        estado: 'SONANDO',
        invitadoPorId: actor.id,
        pasaDeId: directo ? actor.id : null,
        nota,
      },
    });
    await this.sonar(llamada, [userId], { de: quien, nota });
    this.apagarTimbreEn(id, TIMBRE_REUNION_S);
    this.avisarSala(id, 'llamada:cambio');
    return this.vista(id, actor.id, false);
  }

  async pase(actor: Actor, id: number) {
    const { llamada, yo } = await this.miParticipacion(actor, id);
    if (yo.estado !== 'DENTRO') throw new ForbiddenException('Contesta primero.');
    if (!ACTIVAS.includes(llamada.estado)) throw new BadRequestException('La llamada ya terminó.');
    const cfg = this.video();
    const u = await this.prisma.user.findUnique({ where: { id: actor.id }, select: { nombre: true, puesto: true, avatarUrl: true } });
    return {
      url: cfg.url,
      token: firmarPase(cfg, {
        sala: llamada.sala,
        identidad: `u:${actor.id}`,
        nombre: u?.nombre ?? 'Equipo NEXARA',
        metadatos: { rol: yo.rol, puesto: u?.puesto ?? null, foto: u?.avatarUrl ?? null },
      }),
    };
  }

  async activas(actor: Actor, companyId: number) {
    const filas = await this.prisma.llamadaParticipante.findMany({
      where: {
        userId: actor.id,
        estado: { in: ['SONANDO', 'DENTRO'] },
        llamada: { companyId, estado: { in: ['SONANDO', 'EN_CURSO'] } },
      },
      select: { llamadaId: true },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    return Promise.all(filas.map((f) => this.vista(f.llamadaId, actor.id, false)));
  }

  async historial(actor: Actor, companyId: number, antesDe?: number) {
    const todas = esDireccion(actor);
    const filas = await this.prisma.llamada.findMany({
      where: {
        companyId,
        ...(antesDe ? { id: { lt: antesDe } } : {}),
        ...(todas ? {} : { participantes: { some: { userId: actor.id } } }),
      },
      orderBy: { id: 'desc' },
      take: 30,
      include: {
        participantes: { select: { userId: true, nombre: true, rol: true, estado: true } },
        meeting: { select: { titulo: true, notas: true, grabacion: { select: { id: true, estado: true, acuerdosConfirmadosAt: true, repartirAt: true, iniciadaAt: true } } } },
      },
    });
    const ids = [...new Set(filas.flatMap((f) => f.participantes.map((p) => p.userId)).filter((x): x is number => x != null))];
    const gente = new Map(
      (await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true, avatarUrl: true } })).map((u) => [u.id, u]),
    );
    const clientes = await this.nombresCliente(filas);
    return filas.map((f) => ({
      id: f.id,
      origen: f.origen,
      carril: f.carril,
      estado: f.estado,
      video: f.video,
      motivo: f.motivo,
      ticketFolio: f.ticketFolio,
      cliente: f.servicioClienteId ? clientes.get(f.servicioClienteId) ?? null : null,
      meetingId: f.meetingId,
      reunion: f.origen === 'REUNION' ? f.meeting?.titulo ?? null : null,
      // En qué va la minuta de esta llamada (todas llevan). Sin partes de audio no se sabe si se cortó: dice «escribiendo».
      minuta: f.meeting ? estadoMinuta(f.meeting, null) : null,
      yo: f.participantes.some((p) => p.userId === actor.id),
      inicio: f.createdAt,
      contestadaAt: f.contestadaAt,
      terminadaAt: f.terminadaAt,
      duracionSeg: f.contestadaAt && f.terminadaAt ? Math.round((+f.terminadaAt - +f.contestadaAt) / 1000) : null,
      personas: f.participantes.map((p) => ({
        userId: p.userId,
        foto: p.userId ? gente.get(p.userId)?.avatarUrl ?? null : null,
        nombre: p.userId ? gente.get(p.userId)?.nombre ?? '—' : p.nombre ?? 'Invitado',
        rol: p.rol,
        estado: p.estado,
      })),
    }));
  }

  /**
   * Sala de espera: deja pasar (o no) a un invitado del link quien está dentro, o quien conduce y dirección desde la
   * pantalla de Reuniones, si ya hay alguien del equipo dentro que lo reciba.
   */
  async admitir(actor: Actor, id: number, participanteId: number, pasa: boolean) {
    if (!(await this.atiendeLaSala(actor, id))) throw new ForbiddenException('Solo quien está en la reunión deja pasar.');
    const p = await this.prisma.llamadaParticipante.findFirst({
      where: { id: participanteId, llamadaId: id, rol: 'INVITADO', estado: 'ESPERANDO' },
    });
    if (!p) throw new NotFoundException('Ese invitado ya no está esperando.');
    await this.prisma.llamadaParticipante.update({
      where: { id: p.id },
      data: pasa ? { estado: 'DENTRO', entroAt: new Date(), invitadoPorId: actor.id } : { estado: 'RECHAZO' },
    });
    if (pasa) await this.anotarInvitado(id, p.nombre ?? 'Invitado', p.empresa);
    this.avisarSala(id, 'llamada:cambio');
    return this.vista(id, actor.id, false);
  }

  /** ¿Puede timbrar o dejar pasar? Quien está dentro; quien conduce y dirección, si hay equipo dentro. */
  private async atiendeLaSala(actor: Actor, llamadaId: number): Promise<boolean> {
    const l = await this.prisma.llamada.findUnique({
      where: { id: llamadaId },
      select: {
        estado: true,
        origen: true,
        iniciadaPorId: true,
        meeting: { select: { facilitadorId: true } },
        participantes: { where: { estado: 'DENTRO', userId: { not: null } }, select: { userId: true } },
      },
    });
    if (!l || !ACTIVAS.includes(l.estado)) throw new NotFoundException('Esa reunión ya no está en curso.');
    if (l.participantes.some((p) => p.userId === actor.id)) return true;
    const conduce = l.origen === 'REUNION' && (l.meeting?.facilitadorId === actor.id || esDireccion(actor));
    return conduce && l.participantes.length > 0;
  }

  /** «Timbrarle otra vez» a un convocado que no ha entrado a la videollamada. */
  async timbrar(actor: Actor, companyId: number, meetingId: number, cuerpo: { userId?: unknown }) {
    await this.exigirActivo(companyId);
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { id: meetingId, companyId, videollamada: true },
      select: { titulo: true, facilitadorId: true, asistentes: { select: { userId: true } }, llamada: true },
    });
    if (!r?.llamada || !ACTIVAS.includes(r.llamada.estado)) throw new BadRequestException('Esta videollamada no está en curso.');
    if (!(await this.atiendeLaSala(actor, r.llamada.id))) throw new ForbiddenException('Solo quien está en la reunión, quien la conduce o dirección vuelve a timbrar.');
    const userId = Number(cuerpo?.userId);
    const convocado = r.facilitadorId === userId || r.asistentes.some((a) => a.userId === userId);
    const persona = convocado ? await this.prisma.user.findFirst({ where: { id: userId, isActive: true }, select: { id: true, nombre: true } }) : null;
    if (!persona || userId === actor.id) throw new BadRequestException('Esa persona no está convocada a la reunión.');
    const p = await this.prisma.llamadaParticipante.findFirst({ where: { llamadaId: r.llamada.id, userId }, orderBy: { id: 'desc' } });
    if (p?.estado === 'DENTRO') throw new BadRequestException(`${persona.nombre} ya está dentro.`);
    if (p?.estado === 'SONANDO') throw new BadRequestException(`A ${persona.nombre} le está sonando ahora.`);
    if (p?.estado === 'RECHAZO' && Date.now() - +p.updatedAt < DESCANSO_TIMBRE_MS) throw new BadRequestException(`${persona.nombre} acaba de decir que no. Espera un momento.`);
    if ((await this.ocupados(companyId)).has(userId)) throw new BadRequestException(`${persona.nombre} está en otra llamada.`);
    const datos = { estado: 'SONANDO', nota: r.titulo.slice(0, 300), invitadoPorId: actor.id, salioAt: null };
    if (p) await this.prisma.llamadaParticipante.update({ where: { id: p.id }, data: datos });
    else await this.prisma.llamadaParticipante.create({ data: { ...datos, llamadaId: r.llamada.id, userId, rol: 'PERSONAL' } });
    await this.sonar(r.llamada, [userId], { de: actor.nombre ?? 'Reunión', nota: r.titulo, titulo: `Te esperan: ${r.titulo}` });
    this.apagarTimbreEn(r.llamada.id, TIMBRE_REUNION_S);
    this.avisarSala(r.llamada.id, 'llamada:cambio');
    return { ok: true };
  }

  /** Reunión con videollamada: activa el timbre a la hora y el link para los de fuera. */
  async videollamadaReunion(actor: Actor, companyId: number, meetingId: number, activa: boolean) {
    const config = await this.config(companyId);
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { id: meetingId, companyId },
      select: { id: true, facilitadorId: true, salaCodigo: true },
    });
    if (!r) throw new NotFoundException('Reunión no encontrada.');
    if (r.facilitadorId !== actor.id && !esDireccion(actor)) {
      throw new ForbiddenException('Solo quien conduce la reunión o dirección la vuelve videollamada.');
    }
    if (activa && !config.activo) throw new ForbiddenException('Las llamadas no están activadas.');
    let salaCodigo = r.salaCodigo;
    if (activa && !salaCodigo && config.invitadosPorLink) {
      for (let i = 0; i < 5 && !salaCodigo; i++) {
        const c = codigoInvitados(randomBytes(6));
        const choca = await this.prisma.operationalMeeting.findFirst({ where: { salaCodigo: c }, select: { id: true } });
        if (!choca) salaCodigo = c;
      }
    }
    const fila = await this.prisma.operationalMeeting.update({
      where: { id: meetingId },
      data: { videollamada: activa, ...(activa ? { salaCodigo } : {}) },
      select: { id: true, videollamada: true, salaCodigo: true },
    });
    return { ...fila, link: fila.videollamada && fila.salaCodigo ? `/sala/${fila.salaCodigo}` : null };
  }

  /** Entrar a la videollamada de una reunión que ya empezó (o empezarla antes de la hora). */
  async entrarReunion(actor: Actor, companyId: number, meetingId: number) {
    await this.exigirActivo(companyId);
    this.video();
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { id: meetingId, companyId, videollamada: true },
      select: { id: true, titulo: true, facilitadorId: true, asistentes: { select: { userId: true } }, llamada: true },
    });
    if (!r) throw new NotFoundException('Esta reunión no es videollamada.');
    const convocados = new Set([...(r.facilitadorId ? [r.facilitadorId] : []), ...r.asistentes.map((a) => a.userId)]);
    if (!convocados.has(actor.id) && !esDireccion(actor)) throw new ForbiddenException('No estás en esta reunión.');
    const llamada = r.llamada && ACTIVAS.includes(r.llamada.estado) ? r.llamada : await this.abrirReunion(r.id, companyId, actor.id);
    const yo = await this.prisma.llamadaParticipante.findFirst({ where: { llamadaId: llamada.id, userId: actor.id } });
    if (yo) {
      if (yo.estado !== 'DENTRO') {
        await this.prisma.llamadaParticipante.update({ where: { id: yo.id }, data: { estado: 'DENTRO', entroAt: new Date() } });
      }
    } else {
      await this.prisma.llamadaParticipante.create({
        data: { llamadaId: llamada.id, userId: actor.id, rol: 'PERSONAL', estado: 'DENTRO', entroAt: new Date() },
      });
    }
    if (llamada.estado !== 'EN_CURSO') {
      await this.prisma.llamada.update({ where: { id: llamada.id }, data: { estado: 'EN_CURSO', contestadaAt: new Date() } });
      this.quitarTimbre(llamada.id);
      this.apagarTimbreEn(llamada.id, TIMBRE_REUNION_S);
    }
    await this.marcarAsistio(r.id, actor.id);
    this.avisarSala(llamada.id, 'llamada:cambio');
    return this.vista(llamada.id, actor.id, true);
  }

  // ── Grabación para la minuta ─────────────────────────────────────────

  /**
   * Graba quien está dentro (el navegador o la app mezcla el audio de todos y sube partes de ~1 minuto). Va por aquí y no
   * por `/grabaciones-reuniones`, que es solo de quien conduce reuniones: Adam quiere minuta de TODA llamada.
   */
  async grabacionParte(
    actor: Actor,
    companyId: number,
    id: number,
    cuerpo: Record<string, unknown>,
    archivo: { buffer: Buffer; mimetype: string; size: number } | undefined,
  ) {
    const config = await this.config(companyId);
    if (!config.minuta) throw new ForbiddenException('La minuta de llamadas está apagada.');
    const { llamada, yo } = await this.miParticipacion(actor, id);
    if (!llamada.meetingId || !aceptaParteDeAudio(llamada, yo, Date.now())) {
      throw new BadRequestException('Solo se graba una llamada en curso.');
    }
    return this.grabacion.subirParte(llamada.meetingId, cuerpo as never, archivo as never, companyId);
  }

  /** Notas en vivo de la llamada (las mismas de Reuniones). */
  async grabacionEstado(actor: Actor, companyId: number, id: number, notasDesde: number) {
    const { llamada } = await this.miParticipacion(actor, id);
    if (!llamada.meetingId) return { existe: false };
    return this.grabacion.estado(llamada.meetingId, companyId, notasDesde, null);
  }

  /** Al colgar, la minuta se escribe sola si hubo grabación. */
  private async concluirGrabacion(llamada: Llamada) {
    if (!llamada.meetingId) return;
    try {
      const g = await this.prisma.meetingRecording.findUnique({ where: { meetingId: llamada.meetingId }, select: { estado: true } });
      if (!g || g.estado !== 'GRABANDO') return;
      await this.grabacion.concluir(llamada.meetingId, llamada.companyId);
    } catch (e) {
      this.logger.warn(`Minuta de la llamada ${llamada.id}: ${(e as Error).message}`);
    }
  }

  // ── Portal del cliente ───────────────────────────────────────────────

  /** Para el portal: si se muestra «Llamar a NEXARA». Nunca falla: apagado o sin acceso = false. */
  async estadoPortal(s: SesionPortal) {
    try {
      const config = await this.config(s.companyId);
      if (!config.activo) return { activas: false };
      const c = await this.prisma.servicioCliente.count({ where: { id: s.clienteId, companyId: s.companyId, archivadoEn: null, portalActivo: true } });
      return { activas: c > 0 };
    } catch {
      return { activas: false };
    }
  }

  async iniciarCliente(s: SesionPortal) {
    const config = await this.exigirActivo(s.companyId);
    const ctx = await this.contextoCliente(s);
    const abierta = await this.prisma.llamada.findFirst({
      where: {
        companyId: s.companyId,
        servicioClienteId: s.clienteId,
        servicioSucursalId: s.sucursalId,
        estado: { in: ACTIVAS },
      },
    });
    if (abierta) return this.vistaCliente(s, abierta.id);
    const saludo = config.iaRecepcion ? SALUDO_RECEPCION(ctx) : PREGUNTA_BOTONES;
    const llamada = await this.prisma.llamada.create({
      data: {
        companyId: s.companyId,
        sala: nombreSala(aleatorio),
        origen: 'CLIENTE',
        estado: 'RECEPCION',
        servicioClienteId: s.clienteId,
        servicioSucursalId: s.sucursalId,
        recepcion: [{ rol: 'asistente', texto: saludo }],
        participantes: {
          create: [{ rol: 'CLIENTE', estado: 'DENTRO', nombre: (ctx.sucursal ?? ctx.cliente).slice(0, 120), empresa: ctx.cliente.slice(0, 120), entroAt: new Date() }],
        },
      },
    });
    return { ...(await this.vistaCliente(s, llamada.id)), respuesta: saludo, botones: !config.iaRecepcion };
  }

  /** Lo que dijo el cliente (texto, o audio que se transcribe en nuestro servidor). */
  async turnoCliente(s: SesionPortal, id: number, cuerpo: { texto?: unknown }, audio?: { buffer: Buffer; mimetype: string; originalname: string }) {
    const config = await this.exigirActivo(s.companyId);
    const llamada = await this.llamadaDelCliente(s, id);
    if (llamada.estado !== 'RECEPCION') return this.vistaCliente(s, id);
    let texto = typeof cuerpo.texto === 'string' ? cuerpo.texto : '';
    if (!texto && audio?.buffer?.length) {
      texto = await this.transcriptor.dictar(audio.buffer, audio.originalname || 'turno.webm', audio.mimetype || 'audio/webm', 20_000);
    }
    texto = texto.replace(/\s+/g, ' ').trim().slice(0, 600);
    if (!texto) throw new BadRequestException('No le escuché: ¿me lo repite?');

    const turnos = [...turnosDe(llamada.recepcion), { rol: 'cliente' as const, texto }];
    const ctx = await this.contextoCliente(s);
    const dichos = turnos.filter((t) => t.rol === 'cliente').length;
    let decision: DecisionRecepcion | null = decidirPorReglas(texto, ctx);
    let usd = 0;
    let botones = false;
    if (!decision && config.iaRecepcion && dichos <= MAX_TURNOS_IA) {
      try {
        const { datos, uso } = await this.claude.json<SalidaRecepcion>({
          proceso: 'llamadas-recepcion',
          companyId: s.companyId,
          registro: { dicho: texto, origen: audio?.buffer?.length && typeof cuerpo.texto !== 'string' ? 'voz' : 'texto', entidad: 'Llamada', entidadId: id },
          ...peticionRecepcion(ctx, turnos),
        });
        usd = uso.usdAprox ?? 0;
        decision = decisionDesdeIa(datos, ctx, texto);
      } catch (e) {
        this.logger.warn(`Recepción sin IA (llamada ${id}): ${(e as Error).message}`);
      }
    }
    if (!decision || (!decision.carril && dichos >= MAX_TURNOS_IA)) {
      botones = true;
      decision = { carril: null, respuesta: PREGUNTA_BOTONES, motivo: texto.slice(0, 140), ticketFolio: null, fuente: 'botones' };
    }
    turnos.push({ rol: 'asistente', texto: decision.respuesta });
    await this.prisma.llamada.update({
      where: { id },
      data: {
        recepcion: turnos.slice(-20),
        motivo: decision.motivo.slice(0, 200),
        ticketFolio: decision.ticketFolio,
        usdIa: { increment: usd },
      },
    });
    if (decision.carril) await this.enrutar(id, decision.carril);
    return { ...(await this.vistaCliente(s, id)), respuesta: decision.respuesta, botones };
  }

  async carrilCliente(s: SesionPortal, id: number, carril: unknown) {
    await this.exigirActivo(s.companyId);
    if (!(CARRILES as readonly unknown[]).includes(carril)) throw new BadRequestException('Elige un área.');
    const llamada = await this.llamadaDelCliente(s, id);
    if (llamada.estado !== 'RECEPCION') return this.vistaCliente(s, id);
    const ctx = await this.contextoCliente(s);
    const ultimo = turnosDe(llamada.recepcion).filter((t) => t.rol === 'cliente').pop()?.texto ?? '';
    const decision = decisionPorBoton(carril as Carril, ctx, ultimo);
    await this.prisma.llamada.update({
      where: { id },
      data: {
        motivo: decision.motivo.slice(0, 200),
        recepcion: [...turnosDe(llamada.recepcion), { rol: 'asistente', texto: decision.respuesta }].slice(-20),
      },
    });
    await this.enrutar(id, decision.carril!);
    return { ...(await this.vistaCliente(s, id)), respuesta: decision.respuesta, botones: false };
  }

  async estadoCliente(s: SesionPortal, id: number) {
    await this.llamadaDelCliente(s, id);
    return this.vistaCliente(s, id);
  }

  async colgarCliente(s: SesionPortal, id: number) {
    const llamada = await this.llamadaDelCliente(s, id);
    await this.prisma.llamadaParticipante.updateMany({
      where: { llamadaId: id, rol: 'CLIENTE', estado: 'DENTRO' },
      data: { estado: 'SALIO', salioAt: new Date() },
    });
    if (llamada.estado === 'RECEPCION' || llamada.estado === 'SONANDO') {
      // Colgó antes de que contestaran: no es «perdida» (no hay a quién devolverle), solo termina.
      await this.terminar(id, 'TERMINADA');
    } else {
      await this.cerrarSiVacia(id);
    }
    this.avisarSala(id, 'llamada:cambio');
    return this.vistaCliente(s, id);
  }

  // ── Invitados con link ───────────────────────────────────────────────

  private async reunionPorCodigo(codigo: string) {
    const c = String(codigo ?? '').toUpperCase().trim();
    if (!/^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(c)) throw new NotFoundException('Este link no es válido.');
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { salaCodigo: c, videollamada: true },
      select: { id: true, companyId: true, titulo: true, fecha: true, horaInicio: true, estado: true, llamada: true },
    });
    if (!r || r.estado === 'CANCELADA') throw new NotFoundException('Este link no es válido.');
    const config = await this.config(r.companyId);
    if (!config.activo || !config.invitadosPorLink) throw new NotFoundException('Este link no es válido.');
    // El link vale solo el día de la reunión.
    const hoy = workDateKey(new Date());
    const dia = r.fecha.toISOString().slice(0, 10);
    return { r, vigente: dia === hoy, dia };
  }

  async salaPublica(codigo: string) {
    const { r, vigente, dia } = await this.reunionPorCodigo(codigo);
    const empresa = await this.prisma.companyProfile
      .findUnique({ where: { id: r.companyId }, select: { tradeName: true } })
      .catch(() => null);
    return {
      titulo: r.titulo,
      fecha: dia,
      hora: r.horaInicio,
      vigente,
      empezo: !!r.llamada && ACTIVAS.includes(r.llamada.estado),
      empresa: empresa?.tradeName ?? 'NEXARA',
    };
  }

  async entrarInvitado(codigo: string, cuerpo: { nombre?: unknown; empresa?: unknown }) {
    const { r, vigente } = await this.reunionPorCodigo(codigo);
    if (!vigente) throw new BadRequestException('Este link vale solo el día de la reunión.');
    const nombre = typeof cuerpo.nombre === 'string' ? cuerpo.nombre.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    const empresa = typeof cuerpo.empresa === 'string' ? cuerpo.empresa.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    if (nombre.length < 2) throw new BadRequestException('Escribe tu nombre.');
    // Un invitado no hace sonar a nadie: si aún no empieza, su página espera y vuelve a intentar sola.
    const llamada = r.llamada && ACTIVAS.includes(r.llamada.estado) ? r.llamada : null;
    if (!llamada) throw new BadRequestException('La reunión aún no empieza: esta página entra sola cuando empiece.');
    const invitados = await this.prisma.llamadaParticipante.count({ where: { llamadaId: llamada.id, rol: 'INVITADO' } });
    if (invitados >= MAX_INVITADOS) throw new BadRequestException('La sala está llena.');
    const p = await this.prisma.llamadaParticipante.create({
      data: { llamadaId: llamada.id, rol: 'INVITADO', estado: 'ESPERANDO', nombre, empresa: empresa || null },
    });
    this.avisarSala(llamada.id, 'llamada:espera', { participanteId: p.id, nombre, empresa: empresa || null });
    return { participanteId: p.id, clave: this.claveInvitado(p.id), estado: 'ESPERANDO' };
  }

  async estadoInvitado(codigo: string, participanteId: number, clave: string) {
    const { r } = await this.reunionPorCodigo(codigo);
    if (!this.claveValida(participanteId, clave)) throw new ForbiddenException('Vuelve a entrar con el link.');
    const p = await this.prisma.llamadaParticipante.findFirst({
      where: { id: participanteId, rol: { in: ['INVITADO', 'CLIENTE'] }, llamada: { meetingId: r.id } },
      include: { llamada: true },
    });
    if (!p) throw new NotFoundException('Vuelve a entrar con el link.');
    const base = { estado: p.estado, terminada: !ACTIVAS.includes(p.llamada.estado) };
    if (p.estado !== 'DENTRO' || base.terminada) return base;
    const cfg = this.video();
    return {
      ...base,
      url: cfg.url,
      token: firmarPase(cfg, {
        sala: p.llamada.sala,
        identidad: `g:${p.id}`,
        nombre: p.nombre ?? 'Invitado',
        metadatos: { rol: p.rol === 'CLIENTE' ? 'CLIENTE' : 'INVITADO', empresa: p.empresa ?? null },
      }),
    };
  }

  async salirInvitado(codigo: string, participanteId: number, clave: string) {
    await this.reunionPorCodigo(codigo);
    if (!this.claveValida(participanteId, clave)) throw new ForbiddenException('Vuelve a entrar con el link.');
    const p = await this.prisma.llamadaParticipante.findFirst({ where: { id: participanteId, rol: { in: ['INVITADO', 'CLIENTE'] } } });
    if (p && (p.estado === 'DENTRO' || p.estado === 'ESPERANDO')) {
      await this.prisma.llamadaParticipante.update({ where: { id: p.id }, data: { estado: 'SALIO', salioAt: new Date() } });
      this.avisarSala(p.llamadaId, 'llamada:cambio');
    }
    return { ok: true };
  }

  /**
   * El código de invitados de una reunión (lo crea si falta) y la vuelve videollamada. Lo usa «Invitar cliente»
   * (`invitar-cliente.service.ts`): sin «Invitados con link» encendido en Parámetros no hay enlace que mandar.
   */
  async codigoDeSala(companyId: number, meetingId: number): Promise<string> {
    const config = await this.exigirActivo(companyId);
    if (!config.invitadosPorLink) {
      throw new ForbiddenException('Para invitar clientes enciende «Invitados con link» en Parámetros › Llamadas.');
    }
    const r = await this.prisma.operationalMeeting.findFirst({ where: { id: meetingId, companyId }, select: { salaCodigo: true, videollamada: true } });
    if (!r) throw new NotFoundException('Reunión no encontrada.');
    let codigo = r.salaCodigo;
    for (let i = 0; i < 5 && !codigo; i++) {
      const c = codigoInvitados(randomBytes(6));
      const choca = await this.prisma.operationalMeeting.findFirst({ where: { salaCodigo: c }, select: { id: true } });
      if (!choca) codigo = c;
    }
    if (!codigo) throw new ServiceUnavailableException('No se pudo crear el enlace; intenta de nuevo.');
    if (codigo !== r.salaCodigo || !r.videollamada) {
      await this.prisma.operationalMeeting.update({ where: { id: meetingId }, data: { videollamada: true, salaCodigo: codigo } });
    }
    return codigo;
  }

  /**
   * El cliente invitado entra desde su portal (ya inició sesión): pasa directo, sin sala de espera. Devuelve lo mismo
   * que un invitado con link para que la página `/sala/:codigo` siga igual.
   */
  async entrarClienteInvitado(llamadaId: number, nombre: string, empresa: string) {
    const dentro = await this.prisma.llamadaParticipante.count({ where: { llamadaId, estado: { in: ['DENTRO', 'SONANDO'] } } });
    if (dentro >= MAX_PARTICIPANTES + MAX_INVITADOS) throw new BadRequestException('La sala está llena.');
    const p = await this.prisma.llamadaParticipante.create({
      data: { llamadaId, rol: 'CLIENTE', estado: 'DENTRO', nombre: nombre.slice(0, 120), empresa: empresa.slice(0, 120), entroAt: new Date() },
    });
    this.avisarSala(llamadaId, 'llamada:cambio');
    return { participanteId: p.id, clave: this.claveInvitado(p.id), estado: 'DENTRO' as const };
  }

  private secretoInvitados(): string {
    const s = process.env.LIVEKIT_API_SECRET || process.env.JWT_SECRET || '';
    if (!s) throw new ServiceUnavailableException('Falta la llave del servidor.');
    return s;
  }

  private claveInvitado(participanteId: number): string {
    return createHmac('sha256', this.secretoInvitados()).update(`invitado:${participanteId}`).digest('base64url').slice(0, 32);
  }

  private claveValida(participanteId: number, clave: string): boolean {
    const esperada = Buffer.from(this.claveInvitado(participanteId));
    const dada = Buffer.from(String(clave ?? ''));
    return esperada.length === dada.length && timingSafeEqual(esperada, dada);
  }

  // ── Timbre por tandas ────────────────────────────────────────────────

  /** El cliente ya dijo qué necesita: suena la primera tanda del área. */
  private async enrutar(id: number, carril: Carril) {
    const llamada = await this.prisma.llamada.update({
      where: { id },
      data: { carril, estado: 'SONANDO', tanda: -1 },
    });
    await this.sonarTanda(llamada, 0);
  }

  /** Suena la tanda `desde` (o la siguiente con alguien libre); si no queda nadie, la llamada se pierde. */
  private async sonarTanda(llamada: Llamada, desde: number) {
    const config = await this.config(llamada.companyId);
    const carril = (llamada.carril ?? 'SOPORTE') as Carril;
    const yaSonaron = new Set(
      (await this.prisma.llamadaParticipante.findMany({ where: { llamadaId: llamada.id, userId: { not: null } }, select: { userId: true } }))
        .map((p) => p.userId!),
    );
    const todos = [...new Set(config.carriles[carril].flatMap((t) => t.userIds))];
    const activos = await this.prisma.user.findMany({
      where: { id: { in: todos }, companyMemberships: { some: { companyId: llamada.companyId } }, isActive: true },
      select: { id: true },
    });
    const ocupados = await this.ocupados(llamada.companyId);
    const libres = new Set(activos.map((u) => u.id).filter((uid) => !ocupados.has(uid)));
    const tandas = tandasDisponibles(config.carriles[carril], libres, yaSonaron);
    const quienes = tandas[0];
    if (!quienes?.length) {
      await this.terminar(llamada.id, 'PERDIDA');
      await this.avisarPerdida(llamada, todos);
      return;
    }
    const tanda = Math.max(0, desde);
    await this.prisma.$transaction([
      this.prisma.llamada.update({ where: { id: llamada.id }, data: { tanda, sonandoDesde: new Date() } }),
      this.prisma.llamadaParticipante.createMany({
        data: quienes.map((userId) => ({ llamadaId: llamada.id, userId, rol: 'PERSONAL', estado: 'SONANDO', nota: llamada.motivo })),
      }),
    ]);
    const de = await this.nombreDeCliente(llamada);
    await this.sonar(llamada, quienes, { de, nota: llamada.motivo });
    this.programarTimbre(llamada.id, tanda, config.timbreSeg);
  }

  private async siguienteTanda(id: number, tandaEsperada: number) {
    const llamada = await this.prisma.llamada.findUnique({ where: { id } });
    if (!llamada || llamada.estado !== 'SONANDO' || llamada.tanda !== tandaEsperada) return;
    const sonando = await this.prisma.llamadaParticipante.findMany({ where: { llamadaId: id, estado: 'SONANDO' } });
    if (sonando.length) {
      await this.prisma.llamadaParticipante.updateMany({
        where: { id: { in: sonando.map((p) => p.id) } },
        data: { estado: 'NO_CONTESTO' },
      });
      this.cancelar(id, sonando.map((p) => p.userId!).filter(Boolean), 'sin-respuesta');
    }
    if (llamada.origen === 'CLIENTE') await this.sonarTanda(llamada, tandaEsperada + 1);
    else if (llamada.origen === 'INTERNA') {
      const dentro = await this.prisma.llamadaParticipante.count({ where: { llamadaId: id, estado: 'DENTRO', rol: { not: 'ANFITRION' } } });
      if (!dentro) await this.terminar(id, 'PERDIDA');
    } else {
      // Reunión: deja de sonar, pero la reunión sigue para quien ya entró.
      const dentro = await this.prisma.llamadaParticipante.count({ where: { llamadaId: id, estado: 'DENTRO' } });
      if (!dentro) await this.terminar(id, 'PERDIDA');
    }
    this.avisarSala(id, 'llamada:cambio');
  }

  private programarTimbre(id: number, tanda: number, segundos: number) {
    this.quitarTimbre(id);
    const t = setTimeout(() => {
      this.timbres.delete(id);
      this.siguienteTanda(id, tanda).catch((e) => this.logger.warn(`Timbre ${id}: ${(e as Error).message}`));
    }, segundos * 1000);
    t.unref?.();
    this.timbres.set(id, t);
  }

  private quitarTimbre(id: number) {
    const t = this.timbres.get(id);
    if (t) clearTimeout(t);
    this.timbres.delete(id);
  }

  /**
   * En una llamada que ya empezó, a quien no contestó se le deja de timbrar. Antes solo se apagaba el timbre de las
   * que nadie contestaba: en una reunión, al que no entraba le seguía sonando hasta que terminaba.
   */
  private apagarTimbreEn(id: number, segundos: number) {
    const t = setTimeout(() => {
      this.apagados.delete(t);
      this.apagarRezagados(id, segundos).catch((e) => this.logger.warn(`Timbre ${id}: ${(e as Error).message}`));
    }, segundos * 1000);
    t.unref?.();
    this.apagados.add(t);
  }

  private async apagarRezagados(id: number, segundos: number) {
    const filas = await this.prisma.llamadaParticipante.findMany({
      where: { llamadaId: id, estado: 'SONANDO', updatedAt: { lte: new Date(Date.now() - segundos * 1000 + 1500) }, llamada: { estado: 'EN_CURSO' } },
      select: { id: true, userId: true },
    });
    if (!filas.length) return;
    await this.prisma.llamadaParticipante.updateMany({ where: { id: { in: filas.map((f) => f.id) }, estado: 'SONANDO' }, data: { estado: 'NO_CONTESTO' } });
    this.cancelar(id, filas.map((f) => f.userId!).filter(Boolean), 'sin-respuesta');
    this.avisarSala(id, 'llamada:cambio');
  }

  /** Quién ya está dentro de otra llamada en curso: a esa persona no le suena. */
  private async ocupados(companyId: number): Promise<Set<number>> {
    const filas = await this.prisma.llamadaParticipante.findMany({
      where: { estado: 'DENTRO', userId: { not: null }, llamada: { companyId, estado: 'EN_CURSO' } },
      select: { userId: true },
    });
    return new Set(filas.map((f) => f.userId!));
  }

  /**
   * Cada minuto: los timbres que se perdieron con un reinicio y las reuniones con videollamada que empiezan ahora.
   */
  @Cron('* * * * *', { name: 'llamadas:timbre' })
  async barrido() {
    await runScheduledJob('llamadas:timbre', this.logger, async () => {
      const ahora = Date.now();
      const sonando = await this.prisma.llamada.findMany({
        where: { estado: { in: ['SONANDO', 'RECEPCION'] } },
        select: { id: true, companyId: true, origen: true, estado: true, tanda: true, sonandoDesde: true, createdAt: true },
        take: 200,
      });
      const configs = new Map<number, ConfigLlamadas>();
      for (const l of sonando) {
        if (!configs.has(l.companyId)) configs.set(l.companyId, await this.config(l.companyId));
        const cfg = configs.get(l.companyId)!;
        // Un cliente que se quedó hablando con la IA 15 min sin decidir: se cierra.
        if (l.estado === 'RECEPCION') {
          if (ahora - +l.createdAt > 15 * 60_000) await this.terminar(l.id, 'TERMINADA');
          continue;
        }
        const limite = l.origen === 'CLIENTE' ? cfg.timbreSeg : l.origen === 'INTERNA' ? TIMBRE_INTERNA_S : TIMBRE_REUNION_S;
        if (l.sonandoDesde && ahora - +l.sonandoDesde > (limite + 5) * 1000 && !this.timbres.has(l.id)) {
          await this.siguienteTanda(l.id, l.tanda);
        }
      }
      // Timbres de una llamada en curso que se perdieron con un reinicio.
      const rezagados = await this.prisma.llamadaParticipante.findMany({
        where: { estado: 'SONANDO', updatedAt: { lt: new Date(ahora - (TIMBRE_REUNION_S + 5) * 1000) }, llamada: { estado: 'EN_CURSO' } },
        select: { llamadaId: true },
        distinct: ['llamadaId'],
        take: 100,
      });
      for (const r of rezagados) await this.apagarRezagados(r.llamadaId, TIMBRE_REUNION_S);
      // Llamadas en curso sin nadie dentro (todos cerraron la app): se terminan a los 2 min.
      const huerfanas = await this.prisma.llamada.findMany({
        where: {
          estado: 'EN_CURSO',
          updatedAt: { lt: new Date(ahora - 2 * 60_000) },
          participantes: { none: { estado: 'DENTRO' } },
        },
        select: { id: true },
        take: 100,
      });
      for (const h of huerfanas) await this.terminar(h.id, 'TERMINADA');
      await this.sonarReuniones(new Date(ahora));
    });
  }

  private async sonarReuniones(ahora: Date) {
    const hora = horaMx(ahora);
    const reuniones = await this.prisma.operationalMeeting.findMany({
      where: { videollamada: true, estado: 'PROGRAMADA', fecha: workDateColumn(ahora), horaInicio: hora, llamada: null },
      select: { id: true, companyId: true },
      take: 50,
    });
    for (const r of reuniones) {
      const config = await this.config(r.companyId);
      if (!config.activo || !configVideo()) continue;
      await this.abrirReunion(r.id, r.companyId, null);
    }
  }

  /** Crea la llamada de una reunión y les suena a todos los convocados que no han entrado. */
  private async abrirReunion(meetingId: number, companyId: number, entraId: number | null): Promise<Llamada> {
    const r = await this.prisma.operationalMeeting.findUniqueOrThrow({
      where: { id: meetingId },
      select: { titulo: true, facilitadorId: true, asistentes: { select: { userId: true } }, llamada: true },
    });
    if (r.llamada && ACTIVAS.includes(r.llamada.estado)) return r.llamada;
    if (r.llamada) {
      // Una reunión que ya tuvo llamada y se cerró: se vuelve a abrir la misma (la minuta sigue en su reunión).
      return this.prisma.llamada.update({
        where: { id: r.llamada.id },
        data: { estado: 'SONANDO', sonandoDesde: new Date(), terminadaAt: null },
      });
    }
    const convocados = [...new Set([...(r.facilitadorId ? [r.facilitadorId] : []), ...r.asistentes.map((a) => a.userId)])];
    const activos = await this.prisma.user.findMany({ where: { id: { in: convocados }, isActive: true }, select: { id: true } });
    const aSonar = activos.map((u) => u.id).filter((uid) => uid !== entraId);
    const llamada = await this.prisma.llamada.create({
      data: {
        companyId,
        sala: nombreSala(aleatorio),
        origen: 'REUNION',
        estado: 'SONANDO',
        video: true,
        iniciadaPorId: r.facilitadorId,
        meetingId,
        motivo: r.titulo.slice(0, 200),
        sonandoDesde: new Date(),
        participantes: {
          create: aSonar.map((userId) => ({ userId, rol: userId === r.facilitadorId ? 'ANFITRION' : 'PERSONAL', estado: 'SONANDO', nota: r.titulo.slice(0, 300) })),
        },
      },
    });
    await this.sonar(llamada, aSonar, { de: 'Reunión', nota: r.titulo });
    this.programarTimbre(llamada.id, 0, TIMBRE_REUNION_S);
    return llamada;
  }

  // ── Cierre y minuta ──────────────────────────────────────────────────

  private async cerrarSiVacia(id: number) {
    const llamada = await this.prisma.llamada.findUnique({ where: { id } });
    if (!llamada || !ACTIVAS.includes(llamada.estado)) return;
    const dentro = await this.prisma.llamadaParticipante.findMany({ where: { llamadaId: id, estado: 'DENTRO' } });
    const personal = dentro.filter((p) => p.userId != null);
    // Sin personal dentro (o solo queda uno en una interna): se termina.
    const queda = llamada.origen === 'INTERNA' ? dentro.length <= 1 : personal.length === 0;
    if (llamada.origen === 'INTERNA' && llamada.estado === 'SONANDO') {
      if (personal.length === 0) await this.terminar(id, 'PERDIDA');
      return;
    }
    if (queda) await this.terminar(id, llamada.contestadaAt ? 'TERMINADA' : 'PERDIDA');
  }

  private async terminar(id: number, estado: 'TERMINADA' | 'PERDIDA') {
    this.quitarTimbre(id);
    const llamada = await this.prisma.llamada.findUnique({ where: { id } });
    if (!llamada || !ACTIVAS.includes(llamada.estado)) return;
    const sonando = await this.prisma.llamadaParticipante.findMany({ where: { llamadaId: id, estado: { in: ['SONANDO', 'ESPERANDO'] } } });
    const ahora = new Date();
    await this.prisma.$transaction([
      this.prisma.llamada.update({ where: { id }, data: { estado, terminadaAt: ahora } }),
      this.prisma.llamadaParticipante.updateMany({
        where: { llamadaId: id, estado: { in: ['SONANDO', 'ESPERANDO'] } },
        data: { estado: 'NO_CONTESTO' },
      }),
      this.prisma.llamadaParticipante.updateMany({
        where: { llamadaId: id, estado: 'DENTRO' },
        data: { estado: 'SALIO', salioAt: ahora },
      }),
    ]);
    this.cancelar(id, sonando.map((p) => p.userId!).filter(Boolean), estado === 'PERDIDA' ? 'perdida' : 'terminada');
    this.avisarSala(id, 'llamada:terminada', { estado });
    // Espera unos segundos a que llegue la última parte de audio antes de escribir la minuta.
    if (llamada.contestadaAt) {
      const t = setTimeout(() => void this.concluirGrabacion(llamada), ESPERA_ULTIMA_PARTE_MS + 2_000);
      t.unref?.();
    }
    if (llamada.meetingId && llamada.origen !== 'REUNION' && llamada.contestadaAt) {
      await this.prisma.operationalMeeting
        .update({ where: { id: llamada.meetingId }, data: { estado: 'REALIZADA', realizadaAt: ahora } })
        .catch(() => undefined);
    }
  }

  /**
   * La primera vez que alguien contesta se abre su reunión: es la que guarda la grabación, la minuta y quién la ve.
   * Cada persona del equipo que entra queda como asistente.
   */
  private async asegurarReunion(id: number, entraId: number) {
    const llamada = await this.prisma.llamada.findUniqueOrThrow({ where: { id } });
    let meetingId = llamada.meetingId;
    if (!meetingId) {
      const de = llamada.origen === 'CLIENTE' ? await this.nombreDeCliente(llamada) : null;
      const anfitrion = llamada.iniciadaPorId ?? entraId;
      const titulo =
        llamada.origen === 'CLIENTE'
          ? `Llamada de ${de}${llamada.carril ? ` · ${ETIQUETA_CARRIL[llamada.carril as Carril]}` : ''}`
          : `Llamada${llamada.video ? ' con video' : ''}`;
      const externos =
        llamada.origen === 'CLIENTE'
          ? (await this.prisma.llamadaParticipante.findMany({ where: { llamadaId: id, rol: 'CLIENTE' } })).map((p) => ({
              nombre: p.nombre ?? de,
              empresa: p.empresa ?? de,
            }))
          : [];
      const ahora = new Date();
      const m = await this.prisma.operationalMeeting.create({
        data: {
          companyId: llamada.companyId,
          tipo: 'EXTRAORDINARIA',
          titulo: titulo.slice(0, 200),
          fecha: workDateColumn(ahora),
          horaInicio: horaMx(ahora),
          agenda: llamada.motivo ?? null,
          facilitadorId: anfitrion,
          invitadosExternos: externos,
        },
      });
      meetingId = m.id;
      await this.prisma.llamada.update({ where: { id }, data: { meetingId } });
    }
    const dentro = await this.prisma.llamadaParticipante.findMany({
      where: { llamadaId: id, estado: 'DENTRO', userId: { not: null } },
      select: { userId: true },
    });
    for (const p of dentro) await this.marcarAsistio(meetingId, p.userId!);
  }

  private async marcarAsistio(meetingId: number, userId: number) {
    await this.prisma.meetingAttendee.upsert({
      where: { meetingId_userId: { meetingId, userId } },
      create: { meetingId, userId, asistio: true },
      update: { asistio: true },
    });
  }

  private async anotarInvitado(id: number, nombre: string, empresa: string | null) {
    const llamada = await this.prisma.llamada.findUnique({ where: { id }, select: { meetingId: true } });
    if (!llamada?.meetingId) return;
    const m = await this.prisma.operationalMeeting.findUnique({ where: { id: llamada.meetingId }, select: { invitadosExternos: true } });
    const lista = Array.isArray(m?.invitadosExternos) ? (m!.invitadosExternos as unknown[]) : [];
    if (lista.some((x) => (x as { nombre?: string })?.nombre === nombre)) return;
    await this.prisma.operationalMeeting.update({
      where: { id: llamada.meetingId },
      data: { invitadosExternos: [...lista, { nombre, empresa }] as never },
    });
  }

  // ── Avisos ───────────────────────────────────────────────────────────

  private async sonar(llamada: Llamada, userIds: number[], info: { de: string; nota: string | null; titulo?: string }) {
    const payload = {
      id: llamada.id,
      origen: llamada.origen,
      carril: llamada.carril,
      video: llamada.video,
      de: info.de,
      nota: info.nota,
      ticketFolio: llamada.ticketFolio,
      meetingId: llamada.meetingId,
    };
    const titulo = info.titulo ? info.titulo : llamada.origen === 'REUNION' ? `Empieza: ${info.nota ?? 'reunión'}` : `${llamada.video ? 'Videollamada' : 'Llamada'} de ${info.de}`;
    const cuerpo = llamada.origen === 'REUNION' ? 'Toca para entrar a la videollamada' : info.nota ?? 'Toca para contestar';
    for (const uid of userIds) {
      this.realtime.emitToUser(uid, 'llamada:entrante', payload);
      // iPhone con la app cerrada: suena con CallKit (aviso VoIP). Una reunión que empieza no timbra así.
      if (llamada.origen !== 'REUNION') {
        void this.push
          .sendLlamadaVoip(uid, { llamadaId: llamada.id, de: info.de, nota: info.nota, video: llamada.video, origen: llamada.origen })
          .catch((e) => this.logger.warn(`VoIP de llamada a ${uid}: ${(e as Error).message}`));
      }
      this.push
        .sendToUser(uid, {
          title: titulo.slice(0, 80),
          body: cuerpo.slice(0, 160),
          priority: 'high',
          kind: 'event',
          event: 'llamada-entrante',
          channel: 'calls',
          tag: `llamada-${llamada.id}`,
          collapseKey: `llamada-${llamada.id}`,
          entityType: 'llamada',
          relatedEntityId: llamada.id,
          relatedUrl: llamada.meetingId && llamada.origen === 'REUNION' ? `/erp/reuniones?videollamada=${llamada.meetingId}` : `/erp/chat?llamada=${llamada.id}`,
          senderName: info.de,
        })
        .catch((e) => this.logger.warn(`Push de llamada a ${uid}: ${(e as Error).message}`));
    }
  }

  /** Deja de sonar en sus pantallas (la app quita la notificación con el mismo tag). */
  private cancelar(id: number, userIds: number[], motivo: string) {
    for (const uid of userIds) {
      this.realtime.emitToUser(uid, 'llamada:cancelada', { id, motivo });
      // Con la app cerrada no hay socket: el teléfono quita la pantalla de llamada con este aviso.
      void this.push.sendLlamadaCancelada(uid, id, motivo).catch(() => undefined);
    }
  }

  private async avisarSala(id: number, evento: string, extra: Record<string, unknown> = {}) {
    const dentro = await this.prisma.llamadaParticipante
      .findMany({ where: { llamadaId: id, estado: { in: ['DENTRO', 'SONANDO'] }, userId: { not: null } }, select: { userId: true } })
      .catch(() => []);
    for (const p of dentro) this.realtime.emitToUser(p.userId!, evento, { id, ...extra });
  }

  /** Nadie contestó: se avisa a todo el carril para devolver la llamada (queda en su historial). */
  private async avisarPerdida(llamada: Llamada, userIds: number[]) {
    const de = await this.nombreDeCliente(llamada);
    for (const uid of userIds) {
      this.push
        .sendToUser(uid, {
          title: `Llamada perdida de ${de}`.slice(0, 80),
          body: `${llamada.motivo ?? 'Nadie pudo contestar'} · devuélvele la llamada`.slice(0, 160),
          priority: 'high',
          kind: 'event',
          event: 'llamada-perdida',
          channel: 'calls',
          tag: `llamada-${llamada.id}`,
          entityType: 'llamada',
          relatedEntityId: llamada.id,
          relatedUrl: `/erp/chat?llamada=${llamada.id}`,
        })
        .catch(() => undefined);
    }
  }

  // ── Lecturas ─────────────────────────────────────────────────────────

  private async miParticipacion(actor: Actor, id: number): Promise<{ llamada: Llamada; yo: Participante }> {
    const llamada = await this.prisma.llamada.findUnique({ where: { id } });
    if (!llamada) throw new NotFoundException('Llamada no encontrada.');
    const yo = await this.prisma.llamadaParticipante.findFirst({
      where: { llamadaId: id, userId: actor.id },
      orderBy: { id: 'desc' },
    });
    if (!yo) throw new NotFoundException('Llamada no encontrada.');
    return { llamada, yo };
  }

  private async vista(id: number, userId: number, conPase: boolean) {
    const llamada = await this.prisma.llamada.findUniqueOrThrow({
      where: { id },
      include: { participantes: { orderBy: { id: 'asc' } } },
    });
    const ids = llamada.participantes.map((p) => p.userId).filter((x): x is number => x != null);
    const usuarios = new Map(
      (await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true, puesto: true, avatarUrl: true } })).map(
        (u) => [u.id, u],
      ),
    );
    const yo = [...llamada.participantes].reverse().find((p) => p.userId === userId);
    const cliente = llamada.servicioClienteId ? await this.nombreDeCliente(llamada) : null;
    let pase: { url: string; token: string } | null = null;
    if (conPase && yo?.estado === 'DENTRO' && configVideo()) {
      pase = await this.pase({ id: userId }, id).catch(() => null);
    }
    return {
      id: llamada.id,
      origen: llamada.origen,
      carril: llamada.carril,
      estado: llamada.estado,
      video: llamada.video,
      motivo: llamada.motivo,
      ticketFolio: llamada.ticketFolio,
      cliente,
      meetingId: llamada.meetingId,
      contestadaAt: llamada.contestadaAt,
      yo: yo ? { estado: yo.estado, rol: yo.rol, nota: yo.nota } : null,
      // La conversación con la IA, para quien contesta (no se manda al personal que solo suena en una reunión).
      recepcion: llamada.origen === 'CLIENTE' ? turnosDe(llamada.recepcion) : [],
      participantes: llamada.participantes.map((p) => {
        const u = p.userId ? usuarios.get(p.userId) : null;
        return {
          id: p.id,
          userId: p.userId,
          nombre: u?.nombre ?? p.nombre ?? 'Invitado',
          puesto: u?.puesto ?? null,
          foto: u?.avatarUrl ?? null,
          empresa: p.empresa,
          rol: p.rol,
          estado: p.estado,
        };
      }),
      pase,
    };
  }

  private async vistaCliente(s: SesionPortal, id: number) {
    const llamada = await this.prisma.llamada.findUniqueOrThrow({
      where: { id },
      include: { participantes: { where: { estado: 'DENTRO', userId: { not: null } }, select: { userId: true } } },
    });
    // El cliente ve el nombre de pila y el puesto de quien lo atiende; nada más.
    const atiende = llamada.participantes.length
      ? await this.prisma.user.findMany({
          where: { id: { in: llamada.participantes.map((p) => p.userId!) } },
          select: { nombre: true, puesto: true, avatarUrl: true },
        })
      : [];
    let pase: { url: string; token: string } | null = null;
    const cfg = configVideo();
    if (cfg && (llamada.estado === 'SONANDO' || llamada.estado === 'EN_CURSO')) {
      const yo = await this.prisma.llamadaParticipante.findFirst({ where: { llamadaId: id, rol: 'CLIENTE', estado: 'DENTRO' } });
      if (yo) {
        pase = {
          url: cfg.url,
          token: firmarPase(cfg, {
            sala: llamada.sala,
            identidad: `c:${s.clienteId}${s.sucursalId ? `-${s.sucursalId}` : ''}`,
            nombre: yo.nombre ?? 'Cliente',
            metadatos: { rol: 'CLIENTE', empresa: yo.empresa ?? null },
          }),
        };
      }
    }
    return {
      id: llamada.id,
      estado: llamada.estado,
      carril: llamada.carril,
      area: llamada.carril ? ETIQUETA_CARRIL[llamada.carril as Carril] : null,
      video: llamada.video,
      turnos: turnosDe(llamada.recepcion),
      atiende: atiende.map((u) => ({ nombre: (u.nombre ?? '').split(' ')[0] || 'NEXARA', puesto: u.puesto, foto: u.avatarUrl })),
      pase,
    };
  }

  private async llamadaDelCliente(s: SesionPortal, id: number): Promise<Llamada> {
    const l = await this.prisma.llamada.findFirst({
      where: {
        id,
        companyId: s.companyId,
        servicioClienteId: s.clienteId,
        ...(s.tipo === 'sucursal' ? { servicioSucursalId: s.sucursalId } : {}),
      },
    });
    if (!l) throw new NotFoundException('Llamada no encontrada.');
    return l;
  }

  private async contextoCliente(s: SesionPortal): Promise<ContextoCliente> {
    const c = await this.prisma.servicioCliente.findFirst({
      where: { id: s.clienteId, companyId: s.companyId, archivadoEn: null, portalActivo: true },
      select: { nombre: true, cuentaClave: true },
    });
    if (!c) throw new ForbiddenException('Este acceso ya no está activo.');
    const suc = s.sucursalId
      ? await this.prisma.servicioSucursal.findFirst({ where: { id: s.sucursalId, clienteId: s.clienteId }, select: { nombre: true } })
      : null;
    const tickets = await this.prisma.servicioTicket.findMany({
      where: {
        clienteId: s.clienteId,
        estado: { in: [...ESTADOS_ABIERTOS] },
        ...(s.sucursalId ? { sucursalId: s.sucursalId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { folioTexto: true, titulo: true, createdAt: true },
    });
    const ahora = Date.now();
    return {
      cliente: c.nombre,
      sucursal: suc?.nombre ?? null,
      cuentaClave: c.cuentaClave,
      ticketsAbiertos: tickets.map((t) => ({ folio: t.folioTexto, titulo: t.titulo, horas: (ahora - +t.createdAt) / 3_600_000 })),
    };
  }

  private async nombreDeCliente(llamada: Pick<Llamada, 'servicioClienteId' | 'servicioSucursalId'>): Promise<string> {
    if (!llamada.servicioClienteId) return 'Cliente';
    const c = await this.prisma.servicioCliente.findUnique({ where: { id: llamada.servicioClienteId }, select: { nombre: true } });
    const suc = llamada.servicioSucursalId
      ? await this.prisma.servicioSucursal.findUnique({ where: { id: llamada.servicioSucursalId }, select: { nombre: true } })
      : null;
    return [c?.nombre ?? 'Cliente', suc?.nombre].filter(Boolean).join(' · ');
  }

  private async nombresCliente(filas: Array<{ servicioClienteId: number | null }>): Promise<Map<number, string>> {
    const ids = [...new Set(filas.map((f) => f.servicioClienteId).filter((x): x is number => x != null))];
    if (!ids.length) return new Map();
    const cs = await this.prisma.servicioCliente.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } });
    return new Map(cs.map((c) => [c.id, c.nombre]));
  }
}
