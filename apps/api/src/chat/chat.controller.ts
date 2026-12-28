import {
  BadRequestException,
  ForbiddenException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { revisarParaCliente } from './guardia-cliente.js';
import { ChatService } from './chat.service.js';
import { leerDuracionMs } from './nota-de-voz.js';
import { StickersService } from './stickers.service.js';
import { VideosChatService } from './videos-chat.service.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { RbacGuard } from '../common/rbac.guard.js';
import { LigasService, type ActorLiga } from './ligas/ligas.service.js';
import { TIPO_DE_KIND } from './ligas/ligas.js';

type MulterFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

@Controller('chat')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard, RbacGuard)
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly ligas: LigasService,
    private readonly stickers: StickersService,
    private readonly videos: VideosChatService,
  ) {}

  @Get('channels')
  listChannels(@CurrentUser() user: { id: number }, @CurrentCompanyId() companyId: number | null) {
    return this.chat.listChannels(user.id, companyId);
  }

  /** Insignia del menú: solo el total de no leídos (antes la web bajaba la lista entera cada minuto). */
  @Get('unread-count')
  unreadCount(@CurrentUser() user: { id: number }, @CurrentCompanyId() companyId: number | null) {
    return this.chat.unreadCount(user.id, companyId);
  }

  @Post('channels')
  createChannel(
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body()
    body: { name: string; kind?: 'PUBLIC' | 'PRIVATE'; topic?: string; description?: string },
  ) {
    return this.chat.createChannel(user.id, body, companyId);
  }

  @Get('search')
  search(
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Query('q') q?: string,
    @Query('channelId') channelId?: string,
  ) {
    return this.chat.searchMessages(
      user.id,
      q ?? '',
      channelId ? Number(channelId) : undefined,
      companyId,
    );
  }

  @Get('channels/:id')
  getChannel(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.getChannel(id, user.id, companyId);
  }

  @Patch('channels/:id/topic')
  updateTopic(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { topic: string },
  ) {
    return this.chat.updateTopic(id, user.id, body.topic ?? '', companyId);
  }

  /** Foto del canal: `url` de una imagen ya subida con `chat/upload`; `null` la quita (Adam, 18-12-2026). */
  @Patch('channels/:id/foto')
  ponerFoto(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { url?: string | null },
  ) {
    return this.chat.ponerFoto(id, user.id, body?.url ?? null, companyId);
  }

  /** Que la IA vuelva a elegir el ícono del canal por su nombre. */
  @Post('channels/:id/icono')
  async rehacerIcono(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    await this.chat.getChannel(id, user.id, companyId);
    await this.chat.ponerIcono(id);
    return this.chat.getChannel(id, user.id, companyId);
  }

  /** Dirección: íconos para los canales que no tienen (los de antes del 18-12-2026) y un ícono distinto en los repetidos. */
  @Post('channels/iconos-faltantes')
  iconosFaltantes(
    @CurrentUser() user: { id: number; roleKey?: string | null; isSuperAdmin?: boolean },
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!user?.isSuperAdmin && user?.roleKey !== 'ceo') throw new ForbiddenException('Solo dirección');
    return this.chat.ponerIconosFaltantes(companyId);
  }

  @Post('channels/:id/members')
  addMember(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { userId: number },
  ) {
    return this.chat.addMember(id, user.id, Number(body.userId), companyId);
  }

  /** Quitar a alguien del grupo: quien lo creó o dirección (`miembros-canal.ts`). */
  @Delete('channels/:id/members/:userId')
  quitarMiembro(
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) quitadoId: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.quitarMiembro(id, user.id, quitadoId, companyId);
  }

  /** Fotos, links o archivos que se han mandado en la conversación, del más nuevo al más viejo. */
  @Get('channels/:id/compartido')
  compartido(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Query('tipo') tipo?: string,
    @Query('beforeId') beforeId?: string,
  ) {
    return this.chat.compartido(id, user.id, { tipo, beforeId: beforeId ? Number(beforeId) : undefined }, companyId);
  }

  /** A quién se puede arrobar aquí: la gente del grupo primero (Nexi la pone cada pantalla hasta arriba). */
  @Get('channels/:id/mencionables')
  mencionables(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.mencionables(id, user.id, companyId);
  }

  /** Los mensajes donde arrobaron a quien pregunta, con su conversación. */
  @Get('mis-menciones')
  misMenciones(
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Query('beforeId') beforeId?: string,
  ) {
    return this.chat.misMenciones(user.id, companyId, beforeId ? Number(beforeId) : undefined);
  }

  @Delete('channels/:id/leave')
  leaveChannel(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.leaveChannel(id, user.id, companyId);
  }

  @Patch('channels/:id/mute')
  setMuted(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { muted?: boolean },
  ) {
    return this.chat.setChannelMuted(id, user.id, Boolean(body?.muted), companyId);
  }

  @Get('channels/:id/pins')
  listPins(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.listPinnedMessages(id, user.id, companyId);
  }

  @Get('channels/:id/messages')
  listMessages(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Query('beforeId') beforeId?: string,
    @Query('aroundId') aroundId?: string,
    @Query('limit') limit?: string,
    @Query('parentId') parentId?: string,
  ) {
    return this.chat.listMessages(
      id,
      user.id,
      {
        beforeId: beforeId ? Number(beforeId) : undefined,
        aroundId: aroundId ? Number(aroundId) : undefined,
        limit: limit ? Number(limit) : undefined,
        parentId:
          parentId === undefined
            ? null
            : parentId === '' || parentId === 'null'
              ? null
              : Number(parentId),
      },
      companyId,
    );
  }

  @Post('channels/:id/messages')
  postMessage(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body()
    body: {
      body: string;
      parentId?: number | null;
      attachmentUrl?: string | null;
      attachmentName?: string | null;
      /** Nota de voz: duración en ms (opcional). */
      duracionMs?: number | null;
      /** Carril o hilo privado del canal (opcional; una respuesta hereda el de su padre). */
      audienciaId?: number | null;
      /** Carril que ve el cliente: ya vio el aviso del guardia y lo manda así. */
      confirmarGuardia?: boolean;
    },
  ) {
    // `kind` no lo elige quien escribe: un aviso del grupo («Ana agregó a Luis») solo lo pone el servidor.
    return this.chat.postMessage(id, user.id, { ...body, kind: undefined }, companyId);
  }

  /** Qué detendría el guardia de envío al cliente en este texto (`guardia-cliente.ts`). Solo revisa, no envía. */
  @Post('guardia-cliente')
  @HttpCode(200)
  guardiaCliente(@Body() body: { texto?: string }) {
    return { motivos: revisarParaCliente(String(body?.texto ?? '').slice(0, 8000)) };
  }

  /** Pasar un mensaje a otro carril: qué pasaría y, si lo ve el cliente, la redacción que propone la IA. No envía. */
  @Post('messages/:id/carril/propuesta')
  @HttpCode(200)
  proponerPase(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { audienciaId?: number },
  ) {
    return this.chat.proponerPase(id, user.id, body?.audienciaId, companyId);
  }

  @Post('messages/:id/carril')
  @HttpCode(200)
  pasarDeCarril(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { audienciaId?: number; texto?: string; conAdjunto?: boolean; confirmarGuardia?: boolean },
  ) {
    return this.chat.pasarDeCarril(id, user.id, body ?? {}, companyId);
  }

  /** Carriles e hilos del canal que la persona ve (sala del cliente). */
  @Get('channels/:id/audiencias')
  audiencias(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.audienciasDelCanal(id, user.id, companyId);
  }

  @Patch('channels/:id/read')
  markRead(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.markRead(id, user.id, companyId);
  }

  @Post('channels/:id/delivered')
  markDelivered(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { messageIds?: number[] },
  ) {
    return this.chat.markMessagesDelivered(id, user.id, body?.messageIds ?? [], companyId);
  }

  @Post('channels/:id/reads')
  markSeen(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { messageIds?: number[] },
  ) {
    return this.chat.markMessagesSeen(id, user.id, body?.messageIds ?? [], companyId);
  }

  @Get('messages/:id/reads')
  messageReads(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.getMessageReads(id, user.id, companyId);
  }

  @Post('dm')
  openDm(
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { userId: number },
  ) {
    return this.chat.openDirect(user.id, Number(body.userId), companyId);
  }

  @Delete('messages/:id')
  deleteMessage(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.deleteMessage(id, user.id, companyId);
  }

  @Patch('messages/:id')
  editMessage(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { body: string },
  ) {
    return this.chat.editMessage(id, user.id, body.body ?? '', companyId);
  }

  @Post('messages/:id/pin')
  togglePin(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.chat.togglePin(id, user.id, companyId);
  }

  @Post('messages/:id/reactions')
  react(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { emoji: string },
  ) {
    return this.chat.toggleReaction(id, user.id, body.emoji, companyId);
  }

  @Get('colleagues')
  colleagues(
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @Query('q') q?: string,
    @Query('todos') todos?: string,
  ) {
    // `todos=1`: la lista completa para convocar a una reunión (quien convoca no siempre puede leer /users).
    return this.chat.listColleagues(user.id, q, companyId, todos === '1');
  }

  /**
   * Selector «Ligar»: personas, actividades y evidencias (las de siempre) y, con `kind`, cotizaciones,
   * clientes, proyectos, asistencia, viáticos y facturas, cada uno con los permisos de quien busca.
   */
  @Get('mentions')
  mentions(
    @CurrentUser() user: ActorLiga,
    @CurrentCompanyId() companyId: number | null,
    @Query('q') q?: string,
    @Query('kind') kind?: string,
  ) {
    if (kind && TIPO_DE_KIND[kind] && !['ACTIVITY', 'EVIDENCE'].includes(kind)) {
      return this.ligas.buscar(user, companyId, kind, q ?? '');
    }
    const clasica = kind === 'USER' || kind === 'ACTIVITY' || kind === 'EVIDENCE' ? kind : undefined;
    return this.chat.searchMentionables(user.id, q ?? '', clasica, companyId);
  }

  /**
   * Tarjetas de las ligas de uno o varios mensajes (`refs`: rutas `/erp/…` o `folio:AN-0031`), con los
   * permisos de quien las ve: sin acceso, solo el título genérico.
   */
  @Post('ligas')
  resolverLigas(
    @CurrentUser() user: ActorLiga,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { refs?: unknown },
  ) {
    return this.ligas.resolver(user, companyId, body?.refs);
  }

  /** Mi colección de stickers, los más nuevos primero. */
  @Get('stickers')
  misStickers(@CurrentUser() user: { id: number }, @CurrentCompanyId() companyId: number | null) {
    return this.stickers.mios(user.id, companyId);
  }

  /** Crear un sticker con una foto: `x`, `y`, `lado` (fracciones de la foto) y `forma` (cuadro, circulo o libre). */
  @Post('stickers')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  crearSticker(
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
    @UploadedFile() file?: MulterFile,
    @Body() body?: { x?: unknown; y?: unknown; lado?: unknown; forma?: unknown },
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Elige una foto');
    return this.stickers.crear(user.id, companyId, file, body ?? {});
  }

  /** Guardar en mi colección el sticker de un mensaje. */
  @Post('messages/:id/sticker')
  @HttpCode(200)
  guardarSticker(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.stickers.guardarDeMensaje(user.id, companyId, id);
  }

  @Delete('stickers/:id')
  quitarSticker(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.stickers.quitar(user.id, companyId, id);
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  async upload(@UploadedFile() file?: MulterFile, @Body() body?: { duracionMs?: unknown; medio?: unknown }) {
    if (!file) {
      throw new BadRequestException('Archivo requerido');
    }
    // Mensaje de video (mantener apretada la cámara): va a su carpeta y de ahí a Backblaze.
    if (body?.medio === 'video') {
      const duracion = leerDuracionMs(body.duracionMs);
      if (!duracion.ok) throw new BadRequestException(duracion.error);
      const video = await this.videos.guardar(file);
      return { url: video.url, name: video.nombre, mime: video.mime, size: file.size, duracionMs: duracion.valor };
    }
    // Campo de texto opcional del formulario multipart: la duración de una nota de voz, en ms.
    return this.chat.saveAttachment(file, body?.duracionMs);
  }
}
