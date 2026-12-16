import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AiModule } from '../ai/ai.module.js';
import { ServiciosController } from './servicios.controller.js';
import { ServiciosPortalController } from './servicios-portal.controller.js';
import { ServiciosService } from './servicios.service.js';
import { ServiciosPortalService } from './servicios-portal.service.js';
import { ServicioPortalGuard } from './servicio-portal.guard.js';
import { BovedaService } from './boveda.service.js';
import { BovedaController, BovedaPortalController } from './boveda.controller.js';

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) throw new Error('JWT_SECRET environment variable is required');

@Module({
  imports: [PrismaModule, AiModule, JwtModule.register({ secret: jwtSecret })],
  controllers: [ServiciosController, ServiciosPortalController, BovedaController, BovedaPortalController],
  providers: [ServiciosService, ServiciosPortalService, ServicioPortalGuard, BovedaService],
  exports: [ServiciosService, ServiciosPortalService, ServicioPortalGuard],
})
export class ServiciosModule {}
