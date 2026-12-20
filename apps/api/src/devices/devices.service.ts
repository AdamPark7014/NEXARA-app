import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { RegisterFcmTokenDto, RegisterVoipTokenDto, RegisterWebPushDto } from './dto/register-push.dto.js';

/**
 * Con qué sesión se dio de alta el token (`UserPushEndpoint.sessionJti`). Es lo que permite borrar los avisos de un
 * equipo cuando su sesión se cierra desde el Perfil o se cambia la contraseña (`me/dispositivos`, `me/contrasena`).
 * Un alta sin `jti` (token viejo de la app) deja la columna vacía: ninguna sesión la reclama y nada la borra.
 * Se arma aparte, no dentro del objeto de `create`/`update`: así compila igual antes y después de regenerar Prisma.
 */
export function sesionDelAlta(sessionJti?: string | null): { sessionJti: string | null } {
  const jti = typeof sessionJti === 'string' ? sessionJti.trim().slice(0, 64) : '';
  return { sessionJti: jti || null };
}

@Injectable()
export class DevicesService {
  private readonly logger = new Logger(DevicesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async registerFcmToken(userId: number, dto: RegisterFcmTokenDto, sessionJti?: string | null) {
    const token = dto.token.trim();
    if (!token) return { ok: false as const, reason: 'empty_token' };

    const sesion = sesionDelAlta(sessionJti);
    const row = await this.prisma.userPushEndpoint.upsert({
      where: { fcmToken: token },
      create: { userId, fcmToken: token, ...sesion },
      update: { userId, ...sesion },
    });

    this.logger.log(`FCM token registered for user ${userId} (endpoint #${row.id})`);
    return { ok: true as const, id: row.id };
  }

  /** Un token VoIP es de un teléfono: si otra persona entra en ese iPhone, pasa a ella. */
  async registerVoipToken(userId: number, dto: RegisterVoipTokenDto, sessionJti?: string | null) {
    const token = dto.token.trim().toLowerCase();
    const voipSandbox = dto.sandbox === true;
    const sesion = sesionDelAlta(sessionJti);
    const row = await this.prisma.userPushEndpoint.upsert({
      where: { voipToken: token },
      create: { userId, voipToken: token, voipSandbox, ...sesion },
      update: { userId, voipSandbox, ...sesion },
    });
    this.logger.log(`VoIP token registered for user ${userId} (endpoint #${row.id})`);
    return { ok: true as const, id: row.id };
  }

  async removeVoipToken(userId: number, token?: string) {
    await this.prisma.userPushEndpoint.deleteMany({
      where: token ? { userId, voipToken: token.toLowerCase() } : { userId, voipToken: { not: null } },
    });
    return { ok: true as const };
  }

  async registerWebPush(userId: number, dto: RegisterWebPushDto, sessionJti?: string | null) {
    const endpoint = dto.subscription.endpoint?.trim();
    if (!endpoint) return { ok: false as const, reason: 'empty_endpoint' };

    const sesion = sesionDelAlta(sessionJti);
    const row = await this.prisma.userPushEndpoint.upsert({
      where: { webPushEndpoint: endpoint },
      create: {
        userId,
        webPushEndpoint: endpoint,
        webPushKeys: dto.subscription.keys as object,
        ...sesion,
      },
      update: {
        userId,
        webPushKeys: dto.subscription.keys as object,
        ...sesion,
      },
    });

    this.logger.log(`Web push subscription for user ${userId} (endpoint #${row.id})`);
    return { ok: true as const, id: row.id };
  }

  async removeWebPush(userId: number, endpoint: string) {
    await this.prisma.userPushEndpoint.deleteMany({
      where: { userId, webPushEndpoint: endpoint },
    });
    return { ok: true as const };
  }

  async removeFcmToken(userId: number, token?: string) {
    if (token) {
      await this.prisma.userPushEndpoint.deleteMany({
        where: { userId, fcmToken: token },
      });
    } else {
      await this.prisma.userPushEndpoint.deleteMany({
        where: { userId, fcmToken: { not: null } },
      });
    }
    this.logger.log(`FCM token(s) revoked for user ${userId}`);
    return { ok: true as const };
  }
}
