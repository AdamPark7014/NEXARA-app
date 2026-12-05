import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { ParametrosService } from './parametros.service.js';
import { ParametrosController } from './parametros.controller.js';

/** Global: cualquier servicio pide un parámetro sin importar el módulo. */
@Global()
@Module({
  imports: [PrismaModule, AuditModule],
  providers: [ParametrosService],
  controllers: [ParametrosController],
  exports: [ParametrosService],
})
export class ParametrosModule {}
