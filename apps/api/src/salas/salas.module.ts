import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ChatModule } from '../chat/chat.module.js';
import { ClientPortalGuard } from '../client-portal/client-portal.guard.js';
import { SalaProyectoService } from './sala-proyecto.service.js';
import { SalaProyectoController, SalaProyectoPortalController } from './sala-proyecto.controller.js';

/** Salas por proyecto (etapa 3). La sala del cliente de servicio sigue en `servicios/`. */
@Module({
  imports: [PrismaModule, ChatModule],
  controllers: [SalaProyectoController, SalaProyectoPortalController],
  providers: [SalaProyectoService, ClientPortalGuard],
  exports: [SalaProyectoService],
})
export class SalasModule {}
