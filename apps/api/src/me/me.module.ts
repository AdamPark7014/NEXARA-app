import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ActivitiesModule } from '../activities/activities.module.js';
import { ActivityEvidenceModule } from '../activities/evidence/activity-evidence.module.js';
import { ActivityToolsModule } from '../activities/tools/activity-tools.module.js';
import { ActivitySessionsModule } from '../activities/sessions/activity-sessions.module.js';
import { WorkflowModule } from '../workflow/workflow.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MeController } from './me.controller.js';
import { DecisionesController } from './decisiones.controller.js';
import { DecisionesService } from './decisiones.service.js';
import { MeService } from './me.service.js';
import { MyActivitiesService } from './my-activities.service.js';
import { TeamBoardService } from './team-board.service.js';
import { KpisEquipoService } from './kpis-equipo.service.js';
import { TrasladosEquipoService } from './traslados-equipo.service.js';
import { DireccionController } from './direccion.controller.js';
import { DireccionService } from './direccion.service.js';
import { PeerRequestsService } from './peer-requests.service.js';
import { QueSigueController } from './que-sigue.controller.js';
import { QueSigueService } from './que-sigue.service.js';
import { HorasExtraService } from './horas-extra.service.js';
import { TrayectosService } from '../activities/trayectos/trayectos.service.js';
import { ModulePolicyModule } from '../common/tenant/module-policy.module.js';
import { CredentialVaultModule } from '../credential-vault/credential-vault.module.js';
import { MiPerfilController } from './mi-perfil.controller.js';
import { ResumenMesService } from './resumen-mes.service.js';
import { AvisosPerfilService } from './avisos-perfil.service.js';
import { DispositivosService } from './dispositivos.service.js';
import { FotoPerfilService } from './foto-perfil.service.js';
import { ContrasenaPropiaService } from './contrasena-propia.service.js';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
    ActivitiesModule,
    ActivityEvidenceModule,
    ActivityToolsModule,
    ActivitySessionsModule,
    NotificationsModule,
    // «Te toca decidir» junta las firmas de flujo con lo demás que se aprueba.
    WorkflowModule,
    ModulePolicyModule,
    // Para olvidar lo que la bóveda del dueño tenía de una contraseña que la persona acaba de cambiar.
    CredentialVaultModule,
  ],
  controllers: [DecisionesController, MeController, DireccionController, QueSigueController, MiPerfilController],
  providers: [
    MeService,
    DecisionesService,
    TeamBoardService,
    MyActivitiesService,
    KpisEquipoService,
    TrasladosEquipoService,
    DireccionService,
    QueSigueService,
    // Por nombre: el aviso de «sin actividad» vive en `activities`, que no puede importar este módulo.
    { provide: 'QUE_SIGUE_AVISOS', useExisting: QueSigueService },
    PeerRequestsService,
    HorasExtraService,
    TrayectosService,
    // Perfil de las apps (20-12-2026).
    ResumenMesService,
    AvisosPerfilService,
    DispositivosService,
    FotoPerfilService,
    ContrasenaPropiaService,
  ],
  // Nómina calcula las horas del periodo con el mismo módulo que ve el jefe en los
  // indicadores. Si fueran dos cálculos distintos, tarde o temprano darían distinto.
  // «Corregir» regresa evidencias a revisión con la misma regla de la bandeja de revisión.
  // Incidencias usa el mismo alcance de la pizarra para que cada jefe vea las de su gente.
  exports: [KpisEquipoService, MyActivitiesService, TeamBoardService],
})
export class MeModule {}
