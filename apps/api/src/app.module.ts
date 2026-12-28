import { Module } from '@nestjs/common';
import { ParametrosModule } from './parametros/parametros.module.js';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ActividadAjenaInterceptor } from './activities/actividad-ajena.interceptor.js';
import { PartesOcultasInterceptor } from './common/rbac/partes-ocultas.interceptor.js';
import { AllExceptionsFilter } from './common/errors/all-exception.filter';
import { CajaNegraModule } from './common/caja-negra/caja-negra.module';
import { CajaNegraService } from './common/caja-negra/caja-negra.service';
import { ReglasNuevasModule } from './common/reglas-nuevas/reglas-nuevas.service';
import { ExpedienteModule } from './common/expediente/expediente.service';
import { VigilanteReglasModule } from './common/vigilante/vigilante-reglas.service';
import { EscalacionModule } from './common/escalacion/escalacion.module';
import { ControlModule } from './common/control/control.module';
import { appLogger } from './common/errors/logger';
import { Reflector } from '@nestjs/core';
import { CoreModule } from './common/core.module';
import { MapsModule } from './common/maps/maps.module';
import { tareasProgramadas } from './common/relevo';
import { AppController } from './app.controller';
import { StripSecretsInterceptor } from './common/security/strip-secrets.interceptor';
import { JornadaAbiertaInterceptor } from './attendance/candado-jornada.interceptor.js';
import { AppService } from './app.service';
import { ExcelExportController } from './common/excel-export.controller';
import { ExcelImportController } from './common/excel-import.controller';
import { ExcelModule } from './common/excel.module';
import { ClientsModule } from './clients/clients.module';
import { PrismaModule } from './prisma/prisma.module';
import { VisibilidadModule } from './common/visibilidad/visibilidad.module.js';
import { FolioModule } from './common/folio/folio.module.js';
import { UsersModule } from './users/users.module';
import { AccountAccessModule } from './account-access/account-access.module.js';
import { AuthModule } from './auth/auth.module';
import { MeModule } from './me/me.module.js';
import { ActivitiesModule } from './activities/activities.module';
import { EvidencesModule } from './evidences/evidences.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { AsignacionesModule } from './asignaciones/asignaciones.module';
import { ExpensesModule } from './expenses/expenses.module';
import { GpsModule } from './gps/gps.module';
import { VehicleGpsModule } from './vehicle-gps/vehicle-gps.module';
import { NotificationsModule } from './notifications/notifications.module.js';
import { AlertsModule } from './alerts/alerts.module.js';
import { DevicesModule } from './devices/devices.module.js';
import { ViaticosModule } from './viaticos/viaticos.module';
import { GestionViaticosModule } from './gestion-viaticos/gestion-viaticos.module.js';
import { AttendanceModule } from './attendance/attendance.module';
import { HorarioModule } from './attendance/horario/horario.module.js';
import { GuardiasModule } from './guardias/guardias.module.js';
import { FestivosModule } from './festivos/festivos.module.js';
import { CorreccionesModule } from './correcciones/correcciones.module.js';
import { DeshacerModule } from './deshacer/deshacer.module.js';
import { SupervisionModule } from './supervision/supervision.module.js';
import { DesempenoModule } from './desempeno/desempeno.module.js';
import { PerfilUnicoModule } from './perfil-unico/perfil-unico.module.js';
import { CostosModule } from './costos/costos.module.js';
import { ProcesoTiemposModule } from './proceso-tiempos/proceso-tiempos.module.js';
import { CotizacionAbiertaModule } from './cotizacion-abierta/cotizacion-abierta.module.js';
import { FormatosActividadModule } from './formatos-actividad/formatos-actividad.module.js';
import { ProjectsModule } from './projects/projects.module';
import { ContactMessagesModule } from './contact-messages/contact-messages.module';
import { NewsletterModule } from './newsletter/newsletter.module';
import { NewsModule } from './news/news.module';
import { EmployeePaymentsModule } from './employee-payments/employee-payments.module';
import { OvertimeModule } from './overtime/overtime.module.js';
import { CotizacionesModule } from './cotizaciones/cotizaciones.module';
import { SmartQuoteModule } from './smart-quote/smart-quote.module.js';
import { ServiceClientsModule } from './service-clients/service-clients.module';
import { ClientAuthModule } from './client-auth/client-auth.module';
import { PortalAuthModule } from './portal-auth/portal-auth.module.js';
import { ServiciosModule } from './servicios/servicios.module.js';
import { ClientPortalModule } from './client-portal/client-portal.module';
import { ServiceSheetsModule } from './service-sheets/service-sheets.module';
import { ClientTicketRequestsModule } from './client-ticket-requests/client-ticket-requests.module';
import { BranchAuthModule } from './branch-auth/branch-auth.module';
import { BranchPortalModule } from './branch-portal/branch-portal.module';
import { VentasModule } from './ventas/ventas.module';
import { ActivityEvidenceModule } from './activities/evidence/activity-evidence.module';
import { ActivityToolsModule } from './activities/tools/activity-tools.module';
import { FinesModule } from './fines/fines.module.js';
import { ToolRequestsModule } from './tool-requests/tool-requests.module.js';
import { LunchBreaksModule } from './attendance/lunch/lunch-breaks.module.js';
import { InventoriesModule } from './inventories/inventories.module.js';
import { AccountingModule } from './accounting/accounting.module.js';
import { WarehouseModule } from './warehouse/warehouse.module.js';
import { ProcurementModule } from './procurement/procurement.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { ChatModule } from './chat/chat.module.js';
import { SalasModule } from './salas/salas.module.js';
import { HealthModule } from './health/health.module';
import { SettingsModule } from './settings/settings.module';
import { UserPreferencesModule } from './user-preferences/user-preferences.module';
import { EmailModule } from './common/email/email.module.js';
import { CronModule } from './common/cron/cron.module.js';
import { HrModule } from './hr/hr.module.js';
import { SearchModule } from './search/search.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { IntegraModule } from './integra/integra.module.js';
import { NasPortalModule } from './nas-portal/nas-portal.module.js';
import { PacModule } from './pac/pac.module.js';
import { MaintenanceContractsModule } from './maintenance-contracts/maintenance-contracts.module.js';
import { MeetingsModule } from './meetings/meetings.module.js';
import { LlamadasModule } from './llamadas/llamadas.module.js';
import { KbModule } from './kb/kb.module.js';
import { CalendarModule } from './calendar/calendar.module.js';
import { CompanyModule } from './company/company.module.js';
import { ExecutiveModule } from './executive/executive.module.js';
import { WorkflowModule } from './workflow/workflow.module.js';
import { ExportsModule } from './exports/exports.module.js';
import { RealtimeModule } from './realtime/realtime.module';
import { PageContentModule } from './page-content/page-content.module.js';
import { CaseStudiesModule } from './case-studies/case-studies.module.js';
import { WebhooksModule } from './webhooks/webhooks.module.js';
import { ObservabilityModule } from './observability/observability.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { AiModule } from './ai/ai.module.js';
import { AsistenteChatModule } from './ai/asistente-chat/asistente-chat.module.js';
import { AsistentePublicoModule } from './ai/asistente-publico/asistente-publico.module.js';
import { ActivityFeedModule } from './activity-feed/activity-feed.module.js';
import { DomainEventsModule } from './domain-events/domain-events.module.js';
import { CelebrationsModule } from './celebrations/celebrations.module.js';
import { CctvDisenosModule } from './cctv-disenos/cctv-disenos.module.js';
import { OperativoModule } from './operativo/operativo.module.js';
import { CrmModule } from './crm/crm.module.js';
import { PanelActividadesModule } from './panel-actividades/panel-actividades.module.js';
import { DocumentosModule } from './documentos/documentos.module.js';

@Module({
  imports: [
    CoreModule,
    MapsModule,
    ExcelModule,
    ObservabilityModule,
    JobsModule,
    RealtimeModule, // @Global() — inyectable desde cualquier módulo
    PrismaModule,
    VisibilidadModule,
    ClientsModule,
    UsersModule,
    AccountAccessModule,
    AuthModule,
    MeModule,
    ActivitiesModule,
    EvidencesModule,
    VehiclesModule,
    AsignacionesModule,
    ExpensesModule,
    GpsModule,
    VehicleGpsModule,
    ...tareasProgramadas(),
    DevicesModule,
    NotificationsModule,
    AlertsModule,
    ParametrosModule,
    ViaticosModule,
    GestionViaticosModule,
    AttendanceModule,
    HorarioModule,
    GuardiasModule,
    FestivosModule,
    DeshacerModule,
    CorreccionesModule,
    SupervisionModule,
    DesempenoModule,
    PerfilUnicoModule,
    CostosModule,
    ProcesoTiemposModule,
    FormatosActividadModule,
    CotizacionAbiertaModule,
    ProjectsModule,
    ContactMessagesModule,
    NewsletterModule,
    NewsModule,
    PageContentModule,
    CaseStudiesModule,
    EmployeePaymentsModule,
    OvertimeModule,
    CotizacionesModule,
    SmartQuoteModule,
    ServiceClientsModule,
    ClientAuthModule,
    PortalAuthModule,
    ServiciosModule,
    ClientPortalModule,
    ServiceSheetsModule,
    ClientTicketRequestsModule,
    BranchAuthModule,
    BranchPortalModule,
    VentasModule,
    ActivityEvidenceModule,
    ActivityToolsModule,
    FinesModule,
    ToolRequestsModule,
    LunchBreaksModule,
    InventoriesModule,
    // ── ERP Servicios IT/CCTV — Backoffice ──
    AccountingModule,
    WarehouseModule,
    ProcurementModule,
    AuditModule,
    AnalyticsModule,
    ChatModule,
    SalasModule,
    HealthModule,
    SettingsModule,
    UserPreferencesModule,
    EmailModule,
    CronModule,
    HrModule,
    SearchModule,
    ActivityFeedModule,
    CatalogModule,
    IntegraModule,
    NasPortalModule,
    PacModule,
    MaintenanceContractsModule,
    MeetingsModule,
    LlamadasModule,
    // Global: once servicios generan folios y todos comparten el contador.
    FolioModule,
    KbModule,
    CalendarModule,
    CompanyModule,
    ExecutiveModule,
    WorkflowModule,
    DomainEventsModule,
    ExportsModule,
    WebhooksModule,
    AiModule,
    AsistenteChatModule,
    AsistentePublicoModule,
    CelebrationsModule,
    CctvDisenosModule,
    OperativoModule,
    CrmModule,
    PanelActividadesModule,
    DocumentosModule,
    CajaNegraModule, // @Global() — cuenta por hora de los errores
    ReglasNuevasModule, // @Global() — reglas nuevas en modo aprendizaje
    ExpedienteModule, // @Global() — historial de cada registro con su antes y su después
    VigilanteReglasModule, // reglas que siempre deben cumplirse en los datos (solo detecta)
    EscalacionModule, // aprobaciones que esperan un sí: cuenta y, con el interruptor, avisa (nunca aprueba)
    ControlModule, // Centro de control: junta en una respuesta lo que ya calculan las piezas de Piloto (solo lee)
  ],
  controllers: [AppController, ExcelExportController, ExcelImportController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useFactory: (cajaNegra: CajaNegraService) => new AllExceptionsFilter(appLogger, cajaNegra),
      inject: [CajaNegraService],
    },
    // Ninguna respuesta lleva passwordHash ni mfaSecret, aunque el servicio devuelva el User completo.
    {
      provide: APP_INTERCEPTOR,
      useClass: StripSecretsInterceptor,
    },
    // Sin entrada registrada no se trabaja: las escrituras piden jornada abierta (Adam, 20-11-2026).
    {
      provide: APP_INTERCEPTOR,
      useClass: JornadaAbiertaInterceptor,
    },
    // Lo que se le quitó a una persona de su perfil tampoco le contesta por la API (Adam, 25-12-2026).
    {
      provide: APP_INTERCEPTOR,
      useClass: PartesOcultasInterceptor,
    },
    // De las actividades, ventas, finanzas y coordinación administrativa solo abren las suyas (Adam, 28-12-2026).
    {
      provide: APP_INTERCEPTOR,
      useClass: ActividadAjenaInterceptor,
    },
  ],
})
export class AppModule {}

