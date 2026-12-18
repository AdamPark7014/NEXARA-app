import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { DesempenoController } from './desempeno.controller.js';
import { DesempenoService } from './desempeno.service.js';
import { AtencionService } from './atencion.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [DesempenoController],
  providers: [DesempenoService, AtencionService],
  // El perfil único (6.6) enseña el resumen de cada persona con estas mismas reglas.
  exports: [DesempenoService],
})
export class DesempenoModule {}
