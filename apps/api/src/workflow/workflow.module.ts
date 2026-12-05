import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { WorkflowService } from './workflow.service.js';
import { WorkflowController } from './workflow.controller.js';
import { AutoApprovalService } from './auto-approval.service.js';
import { WorkflowSeedService } from './workflow-seed.service.js';
import { WorkflowTimeoutCronService } from './workflow-timeout.cron.js';
import { ApprovalThresholdService } from './approval-thresholds.service.js';
import { DelegacionAprobacionesService } from './delegacion-aprobaciones.service.js';
import { DelegacionAprobacionesController } from './delegacion-aprobaciones.controller.js';
import { MiFirmaService } from './mi-firma.service.js';
import { ActivitiesModule } from '../activities/activities.module.js';

@Module({
  imports: [PrismaModule, AuthModule, NotificationsModule, ActivitiesModule],
  providers: [
    WorkflowService,
    AutoApprovalService,
    WorkflowSeedService,
    WorkflowTimeoutCronService,
    ApprovalThresholdService,
    DelegacionAprobacionesService,
    MiFirmaService,
  ],
  controllers: [WorkflowController, DelegacionAprobacionesController],
  exports: [WorkflowService, AutoApprovalService, WorkflowSeedService, ApprovalThresholdService, DelegacionAprobacionesService],
})
export class WorkflowModule {}
