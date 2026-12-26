import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AiModule } from '../ai/ai.module.js';
import { ServiciosController } from './servicios.controller.js';
import { ServiciosPortalController } from './servicios-portal.controller.js';
import { ServiciosSlaService } from './servicios-sla.service.js';
import { RevisionSalasService } from './revision-salas.service.js';
import { ServiciosService } from './servicios.service.js';
import { ServiciosPortalService } from './servicios-portal.service.js';
import { ServicioPortalGuard } from './servicio-portal.guard.js';
import { BovedaService } from './boveda.service.js';
import { BovedaController, BovedaPortalController } from './boveda.controller.js';
import { ChatModule } from '../chat/chat.module.js';
import { SalaService } from './sala.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SalaController, SalaPortalController } from './sala.controller.js';

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) throw new Error('JWT_SECRET environment variable is required');

@Module({
  imports: [PrismaModule, AiModule, ChatModule, NotificationsModule, JwtModule.register({ secret: jwtSecret })],
  controllers: [ServiciosController, ServiciosPortalController, BovedaController, BovedaPortalController, SalaController, SalaPortalController],
  providers: [ServiciosService, ServiciosPortalService, ServicioPortalGuard, BovedaService, SalaService, ServiciosSlaService, RevisionSalasService],
  exports: [ServiciosService, ServiciosPortalService, ServicioPortalGuard, SalaService],
})
export class ServiciosModule {}
