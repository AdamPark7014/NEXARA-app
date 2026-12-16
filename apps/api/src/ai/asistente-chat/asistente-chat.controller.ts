import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { StaffOnlyGuard } from '../../common/security/staff-only.guard.js';
import { RbacGuard } from '../../common/rbac.guard.js';
import type { ActorLiga } from '../../chat/ligas/ligas.service.js';
import { AsistenteChatService } from './asistente-chat.service.js';
import { AsistenteMemoriaService } from './asistente-memoria.service.js';
import { AsistenteConocimientoService } from './asistente-conocimiento.service.js';
import { SoporteService } from './soporte/soporte.service.js';

type Sesion = ActorLiga & { nombre?: string | null; email?: string | null; roleKey?: string | null };

/**
 * Asistente NEXARA del chat interno. Vive bajo `/api/chat/**` (abierto a todo el personal en la matriz de URLs)
 * con los mismos guardias que el chat; cada consulta aplica los permisos de quien pregunta, y quién puede escribir
 * los textos de la empresa lo decide el servicio (dirección y RH), no la URL.
 */
@Controller('chat/asistente')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard, RbacGuard)
export class AsistenteChatController {
  constructor(
    private readonly asistente: AsistenteChatService,
    private readonly memoria: AsistenteMemoriaService,
    private readonly conocimiento: AsistenteConocimientoService,
    private readonly soporte: SoporteService,
  ) {}

  /** Qué está encendido (chat privado, grupos), si hay IA y cuántas preguntas abiertas le quedan hoy. */
  @Get('estado')
  async estado(@CurrentUser() user: Sesion, @CurrentCompanyId() companyId: number | null) {
    return {
      ...(await this.asistente.estado(user, companyId)),
      /** Puede escribir los textos de la empresa (dirección y RH): la web le enseña la pantalla. */
      administra: this.conocimiento.ambitosDe(user).length > 0,
      /** Ve la bandeja de soporte (dirección y quien administra la plataforma) y cuántos casos esperan. */
      ...(this.soporte.puedeVerBandeja(user) && companyId ? { soporte: { nuevos: await this.soporte.nuevos(companyId) } } : {}),
    };
  }

  /**
   * `modo: 'privado'`: el chat privado del Asistente (se guarda, solo lo ve esa persona).
   * `modo: 'grupo'` + `channelId`: lo arrobaron en un grupo; publica lo que todos pueden ver y lo demás va en privado.
   * Sin `modo` (apps anteriores): contesta en privado y no publica ni guarda nada.
   */
  @Post()
  responder(
    @CurrentUser() user: Sesion,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { texto?: string; channelId?: number; modo?: string },
  ) {
    return this.asistente.responder(user, companyId, body ?? {});
  }

  /** Su conversación privada, del mensaje más viejo al más nuevo. `antesDe`: id del más viejo ya cargado. */
  @Get('conversacion')
  conversacion(
    @CurrentUser() user: Sesion,
    @CurrentCompanyId() companyId: number | null,
    @Query('antesDe') antesDe?: string,
    @Query('limite') limite?: string,
  ) {
    return this.memoria.pagina(requireCompanyId(companyId), user.id, { antesDe: Number(antesDe) || null, limite: Number(limite) || null });
  }

  @Delete('conversacion')
  borrarConversacion(@CurrentUser() user: Sesion, @CurrentCompanyId() companyId: number | null) {
    return this.memoria.borrar(requireCompanyId(companyId), user.id);
  }

  // ── Bandeja de soporte: lo que el personal reportó o sugirió y lo que el asistente encontró en los registros. ──

  @Get('casos')
  casos(
    @CurrentUser() user: Sesion,
    @CurrentCompanyId() companyId: number | null,
    @Query('estado') estado?: string,
    @Query('tipo') tipo?: string,
  ) {
    return this.soporte.bandeja(user, requireCompanyId(companyId), { estado, tipo });
  }

  @Patch('casos/:id')
  marcarCaso(
    @CurrentUser() user: Sesion,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { estado?: string; nota?: string },
  ) {
    return this.soporte.marcar(user, requireCompanyId(companyId), id, body ?? {});
  }

  // ── Textos de la empresa (lo que el asistente sabe de reglas y políticas). Dirección; RH, lo del personal. ──

  @Get('conocimiento')
  textos(@CurrentUser() user: Sesion, @CurrentCompanyId() companyId: number | null) {
    return this.conocimiento.listar(user, requireCompanyId(companyId));
  }

  @Post('conocimiento')
  crearTexto(@CurrentUser() user: Sesion, @CurrentCompanyId() companyId: number | null, @Body() body: Record<string, unknown>) {
    return this.conocimiento.crear(user, requireCompanyId(companyId), body ?? {});
  }

  @Patch('conocimiento/:id')
  editarTexto(
    @CurrentUser() user: Sesion,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return this.conocimiento.editar(user, requireCompanyId(companyId), id, body ?? {});
  }

  @Delete('conocimiento/:id')
  borrarTexto(@CurrentUser() user: Sesion, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.conocimiento.borrar(user, requireCompanyId(companyId), id);
  }
}
