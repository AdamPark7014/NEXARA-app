import SwiftUI

enum CoreDetailTab: String, CaseIterable, Identifiable {
    case detalle, evidencias, historial

    var id: String { rawValue }

    var title: String {
        switch self {
        case .detalle: return "Detalle"
        case .evidencias: return "Evidencias"
        case .historial: return "Historial"
        }
    }

    /// Acepta las claves viejas del detalle OPS (`info`, `operacion`, …) como Detalle.
    static func from(_ key: String?) -> CoreDetailTab {
        switch (key ?? "").lowercased() {
        case "evidencias", "evidences": return .evidencias
        case "historial", "history": return .historial
        default: return .detalle
        }
    }
}

/// Detalle de actividad de Core (`/erp/actividades/:id`), espejo de
/// `ActivityDetailScreen.kt` de Android: barra teal «Detalle de actividad», cabecera
/// con tipo/estado/folio, aviso de cancelada o no cumplida, acciones de superior, pestañas
/// subrayadas Detalle · Evidencias · Historial y el dock inferior fijo con la acción
/// grande al alcance del pulgar. Toda la captura vive en `EvidenceCaptureFlowView`;
/// el dock solo lleva ahí o repite su botón.
struct ActivityCoreDetailView: View {
    let activityId: Int
    var initialTab: String? = nil

    @ObservedObject private var session = SessionStore.shared
    @State private var tab: CoreDetailTab = .detalle
    @State private var didApplyInitialTab = false
    @State private var raw: [String: Any] = [:]
    @State private var loading = true
    @State private var error: String?
    /// Sube tras iniciar, reanudar, pausar, cancelar o pasar: se vuelve a pedir el
    /// detalle, las acciones de superior y el flujo (Android `recarga`).
    @State private var recarga = 0
    @State private var teamRefresh = 0
    /// Cancelar / pasar / no cumplida / reprogramar (solo superiores de quien la ejecuta).
    @State private var acciones: ActivitySuperiorActions?
    @State private var cancelar: ActivitySuperiorTarget?
    @State private var pasar: ActivitySuperiorTarget?
    @State private var noCumplida: ActivitySuperiorTarget?
    @State private var reprogramar: ActivitySuperiorTarget?
    /// Flujo de evidencia propio: alimenta la lista de pasos y el dock. `nil` = sin empezar.
    @State private var flow: EvidenceFlowState?
    @State private var flowTick = 0
    /// Lo que publica el flujo de captura mientras la pestaña Evidencias está en pantalla.
    @State private var dockEvidencias: EvidenceDockAction?
    @State private var revisionEnDock: RevisionEnDock?
    @State private var iniciando = false
    /// Ya se inició o reanudó y falta releer la actividad: el botón sigue ocupado para no ofrecer lo que ya se hizo.
    @State private var poniendoseAlDia = false
    @State private var reanudando = false
    @State private var dockError: String?
    @State private var pausando = false
    /// Aviso corto abajo (Android snackbar).
    @State private var snack: String?
    // «Editar» (estatus, prioridad, fechas…), igual que `ActivityInfoTab`.
    @State private var editing = false
    @State private var saving = false
    @State private var saveError: String?
    @State private var editEstatus = ""
    @State private var editPrioridad = ""
    @State private var editDescripcion = ""
    @State private var editIndicaciones = ""
    @State private var editFechaInicio: Date?
    @State private var editFechaEntrega: Date?
    @State private var editFechaFin: Date?
    // Historial (se vuelve a pedir cada vez que se abre la pestaña, como Android).
    @State private var events: [ActivityTimelineEvent] = []
    @State private var eventsLoading = false
    @State private var eventsError: String?
    /// «Costo directo» (viáticos + material); nil hasta cargar o sin permiso para verlo.
    @State private var costo: ActividadCostoRules.Costo?
    /// «Vehículo»: la unidad que se usó en esta actividad. Vacío = no se pinta nada (sin unidad, sin permiso, sin señal
    /// o con la captura guiada apagada).
    @State private var vehiculoUsos: [UsoVehiculoActividad] = []
    /// Qué puede asignar quien mira. Es un atajo: sin señal no se pinta, y los cuatro siguen en su módulo.
    @State private var puedeAsignar: PuedeAsignar?
    @State private var yaAsignado: [RecursoAsignado] = []

    // MARK: Datos derivados

    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }

    private func text(_ key: String) -> String {
        ActivityParse.str(raw[key])
    }

    private func nested(_ key: String, _ field: String) -> String {
        ActivityParse.str((raw[key] as? [String: Any])?[field])
    }

    private var titulo: String { text("titulo") }
    private var folio: String { text("anNumber") }
    private var estatus: String { text("estatus") }
    private var coreKind: String? {
        let kind = text("coreKind")
        return kind.isEmpty ? nil : kind
    }
    private var fotosRequeridas: Int { ActivityDockRules.fotosRequeridas(ActivityParse.int(raw["evidencePhotoRequired"])) }
    private var isDespacho: Bool { text("assignmentCharge").lowercased() == "despacho" }
    /// Android `detail.responsable?.id ?: detail.responsableId`.
    private var responsableId: Int? {
        ActivityParse.int((raw["responsable"] as? [String: Any])?["id"]) ?? ActivityParse.int(raw["responsableId"])
    }
    /// La actividad ya puesta en los formularios de «Asignar a esta actividad».
    private var actividadFija: ActividadFija {
        let entrega = text("fechaEntregaEsperada")
        return ActividadFija(
            id: activityId, folio: folio, titulo: titulo, fecha: entrega.isEmpty ? text("fechaInicio") : entrega, responsableId: responsableId
        )
    }
    private var assignees: [[String: Any]] { raw["assignees"] as? [[String: Any]] ?? [] }

    private func userId(of row: [String: Any]) -> Int? {
        ActivityParse.int((row["user"] as? [String: Any])?["id"]) ?? ActivityParse.int(row["userId"])
    }

    private func isActive(_ row: [String: Any]) -> Bool {
        ActivityParse.str(row["retiradoAt"]).trimmingCharacters(in: .whitespaces).isEmpty
    }

    /// La hace una sola persona, es quien mira y sigue abierta: «Evidencias del equipo» repetiría sus propios pasos.
    /// Al mandarla a revisión sí sale, con lo que entregó y lo que le contesten.
    private var laHaceSolo: Bool {
        assignees.filter { isActive($0) }.count == 1 && miFila != nil
            && estatus.range(of: "^\\s*(pendiente|en proceso)", options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// Mi fila activa del equipo (Android `miFila`).
    private var miFila: [String: Any]? {
        guard let myId else { return nil }
        return assignees.first { userId(of: $0) == myId && isActive($0) }
    }

    private var soyResponsable: Bool { myId != nil && responsableId == myId }

    /// El LEAD de un despacho solo reparte (Android `despachador`).
    private var despachador: Bool {
        isDespacho && ActivityParse.str(miFila?["rol"]).uppercased() == "LEAD"
    }

    /// `CoreActivityRules.captureRole`: en despacho el LEAD (o el responsable sin fila)
    /// solo reparte; captura quien es del equipo o el responsable; el CEO nunca.
    private var reparte: Bool {
        guard myId != nil, isDespacho else { return false }
        if ActivityParse.str(miFila?["rol"]).uppercased() == "LEAD" { return true }
        return soyResponsable && miFila == nil
    }

    private var captura: Bool {
        guard myId != nil, !reparte else { return false }
        if !DemoMode.isActive && CoreOrg.isCeo(session.currentUser?.email) { return false }
        return miFila != nil || soyResponsable
    }

    /// Mi reloj en esta actividad (solo con fila propia).
    private var sesion: SesionActividad? {
        guard let mine = miFila else { return nil }
        return SesionActividad(fila: mine)
    }

    /// Tarjeta «Tiempo» (web `TiempoActividad.tsx`): mi plan y mi real si soy del equipo; si no
    /// (un jefe que revisa), el resumen de la actividad.
    private var medidorTiempo: ActividadTiempoRules.Medidor {
        ActividadTiempoRules.medidor(
            minutosPlan: ActivityParse.double(miFila?["minutosPlan"]) ?? ActivityParse.double(raw["minutosPlan"]),
            minutosReales: ActivityParse.double(miFila?["minutosReales"]) ?? ActivityParse.double(raw["minutosReales"]),
            tiempoMaximoMin: ActivityParse.double(raw["tiempoMaximoMin"])
        )
    }

    /// «En curso» sale del reloj de CUALQUIERA del equipo, no solo de mi fila.
    private var tiempoEnCurso: Bool { ActividadTiempoRules.enCurso(assignees) }

    /// «Costo directo»: la misma regla de roles que la web (`CostoActividad.tsx`).
    private var puedeVerCosto: Bool { ActividadCostoRules.puedeVer(session.currentUser) }

    /// Comercial: la cotización ligada (`GET activities/:id` → `cotizacion`).
    private var cotizacionLigada: ActividadCotizacionLigada? {
        let ligada = ActividadCotizacionLigada(raw["cotizacion"])
        return ActividadCotizacionRules.aplica(coreKind: coreKind, cotizacion: ligada) ? ligada : nil
    }

    /// Regla del 18-09: quien la recibe no la acepta ni la rechaza, únicamente la inicia.
    /// Aquí cae el push de «actividad nueva», así que el botón también vive en el detalle.
    private var puedeIniciar: Bool {
        guard let mine = miFila else { return false }
        return ActivityDockRules.puedeIniciar(
            aceptacion: ActivityParse.str(mine["aceptacion"]),
            inicioRealAt: ActivityParse.str(mine["inicioRealAt"]),
            despachador: despachador,
            estatus: estatus
        )
    }

    private var dockDetalle: ActivityDockRules.Dock? {
        guard !raw.isEmpty else { return nil }
        return ActivityDockRules.principal(
            puedeIniciar: puedeIniciar,
            sesion: sesion,
            despachador: despachador,
            estatus: estatus,
            captura: captura,
            flow: flow,
            coreKind: coreKind,
            fotosRequeridas: fotosRequeridas
        )
    }

    private var pausable: Bool {
        ActivityDockRules.pausable(sesion: sesion, despachador: despachador, estatus: estatus)
    }

    /// Mi hora real de inicio (vacía si no la he iniciado).
    private var inicioRealPropio: String {
        ActivityParse.str(miFila?["inicioRealAt"]).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Trayecto: ya la inicié (hora real) o va «En Proceso» (Android `iniciada`).
    private var trayectoIniciada: Bool {
        !inicioRealPropio.isEmpty || estatus.range(of: "proceso", options: .caseInsensitive) != nil
    }

    /// Ya subí la foto de salida (entregué en el sitio).
    private var tieneFotoSalida: Bool {
        !(flow?.exitPhotoUrl ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// Hueco entre la tira de datos y la tarjeta de trayecto; sin tira (las tres celdas vacías), ninguno.
    private var separacionTrayecto: CGFloat {
        facts.allSatisfy({ $0.valor == "—" }) ? 0 : NxSpacing.listGap
    }

    // Permisos de «Editar» (Android: `activities.manage`/`console.admin` o la tengo asignada).
    private var canManage: Bool {
        guard let user = session.currentUser else { return false }
        // RH también mueve las actividades (Adam, 24-12-2026); las de dirección se las niega el servidor.
        return user.isSuperAdmin || user.permissions.contains("activities.manage") || user.permissions.contains("console.admin")
            || user.roleKey?.lowercased() == "rh"
    }

    private var canExecute: Bool { soyResponsable && !canManage }
    private var canEdit: Bool { canManage || canExecute }

    /// «Adjuntar archivo» (espejo de `ActivityAttachmentsService.agregar`): su equipo
    /// —responsable, quien la creó, asignados activos— o quien gestiona actividades y
    /// dirección. El API vuelve a validar y contesta 403 con su mensaje.
    private var puedeAdjuntar: Bool {
        guard let user = session.currentUser, let myId else { return false }
        let creadorId = ActivityParse.int((raw["creador"] as? [String: Any])?["id"]) ?? ActivityParse.int(raw["creadoPorId"])
        if soyResponsable || creadorId == myId || miFila != nil { return true }
        if user.isSuperAdmin || user.roleKey == "ceo" || CoreOrg.isCeo(user.email) { return true }
        if CoreOrg.normalized(user.email) == CoreOrg.developerEmail { return true }
        return user.permissions.contains("activities.manage") || user.roleKey?.lowercased() == "rh"
    }

    private var cancelAviso: String? {
        ActivityDetailRules.avisoCancelada(
            estatus: estatus,
            cancelledAt: text("cancelledAt"),
            canceladaPor: nested("cancelledBy", "nombre"),
            motivo: text("cancelReason")
        )
    }

    /// Último registro de «No cumplida» (también en una ya reprogramada, como historial).
    private var incumplimiento: ActivityNonCompliance? { ActivityNonCompliance(map: raw["incumplimiento"]) }

    private var noCumplidaAviso: ActivityNoCumplidaAviso? {
        ActivityDetailRules.avisoNoCumplida(estatus: estatus, registro: incumplimiento)
    }

    private var notaReprogramada: String? {
        ActivityDetailRules.notaReprogramada(estatus: estatus, registro: incumplimiento)
    }

    private var lugarTitulo: String {
        let cliente = nested("client", "name").trimmingCharacters(in: .whitespacesAndNewlines)
        if !cliente.isEmpty { return cliente }
        return text("branchName").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var lugarDetalle: String {
        let titulo = lugarTitulo
        let partes = [text("branchName"), text("branchCity"), text("branchState")]
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .enumerated()
            .filter { index, value in !value.isEmpty && !(index == 0 && value == titulo) }
            .map(\.element)
        return partes.isEmpty ? text("branchAddress").trimmingCharacters(in: .whitespacesAndNewlines) : partes.joined(separator: " · ")
    }

    /// «Cómo llegar»: las coordenadas de la sucursal si las hay; si no, se busca su dirección (o, sin dirección, el
    /// nombre del cliente y la sucursal) en Apple Maps. nil solo si la actividad no dice dónde es.
    private var lugarMapa: URL? {
        if let coordenadas = ActivityParse.mapsUrl(
            lat: ActivityParse.double(raw["branchLatitude"]),
            lng: ActivityParse.double(raw["branchLongitude"])
        ) {
            return coordenadas
        }
        let lugar = ContactoRules.lugarParaMapa(
            direccion: ActividadesTexto.limpio(text("branchAddress")) ?? ActividadesTexto.limpio(nested("client", "address")),
            sucursal: text("branchName"),
            ciudad: ActividadesTexto.limpio(text("branchCity")) ?? ActividadesTexto.limpio(nested("client", "city")),
            estado: ActividadesTexto.limpio(text("branchState")) ?? ActividadesTexto.limpio(nested("client", "state")),
            cliente: nested("client", "name")
        )
        return ContactoRules.urlMapa(lugar)
    }

    /// A quién llamar en el cliente de la actividad: su contacto (`client.contactPhone` / `contactEmail`), si los tiene.
    private var contactoCliente: ContactoDatos {
        ContactoDatos(
            telefono: ActividadesTexto.limpio(nested("client", "contactPhone")),
            correo: ActividadesTexto.limpio(nested("client", "contactEmail")),
            direccion: nil
        )
    }

    /// Dónde es la actividad: el `destino {lat, lng}` que trae el detalle (nunca la captura de nadie). nil sin coordenadas:
    /// entonces la ficha no pone mapa.
    private var destinoActividad: InicioMapaReglas.Destino? { InicioMapaReglas.destino(desde: raw) }

    /// Los pasos de evidencia de quien la ejecuta; vacío si solo consulta (sin trazo de evidencia en el anillo).
    private var pasosFicha: [ActivityDockRules.Paso] {
        captura ? ActivityDockRules.pasos(flow: flow, coreKind: coreKind, fotosRequeridas: fotosRequeridas, deEscritorio: raw["deEscritorio"] as? Bool ?? false, estatus: text("estatus")) : []
    }

    /// «Entregar a más tardar» de la actividad («17:00»), o nil si su límite es el fin del día.
    private var horaCompromiso: String? {
        CoreActivityRules.horaCompromisoDe(
            fechaInicio: text("fechaInicio"),
            fechaMaxima: text("fechaMaxima"),
            conPeriodo: raw["periodo"] is [String: Any]
        )
    }

    /// «26 sept 2026 · a más tardar 17:00» con hora compromiso (como Android); si no, solo el día.
    private var entregaEsperadaTexto: String {
        let entrega = ActivityDetailFormat.date(text("fechaEntregaEsperada"))
        guard let hora = horaCompromiso else { return entrega }
        // El compromiso cae el mismo día que la fecha máxima: sirve si la entrega no viene.
        let dia = entrega == "—" ? ActivityDetailFormat.date(text("fechaMaxima")) : entrega
        return "\(dia) · a más tardar \(hora)"
    }

    private var facts: [ActivityFact] {
        let plan = ActivityDetailFormat.minutes(ActivityParse.double(raw["minutosPlan"]))
        let real = ActivityDetailFormat.minutes(ActivityParse.double(raw["minutosReales"]))
        let entregaRaw = text("fechaEntregaEsperada").trimmingCharacters(in: .whitespaces)
        let maximaRaw = text("fechaMaxima").trimmingCharacters(in: .whitespaces)
        // Con hora compromiso («Entregar a más tardar»), la hora es lo que importa en el día.
        // «hoy 17:00» / «ayer 21:59» (palabras de hoy y ayer; nunca «jue 3 dic, 17:…» cortado).
        let entrega: String? = horaCompromiso.map { "Antes de \($0)" }
            // Lo mismo que dice Inicio («hoy 17:00»).
            ?? (!maximaRaw.isEmpty
                ? ActividadesTexto.entrega(inicio: text("fechaInicio"), maxima: maximaRaw, conPeriodo: raw["periodo"] is [String: Any])
                : (!entregaRaw.isEmpty ? ActivityDetailFormat.date(entregaRaw) : nil))
        let desdeRaw = ActivityDetailFormat.clock(sesion?.sesionAbiertaDesde)
        let desde: String? = desdeRaw == "—" ? nil : desdeRaw
        let corriendo = sesion?.enCurso == true && desde != nil
        // La tarjeta «Tiempo» ya enseña plan y real: aquí queda desde cuándo corre y la entrega.
        let conTiempo = ActividadTiempoRules.visible(medidorTiempo)
        var celdas: [ActivityFact] = []
        if !conTiempo { celdas.append(ActivityFact(etiqueta: "Plan", valor: plan)) }
        if corriendo {
            celdas.append(ActivityFact(etiqueta: "Desde", valor: desde ?? "—"))
        } else if !conTiempo {
            celdas.append(ActivityFact(etiqueta: "Real", valor: real))
        }
        celdas.append(ActivityFact(etiqueta: "Entrega", valor: entrega ?? "—"))
        return celdas
    }

    private func superiorTarget(_ acciones: ActivitySuperiorActions) -> ActivitySuperiorTarget {
        let nombre = titulo.isEmpty ? "Actividad" : titulo
        return ActivitySuperiorTarget(
            id: activityId,
            title: folio.isEmpty ? nombre : "\(folio) · \(nombre)",
            acciones: acciones,
            excluded: []
        )
    }

    // MARK: Vista

    var body: some View {
        Group {
            if raw.isEmpty {
                if loading {
                    NxLoadingState(text: "Cargando actividad…")
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    // Un solo camino claro: reintentar (volver ya está en la barra superior).
                    VStack(spacing: 12) {
                        NxErrorBlock(message: error ?? "Actividad no encontrada") { recarga += 1 }
                        Spacer(minLength: 0)
                    }
                    .padding(16)
                }
            } else {
                contenido
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .overlay(alignment: .bottom) {
            if let snack {
                ActivitySnackbar(text: snack)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .onTapGesture { self.snack = nil }
            }
        }
        .animation(.easeOut(duration: 0.2), value: snack)
        // Dock inferior fijo: la acción principal al alcance del pulgar.
        .safeAreaInset(edge: .bottom, spacing: 0) { dockView }
        .background(NxFondoProfundo().ignoresSafeArea())
        .nxBrandNavBar(title: "Actividad")
        // Android `conBarraInferior = false`: el detalle lleva su dock; la barra de pestañas estorba.
        .nxOcultaBarraInferior()
        .onAppear {
            guard !didApplyInitialTab else { return }
            didApplyInitialTab = true
            tab = CoreDetailTab.from(initialTab)
        }
        .task(id: recarga) { await load() }
        // Pasos y dock: el flujo propio se relee al cambiar de pestaña, al recargar o al capturar algo.
        .task(id: "\(recarga)-\(flowTick)-\(captura)-\(tab.rawValue)") {
            guard captura else { return }
            // El 404 del API es «todavía no hay foto de entrada» (nil), no un error;
            // si la red falla se queda lo que ya había.
            do {
                let next = try await CoreRepository.shared.evidenceFlow(activityId: activityId)
                if !Task.isCancelled { flow = next }
            } catch {}
        }
        .task(id: tab) {
            if tab == .historial { await loadTimeline() }
        }
        // «Costo directo»: viáticos imputados + material, solo para dirección y coordinación.
        .task(id: "\(recarga)-\(puedeVerCosto)") { await cargarCosto() }
        .task(id: snack) {
            guard snack != nil else { return }
            // Un error se queda más: hay que alcanzar a leerlo.
            try? await Task.sleep(nanoseconds: snack == dockError ? 8_000_000_000 : 4_000_000_000)
            if !Task.isCancelled { snack = nil }
        }
        // Al volver a Detalle, la lista de pasos refleja lo capturado en Evidencias.
        .onChange(of: dockEvidencias?.label) { _, _ in flowTick += 1 }
        .sheet(item: $cancelar) { target in
            ActivityCancelSheet(target: target) { message in
                afterSuperiorAction(message)
            }
        }
        .sheet(item: $pasar) { target in
            ActivityReassignSheet(target: target) { message in
                afterSuperiorAction(message)
            }
        }
        .sheet(item: $noCumplida) { target in
            ActivityNoCumplidaSheet(target: target) { message in
                afterSuperiorAction(message)
            }
        }
        .sheet(item: $reprogramar) { target in
            ActivityReprogramarSheet(target: target) { message in
                afterSuperiorAction(message)
            }
        }
        .sheet(isPresented: $pausando) {
            PausarPropiaSheet(activityId: activityId) { mensaje in
                pausando = false
                teamRefresh += 1
                recarga += 1
                snack = mensaje
            }
        }
    }

    private var contenido: some View {
        VStack(spacing: 0) {
            // Sin «← Volver» propio: la barra teal ya trae la flecha.
            // «Acciones» y «Corregir» van junto al título: solos en su renglón, empujaban el trabajo hacia abajo y parecían sueltos.
            HStack(alignment: .top, spacing: 12) {
            ActivityHeaderV2(
                activityId: activityId,
                titulo: titulo,
                folio: folio,
                coreKind: coreKind,
                ticketTypeCustom: text("ticketTypeCustom"),
                estatus: estatus,
                prioridad: text("prioridad"),
                semaforo: text("semaforo"),
                asignadoPor: nested("asignadoPor", "nombre"),
                sesion: sesion,
                isDespacho: isDespacho
            )
            VStack(alignment: .trailing, spacing: 0) {
                if let acciones, acciones.hayAlgo {
                    ActivitySuperiorActionsBar(
                        acciones: acciones,
                        onPasar: { pasar = superiorTarget(acciones) },
                        onNoCumplida: { noCumplida = superiorTarget(acciones) },
                        onReprogramar: { reprogramar = superiorTarget(acciones) },
                        onCancelar: { cancelar = superiorTarget(acciones) }
                    )
                }
                CorregirBoton(
                    modulo: .actividad,
                    registro: String(activityId),
                    version: "\(estatus)-\(recarga)",
                    onHecho: {
                        teamRefresh += 1
                        recarga += 1
                        if tab == .historial { Task { await loadTimeline() } }
                    }
                )
            }
            .fixedSize(horizontal: true, vertical: false)
            }
            .padding(.leading, NxSpacing.screenH)
            .padding(.trailing, 4)
            .padding(.top, 8)
            .padding(.bottom, 4)

            // Cancelada por un superior: quién y por qué, visible en las tres pestañas.
            if let aviso = cancelAviso {
                HStack(alignment: .center, spacing: 8) {
                    Image(systemName: "nosign")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.dangerText)
                        .frame(width: 18, height: 18)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(aviso)
                            .font(NxFont.fijo(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.dangerText)
                            .fixedSize(horizontal: false, vertical: true)
                        if let cuando = ActivityDetailFormat.when(text("cancelledAt")) {
                            Text(cuando)
                                .font(NxFont.fijo(size: 12))
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(NxColors.dangerSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .padding(.horizontal, 16)
                .padding(.vertical, 4)
            }

            // «No cumplida»: causa, quién la registró (o el cierre de jornada) y quién no entregó.
            if let aviso = noCumplidaAviso {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "calendar.badge.exclamationmark")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.dangerText)
                        .frame(width: 18, height: 18)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(aviso.titulo)
                            .font(NxFont.fijo(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.dangerText)
                            .fixedSize(horizontal: false, vertical: true)
                        Text([aviso.origen, ActivityDetailFormat.when(aviso.registradoAt)].compactMap { $0 }.joined(separator: " · "))
                            .font(NxFont.fijo(size: 12))
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                        if let observaciones = aviso.observaciones {
                            Text(observaciones)
                                .font(NxFont.fijo(size: 13))
                                .foregroundStyle(NxColors.fg2)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        if let pendientes = aviso.pendientes {
                            Text(pendientes)
                                .font(NxFont.fijo(size: 12))
                                .foregroundStyle(NxColors.dangerText)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(NxColors.dangerSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .padding(.horizontal, 16)
                .padding(.vertical, 4)
            }

            // Reprogramada tras no cumplirse: queda como historial, sin alarma.
            if let nota = notaReprogramada {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "calendar.badge.clock")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(NxColors.muted)
                        .frame(width: 18, height: 18)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(nota)
                            .font(NxFont.fijo(size: 13))
                            .foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                        if let motivo = incumplimiento?.motivoReprogramacion {
                            Text("Motivo: \(motivo)")
                                .font(NxFont.fijo(size: 12))
                                .foregroundStyle(NxColors.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .padding(.horizontal, 16)
                .padding(.vertical, 4)
            }

            NxUnderlineTabs(
                tabs: CoreDetailTab.allCases.map { NxUnderlineTab(id: $0, title: $0.title) },
                selection: $tab
            )

            switch tab {
            case .detalle: detalleTab
            case .evidencias: evidenciasTab
            case .historial: historialTab
            }
        }
    }

    /// Tras cancelar, pasarla, registrar incumplimiento o reprogramar: aviso, detalle,
    /// acciones, evidencias e historial al día.
    private func afterSuperiorAction(_ message: String) {
        snack = message
        teamRefresh += 1
        recarga += 1
        if tab == .historial { Task { await loadTimeline() } }
    }

    // MARK: Detalle

    private var detalleTab: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    // Lo primero es el trabajo: el lugar y el contacto dejaban las instrucciones fuera de la vista.
                    if !editing, !text("descripcion").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        || !text("indicaciones").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        NxAgrupada { queHayQueHacerCard }
                    }
                    // El mismo orden que Android: dónde es, tiempo, tira y trayecto, checklist, equipos y pasos.
                    if !lugarTitulo.isEmpty {
                        NxAgrupada {
                            ActivityPlaceCard(
                                titulo: lugarTitulo,
                                detalle: lugarDetalle,
                                destino: destinoActividad,
                                mapsURL: lugarMapa,
                                contacto: contactoCliente,
                                nombreDelContacto: ActividadesTexto.limpio(nested("client", "contactName")),
                                nombreDelCliente: ActividadesTexto.limpio(nested("client", "name"))
                            )
                        }
                    }
                    // «Tiempo» (28-10): lo trabajado contra el plan y el tope, antes de la tira.
                    if ActividadTiempoRules.visible(medidorTiempo) {
                        NxAgrupada {
                            ActivityTiempoCard(
                                medidor: medidorTiempo,
                                enCurso: tiempoEnCurso,
                                tiempoMaximoMin: ActivityParse.double(raw["tiempoMaximoMin"]),
                                minutosEstandar: ActivityParse.double(raw["tiempoEstandarMin"]),
                                activityId: activityId,
                                dichoMin: ActivityParse.int(raw["tiempoDichoMin"]),
                                preguntar: raw["preguntarTiempo"] as? Bool ?? false,
                                soyQuienEjecuta: myId != nil && responsableId == myId,
                                avanceEvidencia: ActividadFichaReglas.evidenciaAvance(pasosFicha),
                                pasosTexto: ActividadFichaReglas.evidenciaTexto(pasosFicha)
                            )
                        }
                    }
                    // Trayecto (29-10): ida al sitio y regreso a la oficina, medidos aparte del reloj.
                    // Solo quien la hace. Va en una columna sin espaciado junto a la tira: sin
                    // tarjeta no deja hueco.
                    if captura && !despachador {
                        NxAgrupada {
                            VStack(alignment: .leading, spacing: 0) {
                                ActivityFactsStrip(celdas: facts)
                                NxAgrupadaDivisor()
                                ActivityTrayectoCard(
                                    activityId: activityId,
                                    miId: myId,
                                    iniciada: trayectoIniciada,
                                    entregada: TrayectoRules.entregada(estatus, fotoSalida: tieneFotoSalida),
                                    cancelada: TrayectoRules.cancelada(estatus),
                                    // La API ya dice qué tipo se hace en la computadora (cotizar, conciliar, planos): ahí no se sale al sitio.
                                    deOficina: (flow?.deEscritorio ?? (raw["deEscritorio"] as? Bool)) == true || TrayectoRules.deOficina(coreKind: text("coreKind"), ticketTypeCustom: text("ticketTypeCustom")),
                                    refreshToken: "\(recarga)-\(estatus)-\(inicioRealPropio)-\(flowTick)",
                                    separacionArriba: separacionTrayecto,
                                    onAviso: { snack = $0 }
                                )
                            }
                        }
                    } else {
                        NxAgrupada { ActivityFactsStrip(celdas: facts) }
                    }
                    // «Pedirle apoyo solo en esta»: la cotización que se trabaja en esta actividad.
                    CotizacionAbiertaSeccion(activityId: activityId, recarga: recarga, onAviso: { snack = $0 })
                    // «Iniciar actividad» vive en el dock y se explica solo (capataz 13-12: la nota era relleno).
                    // El checklist va antes del trabajo: sin palomearlo, `iniciar` da 400.
                    ActivityToolChecklistView(
                        activityId: activityId, refreshToken: recarga, puedeGestionar: canManage,
                        puedeDefinir: canManage && !TrayectoRules.cancelada(estatus)
                            && !TrayectoRules.entregada(estatus, fotoSalida: tieneFotoSalida),
                        onAviso: { snack = $0 }
                    )
                    // Equipos (modelo único, f228482a4): serie, IP, ubicación… por unidad, en sitio.
                    DatosDeEquiposView(activityId: activityId, puedeLlenar: captura, recarga: recarga)
                    if captura {
                        NxAgrupada {
                            ActivityStepsCard(pasos: pasosFicha) {
                                tab = .evidencias
                            }
                        }
                    }
                }

                if !editing {
                    NxSectionHeader(title: "Datos de la actividad") {
                        if canEdit {
                            Button("Editar") { empezarEdicion() }
                                .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
                        }
                    }
                    // 12 del hueco entre tarjetas + 12 = 24 entre secciones.
                    .padding(.top, NxSpacing.listGap)
                }

                if editing {
                    ActivityEditPanels(
                        showManagerFields: canManage,
                        saving: saving,
                        saveError: saveError,
                        estatus: $editEstatus,
                        prioridad: $editPrioridad,
                        descripcion: $editDescripcion,
                        indicaciones: $editIndicaciones,
                        fechaInicio: $editFechaInicio,
                        fechaEntrega: $editFechaEntrega,
                        fechaFin: $editFechaFin,
                        onCancel: {
                            editing = false
                            saveError = nil
                        },
                        onSave: { Task { await guardarEdicion() } }
                    )
                } else {
                    // Ficha v3 como la web (2cd930c47): «Qué hay que hacer» primero, luego los datos sin repetir.
                    NxAgrupada { datosCard }
                    // «¿De qué es?» (Adam 17-12): proyecto, servicio, cliente comercial o interna, y campo o
                    // administrativa. Solo sale a quien la API deja ligar.
                    LigarActividadCard(actividadId: activityId) { texto in afterSuperiorAction(texto) }
                    // Costo directo (28-10): solo dirección y coordinación de Admin y Operaciones.
                    if puedeVerCosto, let costo, ActividadCostoRules.visible(costo) {
                        NxAgrupada { ActivityCostoCard(costo: costo) }
                    }
                    // Comercial: la cotización ligada, con su propuesta en PDF (29-10).
                    if let cotizacion = cotizacionLigada {
                        NxAgrupada { ActivityCotizacionCard(cotizacion: cotizacion) }
                    }
                    // Vehículo: la unidad que se usó, de la salida al regreso. No pinta nada (ni un hueco) si no hubo unidad.
                    VehiculoDeActividadBloque(usos: vehiculoUsos)
                    AsignarAActividad(actividad: actividadFija, estatus: estatus, puede: puedeAsignar, yaAsignado: yaAsignado) { mensaje in
                        recarga += 1
                        if let mensaje { snack = mensaje }
                    }
                    // Documentos en toda actividad (Adam, 29-10): PowerPoint, Excel, Word o PDF.
                    ActivityAdjuntosSection(
                        activityId: activityId,
                        puedeAdjuntar: puedeAdjuntar,
                        refreshToken: recarga,
                        onAviso: { snack = $0 }
                    )
                    if !laHaceSolo {
                        NxAgrupada {
                            NxPanelShell(spacing: 8) {
                                Text("Evidencias del equipo")
                                    .font(NxType.titleMedium)
                                    .foregroundStyle(NxColors.fg)
                                    .accessibilityAddTraits(.isHeader)
                                TeamEvidenceCompactView(activityId: activityId, refreshToken: teamRefresh) {
                                    tab = .evidencias
                                }
                            }
                        }
                    }
                    IncidenciasSeccion(
                        activityId: activityId,
                        puedeGestionar: canManage,
                        puedeRegistrar: canManage || miFila != nil || soyResponsable,
                        conCostos: session.currentUser?.roleKey?.lowercased() != "rh",
                        refreshToken: recarga,
                        onAviso: { snack = $0 }
                    )
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxRecargable {
            recarga += 1
            teamRefresh += 1
        }
        // Se vuelve a leer al abrir la actividad y al recargarla.
        .task(id: "vehiculo-\(activityId)-\(recarga)") {
            vehiculoUsos = await VehiculoDeActividadCarga.usos(activityId: activityId)
        }
        .task(id: "asignar-\(activityId)-\(recarga)") {
            if puedeAsignar == nil { puedeAsignar = try? await AsignacionesRepository.shared.opciones().puede }
            if AsignarReglas.leeLoAsignado(puedeAsignar),
               let lista = try? await AsignacionesRepository.shared.recursos(de: activityId) {
                yaAsignado = lista
            }
        }
    }

    /// Tarjeta de datos (Android `Card` con `ADetailRow`): tarjeta única, radio 16, borde 1 px.
    private var datosCard: some View {
        let sucursal = [text("branchName"), text("branchCity"), text("branchState")]
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
        let ticketType = text("ticketType").trimmingCharacters(in: .whitespacesAndNewlines)
        let equipo = assignees
            .filter { isActive($0) }
            .map { ActivityParse.nestedName($0["user"]) }
            .filter { !$0.isEmpty }
        // En Core no se repite lo que ya enseñan la cabecera (folio), el lugar (cliente y sucursal), la tira
        // (plan, real, entrega) y la tarjeta de Tiempo (como la web, 2cd930c47).
        let core = coreKind != nil
        return VStack(alignment: .leading, spacing: 8) {
            if !core {
                ActivityDetailRow(label: "Folio", value: folio)
                ActivityDetailRow(label: "Responsable", value: nested("responsable", "nombre"))
            }
            ActivityDetailRow(label: "Creador", value: nested("creador", "nombre"))
            // En Core el cliente ya está en el lugar: aquí solo sale si abre su ficha.
            let clienteFicha = ((raw["client"] as? [String: Any])?["salesClients"] as? [[String: Any]])?.first
                .flatMap { ActivityParse.int($0["id"]) }.map { NxFicha.clienteComercial($0) }
            if !core || clienteFicha?.seAbre == true {
                NxAbreFicha(ficha: clienteFicha) { abre in
                    ActivityDetailRow(label: "Cliente", value: nested("client", "name"), abre: abre)
                }
            }
            // La web también enseña el proyecto y, con varias personas, el equipo.
            let proyectoId = (raw["project"] as? [String: Any]).flatMap { ActivityParse.int($0["id"]) }
            NxAbreFicha(ficha: proyectoId.map { .proyecto($0) }) { abre in
                ActivityDetailRow(label: "Proyecto", value: nested("project", "title"), abre: abre)
            }
            if let plano = ActivityDetailRules.planoLigado(raw) {
                ActivityDetailRow(label: "Plano", value: plano.valor, nota: plano.nota)
            }
            if equipo.count > 1 {
                ActivityDetailRow(label: "Equipo", value: equipo.joined(separator: ", "))
            }
            if !core { ActivityDetailRow(label: "Sucursal", value: sucursal) }
            ActivityDetailRow(label: "Dirección", value: text("branchAddress"))
            ActivityDetailRow(label: "Prioridad", value: ActivityDetailRules.priorityLabel(text("prioridad")) ?? "")
            // La que se eligió al asignar y, si la IA sugirió otra, cuál (como la web).
            if let comp = CoreComplejidad.detalle(complejidad: text("complejidad"), sugerida: text("complejidadSugerida")) {
                ActivityDetailRow(label: "Complejidad", value: comp.valor, nota: comp.nota)
            }
            if !core, let estandar = ActividadTiempoRules.resumenEstandar(raw) {
                // Tiempo estándar (29-10): el total y, abajo, su desglose, el destino y si se cambió.
                ActivityDetailRow(label: "Tiempo estándar", value: estandar.valor, nota: estandar.detalle)
            }
            if let tipo = ActivityDetailRules.tipoLegible(custom: text("ticketTypeCustom"), ticketType: ticketType) {
                ActivityDetailRow(label: "Tipo", value: tipo)
            }
            // Sistema (API 96ec38a97): «Otro: Cercas eléctricas» se lee «Cercas eléctricas»; sin valor, la fila no sale.
            ActivityDetailRow(label: "Sistema", value: SistemasActividadRules.visible(text("sistema")))
            if !core {
                ActivityDetailRow(label: "Asignación", value: ActivityDetailFormat.dateTime(text("fechaAsignacion")))
                ActivityDetailRow(label: "Inicio", value: ActivityDetailFormat.dateTime(text("fechaInicio")))
            }
            // Varios días: la frase la manda la API («Día 3 de 10 · termina vie 25 sep»).
            ActivityDetailRow(label: "Periodo", value: nested("periodo", "etiqueta"))
            if !core {
                ActivityDetailRow(label: "Entrega esperada", value: entregaEsperadaTexto)
                ActivityDetailRow(label: "Finalización", value: ActivityDetailFormat.dateTime(text("fechaFinalizacion")))
            }
        }
        .nxCard(padding: NxSpacing.screenH)
    }

    /// «Qué hay que hacer»: descripción e indicaciones juntas, a la vista (web 2cd930c47).
    private var queHayQueHacerCard: some View {
        let descripcion = text("descripcion").trimmingCharacters(in: .whitespacesAndNewlines)
        let indicaciones = text("indicaciones").trimmingCharacters(in: .whitespacesAndNewlines)
        return VStack(alignment: .leading, spacing: 8) {
            Text("Qué hay que hacer")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            if !descripcion.isEmpty {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Descripción").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    Text(descripcion).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2).fixedSize(horizontal: false, vertical: true)
                }
            }
            if !indicaciones.isEmpty {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Indicaciones").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    Text(indicaciones).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }

    private func empezarEdicion() {
        editEstatus = estatus
        editPrioridad = text("prioridad").uppercased()
        editDescripcion = text("descripcion")
        editIndicaciones = text("indicaciones")
        editFechaInicio = ActivityDetailFormat.parse(text("fechaInicio"))
        editFechaEntrega = ActivityDetailFormat.parse(text("fechaEntregaEsperada"))
        editFechaFin = ActivityDetailFormat.parse(text("fechaFinalizacion"))
        saveError = nil
        editing = true
    }

    @MainActor
    private func guardarEdicion() async {
        guard !editEstatus.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        saving = true
        saveError = nil
        defer { saving = false }
        do {
            let encolada = try await ActivityEditRepository.guardar(
                activityId: activityId,
                comoResponsable: canManage,
                estatus: editEstatus,
                prioridad: editPrioridad,
                descripcion: editDescripcion,
                indicaciones: editIndicaciones,
                fechaInicio: editFechaInicio,
                entregaOriginal: text("fechaEntregaEsperada"),
                fechaEntrega: editFechaEntrega,
                fechaFin: editFechaFin
            )
            editing = false
            snack = encolada ? (CoreError.queuedOffline.errorDescription ?? "Actividad actualizada") : "Actividad actualizada"
            recarga += 1
        } catch {
            saveError = error.toUserMessage(fallback: "No se pudo guardar")
        }
    }

    // MARK: Evidencias

    private var evidenciasTab: some View {
        // Columna con scroll (no perezosa) a propósito: el borrador de fotos del flujo
        // vive en el estado de la vista y una lista perezosa lo tiraría al salir de pantalla.
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if reparte {
                    NxPanelShell(spacing: 4) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Image(systemName: "paperplane")
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(NxColors.fg)
                            Text("Tú repartes esta actividad")
                                .font(NxType.titleMedium)
                                .foregroundStyle(NxColors.fg)
                        }
                        Text("En despacho tu parte es pasarla a quien la ejecuta; no subes evidencias.")
                            .font(NxFont.fijo(size: 13))
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                if captura {
                    EvidenceCaptureFlowView(
                        activityId: activityId,
                        fallbackCoreKind: coreKind,
                        fallbackPhotoRequired: ActivityParse.int(raw["evidencePhotoRequired"]),
                        fallbackIndicaciones: text("indicaciones"),
                        fallbackPrioridad: text("prioridad"),
                        sinIniciar: estatus.lowercased().hasPrefix("pendiente"),
                        embedded: true,
                        onChanged: {
                            teamRefresh += 1
                            flowTick += 1
                        },
                        onEnviada: { recarga += 1 },
                        dockHost: { accion in
                            if accion == nil || !(accion?.sameLook(dockEvidencias) ?? false) {
                                dockEvidencias = accion
                            }
                        },
                        onFallo: { snack = $0 }
                    )
                }
                if !laHaceSolo {
                    NxPanelShell {
                        TeamEvidenceView(
                            activityId: activityId,
                            refreshToken: teamRefresh,
                            onRevisada: { recarga += 1 },
                            onRevisionEnDock: { revisionEnDock = $0 },
                            decideEnDock: decideEnDock
                        )
                    }
                }
                Spacer().frame(height: NxSpacing.xl)
            }
            .padding(NxSpacing.screenH)
        }
        .nxRecargable {
            teamRefresh += 1
            recarga += 1
        }
    }

    // MARK: Historial

    private var historialTab: some View {
        return ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // «Quién cambió qué»: el historial con antes y después, notas y lo que Nexara hace sola.
                NavigationLink {
                    ExpedienteHistorialView(
                        tipo: "Activity",
                        registroId: activityId,
                        encabezado: [folio, titulo].filter { !$0.isEmpty }.joined(separator: " · ")
                    )
                    .nxBrandNavBar(title: "Historial")
                } label: {
                    HistorialEnlaceTarjeta()
                }
                .buttonStyle(.plain)
                // El estado ya está en la cabecera: aquí solo la cuenta (texto 13) y actualizar.
                HStack(alignment: .center, spacing: 8) {
                    Text("\(events.count) evento\(events.count == 1 ? "" : "s")")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .monospacedDigit()
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button {
                        Task { await loadTimeline() }
                    } label: {
                        Group {
                            if eventsLoading {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "arrow.clockwise")
                                    .font(.system(size: 17, weight: .semibold))
                                    .foregroundStyle(NxColors.brandText)
                            }
                        }
                        .nxTapTarget()
                    }
                    .buttonStyle(.plain)
                    .disabled(eventsLoading)
                    .accessibilityLabel("Actualizar historial")
                }
                if eventsLoading && events.isEmpty {
                    NxLoadingState(text: "Cargando historial…")
                } else if let eventsError, events.isEmpty {
                    NxErrorBlock(message: eventsError) { Task { await loadTimeline() } }
                } else if events.isEmpty {
                    NxEmptyState(
                        title: "Sin movimientos",
                        subtitle: "Aún no hay cambios registrados en esta actividad.",
                        systemImage: "clock.arrow.circlepath"
                    )
                }
                ForEach(Array(events.enumerated()), id: \.offset) { _, event in
                    ActivityTimelineEventCard(event: event)
                }
                Spacer().frame(height: NxSpacing.xl)
            }
            .padding(NxSpacing.screenH)
        }
        .nxRecargable { await loadTimeline() }
    }

    // MARK: Dock

    /// En Evidencias el dock lo manda el flujo de captura, salvo «Iniciar» y
    /// «Reanudar», sin los que el reloj no corre (entonces la captura queda como secundaria).
    ///
    /// Sin nada que hacer no hay dock (como Android): el estado ya lo dice la cabecera.
    @ViewBuilder
    private var dockView: some View {
        if !raw.isEmpty {
            let detalle = dockDetalle
            let dockSesion: ActivityDockRules.Dock? = (detalle?.kind == .iniciar || detalle?.kind == .reanudar) ? detalle : nil
            if tab == .evidencias, decideEnDock, let revision = revisionEnDock {
                ActivityDockBar(
                    label: ActividadesTexto.leTocaA(revision.leTocaA) == nil ? "Aprobar" : "Aprobar en su lugar",
                    systemImage: "checkmark.circle",
                    secondary: [ActivityDockSecondary(label: "Devolver", systemImage: "arrow.uturn.backward", action: revision.devolver)],
                    nota: ActividadesTexto.leTocaA(revision.leTocaA),
                    onPrimary: revision.aprobar
                )
            } else if tab == .evidencias && dockSesion == nil, let accion = dockEvidencias {
                // La ayuda del paso ya está como subtítulo del paso (en la lista de Evidencias).
                ActivityDockBar(
                    label: accion.label,
                    systemImage: accion.systemImage,
                    enabled: accion.enabled,
                    hint: accion.hint,
                    secondary: secundariasEvidencias(accion),
                    onPrimary: accion.onPrimary
                )
            } else if let d = detalle {
                ActivityDockBar(
                    label: d.label,
                    systemImage: d.systemImage,
                    loading: iniciando || reanudando || poniendoseAlDia,
                    hint: d.hint,
                    secondary: secundariasDetalle(d),
                    onPrimary: { primaria(d) }
                )
            } else if pausable {
                // Con el reloj corriendo pero sin captura propia (p. ej. dirección con
                // fila activa): el panel viejo ofrecía «Pausar»; el dock lo conserva.
                ActivityDockBar(
                    label: "Pausar actividad",
                    systemImage: "pause",
                    hint: textoCorriendo,
                    onPrimary: { pedirPausa() }
                )
            }
        }
    }

    /// Quien revisa y no captura decide desde la barra fija, con las fotos a la vista.
    private var decideEnDock: Bool { !captura && dockDetalle == nil && !pausable }

    private var pausarSecundaria: ActivityDockSecondary {
        ActivityDockSecondary(label: "Pausar", systemImage: "pause") { pedirPausa() }
    }

    private func secundariasEvidencias(_ accion: EvidenceDockAction) -> [ActivityDockSecondary] {
        var lista: [ActivityDockSecondary] = []
        if let etiqueta = accion.secondaryLabel, let accionSecundaria = accion.onSecondary {
            lista.append(ActivityDockSecondary(label: etiqueta, systemImage: accion.secondarySystemImage, action: accionSecundaria))
        }
        if pausable { lista.append(pausarSecundaria) }
        return lista
    }

    private func secundariasDetalle(_ dock: ActivityDockRules.Dock) -> [ActivityDockSecondary] {
        var lista: [ActivityDockSecondary] = []
        if dock.pausable { lista.append(pausarSecundaria) }
        // Sin iniciar hay un solo botón: la captura sale en cuanto corre el reloj.
        if dock.kind != .iniciar, tab == .evidencias, let capturaDock = dockEvidencias, capturaDock.enabled {
            lista.append(ActivityDockSecondary(label: capturaDock.label, systemImage: capturaDock.systemImage, action: capturaDock.onPrimary))
        }
        return lista
    }

    /// «Reloj corriendo desde las 09:30.» en hora de México.
    private var textoCorriendo: String {
        let hora = ActivityDetailFormat.clock(sesion?.sesionAbiertaDesde)
        return hora == "—" ? "Reloj corriendo." : "Reloj corriendo desde las \(hora)."
    }

    private func primaria(_ dock: ActivityDockRules.Dock) {
        switch dock.kind {
        case .iniciar: Task { await iniciar() }
        case .reanudar: Task { await reanudar() }
        case .evidencias, .ver:
            // De escritorio el primer paso no pide nada: «Continuar» lo pasa solo.
            if flow?.deEscritorio == true, flow?.status == CoreEvidence.entryPhoto { EvidenciaApertura.pedirCamara(activityId) }
            tab = .evidencias
        }
    }

    private func pedirPausa() {
        dockError = nil
        pausando = true
    }

    /// Guarda la hora real de inicio; lo siguiente es la foto de entrada.
    @MainActor
    private func iniciar() async {
        guard !iniciando else { return }
        iniciando = true
        dockError = nil
        defer { iniciando = false }
        do {
            try await CoreRepository.shared.iniciarActividad(activityId: activityId)
            EvidenciaApertura.pedirCamara(activityId)
            poniendoseAlDia = true
            recarga += 1
            tab = .evidencias
            snack = "Actividad iniciada"
        } catch {
            // El error sale en el aviso de abajo: el dock ya no cambia de altura para decirlo.
            let mensaje = error.toUserMessage(fallback: "No se pudo iniciar la actividad")
            dockError = mensaje
            snack = mensaje
        }
    }

    @MainActor
    private func reanudar() async {
        guard !reanudando else { return }
        reanudando = true
        dockError = nil
        defer { reanudando = false }
        do {
            try await CoreRepository.shared.reanudarActividad(activityId: activityId)
            poniendoseAlDia = true
            recarga += 1
            snack = "Tu reloj volvió a correr"
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudo reanudar la actividad")
            dockError = mensaje
            snack = mensaje
        }
    }

    // MARK: Carga

    /// «Costo directo» (web `CostoActividad.tsx`): viáticos de `GET viatics` imputados a esta
    /// actividad y material de `GET activities/:id/materiales`. Si una consulta falla cuenta como
    /// vacía (la web usa `allSettled`); sin nada que sumar, la tarjeta no se pinta.
    @MainActor
    private func cargarCosto() async {
        guard puedeVerCosto else {
            costo = nil
            return
        }
        let viaticos: [Viatico]? = try? await ViaticosRepository.shared.lista()
        let materiales: ActivityMateriales? = try? await ActivityCostoRepository.shared.materiales(activityId: activityId)
        if Task.isCancelled { return }
        costo = ActividadCostoRules.costo(viaticos: viaticos, activityId: activityId, materiales: materiales)
    }

    @MainActor
    private func load() async {
        let primera = raw.isEmpty
        loading = true
        defer { loading = false }
        do {
            let map = try await CoreRepository.shared.activityDetail(activityId: activityId)
            if map.isEmpty {
                if primera { error = "Actividad no encontrada" }
            } else {
                raw = map
                error = nil
            }
        } catch {
            if Task.isCancelled { return }
            if primera {
                self.error = error.toUserMessage(fallback: "No se pudo cargar la actividad")
            } else {
                // Sin estado de error propio: se avisa y se sigue viendo lo de antes.
                snack = recarga == 0
                    ? "No se pudo cargar el detalle completo — mostrando lo que ya tenías"
                    : "No se pudo actualizar la actividad — sigue viendo lo anterior"
            }
        }
        poniendoseAlDia = false
        // Opcional: sin respuesta (403, sin red) no se ofrece nada; el API vuelve a validar al guardar.
        acciones = try? await CoreRepository.shared.superiorActions(activityId: activityId)
    }

    @MainActor
    private func loadTimeline() async {
        eventsLoading = true
        defer { eventsLoading = false }
        do {
            events = try await CoreRepository.shared.timeline(activityId: activityId)
            eventsError = nil
        } catch {
            if !Task.isCancelled {
                eventsError = error.toUserMessage(fallback: "No se pudo cargar el historial")
            }
        }
    }
}

// MARK: - Historial: tarjeta de evento

/// Tarjeta de la línea de tiempo (Android `TimelineEventCard`): baldosa con el icono de línea del
/// tipo de evento (nunca el emoji del API), el título, el detalle y UNA sola hora, la exacta
/// («2 dic, 09:11»; con año solo si no es el actual). La única señal es la baldosa: sin franja
/// de color, sin borde de color y sin chip que repita el título.
private struct ActivityTimelineEventCard: View {
    let event: ActivityTimelineEvent

    var body: some View {
        let tono = ActivityDetailRules.timelineTone(kind: event.kind, icon: event.icon)
        let simbolo = ActivityDetailRules.timelineSymbol(kind: event.kind, icon: event.icon)
        let titulo = (event.title ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let subtitle = (event.subtitle ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let hora = ActivityDetailFormat.full(event.at)
        HStack(alignment: .top, spacing: 12) {
            NxIconBadge(systemName: simbolo, tint: tono.fg, size: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo.isEmpty ? ActivityDetailRules.timelineKindLabel(event.kind) : titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if !subtitle.isEmpty {
                    Text(subtitle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let hora {
                    Text(hora)
                        .font(NxType.labelMedium)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.muted)
                        .padding(.top, 2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .nxCard(padding: 12)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Editar

/// «Editar» del detalle (Android `ActivityInfoTab` en modo edición): estado y
/// prioridad, entrega/descripción/indicaciones (solo quien administra) y
/// programación. Las fechas se eligen en hora de México.
private struct ActivityEditPanels: View {
    let showManagerFields: Bool
    let saving: Bool
    let saveError: String?
    @Binding var estatus: String
    @Binding var prioridad: String
    @Binding var descripcion: String
    @Binding var indicaciones: String
    @Binding var fechaInicio: Date?
    @Binding var fechaEntrega: Date?
    @Binding var fechaFin: Date?
    let onCancel: () -> Void
    let onSave: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            NxPanelShell {
                NxSectionHeader(title: "Estado y prioridad")
                chips(ActivityDetailRules.estatuses, seleccion: $estatus) { NxStatusText.label($0) }
                    .padding(.top, 8)
                if showManagerFields {
                    Text("Prioridad")
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.fg)
                        .padding(.top, 8)
                    chips(ActivityDetailRules.prioridades, seleccion: $prioridad) { ActivityDetailRules.priorityLabel($0) ?? $0 }
                        .padding(.top, 4)
                }
            }
            if showManagerFields {
                NxPanelShell(spacing: 8) {
                    NxSectionHeader(title: "Detalle")
                    ActivityDateField(label: "Entrega esperada", value: $fechaEntrega, conHora: false)
                    campo("Descripción", texto: $descripcion)
                    campo("Indicaciones", texto: $indicaciones)
                }
            }
            NxPanelShell(spacing: 8) {
                NxSectionHeader(title: "Programación")
                ActivityDateField(label: "Inicio programado", value: $fechaInicio, conHora: true)
                ActivityDateField(label: "Finalización", value: $fechaFin, conHora: true)
                if let saveError, !saveError.isEmpty {
                    Text(saveError).nxSeVe(saveError)
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.dangerText)
                }
                HStack(spacing: 8) {
                    NxSecondaryButton("Cancelar", fullWidth: true, action: onCancel)
                    NxPrimaryButton(
                        saving ? "Guardando…" : "Guardar",
                        enabled: !saving && !estatus.trimmingCharacters(in: .whitespaces).isEmpty,
                        action: onSave
                    )
                }
                .padding(.top, 2)
            }
        }
    }

    /// Chips de elección con el chip único de filtro (`NxFilterPill`): 36 visibles, 44 de toque,
    /// elegido = `brandSoft` + `brandText` + borde `brand`.
    private func chips(_ opciones: [String], seleccion: Binding<String>, etiqueta: @escaping (String) -> String) -> some View {
        NxFilterBar(horizontalPadding: 0) {
            ForEach(opciones, id: \.self) { opcion in
                let on = seleccion.wrappedValue.caseInsensitiveCompare(opcion) == .orderedSame
                NxFilterPill(label: etiqueta(opcion), selected: on) {
                    if !saving { seleccion.wrappedValue = opcion }
                }
            }
        }
    }

    private func campo(_ etiqueta: String, texto: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(etiqueta)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
            TextField(etiqueta, text: texto, axis: .vertical)
                .font(NxType.bodyLarge)
                .lineLimit(2...6)
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                        .strokeBorder(NxColors.borderStrong, lineWidth: 1)
                )
                .disabled(saving)
        }
    }
}

/// Campo de fecha (o de fecha y hora) en hora de México, con su «✕» para quitarla
/// (Android `DatePickerField` / `DateTimePickerField`).
private struct ActivityDateField: View {
    let label: String
    @Binding var value: Date?
    let conHora: Bool

    var body: some View {
        if conHora {
            NxFechaHoraCampo(label: label, fecha: $value, permitirLimpiar: true)
        } else {
            NxFechaCampo(
                label: label,
                value: Binding(get: { value.map(NxHoraMexico.dia) ?? "" }, set: { value = NxHoraMexico.fecha($0) })
            )
        }
    }
}

/// `PATCH activities/:id` (quien administra) o `PATCH activities/:id/execute`
/// (su propia OT), con los mismos campos que Android. Lo que va vacío no se manda.
private enum ActivityEditRepository {
    private struct Manage: Encodable {
        let estatus: String?
        let prioridad: String?
        let descripcion: String?
        let indicaciones: String?
        let fechaInicio: String?
        let fechaEntregaEsperada: String?
        let fechaFinalizacion: String?
    }

    private struct Execute: Encodable {
        let estatus: String?
        let fechaInicio: String?
        let fechaFinalizacion: String?
    }

    private static func limpio(_ text: String) -> String? {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }

    /// Devuelve `true` si quedó en la cola sin conexión.
    ///
    /// La entrega solo viaja si cambió el día, y a la misma hora de México que tenía
    /// (`CoreActivityRules.entregaEditada`): desde el 29-10 cambiarla es solo de un superior y la
    /// API contesta 403 a cualquier otro valor, aunque sea el mismo día a otra hora.
    static func guardar(
        activityId: Int,
        comoResponsable: Bool,
        estatus: String,
        prioridad: String,
        descripcion: String,
        indicaciones: String,
        fechaInicio: Date?,
        entregaOriginal: String?,
        fechaEntrega: Date?,
        fechaFin: Date?
    ) async throws -> Bool {
        let inicio = fechaInicio.map { ActivityDetailFormat.isoString($0) }
        let fin = fechaFin.map { ActivityDetailFormat.isoString($0) }
        let data: Data
        if comoResponsable {
            data = try await ApiClient.shared.patchJSON(
                "activities/\(activityId)",
                body: Manage(
                    estatus: limpio(estatus),
                    prioridad: limpio(prioridad),
                    descripcion: limpio(descripcion),
                    indicaciones: limpio(indicaciones),
                    fechaInicio: inicio,
                    fechaEntregaEsperada: CoreActivityRules.entregaEditada(original: entregaOriginal, nuevoDia: fechaEntrega),
                    fechaFinalizacion: fin
                )
            )
        } else {
            data = try await ApiClient.shared.patchJSON(
                "activities/\(activityId)/execute",
                body: Execute(estatus: limpio(estatus), fechaInicio: inicio, fechaFinalizacion: fin)
            )
        }
        return CoreRepository.isQueuedOffline(data)
    }
}
