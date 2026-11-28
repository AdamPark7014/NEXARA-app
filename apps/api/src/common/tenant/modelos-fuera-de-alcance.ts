/**
 * Modelos de Prisma que tienen columna `companyId` pero NO están en `TENANT_SCOPED_MODELS`: el middleware no les pone
 * el filtro de empresa solo, así que cada consulta debe llevar `companyId` a mano (`companyWhere`).
 *
 * Foto del 28-11-2026: 58 tablas. `REVISADO` = se sabe por qué está fuera. `PENDIENTE` = nadie ha comprobado todavía
 * que todas sus consultas filtran por empresa; es deuda, no visto bueno. La prueba `modelos-fuera-de-alcance.spec.ts`
 * falla si aparece una tabla nueva con `companyId` que no esté ni en `tenant-models.ts` ni aquí: una tabla nueva no
 * puede quedarse fuera sin que alguien lo decida y lo escriba.
 *
 * Al revisar una: o se mueve a `tenant-models.ts` (lo normal) o se le pone aquí su razón y pasa a REVISADO.
 */
export type ModeloFuera = { estado: 'REVISADO' | 'PENDIENTE'; nota: string };

const PENDIENTE = (nota: string): ModeloFuera => ({ estado: 'PENDIENTE', nota });
const REVISADO = (nota: string): ModeloFuera => ({ estado: 'REVISADO', nota });

export const MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE: Record<string, ModeloFuera> = {
  SupplierCatalogSyncRun: REVISADO('A propósito: la sincronización de catálogo corre sin petición ni empresa (cron).'),
  CredentialVaultEntry: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  ActivityPeerRequest: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  ViaticoReparto: PENDIENTE('Personal, horarios y nómina; falta comprobar las consultas directas.'),
  LocationStatusEvent: PENDIENTE('Personal, horarios y nómina; falta comprobar las consultas directas.'),
  WorkSchedule: PENDIENTE('Personal, horarios y nómina; falta comprobar las consultas directas.'),
  PlantillaTurno: PENDIENTE('Personal, horarios y nómina; falta comprobar las consultas directas.'),
  HorarioDia: PENDIENTE('Personal, horarios y nómina; falta comprobar las consultas directas.'),
  ProductividadParametro: PENDIENTE('Personal, horarios y nómina; falta comprobar las consultas directas.'),
  AttendanceJustification: PENDIENTE('Personal, horarios y nómina; falta comprobar las consultas directas.'),
  FeatureFlag: REVISADO('A propósito: hay banderas de plataforma con companyId nulo.'),
  CotizacionPlantilla: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  SupplierPurchaseOrder: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  LaborRateCard: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  LaborRule: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  CommercialRule: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  LogisticsZoneRate: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  SalesClientSector: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  ProveedorContabilizacionRegla: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  SystemSetting: REVISADO('A propósito: las filas de plataforma (companyId nulo) valen para todas; lo vigila system-settings-tenant.spec.ts.'),
  UserCompany: REVISADO('A propósito: es la tabla de membresías; se consulta por usuario para saber a qué empresas entra.'),
  ActivityAssignee: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  ActivityScheduleChange: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  ActivityNonCompliance: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  ActivityEvidenceReview: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  ActivityGeofenceAlert: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  NominaPagoAjuste: PENDIENTE('Personal, horarios y nómina; falta comprobar las consultas directas.'),
  NominaPagoRegistro: PENDIENTE('Personal, horarios y nómina; falta comprobar las consultas directas.'),
  ActivityEvidenceField: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  ActivityEvidenceFieldPhoto: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  ActivityReassignment: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  SupplierPriceBreak: PENDIENTE('Catálogos y reglas comerciales; falta comprobar las consultas directas.'),
  ActivityIncident: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  ActivityRecommendation: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  OperationalMeeting: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  MeetingRecording: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  MeetingAgreement: PENDIENTE('Cuelga de una actividad o reunión ya filtrada; falta comprobar las consultas directas.'),
  FolioCounter: REVISADO('A propósito: el contador se toma dentro de una transacción con la empresa ya resuelta.'),
  IntegraSite: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraEdgeAgent: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraRegion: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraCamera: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraDetectionProfile: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraCameraCapability: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraRecurringVisitor: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraRoomBooking: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraSpacePolicy: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraDoor: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraAlarmAck: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraSocAlarm: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraFloorplan: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraPerson: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraPersonCard: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraPersonDeletePending: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraPushEvent: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraDevice: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraVehicle: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
  IntegraSyncRun: PENDIENTE('INTEGRA: se consulta por sitio; falta comprobar cada consulta.'),
};
