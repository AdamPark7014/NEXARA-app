import { Injectable, Logger } from '@nestjs/common';
import * as admin from 'firebase-admin';
import * as webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service.js';
import { ApnsVoip, cuerpoVoip, tokenMuerto } from './apns-voip.js';
import { decidirEnvio, leerPreferenciasDe, type LectorDePreferencias } from '../notifications/avisos-preferencias.js';

/**
 * Categoría APNs (`aps.category`) de los avisos de chat. Es el identificador con el que la app de iPhone registra las
 * acciones de la notificación (responder, marcar como leído…). Solo cambia lo que el teléfono ofrece al mantener
 * pulsado el aviso: el resto del mensaje viaja igual.
 */
export const CATEGORIA_APNS_CHAT = 'CHAT_MESSAGE';

/** `aps.category` según el tipo de aviso; `undefined` si ese tipo no trae acciones propias. */
export function categoriaApns(kind: string): string | undefined {
  return kind === 'chat' ? CATEGORIA_APNS_CHAT : undefined;
}

export type PushPayload = {
  title: string;
  body: string;
  relatedUrl?: string | null;
  /** Alta prioridad: FCM high, Web Push JSON, cliente puede usar requireInteraction en SW. */
  priority?: 'high' | 'normal' | 'low';
  /** Tag estable para reemplazar notificaciones en bandeja (p. ej. nexara-123). */
  tag?: string;
  /** ID de fila Notification para dedupe / trazabilidad en cliente. */
  notificationId?: number;
  /** Canal de routing Android (ops/tickets/alerts/…). */
  channel?: string;
  /** Tipo/evento de dominio (ACTIVITY_STARTED, …). */
  event?: string;
  /** Collapse key FCM — una acción/entidad = una tarjeta en bandeja. */
  collapseKey?: string;
  entityType?: string | null;
  relatedEntityId?: number | null;
  category?: string | null;
  /** chat = mensaje de conversación (se apila por hilo); event = aviso de actividad, asistencia, etc. */
  kind?: 'chat' | 'event';
  /** Quién lo provocó: nombre y foto para el aviso del teléfono. */
  senderId?: number | null;
  senderName?: string | null;
  senderAvatar?: string | null;
  /** Conversación o entidad que agrupa los avisos (id de canal de chat, actividad…). */
  threadId?: string | null;
  /** Nombre del grupo en chats grupales; vacío en mensajes directos. */
  threadTitle?: string | null;
  messageId?: number | null;
  /**
   * Ícono vectorial que dibuja la app (entrada, fotos, por_revisar, chat…). Vocabulario cerrado en
   * `NOTIFICATION_ICONS` (notifications/notification-push-meta.ts); vacío = ícono genérico.
   */
  icon?: string | null;
  /**
   * Aviso que se repite (p. ej. «No has registrado tu entrada» cada 2 min): en iOS reemplaza al
   * anterior con su `collapseKey` en vez de apilarse. Android ya lo reemplaza por `tag`.
   */
  reemplazar?: boolean;
  /**
   * Urgente de verdad (no solo prioridad alta): atraviesa el horario de «No molestar» de la persona.
   * Las llamadas y las alertas de seguridad ya lo atraviesan por su canal.
   */
  urgente?: boolean;
};

/** Errores de FCM que significan que el token ya no sirve (app desinstalada o reinstalada). */
const DEAD_FCM_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

@Injectable()
export class PushDispatchService {
  private readonly logger = new Logger(PushDispatchService.name);
  private firebaseInited = false;
  private webPushInited = false;
  private webPushTried = false;
  private readonly voip = new ApnsVoip();

  constructor(private readonly prisma: PrismaService) {}

  private tryInitFirebase(): boolean {
    if (this.firebaseInited) return true;
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (!raw) return false;
    try {
      if (!admin.apps.length) {
        // JSON tal cual o en base64 (así lo instala scripts/firebase/instalar-clave-servidor.ps1,
        // sin comillas ni saltos de línea que el .env pueda romper).
        const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
        const cred = JSON.parse(json) as admin.ServiceAccount;
        admin.initializeApp({ credential: admin.credential.cert(cred) });
      }
      this.firebaseInited = true;
      return true;
    } catch (e) {
      this.logger.warn(`FCM no disponible: ${e instanceof Error ? e.message : e}`);
      return false;
    }
  }

  private tryInitWebPush(): boolean {
    if (this.webPushTried) return this.webPushInited;
    this.webPushTried = true;
    const pub = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
    const priv = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
    if (!pub || !priv) return false;
    try {
      webpush.setVapidDetails(process.env.WEB_PUSH_CONTACT || 'mailto:soporte@nexara.com.mx', pub, priv);
      this.webPushInited = true;
      return true;
    } catch (e) {
      this.logger.warn(`Web Push VAPID no disponible: ${e instanceof Error ? e.message : e}`);
      return false;
    }
  }

  /**
   * Datos del aviso tal como los recibe el teléfono (FCM `data`). También viajan por el socket
   * (`push:show`) para que la app los muestre aunque FCM no esté configurado o tarde.
   */
  buildPushData(userId: number, payload: PushPayload): Record<string, string> {
    return this.buildData(userId, payload).data;
  }

  private buildData(userId: number, payload: PushPayload) {
    const priority = payload.priority || 'normal';
    const collapseKey =
      payload.collapseKey ||
      payload.tag ||
      (payload.notificationId ? `nexara-${payload.notificationId}` : `nexara-${userId}-${Date.now()}`);
    const tag = payload.tag || collapseKey;
    const nid = payload.notificationId != null ? String(payload.notificationId) : '';
    const channel = payload.channel || 'default';
    const event = payload.event || '';

    const kind = payload.kind || 'event';
    const threadId = payload.threadId || tag;
    const data: Record<string, string> = {
      title: payload.title,
      body: payload.body,
      url: payload.relatedUrl || '',
      priority,
      tag,
      channel,
      event,
      collapse_key: collapseKey,
      nexara_notification_id: nid,
      entityType: payload.entityType || '',
      relatedEntityId: payload.relatedEntityId != null ? String(payload.relatedEntityId) : '',
      category: payload.category || '',
      kind,
      sender_id: payload.senderId != null ? String(payload.senderId) : '',
      sender_name: payload.senderName || '',
      sender_avatar: payload.senderAvatar || '',
      thread_id: threadId,
      thread_title: payload.threadTitle || '',
      message_id: payload.messageId != null ? String(payload.messageId) : '',
      icon: payload.icon || '',
      sent_at: new Date().toISOString(),
    };
    return { data, priority, collapseKey, kind, threadId };
  }

  /**
   * Llamada que entra, al iPhone con la app cerrada: aviso VoIP (PushKit) que la app muestra con CallKit. Solo
   * llega a teléfonos que registraron su token VoIP y si el servidor tiene la llave de APNs; si no, devuelve 0
   * y la llamada suena igual por el aviso normal. Un token que Apple da por muerto se borra.
   */
  async sendLlamadaVoip(
    userId: number,
    d: { llamadaId: number; de: string; nota: string | null; video: boolean; origen: string },
  ): Promise<number> {
    if (!this.voip.disponible()) return 0;
    const rows = await this.prisma.userPushEndpoint.findMany({
      where: { userId, voipToken: { not: null } },
      select: { id: true, voipToken: true, voipSandbox: true, fcmToken: true, webPushEndpoint: true },
    });
    let enviados = 0;
    const cuerpo = cuerpoVoip(d);
    for (const row of rows) {
      if (!row.voipToken) continue;
      const r = await this.voip.enviar(row.voipToken, row.voipSandbox, cuerpo);
      if (r.status === 200) {
        enviados += 1;
        continue;
      }
      const cola = row.voipToken.slice(-8);
      if (tokenMuerto(r.status, r.razon)) {
        await (row.fcmToken || row.webPushEndpoint
          ? this.prisma.userPushEndpoint.update({ where: { id: row.id }, data: { voipToken: null } })
          : this.prisma.userPushEndpoint.delete({ where: { id: row.id } })
        ).catch(() => undefined);
        this.logger.log(`VoIP token …${cola} ya no existe (${r.razon ?? r.status}); eliminado`);
      } else {
        this.logger.warn(`VoIP a …${cola}: ${r.status} ${r.razon ?? ''}`);
      }
    }
    return enviados;
  }

  /**
   * Llamada que dejó de sonar (otro contestó, colgaron o pasó a la siguiente tanda): el teléfono quita la
   * pantalla de llamada entrante. Android: solo datos, prioridad alta. iOS: push silencioso (la app retira la
   * notificación con el mismo `apns-collapse-id`). No muestra nada.
   */
  async sendLlamadaCancelada(userId: number, llamadaId: number, motivo: string): Promise<number> {
    if (!this.tryInitFirebase()) return 0;
    const rows = await this.prisma.userPushEndpoint.findMany({
      where: { userId, fcmToken: { not: null } },
      select: { fcmToken: true },
    });
    const data: Record<string, string> = {
      event: 'llamada-cancelada',
      kind: 'event',
      entityType: 'llamada',
      relatedEntityId: String(llamadaId),
      tag: `llamada-${llamadaId}`,
      motivo,
      sent_at: new Date().toISOString(),
    };
    let enviados = 0;
    for (const row of rows) {
      if (!row.fcmToken) continue;
      try {
        await admin.messaging().send({
          token: row.fcmToken,
          data,
          android: { priority: 'high', ttl: 60_000 },
          apns: {
            headers: { 'apns-priority': '5', 'apns-push-type': 'background' },
            payload: { aps: { contentAvailable: true }, data },
          },
        });
        enviados += 1;
      } catch (e) {
        this.logger.warn(`Aviso de llamada cancelada a ${userId}: ${(e as Error).message}`);
      }
    }
    return enviados;
  }

  /**
   * Latido del GPS de jornada (`gps/gps-latido.cron.service.ts`): la jornada sigue abierta y no ha
   * llegado un punto en más de media hora.
   *
   * - Android: mensaje solo de datos y prioridad alta (`event: gps-latido`). FCM lo entrega aunque
   *   el teléfono esté en reposo; la app toma un punto sin mostrar nada, o —si Android le cerró el
   *   GPS de jornada— avisa «Toca para seguir registrando tu ubicación».
   * - iOS: con `recordatorio`, una notificación visible que reemplaza a la anterior (sin permiso
   *   «Siempre», iOS no deja medir con la app cerrada: hay que abrirla). Sin `recordatorio`, un
   *   push silencioso que la app usa solo si tuviera ese permiso.
   *
   * Solo FCM: un latido no tiene sentido en el navegador.
   */
  async sendGpsLatido(
    userId: number,
    recordatorio?: { title: string; body: string } | null,
  ): Promise<number> {
    if (!this.tryInitFirebase()) return 0;
    const rows = await this.prisma.userPushEndpoint.findMany({
      where: { userId, fcmToken: { not: null } },
      select: { id: true, fcmToken: true, webPushEndpoint: true },
    });
    const data: Record<string, string> = {
      event: 'gps-latido',
      kind: 'gps',
      title: recordatorio?.title ?? '',
      body: recordatorio?.body ?? '',
      sent_at: new Date().toISOString(),
    };
    let enviados = 0;
    for (const row of rows) {
      if (!row.fcmToken) continue;
      try {
        await admin.messaging().send({
          token: row.fcmToken,
          data,
          android: { priority: 'high', ttl: 15 * 60_000, collapseKey: 'gps-latido' },
          apns: recordatorio
            ? {
                headers: { 'apns-priority': '10', 'apns-push-type': 'alert', 'apns-collapse-id': 'gps-latido' },
                payload: {
                  aps: {
                    alert: { title: recordatorio.title, body: recordatorio.body },
                    sound: 'default',
                    threadId: 'gps-jornada',
                  },
                  data,
                },
              }
            : {
                headers: { 'apns-priority': '5', 'apns-push-type': 'background' },
                payload: { aps: { contentAvailable: true }, data },
              },
        });
        enviados += 1;
      } catch (e) {
        const code = (e as { code?: string } | null)?.code || '';
        const tokenTail = row.fcmToken.length > 8 ? row.fcmToken.slice(-8) : row.fcmToken;
        if (DEAD_FCM_TOKEN_CODES.has(code)) {
          await (row.webPushEndpoint
            ? this.prisma.userPushEndpoint.update({ where: { id: row.id }, data: { fcmToken: null } })
            : this.prisma.userPushEndpoint.delete({ where: { id: row.id } })
          ).catch(() => undefined);
          this.logger.log(`FCM token …${tokenTail} ya no existe (${code}); eliminado`);
        } else {
          this.logger.warn(`Latido GPS: FCM falló token …${tokenTail}: ${e instanceof Error ? e.message : e}`);
        }
      }
    }
    return enviados;
  }

  /**
   * ¿Este aviso va al teléfono de esta persona ahora? Respeta sus categorías apagadas y su «No molestar»
   * (Perfil › Avisos). Si no se pueden leer sus preferencias, sí (ante la duda no se esconde nada).
   */
  async permiteAviso(userId: number, payload: PushPayload): Promise<boolean> {
    try {
      const prefs = await leerPreferenciasDe(this.prisma as unknown as LectorDePreferencias, userId);
      return decidirEnvio(prefs, payload).enviar;
    } catch {
      return true;
    }
  }

  async sendToUser(userId: number, payload: PushPayload): Promise<void> {
    if (!(await this.permiteAviso(userId, payload))) return;
    const rows = await this.prisma.userPushEndpoint.findMany({ where: { userId } });
    const { data, collapseKey, kind, threadId } = this.buildData(userId, payload);

    const fcmOk = this.tryInitFirebase();
    const webOk = this.tryInitWebPush();

    for (const row of rows) {
      if (row.fcmToken && fcmOk) {
        try {
          // Android: solo `data` y prioridad alta. Así el servicio de la app SIEMPRE recibe el
          // mensaje (primer plano, fondo o app cerrada) y lo dibuja como aviso emergente con su
          // canal, remitente y conversación; con un bloque `notification` Android lo pinta solo
          // en segundo plano, en un canal sin sonido emergente. iOS lee el `alert` de `apns`.
          await admin.messaging().send({
            token: row.fcmToken,
            data,
            android: {
              priority: 'high',
              // En chat cada mensaje cuenta: sin collapseKey FCM no descarta los pendientes.
              ...(kind === 'chat' ? {} : { collapseKey }),
            },
            apns: {
              headers: {
                'apns-priority': '10',
                'apns-push-type': 'alert',
                // APNs acepta hasta 64 bytes en el collapse-id.
                ...(payload.reemplazar && kind !== 'chat' ? { 'apns-collapse-id': collapseKey.slice(0, 64) } : {}),
              },
              payload: {
                // iOS Notification Service Extension requiere `mutable-content: 1` para ejecutar
                // y poder fijar `threadIdentifier`, categoría e imagen desde los campos `data`.
                aps: {
                  alert: { title: payload.title, body: payload.body },
                  sound: 'default',
                  'mutable-content': 1 as unknown as any,
                  ...(categoriaApns(kind) ? { category: categoriaApns(kind) } : {}),
                } as unknown as admin.messaging.Aps,
                // Los campos de navegación/conversación viajan en `data` para que la extensión los lea.
                data,
              },
            },
          });
        } catch (e) {
          const code = (e as { code?: string } | null)?.code || '';
          const tokenTail = row.fcmToken.length > 8 ? row.fcmToken.slice(-8) : row.fcmToken;
          if (DEAD_FCM_TOKEN_CODES.has(code)) {
            // Token de una app desinstalada o reinstalada: se borra para no reintentar para siempre.
            await (row.webPushEndpoint
              ? this.prisma.userPushEndpoint.update({ where: { id: row.id }, data: { fcmToken: null } })
              : this.prisma.userPushEndpoint.delete({ where: { id: row.id } })
            ).catch(() => undefined);
            this.logger.log(`FCM token …${tokenTail} ya no existe (${code}); eliminado`);
          } else {
            this.logger.warn(`FCM fallo token …${tokenTail}: ${e instanceof Error ? e.message : e}`);
          }
        }
      }

      if (row.webPushEndpoint && row.webPushKeys && webOk) {
        try {
          const keys = row.webPushKeys as { p256dh?: string; auth?: string };
          if (!keys?.p256dh || !keys?.auth) continue;
          const sub = {
            endpoint: row.webPushEndpoint,
            keys: { p256dh: keys.p256dh, auth: keys.auth },
          };
          await webpush.sendNotification(sub as webpush.PushSubscription, JSON.stringify(data));
        } catch (e) {
          this.logger.warn(`Web push fallo: ${e instanceof Error ? e.message : e}`);
        }
      }
    }
  }
}
