import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { MeModule } from '../me/me.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { CostosModule } from '../costos/costos.module.js';
import { ReportesController } from './reportes/reportes.controller.js';
import { ReportesService } from './reportes/reportes.service.js';

@Module({
  imports: [PrismaModule, AuthModule, MeModule, ProjectsModule, CostosModule],
  providers: [ReportesService],
  controllers: [ReportesController],
})
export class ExportsModule {}
