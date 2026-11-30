import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DeshacerController } from './deshacer.controller.js';
import { DeshacerService } from './deshacer.service.js';
import { DeshacerHistorialController } from './deshacer-historial.controller.js';
import { DeshacerHistorialService } from './deshacer-historial.service.js';

@Module({
  imports: [PrismaModule, NotificationsModule],
  // El «Deshacer» de 5 s y el de una entrada del Historial (este último, tras `piloto.historial_deshacer`).
  controllers: [DeshacerController, DeshacerHistorialController],
  providers: [DeshacerService, DeshacerHistorialService],
  exports: [DeshacerService],
})
export class DeshacerModule {}
