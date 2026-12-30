import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UsersModule } from '../users/users.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AiTriageService } from './ai-triage.service.js';
import { RevisionActividadService } from './revision/revision-actividad.service.js';
import { PrerevisionEvidenciaService } from './revision/prerevision-evidencia.service.js';
import { AiController } from './ai.controller.js';
import { ClaudeService } from './claude/claude.service.js';
import { AsistenteActividadesService } from './asistente/asistente-actividades.service.js';
import { TranscriptorService } from './voz/transcriptor.service.js';
import { ComplejidadService } from './complejidad/complejidad.service.js';
import { EvidenciaSugeridaService } from './evidencia/evidencia-sugerida.service.js';
import { RellenoComplejidadService } from './complejidad/relleno-complejidad.service.js';
import { ReporteUsoIaService } from './uso/reporte-uso-ia.service.js';
import { PerfilPropuestoService } from './perfil/perfil-propuesto.service.js';
import { EstandarService } from './estandar/estandar.service.js';
import { GuardiaIaService } from './claude/guardia-ia.service.js';
import { SaludIaService } from './salud/salud-ia.service.js';
import { RegistroIaService } from './registro/registro-ia.service.js';

@Module({
  // NotificationsModule: la tarjeta de «la IA cayó / volvió» de GuardiaIaService. UsersModule ya lo importa, así que no
  // crea ciclo (NotificationsModule solo depende de PrismaModule, AuthModule y DevicesModule).
  imports: [PrismaModule, AuthModule, UsersModule, NotificationsModule],
  providers: [AiTriageService, ClaudeService, AsistenteActividadesService, TranscriptorService, ComplejidadService, EstandarService, RevisionActividadService, PrerevisionEvidenciaService, GuardiaIaService, SaludIaService, RellenoComplejidadService, ReporteUsoIaService, EvidenciaSugeridaService, PerfilPropuestoService, RegistroIaService],
  controllers: [AiController],
  exports: [AiTriageService, ClaudeService, TranscriptorService, ComplejidadService, EstandarService, RegistroIaService],
})
export class AiModule {}
