import { Module } from '@nestjs/common';
import { VehiclesService } from './vehicles.service.js';
import { VehiclesController } from './vehicles.controller.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UsersModule } from '../users/users.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AiModule } from '../ai/ai.module.js';
import { DanosVehiculoService } from './danos-vehiculo.service.js';
import { AvisosRetrasoService } from './avisos-retraso.service.js';
import { VehiculosEstatusController } from './vehiculos-estatus.controller.js';
import { VehiculosEstatusService } from './vehiculos-estatus.service.js';

@Module({
  imports: [PrismaModule, AuthModule, UsersModule, NotificationsModule, AiModule],
  // Estatus y préstamos primero: rutas fijas antes que las de `:id`.
  controllers: [VehiculosEstatusController, VehiclesController],
  providers: [VehiclesService, DanosVehiculoService, AvisosRetrasoService, VehiculosEstatusService],
  exports: [VehiclesService, DanosVehiculoService],
})
export class VehiclesModule {}
