import { VisibilidadService } from '../common/visibilidad/visibilidad.service.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ChatChannelKind, ChatMessageKind, Prisma } from '@prisma/client';
import { Cron } from '@nestjs/schedule';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service.js';
import { ModuleRef } from '@nestjs/core';
import { ClaudeService } from '../ai/claude/claude.service.js';
import { ESQUEMA_ICONO, SISTEMA_ICONO, claveDeIcono, iconoSinRepetir, usuarioDeIcono, type IconoCanal, type IconoEnUso } from './icono-canal.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { nombreCorto } from '../notifications/notification-push-meta.js';
import { getOrgTier, ORG_ROLE_KEYS, ORG_TIER, type OrgRoleKey } from '../common/org-roles.js';
import { isSuperAdminEmail } from '../common/platform-accounts.js';
import { resolveUploadsDir } from '../common/uploads-path.js';
import { assertCompanyAccess, companyWhere, requireCompanyId, resolveRequiredCompanyId } from '../common/tenant/tenant-scope.js';
import { appUrls } from '../common/app-urls.js';
import { buildReceipts, type ChatReceipt } from './chat-receipt.js';
import { citaDeRespuesta, motivoParaNoEliminarPropio, puedeEliminarMensajesDeChat } from './chat-delete-permission.js';
import { AUTOR_ASISTENTE, NOMBRE_ASISTENTE } from './asistente-autor.js';
import { VIDEO_MAX_MS, esMensajeDeVideo, etiquetaDeMedio, sinNombreDeMedio } from './medios-chat.js';
import { esArchivoDelChat } from './adjunto-del-chat.js';
import { duracionParaGuardar, esAdjuntoDeAudio, leerDuracionMs } from './nota-de-voz.js';
import { revisarParaCliente } from './guardia-cliente.js';
import { audienciaParaGuardar, destinatariosDeAudiencia, filtroAudiencia, vistaPreviaPublica } from './chat-audiencias.js';
import { modoDePase, peticionParaCliente, revisarPropuesta, sePuedeProponer, sinMenciones, textoDeCopia } from './pasar-de-carril.js';
import { conversacionConCliente } from './conversacion-con-cliente.js';
import { SIN_HILO_EN_MESA, exigeHilo } from '../ai/mesa-clientes/mesa-clientes.js';
import { carrilPorOmision, esSlugDeSala } from '../servicios/sala-reglas.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import { avisoAgregado, avisoQuitado, avisoSalio, motivoParaNoQuitar, puedeAgregar } from './miembros-canal.js';
import { TIPOS_COMPARTIDO, claseDeAdjunto, filtroCompartido, linksDelMensaje, type TipoCompartido } from './compartido.js';

type UploadedChatFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

const BLOCKED_ATTACHMENT_EXT = new Set([
  '.exe', '.bat', '.cmd', '.com', '.msi', '.scr', '.ps1', '.sh', '.vbs', '.js', '.jar', '.app',
]);

const authorSelect = {
  id: true,
  nombre: true,
  email: true,
  avatarUrl: true,
} as const;

/**
 * Grafo de un mensaje vivo. `replies` no cuenta borrados lógicos.
 * `parent` se usa solo para saber si la cita debe decir «Mensaje eliminado»;
 * el cuerpo del padre borrado no sale en la respuesta.
 */
const messageGraph = {
  author: { select: authorSelect },
  parent: { select: { id: true, deletedAt: true } },
  reactions: {
    orderBy: { createdAt: 'asc' as const },
    include: { user: { select: { id: true, nombre: true, avatarUrl: true } } },
  },
  _count: { select: { replies: { where: { deletedAt: null } } } },
};

export type PostMessageInput = {
  body: string;
  parentId?: number | null;
  kind?: ChatMessageKind;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  /** Duración de la nota de voz en ms (opcional; solo se guarda si el adjunto es un audio). */
  duracionMs?: unknown;
  /** Carril o hilo privado del canal (`chat-audiencias.ts`). Una respuesta hereda el de su padre. */
  audienciaId?: number | null;
  /** En un carril que ve el cliente: quien escribe ya vio el aviso del guardia y lo manda así (`guardia-cliente.ts`). */
  confirmarGuardia?: boolean;
};

/** Autor visible de lo escrito desde el portal de servicio (cliente o sucursal): no es ninguna persona del equipo. */
export const AUTOR_PORTAL_ID = -1;

@Injectable()
export class ChatService {
  private readonly logger = new Logger('Chat');

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
    @Optional() private readonly visibilidad?: VisibilidadService,
    // Perezoso: UsersModule importa ChatModule y AiModule importa UsersModule (ciclo si se importa directo).
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}

  /**
   * `ensureDefaults` escribe en la base (archiva, crea canales y membresías). Antes corría en CADA
   * GET chat/channels; ahora como mucho cada 6 h por persona y empresa en este proceso, más la
   * reparación diaria (Programa Velocidad, 18-11-2026).
   */
  private readonly defaultsRevisadosAt = new Map<string, number>();
  static readonly DEFAULTS_CADA_MS = 6 * 60 * 60_000;

  private async ensureDefaultsSiToca(userId: number, companyId: number) {
    const clave = `${companyId}:${userId}`;
    const antes = this.defaultsRevisadosAt.get(clave);
    if (antes != null && Date.now() - antes < ChatService.DEFAULTS_CADA_MS) return;
    await this.ensureDefaults(userId, companyId);
    this.defaultsRevisadosAt.set(clave, Date.now());
  }

  /** Reparación diaria de canales por omisión y membresías (lo que antes hacía cada lectura). */
  @Cron('20 4 * * *', { name: 'chat-reparar-canales', timeZone: 'America/Mexico_City' })
  async repararCanalesDiario() {
    await runScheduledJob('chat:reparar-canales', this.logger, async () => {
      const miembros = await this.prisma.userCompany.findMany({
        where: { user: { isActive: true } },
        select: { userId: true, companyId: true },
      });
      for (const m of miembros) {
        await this.ensureDefaults(m.userId, m.companyId).catch((e) =>
          this.logger.warn(`No se repararon los canales de ${m.userId}: ${String(e?.message ?? e)}`),
        );
        this.defaultsRevisadosAt.set(`${m.companyId}:${m.userId}`, Date.now());
      }
      // Ya con los canales por omisión en su lugar: íconos que faltan y repetidos, una sola vez por empresa.
      await this.repararIconosUnaVez().catch((e) =>
        this.logger.warn(`No se repararon los íconos de los canales: ${String(e?.message ?? e)}`),
      );
    });
  }

  /** Marca de «ya se repararon los íconos repetidos de esta empresa» (una fila por empresa en `system_settings`). */
  static readonly CLAVE_ICONOS_UNICOS = 'chat.iconos-unicos.v1';

  /**
   * Una sola vez por empresa tras desplegar (la primera pasada diaria que la ve sin la marca): llena los íconos que
   * faltan y corrige los repetidos. La marca se reclama ANTES de trabajar, así dos instancias no lo hacen a la vez; si
   * el trabajo falla, se quita para que la siguiente pasada lo reintente. Solo cambia `icono` e `iconoColor`.
   */
  async repararIconosUnaVez() {
    const empresas = await this.prisma.chatChannel.findMany({
      where: { isArchived: false, kind: { in: [ChatChannelKind.PUBLIC, ChatChannelKind.PRIVATE] } },
      distinct: ['companyId'],
      select: { companyId: true },
    });
    const resultado: Array<{ companyId: number } & Record<string, number>> = [];
    for (const { companyId } of empresas) {
      if (!companyId) continue;
      try {
        await this.prisma.systemSetting.create({
          data: {
            key: ChatService.CLAVE_ICONOS_UNICOS,
            value: new Date().toISOString(),
            category: 'chat',
            label: 'Íconos distintos por canal: reparación única',
            companyId,
          },
        });
      } catch (error) {
        // P2002: otra instancia ya la reclamó o ya corrió. Cualquier otra falla se anota y se reintenta mañana.
        if ((error as { code?: string })?.code !== 'P2002') {
          this.logger.warn(`Íconos de la empresa ${companyId}: no se pudo reclamar la marca (${String((error as Error)?.message ?? error)})`);
        }
        continue;
      }
      try {
        const hechos = await this.ponerIconosFaltantes(companyId);
        resultado.push({ companyId, ...hechos });
      } catch (error) {
        this.logger.warn(`Íconos de la empresa ${companyId}: ${String((error as Error)?.message ?? error)}`);
        await this.prisma.systemSetting
          .deleteMany({ where: { key: ChatService.CLAVE_ICONOS_UNICOS, companyId } })
          .catch(() => undefined);
      }
    }
    return resultado;
  }

  /**
   * No leídos de varios canales en UNA consulta (antes era un COUNT por canal).
   * Cada canal cuenta lo posterior a su `lastReadAt` (o `joinedAt`), sin lo propio ni respuestas.
   */
  private async contarNoLeidos(
    userId: number,
    desde: Array<{ channelId: number; since: Date }>,
    audiencia: Prisma.ChatMessageWhereInput = {},
  ): Promise<Map<number, number>> {
    const mapa = new Map<number, number>();
    if (!desde.length) return mapa;
    const filas = await this.prisma.chatMessage.groupBy({
      by: ['channelId'],
      where: {
        deletedAt: null,
        parentId: null,
        // «Ana agregó a Luis» no es un mensaje por leer.
        kind: { not: ChatMessageKind.SYSTEM },
        authorId: { not: userId },
        OR: desde.map((d) => ({ channelId: d.channelId, createdAt: { gt: d.since } })),
        AND: [audiencia],
      },
      _count: { _all: true },
    });
    for (const f of filas as Array<{ channelId: number; _count: { _all: number } }>) mapa.set(f.channelId, f._count._all);
    return mapa;
  }

  /** Total de no leídos para la insignia del menú, sin armar la lista de canales. Sin silenciados. */
  async unreadCount(userId: number, companyId?: number | null): Promise<{ total: number }> {
    const cid = await this.resolveUserCompanyId(userId, companyId);
    const ahora = Date.now();
    const miembros = await this.prisma.chatChannelMember.findMany({
      where: {
        userId,
        channel: { isArchived: false, kind: { not: ChatChannelKind.DOCUMENT }, ...companyWhere(cid) },
      },
      select: { channelId: true, lastReadAt: true, joinedAt: true, mutedUntil: true },
    });
    const desde = miembros
      .filter((m) => !(m.mutedUntil && m.mutedUntil.getTime() > ahora))
      .map((m) => ({ channelId: m.channelId, since: m.lastReadAt ?? m.joinedAt }));
    const mapa = await this.contarNoLeidos(userId, desde, await this.filtroPara(userId, cid));
    let total = 0;
    for (const n of mapa.values()) total += n;
    return { total };
  }

  private async resolveUserCompanyId(userId: number, explicit?: number | null): Promise<number> {
    if (explicit != null && Number.isFinite(Number(explicit))) return Number(explicit);
    const membership = await this.prisma.userCompany.findFirst({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
      select: { companyId: true },
    });
    return resolveRequiredCompanyId(this.prisma, membership?.companyId ?? null);
  }

  async ensureDefaults(userId: number, companyId?: number | null) {
    const cid = await this.resolveUserCompanyId(userId, companyId);
    // Soft-retire the old DMS channel so Chat is not tied to Documents.
    await this.prisma.chatChannel.updateMany({
      where: { slug: 'documentos', companyId: cid, isArchived: false },
      data: {
        isArchived: true,
        topic: 'Archivado — usar Chat general',
      },
    });

    const defaults = [
      {
        slug: 'general',
        name: 'general',
        topic: 'Conversación del equipo',
        description: 'Canal abierto para toda la organización',
      },
      {
        slug: 'anuncios',
        name: 'anuncios',
        topic: 'Avisos importantes del equipo',
        description: 'Comunicados y novedades',
      },
    ];

    for (const d of defaults) {
      let channel = await this.prisma.chatChannel.findFirst({
        where: { slug: d.slug, companyId: cid },
      });
      if (!channel) {
        channel = await this.prisma.chatChannel.create({
          data: {
            kind: ChatChannelKind.PUBLIC,
            slug: d.slug,
            name: d.name,
            topic: d.topic,
            description: d.description,
            createdById: userId,
            companyId: cid,
          },
        });
      } else if (
        channel.topic !== d.topic ||
        channel.description !== d.description ||
        channel.isArchived
      ) {
        // Solo si algo cambió: esto corre en cada consulta del chat y reescribir los mismos textos dejaba dos filas de
        // auditoría por llamada (28-10-2026).
        channel = await this.prisma.chatChannel.update({
          where: { id: channel.id },
          data: {
            topic: d.topic,
            description: d.description,
            isArchived: false,
          },
        });
      }
      await this.syncOrgChannelMembers(channel.id, cid);
    }
  }

  /** Une a usuarios activos de la empresa al canal org y saca a los inactivos. */
  async syncOrgChannelMembers(channelId: number, companyId?: number) {
    const memberWhere = companyId
      ? { isActive: true, companyMemberships: { some: { companyId } } }
      : { isActive: true };
    const activeUsers = await this.prisma.user.findMany({
      where: memberWhere,
      select: { id: true },
    });
    if (activeUsers.length) {
      await this.prisma.chatChannelMember.createMany({
        data: activeUsers.map((u) => ({
          channelId,
          userId: u.id,
          role: 'member',
        })),
        skipDuplicates: true,
      });
    }
    await this.prisma.chatChannelMember.deleteMany({
      where: {
        channelId,
        user: { isActive: false },
      },
    });
  }

  /** Alta de un usuario nuevo en canales org (#general, #anuncios). */
  async addUserToOrgChannels(userId: number, companyId?: number | null) {
    const cid = await this.resolveUserCompanyId(userId, companyId);
    const channels = await this.prisma.chatChannel.findMany({
      where: { slug: { in: ['general', 'anuncios'] }, companyId: cid, isArchived: false },
      select: { id: true },
    });
    for (const ch of channels) {
      await this.prisma.chatChannelMember.upsert({
        where: { channelId_userId: { channelId: ch.id, userId } },
        create: { channelId: ch.id, userId, role: 'member' },
        update: {},
      });
    }
  }

  /** Baja de chat al desactivar / eliminar usuario. */
  async removeUserMemberships(userId: number) {
    await this.prisma.chatChannelMember.deleteMany({ where: { userId } });
  }

  private room(channelId: number) {
    return `chat:${channelId}`;
  }

  /** Texto legible para listas y avisos: menciones y enlaces a su etiqueta, sin emojis. */
  private preview(body: string) {
    const clean = sinNombreDeMedio(body)
      .replace(/\[@?([^\]\n]+)\]\(user:\d+\)/g, '@$1')
      .replace(/\[([^\]\n]+)\]\(([^)]+)\)/g, '$1')
      .replace(/\p{Extended_Pictographic}️?\s?/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    // Un mensaje que es solo emoji (un sticker) se quedaba sin preview: la fila
    // del canal salía en blanco. Si no queda nada, vale el cuerpo tal cual.
    if (!clean && (body ?? '').trim()) {
      const crudo = body.trim();
      return crudo.length > 140 ? `${crudo.slice(0, 137)}…` : crudo;
    }
    return clean.length > 140 ? `${clean.slice(0, 137)}…` : clean;
  }

  /**
   * IDs de reportes directos e indirectos (árbol managerId).
   *
   * `User` no tiene `companyId` —la pertenencia va por `UserCompany`— y por eso
   * tampoco entra en el middleware de tenant. Sin acotar por empresa esto
   * cargaba el directorio completo de **todas** las empresas en cada llamada, y
   * un `managerId` que cruzara empresas habría arrastrado subordinados ajenos
   * al alcance del chat.
   */
  private async listDescendantIds(userId: number, companyId: number): Promise<number[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        isActive: true,
        companyMemberships: { some: { companyId } },
      },
      select: { id: true, managerId: true },
    });
    const byManager = new Map<number, number[]>();
    for (const r of rows) {
      if (r.managerId == null) continue;
      const list = byManager.get(r.managerId) ?? [];
      list.push(r.id);
      byManager.set(r.managerId, list);
    }
    const out: number[] = [];
    const queue = [...(byManager.get(userId) ?? [])];
    const seen = new Set<number>();
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      for (const child of byManager.get(id) ?? []) queue.push(child);
    }
    return out;
  }

  /** Alcance del chat: todo (dirección) o el árbol de quien pregunta. También lo usan las ligas y el asistente. */
  async resolveChatScope(userId: number, companyId?: number | null): Promise<{
    isOmniscient: boolean;
    reportIds: number[];
  }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        role: { select: { orgRoleKey: true, nivelAutoridad: true } },
      },
    });
    const orgKey = (user?.role?.orgRoleKey as OrgRoleKey | null) ?? null;
    const tier =
      user?.role?.nivelAutoridad ??
      getOrgTier(orgKey, isSuperAdminEmail(user?.email));
    const isOmniscient =
      tier >= ORG_TIER.EXECUTIVE ||
      orgKey === ORG_ROLE_KEYS.CEO ||
      isSuperAdminEmail(user?.email);
    const reportIds = isOmniscient
      ? []
      : await this.listDescendantIds(userId, await this.resolveUserCompanyId(userId, companyId));
    return { isOmniscient, reportIds };
  }

  /** Dirección: ve todos los carriles e hilos privados (`chat-audiencias.ts`). */
  private async veTodoElChat(userId: number, companyId?: number | null): Promise<boolean> {
    return (await this.resolveChatScope(userId, companyId)).isOmniscient;
  }

  /**
   * ¿La empresa ya tiene carriles? Mientras no tenga ninguno, el chat lee como siempre, sin consultas de más. Una vez
   * que tiene, se queda en «sí» para este proceso. Toda audiencia se crea con `crearAudiencia` (este mismo servicio),
   * que lo marca al momento: no hay ventana en que un carril recién creado se lea sin filtro.
   */
  private readonly empresasConAudiencias = new Set<number>();
  private readonly sinAudienciasRevisado = new Map<number, number>();

  private async empresaUsaAudiencias(companyId: number | null | undefined): Promise<boolean> {
    if (companyId == null) return true;
    if (this.empresasConAudiencias.has(companyId)) return true;
    const revisado = this.sinAudienciasRevisado.get(companyId);
    if (revisado != null && Date.now() - revisado < 60_000) return false;
    const modelo = (this.prisma as unknown as { chatAudiencia?: { findFirst: Function } }).chatAudiencia;
    if (!modelo) return false;
    const una = await this.prisma.chatAudiencia.findFirst({ where: { companyId }, select: { id: true } });
    if (una) this.empresasConAudiencias.add(companyId);
    else this.sinAudienciasRevisado.set(companyId, Date.now());
    return Boolean(una);
  }

  /** Filtro de audiencia para leer mensajes; vacío si la empresa aún no usa carriles. */
  private async filtroPara(userId: number, companyId: number | null | undefined, veTodo?: boolean): Promise<Prisma.ChatMessageWhereInput> {
    if (!(await this.empresaUsaAudiencias(companyId))) return {};
    return filtroAudiencia(userId, veTodo ?? (await this.veTodoElChat(userId, companyId)));
  }

  /** Crea (o devuelve) un carril o hilo privado del canal y sus miembros. Única puerta para crear audiencias. */
  async crearAudiencia(input: {
    channelId: number;
    companyId: number;
    tipo: 'carril' | 'hilo';
    clave: string;
    nombre: string;
    miembros: number[];
    creadoPorId?: number | null;
    /** La ve el cliente: lo que el personal manda ahí pasa por el guardia de envío. */
    externa?: boolean;
  }) {
    this.empresasConAudiencias.add(input.companyId);
    const a = await this.prisma.chatAudiencia.upsert({
      where: { channelId_clave: { channelId: input.channelId, clave: input.clave } },
      create: {
        companyId: input.companyId,
        channelId: input.channelId,
        tipo: input.tipo,
        clave: input.clave.slice(0, 60),
        nombre: input.nombre.slice(0, 120),
        externa: input.externa === true,
        creadoPorId: input.creadoPorId ?? null,
      },
      update: { nombre: input.nombre.slice(0, 120), externa: input.externa === true },
    });
    await this.ponerEnAudiencia(a.id, input.miembros, input.creadoPorId ?? null);
    return a;
  }

  async ponerEnAudiencia(audienciaId: number, userIds: number[], agregadoPorId: number | null = null) {
    const ids = [...new Set(userIds.filter((x) => Number.isInteger(x) && x > 0))];
    if (!ids.length) return;
    await this.prisma.chatAudienciaMiembro.createMany({
      data: ids.map((userId) => ({ audienciaId, userId, agregadoPorId })),
      skipDuplicates: true,
    });
  }

  async sacarDeAudiencia(audienciaId: number, userId: number) {
    await this.prisma.chatAudienciaMiembro.deleteMany({ where: { audienciaId, userId } });
  }

  private async audienciaDe(audienciaId: number | null | undefined) {
    if (audienciaId == null) return null;
    const a = await this.prisma.chatAudiencia.findUnique({
      where: { id: audienciaId },
      select: { id: true, channelId: true, nombre: true, externa: true, miembros: { select: { userId: true } } },
    });
    return a ? { id: a.id, channelId: a.channelId, nombre: a.nombre, externa: a.externa === true, miembros: a.miembros.map((m) => m.userId) } : null;
  }

  /** Un mensaje leído por id: si es de un carril donde la persona no está (y no es dirección), no existe para ella. */
  private async exigirMensajeVisible(message: { audienciaId: number | null }, userId: number, companyId?: number | null) {
    if (message.audienciaId == null) return;
    const a = await this.audienciaDe(message.audienciaId);
    if (a?.miembros.includes(userId)) return;
    if (await this.veTodoElChat(userId, companyId)) return;
    throw new NotFoundException('Mensaje no encontrado');
  }

  /** Un mensaje por id, solo si la persona puede leer su conversación y su carril; si no, `null`. */
  async mensajeQuePuedeVer(messageId: number, userId: number, companyId?: number | null) {
    const message = await this.prisma.chatMessage.findFirst({
      where: { id: messageId, deletedAt: null, ...(companyId != null ? companyWhere(companyId) : {}) },
      select: { id: true, channelId: true, audienciaId: true, attachmentUrl: true },
    });
    if (!message) return null;
    await this.assertChannelAccess(message.channelId, userId, undefined, companyId);
    await this.exigirMensajeVisible(message, userId, companyId);
    return message;
  }

  /** Aviso en vivo de un mensaje: a la sala del canal si es de todos; si es de un carril, solo a sus miembros. */
  private async emitirMensaje(channelId: number, evento: string, payload: unknown, audienciaId: number | null | undefined) {
    if (audienciaId == null) {
      this.realtime.emitToRoom(this.room(channelId), evento, payload);
      return;
    }
    const a = await this.audienciaDe(audienciaId);
    for (const uid of a?.miembros ?? []) this.realtime.emitToUser(uid, evento, payload);
  }

  private async assertChannelAccess(
    channelId: number,
    userId: number,
    opts?: { write?: boolean },
    companyId?: number | null,
  ) {
    const write = Boolean(opts?.write);
    const channel =
      companyId != null
        ? await this.prisma.chatChannel.findFirst({
            where: { id: channelId, ...companyWhere(companyId) },
            include: {
              members: { where: { userId }, take: 1 },
              retirados: { where: { userId }, take: 1 },
            },
          })
        : await this.prisma.chatChannel.findUnique({
            where: { id: channelId },
            include: {
              members: { where: { userId }, take: 1 },
              retirados: { where: { userId }, take: 1 },
            },
          });
    if (companyId != null) {
      assertCompanyAccess(channel, companyId, 'Canal');
    }
    if (!channel || channel.isArchived || channel.kind === ChatChannelKind.DOCUMENT) {
      throw new NotFoundException('Canal no encontrado');
    }
    if (channel.kind === ChatChannelKind.PUBLIC) {
      if (!channel.members.length) {
        if (channel.retirados?.length && !(await this.veTodoElChat(userId, companyId))) {
          throw new ForbiddenException('Ya no estás en este canal. Pide que te agreguen otra vez.');
        }
        // Con el canal apartado: si justo ahora lo están quitando, su apertura no lo vuelve a meter.
        await this.conGenteApartada(channelId, async (tx) => {
          if (!channel.retirados?.length && (await tx.chatMiembroRetirado.findFirst({ where: { channelId, userId }, select: { id: true } }))) {
            throw new ForbiddenException('Ya no estás en este canal. Pide que te agreguen otra vez.');
          }
          await tx.chatChannelMember.createMany({ data: [{ channelId, userId, role: 'member' }], skipDuplicates: true });
        });
      }
      return { channel, supervised: false, readOnly: false };
    }

    const isMember = channel.members.length > 0;
    if (isMember) {
      return { channel, supervised: false, readOnly: false };
    }

    // Supervisión jerárquica: lectura de privadas/DMs del equipo (sin publicar).
    const scope = await this.resolveChatScope(userId, companyId);
    if (scope.isOmniscient) {
      if (write) throw new ForbiddenException('Solo lectura en supervisión');
      return { channel, supervised: true, readOnly: true };
    }
    if (scope.reportIds.length) {
      const teamHit = await this.prisma.chatChannelMember.findFirst({
        where: {
          channelId,
          userId: { in: scope.reportIds },
        },
        select: { id: true },
      });
      if (teamHit) {
        if (write) throw new ForbiddenException('Solo lectura en supervisión');
        return { channel, supervised: true, readOnly: true };
      }
    }

    throw new ForbiddenException('No tienes acceso a este canal');
  }

  /** Un canal abierto, salvo que a esta persona la hayan quitado de él. */
  private canalAbiertoPara(userId: number): Prisma.ChatChannelWhereInput {
    return { kind: ChatChannelKind.PUBLIC, retirados: { none: { userId } } };
  }

  /** Lo que ve en la lista y en la búsqueda. Supervisar a su gente no le devuelve un canal abierto del que lo quitaron. */
  private conversacionesDe(userId: number, reportIds: number[]): Prisma.ChatChannelWhereInput[] {
    return [
      this.canalAbiertoPara(userId),
      { members: { some: { userId } } },
      ...(reportIds.length ? [{ kind: { not: ChatChannelKind.PUBLIC }, members: { some: { userId: { in: reportIds } } } }] : []),
    ];
  }

  /** Entrar, agregar y quitar van de uno en uno por canal: así nadie queda dentro y retirado a la vez. */
  private conGenteApartada<T>(channelId: number, hacer: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "chat_channels" WHERE "id" = ${channelId} FOR NO KEY UPDATE`;
      return hacer(tx);
    });
  }

  async listChannels(userId: number, companyId?: number | null) {
    const cid = await this.resolveUserCompanyId(userId, companyId);
    await this.ensureDefaultsSiToca(userId, cid);
    const scope = await this.resolveChatScope(userId, cid);

    const where: Prisma.ChatChannelWhereInput = {
      isArchived: false,
      kind: { not: ChatChannelKind.DOCUMENT },
      ...companyWhere(cid),
    };

    if (scope.isOmniscient) {
      // Dueño / CEO: todas las conversaciones
    } else {
      where.OR = this.conversacionesDe(userId, scope.reportIds);
    }

    const channels = await this.prisma.chatChannel.findMany({
      where,
      include: {
        members: {
          where: { user: { isActive: true } },
          include: { user: { select: authorSelect } },
        },
        _count: {
          select: {
            members: { where: { user: { isActive: true } } },
          },
        },
      },
      orderBy: [{ kind: 'asc' }, { lastMessageAt: 'desc' }, { name: 'asc' }],
    });

    const desde: Array<{ channelId: number; since: Date }> = [];
    for (const ch of channels) {
      const membership = ch.members.find((m) => m.userId === userId) ?? null;
      const since = membership?.lastReadAt ?? membership?.joinedAt ?? null;
      if (since && membership) desde.push({ channelId: ch.id, since });
    }
    const noLeidos = await this.contarNoLeidos(userId, desde, await this.filtroPara(userId, cid, scope.isOmniscient));

    const withCounts = await Promise.all(
      channels.map(async (ch) => {
        const membership = ch.members.find((m) => m.userId === userId) ?? null;
        const supervised = !membership && ch.kind !== ChatChannelKind.PUBLIC;
        const unreadCount = supervised ? 0 : noLeidos.get(ch.id) ?? 0;

        let displayName = ch.name;
        let peer: { id: number; nombre: string; email: string } | null = null;
        if (ch.kind === ChatChannelKind.DIRECT) {
          if (membership) {
            peer = ch.members.find((m) => m.userId !== userId)?.user ?? null;
            if (peer) displayName = peer.nombre || peer.email;
          } else {
            const others = ch.members.map((m) => m.user).filter(Boolean);
            peer = others[0] ?? null;
            displayName =
              others.map((u) => u.nombre || u.email).filter(Boolean).join(' · ') ||
              ch.name;
          }
        }

        return {
          id: ch.id,
          kind: ch.kind,
          slug: ch.slug,
          name: displayName,
          topic: ch.topic,
          description: ch.description,
          fotoUrl: ch.fotoUrl ?? null,
          icono: ch.icono ?? null,
          iconoColor: ch.iconoColor ?? null,
          peer,
          memberCount: ch._count.members,
          lastMessageAt: ch.lastMessageAt,
          lastMessagePreview: ch.lastMessagePreview,
          unread: unreadCount > 0,
          unreadCount,
          lastReadAt: membership?.lastReadAt ?? null,
          muted:
            membership?.mutedUntil != null &&
            membership.mutedUntil.getTime() > Date.now(),
          mutedUntil: membership?.mutedUntil ?? null,
          supervised,
          readOnly: supervised,
        };
      }),
    );

    return withCounts.sort((a, b) => {
      const at = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const bt = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return bt - at;
    });
  }

  async getChannel(channelId: number, userId: number, companyId?: number | null) {
    const access = await this.assertChannelAccess(channelId, userId, undefined, companyId);
    const channel = access.channel;
    const [members, carrilesExternos, miembrosCliente] = await Promise.all([
      this.prisma.chatChannelMember.findMany({
        where: { channelId, user: { isActive: true } },
        include: { user: { select: { ...authorSelect, puesto: true } } },
        orderBy: { joinedAt: 'asc' },
        take: 200,
      }),
      this.prisma.chatAudiencia.count({ where: { channelId, externa: true } }),
      this.prisma.chatChannelMember.count({ where: { channelId, user: { isActive: true, roleKey: ROLES.CLIENTE } } }),
    ]);

    const quien = {
      id: userId,
      rol: members.find((m) => m.userId === userId)?.role ?? null,
      direccion: channel.kind !== ChatChannelKind.DIRECT && (await this.veTodoElChat(userId, channel.companyId)),
      soloLectura: access.readOnly,
    };

    let displayName = channel.name;
    let peer: { id: number; nombre: string; email: string } | null = null;
    if (channel.kind === ChatChannelKind.DIRECT) {
      if (!access.supervised) {
        peer = members.find((m) => m.userId !== userId)?.user ?? null;
        if (peer) displayName = peer.nombre || peer.email;
      } else {
        const others = members.map((m) => m.user).filter(Boolean);
        peer = others[0] ?? null;
        displayName =
          others.map((u) => u.nombre || u.email).filter(Boolean).join(' · ') ||
          channel.name;
      }
    }

    return {
      id: channel.id,
      kind: channel.kind,
      slug: channel.slug,
      name: displayName,
      topic: channel.topic,
      description: channel.description,
      fotoUrl: channel.fotoUrl ?? null,
      icono: channel.icono ?? null,
      iconoColor: channel.iconoColor ?? null,
      peer,
      lastMessageAt: channel.lastMessageAt,
      memberCount: members.length,
      /** Hay un cliente aquí: no se llama al grupo (`conversacion-con-cliente.ts`). */
      conCliente: conversacionConCliente({ slug: channel.slug, carrilesExternos, miembrosCliente }),
      supervised: access.supervised,
      readOnly: access.readOnly,
      muted:
        !access.supervised &&
        members.some(
          (m) =>
            m.userId === userId &&
            m.mutedUntil != null &&
            m.mutedUntil.getTime() > Date.now(),
        ),
      mutedUntil:
        members.find((m) => m.userId === userId)?.mutedUntil ?? null,
      members: members.map((m) => ({
        id: m.user.id,
        nombre: m.user.nombre,
        email: m.user.email,
        avatarUrl: m.user.avatarUrl ?? null,
        puesto: m.user.puesto?.trim() || null,
        role: m.role,
        lastReadAt: m.lastReadAt,
        /** Quien pregunta puede quitar a esta persona (`miembros-canal.ts`). */
        sePuedeQuitar: motivoParaNoQuitar(channel, quien, { id: m.userId, rol: m.role }) === null,
      })),
      puedeAgregar: puedeAgregar(channel, quien),
      createdAt: channel.createdAt,
    };
  }

  async createChannel(
    userId: number,
    input: { name: string; kind?: 'PUBLIC' | 'PRIVATE'; topic?: string; description?: string },
    companyId?: number | null,
  ) {
    const cid = await this.resolveUserCompanyId(userId, companyId);
    const name = input.name?.trim();
    if (!name || name.length < 2) throw new BadRequestException('Nombre de canal inválido');
    const kind = input.kind === 'PRIVATE' ? ChatChannelKind.PRIVATE : ChatChannelKind.PUBLIC;
    const slugBase = name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
    const slug = kind === ChatChannelKind.PUBLIC ? slugBase || `canal-${Date.now()}` : null;

    if (slug) {
      const exists = await this.prisma.chatChannel.findFirst({ where: { slug, companyId: cid } });
      if (exists) throw new BadRequestException('Ya existe un canal con ese nombre');
    }

    const channel = await this.prisma.chatChannel.create({
      data: {
        kind,
        slug,
        name: name.replace(/^#/, ''),
        topic: input.topic?.trim() || null,
        description: input.description?.trim() || null,
        createdById: userId,
        companyId: cid,
        members: {
          create: { userId, role: 'owner' },
        },
      },
    });
    // El ícono no detiene la creación: llega por tiempo real en cuanto la IA contesta.
    void this.ponerIcono(channel.id).catch(() => undefined);

    return this.getChannel(channel.id, userId, cid);
  }

  /**
   * Íconos que ya usan los demás canales y grupos activos de la empresa (públicos y privados, no archivados). Un
   * canal con foto también cuenta: si le quitan la foto, vuelve a verse su ícono.
   */
  private async iconosEnUso(companyId: number, exceptoCanalId?: number): Promise<IconoEnUso[]> {
    const filas = await this.prisma.chatChannel.findMany({
      where: {
        companyId,
        isArchived: false,
        kind: { in: [ChatChannelKind.PUBLIC, ChatChannelKind.PRIVATE] },
        icono: { not: null },
        ...(exceptoCanalId ? { id: { not: exceptoCanalId } } : {}),
      },
      select: { icono: true, iconoColor: true },
      take: 2000,
    });
    return filas.filter((f) => f.icono).map((f) => ({ icono: f.icono as string, color: f.iconoColor }));
  }

  /**
   * Ícono del canal por su nombre y descripción: la IA (Haiku, barato) o, si no está, por palabras. A la IA se le dicen
   * los íconos que ya usan los demás canales; si aun así repite uno (se compara sin el selector de variación) o no
   * contesta, el respaldo por palabras toma la primera alternativa libre y, al final, una bolsa de objetos.
   */
  async iconoParaNombre(nombre: string, descripcion: string | null, companyId: number, usados: IconoEnUso[] = []): Promise<IconoCanal> {
    let claude: ClaudeService | null = null;
    try {
      claude = this.moduleRef?.get(ClaudeService, { strict: false }) ?? null;
    } catch {
      claude = null;
    }
    let datos: unknown = null;
    if (claude) {
      try {
        const respuesta = await claude.json<unknown>({
          proceso: 'icono-canal-chat',
          companyId,
          sistema: SISTEMA_ICONO,
          usuario: usuarioDeIcono(nombre, descripcion, usados),
          esquema: ESQUEMA_ICONO,
          maxTokens: 60,
          esfuerzo: 'low',
          pensar: false,
          timeoutMs: 15_000,
        });
        datos = respuesta.datos;
      } catch {
        // Sin IA el canal igual queda con ícono.
      }
    }
    return iconoSinRepetir(datos, nombre, usados);
  }

  async ponerIcono(channelId: number) {
    const ch = await this.prisma.chatChannel.findUnique({
      where: { id: channelId },
      select: { id: true, name: true, description: true, companyId: true, kind: true },
    });
    if (!ch || ch.kind === ChatChannelKind.DIRECT || ch.kind === ChatChannelKind.DOCUMENT) return null;
    const usados = await this.iconosEnUso(ch.companyId, ch.id);
    const { icono, color } = await this.iconoParaNombre(ch.name, ch.description, ch.companyId, usados);
    await this.prisma.chatChannel.update({ where: { id: ch.id }, data: { icono, iconoColor: color } });
    this.realtime.emitToRoom(this.room(ch.id), 'chat:channel-updated', { id: ch.id, icono, iconoColor: color });
    return { icono, iconoColor: color };
  }

  /**
   * Canales y grupos sin ícono de la empresa (los que ya existían): uno por uno, sin tumbar si uno falla, cada uno
   * viendo los íconos que los anteriores acaban de tomar. Después corrige los que quedaron repetidos.
   */
  async ponerIconosFaltantes(companyId: number | null) {
    const canales = await this.prisma.chatChannel.findMany({
      where: {
        ...(companyId ? { companyId } : {}),
        icono: null,
        isArchived: false,
        kind: { in: [ChatChannelKind.PUBLIC, ChatChannelKind.PRIVATE] },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
      take: 200,
    });
    let hechos = 0;
    for (const c of canales) {
      if (await this.ponerIcono(c.id).catch(() => null)) hechos++;
    }
    const { repetidos, corregidos } = await this.repararIconosRepetidos(companyId);
    return { revisados: canales.length, conIcono: hechos, repetidos, corregidos };
  }

  /**
   * Por empresa, encuentra los canales activos con el mismo ícono: se queda el del canal más antiguo y los demás
   * vuelven a elegir (viendo lo ya usado). No toca un canal con foto subida (la foto gana) ni nada que no sea
   * `icono`/`iconoColor`. Sin IA, el respaldo por palabras hace lo mismo sin repetir.
   */
  async repararIconosRepetidos(companyId: number | null) {
    const canales = await this.prisma.chatChannel.findMany({
      where: {
        ...(companyId ? { companyId } : {}),
        isArchived: false,
        kind: { in: [ChatChannelKind.PUBLIC, ChatChannelKind.PRIVATE] },
        icono: { not: null },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, icono: true, companyId: true, fotoUrl: true },
      take: 2000,
    });
    const vistos = new Set<string>();
    const aCorregir: number[] = [];
    for (const c of canales) {
      const clave = `${c.companyId}:${claveDeIcono(c.icono ?? '')}`;
      if (!vistos.has(clave)) {
        vistos.add(clave);
        continue;
      }
      if (c.fotoUrl) continue;
      aCorregir.push(c.id);
    }
    let corregidos = 0;
    for (const id of aCorregir) {
      if (await this.ponerIcono(id).catch(() => null)) corregidos++;
    }
    return { repetidos: aCorregir.length, corregidos };
  }

  /** Foto del canal: la pone o la quita quien puede escribir en él. Solo una imagen subida al chat. */
  async ponerFoto(channelId: number, userId: number, url: string | null, companyId?: number | null) {
    const access = await this.assertChannelAccess(channelId, userId, { write: true }, companyId);
    if (access.channel.kind === ChatChannelKind.DIRECT || access.channel.kind === ChatChannelKind.DOCUMENT) {
      throw new BadRequestException('Esta conversación no lleva foto');
    }
    const limpia = (url ?? '').trim();
    if (limpia && !/^\/uploads\/chat\/[\w.-]+\.(jpe?g|png|webp|heic)$/i.test(limpia)) {
      throw new BadRequestException('Sube la foto primero con chat/upload (JPG, PNG o WEBP).');
    }
    await this.prisma.chatChannel.update({ where: { id: channelId }, data: { fotoUrl: limpia || null } });
    this.realtime.emitToRoom(this.room(channelId), 'chat:channel-updated', { id: channelId, fotoUrl: limpia || null });
    return this.getChannel(channelId, userId, companyId);
  }

  private dmKey(a: number, b: number) {
    return [a, b].sort((x, y) => x - y).join(':');
  }

  async openDirect(userId: number, otherUserId: number, companyId?: number | null) {
    if (userId === otherUserId) throw new BadRequestException('No puedes abrir un DM contigo mismo');
    const cid = await this.resolveUserCompanyId(userId, companyId);
    const other = await this.prisma.user.findFirst({
      where: { id: otherUserId, isActive: true },
      select: authorSelect,
    });
    if (!other) throw new NotFoundException('Usuario no encontrado');

    const key = this.dmKey(userId, otherUserId);
    let channel = await this.prisma.chatChannel.findFirst({ where: { dmKey: key, companyId: cid } });
    if (!channel) {
      channel = await this.prisma.chatChannel.create({
        data: {
          kind: ChatChannelKind.DIRECT,
          dmKey: key,
          name: other.nombre || other.email || `Usuario ${other.id}`,
          topic: 'Mensaje directo',
          createdById: userId,
          companyId: cid,
          members: {
            create: [
              { userId, role: 'member' },
              { userId: otherUserId, role: 'member' },
            ],
          },
        },
      });
    } else {
      await this.prisma.chatChannelMember.upsert({
        where: { channelId_userId: { channelId: channel.id, userId } },
        create: { channelId: channel.id, userId, role: 'member' },
        update: {},
      });
    }

    // For the current user, surface the other person's name
    const me = await this.prisma.user.findUnique({
      where: { id: userId },
      select: authorSelect,
    });
    const display =
      channel.kind === ChatChannelKind.DIRECT
        ? other.nombre || other.email
        : channel.name;

    const detail = await this.getChannel(channel.id, userId, cid);
    return { ...detail, name: display, peer: other, self: me };
  }

  /**
   * APAGADO (Adam, 11-12-2026: «todos los mensajes que se automandan en los chats… quita esa función»; el chat es
   * solo para conversar). Antes, desde el 15-11, la plataforma escribía avisos por mensaje directo a nombre de
   * quien revisó, reportó o asignó. Los avisos ahora van solo a la campanita, a quien le toca. Se deja el método
   * para que ningún módulo truene; no escribe nada. `CHAT_AVISOS_AUTOMATICOS=1` lo vuelve a encender.
   */
  async avisoDirecto(deUserId: number | null | undefined, paraUserId: number | null | undefined, texto: string, companyId?: number | null) {
    if (process.env.CHAT_AVISOS_AUTOMATICOS !== '1') return null;
    if (!deUserId || !paraUserId || deUserId === paraUserId || !texto.trim()) return null;
    try {
      const canal = await this.openDirect(deUserId, paraUserId, companyId);
      return await this.postMessage(canal.id, deUserId, { body: texto.trim().slice(0, 8000) }, companyId);
    } catch (error) {
      this.logger.warn(`Aviso por chat de ${deUserId} a ${paraUserId}: ${String((error as Error)?.message ?? error)}`);
      return null;
    }
  }

  async listMessages(
    channelId: number,
    userId: number,
    opts?: { beforeId?: number; aroundId?: number; limit?: number; parentId?: number | null },
    companyId?: number | null,
  ) {
    const access = await this.assertChannelAccess(channelId, userId, undefined, companyId);
    const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
    const parentId = opts?.parentId === undefined ? null : opts.parentId;
    const audiencia = await this.filtroPara(userId, access.channel.companyId);

    const include = messageGraph;

    if (opts?.aroundId != null && Number.isFinite(opts.aroundId)) {
      const aroundId = opts.aroundId;
      const half = Math.max(1, Math.floor(limit / 2));
      const baseWhere: Prisma.ChatMessageWhereInput = {
        channelId,
        deletedAt: null,
        parentId,
        AND: [audiencia],
      };
      const [olderOrEq, newer] = await Promise.all([
        this.prisma.chatMessage.findMany({
          where: { ...baseWhere, id: { lte: aroundId } },
          include,
          orderBy: { id: 'desc' },
          take: half + 1,
        }),
        this.prisma.chatMessage.findMany({
          where: { ...baseWhere, id: { gt: aroundId } },
          include,
          orderBy: { id: 'asc' },
          take: half,
        }),
      ]);
      const rows = [...olderOrEq.reverse(), ...newer];
      return {
        messages: await this.presentMessages(rows, userId, channelId, access.channel.companyId),
        hasMore: olderOrEq.length === half + 1,
      };
    }

    const where: Prisma.ChatMessageWhereInput = {
      channelId,
      deletedAt: null,
      parentId,
      AND: [audiencia],
      ...(opts?.beforeId ? { id: { lt: opts.beforeId } } : {}),
    };

    const rows = await this.prisma.chatMessage.findMany({
      where,
      include,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const messages = await this.presentMessages(
      rows.reverse(),
      userId,
      channelId,
      access.channel.companyId,
    );
    return { messages, hasMore: rows.length === limit };
  }

  private serializeMessage(m: {
    id: number;
    channelId: number;
    authorId: number;
    parentId: number | null;
    kind: ChatMessageKind;
    body: string;
    attachmentUrl: string | null;
    attachmentName: string | null;
    duracionMs?: number | null;
    pinnedAt?: Date | null;
    editedAt: Date | null;
    createdAt: Date;
    author: { id: number; nombre: string; email: string };
    /** Respuesta del Asistente publicada en el canal (ver `asistente-autor.ts`). */
    asistente?: boolean | null;
    audienciaId?: number | null;
    /** Escrito desde el portal de servicio: nombre del cliente o la sucursal. */
    portalAutor?: string | null;
    reactions: Array<{
      emoji: string;
      userId: number;
      createdAt?: Date;
      user: { id: number; nombre: string; avatarUrl?: string | null };
    }>;
    _count?: { replies: number };
    parent?: { id: number; deletedAt: Date | null } | null;
  }) {
    const reactionMap = new Map<
      string,
      {
        emoji: string;
        count: number;
        userIds: number[];
        users: Array<{ id: number; nombre: string; avatarUrl: string | null; reactedAt: Date | null }>;
      }
    >();
    // Nota: las consultas ordenan `reactions` por createdAt asc, así que el push
    // conserva el orden real de reacción (más antigua primero) dentro de cada emoji.
    for (const r of m.reactions) {
      const cur = reactionMap.get(r.emoji) ?? { emoji: r.emoji, count: 0, userIds: [], users: [] };
      cur.count += 1;
      cur.userIds.push(r.userId);
      cur.users.push({
        id: r.user.id,
        nombre: r.user.nombre,
        avatarUrl: r.user.avatarUrl ?? null,
        reactedAt: r.createdAt ?? null,
      });
      reactionMap.set(r.emoji, cur);
    }
    const delAsistente = m.asistente === true;
    return {
      id: m.id,
      channelId: m.channelId,
      // El autor visible de una respuesta del asistente es el asistente; quien la pidió va en `pedidoPor`.
      authorId: delAsistente ? AUTOR_ASISTENTE.id : m.portalAutor ? AUTOR_PORTAL_ID : m.authorId,
      parentId: m.parentId,
      kind: m.kind,
      body: m.body,
      attachmentUrl: m.attachmentUrl,
      attachmentName: m.attachmentName,
      duracionMs: m.duracionMs ?? null,
      pinnedAt: m.pinnedAt ?? null,
      editedAt: m.editedAt,
      createdAt: m.createdAt,
      author: delAsistente ? { ...AUTOR_ASISTENTE } : m.portalAutor ? { id: AUTOR_PORTAL_ID, nombre: m.portalAutor, email: '', avatarUrl: null } : m.author,
      asistente: delAsistente,
      portalAutor: m.portalAutor ?? null,
      audienciaId: m.audienciaId ?? null,
      pedidoPor: delAsistente ? { id: m.author?.id ?? m.authorId, nombre: m.author?.nombre ?? '' } : null,
      replyCount: m._count?.replies ?? 0,
      reactions: [...reactionMap.values()],
      replyTo: citaDeRespuesta(m.parentId, m.parent),
    };
  }

  async postMessage(
    channelId: number,
    userId: number,
    input: PostMessageInput,
    companyId?: number | null,
  ) {
    const access = await this.assertChannelAccess(channelId, userId, { write: true }, companyId);
    const channel = access.channel;
    const body = (input.body ?? '').trim();
    if (!body && !input.attachmentUrl) {
      throw new BadRequestException('El mensaje no puede estar vacío');
    }
    if (input.attachmentUrl && !esArchivoDelChat(input.attachmentUrl)) {
      throw new BadRequestException('Ese archivo no está en el chat. Súbelo otra vez.');
    }
    if (body.length > 8000) throw new BadRequestException('Mensaje demasiado largo');
    const duracion = leerDuracionMs(input.duracionMs);
    if (!duracion.ok) throw new BadRequestException(duracion.error);
    if (esMensajeDeVideo(input.attachmentUrl) && (duracion.valor ?? 0) > VIDEO_MAX_MS) {
      throw new BadRequestException('Un mensaje de video dura hasta 60 segundos');
    }

    let parentId: number | null = input.parentId ?? null;
    let parent: { audienciaId: number | null } | null = null;
    if (parentId) {
      parent = await this.prisma.chatMessage.findFirst({
        where: { id: parentId, channelId, deletedAt: null, parentId: null },
        select: { audienciaId: true },
      });
      if (!parent) throw new BadRequestException('Hilo padre no válido');
    }
    const pedido = audienciaParaGuardar({ pedida: input.audienciaId, padre: parent });
    if ('error' in pedido) throw new BadRequestException(pedido.error);
    const destino = { audienciaId: pedido.audienciaId };
    // Sala del cliente: un mensaje sin carril no queda para todo el canal (lo leerían técnicos de otros carriles).
    if (destino.audienciaId == null && esSlugDeSala(channel.slug)) {
      const carriles = await this.prisma.chatAudiencia.findMany({
        where: { channelId, clave: { in: ['campo', 'administracion'] } },
        select: { id: true, clave: true, miembros: { select: { userId: true } } },
      });
      destino.audienciaId = carrilPorOmision(carriles.map((c) => ({ id: c.id, clave: c.clave, miembros: c.miembros.map((m) => m.userId) })), userId);
      if (destino.audienciaId == null) throw new BadRequestException('Elige en qué carril de la sala escribes.');
    }
    // Mesa de clientes: un mensaje suelto lo vería todo el canal, no solo quienes atienden a ese prospecto.
    if (destino.audienciaId == null && exigeHilo(channel.slug)) throw new BadRequestException(SIN_HILO_EN_MESA);
    const audiencia = await this.audienciaDe(destino.audienciaId);
    if (destino.audienciaId != null) {
      if (!audiencia || audiencia.channelId !== channelId) throw new BadRequestException('Ese carril no es de este canal');
      if (!audiencia.miembros.includes(userId) && !(await this.veTodoElChat(userId, channel.companyId))) {
        // Contestar en un carril ajeno = el padre no existe para quien escribe.
        if (parent) throw new BadRequestException('Hilo padre no válido');
        throw new ForbiddenException('No estás en ese carril');
      }
      // Lo que ve el cliente pasa por el guardia de envío: sin confirmar, no sale.
      if (audiencia?.externa && input.confirmarGuardia !== true) {
        const motivos = revisarParaCliente(body);
        if (motivos.length) {
          throw new ConflictException({
            // El filtro global entrega `code` y `message`; los motivos los da `POST chat/guardia-cliente`.
            code: 'GUARDIA_CLIENTE',
            message: `Esto lo ve el cliente: ${motivos.map((m) => m.texto).join(' ')}`,
          });
        }
      }
    }

    const duracionMs = duracionParaGuardar(duracion.valor, input);
    // Una grabación se sube una sola vez y su dirección no se repite: si ya hay un mensaje mío con ella aquí, el teléfono no
    // supo que llegó y la volvió a mandar (puede ser días después). Se contesta el mismo, sin repetirlo ni avisar otra vez.
    // Reenviarla lleva texto y pasarla a otro carril cambia el carril: eso sí es otro mensaje.
    if (duracionMs != null && !body) {
      const ya = await this.prisma.chatMessage.findFirst({
        where: { channelId, authorId: userId, parentId, audienciaId: destino.audienciaId, attachmentUrl: input.attachmentUrl, deletedAt: null, asistente: false },
        include: { ...messageGraph },
      });
      if (ya) return this.serializeMessage(ya);
    }

    const message = await this.prisma.chatMessage.create({
      data: {
        channelId,
        authorId: userId,
        parentId,
        kind: input.kind ?? ChatMessageKind.TEXT,
        body: body || (input.attachmentName ? `Archivo: ${input.attachmentName}` : ''),
        attachmentUrl: input.attachmentUrl ?? null,
        attachmentName: input.attachmentName ?? null,
        duracionMs,
        audienciaId: destino.audienciaId,
        companyId: channel.companyId,
      },
      include: {
        ...messageGraph,
      },
    });

    if (!parentId) {
      await this.prisma.chatChannel.update({
        where: { id: channelId },
        data: {
          lastMessageAt: message.createdAt,
          lastMessagePreview: this.preview(vistaPreviaPublica(message.body, destino.audienciaId, audiencia?.nombre)),
        },
      });
    }

    await this.prisma.chatChannelMember.updateMany({
      where: { channelId, userId },
      data: { lastReadAt: new Date() },
    });

    const todos = await this.prisma.chatChannelMember.findMany({
      where: { channelId, user: { isActive: true } },
      select: { userId: true },
    });
    // En un carril, solo sus miembros reciben el mensaje, el aviso y el conteo (`chat-audiencias.ts`).
    const pueden = new Set(destinatariosDeAudiencia(todos.map((m) => m.userId), audiencia));
    const members = todos.filter((m) => pueden.has(m.userId));
    const recipientCount = members.filter((m) => m.userId !== userId).length;
    const payload = {
      ...this.serializeMessage(message),
      receipt: {
        messageId: message.id,
        state: 'sent' as const,
        readCount: 0,
        recipientCount,
      },
    };
    await this.emitirMensaje(channelId, 'chat:message', payload, destino.audienciaId);
    // Also nudge members who aren't in the room yet
    for (const m of members) {
      this.realtime.emitToUser(m.userId, 'chat:channel-activity', {
        channelId,
        messageId: message.id,
        authorId: userId,
        preview: this.preview(message.body),
        at: message.createdAt,
        kind: channel.kind,
      });
    }

    const mencionados = this.mentionedUserIds(message.body, userId);
    void this.notifyUserMentions({
      body: message.body,
      channelId,
      companyId: channel.companyId,
      abierto: channel.kind === ChatChannelKind.PUBLIC,
      channelName: channel.name,
      messageId: message.id,
      authorId: userId,
      authorName: message.author?.nombre ?? 'Alguien',
      // Arrobar a alguien fuera del carril no le abre el carril ni le manda el texto.
      soloA: audiencia ? pueden : undefined,
    }).catch(() => undefined);

    void this.pushNewMessage({
      channel,
      message,
      authorId: userId,
      // Los mencionados ya reciben «te mencionó»: no les llegan dos avisos del mismo mensaje.
      excluir: mencionados,
      soloA: audiencia ? pueden : undefined,
    }).catch(() => undefined);

    return payload;
  }

  /**
   * Publica en el canal la respuesta del Asistente NEXARA a quien lo arrobó (`pedidoPorId`). Esa persona debe
   * poder escribir ahí: el asistente no entra a ningún canal por su cuenta. El mensaje queda marcado
   * (`asistente`), sale con autor «Asistente NEXARA» y avisa a los demás miembros como cualquier mensaje.
   * Qué se puede publicar lo decide quien llama (`ai/asistente-chat/destino-respuesta.ts`).
   */
  async publicarComoAsistente(
    channelId: number,
    pedidoPorId: number,
    texto: string,
    companyId?: number | null,
    /** El carril del mensaje que lo arrobó: la respuesta no sale de ahí (`chat-audiencias.ts`). */
    audienciaId: number | null = null,
    /** Un archivo que hizo Nexi (el PDF de un informe), ya guardado con `saveAttachment`. */
    adjunto: { url: string; nombre: string } | null = null,
  ) {
    const access = await this.assertChannelAccess(channelId, pedidoPorId, { write: true }, companyId);
    const channel = access.channel;
    const body = (texto ?? '').trim();
    if (!body) throw new BadRequestException('El mensaje no puede estar vacío');
    if (body.length > 8000) throw new BadRequestException('Mensaje demasiado largo');
    const audiencia = await this.audienciaDe(audienciaId);
    if (audienciaId != null) {
      if (!audiencia || audiencia.channelId !== channelId) throw new BadRequestException('Ese carril no es de este canal');
      if (!audiencia.miembros.includes(pedidoPorId) && !(await this.veTodoElChat(pedidoPorId, channel.companyId))) {
        throw new ForbiddenException('No estás en ese carril');
      }
    }

    const message = await this.prisma.chatMessage.create({
      data: {
        channelId,
        authorId: pedidoPorId,
        kind: ChatMessageKind.TEXT,
        body,
        asistente: true,
        attachmentUrl: adjunto?.url ?? null,
        attachmentName: adjunto?.nombre ?? null,
        audienciaId: audiencia?.id ?? null,
        companyId: channel.companyId,
      },
      include: { ...messageGraph },
    });
    await this.prisma.chatChannel.update({
      where: { id: channelId },
      data: {
        lastMessageAt: message.createdAt,
        lastMessagePreview: this.preview(vistaPreviaPublica(`${NOMBRE_ASISTENTE}: ${message.body}`, audiencia?.id ?? null, audiencia?.nombre)),
      },
    });

    const payload = { ...this.serializeMessage(message), receipt: null as ChatReceipt | null };
    await this.emitirMensaje(channelId, 'chat:message', payload, audiencia?.id ?? null);
    const todos = await this.prisma.chatChannelMember.findMany({
      where: { channelId, user: { isActive: true } },
      select: { userId: true },
    });
    const pueden = new Set(destinatariosDeAudiencia(todos.map((m) => m.userId), audiencia));
    const members = todos.filter((m) => pueden.has(m.userId));
    for (const m of members) {
      this.realtime.emitToUser(m.userId, 'chat:channel-activity', {
        channelId,
        messageId: message.id,
        authorId: AUTOR_ASISTENTE.id,
        preview: this.preview(message.body),
        at: message.createdAt,
        kind: channel.kind,
      });
    }
    void this.pushNewMessage({
      channel,
      message: { ...message, author: { ...AUTOR_ASISTENTE } },
      // Quien preguntó tiene el chat abierto: el aviso al teléfono es para los demás.
      authorId: pedidoPorId,
      senderId: AUTOR_ASISTENTE.id,
      excluir: new Set<number>(),
      soloA: audiencia ? pueden : undefined,
    }).catch(() => undefined);
    return payload;
  }

  /**
   * Lo que el cliente o una sucursal escribe desde el portal de servicio, en su carril de la sala. No hay sesión de
   * persona: quien llama (`servicios/sala.service.ts`) ya validó el token del portal y decide el carril. En la base
   * `authorId` es el encargado de la cuenta (la llave foránea pide una persona) y `portalAutor` el nombre del cliente;
   * hacia afuera sale con ese autor. A diferencia de un mensaje del equipo, nadie del canal queda como «autor»: el aviso
   * y el conteo de no leídos les llegan a todos los miembros del carril, encargado incluido.
   */
  async publicarDesdePortal(input: { channelId: number; audienciaId: number; encargadoId: number; portalAutor: string; texto: string }) {
    const body = (input.texto ?? '').trim();
    if (!body) throw new BadRequestException('El mensaje no puede estar vacío');
    if (body.length > 4000) throw new BadRequestException('Mensaje demasiado largo');
    const channel = await this.prisma.chatChannel.findUnique({
      where: { id: input.channelId },
      select: { id: true, name: true, kind: true, companyId: true, isArchived: true },
    });
    if (!channel || channel.isArchived) throw new NotFoundException('Sala no encontrada');
    const audiencia = await this.audienciaDe(input.audienciaId);
    if (!audiencia || audiencia.channelId !== channel.id || !audiencia.externa) throw new ForbiddenException('Ese carril no es tuyo');
    const autor = input.portalAutor.trim().slice(0, 160) || 'Cliente';

    const message = await this.prisma.chatMessage.create({
      data: {
        channelId: channel.id,
        authorId: input.encargadoId,
        kind: ChatMessageKind.TEXT,
        body,
        portalAutor: autor,
        audienciaId: audiencia.id,
        companyId: channel.companyId,
      },
      include: { ...messageGraph },
    });
    await this.prisma.chatChannel.update({
      where: { id: channel.id },
      data: { lastMessageAt: message.createdAt, lastMessagePreview: this.preview(vistaPreviaPublica(body, audiencia.id, audiencia.nombre)) },
    });
    const payload = { ...this.serializeMessage(message), receipt: null as ChatReceipt | null };
    await this.emitirMensaje(channel.id, 'chat:message', payload, audiencia.id);
    const todos = await this.prisma.chatChannelMember.findMany({
      where: { channelId: channel.id, user: { isActive: true } },
      select: { userId: true },
    });
    const pueden = new Set(destinatariosDeAudiencia(todos.map((m) => m.userId), audiencia));
    for (const m of todos.filter((x) => pueden.has(x.userId))) {
      this.realtime.emitToUser(m.userId, 'chat:channel-activity', {
        channelId: channel.id,
        messageId: message.id,
        authorId: AUTOR_PORTAL_ID,
        preview: this.preview(body),
        at: message.createdAt,
        kind: channel.kind,
      });
    }
    void this.pushNewMessage({
      channel,
      message: { ...message, author: { id: AUTOR_PORTAL_ID, nombre: autor, avatarUrl: null } },
      authorId: AUTOR_PORTAL_ID,
      excluir: new Set<number>(),
      soloA: pueden,
    }).catch(() => undefined);
    return payload;
  }

  /** Los carriles e hilos del canal que esta persona ve (dirección ve todos), con cuántos miembros tiene cada uno. */
  async audienciasDelCanal(channelId: number, userId: number, companyId?: number | null) {
    const { channel } = await this.assertChannelAccess(channelId, userId, {}, companyId);
    const veTodo = await this.veTodoElChat(userId, channel.companyId);
    const filas = await this.prisma.chatAudiencia.findMany({
      where: { channelId, ...(veTodo ? {} : { miembros: { some: { userId } } }) },
      select: { id: true, tipo: true, clave: true, nombre: true, externa: true, _count: { select: { miembros: true } } },
      orderBy: { id: 'asc' },
    });
    return filas.map((a) => ({ id: a.id, tipo: a.tipo, clave: a.clave, nombre: a.nombre, externa: a.externa, miembros: a._count.miembros }));
  }

  /**
   * Aviso al teléfono de cada mensaje, como WhatsApp: a todos los miembros menos el autor y
   * quienes silenciaron la conversación. Sin fila en la campana (el mensaje ya está en el chat).
   * En directos el título es quien escribe; en grupos, «Luis en #obras».
   */
  private async pushNewMessage(opts: {
    channel: { id: number; name: string; kind: ChatChannelKind };
    message: {
      id: number;
      body: string;
      parentId: number | null;
      attachmentUrl: string | null;
      attachmentName: string | null;
      author: { id: number; nombre: string | null; avatarUrl: string | null } | null;
    };
    authorId: number;
    /** Quién firma el aviso cuando no es `authorId` (el asistente: 0). */
    senderId?: number;
    excluir: Set<number>;
    /** Mensaje de un carril: solo sus miembros reciben el aviso. */
    soloA?: Set<number>;
  }) {
    const { channel, message } = opts;
    const ahora = new Date();
    const miembros = await this.prisma.chatChannelMember.findMany({
      where: {
        channelId: channel.id,
        userId: { not: opts.authorId },
        OR: [{ mutedUntil: null }, { mutedUntil: { lt: ahora } }],
      },
      select: { userId: true },
    });
    const destinatarios = miembros
      .map((m) => m.userId)
      .filter((id) => !opts.excluir.has(id) && (!opts.soloA || opts.soloA.has(id)));
    if (destinatarios.length === 0) return;

    const autor = message.author?.nombre || 'Alguien';
    const autorCorto = nombreCorto(autor) || autor;
    const directo = channel.kind === ChatChannelKind.DIRECT;
    const texto = this.textoParaAviso(message);
    const title = directo ? autorCorto : `${autorCorto} en #${channel.name}`;
    const body = message.parentId ? `Respuesta: ${texto}` : texto;

    await Promise.all(
      destinatarios.map((uid) =>
        this.notifications.pushOnly(uid, {
          title,
          body,
          relatedUrl: `/erp/chat?channel=${channel.id}&msg=${message.id}`,
          priority: 'high',
          channel: 'chat',
          event: 'CHAT_MESSAGE',
          category: 'chat',
          entityType: 'chat_message',
          relatedEntityId: message.id,
          tag: `nx_chat_${channel.id}`,
          kind: 'chat',
          senderId: opts.senderId ?? opts.authorId,
          senderName: autor,
          senderAvatar: message.author?.avatarUrl ?? null,
          threadId: `chat-${channel.id}`,
          threadTitle: directo ? '' : `#${channel.name}`,
          messageId: message.id,
          icon: 'chat',
        }),
      ),
    );
  }

  /** Texto legible del mensaje para el aviso: menciones como @nombre y adjuntos por su tipo, sin emojis. */
  private textoParaAviso(message: { body: string; attachmentUrl: string | null; attachmentName: string | null }) {
    const limpio = this.preview((message.body || '').replace(/\[@([^\]]+)\]\(user:\d+\)/g, '@$1'));
    if (!message.attachmentUrl) return limpio || 'Mensaje nuevo';
    const medio = etiquetaDeMedio(message.attachmentUrl);
    if (medio) return limpio && limpio !== medio ? `${medio} · ${limpio}` : medio;
    const esImagen = /\.(jpe?g|png|gif|webp|heic)(\?|$)/i.test(message.attachmentUrl);
    const adjunto = esImagen
      ? 'Foto'
      : message.attachmentName
        ? `Archivo: ${message.attachmentName}`
        : 'Archivo adjunto';
    const sinEtiqueta = limpio.startsWith('Archivo: ') ? '' : limpio;
    return sinEtiqueta ? `${adjunto} · ${sinEtiqueta}` : adjunto;
  }

  /** Ids mencionados con `[@nombre](user:id)`, sin el autor. */
  private mentionedUserIds(body: string, authorId: number): Set<number> {
    const ids = new Set<number>();
    const re = /\]\(user:(\d+)\)/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(body || ''))) {
      const id = Number(match[1]);
      if (Number.isFinite(id) && id > 0 && id !== authorId) ids.add(id);
    }
    return ids;
  }

  /** Notifica a usuarios mencionados con tokens `[@nombre](user:id)`. */
  private async notifyUserMentions(opts: {
    body: string;
    channelId: number;
    companyId: number;
    /** Canal abierto: también se puede arrobar a quien no ha entrado. */
    abierto: boolean;
    channelName: string;
    messageId: number;
    authorId: number;
    authorName: string;
    /** Mensaje de un carril: solo se avisa a quien lo puede ver. */
    soloA?: Set<number>;
  }) {
    const ids = new Set<number>();
    const re = /\]\(user:(\d+)\)/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(opts.body))) {
      const id = Number(match[1]);
      if (Number.isFinite(id) && id > 0 && id !== opts.authorId && (!opts.soloA || opts.soloA.has(id))) ids.add(id);
    }
    if (ids.size === 0) return;

    // El id viene en el texto: el aviso lleva el mensaje, así que solo sale a quien puede leer la conversación.
    const { channelId } = opts;
    const [personas, retirados] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          id: { in: [...ids] },
          isActive: true,
          ...(opts.abierto ? { companyMemberships: { some: { companyId: opts.companyId } } } : { chatMemberships: { some: { channelId } } }),
        },
        select: { id: true },
      }),
      opts.abierto ? this.prisma.chatMiembroRetirado.findMany({ where: { channelId }, select: { userId: true } }) : [],
    ]);
    const fuera = new Set(retirados.map((r) => r.userId));
    const avisar = personas.map((p) => p.id).filter((id) => !fuera.has(id));

    const preview = this.preview(opts.body).slice(0, 140);
    await Promise.all(
      avisar.map((userId) =>
        this.notifications.createNotification({
          userId,
          type: 'CHAT_MENTION',
          category: 'chat',
          title: `${nombreCorto(opts.authorName) || opts.authorName} te mencionó en #${opts.channelName}`,
          message: preview || 'Te mencionaron en el chat',
          icon: 'mencion',
          triggerUserId: opts.authorId,
          relatedEntityId: opts.messageId,
          entityType: 'chat_message',
          relatedUrl: `/erp/chat?channel=${opts.channelId}&msg=${opts.messageId}`,
          priority: 'normal',
        } as any),
      ),
    );
  }

  async markRead(channelId: number, userId: number, companyId?: number | null) {
    const access = await this.assertChannelAccess(channelId, userId, undefined, companyId);
    if (access.readOnly) return { ok: true };
    // El acceso ya lo dio de alta; si entretanto lo quitaron, marcar leído no lo vuelve a meter.
    await this.prisma.chatChannelMember.updateMany({ where: { channelId, userId }, data: { lastReadAt: new Date() } });
    return { ok: true };
  }

  /** El cliente ya tiene estos mensajes (socket o la lista). No los marca como vistos. */
  async markMessagesDelivered(
    channelId: number,
    userId: number,
    messageIds: number[],
    companyId?: number | null,
  ) {
    return this.recordReceipts(channelId, userId, messageIds, companyId, false);
  }

  /** El usuario abrió la conversación y el mensaje está a la vista. */
  async markMessagesSeen(
    channelId: number,
    userId: number,
    messageIds: number[],
    companyId?: number | null,
  ) {
    return this.recordReceipts(channelId, userId, messageIds, companyId, true);
  }

  /** Autor del mensaje: quién lo vio y quién sigue pendiente. */
  async getMessageReads(messageId: number, userId: number, companyId?: number | null) {
    const message = await this.prisma.chatMessage.findFirst({
      where: {
        id: messageId,
        deletedAt: null,
        ...(companyId != null ? companyWhere(companyId) : {}),
      },
    });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    if (companyId != null) assertCompanyAccess(message, companyId, 'Mensaje');
    if (message.authorId !== userId) {
      throw new ForbiddenException('Solo quien envió el mensaje puede ver quién lo leyó');
    }
    await this.assertChannelAccess(message.channelId, userId, undefined, companyId);
    // Si alguien pasó su mensaje a un carril donde no está, tampoco ve quién hay en ese carril.
    await this.exigirMensajeVisible(message, userId, companyId);
    const audiencia = await this.audienciaDe(message.audienciaId);

    const members = await this.prisma.chatChannelMember.findMany({
      where: {
        channelId: message.channelId,
        userId: audiencia ? { not: userId, in: audiencia.miembros } : { not: userId },
        user: { isActive: true },
      },
      include: { user: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
    const recipientIds = members.map((m) => m.userId);
    const rows = recipientIds.length
      ? await this.prisma.chatMessageRead.findMany({
          where: {
            messageId,
            companyId: message.companyId,
            userId: { in: recipientIds },
          },
          select: { userId: true, readAt: true },
        })
      : [];
    const byUser = new Map(rows.map((row) => [row.userId, row]));
    const seen: Array<{ id: number; nombre: string; avatarUrl: string | null; readAt: Date }> = [];
    const pending: Array<{ id: number; nombre: string; avatarUrl: string | null; delivered: boolean }> = [];
    for (const member of members) {
      const person = {
        id: member.user.id,
        nombre: member.user.nombre,
        avatarUrl: member.user.avatarUrl ?? null,
      };
      const row = byUser.get(member.userId);
      if (row?.readAt) seen.push({ ...person, readAt: row.readAt });
      else pending.push({ ...person, delivered: Boolean(row) });
    }
    seen.sort((a, b) => b.readAt.getTime() - a.readAt.getTime());
    pending.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return { messageId, seen, pending };
  }

  async toggleReaction(
    messageId: number,
    userId: number,
    emoji: string,
    companyId?: number | null,
  ) {
    const clean = (emoji ?? '').trim().slice(0, 32);
    if (!clean) throw new BadRequestException('Emoji inválido');

    const message = await this.prisma.chatMessage.findFirst({
      where: {
        id: messageId,
        deletedAt: null,
        ...(companyId != null ? companyWhere(companyId) : {}),
      },
    });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    if (companyId != null) assertCompanyAccess(message, companyId, 'Mensaje');
    await this.assertChannelAccess(message.channelId, userId, { write: true }, companyId);
    await this.exigirMensajeVisible(message, userId, companyId);

    const existing = await this.prisma.chatMessageReaction.findUnique({
      where: {
        messageId_userId_emoji: { messageId, userId, emoji: clean },
      },
    });

    if (existing) {
      await this.prisma.chatMessageReaction.delete({ where: { id: existing.id } });
    } else {
      await this.prisma.chatMessageReaction.create({
        data: { messageId, userId, emoji: clean },
      });
    }

    const refreshed = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      include: {
        ...messageGraph,
      },
    });
    if (!refreshed) throw new NotFoundException('Mensaje no encontrado');
    const payload = this.serializeMessage(refreshed);
    await this.emitirMensaje(message.channelId, 'chat:message-updated', payload, message.audienciaId);
    return payload;
  }

  async listColleagues(userId: number, q?: string, companyId?: number | null, todos = false) {
    const tenantId = requireCompanyId(companyId);
    const query = (q ?? '').trim();
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        id: { not: userId },
        companyMemberships: { some: { companyId: tenantId } },
        ...(query
          ? {
              OR: [
                { nombre: { contains: query, mode: 'insensitive' } },
                { email: { contains: query, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      // La foto y el puesto: quien elige ve a quién elige (Adam, 06-12: «fotos de los individuos»).
      select: { id: true, nombre: true, email: true, avatarUrl: true, puesto: true },
      orderBy: { nombre: 'asc' },
      take: todos ? 500 : 40,
    });
  }

  async searchMentionables(
    userId: number,
    q: string,
    kind?: 'USER' | 'ACTIVITY' | 'EVIDENCE',
    companyId?: number | null,
  ) {
    const query = (q ?? '').trim().slice(0, 100);
    const tenantId = requireCompanyId(companyId);
    const scope = await this.resolveChatScope(userId, tenantId);
    const scopedUserIds = [userId, ...scope.reportIds];
    const activityScope: Prisma.ActivityWhereInput = scope.isOmniscient
      ? {}
      : {
          OR: [
            { responsableId: { in: scopedUserIds } },
            { creadoPorId: { in: scopedUserIds } },
          ],
        };

    // Quién ve qué (20-11-2026): las evidencias, solo de quien busca y su gente hacia abajo
    // (dirección general, todas).
    const autoresEvidencia =
      scope.isOmniscient || !this.visibilidad || !(await this.visibilidad.activas())
        ? null
        : [userId, ...(await this.visibilidad.bajoMiMando({ id: userId }, tenantId))];

    const [users, activities, evidences] = await Promise.all([
      !kind || kind === 'USER'
        ? this.prisma.user.findMany({
            where: {
              isActive: true,
              companyMemberships: { some: { companyId: tenantId } },
              ...(query
                ? {
                    OR: [
                      { nombre: { contains: query, mode: 'insensitive' as const } },
                      { email: { contains: query, mode: 'insensitive' as const } },
                    ],
                  }
                : {}),
            },
            select: { id: true, nombre: true, email: true },
            orderBy: { nombre: 'asc' },
            take: 20,
          })
        : Promise.resolve([]),
      !kind || kind === 'ACTIVITY'
        ? this.prisma.activity.findMany({
            where: {
              deletedAt: null,
              AND: [
                activityScope,
                ...(query
                  ? [
                      {
                        OR: [
                          { anNumber: { contains: query, mode: 'insensitive' as const } },
                          { titulo: { contains: query, mode: 'insensitive' as const } },
                          { estatus: { contains: query, mode: 'insensitive' as const } },
                        ],
                      },
                    ]
                  : []),
              ],
            },
            select: { id: true, anNumber: true, titulo: true, estatus: true },
            orderBy: { fechaAsignacion: 'desc' },
            take: 20,
          })
        : Promise.resolve([]),
      !kind || kind === 'EVIDENCE'
        ? this.prisma.evidence.findMany({
            where: {
              actividad: activityScope,
              ...(autoresEvidencia ? { userId: { in: autoresEvidencia } } : {}),
              ...(query
                ? {
                    OR: [
                      { tipoEvidencia: { contains: query, mode: 'insensitive' as const } },
                      { comentarios: { contains: query, mode: 'insensitive' as const } },
                      {
                        actividad: {
                          AND: [
                            activityScope,
                            {
                              OR: [
                                { anNumber: { contains: query, mode: 'insensitive' as const } },
                                { titulo: { contains: query, mode: 'insensitive' as const } },
                              ],
                            },
                          ],
                        },
                      },
                    ],
                  }
                : {}),
            },
            select: {
              id: true,
              tipoEvidencia: true,
              estatus: true,
              actividadId: true,
              actividad: { select: { anNumber: true, titulo: true } },
            },
            orderBy: { subidoEn: 'desc' },
            take: 20,
          })
        : Promise.resolve([]),
    ]);

    return [
      ...users.map((u) => ({
        kind: 'USER' as const,
        id: u.id,
        label: u.nombre,
        subtitle: u.email,
      })),
      ...activities.map((a) => ({
        kind: 'ACTIVITY' as const,
        id: a.id,
        label: `${a.anNumber} · ${a.titulo}`,
        subtitle: a.estatus,
        href: appUrls.erpActividad(a.id),
      })),
      ...evidences.map((e) => ({
        kind: 'EVIDENCE' as const,
        id: e.id,
        label: `Evidencia #${e.id} · ${e.tipoEvidencia}`,
        subtitle: `${e.actividad.anNumber} · ${e.actividad.titulo} · ${e.estatus}`,
        // `?evidencia=` deja que la tarjeta de la liga muestre esa evidencia y no toda la actividad.
        href: `${appUrls.erpActividadEvidencias(e.actividadId)}?evidencia=${e.id}`,
      })),
    ];
  }

  async editMessage(
    messageId: number,
    userId: number,
    body: string,
    companyId?: number | null,
  ) {
    const clean = (body ?? '').trim();
    if (!clean) throw new BadRequestException('El mensaje no puede estar vacío');
    if (clean.length > 8000) throw new BadRequestException('Mensaje demasiado largo');

    const message = await this.prisma.chatMessage.findFirst({
      where: {
        id: messageId,
        deletedAt: null,
        ...(companyId != null ? companyWhere(companyId) : {}),
      },
    });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    if (companyId != null) assertCompanyAccess(message, companyId, 'Mensaje');
    if (message.asistente) throw new ForbiddenException('Las respuestas del asistente no se editan');
    if (message.kind === ChatMessageKind.SYSTEM) throw new ForbiddenException('Los avisos del grupo no se editan');
    if (message.authorId !== userId) throw new ForbiddenException('Solo puedes editar tus mensajes');
    const editDeadline = message.createdAt.getTime() + 60 * 60 * 1000;
    if (Date.now() > editDeadline) {
      throw new ForbiddenException('Los mensajes solo se pueden editar durante la primera hora');
    }
    await this.assertChannelAccess(message.channelId, userId, { write: true }, companyId);
    await this.exigirMensajeVisible(message, userId, companyId);

    const updated = await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { body: clean, editedAt: new Date() },
      include: {
        ...messageGraph,
      },
    });

    if (!updated.parentId) {
      const latest = await this.prisma.chatMessage.findFirst({
        where: { channelId: updated.channelId, deletedAt: null, parentId: null },
        orderBy: { createdAt: 'desc' },
      });
      if (latest?.id === updated.id && updated.audienciaId == null) {
        await this.prisma.chatChannel.update({
          where: { id: updated.channelId },
          data: { lastMessagePreview: this.preview(clean) },
        });
      }
    }

    const payload = this.serializeMessage(updated);
    await this.emitirMensaje(updated.channelId, 'chat:message-updated', payload, updated.audienciaId);
    return payload;
  }

  /** El mensaje, su sala y el carril destino, si esta persona puede pasarlo ahí. */
  private async paraPasarDeCarril(messageId: number, userId: number, audienciaId: unknown, companyId?: number | null) {
    const cid = requireCompanyId(companyId);
    const message = await this.prisma.chatMessage.findFirst({ where: { id: messageId, deletedAt: null, companyId: cid } });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    const { channel } = await this.assertChannelAccess(message.channelId, userId, { write: true }, cid);
    await this.exigirMensajeVisible(message, userId, cid);
    if (!esSlugDeSala(channel.slug)) throw new BadRequestException('Este chat no tiene carriles');
    if (message.kind === ChatMessageKind.SYSTEM) throw new BadRequestException('Los avisos del grupo no se pasan de carril');
    if (message.parentId) throw new BadRequestException('Una respuesta va con su mensaje. Pasa el mensaje principal del hilo.');
    const destinoId = Number(audienciaId);
    const destino = Number.isInteger(destinoId) && destinoId > 0 ? await this.audienciaDe(destinoId) : null;
    if (!destino || destino.channelId !== message.channelId) throw new BadRequestException('Ese carril no es de este canal');
    if (destino.id === message.audienciaId) throw new BadRequestException('El mensaje ya está en ese carril');
    if (!destino.miembros.includes(userId) && !(await this.veTodoElChat(userId, channel.companyId))) {
      throw new ForbiddenException('No estás en ese carril');
    }
    return { cid, message, channel, destino, modo: modoDePase(message, destino) };
  }

  /**
   * Qué pasaría al pasar el mensaje a otro carril (`pasar-de-carril.ts`): si se mueve o sale una copia y con qué texto.
   * Para un carril que ve el cliente, la IA propone la redacción; si no está o su texto no sirve, va el original.
   * No escribe nada.
   */
  async proponerPase(messageId: number, userId: number, audienciaId: unknown, companyId?: number | null) {
    const { cid, message, destino, modo } = await this.paraPasarDeCarril(messageId, userId, audienciaId, companyId);
    const original = sinMenciones(textoDeCopia(message, destino));
    let texto = original;
    let via: 'ia' | 'original' | 'interno' = 'original';
    if (destino.externa && !message.portalAutor && sePuedeProponer(original)) {
      try {
        const claude = this.moduleRef?.get(ClaudeService, { strict: false }) ?? null;
        if (claude?.disponible()) {
          const r = await claude.json<{ hayAlgoParaElCliente?: unknown; texto?: unknown }>({ ...peticionParaCliente(original), proceso: 'chat-pasar-carril', companyId: cid });
          const propuesta = revisarPropuesta(r.datos?.texto, original);
          if (r.datos?.hayAlgoParaElCliente === false) {
            // Es del equipo: se dice, y el texto queda vacío para que nadie lo mande sin querer.
            texto = '';
            via = 'interno';
          } else if (propuesta) {
            texto = propuesta;
            via = 'ia';
          }
        }
      } catch (error) {
        this.logger.warn(`[chat-pasar-carril] sin IA, va el texto original: ${error instanceof Error ? error.message : 'error'}`);
      }
    }
    return {
      modo,
      via,
      texto,
      original,
      adjunto: message.attachmentUrl ? (message.attachmentName ?? 'Archivo') : null,
      motivos: destino.externa ? revisarParaCliente(texto) : [],
    };
  }

  /** Pasa el mensaje: lo mueve con sus respuestas, o publica una copia con el texto que la persona revisó. */
  async pasarDeCarril(
    messageId: number,
    userId: number,
    input: { audienciaId?: unknown; texto?: unknown; conAdjunto?: unknown; confirmarGuardia?: unknown },
    companyId?: number | null,
  ) {
    const { cid, message, channel, destino, modo } = await this.paraPasarDeCarril(messageId, userId, input?.audienciaId, companyId);
    if (modo === 'copia') {
      const texto = typeof input.texto === 'string' ? input.texto : null;
      // Al cliente solo sale lo que alguien vio escrito: sin texto revisado no se manda el interno por omisión.
      if (texto == null && destino.externa) throw new BadRequestException('Revisa el texto antes de mandarlo al cliente');
      const lleva = input.conAdjunto === true && Boolean(message.attachmentUrl);
      const mensaje = await this.postMessage(
        message.channelId,
        userId,
        {
          body: texto ?? textoDeCopia(message, destino),
          audienciaId: destino.id,
          attachmentUrl: lleva ? message.attachmentUrl : null,
          attachmentName: lleva ? message.attachmentName : null,
          duracionMs: lleva ? message.duracionMs : null,
          confirmarGuardia: input.confirmarGuardia === true,
        },
        cid,
      );
      return { modo, mensaje };
    }

    const origen = await this.audienciaDe(message.audienciaId);
    // Condicionado al carril de origen: si alguien más lo movió mientras tanto, no se pisa.
    const updated = await this.prisma.$transaction(async (tx) => {
      const movido = await tx.chatMessage.updateMany({
        where: { id: message.id, companyId: cid, deletedAt: null, audienciaId: message.audienciaId },
        data: { audienciaId: destino.id },
      });
      if (movido.count !== 1) throw new ConflictException('Alguien ya movió o borró este mensaje');
      await tx.chatMessage.updateMany({ where: { parentId: message.id, companyId: cid }, data: { audienciaId: destino.id } });
      return tx.chatMessage.findUniqueOrThrow({ where: { id: message.id }, include: { ...messageGraph } });
    });

    const ultimo = await this.prisma.chatMessage.findFirst({
      where: { channelId: message.channelId, deletedAt: null, parentId: null, companyId: cid },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (ultimo?.id === message.id) {
      await this.prisma.chatChannel.update({
        where: { id: message.channelId },
        data: { lastMessagePreview: this.preview(vistaPreviaPublica(updated.body, destino.id, destino.nombre)) },
      });
    }

    const mensaje = this.serializeMessage(updated);
    const delCanal = (
      await this.prisma.chatChannelMember.findMany({
        where: { channelId: message.channelId, user: { isActive: true } },
        select: { userId: true },
      })
    ).map((m) => m.userId);
    const antes = new Set(destinatariosDeAudiencia(delCanal, origen));
    const ahora = new Set(destinatariosDeAudiencia(delCanal, destino));
    const retiro = { id: message.id, channelId: message.channelId, parentId: null, authorId: mensaje.authorId, createdAt: message.createdAt.toISOString() };
    for (const uid of antes) {
      if (ahora.has(uid) || (await this.veTodoElChat(uid, channel.companyId))) {
        this.realtime.emitToUser(uid, 'chat:message-updated', mensaje);
      } else {
        this.realtime.emitToUser(uid, 'chat:message-deleted', retiro);
        this.realtime.emitToUser(uid, 'chat:message:deleted', retiro);
      }
    }
    const nuevos = new Set([...ahora].filter((uid) => !antes.has(uid)));
    for (const uid of nuevos) this.realtime.emitToUser(uid, 'chat:message', mensaje);
    if (nuevos.size) {
      void this.pushNewMessage({
        channel,
        message: updated,
        authorId: updated.authorId,
        excluir: new Set([userId]),
        soloA: nuevos,
      }).catch(() => undefined);
    }
    return { modo, mensaje };
  }

  async updateTopic(
    channelId: number,
    userId: number,
    topic: string,
    companyId?: number | null,
  ) {
    await this.assertChannelAccess(channelId, userId, { write: true }, companyId);
    const clean = (topic ?? '').trim().slice(0, 500);
    const channel = await this.prisma.chatChannel.update({
      where: { id: channelId },
      data: { topic: clean || null },
    });
    this.realtime.emitToRoom(this.room(channelId), 'chat:channel-updated', {
      id: channelId,
      topic: channel.topic,
    });
    return this.getChannel(channelId, userId, companyId);
  }

  async addMember(
    channelId: number,
    userId: number,
    targetUserId: number,
    companyId?: number | null,
  ) {
    const access = await this.assertChannelAccess(channelId, userId, { write: true }, companyId);
    if (
      access.channel.kind !== ChatChannelKind.PUBLIC &&
      access.channel.kind !== ChatChannelKind.PRIVATE
    ) {
      throw new BadRequestException('A un mensaje directo no se agrega a nadie: crea un grupo');
    }
    const quien = { id: userId, rol: access.channel.members[0]?.role ?? null, direccion: false, soloLectura: access.readOnly };
    if (!puedeAgregar(access.channel, quien)) throw new ForbiddenException('Aquí la gente entra y sale desde el cliente o el proyecto');
    const tenantId = requireCompanyId(companyId);
    const target = await this.prisma.user.findFirst({
      where: {
        id: targetUserId,
        isActive: true,
        companyMemberships: { some: { companyId: tenantId } },
      },
      select: { id: true, nombre: true },
    });
    if (!target) throw new NotFoundException('Usuario no encontrado');

    const alta = await this.conGenteApartada(channelId, async (tx) => {
      await tx.chatMiembroRetirado.deleteMany({ where: { channelId, userId: targetUserId } });
      return tx.chatChannelMember.createMany({ data: [{ channelId, userId: targetUserId, role: 'member' }], skipDuplicates: true });
    });
    // Quien ya estaba no deja un segundo aviso (doble toque, dos personas a la vez).
    if (alta.count > 0) await this.avisoDelGrupo(access.channel, userId, (yo) => avisoAgregado(yo, nombreCorto(target.nombre) || target.nombre));

    this.realtime.emitToRoom(this.room(channelId), 'chat:members-changed', { channelId });
    this.realtime.emitToUser(targetUserId, 'chat:members-changed', { channelId });
    return this.getChannel(channelId, userId, companyId);
  }

  /** Quitar a alguien del grupo. No vuelve a verlo ni a entrar hasta que lo agreguen otra vez; sus mensajes se quedan. */
  async quitarMiembro(channelId: number, userId: number, quitadoId: number, companyId?: number | null) {
    const access = await this.assertChannelAccess(channelId, userId, undefined, companyId);
    const channel = access.channel;
    const quitado = await this.prisma.chatChannelMember.findFirst({
      where: { channelId, userId: quitadoId },
      select: { role: true, user: { select: { nombre: true } } },
    });
    // Segundo toque, o alguien más lo quitó antes: ya está hecho.
    if (!quitado) return this.getChannel(channelId, userId, companyId);
    const quien = {
      id: userId,
      rol: channel.members[0]?.role ?? null,
      direccion: await this.veTodoElChat(userId, channel.companyId),
      soloLectura: access.readOnly,
    };
    const motivo = motivoParaNoQuitar(channel, quien, { id: quitadoId, rol: quitado.role });
    if (motivo) throw new ForbiddenException(motivo);

    const baja = await this.conGenteApartada(channelId, async (tx) => {
      await tx.chatMiembroRetirado.createMany({
        data: [{ companyId: channel.companyId, channelId, userId: quitadoId, retiradoPorId: userId }],
        skipDuplicates: true,
      });
      return tx.chatChannelMember.deleteMany({ where: { channelId, userId: quitadoId } });
    });
    // Primero deja de recibir en vivo; después se avisa a los que siguen.
    this.realtime.sacarDeSala(quitadoId, this.room(channelId));
    if (baja.count > 0) {
      await this.avisoDelGrupo(channel, userId, (yo) => avisoQuitado(yo, nombreCorto(quitado.user.nombre) || quitado.user.nombre));
    }
    this.realtime.emitToRoom(this.room(channelId), 'chat:members-changed', { channelId });
    this.realtime.emitToUser(quitadoId, 'chat:members-changed', { channelId, retirado: true });
    return this.getChannel(channelId, userId, companyId);
  }

  /** El renglón gris de la conversación: «Ana agregó a Luis». Sin aviso al teléfono y sin contar como no leído. */
  private async avisoDelGrupo(channel: { id: number; companyId: number }, actorId: number, texto: (actor: string) => string) {
    const actor = await this.prisma.user.findUnique({ where: { id: actorId }, select: { nombre: true } });
    const body = texto(nombreCorto(actor?.nombre ?? '') || actor?.nombre || 'Alguien');
    const message = await this.prisma.chatMessage.create({
      data: { channelId: channel.id, authorId: actorId, kind: ChatMessageKind.SYSTEM, body, companyId: channel.companyId },
      include: { ...messageGraph },
    });
    await this.prisma.chatChannel.update({
      where: { id: channel.id },
      data: { lastMessageAt: message.createdAt, lastMessagePreview: this.preview(body) },
    });
    this.realtime.emitToRoom(this.room(channel.id), 'chat:message', { ...this.serializeMessage(message), receipt: null });
  }

  /** Lo que se ha compartido: respeta los carriles igual que la conversación. */
  async compartido(channelId: number, userId: number, opts: { tipo?: string; beforeId?: number }, companyId?: number | null) {
    const tipo = (opts.tipo ?? 'fotos') as TipoCompartido;
    if (!TIPOS_COMPARTIDO.includes(tipo)) throw new BadRequestException('Elige fotos, links o archivos');
    const access = await this.assertChannelAccess(channelId, userId, undefined, companyId);
    const visibles: Prisma.ChatMessageWhereInput[] = [
      { channelId, deletedAt: null, kind: { not: ChatMessageKind.SYSTEM } },
      await this.filtroPara(userId, access.channel.companyId),
    ];
    const antes = opts.beforeId != null && Number.isInteger(opts.beforeId) ? [{ id: { lt: opts.beforeId } }] : [];
    const LOTE = 60;
    const [filas, ...totales] = await Promise.all([
      this.prisma.chatMessage.findMany({
        where: { AND: [...visibles, filtroCompartido(tipo), ...antes] },
        select: {
          id: true, parentId: true, body: true, attachmentUrl: true, attachmentName: true, createdAt: true,
          asistente: true, portalAutor: true, author: { select: { id: true, nombre: true } },
        },
        orderBy: { id: 'desc' },
        take: LOTE,
      }),
      ...TIPOS_COMPARTIDO.map((t) => this.prisma.chatMessage.count({ where: { AND: [...visibles, filtroCompartido(t)] } })),
    ]);
    return {
      tipo,
      conteos: Object.fromEntries(TIPOS_COMPARTIDO.map((t, i) => [t, totales[i]])) as Record<TipoCompartido, number>,
      hasMore: filas.length === LOTE,
      items: filas.map((m) => ({
        id: m.id,
        parentId: m.parentId,
        createdAt: m.createdAt,
        autor: m.asistente ? NOMBRE_ASISTENTE : m.portalAutor ?? m.author.nombre,
        clase: tipo === 'links' ? ('link' as const) : claseDeAdjunto(m.attachmentName, m.attachmentUrl),
        url: tipo === 'links' ? null : m.attachmentUrl,
        nombre: tipo === 'links' ? null : m.attachmentName,
        links: tipo === 'links' ? linksDelMensaje(m.body) : [],
      })),
    };
  }

  /**
   * Personas para la @. En un grupo cerrado o un directo, solo quien está; en un canal abierto también el resto de la
   * empresa, marcado, porque puede entrar a leerlo. A quien se quitó del canal no se le arroba.
   */
  async mencionables(channelId: number, userId: number, companyId?: number | null) {
    const access = await this.assertChannelAccess(channelId, userId, undefined, companyId);
    const channel = access.channel;
    const abierto = channel.kind === ChatChannelKind.PUBLIC;
    const personas = await this.prisma.user.findMany({
      where: {
        isActive: true,
        id: { not: userId },
        ...(abierto
          ? { companyMemberships: { some: { companyId: channel.companyId } } }
          : { chatMemberships: { some: { channelId } } }),
      },
      select: { id: true, nombre: true, puesto: true, avatarUrl: true, chatMemberships: { where: { channelId }, select: { id: true } } },
      orderBy: { nombre: 'asc' },
      take: 500,
    });
    const fuera = abierto
      ? new Set((await this.prisma.chatMiembroRetirado.findMany({ where: { channelId }, select: { userId: true } })).map((r) => r.userId))
      : new Set<number>();
    return personas
      .filter((p) => !fuera.has(p.id))
      .map((p) => ({ id: p.id, nombre: p.nombre, puesto: p.puesto?.trim() || null, avatarUrl: p.avatarUrl ?? null, enGrupo: p.chatMemberships.length > 0 }))
      .sort((a, b) => Number(b.enGrupo) - Number(a.enGrupo));
  }

  /** Los mensajes donde me arrobaron, en conversaciones que sigo viendo. */
  async misMenciones(userId: number, companyId?: number | null, beforeId?: number) {
    const cid = await this.resolveUserCompanyId(userId, companyId);
    const LOTE = 30;
    const filas = await this.prisma.chatMessage.findMany({
      where: {
        companyId: cid,
        deletedAt: null,
        authorId: { not: userId },
        body: { contains: `](user:${userId})` },
        channel: {
          isArchived: false,
          kind: { not: ChatChannelKind.DOCUMENT },
          OR: [this.canalAbiertoPara(userId), { members: { some: { userId } } }],
        },
        AND: [await this.filtroPara(userId, cid), ...(beforeId != null && Number.isInteger(beforeId) ? [{ id: { lt: beforeId } }] : [])],
      },
      include: {
        ...messageGraph,
        channel: {
          select: {
            id: true, name: true, kind: true, slug: true,
            members: { where: { userId: { not: userId } }, take: 1, select: { user: { select: { nombre: true } } } },
          },
        },
      },
      orderBy: { id: 'desc' },
      take: LOTE,
    });
    return {
      hasMore: filas.length === LOTE,
      messages: filas.map((m) => {
        const { members, ...canal } = m.channel;
        const nombre = canal.kind === ChatChannelKind.DIRECT ? members[0]?.user.nombre ?? canal.name : canal.name;
        return { ...this.serializeMessage(m), channel: { ...canal, name: nombre } };
      }),
    };
  }

  async leaveChannel(channelId: number, userId: number, companyId?: number | null) {
    const channel =
      companyId != null
        ? await this.prisma.chatChannel.findFirst({
            where: { id: channelId, ...companyWhere(companyId) },
          })
        : await this.prisma.chatChannel.findUnique({ where: { id: channelId } });
    if (companyId != null) assertCompanyAccess(channel, companyId, 'Canal');
    if (!channel) throw new NotFoundException('Canal no encontrado');
    if (channel.kind === ChatChannelKind.DIRECT) {
      throw new BadRequestException('No puedes salir de un mensaje directo');
    }
    if (channel.slug === 'general' || channel.slug === 'anuncios') {
      throw new BadRequestException('No puedes salir de un canal general de la organización');
    }
    const baja = await this.prisma.chatChannelMember.deleteMany({ where: { channelId, userId } });
    this.realtime.sacarDeSala(userId, this.room(channelId));
    if (baja.count > 0) await this.avisoDelGrupo(channel, userId, avisoSalio);
    this.realtime.emitToRoom(this.room(channelId), 'chat:members-changed', { channelId });
    return { ok: true };
  }

  async setChannelMuted(
    channelId: number,
    userId: number,
    muted: boolean,
    companyId?: number | null,
  ) {
    const access = await this.assertChannelAccess(channelId, userId, undefined, companyId);
    if (access.supervised || access.readOnly) {
      throw new ForbiddenException('No puedes silenciar una conversación en solo lectura');
    }
    const mutedUntil = muted ? new Date('2099-12-31T00:00:00.000Z') : null;
    await this.prisma.chatChannelMember.updateMany({ where: { channelId, userId }, data: { mutedUntil } });
    return this.getChannel(channelId, userId, companyId);
  }

  async listPinnedMessages(channelId: number, userId: number, companyId?: number | null) {
    const access = await this.assertChannelAccess(channelId, userId, undefined, companyId);
    const rows = await this.prisma.chatMessage.findMany({
      where: {
        channelId,
        deletedAt: null,
        pinnedAt: { not: null },
        AND: [await this.filtroPara(userId, access.channel.companyId)],
      },
      include: {
        ...messageGraph,
      },
      orderBy: { pinnedAt: 'desc' },
      take: 50,
    });
    return { messages: rows.map((m) => this.serializeMessage(m)) };
  }

  async togglePin(messageId: number, userId: number, companyId?: number | null) {
    const message = await this.prisma.chatMessage.findFirst({
      where: {
        id: messageId,
        deletedAt: null,
        ...(companyId != null ? companyWhere(companyId) : {}),
      },
    });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    if (message.kind === ChatMessageKind.SYSTEM) throw new BadRequestException('Los avisos del grupo no se fijan');
    if (companyId != null) assertCompanyAccess(message, companyId, 'Mensaje');
    await this.assertChannelAccess(message.channelId, userId, { write: true }, companyId);
    await this.exigirMensajeVisible(message, userId, companyId);

    const updated = await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: message.pinnedAt
        ? { pinnedAt: null, pinnedById: null }
        : { pinnedAt: new Date(), pinnedById: userId },
      include: {
        ...messageGraph,
      },
    });

    const payload = this.serializeMessage(updated);
    await this.emitirMensaje(message.channelId, 'chat:message-updated', payload, message.audienciaId);
    return payload;
  }

  /**
   * Borrado lógico de un mensaje.
   *
   * Christian (usuario 1) borra cualquier mensaje de la empresa: no exige ser el autor ni miembro del canal, vale en
   * canales y en DM de su empresa. Cualquier otra persona borra SOLO los suyos, durante las primeras 24 horas, y
   * siendo todavía miembro del canal (misma puerta que enviar y editar); las respuestas del asistente no se borran.
   * Si no, 403.
   *
   * El texto queda en la base (`deletedAt` + `deletedById`); las lecturas filtran `deletedAt: null`, así que
   * desaparece de la lista, de los fijados, de la búsqueda y del contador de no leídos. Las respuestas que lo
   * citaban reciben `replyTo` = «Mensaje eliminado», sin el cuerpo original. Se quita el pin en la misma escritura.
   * El aviso en vivo es `chat:message-deleted` (el que ya escuchan web, iOS y Android) y también
   * `chat:message:deleted`, a la sala de la empresa (una sola vez por socket).
   */
  async deleteMessage(messageId: number, userId: number, companyId?: number | null) {
    const esCeo = puedeEliminarMensajesDeChat(userId);
    const cid = requireCompanyId(companyId);
    const message = await this.prisma.chatMessage.findFirst({
      where: {
        id: messageId,
        deletedAt: null,
        companyId: cid,
      },
    });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    assertCompanyAccess(message, cid, 'Mensaje');
    // Un aviso («Ana quitó a Luis») es la constancia de lo que pasó: quien lo provocó no lo puede desaparecer.
    if (!esCeo && message.kind === ChatMessageKind.SYSTEM) throw new ForbiddenException('Los avisos del grupo no se eliminan');
    if (!esCeo) {
      const motivo = motivoParaNoEliminarPropio(message, userId);
      if (motivo) throw new ForbiddenException(motivo);
      await this.assertChannelAccess(message.channelId, userId, { write: true }, cid);
    }

    const now = new Date();
    const updated = await this.prisma.chatMessage.update({
      where: { id: message.id },
      data: {
        deletedAt: now,
        deletedById: userId,
        pinnedAt: null,
        pinnedById: null,
      },
    });
    if (!updated) throw new NotFoundException('Mensaje no encontrado');

    let lastMessagePreview: string | null | undefined;
    let lastMessageAt: string | null | undefined;
    if (!message.parentId) {
      const latest = await this.prisma.chatMessage.findFirst({
        where: {
          channelId: message.channelId,
          deletedAt: null,
          parentId: null,
          companyId: cid,
        },
        orderBy: { createdAt: 'desc' },
        select: { body: true, createdAt: true, audienciaId: true, audiencia: { select: { nombre: true } } },
      });
      lastMessagePreview = latest ? this.preview(vistaPreviaPublica(latest.body, latest.audienciaId, latest.audiencia?.nombre)) : null;
      lastMessageAt = latest?.createdAt ? latest.createdAt.toISOString() : null;
      await this.prisma.chatChannel.update({
        where: { id: message.channelId },
        data: {
          lastMessagePreview,
          lastMessageAt: latest?.createdAt ?? null,
        },
      });
    }

    const payload = {
      id: message.id,
      channelId: message.channelId,
      parentId: message.parentId,
      authorId: message.authorId,
      createdAt: message.createdAt.toISOString(),
      ...(message.parentId
        ? {}
        : {
            lastMessagePreview: lastMessagePreview ?? null,
            lastMessageAt: lastMessageAt ?? null,
          }),
    };
    this.realtime.emitToCompany(cid, 'chat:message-deleted', payload);
    this.realtime.emitToCompany(cid, 'chat:message:deleted', payload);
    return { ok: true, ...payload };
  }

  async searchMessages(userId: number, q: string, channelId?: number, companyId?: number | null) {
    const query = (q ?? '').trim();
    if (query.length < 2) return { messages: [] };
    if (channelId) await this.assertChannelAccess(channelId, userId, undefined, companyId);

    const scope = await this.resolveChatScope(userId, companyId);
    const where: Prisma.ChatChannelWhereInput = {
      isArchived: false,
      kind: { not: ChatChannelKind.DOCUMENT },
    };
    if (!scope.isOmniscient) where.OR = this.conversacionesDe(userId, scope.reportIds);

    const accessible = channelId
      ? [{ id: channelId }]
      : await this.prisma.chatChannel.findMany({
          where,
          select: { id: true },
          take: 200,
        });

    const ids = accessible.map((c) => c.id);
    if (!ids.length) return { messages: [] };

    const rows = await this.prisma.chatMessage.findMany({
      where: {
        channelId: { in: ids },
        deletedAt: null,
        body: { contains: query, mode: 'insensitive' },
        AND: [await this.filtroPara(userId, companyId ?? null, scope.isOmniscient)],
      },
      include: {
        ...messageGraph,
        channel: { select: { id: true, name: true, kind: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    return {
      messages: rows.map((m) => ({
        ...this.serializeMessage(m),
        channel: m.channel,
      })),
    };
  }

  /**
   * Registra entrega o lectura sin `upsert({ messageId_userId })`.
   * Esa llave no lleva companyId y el middleware la aplana; findMany + createMany
   * con companyId explícito sí pasan el aislamiento.
   */
  private async recordReceipts(
    channelId: number,
    userId: number,
    messageIds: number[],
    companyId: number | null | undefined,
    seen: boolean,
  ) {
    const access = await this.assertChannelAccess(channelId, userId, undefined, companyId);
    if (access.readOnly) return { ok: true, updated: 0 };
    const cid = access.channel.companyId;
    if (companyId != null) assertCompanyAccess(access.channel, companyId, 'Canal');
    if (!Array.isArray(messageIds)) {
      throw new BadRequestException('messageIds debe ser una lista');
    }

    const ids = [...new Set(messageIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))].slice(
      0,
      100,
    );
    if (!ids.length) return { ok: true, updated: 0 };

    const messages = await this.prisma.chatMessage.findMany({
      where: {
        id: { in: ids },
        channelId,
        deletedAt: null,
        authorId: { not: userId },
        companyId: cid,
        AND: [await this.filtroPara(userId, cid)],
      },
      select: { id: true, authorId: true },
    });
    const validIds = messages.map((m) => m.id);
    if (!validIds.length) return { ok: true, updated: 0 };

    const now = new Date();
    const existing = await this.prisma.chatMessageRead.findMany({
      where: { userId, companyId: cid, messageId: { in: validIds } },
      select: { messageId: true },
    });
    const have = new Set(existing.map((row) => row.messageId));
    const missing = validIds.filter((id) => !have.has(id));
    let changed = 0;
    if (missing.length) {
      const created = await this.prisma.chatMessageRead.createMany({
        data: missing.map((messageId) => ({
          messageId,
          userId,
          readAt: seen ? now : null,
          companyId: cid,
        })),
        skipDuplicates: true,
      });
      changed += created.count ?? 0;
    }
    if (seen) {
      const updated = await this.prisma.chatMessageRead.updateMany({
        where: { userId, companyId: cid, messageId: { in: validIds }, readAt: null },
        data: { readAt: now },
      });
      changed += updated.count ?? 0;
      await this.prisma.chatChannelMember.updateMany({
        where: { channelId, userId },
        data: { lastReadAt: now },
      });
    }
    if (changed > 0) {
      await this.emitReceipts(channelId, cid, messages);
    }
    return { ok: true, updated: changed };
  }

  private async presentMessages<T extends { id: number; authorId: number }>(
    rows: T[],
    viewerId: number,
    channelId: number,
    companyId: number,
  ) {
    const serialized = rows.map((row) => this.serializeMessage(row as never));
    const mineIds = serialized.filter((m) => m.authorId === viewerId).map((m) => m.id);
    if (!mineIds.length) {
      return serialized.map((m) => ({ ...m, receipt: null as ChatReceipt | null }));
    }
    const members = await this.prisma.chatChannelMember.findMany({
      where: { channelId, user: { isActive: true } },
      select: { userId: true },
    });
    const recipients = members.map((m) => m.userId).filter((id) => id !== viewerId);
    const receipts = await this.loadReceipts(mineIds, recipients, companyId);
    const byId = new Map(receipts.map((receipt) => [receipt.messageId, receipt]));
    return serialized.map((m) => ({
      ...m,
      receipt: m.authorId === viewerId ? (byId.get(m.id) ?? null) : null,
    }));
  }

  private async loadReceipts(messageIds: number[], recipientIds: number[], companyId: number) {
    if (!messageIds.length) return [];
    const rows = recipientIds.length
      ? await this.prisma.chatMessageRead.findMany({
          where: {
            companyId,
            messageId: { in: messageIds },
            userId: { in: recipientIds },
          },
          select: { messageId: true, userId: true, readAt: true },
        })
      : [];
    return buildReceipts(messageIds, recipientIds, rows);
  }

  private async emitReceipts(
    channelId: number,
    companyId: number,
    messages: Array<{ id: number; authorId: number }>,
  ) {
    const byAuthor = new Map<number, number[]>();
    for (const message of messages) {
      const list = byAuthor.get(message.authorId) ?? [];
      list.push(message.id);
      byAuthor.set(message.authorId, list);
    }
    const members = await this.prisma.chatChannelMember.findMany({
      where: { channelId, user: { isActive: true } },
      select: { userId: true },
    });
    const memberIds = members.map((m) => m.userId);
    for (const [authorId, messageIds] of byAuthor) {
      const recipients = memberIds.filter((id) => id !== authorId);
      const receipts = await this.loadReceipts(messageIds, recipients, companyId);
      this.realtime.emitToUser(authorId, 'chat:receipt', { channelId, receipts });
    }
  }

  async saveAttachment(file: UploadedChatFile, duracionMsCrudo?: unknown) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Archivo vacío o inválido');
    }
    const duracion = leerDuracionMs(duracionMsCrudo);
    if (!duracion.ok) throw new BadRequestException(duracion.error);
    if (file.size > 20 * 1024 * 1024) {
      throw new BadRequestException('El archivo excede el límite de 20 MB');
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (BLOCKED_ATTACHMENT_EXT.has(ext)) {
      throw new BadRequestException('Tipo de archivo no permitido');
    }

    const uploadDir = resolveUploadsDir('chat');
    await fs.mkdir(uploadDir, { recursive: true });

    const safeBase = file.originalname
      .replace(/[^a-zA-Z0-9._-]/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 100);
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeBase || 'archivo'}`;
    const filepath = path.join(uploadDir, filename);
    await fs.writeFile(filepath, file.buffer);

    return {
      url: `/uploads/chat/${filename}`,
      name: file.originalname,
      mime: file.mimetype,
      size: file.size,
      // Se devuelve para que el cliente la mande al crear el mensaje; solo cuenta si el archivo es un audio.
      duracionMs: esAdjuntoDeAudio(file.originalname) ? duracion.valor : null,
    };
  }
}
