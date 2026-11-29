import { Controller, ForbiddenException, Get, Global, Module, Query, UseGuards } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { PERMISSIONS } from '../permissions.js';
import { CurrentUser } from '../current-user.decorator.js';
import { esSuperAdmin } from '../tenant/module-policy.js';
import { CajaNegraService } from './caja-negra.service.js';

/**
 * Solo la plataforma: el resumen junta los errores de TODAS las empresas, y `CONSOLE_ADMIN` lo tienen también los
 * roles de cada empresa. Por eso, además del permiso, quien pregunta debe ser super administrador.
 */
@Controller('audit/caja-negra')
@UseGuards(RbacGuard)
export class CajaNegraController {
  constructor(private readonly caja: CajaNegraService) {}

  @Get()
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  resumen(@CurrentUser() user: any, @Query('horas') horas?: string) {
    if (!esSuperAdmin(user)) {
      throw new ForbiddenException('Solo la plataforma ve la caja negra de errores: reúne las fallas de todas las empresas.');
    }
    return this.caja.resumen(horas ? Number(horas) : 24);
  }
}

/** Global para que el filtro de excepciones (registrado en `app.module.ts`) pueda recibir el servicio. */
@Global()
@Module({
  imports: [PrismaModule],
  controllers: [CajaNegraController],
  providers: [CajaNegraService],
  exports: [CajaNegraService],
})
export class CajaNegraModule {}
