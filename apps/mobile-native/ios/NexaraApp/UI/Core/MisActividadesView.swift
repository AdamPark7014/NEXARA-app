import SwiftUI

private struct PendingMove: Identifiable {
    let id = UUID()
    let item: MyActivityItem
    let from: Int
    let to: Int
}

/// Mis actividades (GET me/activities), Android `MisActividadesContent`: cola numerada con
/// «Empieza por aquí», UNA sola acción llena (la de la #1), reordenar con motivo (encargados), tomar
/// una actividad, repartir despachos, seguimiento y hechas hoy.
///
/// Ronda 2 (T3): cada tarjeta es tocable entera (abre el detalle) y lleva su chip de estado y un
/// chevron; el botón lleno ya no se repite en todas.
struct MisActividadesView: View {
    @AppStorage("nx.consejo.ordenar.visto") private var consejoOrdenVisto = false

    /// Abre el detalle en la pestaña indicada (nil = Detalle).
    let onOpenActivity: (Int, String?) -> Void
    /// «Repartir» lleva al día de uno mismo, donde está el panel de despacho.
    let onOpenPerson: (Int) -> Void

    @ObservedObject private var session = SessionStore.shared
    @State private var data: MyActivitiesResponse?
    @State private var loading = true
    @State private var error: String?
    @State private var pendingMove: PendingMove?
    @State private var highlightId: Int?
    @State private var showDone = false
    @State private var showSelfAssign = false
    // Regla del 18-09: lo que te asignan no se acepta ni se rechaza, únicamente se inicia.
    @State private var iniciandoId: Int?
    @State private var iniciarError: String?
    @State private var iniciarErrorId: Int?

    private var open: [MyActivityItem] { data?.open ?? [] }
    private var done: [MyActivityItem] { data?.doneToday ?? [] }
    private var seguimiento: [MyActivityItem] { data?.seguimiento ?? [] }
    private var urgentes: Int { open.filter { ActividadesUx.esUrgente($0.prioridad) }.count }
    private var canReorder: Bool { data?.canReorder == true && open.count > 1 }
    private var canSelfAssign: Bool { data?.canSelfAssign == true }
    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }
    private var firstName: String { ActividadesTexto.primerNombre(session.currentUser?.nombre) }
    private var hayAlgo: Bool { !open.isEmpty || !done.isEmpty || !seguimiento.isEmpty }

    private var estado: ActividadesPantalla {
        .de(cargando: loading && data == nil, error: error, hayDatos: hayAlgo)
    }

    private var metricas: [NxMetric] {
        ActividadesUx.metricas(porHacer: open.count, urgentes: urgentes, hechasHoy: done.count, seguimiento: seguimiento.count)
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                // Los cumpleaños y aniversarios se desplazan con la lista (la cabecera fija es barra + pestañas).
                CelebracionesBanner()
                LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    encabezado
                    // Regla 7: sin nada que contar, la tira no se pinta.
                    if !metricas.isEmpty {
                        NxMetricStrip(items: metricas)
                    }
                    // Cola vacía pero hay hechas hoy o seguimiento: la pantalla no está
                    // «vacía», así que el botón del estado vacío no sale. Este sí.
                    if ActividadesUx.autoasignarProminente(canSelfAssign, porHacer: open.count) && estado == .contenido {
                        NxPrimaryButton("Tomar una actividad") { showSelfAssign = true }
                    }
                    cuerpo
                    Color.clear.frame(height: NxSpacing.sectionGap)
                }
            }
            .padding(NxSpacing.screenH)
        }
        .background(NxColors.surface)
        .refreshable { await load() }
        .task { await load() }
        .sheet(item: $pendingMove) { move in
            ReorderReasonSheet(move: move, openIds: open.map(\.id)) { next, movedId in
                if let next {
                    data = next
                } else {
                    // Quedó en la cola sin conexión: se vuelve a leer cuando haya red.
                    Task { await load() }
                }
                highlightId = movedId
            }
        }
        .sheet(isPresented: $showSelfAssign) {
            CoreSelfAssignSheet { newId in
                highlightId = newId
                Task { await load() }
            }
        }
    }

    // MARK: Encabezado

    /// Saludo (17) y qué hacer ahora (13), sin repetir la cifra de la tira. Lo primero que se tiene
    /// que ver es la actividad, no la bienvenida.
    private var encabezado: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 1) {
                Text(firstName.isEmpty ? "Tu día" : "Hola, \(firstName)")
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                Text(ActividadesUx.instruccionDia(porHacer: open.count, cargando: loading && data == nil))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            // Siempre visible: con cola es secundario (la acción llena es la de la #1), con forma de
            // botón de contorno y no como texto suelto.
            if ActividadesUx.muestraAutoasignar(canSelfAssign) {
                Button("Tomar actividad") { showSelfAssign = true }
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
            }
        }
    }

    // MARK: Estados

    @ViewBuilder
    private var cuerpo: some View {
        switch estado {
        case .cargando:
            NxSkeletonList(itemCount: 4, itemHeight: 88)
        case .error:
            NxErrorBlock(message: error) { Task { await load() } }
        case .vacio:
            NxEmptyState(
                title: "Todo al día",
                subtitle: "Cuando te asignen algo aparecerá aquí.",
                systemImage: "checklist",
                actionLabel: canSelfAssign ? "Tomar una actividad" : nil,
                onAction: accionVacia
            )
        case .contenido:
            notaDeOrden
            cola
            if !seguimiento.isEmpty {
                // Sin la cuenta: ya está en la tira de cifras («En seguimiento 1»).
                NxDenseSectionHeader(
                    title: "En seguimiento",
                    hint: seguimiento.count == 1
                        ? "Ya la repartiste: aquí ves a quién y cómo va quien la ejecuta."
                        : "Ya las repartiste: aquí ves a quién y cómo van quienes las ejecutan."
                )
                .padding(.top, NxSpacing.listGap)
                ForEach(seguimiento) { s in
                    SeguimientoCard(
                        s: s,
                        onOpenHistory: { onOpenActivity(s.id, "historial") },
                        onReprogramado: { Task { await load() } }
                    )
                }
            }
            if !done.isEmpty {
                NxDenseSectionHeader(title: "Hechas hoy") {
                    Button(showDone ? "Ocultar" : "Ver") { showDone.toggle() }
                        .font(NxType.labelLarge)
                        .foregroundStyle(NxColors.brandText)
                        .nxTapTarget()
                }
                .padding(.top, NxSpacing.listGap)
                if showDone {
                    hechas
                }
            }
        }
    }

    private var accionVacia: (() -> Void)? {
        guard canSelfAssign else { return nil }
        return { showSelfAssign = true }
    }

    @ViewBuilder
    private var notaDeOrden: some View {
        if canReorder {
            // Consejo de una sola vez (revisión estricta 07-12): el menú «Ordenar» ya se explica solo; quien lo leyó
            // lo cierra y no vuelve a salir.
            if !consejoOrdenVisto {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text("Puedes cambiar el orden con «Ordenar»; te pediremos un motivo corto.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button {
                        withAnimation(.snappy) { consejoOrdenVisto = true }
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .frame(width: NxMetrics.minTap, height: 28)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Entendido, no mostrar otra vez")
                }
            }
        } else if open.count > 1 {
            Text("El orden sale de la prioridad y la fecha. Si algo no cuadra, avísale a tu encargado.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var cola: some View {
        ForEach(Array(open.enumerated()), id: \.element.id) { index, a in
            OpenActivityCard(
                a: a,
                index: index,
                total: open.count,
                highlighted: highlightId == a.id,
                canReorder: canReorder,
                iniciando: iniciandoId == a.id,
                iniciarError: iniciarErrorId == a.id ? iniciarError : nil,
                onIniciar: { tab in Task { await iniciar(a, tab: tab) } },
                onOpen: { tab in onOpenActivity(a.id, tab) },
                onRepartir: { if let myId { onOpenPerson(myId) } },
                onMove: { from, to in
                    if open.indices.contains(to) && to != from {
                        pendingMove = PendingMove(item: a, from: from, to: to)
                    }
                }
            )
        }
    }

    /// Una sola superficie con filas separadas por una línea (el mismo sangrado de 16 en todas).
    private var hechas: some View {
        VStack(spacing: 0) {
            ForEach(Array(done.enumerated()), id: \.element.id) { i, a in
                if i > 0 { NxInsetDivider() }
                Button { onOpenActivity(a.id, nil) } label: {
                    HStack(alignment: .center, spacing: 10) {
                        ActLineaIcono(
                            systemName: "checkmark.circle",
                            text: a.titulo ?? "",
                            color: NxColors.fg,
                            fontSize: 13,
                            lineLimit: 1,
                            iconColor: NxColors.successText
                        )
                        .frame(maxWidth: .infinity, alignment: .leading)
                        // El estado con el vocabulario único si no hay hora de cierre.
                        Text(a.fechaFinalizacion != nil
                             ? ActividadesTexto.hora(a.fechaFinalizacion)
                             : CoreStatusUI.estatus(a.estatus).label)
                            .font(NxType.bodySmall)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.muted)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, NxSpacing.screenH)
                    .frame(minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .background(NxColors.card)
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
    }

    // MARK: Acciones

    /// «Iniciar actividad»: guarda la hora real y abre la pestaña indicada.
    @MainActor
    private func iniciar(_ a: MyActivityItem, tab: String?) async {
        guard iniciandoId == nil else { return }
        iniciandoId = a.id
        iniciarError = nil
        defer { iniciandoId = nil }
        do {
            try await CoreRepository.shared.iniciarActividad(activityId: a.id)
            onOpenActivity(a.id, tab)
            await load()
        } catch {
            if !NetworkMonitor.shared.isOnline || error is URLError {
                // Sin señal no se inventa la hora: la foto de entrada marca el inicio al subirse.
                onOpenActivity(a.id, tab)
            } else {
                iniciarErrorId = a.id
                iniciarError = error.toUserMessage(fallback: "No se pudo iniciar la actividad")
            }
        }
    }

    @MainActor
    private func load() async {
        do {
            data = try await CoreRepository.shared.myActivities()
            error = nil
        } catch {
            if !Task.isCancelled {
                self.error = error.toUserMessage(fallback: "No se pudieron cargar tus actividades")
            }
        }
        loading = false
    }
}

// MARK: - Una actividad de la cola

/// Tarjeta tocable entera: número y título arriba, «cliente · folio» y cuándo/cuánto debajo, chips de
/// estado y chevron. UNA sola señal de estado (el chip; nada de franja + borde + punto). La acción
/// llena («Iniciar actividad», «Tomar fotos», «Terminar actividad»…: las mismas palabras que Inicio) es solo la de
/// la #1; en las demás el toque abre el detalle, donde el dock lleva la acción. Solo «Repartir» conserva su botón,
/// de contorno. Con la evidencia a medias, «Terminar actividad» sale apagada y dice cuánto falta.
private struct OpenActivityCard: View {
    let a: MyActivityItem
    let index: Int
    let total: Int
    let highlighted: Bool
    let canReorder: Bool
    let iniciando: Bool
    let iniciarError: String?
    let onIniciar: (String?) -> Void
    let onOpen: (String?) -> Void
    let onRepartir: () -> Void
    let onMove: (Int, Int) -> Void

    private var first: Bool { index == 0 }
    private var accion: ActividadesUx.PrimaryAction { ActividadesUx.primaryAction(a) }
    private var forma: RoundedRectangle { RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous) }

    private var lugar: String? {
        ActividadesTexto.limpio(a.cliente) ?? ActividadesTexto.limpio(a.proyecto)
    }

    /// «Clínica Santa Elena · AN-0156»: el folio va DESPUÉS del cliente, secundario.
    private var clienteYFolio: String {
        [lugar, ActividadesTexto.limpio(a.anNumber)].compactMap { $0 }.joined(separator: " · ")
    }

    /// Varios días: «Día 3 de 10 · termina vie 25 sep»; si no, cuándo empieza en palabras de hoy/ayer.
    private var cuando: String {
        if let periodo = a.periodo?.texto { return periodo }
        let inicio = ActividadesTexto.cuandoMx(a.fechaInicio)
        if !inicio.isEmpty { return "Inicia \(inicio)" }
        let limite = ActividadesTexto.cuandoMx(a.fechaMaxima)
        return limite.isEmpty ? "Sin fecha" : "Entrega \(limite)"
    }

    private var tiempo: String? {
        if let planReal = ActividadesSemaforo.planRealTexto(plan: a.minutosPlan?.value, real: a.minutosReales?.value) {
            return planReal
        }
        guard let est = a.tiempoEstimadoMin, est > 0 else { return nil }
        var tope = ""
        if let maximo = a.tiempoMaximoMin, maximo > 0 {
            tope = " · tope \(ActividadesTexto.minutos(Double(maximo)))"
        }
        return ActividadesTexto.minutos(Double(est)) + tope
    }

    /// Quién la mandó: dato de contexto, no otro chip de colores.
    private var quien: String? {
        if a.autoAsignada == true { return "La tomaste tú" }
        return ActividadesSemaforo.asignadaPorTexto(a.quienAsigno?.nombre)
    }

    /// «hoy 11:15 · Plan 2 h · real 27 min».
    private var cuandoYTiempo: String {
        [cuando, tiempo].compactMap { $0 }.joined(separator: " · ")
    }

    /// ¿Hay un botón en la tarjeta? La #1 lleva la acción llena; «Repartir» va de contorno en cualquiera.
    private var llevaBoton: Bool { first || accion.kind == .repartir }

    /// Solo la #1 ya empezada y con pasos por hacer: «Faltan 3 de 4 pasos: fotos en sitio, formulario y foto de salida.»
    private var motivoNoTerminar: String? {
        guard first, ActividadesUx.terminarAparte(a) else { return nil }
        return ActividadesUx.motivoNoTerminar(a)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button { onOpen(nil) } label: {
                contenido
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .combine)
            .accessibilityHint("Abre el detalle de la actividad")
            .accessibilityIdentifier("actividad-detalle")
            if llevaBoton {
                boton
            }
            // Una acción que todavía no se puede se ve apagada y DICE por qué y cuánto falta.
            if let motivoNoTerminar {
                VStack(alignment: .leading, spacing: 6) {
                    NxSecondaryButton(ActividadesUx.accionTerminar, enabled: false, fullWidth: true, action: {})
                    Text(motivoNoTerminar)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            if let iniciarError {
                Text(iniciarError)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if canReorder, hayMovimientos {
                NxRowDivider()
                reordenar
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card, in: forma)
        .overlay(forma.strokeBorder(highlighted ? NxColors.brand : NxColors.border, lineWidth: 1))
    }

    private var contenido: some View {
        HStack(alignment: .top, spacing: 12) {
            Text("\(index + 1)")
                .font(NxType.titleSmall)
                .foregroundStyle(first ? Color.white : NxColors.brandText)
                .frame(width: 28, height: 28)
                .background(first ? NxColors.brand : NxColors.brandSoft, in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                if first {
                    Text("Empieza por aquí")
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.brandText)
                }
                Text(a.titulo ?? "")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if !clienteYFolio.isEmpty {
                    Text(clienteYFolio)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Text(cuandoYTiempo)
                    .font(NxType.bodySmall)
                    .foregroundStyle(a.excedida == true && (tiempo ?? "").hasPrefix("Plan") ? NxColors.dangerText : NxColors.muted)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                estados
                    .padding(.top, 2)
                if let indicaciones = ActividadesTexto.limpio(a.indicaciones) {
                    Text(indicaciones)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
                if let porQue = ActividadesTexto.limpio(a.ordenJustificacion) {
                    Text("Por qué va aquí: \(porQue)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let quien {
                    Text(quien)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .frame(width: 20, height: 28)
                .accessibilityHidden(true)
        }
        .contentShape(Rectangle())
    }

    /// La acción de la pantalla (solo la #1, llena) o «Repartir» (contorno) en las demás.
    @ViewBuilder
    private var boton: some View {
        if first {
            NxPrimaryButton(accion.label, loading: iniciando, enabled: !iniciando, action: alPulsar)
        } else {
            NxSecondaryButton(accion.label, fullWidth: true, action: alPulsar)
        }
    }

    private func alPulsar() {
        if accion.kind == .repartir {
            onRepartir()
        } else if accion.kind == .abrir {
            onOpen(nil)
        } else if accion.marcaInicio {
            onIniciar(accion.tab)
        } else {
            onOpen(accion.tab)
        }
    }

    /// UN chip de estado con el vocabulario único («En curso», no «En Proceso») y, solo si hay alerta,
    /// una segunda señal: el semáforo que pide acción («Atrasada», «Por vencer») o, si no, «Urgente».
    /// «En tiempo» es lo normal y no se dice.
    private var estados: some View {
        ActividadesFlow(horizontal: 6, vertical: 6) {
            if a.porRepartir == true {
                NxStatusChip(text: "Por repartir", tone: .warning)
            }
            NxStatusChip(text: CoreStatusUI.estatus(a.estatus).label, tone: ActividadesUx.tonoEstatus(a.estatus))
            if let luz = ActividadesSemaforo.luz(a.semaforo), luz.pideAccion {
                NxStatusChip(text: luz.etiqueta, tone: luz.tono)
            } else if ActividadesUx.esUrgente(a.prioridad) {
                NxStatusChip(text: CoreStatusUI.priority(a.prioridad).label, tone: .danger)
            }
        }
    }

    /// «Subir» no se ofrece en la primera ni «Bajar» en la última: un botón apagado a 1,8:1 no
    /// le sirve a nadie. Cada uno es legible y de 44 pt.
    private var hayMovimientos: Bool { index > 0 || index < total - 1 }

    /// Paridad con Android (07-12): las tres flechas por tarjeta pesaban como la acción principal. Ahora es UN botón
    /// gris «Ordenar» que abre el menú nativo con lo que aplica (Hacerla primera · Subir · Bajar).
    private var reordenar: some View {
        Menu {
            if index > 1 {
                Button { onMove(index, 0) } label: { Label("Hacerla primera", systemImage: "arrow.up.to.line") }
            }
            if index > 0 {
                Button { onMove(index, index - 1) } label: { Label("Subir", systemImage: "arrow.up") }
            }
            if index < total - 1 {
                Button { onMove(index, index + 1) } label: { Label("Bajar", systemImage: "arrow.down") }
            }
        } label: {
            HStack(spacing: 4) {
                Image(systemName: "arrow.up.arrow.down")
                    .font(.system(size: 13, weight: .semibold))
                    .accessibilityHidden(true)
                Text("Ordenar")
                    .font(NxType.bodySmall.weight(.medium))
            }
            .foregroundStyle(NxColors.fg2)
            .padding(.horizontal, 12)
            .frame(minHeight: 30)
            .background(Color(uiColor: .tertiarySystemFill), in: Capsule())
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .accessibilityLabel("Cambiar el orden de esta actividad")
    }
}

// MARK: - En seguimiento

/// Lo que ya repartí: a quién se la pasé y cómo va quien la ejecuta.
private struct SeguimientoCard: View {
    let s: MyActivityItem
    let onOpenHistory: () -> Void
    let onReprogramado: () -> Void

    private var pasadas: [MyActivityPassedTo] { s.passedTo }
    private var ejecutor: MyActivityPassedTo? {
        pasadas.last { ($0.rol ?? "").uppercased() != "LEAD" }
    }

    /// «Clínica Santa Elena · AN-0156» (folio secundario, después del cliente).
    private var clienteYFolio: String {
        [
            ActividadesTexto.limpio(s.cliente) ?? ActividadesTexto.limpio(s.proyecto),
            ActividadesTexto.limpio(s.anNumber),
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }

    private var enviada: String {
        let cadena = pasadas.map { CoreFormat.shortName($0.nombre) }.joined(separator: " → ")
        let cuando = ActividadesTexto.cuandoMx(pasadas.first?.at)
        return cuando.isEmpty ? "Enviada a \(cadena)" : "Enviada a \(cadena) · \(cuando)"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 1) {
                Text(s.titulo ?? "")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if !clienteYFolio.isEmpty {
                    Text(clienteYFolio)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            ActividadesFlow(horizontal: 6, vertical: 6) {
                NxStatusChip(text: CoreStatusUI.estatus(s.estatus).label, tone: ActividadesUx.tonoEstatus(s.estatus))
                if let ejecutor {
                    NxStatusChip(
                        text: "\(CoreFormat.shortName(ejecutor.nombre)): \(CoreStatusUI.avance(ejecutor.evidenceStatus).label)",
                        tone: ejecutor.evidenceStatus == CoreEvidence.completed ? .success : .neutral
                    )
                } else {
                    NxStatusChip(text: "Falta asignar quién la ejecute", tone: .warning)
                }
            }
            if !pasadas.isEmpty {
                ActLineaIcono(systemName: "paperplane", text: enviada)
            }
            if let r = s.ultimaReprogramacion {
                let por = CoreFormat.shortName(r.por)
                ActLineaIcono(
                    systemName: "clock",
                    text: "Reprogramada por \(por.isEmpty ? "alguien" : por) · \(ActividadesTexto.cuandoMx(r.at))"
                )
            }
            ReprogramarDespachoInline(activityId: s.id, fechaActual: s.fechaInicio, onDone: onReprogramado)
            // «Ver registro» con forma de botón (contorno), no como texto suelto.
            NxSecondaryButton("Ver registro", fullWidth: true, action: onOpenHistory)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface()
    }
}

// MARK: - Reordenar (PATCH me/activities/order)

/// Android `ReorderDialog`: motivo obligatorio de al menos 10 caracteres. Hoja única (`NxSheet`):
/// «Cancelar» a la izquierda y «Guardar» a la derecha, y si está apagada dice por qué.
private struct ReorderReasonSheet: View {
    static let minimo = 10

    let move: PendingMove
    let openIds: [Int]
    /// nil = quedó en la cola sin conexión.
    let onSaved: (MyActivitiesResponse?, Int) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var saving = false
    @State private var error: String?

    private var trimmedCount: Int {
        reason.trimmingCharacters(in: .whitespacesAndNewlines).count
    }

    private var puedeGuardar: Bool { !saving && trimmedCount >= Self.minimo }

    var body: some View {
        NxSheet(
            title: "Cambiar el orden",
            actionLabel: "Guardar",
            actionEnabled: puedeGuardar,
            actionLoading: saving,
            disabledReason: "Escribe al menos \(Self.minimo) caracteres: por qué la harás en ese lugar.",
            size: .corta,
            dismissDisabled: saving,
            onCancel: { dismiss() },
            onAction: { Task { await save() } }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Text("«\(move.item.titulo ?? "")» pasa del lugar \(move.from + 1) al \(move.to + 1)")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                NxFormGroup(
                    header: "¿Por qué la harás en ese lugar?",
                    footer: "Mínimo \(Self.minimo) caracteres · queda guardado junto a la actividad."
                ) {
                    TextField(
                        "Ej. El cliente la necesita antes de las 12; la otra puede esperar a la tarde.",
                        text: Binding(get: { reason }, set: { reason = String($0.prefix(500)) }),
                        axis: .vertical
                    )
                    .lineLimit(3...6)
                    .font(NxType.bodyMedium)
                    .padding(NxSpacing.screenH)
                    .disabled(saving)
                }
                if let error {
                    Text(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    @MainActor
    private func save() async {
        let text = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count >= Self.minimo else {
            error = "Escribe al menos \(Self.minimo) caracteres: por qué la harás en ese lugar."
            return
        }
        var ids = openIds
        guard ids.indices.contains(move.from) else { return }
        let moved = ids.remove(at: move.from)
        ids.insert(moved, at: min(max(0, move.to), ids.count))
        saving = true
        error = nil
        defer { saving = false }
        do {
            let next = try await CoreRepository.shared.reorderMyActivities(
                activityIds: ids,
                movedActivityId: moved,
                justificacion: String(text.prefix(500))
            )
            onSaved(next, moved)
            dismiss()
        } catch CoreError.queuedOffline {
            onSaved(nil, moved)
            dismiss()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo guardar el orden")
        }
    }
}
