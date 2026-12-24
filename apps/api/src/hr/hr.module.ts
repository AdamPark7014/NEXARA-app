import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AprobacionesModule } from '../common/aprobaciones/aprobaciones.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { HrService } from './hr.service.js';
import { HrController } from './hr.controller.js';
import { IncidenciasPersonalService } from './incidencias/incidencias-personal.service.js';
import { IncidenciasHechosService } from './incidencias/incidencias-hechos.service.js';
import { IncidenciasSolasService } from './incidencias/incidencias-solas.service.js';
import { IncidenciasTableroService } from './incidencias/incidencias-tablero.service.js';
import { MisIncidenciasController } from './incidencias/mis-incidencias.controller.js';
import { MeModule } from '../me/me.module.js';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { IncidenciasPersonalController } from './incidencias/incidencias-personal.controller.js';
import { ExpedienteService } from './expediente/expediente.service.js';
import { ExpedienteController } from './expediente/expediente.controller.js';
import { PersonalImportService } from './personal-import/personal-import.service.js';
import { PersonalImportController } from './personal-import/personal-import.controller.js';
import { RhAlertasService } from './alertas/rh-alertas.service.js';
import { RhSolicitudesService } from './rh-solicitudes.service.js';
import { RhSolicitudesController } from './rh-solicitudes.controller.js';
import { MedidasDisciplinariasService } from './medidas-disciplinarias/medidas-disciplinarias.service.js';
import { MedidasDisciplinariasController } from './medidas-disciplinarias/medidas-disciplinarias.controller.js';
import { CargosPerdidaService } from './cargos-perdida/cargos-perdida.service.js';
import { AusenciasService } from './ausencias/ausencias.service.js';
import { AusenciasController } from './ausencias/ausencias.controller.js';
import { CargosPerdidaController } from './cargos-perdida/cargos-perdida.controller.js';
import { ArchivosRhService } from './archivos/archivos-rh.service.js';
import { ArchivosRhController } from './archivos/archivos-rh.controller.js';

@Module({
  imports: [PrismaModule, AuthModule, AprobacionesModule, NotificationsModule, MeModule, AttendanceModule],
  providers: [
    HrService,
    IncidenciasPersonalService,
    IncidenciasHechosService,
    IncidenciasSolasService,
    IncidenciasTableroService,
    ExpedienteService,
    PersonalImportService,
    RhAlertasService,
    RhSolicitudesService,
    MedidasDisciplinariasService,
    CargosPerdidaService,
    AusenciasService,
    ArchivosRhService,
  ],
  controllers: [
    HrController,
    IncidenciasPersonalController,
    MisIncidenciasController,
    ExpedienteController,
    PersonalImportController,
    RhSolicitudesController,
    MedidasDisciplinariasController,
    CargosPerdidaController,
    AusenciasController,
    ArchivosRhController,
  ],
  exports: [HrService, AusenciasService, IncidenciasPersonalService, ExpedienteService],
})
export class HrModule {}
