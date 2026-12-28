import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module.js';
import { ActivitiesModule } from '../activities/activities.module.js';
import { ActivityEvidenceModule } from '../activities/evidence/activity-evidence.module.js';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { LunchBreaksModule } from '../attendance/lunch/lunch-breaks.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { DocumentosModule } from '../documentos/documentos.module.js';
import { HrModule } from '../hr/hr.module.js';
import { MeModule } from '../me/me.module.js';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ServiciosModule } from '../servicios/servicios.module.js';
import { ToolRequestsModule } from '../tool-requests/tool-requests.module.js';
import { VehiclesModule } from '../vehicles/vehicles.module.js';
import { AltasService } from './altas.service.js';
import { CorreccionesController } from './correcciones.controller.js';
import { CorreccionesService } from './correcciones.service.js';
import { ActividadCorregible } from './modulos/actividad.js';
import { AsistenciaCorregible } from './modulos/asistencia.js';
import { ComidaCorregible } from './modulos/comida.js';
import { DocumentoCorregible } from './modulos/documento.js';
import { ExtraCorregible } from './modulos/extra.js';
import { HerramientaCorregible } from './modulos/herramienta.js';
import { KitCorregible } from './modulos/kit.js';
import { PermisoCorregible } from './modulos/permiso.js';
import { RecepcionCorregible } from './modulos/recepcion.js';
import { ReunionCorregible } from './modulos/reunion.js';
import { TicketCorregible } from './modulos/ticket.js';
import { VehiculoCorregible } from './modulos/vehiculo.js';
import { PersonasCorreccionService } from './personas.service.js';

/** «Corregir» (24-12-2026): arreglar o pedir arreglar un error desde su propio módulo. */
@Module({
  imports: [
    PrismaModule,
    AccountingModule,
    AuthModule,
    NotificationsModule,
    AttendanceModule,
    LunchBreaksModule,
    ActivitiesModule,
    ActivityEvidenceModule,
    MeModule,
    VehiclesModule,
    ToolRequestsModule,
    ServiciosModule,
    MeetingsModule,
    HrModule,
    DocumentosModule,
  ],
  controllers: [CorreccionesController],
  providers: [
    CorreccionesService,
    AltasService,
    PersonasCorreccionService,
    AsistenciaCorregible,
    ComidaCorregible,
    ActividadCorregible,
    VehiculoCorregible,
    HerramientaCorregible,
    KitCorregible,
    TicketCorregible,
    ReunionCorregible,
    PermisoCorregible,
    ExtraCorregible,
    DocumentoCorregible,
    RecepcionCorregible,
  ],
})
export class CorreccionesModule {}
