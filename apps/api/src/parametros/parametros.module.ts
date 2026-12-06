import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { ParametrosService } from './parametros.service.js';
import { ParametrosController } from './parametros.controller.js';
import { ReglasAprobacionService } from './reglas-aprobacion.service.js';
import { ReglasAprobacionController } from './reglas-aprobacion.controller.js';

/** Global: cualquier servicio pide un parámetro sin importar el módulo. */
@Global()
@Module({
  imports: [PrismaModule, AuditModule],
  providers: [ParametrosService, ReglasAprobacionService],
  controllers: [ParametrosController, ReglasAprobacionController],
  exports: [ParametrosService, ReglasAprobacionService],
})
export class ParametrosModule {}
