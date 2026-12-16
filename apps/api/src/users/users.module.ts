import { Module, forwardRef } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { UsersController } from './users.controller.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { RbacGuard } from '../common/rbac.guard.js';
import { RolesController } from './roles.controller.js';
import { ChatModule } from '../chat/chat.module.js';
import { IntegraModule } from '../integra/integra.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { UsersDelegationService } from './users-delegation.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { BajasController } from './bajas/bajas.controller.js';
import { BajasService } from './bajas/bajas.service.js';
import { MfaService } from './mfa.service.js';
import { CredentialVaultModule } from '../credential-vault/credential-vault.module.js';
import { TraspasoCotizacionesController } from './traspaso-cotizaciones.controller.js';
import { TraspasoCotizacionesService } from './traspaso-cotizaciones.service.js';

@Module({
  imports: [PrismaModule, AuthModule, AuditModule, CredentialVaultModule, NotificationsModule, forwardRef(() => ChatModule), IntegraModule],
  // Las rutas literales de bajas deben registrarse antes de GET users/:id.
  controllers: [BajasController, UsersController, RolesController, TraspasoCotizacionesController],
  providers: [UsersService, UsersDelegationService, BajasService, MfaService, RbacGuard, TraspasoCotizacionesService],
  exports: [UsersService, UsersDelegationService, BajasService],
})
export class UsersModule {}
