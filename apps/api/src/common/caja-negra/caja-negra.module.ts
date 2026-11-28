import { Controller, Get, Global, Module, Query, UseGuards } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { PERMISSIONS } from '../permissions.js';
import { CajaNegraService } from './caja-negra.service.js';

/** Solo administradores de consola: es información de la plataforma entera, no de una empresa. */
@Controller('audit/caja-negra')
@UseGuards(RbacGuard)
export class CajaNegraController {
  constructor(private readonly caja: CajaNegraService) {}

  @Get()
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  resumen(@Query('horas') horas?: string) {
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
