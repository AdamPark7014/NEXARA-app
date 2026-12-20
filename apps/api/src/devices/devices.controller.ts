import { Body, Controller, Delete, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/current-user.decorator.js';
import { DevicesService } from './devices.service.js';
import { RegisterFcmTokenDto, RegisterVoipTokenDto, RegisterWebPushDto } from './dto/register-push.dto.js';

@Controller('devices')
@UseGuards(AuthGuard('jwt'))
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  /** Registro de token FCM desde la APK (Capacitor). */
  @Post('push-token')
  async registerPushToken(@CurrentUser() user: any, @Body() body: RegisterFcmTokenDto) {
    if (user?.isClient || user?.isBranchUser || !user?.id) {
      return { ok: false, reason: 'forbidden' };
    }
    return this.devices.registerFcmToken(Number(user.id), body, user?.jti);
  }

  /** Token VoIP del iPhone: la llamada suena con CallKit aunque la app esté cerrada. */
  @Post('voip-token')
  async registerVoipToken(@CurrentUser() user: any, @Body() body: RegisterVoipTokenDto) {
    if (user?.isClient || user?.isBranchUser || !user?.id) {
      return { ok: false, reason: 'forbidden' };
    }
    return this.devices.registerVoipToken(Number(user.id), body, user?.jti);
  }

  @Delete('voip-token')
  async removeVoipToken(@CurrentUser() user: any, @Query('token') token?: string) {
    if (!user?.id) return { ok: false };
    return this.devices.removeVoipToken(Number(user.id), token?.trim() || undefined);
  }

  /** Suscripción Web Push (navegador) — requiere VAPID en el servidor. */
  @Post('web-push')
  async registerWebPush(@CurrentUser() user: any, @Body() body: RegisterWebPushDto) {
    if (user?.isClient || user?.isBranchUser || !user?.id) {
      return { ok: false, reason: 'forbidden' };
    }
    return this.devices.registerWebPush(Number(user.id), body, user?.jti);
  }

  @Delete('web-push')
  async removeWebPush(@CurrentUser() user: any, @Query('endpoint') endpoint?: string) {
    if (!user?.id || !endpoint) return { ok: false };
    return this.devices.removeWebPush(Number(user.id), endpoint);
  }

  /** Revoca token FCM de la APK (logout / cambio de dispositivo). */
  @Delete('push-token')
  async removePushToken(@CurrentUser() user: any, @Query('token') token?: string) {
    if (user?.isClient || user?.isBranchUser || !user?.id) {
      return { ok: false, reason: 'forbidden' };
    }
    return this.devices.removeFcmToken(Number(user.id), token?.trim() || undefined);
  }
}
