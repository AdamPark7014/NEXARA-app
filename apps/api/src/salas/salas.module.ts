import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ChatModule } from '../chat/chat.module.js';
import { SalaProyectoService } from './sala-proyecto.service.js';
import { SalaProyectoController } from './sala-proyecto.controller.js';

/** Salas por proyecto (etapa 3). La sala del cliente de servicio sigue en `servicios/`. */
@Module({
  imports: [PrismaModule, ChatModule],
  controllers: [SalaProyectoController],
  providers: [SalaProyectoService],
  exports: [SalaProyectoService],
})
export class SalasModule {}
