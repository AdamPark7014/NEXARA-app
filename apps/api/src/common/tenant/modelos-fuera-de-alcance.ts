/**
 * Modelos de Prisma que tienen columna `companyId` pero NO están en `TENANT_SCOPED_MODELS`: el middleware no les pone
 * el filtro de empresa solo, así que cada consulta debe llevar `companyId` a mano (`companyWhere`) o llegar por un padre
 * que sí está filtrado.
 *
 * Foto del 28-11-2026: 58 tablas. Revisión del 29-11-2026 (lectura del código, una consulta a la vez; datos de
 * producción solo con SELECT): ya no queda ninguna sin decidir. Cada una es una de estas:
 *   - REVISADO · GLOBAL        : es de la plataforma o se consulta sin empresa a propósito.
 *   - REVISADO · POR_PADRE     : solo se llega por un padre que ya se filtró por empresa (`padre` dice cuál).
 *   - REVISADO · FILTRA_A_MANO : todas sus consultas llevan `companyId` (o la llave única lo incluye). Son las
 *                                candidatas a pasar a `tenant-models.ts`, de una en una y con prueba.
 *   - FUGA                     : hay una consulta alcanzable con la sesión de otra empresa. `donde` dice el archivo y la
 *                                línea; `viva` dice si hoy, con los datos de producción, ya se puede usar.
 *
 * La prueba `modelos-fuera-de-alcance.spec.ts` falla si aparece una tabla nueva con `companyId` que no esté ni en
 * `tenant-models.ts` ni aquí, o si las FUGA suben del tope (`FUGAS_MAXIMAS`, en la prueba). Una tabla nueva se
 * decide al agregarla: no hay estado «pendiente». Al arreglar una fuga, la tabla pasa a REVISADO y el tope baja.
 * Cerradas el 29-11-2026: CommercialRule (H3), FeatureFlag (H5) y la defensa de SystemSetting (N1); además H4 (sumar,
 * reasignar o pedir apoyo a gente de otra empresa) y N2 (filtro «empresa si no es nula») en las pantallas de equipo.
 * Los arreglos propuestos están en
 * `C:/dev/datos/proyectos-claude/nexara/ola2-historial/tablas-empresa-2026-11-29.md`.
 *
 * Dos cuidados que la prueba vigila (los dos salieron de la revisión de este archivo):
 *   - Una FUGA solo cuenta si la consulta la alcanza una ruta. Cada archivo:línea de `donde` debe caer dentro de un
 *     método que alguien llama desde el código (o dentro de un controlador). Una función que solo usan scripts o
 *     pruebas, como `equiposParaAviso`, no es una fuga.
 *   - Los lectores de `LECTORES_DE_AJUSTE_SIN_EMPRESA` miran cualquier fila a propósito: no se les pone `companyId`.
 *
 * Límites de la revisión: no se probó contra una base con dos empresas con datos propios en la misma tabla, y las
 * rutas con muchas consultas (actividades) se revisaron por sus entradas y por las consultas sin `companyId`, no por
 * cada llamada de las notificaciones.
 */
export type ClaseSegura = 'GLOBAL' | 'POR_PADRE' | 'FILTRA_A_MANO';
export type Gravedad = 'alta' | 'media' | 'baja';

export type ModeloFuera = {
  estado: 'REVISADO' | 'FUGA';
  nota: string;
  /** REVISADO: por qué es seguro. */
  clase?: ClaseSegura;
  /** POR_PADRE: el modelo que ya se filtró por empresa y por el que se llega. */
  padre?: string;
  /** FUGA: `archivo:línea` (desde `apps/api/src`) de cada consulta o ruta que la deja pasar. */
  donde?: string[];
  gravedad?: Gravedad;
  /** FUGA: ¿se puede usar hoy con los datos de producción del 29-11-2026? Falso = latente. */
  viva?: boolean;
};

const GLOBAL = (nota: string): ModeloFuera => ({ estado: 'REVISADO', clase: 'GLOBAL', nota });
const POR_PADRE = (padre: string, nota: string): ModeloFuera => ({ estado: 'REVISADO', clase: 'POR_PADRE', padre, nota });
const A_MANO = (nota: string): ModeloFuera => ({ estado: 'REVISADO', clase: 'FILTRA_A_MANO', nota });
const FUGA = (gravedad: Gravedad, viva: boolean, donde: string[], nota: string): ModeloFuera => ({
  estado: 'FUGA',
  gravedad,
  viva,
  donde,
  nota,
});

export const MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE: Record<string, ModeloFuera> = {
  // ── Plataforma y reglas globales ────────────────────────────────────────────────────────────────────────────────
  SupplierCatalogSyncRun: GLOBAL('A propósito: la sincronización del catálogo de CT corre sin petición ni empresa (cron). Todas sus filas (más de 2,500) tienen companyId nulo.'),
  FeatureFlag: GLOBAL(
    'A propósito: las banderas de plataforma (companyId nulo) se leen sin empresa y rigen para todas. CERRADA el 29-11-2026 (H5): PATCH, POST y DELETE de /api/lab/flags los pasaba el CEO de cualquier empresa (lab.access y la matriz de URL) sin ser super administrador; ahora lab.controller.ts exige super administrador en los tres (403 para el resto) y leer la lista sigue como siempre. Lo vigila lab/lab.controller.flags.spec.ts. Hoy solo se leen lab.ai.live y product.ai.triage.',
  ),
  SystemSetting: GLOBAL(
    'A propósito: las filas de plataforma (companyId nulo) valen para todas; lo vigila system-settings-tenant.spec.ts. Tres claves de plataforma se leen mirando CUALQUIER fila, sin empresa (ver LECTORES_DE_AJUSTE_SIN_EMPRESA): audit.retencion_dias, visibilidad.compartimentada y vehiculos.captura_guiada. Eso es el diseño y NO se arregla en los lectores: PUT /api/settings guarda la fila con la empresa de quien llama, y la del super administrador nunca es nula, así que un lector que pidiera companyId nulo no vería lo que se fije por la API. La defensa está en la escritura y quedó CERRADA el 29-11-2026 (N1): settings.controller.ts (CLAVE_DE_PLATAFORMA) exige super administrador para esas tres claves igual que para piloto., reglas., salud., ia. y pulso. (403 para el administrador de una empresa; lo vigila settings.controller.plataforma.spec.ts). Los lectores no se tocan.',
  ),
  UserCompany: GLOBAL('A propósito: es la tabla de membresías. Se consulta por usuario (el de la sesión o uno ya validado) o por empresa; ninguna ruta lista membresías de otra empresa.'),
  PilotoHallazgo: GLOBAL('A propósito: es de la plataforma. La consulta del vigilante de reglas solo devuelve ids y cruza empresas, y solo la lee el super administrador con bypass (common/vigilante).'),
  FolioCounter: A_MANO('El contador solo se toca por SQL con companyId (common/folio/folio.service.ts): next() exige una empresa válida.'),

  // ── Catálogos y reglas comerciales ──────────────────────────────────────────────────────────────────────────────
  CredentialVaultEntry: POR_PADRE('User', 'Se llega por la cuenta ya validada como miembro de la empresa (account-access cuentaVisible, users.service). revelar() compara companyId y guardadas() filtra por empresa; la llave única es userId.'),
  CotizacionPlantilla: A_MANO('Solo la toca cotizaciones.service.ts (plantillasDb): listar, leer y crear llevan companyId, y archivar busca antes con companyId.'),
  SupplierPurchaseOrder: A_MANO('Solo smart-quote/orders/ct-purchase-order.service.ts: toda consulta lleva companyId y cada update va después de un findFirst con companyId.'),
  LaborRateCard: A_MANO('smart-quote/labor/labor-catalog.service.ts: companyWhere o la llave única companyId_code en cada consulta.'),
  LaborRule: POR_PADRE('LaborRateCard', 'Ninguna consulta directa: solo el include de las tarifas, que ya se filtran por empresa. 0 filas en producción.'),
  CommercialRule: A_MANO('smart-quote/rules/commercial-rules.service.ts: toda consulta lleva companyWhere. CERRADA el 29-11-2026 (H3): PUT /api/smart-quote/rules con un id actualizaba por id sin companyId (vendedor y coord_ventas de otra empresa podían reescribir el margen mínimo); ahora actualiza con id Y empresa en la misma consulta y una regla ajena responde 404 como una que no existe. Lo vigila commercial-rules.service.spec.ts.'),
  LogisticsZoneRate: A_MANO('smart-quote/configurator/solution-configurator.service.ts: llave única companyId_zoneCode y companyWhere.'),
  SalesClientSector: POR_PADRE('SalesClient', 'Se llega por el cliente comercial, que el middleware ya filtra: ventas.service.ts addClientSector y removeClientSector cargan el cliente con companyWhere antes de tocar la tabla.'),
  ProveedorContabilizacionRegla: A_MANO('accounting/buzon-sat/poliza-propuesta.service.ts: la llave única es companyId_supplierRfc en las tres consultas.'),
  SupplierPriceBreak: A_MANO('procurement/wholesale.service.ts: companyWhere en lecturas y bajas, y el alta valida proveedor y producto de la empresa antes del upsert.'),

  // ── Personal, horarios y nómina ─────────────────────────────────────────────────────────────────────────────────
  ViaticoReparto: A_MANO('viaticos.service.ts lleva companyWhere. La única consulta sin empresa (deshacer.service.ts, deleteMany por viaticoId) corre después de validar cada viático con el filtro de empresa.'),
  LocationStatusEvent: A_MANO('attendance/estado-ubicacion.ts: sus tres consultas llevan companyId.'),
  WorkSchedule: POR_PADRE('User', 'Se llega por personas del equipo de la empresa (me/horas-extra.service.ts valida con teamBoard.resolveScope). La llave única es userId, no (userId, empresa): una persona en dos empresas comparte la fila.'),
  PlantillaTurno: A_MANO('attendance/horario/horario.service.ts: todas con companyId.'),
  HorarioDia: POR_PADRE('User', 'horario.service.ts valida a la persona contra cargarPersonas(empresa) antes de leer o escribir. La llave única es (userId, fecha), sin empresa: una persona en dos empresas comparte el día.'),
  ProductividadParametro: A_MANO('attendance/horario/horario.service.ts: lecturas y upsert con companyId.'),
  ReglaAprobacion: A_MANO('parametros/reglas-aprobacion.service.ts (lecturas y escrituras con companyId) y common/escalacion/fuentes-escalacion.ts (job de todas las empresas: filtra por la companyId de cada viático).'),
  AttendanceJustification: A_MANO('attendance-justifications.service.ts: alta valida a la persona como miembro y borrar busca antes con companyWhere. Las lecturas de kpis-equipo llevan el filtro de empresa.'),
  NominaPagoAjuste: A_MANO('employee-payments/nomina-pago.service.ts: todas las consultas llevan companyId y el comprobante se busca con companyId.'),
  NominaPagoRegistro: A_MANO('employee-payments/nomina-pago.service.ts y employee-payments.service.ts: todas con companyId.'),
  NominaPagoPeriodo: A_MANO('employee-payments/periodos/pagos-periodo.service.ts: todas las lecturas y escrituras con companyId.'),
  NominaRecibo: A_MANO('employee-payments/recibos/recibos-nomina.service.ts, employee-payments.service.ts (anular) y chat/ligas/ligas.service.ts: todas las lecturas y escrituras con companyId; las de /me además con userId de la sesión.'),
  NominaReciboCorreo: A_MANO('recibos-nomina.service.ts: se crea con la companyId del recibo y se lee por el recibo ya filtrado. El cron revisarPendientes recorre todas las empresas a propósito: solo consulta el estado en Brevo y actualiza por id.'),

  // ── Actividades y reuniones ─────────────────────────────────────────────────────────────────────────────────────
  ActivityPeerRequest: A_MANO('me/peer-requests.service.ts: toda consulta lleva companyId y cada update va después de un findFirst con companyId. Desde el 29-11-2026 (H4) el destinatario de create() también tiene que ser de la empresa (membresía): una persona ajena responde 404 sin dar su nombre ni su correo. Lo vigila me/peer-requests.empresa.spec.ts.'),
  ActivityAssignee: POR_PADRE('Activity', 'Se llega por una actividad cargada con el filtro de empresa (loadActivity, loadActivityChain, getOrCreateActivityEvidence, filaAsignada). Las lecturas por persona llevan companyId o userId de la sesión. Revisadas las entradas y las consultas sin companyId; las 62 llamadas de notificaciones y crons no una por una.'),
  ActivityScheduleChange: A_MANO('activities/activity-team.service.ts: alta y lectura con companyId.'),
  ActivityNonCompliance: A_MANO('activities/activity-non-compliance.service.ts, incumplimiento-lectura.ts y attendance.service.ts: toda consulta lleva companyId; el delete va sobre filas leídas con companyId.'),
  ActivityEvidenceReview: A_MANO('Lleva companyId en cada consulta. En me/kpis-equipo.service.ts el filtro era «companyId si no es nulo», que abría todo si faltaba; desde el 29-11-2026 (N2) usa companyWhere: sin empresa no encuentra nada. Lo vigila me/sin-empresa-no-abre-todo.spec.ts.'),
  ActivityGeofenceAlert: POR_PADRE('Activity', 'Solo se consulta por actividad y por la persona de la sesión (activity-geofence.service.ts, activity-evidence.controller.ts). justificar() exige que la alerta sea de quien llama.'),
  ActivityEvidenceField: A_MANO('activities/evidence/activity-evidence-fields.service.ts: carga la actividad con empresa y todas las consultas llevan companyId.'),
  ActivityEvidenceFieldPhoto: A_MANO('activity-evidence-fields.service.ts lleva companyId. Una lectura sin empresa por ruta de archivo (common/visibilidad/visibilidad.service.ts:190) solo devuelve userId para decidir si se abre el archivo.'),
  ActivityReassignment: A_MANO('activity-team.service.ts: companyId en alta y lecturas. La lectura de activity-evidence.service.ts va con una actividad ya cargada con empresa. Desde el 29-11-2026 (H4) reassign() y addMember() exigen que la persona que entra sea de la empresa (membresía): una ajena responde 404. Lo vigila activities/activity-team.empresa-ajena.spec.ts.'),
  ActivityIncident: A_MANO('activities/activity-issues.service.ts: loadActivity con empresa y companyWhere en todas las consultas; resolver y reabrir buscan antes con companyWhere.'),
  ActivityRecommendation: A_MANO('activities/activity-issues.service.ts: igual que las incidencias.'),
  OperationalMeeting: A_MANO('meetings/meetings.service.ts, grabacion.service.ts y acta-ia.service.ts: companyWhere en cada consulta. El guard de visibilidad (meetings/visibilidad.ts:67) lee sin empresa solo para decidir si se ve; el servicio vuelve a filtrar.'),
  MeetingRecording: POR_PADRE('OperationalMeeting', 'Cada ruta de grabacion.service.ts llama antes a reunion(id, empresa) con companyWhere; las tareas de cola reciben empresa y reunión de su propio encolado.'),
  MeetingAgreement: A_MANO('meetings/meetings.service.ts: companyWhere en todas y la reunión se carga con empresa antes de tocar acuerdos.'),

  // ── INTEGRA ─────────────────────────────────────────────────────────────────────────────────────────────────────
  // Las rutas llegan por `resolveClient({ companyId, siteId })`, que valida el sitio. Las tres excepciones que había
  // (/api/noc, /api/integra/sync y wire/unwire) se cerraron el 29-11-2026.
  IntegraSite: A_MANO('29-11-2026: syncSite exige integraSite.findFirst({ id, companyId }) antes de crear la corrida y compara el sitio resuelto con el pedido; wireDevices, unwireDevices y equiposParaAviso hacen la misma comparación; issueToken y unwire escriben sobre { id, companyId }; el flujo en vivo (IntegraPushService.stream) comprueba { id, companyId } al suscribirse; el NOC (noc/adapters/integra.adapter.ts) filtra sitios y tablas hijas con companyWhere.'),
  IntegraEdgeAgent: A_MANO('integra-edge.service.ts: issueEnrollToken, list y revoke llevan companyId. enroll, heartbeat y peers entran por token propio de la caja o del reconciliador, a propósito.'),
  IntegraRegion: POR_PADRE('IntegraSite', '29-11-2026: syncSite valida el sitio de la empresa antes de crear la corrida y de escribir; las demás rutas usan el sitio resuelto por empresa.'),
  IntegraCamera: A_MANO('29-11-2026: syncSite exige integraSite.findFirst({ id, companyId }) antes de crear la corrida y compara el sitio resuelto con el pedido; wireDevices, unwireDevices y equiposParaAviso hacen la misma comparación; issueToken y unwire escriben sobre { id, companyId }; el flujo en vivo (IntegraPushService.stream) comprueba { id, companyId } al suscribirse; el NOC (noc/adapters/integra.adapter.ts) filtra sitios y tablas hijas con companyWhere.'),
  IntegraDetectionProfile: POR_PADRE('IntegraSite', 'integra-detection.service.ts resuelve el sitio con resolveClient y usa resolved.siteId en cada consulta.'),
  IntegraCameraCapability: POR_PADRE('IntegraSite', 'integra-detection.service.ts y integra-warmup.service.ts usan resolved.siteId o el sitio leído por empresa.'),
  IntegraRecurringVisitor: A_MANO('integra-recurring-visitors.service.ts: lecturas con companyId, y cada update va sobre una fila leída con companyId. expireDue() del cron corre sin empresa a propósito.'),
  IntegraRoomBooking: POR_PADRE('IntegraSite', 'integra-spaces.service.ts resuelve el sitio con integraSite.findFirst({ id, companyId }) y cancelar busca antes con empresa.'),
  IntegraSpacePolicy: POR_PADRE('IntegraSite', 'integra-spaces.service.ts: mismo sitio ya validado por empresa.'),
  IntegraDoor: A_MANO('29-11-2026: syncSite exige integraSite.findFirst({ id, companyId }) antes de crear la corrida y compara el sitio resuelto con el pedido; wireDevices, unwireDevices y equiposParaAviso hacen la misma comparación; issueToken y unwire escriben sobre { id, companyId }; el flujo en vivo (IntegraPushService.stream) comprueba { id, companyId } al suscribirse; el NOC (noc/adapters/integra.adapter.ts) filtra sitios y tablas hijas con companyWhere.'),
  IntegraAlarmAck: A_MANO('integra-artemis.service.ts: lectura con companyId y upsert con el sitio resuelto.'),
  IntegraSocAlarm: A_MANO('integra-acs-alarms.service.ts: ack, limpiar y ticket buscan con id y companyId; el alta entra por el sitio autenticado con su token.'),
  IntegraFloorplan: A_MANO('integra-artemis.service.ts: lecturas con companyId, alta con el sitio resuelto y los pines se buscan por el plano de la empresa.'),
  IntegraPerson: POR_PADRE('IntegraSite', '29-11-2026: syncSite valida el sitio de la empresa antes de crear la corrida y de escribir; las demás rutas usan el sitio resuelto por empresa.'),
  IntegraPersonCard: POR_PADRE('IntegraSite', '29-11-2026: syncSite valida el sitio de la empresa antes de crear la corrida y de escribir; las demás rutas usan el sitio resuelto por empresa.'),
  IntegraPersonDeletePending: POR_PADRE('IntegraSite', '29-11-2026: syncSite valida el sitio de la empresa antes de crear la corrida y de escribir; las demás rutas usan el sitio resuelto por empresa.'),
  IntegraPushEvent: A_MANO('Los eventos entran por el sitio autenticado con su token (siteForToken) y se leen con companyId (integra-push.service.ts). La purga y la salud leen sin empresa a propósito (cron y resumen de plataforma).'),
  IntegraDevice: A_MANO('29-11-2026: syncSite exige integraSite.findFirst({ id, companyId }) antes de crear la corrida y compara el sitio resuelto con el pedido; wireDevices, unwireDevices y equiposParaAviso hacen la misma comparación; issueToken y unwire escriben sobre { id, companyId }; el flujo en vivo (IntegraPushService.stream) comprueba { id, companyId } al suscribirse; el NOC (noc/adapters/integra.adapter.ts) filtra sitios y tablas hijas con companyWhere.'),

  // ── Servicios (vertiente 2, 14-12-2026): servicios/servicios.service.ts resuelve la empresa con this.empresa(companyId) y la pone en cada where; el portal usa la de su sesión (servicios-portal.service.ts) ──
  ServicioCliente: A_MANO('Toda lectura y escritura lleva { id, companyId } o { companyId } (servicios.service.ts); el portal llega con el companyId de su sesión firmada y vigente() lo comprueba en cada petición.'),
  ServicioSucursal: A_MANO('Se busca por { id, companyId } o por clienteId de un cliente ya validado en la empresa; el correo del portal es único por empresa.'),
  ServicioTicket: A_MANO('ticketVisible() exige { id, companyId } antes de cualquier acción; ticketsDe() filtra por companyId; el portal además exige clienteId y sucursalId de su sesión.'),
  ServicioVisita: A_MANO('Se crea con el companyId del ticket ya validado y se lee por ticketId o por el usuario de la sesión.'),
  ServicioEvidencia: A_MANO('Se crea con el companyId del ticket ya validado y se lee por ticketId.'),
  ServicioEstancia: A_MANO('Se crea y se lee por clienteId de un cliente ya validado con { id, companyId }.'),
  // ── Caja fuerte de clientes (16-12-2026): servicios/boveda.service.ts ──
  ServicioSecreto: A_MANO('Se lee por { id, companyId } o por clienteId de un cliente ya validado con { id, companyId }; el portal además exige portalAlcanza() con el cliente y la sucursal de su sesión. Cifrado atado a companyId y clienteId (AAD).'),
  ServicioBovedaEvento: A_MANO('Se escribe con el companyId del cliente ya validado y se lee con { companyId, clienteId } (y sucursalId en el portal de una sucursal).'),

  // ── Llamadas y videollamadas (16-12-2026, migración 20261216074500) ──
  Llamada: A_MANO('llamadas.service.ts: el personal solo actúa sobre una llamada donde es participante (miParticipacion busca su fila por userId); historial y activas filtran por companyId; el portal exige { id, companyId, servicioClienteId } de su sesión; los invitados entran por el código de su reunión.'),

  // ── Operativo y Documentos (14-12-2026, migración 20261214030000) ──
  ClienteFinal: A_MANO('operativo.service.ts, documentos.service.ts y destino-cotizacion.service.ts leen con { companyId } o { id, companyId }; las ediciones van después de ese findFirst.'),
  AsistenteMensaje: A_MANO('asistente-memoria.service.ts es el único que la toca y toda consulta lleva { companyId, userId } de la sesión: nadie lee la conversación de otra persona.'),
  AsistenteConocimiento: A_MANO('asistente-conocimiento.service.ts lista y lee con companyId, y edita o borra con { id, companyId }; paraIA() filtra además por ámbito, activo y audiencia.'),
  AsistentePublicoMensaje: A_MANO('asistente-publico.service.ts escribe con la empresa pública resuelta en el servidor y la lista de dirección filtra por companyId.'),
  SoporteCaso: A_MANO('soporte.service.ts es el único que la toca: guarda con la empresa de la sesión, la bandeja lista y cuenta por companyId, y marcar() busca con { id, companyId } antes de actualizar.'),
  Documento: A_MANO('documentos.service.ts lista con companyId, busca con { id, companyId, deletedAt: null } antes de editar, emitir o borrar, y el folio se calcula por empresa.'),
  IntegraVehicle: POR_PADRE('IntegraSite', '29-11-2026: syncSite valida el sitio de la empresa antes de crear la corrida y de escribir; las demás rutas usan el sitio resuelto por empresa.'),
  IntegraSyncRun: POR_PADRE('IntegraSite', '29-11-2026: syncSite valida el sitio de la empresa antes de crear la corrida y de escribir; las demás rutas usan el sitio resuelto por empresa.'),
};

/**
 * Claves de `system_settings` que su lector busca mirando CUALQUIER fila (sin `companyId`), de plataforma o de empresa,
 * y a propósito. Razón: `PUT /api/settings` guarda la fila con la empresa de quien llama (`SettingsService.upsert`), y
 * la empresa de un super administrador nunca es nula (`CompanyService.resolveForUser`). Si el lector pidiera
 * `companyId: null`, no vería nunca lo que se fije por la API ni por la web: solo lo que se escriba por SQL.
 *
 * NO se les agrega `companyId: null`. Lo que protege a las demás empresas es quién escribe: `settings.controller.ts`
 * (`CLAVE_DE_PLATAFORMA`) debe exigir super administrador para estas tres claves, igual que para `piloto.`, `reglas.`,
 * `salud.`, `ia.` y `pulso.`. Hecho el 29-11-2026 (N1): `settings.controller.plataforma.spec.ts` lo vigila.
 *
 * `archivo` es la ruta desde `apps/api/src`. La prueba lee cada archivo y verifica que su `systemSetting.findFirst`
 * no fije `companyId`.
 */
export const LECTORES_DE_AJUSTE_SIN_EMPRESA: ReadonlyArray<{ clave: string; archivo: string }> = [
  { clave: 'audit.retencion_dias', archivo: 'audit/audit-retencion.ts' },
  { clave: 'visibilidad.compartimentada', archivo: 'common/visibilidad/visibilidad.service.ts' },
  { clave: 'vehiculos.captura_guiada', archivo: 'vehicles/interruptor-vehiculos.ts' },
];
