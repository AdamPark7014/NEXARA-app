import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ActivitiesModule } from '../activities/activities.module.js';
import { OperativoController } from './operativo.controller.js';
import { OperativoService } from './operativo.service.js';
import { ProspectosService } from './prospectos.service.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';

/** Vertiente Operativo de Core (`/erp/operativo`). */
@Module({
  imports: [PrismaModule, ActivitiesModule, ProjectsModule, ServiciosModule],
  controllers: [OperativoController],
  providers: [OperativoService, ProspectosService],
  exports: [OperativoService, ProspectosService],
})
export class OperativoModule {}
