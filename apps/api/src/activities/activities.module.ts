import { ChatModule } from '../chat/chat.module.js';
import { Module } from '@nestjs/common';
import { ActivitiesService } from './activities.service.js';
import { ActivitiesController } from './activities.controller.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UsersModule } from '../users/users.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AiModule } from '../ai/ai.module.js';
import { TiemposActividadService } from './tiempos-actividad.service.js';
import { PropuestaAlCrearService } from './propuesta-al-crear.service.js';
import { TicketAlertsService } from './ticket-alerts.service.js';
import { ActivityTimeAlertsService } from './activity-time-alerts.service.js';
import { ActivityOverdueAlertsService } from './activity-overdue-alerts.service.js';
import { RecordatoriosJornadaService } from './recordatorios-jornada.service.js';
import { RecordatorioCierreService } from './recordatorio-cierre.service.js';
import { ActivityNonComplianceService } from './activity-non-compliance.service.js';
import { ResumenDiarioService } from './resumen-diario.service.js';
import { ActivityLifecycleService } from './activity-lifecycle.service.js';
import { ActivityTeamService } from './activity-team.service.js';
import { ActivityTeamController, ActivityReassignController, ActivityNoCumplidasController } from './activity-team.controller.js';
import { EquiposActividadController, EquiposCatalogoController } from './equipos/equipos-actividad.controller.js';
import { EquiposActividadService } from './equipos/equipos-actividad.service.js';
import { ActivityIssuesService } from './activity-issues.service.js';
import { ActivityAttachmentsController } from './attachments/activity-attachments.controller.js';
import { ActivityAttachmentsService } from './attachments/activity-attachments.service.js';
import {
  ActivityIssuesReportController,
  ActivityIncidentsController,
  ActivityRecommendationsController,
} from './activity-issues.controller.js';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersModule,
    NotificationsModule,
    AiModule,
    ChatModule,
  ],
  // El orden importa: los controladores con rutas literales van primero para
  // que `activities/reportes/...` no caiga en `activities/:id`.
  controllers: [
    ActivityNoCumplidasController,
    EquiposCatalogoController,
    EquiposActividadController,
    ActivityIssuesReportController,
    ActivityIncidentsController,
    ActivityRecommendationsController,
    ActivityTeamController,
    ActivityReassignController,
    ActivityAttachmentsController,
    ActivitiesController,
  ],
  providers: [
    EquiposActividadService,
    ActivityTeamService,
    ActivityAttachmentsService,
    ActivityIssuesService,
    ActivitiesService,
    PropuestaAlCrearService,
    TicketAlertsService,
    ActivityTimeAlertsService,
    ActivityOverdueAlertsService,
    RecordatoriosJornadaService,
    RecordatorioCierreService,
    ActivityNonComplianceService,
    ResumenDiarioService,
    ActivityLifecycleService,
    TiemposActividadService,
  ],
  exports: [ActivitiesService, PropuestaAlCrearService, ActivityLifecycleService, ActivityTeamService, ActivityNonComplianceService, TiemposActividadService],
})
export class ActivitiesModule {}
