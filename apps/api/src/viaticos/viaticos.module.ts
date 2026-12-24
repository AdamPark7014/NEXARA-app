import { Module } from '@nestjs/common';
import { ViaticosService } from './viaticos.service.js';
import { ViaticosController } from './viaticos.controller.js';
import { PanelGastosController } from './panel-gastos.controller.js';
import { PanelGastosService } from './panel-gastos.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { UsersModule } from '../users/users.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { WorkflowModule } from '../workflow/workflow.module.js';
import { AccountingModule } from '../accounting/accounting.module.js';
import { GestionViaticosModule } from '../gestion-viaticos/gestion-viaticos.module.js';
import { AuditModule } from '../audit/audit.module.js';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
    UsersModule,
    NotificationsModule,
    WorkflowModule,
    AccountingModule,
    AuditModule,
    GestionViaticosModule,
  ],
  // El panel va primero: sus rutas fijas (`viatics/panel/...`) antes que `viatics/:id`.
  controllers: [PanelGastosController, ViaticosController],
  providers: [ViaticosService, PanelGastosService],
  // `PanelGastosService` lo usa el perfil único (6.6) para «lo mío»: lo que falta comprobar y el vehículo que trae.
  exports: [ViaticosService, PanelGastosService],
})
export class ViaticosModule {}

