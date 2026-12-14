import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ActivitiesModule } from '../activities/activities.module.js';
import { OperativoController } from './operativo.controller.js';
import { OperativoService } from './operativo.service.js';

/** Vertiente Operativo de Core (`/erp/operativo`). */
@Module({
  imports: [PrismaModule, ActivitiesModule],
  controllers: [OperativoController],
  providers: [OperativoService],
  exports: [OperativoService],
})
export class OperativoModule {}
