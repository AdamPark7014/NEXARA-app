import { Module } from '@nestjs/common';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { EscalacionController, EscalacionService } from './escalacion.service.js';

/**
 * Escalación de aprobaciones (ver `escalacion.ts`). Vive aparte del servicio para que las pruebas del servicio no
 * arrastren `NotificationsModule` → `AuthModule`, que exige `JWT_SECRET` al importarse.
 */
@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [EscalacionController],
  providers: [EscalacionService],
  exports: [EscalacionService],
})
export class EscalacionModule {}
