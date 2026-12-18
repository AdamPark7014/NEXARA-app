import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { OperationalProjectsController } from './operational-projects.controller';
import { OperationalProjectsService } from './operational-projects.service';
import { ProyectosProfesionalController } from './proyectos-profesional.controller';
import { ProyectosProfesionalService } from './proyectos-profesional.service';
import { ArchivoProyectosController, ArchivoProyectosService } from './archivo-proyectos';
import { ProyectoProgramacionService } from './proyecto-programacion.service';
import { PrismaModule } from '../prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { ActivitiesModule } from '../activities/activities.module';
import { CotizacionesModule } from '../cotizaciones/cotizaciones.module';
import { CotizacionGanadaController } from './cotizacion-ganada.controller';
import { CotizacionGanadaService } from './cotizacion-ganada.service';
import { ProyectoNasService } from './proyecto-nas.service';
import { ProyectosAvisosModule } from './proyectos-avisos.module';
import { NotificationsModule } from '../notifications/notifications.module';

import { ProyectoExpedienteService } from './proyecto-expediente.service.js';
import { ProyectoPlaneacionService } from './proyecto-planeacion.service.js';

@Module({
  imports: [PrismaModule, RealtimeModule, ActivitiesModule, CotizacionesModule, NotificationsModule, ProyectosAvisosModule],
  controllers: [ProjectsController, OperationalProjectsController, ProyectosProfesionalController, ArchivoProyectosController, CotizacionGanadaController],
  providers: [ArchivoProyectosService, ProjectsService, OperationalProjectsService, ProyectosProfesionalService, ProyectoProgramacionService, CotizacionGanadaService, ProyectoNasService, ProyectoExpedienteService, ProyectoPlaneacionService],
  // `ProyectosProfesionalService` sale para Operativo: un prospecto de un cliente que ya existe abre su proyecto.
  exports: [ProyectosAvisosModule, ProyectosProfesionalService],
})
export class ProjectsModule {}
