import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { MOBILE_SESSION_IDLE_MS } from '../auth/sesion-inactividad.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { aDispositivos, BUSQUEDA_SESIONES_MAX, type Dispositivo } from './dispositivos.js';

export const MOTIVO_CIERRE_REMOTO = 'cerrada_desde_el_perfil';

/**
 * `GET me/dispositivos` y `DELETE me/dispositivos/:id`: las sesiones abiertas de la propia persona y cerrar una.
 * Todo sale de `user_sessions`; no existe un registro de «equipos» aparte.
 */
@Injectable()
export class DispositivosService {
  private readonly logger = new Logger(DispositivosService.name);

  constructor(private readonly prisma: PrismaService) {}

  async listar(userId: number, jtiActual: string | null | undefined, ahora: Date = new Date()): Promise<{ dispositivos: Dispositivo[] }> {
    const filas = await this.prisma.userSession.findMany({
      where: {
        userId,
        revokedAt: null,
        // Navegador: su token no ha vencido. App: se usó en los últimos 30 días (se renueva sola).
        OR: [{ expiresAt: { gt: ahora } }, { lastSeenAt: { gt: new Date(ahora.getTime() - MOBILE_SESSION_IDLE_MS) } }],
      },
      orderBy: { lastSeenAt: 'desc' },
      take: BUSQUEDA_SESIONES_MAX,
      select: {
        id: true,
        jti: true,
        device: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
        revokedAt: true,
      },
    });
    return { dispositivos: aDispositivos(filas, jtiActual, ahora) };
  }

  /**
   * Cierra la sesión de otro equipo. Solo las propias; la que se está usando se cierra con «Cerrar sesión».
   * Repetir la llamada sobre una sesión ya cerrada no falla (el doble toque es normal en el teléfono).
   *
   * También se borran los avisos de ese equipo (`UserPushEndpoint` dados de alta con el `jti` de esa sesión): cerrar
   * la sesión no basta, el teléfono seguiría recibiendo los avisos de la cuenta. Los tokens sin `jti` (altas viejas)
   * no se tocan. Si el borrado falla, la sesión ya quedó cerrada: se responde `avisosQuitados: null` en vez de un ok
   * engañoso, y repetir la llamada lo reintenta.
   */
  async cerrar(
    userId: number,
    jtiActual: string | null | undefined,
    sesionId: number,
    contexto: { ip?: string | null; userAgent?: string | null } = {},
  ): Promise<{ ok: true; yaCerrada: boolean; avisosQuitados: number | null }> {
    if (!Number.isInteger(sesionId) || sesionId <= 0) throw new BadRequestException('Dispositivo inválido');
    const sesion = await this.prisma.userSession.findFirst({
      where: { id: sesionId, userId },
      select: { id: true, jti: true, revokedAt: true, device: true },
    });
    if (!sesion) throw new NotFoundException('Ese dispositivo no existe o no es tuyo.');
    if (jtiActual && sesion.jti === jtiActual) {
      throw new BadRequestException('Esta es la sesión que estás usando: para salir usa «Cerrar sesión».');
    }
    if (sesion.revokedAt) return { ok: true, yaCerrada: true, avisosQuitados: await this.quitarAvisos(userId, sesion.jti) };

    const r = await this.prisma.userSession.updateMany({
      where: { id: sesion.id, userId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: MOTIVO_CIERRE_REMOTO },
    });
    if (r.count > 0) {
      await this.prisma.auditLog
        .create({
          data: {
            entityType: 'Auth',
            entityId: userId,
            action: 'SESSION_CLOSED_BY_USER',
            changes: { sessionId: sesion.id, device: sesion.device ?? null, reason: MOTIVO_CIERRE_REMOTO },
            userId,
            ipAddress: contexto.ip ? String(contexto.ip).slice(0, 45) : null,
            userAgent: contexto.userAgent ? String(contexto.userAgent).slice(0, 500) : null,
          },
        })
        .catch((e: unknown) => this.logger.debug(`Auditoría del cierre remoto: ${e instanceof Error ? e.message : e}`));
    }
    return { ok: true, yaCerrada: r.count === 0, avisosQuitados: await this.quitarAvisos(userId, sesion.jti) };
  }

  /** Borra los tokens de aviso dados de alta con esa sesión. `null` si no se pudo (la sesión ya está cerrada de todos modos). */
  private async quitarAvisos(userId: number, jti: string): Promise<number | null> {
    try {
      const where = { userId, sessionJti: jti };
      const r = await this.prisma.userPushEndpoint.deleteMany({ where });
      return r.count;
    } catch (e) {
      this.logger.warn(`No se quitaron los avisos de la sesión cerrada del usuario ${userId}: ${e instanceof Error ? e.message : e}`);
      return null;
    }
  }
}
