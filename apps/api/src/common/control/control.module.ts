import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { ControlController, ControlService } from './control.service.js';

/**
 * Centro de control de Nexara Piloto (`GET /api/control/resumen`). No importa los módulos de sus fuentes: las pide con
 * `ModuleRef` al atender la petición, así este módulo no cambia el orden de arranque de nadie.
 */
@Module({
  imports: [PrismaModule],
  controllers: [ControlController],
  providers: [ControlService],
})
export class ControlModule {}
